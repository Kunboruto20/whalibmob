'use strict';

const { Boom } = require('@hapi/boom');
const { statusFrom } = require('./errors');
const crypto  = require('crypto');
const { hkdfSha256 } = require('./hkdf');
const https   = require('https');
const http    = require('http');
const fs      = require('fs');
const path    = require('path');
const { sha256 } = require('@noble/hashes/sha256');
const { getDeviceConfig } = require('./DeviceConfig');

const MEDIA_PATH = {
  image:    { path: 'mms/image',    keyName: 'WhatsApp Image Keys' },
  video:    { path: 'mms/video',    keyName: 'WhatsApp Video Keys' },
  audio:    { path: 'mms/audio',    keyName: 'WhatsApp Audio Keys' },
  ptt:      { path: 'mms/ptt',      keyName: 'WhatsApp Audio Keys' },
  document: { path: 'mms/document', keyName: 'WhatsApp Document Keys' },
  sticker:  { path: 'mms/sticker',  keyName: 'WhatsApp Image Keys' },
  gif:      { path: 'mms/gif',      keyName: 'WhatsApp Video Keys' },
  ptv:      { path: 'mms/ptv',      keyName: 'WhatsApp Video Keys' },
  'sticker-pack':           { path: 'mms/sticker-pack',           keyName: 'WhatsApp Sticker Pack Keys' },
  'thumbnail-sticker-pack': { path: 'mms/thumbnail-sticker-pack', keyName: 'WhatsApp Sticker Pack Thumbnail Keys' },
  // Not a message media type: the encrypted chat-history blob a primary uploads
  // when it links a companion and the history is too large to inline (over
  // 64 KiB deflated). The receiving side reads it with decryptHistoryBlob.
  'md-msg-hist': { path: 'mms/md-msg-hist', keyName: 'WhatsApp History Keys' }
};

// The web client does not have a path per media type.
const WEB_MEDIA_PATH = {
  image:    'mms/image',
  video:    'mms/video',
  audio:    'mms/audio',
  ptt:      'mms/audio',
  document: 'mms/document',
  sticker:  'mms/image',
  gif:      'mms/video',
  ptv:      'mms/video'
};

const WEB_ORIGIN_HEADER = 'https://web.whatsapp.com';
const WEB_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/120.0.0.0 Safari/537.36';

// A companion is a browser as far as the CDN is concerned: it wants an Origin,
// and a mobile WhatsApp User-Agent on a web-issued auth token is a mismatch it
// can reject. A primary names the phone its session registered as; `device` is
// that profile, and the environment's is used when the caller has none.
function mediaHeaders(web, device) {
  if (!web) {
    const d = device || getDeviceConfig();
    return {
      'User-Agent': d.os === 'android'
        ? `WhatsApp/${d.version || '2.26.39.79'} A`
        : `WhatsApp/${d.version || '2.26.39.75'} iOS/${d.osVersion} Device/${d.model}`
    };
  }
  return { 'User-Agent': WEB_USER_AGENT, 'Origin': WEB_ORIGIN_HEADER };
}

// The phone a session registered as, announcing the version the session does.
function mediaDevice(store) {
  return store && store.device ? Object.assign({}, store.device, store.version ? { version: store.version } : {}) : undefined;
}

function mediaPathFor(mediaType, web) {
  if (web) return WEB_MEDIA_PATH[mediaType] || (MEDIA_PATH[mediaType] || {}).path;
  return (MEDIA_PATH[mediaType] || {}).path;
}

const EXPANDED_SIZE = 112;
const IV_LEN        = 16;
const KEY_LEN       = 32;
const MAC_LEN       = 10;

function deriveMediaKeyData(mediaKey, keyName) {
  const ikm  = Buffer.isBuffer(mediaKey) ? mediaKey : Buffer.from(mediaKey);
  const info = Buffer.from(keyName, 'utf8');
  return hkdfSha256(ikm, Buffer.alloc(0), info, EXPANDED_SIZE);
}

function encryptMedia(plaintext, mediaKey, keyName) {
  const expanded  = deriveMediaKeyData(mediaKey, keyName);
  const iv        = expanded.slice(0, IV_LEN);
  const cipherKey = expanded.slice(IV_LEN, IV_LEN + KEY_LEN);
  const macKey    = expanded.slice(IV_LEN + KEY_LEN, IV_LEN + KEY_LEN * 2);

  const cipher    = crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  const mac = crypto.createHmac('sha256', macKey)
    .update(iv)
    .update(ciphertext)
    .digest()
    .slice(0, MAC_LEN);

  const encrypted = Buffer.concat([ciphertext, mac]);
  const sha256Plain = crypto.createHash('sha256').update(plaintext).digest();
  const sha256Enc   = crypto.createHash('sha256').update(encrypted).digest();

  return { encrypted, sha256Plain, sha256Enc, mediaKey };
}

function decryptMedia(encryptedWithMac, mediaKey, keyName) {
  const expanded   = deriveMediaKeyData(mediaKey, keyName);
  const iv         = expanded.slice(0, IV_LEN);
  const cipherKey  = expanded.slice(IV_LEN, IV_LEN + KEY_LEN);
  const macKey     = expanded.slice(IV_LEN + KEY_LEN, IV_LEN + KEY_LEN * 2);

  const ciphertext = encryptedWithMac.slice(0, -MAC_LEN);
  const mac        = encryptedWithMac.slice(-MAC_LEN);

  const expectedMac = crypto.createHmac('sha256', macKey)
    .update(iv)
    .update(ciphertext)
    .digest()
    .slice(0, MAC_LEN);

  if (!crypto.timingSafeEqual(mac, expectedMac)) {
    throw new Boom('Media MAC verification failed', { statusCode: 400 });
  }

  const decipher = crypto.createDecipheriv('aes-256-cbc', cipherKey, iv);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

// What lets a player check a video piece by piece while it is still coming: a
// 10-byte MAC over each 64 KiB of the encrypted file and the block before it.
const SIDECAR_CHUNK = 64 * 1024;
function streamingSidecar(encrypted, mediaKey, keyName) {
  const expanded = deriveMediaKeyData(mediaKey, keyName);
  const macKey   = expanded.slice(IV_LEN + KEY_LEN, IV_LEN + KEY_LEN * 2);
  const macs     = [];
  for (let at = 0; at < encrypted.length; at += SIDECAR_CHUNK) {
    const before = at ? encrypted.subarray(at - IV_LEN, at) : expanded.slice(0, IV_LEN);
    macs.push(crypto.createHmac('sha256', macKey).update(before)
      .update(encrypted.subarray(at, at + SIDECAR_CHUNK)).digest().subarray(0, MAC_LEN));
  }
  return Buffer.concat(macs);
}

// Upload encrypted media, trying every CDN host in turn.
async function uploadMedia(mediaType, data, hosts, auth, refreshAuth, opts) {
  const typeInfo = MEDIA_PATH[mediaType];
  if (!typeInfo) throw new Boom('Unknown media type: ' + mediaType, { statusCode: 400 });
  const web       = !!(opts && opts.web);
  const uploadPath = mediaPathFor(mediaType, web);

  // A pack and its preview share one key.
  const mediaKey        = (opts && opts.mediaKey) || crypto.randomBytes(32);
  const plaintext       = Buffer.isBuffer(data) ? data : fs.readFileSync(data);
  const { encrypted, sha256Plain, sha256Enc } = encryptMedia(plaintext, mediaKey, typeInfo.keyName);

  const token = sha256Enc.toString('base64url');
  const sidecar = web && (mediaType === 'video' || mediaType === 'gif' || mediaType === 'ptv')
    ? { streamingSidecar: streamingSidecar(encrypted, mediaKey, typeInfo.keyName) } : {};

  let currentHosts = hosts || [];
  let currentAuth  = auth  || '';
  let refreshed    = false;

  const finish = (result) => ({
    url:          result.url         || '',
    directPath:   result.direct_path || result.directPath || '',
    mediaKey,
    fileSha256:   sha256Plain,
    fileEncSha256: sha256Enc,
    fileLength:   plaintext.length,
    mediaKeyTimestamp: Math.floor(Date.now() / 1000),
    ...sidecar
  });

  // Two passes at most: the original credentials, then the refreshed ones.
  for (let pass = 0; pass < 2; pass++) {
    const authEncoded = encodeURIComponent(currentAuth);
    let authRejected  = false;

    for (const host of currentHosts) {
      let res;
      try {
        res = await _tryUpload(host, uploadPath, token, authEncoded, encrypted, web, opts && opts.device);
      } catch (_) {
        continue;
      }
      if (res && res.body && (res.body.url || res.body.direct_path || res.body.directPath)) {
        return finish(res.body);
      }
      // 401/403 (and a 4xx with no usable body) mean the auth token is stale —
      // no other host will accept it either, so stop and refresh.
      if (res && res.status >= 400 && res.status < 500) {
        authRejected = true;
        break;
      }
    }

    if (!authRejected || refreshed || typeof refreshAuth !== 'function') break;

    // Force-refresh the media connection once, then retry with fresh creds.
    let fresh;
    try { fresh = await refreshAuth(); } catch (_) { break; }
    if (!fresh || !fresh.hosts || !fresh.hosts.length) break;
    currentHosts = fresh.hosts;
    currentAuth  = fresh.auth || '';
    refreshed    = true;
  }

  throw new Boom('Failed to upload media to all available hosts', { statusCode: 502 });
}

// Resolves { status, body } — status 0 marks a transport-level failure, so the
// caller can tell an expired auth (4xx) apart from an unreachable host.
function _tryUpload(host, mediaPath, token, auth, encrypted, web, device) {
  return new Promise((resolve) => {
    const hostname = typeof host === 'string' ? host : host.hostname;
    const urlPath  = `/${mediaPath}/${token}?auth=${auth}&token=${token}`;

    const { proxyAgent } = require('./socks');
    const agent = proxyAgent();
    const options = {
      hostname,
      port:    443,
      path:    urlPath,
      method:  'POST',
      timeout: MEDIA_IDLE_TIMEOUT_MS,
      // The media hosts are as unreachable as the rest of WhatsApp on a network
      // that needs a proxy. Uploading direct while the socket is proxied leaves
      // a session that connects and then cannot send a photo.
      agent:   agent || undefined,
      headers: Object.assign({
        'Content-Type':   'application/octet-stream',
        'Content-Length': encrypted.length,
        'Accept':         'application/json'
      }, mediaHeaders(web, device))
    };

    const req = https.request(options, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        let body = null;
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (_) {}
        resolve({ status: res.statusCode || 0, body });
      });
    });

    req.on('error', () => resolve({ status: 0, body: null }));
    // A host that stops answering is given up on, and the next one tried.
    req.on('timeout', () => req.destroy(new Boom('media host went silent', { statusCode: 408 })));
    _writeInPieces(req, encrypted);
  });
}

// Written a piece at a time, so a slow upload that is still moving is not taken
// for one that has stopped.
function _writeInPieces(req, buf) {
  let at = 0;
  const next = () => {
    while (at < buf.length) {
      const piece = buf.subarray(at, at += UPLOAD_PIECE_BYTES);
      if (req.write(piece) === false && at < buf.length) { req.once('drain', next); return; }
    }
    req.end();
  };
  next();
}

// Remove a file from the media server. Resolves true when the server did.
function deleteMedia(mediaType, { directPath, fileEncSha256, encHandle }, { host, auth, secret }) {
  if (!directPath || !fileEncSha256 || !host) return Promise.resolve(false);
  const typeInfo = MEDIA_PATH[mediaType];
  if (!typeInfo) throw new Boom('Unknown media type: ' + mediaType, { statusCode: 400 });
  const token = Buffer.from(fileEncSha256).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
  const query = new URLSearchParams({ token, d_md: Buffer.from(String(directPath).split('?')[0]).toString('base64url'), auth });
  if (encHandle) query.set('e_handle', encHandle);
  const { proxyAgent } = require('./socks');
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: typeof host === 'string' ? host : host.hostname, port: 443, method: 'DELETE',
      path:     `/${typeInfo.path}/${token}?${query}`,
      timeout:  MEDIA_IDLE_TIMEOUT_MS,
      agent:    proxyAgent() || undefined,
      headers:  Object.assign({ Referer: WEB_ORIGIN_HEADER + '/' }, mediaHeaders(true),
        secret && encHandle ? { Companion_User_Secret: secret } : {})
    }, (res) => {
      res.resume();
      res.on('end', () => (res.statusCode >= 200 && res.statusCode < 300 ? resolve(true)
        : reject(new Boom('deleteMedia: the server answered ' + res.statusCode, { statusCode: statusFrom(res.statusCode) }))));
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Boom('media host went silent', { statusCode: 408 })));
    req.end();
  });
}

// Where a message's media actually lives. Most carry an absolute `url`, but a
// message that arrived through history sync often has only the `directPath`,
// which is that URL with the CDN host taken off the front.
const CDN_HOST = 'mmg.whatsapp.net';

function resolveMediaUrl(url, directPath) {
  if (url) return String(url);
  if (!directPath) return null;
  const p = String(directPath);
  return 'https://' + CDN_HOST + (p.startsWith('/') ? '' : '/') + p;
}

// Compare a digest against what the message said it should be. Returns null
// when it matches or when there is nothing to compare against, and the reason
// when it does not.
function _digestMismatch(actual, expected, what) {
  if (!expected || !expected.length) return null;
  const want = Buffer.from(expected);
  // timingSafeEqual throws on a length mismatch rather than returning false.
  if (want.length !== actual.length) return what + ' is the wrong length';
  return crypto.timingSafeEqual(actual, want) ? null : what + ' mismatch';
}

/**
 * Download one media file and decrypt it.
 *
 * @param {object} [opts]
 * @param {Buffer} [opts.fileEncSha256] digest of the encrypted blob
 * @param {Buffer} [opts.fileSha256]    digest of the decrypted file
 * @param {boolean} [opts.verify=true]  pass false to skip both digest checks;
 *                                      the MAC is always checked either way
 * @param {object} [opts.device]        the session's device profile, for the
 *                                      User-Agent; defaults to the environment's
 */
async function downloadMedia(url, mediaKey, keyName, opts) {
  opts = opts || {};
  const check     = opts.verify !== false;
  const encrypted = await _httpGet(url, opts);

  if (check) {
    const bad = _digestMismatch(
      crypto.createHash('sha256').update(encrypted).digest(),
      opts.fileEncSha256, 'fileEncSha256');
    if (bad) {
      throw new Boom('downloadMedia: the downloaded file does not match the ' +
        'message (' + bad + ')', { statusCode: 400 });
    }
  }

  const plaintext = decryptMedia(encrypted, Buffer.from(mediaKey), keyName);

  if (check) {
    const bad = _digestMismatch(
      crypto.createHash('sha256').update(plaintext).digest(),
      opts.fileSha256, 'fileSha256');
    if (bad) {
      throw new Boom('downloadMedia: the decrypted file is not the one the ' +
        'message described (' + bad + ')', { statusCode: 400 });
    }
  }

  return plaintext;
}

// The CDN applies the same Origin check on the way down as on the way up, so a
// companion has to identify itself as a browser here too.
const MAX_REDIRECTS = 5;

// How long a media host may send or take nothing at all.
const MEDIA_IDLE_TIMEOUT_MS = 60 * 1000;
const UPLOAD_PIECE_BYTES    = 256 * 1024;

function _httpGet(url, opts, depth) {
  return new Promise((resolve, reject) => {
    const isTls = url.startsWith('https');
    const lib = isTls ? https : http;
    const web = !!(opts && opts.web);
    // The agent tunnels TLS, so it belongs on https only. A plain-http media
    // URL is rare enough that leaving it direct is better than handing an
    // https.Agent to the http module and getting an obscure failure.
    const { proxyAgent } = require('./socks');
    const agent = isTls ? proxyAgent() : null;
    const req = lib.get(url, { agent: agent || undefined, timeout: MEDIA_IDLE_TIMEOUT_MS, headers: mediaHeaders(web, opts && opts.device) }, (res) => {
      const status = res.statusCode || 0;
      if (status === 301 || status === 302) {
        res.resume();                                   // drop the redirect body
        const location = res.headers && res.headers.location;
        if (!location) {
          return reject(new Boom('httpGet: the server answered ' + status +
            ' without a Location header', { statusCode: 502 }));
        }
        const hops = (depth || 0) + 1;
        if (hops > MAX_REDIRECTS) {
          return reject(new Boom('httpGet: more than ' + MAX_REDIRECTS +
            ' redirects', { statusCode: 502 }));
        }
        return _httpGet(location, opts, hops).then(resolve, reject);
      }
      if (status < 200 || status > 299) {
        res.resume();                                   // an error page, not media
        return reject(new Boom('httpGet: the server answered ' + status, { statusCode: statusFrom(status) }));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
      res.on('aborted', () => reject(new Boom('httpGet: the connection closed before the end', { statusCode: 502 })));
    }).on('error', reject);
    req.on('timeout', () =>
      req.destroy(new Boom('httpGet: nothing received for ' + (MEDIA_IDLE_TIMEOUT_MS / 1000) + ' s', { statusCode: 408 })));
  });
}

// A thumbnail is encrypted under a key name of its own, not under the key name
// of the message that carries it.
const THUMBNAIL_KEY_NAME = {
  extendedText: 'WhatsApp Link Thumbnail Keys',
  text:         'WhatsApp Link Thumbnail Keys'
};

function getMediaKeyName(mediaType) {
  const typeInfo = MEDIA_PATH[mediaType];
  return typeInfo ? typeInfo.keyName : null;
}

function getThumbnailKeyName(mediaType) {
  return THUMBNAIL_KEY_NAME[mediaType] || null;
}

module.exports = {
  MEDIA_PATH,
  mediaDevice,
  encryptMedia,
  decryptMedia,
  uploadMedia,
  deleteMedia,
  streamingSidecar,
  downloadMedia,
  // Plain unauthenticated GET. Profile pictures are served in the clear, unlike
  // message media, so they need a fetch that does not try to decrypt anything.
  httpGetBuffer: _httpGet,
  deriveMediaKeyData,
  getMediaKeyName,
  getThumbnailKeyName,
  resolveMediaUrl
};
