'use strict';

/**
 * HistorySyncHandler — full WhatsApp history sync for whalibmob mobile client.
 */

const { Boom } = require('@hapi/boom');
const { statusFrom } = require('./errors');
const crypto = require('crypto');
const { hkdfSha256 } = require('./hkdf');
const https  = require('https');
const http   = require('http');
const zlib   = require('zlib');
const fs     = require('fs');
const path   = require('path');
const { writeFileAtomic } = require('./atomicWrite');

const { sha256 } = require('@noble/hashes/sha256');

// ─── Constants ────────────────────────────────────────────────────────────────

const HISTORY_HKDF_INFO = 'WhatsApp History Keys';
const EXPANDED_SIZE     = 112;
const IV_LEN            = 16;
const KEY_LEN           = 32;
const MAC_LEN           = 10;
const CDN_HOST          = 'mmg.whatsapp.net';

/** HistorySync.HistorySyncType enum — matches WhatsApp proto definition */
const HistorySyncType = {
  INITIAL_BOOTSTRAP: 0,
  INITIAL_STATUS_V3: 1,
  FULL:              2,
  RECENT:            3,
  PUSH_NAME:         4,
  NON_BLOCKING_DATA: 5,
  ON_DEMAND:         6,
  // The server says these two outright rather than sending a payload, so a
  // chunk of either kind has nothing to download and is not an error.
  NO_HISTORY:            7,
  MESSAGE_ACCESS_STATUS: 8
};

// Sync types that never carry a blob. Asking for one is the server telling us
// there is nothing to fetch, not a chunk we failed to read.
const PAYLOADLESS_SYNC_TYPES = new Set([7, 8]);

const HistorySyncTypeName = Object.fromEntries(
  Object.entries(HistorySyncType).map(([k, v]) => [v, k])
);

// The same protobuf reader the messages use, so a negative int64 (a mute with
// no end, -1) comes back signed here too.
const { decodeFields: _decodeFields, decodeMessageContainer } = require('./proto/MessageProto');

function _str(buf) {
  if (!buf) return '';
  if (typeof buf === 'string') return buf;
  try { return buf.toString('utf8'); } catch (_) { return ''; }
}

function _uint64(val) {
  if (typeof val === 'number') return val;
  if (typeof val === 'bigint') return Number(val);
  return 0;
}

// ─── HistorySyncNotification proto decoder ────────────────────────────────────
//
// HistorySyncNotification {
//   bytes  fileSha256                         = 1;
//   uint64 fileLength                         = 2;
//   bytes  mediaKey                           = 3;
//   bytes  fileEncSha256                      = 4;
//   string directPath                         = 5;
//   HistorySyncType syncType                  = 6;
//   uint32 chunkOrder                         = 7;
//   string originalMessageId                  = 8;
//   uint32 progress                           = 9;
//   bytes  initialHistBootstrapInlinePayload  = 10;
// }

function decodeHistorySyncNotification(buf) {
  if (!buf || !buf.length) return null;
  try {
    const f = _decodeFields(buf);
    return {
      fileSha256:                        f[1]  || null,
      fileLength:                        _uint64(f[2]),
      mediaKey:                          f[3]  || null,
      fileEncSha256:                     f[4]  || null,
      directPath:                        _str(f[5]),
      syncType:                          typeof f[6] === 'number' ? f[6] : 0,
      chunkOrder:                        typeof f[7] === 'number' ? f[7] : 0,
      originalMessageId:                 _str(f[8]),
      progress:                          typeof f[9] === 'number' ? f[9] : 0,
      oldestMsgInChunkTimestampSec:      _uint64(f[10]),
      // Field 11, not 10.
      initialHistBootstrapInlinePayload: Buffer.isBuffer(f[11]) ? f[11] : null,
      peerDataRequestSessionId:          _str(f[12]),
      encHandle:                         _str(f[14])
    };
  } catch (e) {
    return null;
  }
}

// ─── AppStateSyncKeyShare decoder ─────────────────────────────────────────────
//
// AppStateSyncKeyShare  { repeated AppStateSyncKeyData keys=1 }
// AppStateSyncKeyData   { AppStateSyncKeyId keyId=1; AppStateSyncKey data=2 }
// AppStateSyncKeyId     { bytes keyId=1 }
// AppStateSyncKey       { bytes keyData=1; bytes fingerprint=2; int64 timestamp=3 }

function decodeAppStateSyncKeyShare(buf) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const f    = _decodeFields(buf);
    const keys = [];
    if (f[1]) {
      const kBufs = Array.isArray(f[1]) ? f[1] : [f[1]];
      for (const kb of kBufs) {
        if (!Buffer.isBuffer(kb)) continue;
        const kf      = _decodeFields(kb);
        const idFields   = kf[1] ? _decodeFields(kf[1]) : null;
        const dataFields = kf[2] ? _decodeFields(kf[2]) : null;
        const keyId  = idFields   ? (idFields[1]   ? Buffer.from(idFields[1]).toString('hex')   : null) : null;
        const keyData = dataFields ? (dataFields[1] ? Buffer.from(dataFields[1])                 : null) : null;
        const ts      = dataFields ? _uint64(dataFields[3]) : 0;
        if (keyId && keyData) keys.push({ keyId, keyData, timestamp: ts });
      }
    }
    return { keys };
  } catch (_) { return null; }
}

// ─── HistorySync proto decoder ────────────────────────────────────────────────

function decodeMessageKey(buf) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const f = _decodeFields(buf);
    return {
      remoteJid:   _str(f[1]),
      fromMe:      !!f[2],
      id:          _str(f[3]),
      participant: _str(f[4]) || undefined
    };
  } catch (_) { return null; }
}

const _list = v => (v === undefined ? [] : (Array.isArray(v) ? v : [v]));

// WebMessageInfo { key=1, message=2, messageTimestamp=3, status=4,
// participant=5, messageC2STimestamp=6, starred=17, broadcast=18, pushName=19,
// messageStubType=24, messageStubParameters=26, ephemeralStartTimestamp=32,
// ephemeralDuration=33 }
function decodeWebMessageInfo(buf) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const f = _decodeFields(buf);
    let message;
    if (Buffer.isBuffer(f[2]) && f[2].length) {
      try { message = decodeMessageContainer(f[2]); } catch (_) { message = { type: 'unknown' }; }
    }
    const stubParams = _list(f[26]).map(_str);
    return {
      key:              decodeMessageKey(f[1]),
      message,
      messageTimestamp: _uint64(f[3]),
      status:           typeof f[4] === 'number' ? f[4] : 0,
      // Five is participant and the push name is nineteen. The name was read
      // from five, so it came back as the sender's JID wherever one was set and
      // as nothing wherever it was not.
      participant:      _str(f[5])  || undefined,
      pushName:         _str(f[19]) || undefined,
      messageC2STimestamp: f[6] != null ? _uint64(f[6]) : undefined,
      starred:          f[17] ? true : undefined,
      broadcast:        f[18] ? true : undefined,
      messageStubType:  typeof f[24] === 'number' ? f[24] : undefined,
      messageStubParameters: stubParams.length ? stubParams : undefined,
      ephemeralStartTimestamp: f[32] != null ? _uint64(f[32]) : undefined,
      ephemeralDuration: typeof f[33] === 'number' ? f[33] : undefined
    };
  } catch (_) { return null; }
}

function decodeHistorySyncMsg(buf) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const f = _decodeFields(buf);
    if (!f[1]) return null;
    const info = decodeWebMessageInfo(f[1]);
    if (info && f[2] != null) info.msgOrderId = _uint64(f[2]);
    return info;
  } catch (_) { return null; }
}

// Conversation — field numbers verified against WAProto.proto
// v2.3000.1029496320
function decodeConversation(buf) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const f = _decodeFields(buf);
    const messages = [];
    if (f[2]) {
      const msgBufs = Array.isArray(f[2]) ? f[2] : [f[2]];
      for (const mb of msgBufs) {
        if (Buffer.isBuffer(mb)) {
          const m = decodeHistorySyncMsg(mb);
          if (m) messages.push(m);
        }
      }
    }
    return {
      id:               _str(f[1]),
      messages,
      newJid:           _str(f[3])  || undefined,
      oldJid:           _str(f[4])  || undefined,
      lastMsgTimestamp: _uint64(f[5]),
      unreadCount:      typeof f[6]  === 'number' ? f[6]  : 0,

      // Ephemeral: field 9 in v2.3000.x (was 17 in old proto — FIXED)
      ephemeralExpiry:  typeof f[9]  === 'number' ? f[9]  : undefined,

      // Name / display: fields 13 and 38 in v2.3000.x (were 11/12 — FIXED)
      name:             _str(f[13]) || undefined,
      displayName:      _str(f[38]) || undefined,

      // tcToken fields — all three were completely missing before (ADDED)
      // field 21: raw trusted-contact token bytes (Buffer), attached to <tctoken> node on send
      // field 22: server-assigned timestamp for the token (used for expiry check)
      // field 28: sender-side timestamp (used by shouldSendNewTcToken bucket check)
      tcToken:               Buffer.isBuffer(f[21]) && f[21].length ? f[21] : undefined,
      tcTokenTimestamp:      f[22] != null ? _uint64(f[22]) : undefined,
      tcTokenSenderTimestamp: f[28] != null ? _uint64(f[28]) : undefined,

      // Identity key for the contact's primary device (field 23)
      contactPrimaryIdentityKey: Buffer.isBuffer(f[23]) && f[23].length ? f[23] : undefined,

      // pnJid / lidJid / username: fields 39/42/43 in v2.3000.x (were 18/19/28 — FIXED)
      // NOTE: field 28 was previously read as 'username' — that was wrong AND collided
      // with tcTokenSenderTimestamp above. username is correctly at field 43.
      pnJid:    _str(f[39]) || undefined,
      lidJid:   _str(f[42]) || undefined,
      username: _str(f[43]) || undefined,

      // Extra useful flags
      archived:   !!f[16],
      pinned:     typeof f[24] === 'number' ? f[24] : undefined,
      suspended:  !!f[29],
      terminated: !!f[30],

      readOnly:              f[7]  ? true : undefined,
      endOfHistoryTransfer:  f[8]  ? true : undefined,
      ephemeralSettingTimestamp: f[10] != null ? _uint64(f[10]) : undefined,
      conversationTimestamp: f[12] != null ? _uint64(f[12]) : undefined,
      notSpam:               f[15] ? true : undefined,
      unreadMentionCount:    typeof f[18] === 'number' ? f[18] : undefined,
      markedAsUnread:        f[19] ? true : undefined,
      // GroupParticipant { userJID=1, rank=2 }: rank 1 is admin, 2 superadmin.
      participants: (() => {
        const out = [];
        for (const pb of _list(f[20])) {
          if (!Buffer.isBuffer(pb)) continue;
          const p = _decodeFields(pb);
          if (p[1]) out.push({ jid: _str(p[1]), rank: typeof p[2] === 'number' ? p[2] : 0 });
        }
        return out.length ? out : undefined;
      })(),
      // When the mute ends, in ms; -1 is a mute with no end.
      muteEndTime:  f[25] != null ? _uint64(f[25]) : undefined,
      createdAt:    f[31] != null ? _uint64(f[31]) : undefined,
      createdBy:    _str(f[32]) || undefined,
      description:  _str(f[33]) || undefined,
    };
  } catch (_) { return null; }
}

function decodePushName(buf) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const f = _decodeFields(buf);
    return { id: _str(f[1]), pushname: _str(f[2]) };
  } catch (_) { return null; }
}

function decodeLidPnMapping(buf) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const f = _decodeFields(buf);
    return { pnJid: _str(f[1]), lidJid: _str(f[2]) };
  } catch (_) { return null; }
}

//
// HistorySync {
//   HistorySyncType syncType                        = 1
//   repeated Conversation conversations             = 2
//   repeated object statusV3Messages                = 3
//   repeated PushName pushnames                     = 4
//   uint32 progress                                 = 5
//   repeated PhoneNumberToLidMapping lidPnMappings  = 10
// }
//
function decodeHistorySync(buf) {
  if (!buf || !buf.length) return null;
  try {
    const f = _decodeFields(buf);

    // Five is chunkOrder and six is progress — this read five as the progress
    // and never looked at six, so every chunk reported its ordinal as a
    // percentage.
    const syncType   = typeof f[1] === 'number' ? f[1] : 0;
    const chunkOrder = typeof f[5] === 'number' ? f[5] : 0;
    const progress   = typeof f[6] === 'number' ? f[6] : 0;

    const conversations = [];
    if (f[2]) {
      const convBufs = Array.isArray(f[2]) ? f[2] : [f[2]];
      for (const cb of convBufs) {
        if (Buffer.isBuffer(cb)) {
          const c = decodeConversation(cb);
          if (c && c.id) conversations.push(c);
        }
      }
    }

    // Pushnames are field 7. Four is not a field of HistorySync at all, so this
    // read undefined every time and a PUSH_NAME sync — whose entire content is
    // this list — always arrived empty.
    const pushnames = [];
    if (f[7]) {
      const pnBufs = Array.isArray(f[7]) ? f[7] : [f[7]];
      for (const pb of pnBufs) {
        if (Buffer.isBuffer(pb)) {
          const p = decodePushName(pb);
          if (p && p.id) pushnames.push(p);
        }
      }
    }

    // phoneNumberToLidMappings is field 15.
    const lidPnMappings = [];
    if (f[15]) {
      const mapBufs = Array.isArray(f[15]) ? f[15] : [f[15]];
      for (const mb of mapBufs) {
        if (Buffer.isBuffer(mb)) {
          const m = decodeLidPnMapping(mb);
          if (m && (m.pnJid || m.lidJid)) lidPnMappings.push(m);
        }
      }
    }

    // nctSalt is field 19, companionMetaNonce 16 and globalSettings 8.
    const nctSalt = Buffer.isBuffer(f[19]) && f[19].length ? f[19] : null;
    const companionMetaNonce = _str(f[16]) || null;
    let globalSettings = null;
    if (Buffer.isBuffer(f[8]) && f[8].length) {
      // GlobalSettings { disappearingModeDuration=9, disappearingModeTimestamp=10,
      // autoUnarchiveChats=14, chatDbLidMigrationTimestamp=20 }
      const g = _decodeFields(f[8]);
      globalSettings = {
        disappearingModeDuration:    typeof g[9]  === 'number' ? g[9] : undefined,
        disappearingModeTimestamp:   g[10] != null ? _uint64(g[10]) : undefined,
        autoUnarchiveChats:          g[14] != null ? !!g[14] : undefined,
        chatDbLidMigrationTimestamp: g[20] != null ? _uint64(g[20]) : undefined
      };
    }

    return {
      syncType, progress, chunkOrder, conversations, pushnames, lidPnMappings,
      nctSalt, companionMetaNonce, globalSettings
    };
  } catch (e) {
    return null;
  }
}

// ─── Crypto helpers ───────────────────────────────────────────────────────────

function deriveHistoryKeys(mediaKeyBuf) {
  const ikm  = Buffer.isBuffer(mediaKeyBuf) ? mediaKeyBuf : Buffer.from(mediaKeyBuf);
  const info = Buffer.from(HISTORY_HKDF_INFO, 'utf8');
  const expanded = hkdfSha256(ikm, Buffer.alloc(0), info, EXPANDED_SIZE);
  return {
    iv:        expanded.slice(0, IV_LEN),
    cipherKey: expanded.slice(IV_LEN, IV_LEN + KEY_LEN),
    macKey:    expanded.slice(IV_LEN + KEY_LEN, IV_LEN + KEY_LEN * 2)
  };
}

function decryptHistoryBlob(encryptedWithMac, mediaKeyBuf) {
  const { iv, cipherKey, macKey } = deriveHistoryKeys(mediaKeyBuf);
  const ciphertext = encryptedWithMac.slice(0, -MAC_LEN);
  const mac        = encryptedWithMac.slice(-MAC_LEN);

  const expectedMac = crypto.createHmac('sha256', macKey)
    .update(iv)
    .update(ciphertext)
    .digest()
    .slice(0, MAC_LEN);

  if (!crypto.timingSafeEqual(mac, expectedMac)) {
    throw new Boom('History blob MAC verification failed — wrong key or corrupted data', { statusCode: 400 });
  }

  const decipher = crypto.createDecipheriv('aes-256-cbc', cipherKey, iv);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

// ─── Network helpers ──────────────────────────────────────────────────────────

function downloadUrl(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const driver = parsed.protocol === 'https:' ? https : http;
    const chunks = [];

    // History only ever reaches a companion device, and the CDN treats a
    // companion as a browser: it wants an Origin, and a mobile WhatsApp
    // User-Agent against a web-issued blob is a mismatch it can refuse.
    const req = driver.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 ' +
                      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Origin':     'https://web.whatsapp.com',
        'Accept':     '*/*'
      }
    }, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        const location = res.headers['location'];
        res.resume();
        if (location) return resolve(downloadUrl(location));
        return reject(new Boom('Redirect with no Location header', { statusCode: 502 }));
      }
      if (res.statusCode !== 200) {
        reject(new Boom('History CDN download failed: HTTP ' + res.statusCode, { statusCode: statusFrom(res.statusCode) }));
        res.resume();
        return;
      }
      res.on('data',  c  => chunks.push(c));
      res.on('end',   () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });

    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Boom('History CDN download timed out', { statusCode: 408 })));
  });
}

function inflateBuffer(buf) {
  return new Promise((resolve, reject) => {
    zlib.inflate(buf, (err, result) => {
      if (!err) return resolve(result);
      zlib.inflateRaw(buf, (err2, result2) => {
        if (!err2) return resolve(result2);
        reject(new Boom('zlib inflate failed: ' + err.message, { statusCode: 400 }));
      });
    });
  });
}

// ─── Persistence ──────────────────────────────────────────────────────────────

function _ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function _readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) { return null; }
}

// `compact` writes without indentation, for the files that grow with history.
function _writeJsonSafe(filePath, data, compact) {
  try {
    _ensureDir(path.dirname(filePath));
    writeFileAtomic(filePath, compact ? JSON.stringify(data) : JSON.stringify(data, null, 2), { sync: !compact });
  } catch (_) {}
}

/**
 * Persist app-state sync keys to {phone}.appStateKeys.json
 */
function saveAppStateSyncKeys(sessionDir, phone, keyShare) {
  if (!keyShare || !keyShare.keys || !keyShare.keys.length) return;
  const file     = path.join(sessionDir, phone + '.appStateKeys.json');
  const existing = _readJsonSafe(file) || {};
  for (const k of keyShare.keys) {
    if (!k.keyId || !k.keyData) continue;
    const keyData = Buffer.from(k.keyData).toString('base64');
    const held    = existing[k.keyId];
    // A key we already hold does not change; what was sealed under it would
    // stop opening.
    if (held && held.keyData && held.keyData !== keyData) continue;
    existing[k.keyId] = Object.assign({}, held, { keyData, timestamp: k.timestamp || 0 });
  }
  _writeJsonSafe(file, existing);
}

/**
 * Move a companion's keys out of {phone}.appStateKeys.json, where they were kept
 * beside the registered number's own, to {phone}.web.appStateKeys.json. A key the
 * registered number made for itself says so in `source` and stays.
 */
function adoptCompanionAppStateKeys(sessionDir, phone) {
  const shared = path.join(sessionDir, phone + '.appStateKeys.json');
  const own    = path.join(sessionDir, phone + '.web.appStateKeys.json');
  if (fs.existsSync(own)) return;
  const keys = _readJsonSafe(shared);
  if (!keys) return;
  const all  = Object.entries(keys);
  const mine = all.filter(([, k]) => k && k.source !== 'primary_bootstrap');
  if (!mine.length) return;
  try {
    if (mine.length === all.length) fs.renameSync(shared, own);
    else _writeJsonSafe(own, Object.fromEntries(mine));
  } catch (_) {}
}

/**
 * Load all persisted app-state sync keys.
 * Returns { [keyIdHex]: { keyData: Buffer, timestamp: number } }
 */
function loadAppStateSyncKeys(sessionDir, phone) {
  const file = path.join(sessionDir, phone + '.appStateKeys.json');
  const raw  = _readJsonSafe(file) || {};
  const out  = {};
  for (const [id, v] of Object.entries(raw)) {
    out[id] = {
      keyData:   Buffer.from(v.keyData, 'base64'),
      timestamp: v.timestamp || 0
    };
  }
  return out;
}

/**
 * Merge HistorySync data into on-disk files.
 *
 * {phone}.history.json schema:
 * {
 *   phone, syncTime,
 *   chats:     { [jid]: { id, name, displayName, unreadCount, lastMsgTimestamp, messageCount,
 *                          tcToken, tcTokenTimestamp, tcTokenSenderTimestamp } }
 *   contacts:  { [jid]: { id, name, displayName, username, pnJid, lidJid } }
 *   pushNames: { [jid]: string }
 *   lidPnMap:  { [lid]: pn }
 *   pnLidMap:  { [pn]: lid }
 * }
 *
 * {phone}.messages.json schema:
 * {
 *   [msgId]: { id, chatId, fromMe, fromJid, timestamp, pushName, status }
 * }
 *
 * NOTE: tcToken is stored as base64 string so it survives JSON serialization.
 * TcTokenStore reads it back as Buffer — see _seedTcTokensFromHistory() in Client.js.
 */
// A copy fit for JSON: Buffers become base64 strings, nothing else changes.
function _jsonSafe(v) {
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return Buffer.from(v).toString('base64');
  if (Array.isArray(v)) return v.map(_jsonSafe);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = _jsonSafe(x);
    return out;
  }
  return v;
}

// What of a message is written to disk: everything but byte strings over
// 1 KiB. Those are thumbnails and raw payloads; a history full of photos made
// messages.json hundreds of megabytes and ran a 1 GiB host out of memory. The
// keys and digests a download needs are 32 bytes and are kept. Thumbnails are
// still in the history_sync event.
const MAX_STORED_BYTES = 1024;
function _storable(v) {
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) {
    return v.length > MAX_STORED_BYTES ? undefined : Buffer.from(v).toString('base64');
  }
  if (Array.isArray(v)) return v.map(_storable).filter(x => x !== undefined);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) {
      const y = x === undefined ? undefined : _storable(x);
      if (y !== undefined) out[k] = y;
    }
    return out;
  }
  return v;
}

// A messages.json written by 5.41.3 kept every thumbnail and raw edit as
// base64. Those fields are dropped when the file is next read, by name, so a
// long text message is never cut.
const _HEAVY_KEYS = new Set(['jpegThumbnail', 'thumbnail', 'thumbnailJpeg', 'editedMessageRaw', 'axolotlBytes']);
function _dropStoredThumbnails(v) {
  if (!v || typeof v !== 'object') return;
  if (Array.isArray(v)) { for (const x of v) _dropStoredThumbnails(x); return; }
  for (const k of Object.keys(v)) {
    const x = v[k];
    if (_HEAVY_KEYS.has(k) && typeof x === 'string' && x.length > MAX_STORED_BYTES * 4 / 3) delete v[k];
    else if (x && typeof x === 'object') _dropStoredThumbnails(x);
  }
}

// The heavy fields cut out of the text before it is parsed, so a large old
// file never becomes objects holding them.
const _HEAVY_FIELD_RE = new RegExp(
  '"(?:' + [..._HEAVY_KEYS].join('|') + ')"\\s*:\\s*"[A-Za-z0-9+/=]{' + Math.ceil(MAX_STORED_BYTES * 4 / 3) + ',}",?', 'g');

// A large file is read a mebibyte at a time with the heavy fields cut out as
// it goes, so the old file is never in memory whole.
const _HEAVY_FIELD_START_RE = new RegExp('"(?:' + [..._HEAVY_KEYS].join('|') + ')"\\s*:\\s*"[A-Za-z0-9+/=]*$');
function _readStripped(filePath) {
  const { StringDecoder } = require('string_decoder');
  const decoder = new StringDecoder('utf8');
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.allocUnsafe(1048576);
  const out = [];
  let carry = '';
  try {
    for (;;) {
      const n = fs.readSync(fd, buf, 0, buf.length, null);
      if (!n) break;
      let text = carry + decoder.write(buf.subarray(0, n));
      text = text.replace(_HEAVY_FIELD_RE, '');
      // A heavy field cut off at the end of this piece waits for the next one.
      const open = text.match(_HEAVY_FIELD_START_RE);
      if (open) { carry = text.slice(open.index); text = text.slice(0, open.index); } else carry = '';
      out.push(text);
    }
    out.push((carry + decoder.end()).replace(_HEAVY_FIELD_RE, ''));
  } finally { fs.closeSync(fd); }
  return out.join('').replace(/,(\s*[}\]])/g, '$1');
}

function _readMessagesFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return {};
    const big = fs.statSync(filePath).size > 4 * 1048576;
    const msgs = JSON.parse(big ? _readStripped(filePath) : fs.readFileSync(filePath, 'utf8'));
    _dropStoredThumbnails(msgs);
    return msgs && typeof msgs === 'object' ? msgs : {};
  } catch (_) { return {}; }
}

function mergeHistoryToStore(sessionDir, phone, syncData) {
  const histFile = path.join(sessionDir, phone + '.history.json');
  const msgFile  = path.join(sessionDir, phone + '.messages.json');

  const hist = _readJsonSafe(histFile) || {
    phone,
    syncTime:  null,
    chats:     {},
    contacts:  {},
    pushNames: {},
    lidPnMap:  {},
    pnLidMap:  {}
  };

  const msgs = _readMessagesFile(msgFile);

  // Push names
  for (const pn of (syncData.pushnames || [])) {
    if (pn.id && pn.pushname) hist.pushNames[pn.id] = pn.pushname;
  }

  // LID ↔ PN mappings
  for (const m of (syncData.lidPnMappings || [])) {
    if (m.lidJid && m.pnJid) {
      hist.lidPnMap[m.lidJid] = m.pnJid;
      hist.pnLidMap[m.pnJid]  = m.lidJid;
    }
  }

  // Conversations
  for (const conv of (syncData.conversations || [])) {
    if (!conv.id) continue;
    const jid = conv.id;

    // Upsert contact
    if (!hist.contacts[jid]) hist.contacts[jid] = { id: jid };
    const ct = hist.contacts[jid];
    if (conv.name)        ct.name        = conv.name;
    if (conv.displayName) ct.displayName = conv.displayName;
    if (conv.username)    ct.username    = conv.username;
    if (conv.pnJid)       ct.pnJid       = conv.pnJid;
    if (conv.lidJid)      ct.lidJid      = conv.lidJid;

    // Cross-populate LID ↔ PN from conversation
    if (conv.pnJid && conv.lidJid) {
      hist.lidPnMap[conv.lidJid] = conv.pnJid;
      hist.pnLidMap[conv.pnJid]  = conv.lidJid;
    }

    // Upsert chat
    if (!hist.chats[jid]) hist.chats[jid] = { id: jid, messageCount: 0 };
    const chat = hist.chats[jid];
    if (conv.name)             chat.name             = conv.name;
    if (conv.displayName)      chat.displayName      = conv.displayName;
    if (conv.lastMsgTimestamp) chat.lastMsgTimestamp = conv.lastMsgTimestamp;
    if (conv.unreadCount)      chat.unreadCount      = conv.unreadCount;
    if (conv.ephemeralExpiry)  chat.ephemeralExpiry  = conv.ephemeralExpiry;
    for (const k of ['archived', 'pinned', 'muteEndTime', 'markedAsUnread', 'readOnly',
      'conversationTimestamp', 'participants', 'description', 'createdAt', 'createdBy']) {
      if (conv[k] !== undefined && conv[k] !== false) chat[k] = _jsonSafe(conv[k]);
    }

    // Persist tcToken from history so Client._seedTcTokensFromHistory() can
    // populate TcTokenStore on connect — prevents error 463 on first send to
    // contacts that already have an established conversation.
    if (conv.tcToken) {
      chat.tcToken               = conv.tcToken.toString('base64');
      chat.tcTokenTimestamp      = conv.tcTokenTimestamp      || 0;
      chat.tcTokenSenderTimestamp = conv.tcTokenSenderTimestamp || 0;
    }

    // Messages
    for (const msgInfo of (conv.messages || [])) {
      if (!msgInfo || !msgInfo.key || !msgInfo.key.id) continue;
      const msgId = msgInfo.key.id;
      // A message saved before content was read has no `message`; fill it in.
      const known = msgs[msgId];
      if (known && known.message) continue;
      msgs[msgId] = {
        id:        msgId,
        chatId:    jid,
        fromMe:    !!msgInfo.key.fromMe,
        fromJid:   msgInfo.key.fromMe
          // A companion files its history under <phone>.web.
          ? (String(phone).replace(/\.web$/, '') + '@s.whatsapp.net')
          : (msgInfo.key.participant || msgInfo.participant || jid),
        timestamp: msgInfo.messageTimestamp,
        pushName:  msgInfo.pushName || undefined,
        status:    msgInfo.status   || 0,
        message:   msgInfo.message ? _storable(msgInfo.message) : undefined,
        starred:   msgInfo.starred,
        messageStubType: msgInfo.messageStubType,
        messageStubParameters: msgInfo.messageStubParameters
      };
      if (!known) chat.messageCount = (chat.messageCount || 0) + 1;
    }
  }

  hist.syncTime = new Date().toISOString();

  _writeJsonSafe(histFile, hist);
  _writeJsonSafe(msgFile,  msgs, true);

  return hist;
}

// ─── Main processing entry point ──────────────────────────────────────────────

/**
 * processHistorySyncNotification — download/decrypt/parse/save one history chunk.
 *
 * @param {object} notification   Decoded HistorySyncNotification (from MessageProto decoder)
 * @param {string} sessionDir     whalibmob session directory
 * @param {string} phone          Phone number digits only
 * @returns {Promise<object>}     Result object emitted in 'history_sync' event
 */
async function processHistorySyncNotification(notification, sessionDir, phone) {
  if (!notification) throw new Boom('processHistorySyncNotification: missing notification', { statusCode: 400 });

  const typeName = HistorySyncTypeName[notification.syncType] || String(notification.syncType);

  let decompressed;

  if (notification.initialHistBootstrapInlinePayload &&
      notification.initialHistBootstrapInlinePayload.length > 0) {
    // Inline payload — no network call needed (zlib-compressed HistorySync proto)
    decompressed = await inflateBuffer(notification.initialHistBootstrapInlinePayload);
  } else if (PAYLOADLESS_SYNC_TYPES.has(notification.syncType)) {
    // NO_HISTORY and MESSAGE_ACCESS_STATUS are statements, not chunks. There is
    // nothing to fetch and nothing went wrong, so answer with an empty result
    // rather than raising an error the caller can only log.
    return {
      syncType: notification.syncType,
      syncTypeName: typeName,
      progress: notification.progress || 0,
      chunkOrder: notification.chunkOrder || 0,
      chats: [], contacts: [], pushNames: [], lidPnMappings: [], conversations: [],
      nctSalt: null, companionMetaNonce: null, globalSettings: null, merged: null
    };
  } else {
    if (!notification.directPath || !notification.mediaKey) {
      throw new Boom('HistorySyncNotification missing directPath or mediaKey' +
        ' (syncType=' + typeName + ')', { statusCode: 400 });
    }

    const cdnUrl        = 'https://' + CDN_HOST + notification.directPath;
    const encryptedBlob = await downloadUrl(cdnUrl);

    // Verify fileEncSha256
    if (notification.fileEncSha256 && notification.fileEncSha256.length > 0) {
      const actualSha = crypto.createHash('sha256').update(encryptedBlob).digest();
      if (!actualSha.equals(notification.fileEncSha256)) {
        throw new Boom('History blob fileEncSha256 mismatch — data corrupted or wrong key', { statusCode: 400 });
      }
    }

    const plaintext = decryptHistoryBlob(encryptedBlob, notification.mediaKey);

    // Verify fileSha256
    if (notification.fileSha256 && notification.fileSha256.length > 0) {
      const actualSha = crypto.createHash('sha256').update(plaintext).digest();
      if (!actualSha.equals(notification.fileSha256)) {
        throw new Boom('History blob fileSha256 mismatch after decryption', { statusCode: 400 });
      }
    }

    decompressed = await inflateBuffer(plaintext);
  }

  const syncData = decodeHistorySync(decompressed);
  if (!syncData) throw new Boom('Failed to decode HistorySync protobuf', { statusCode: 400 });

  const merged = mergeHistoryToStore(sessionDir, phone, syncData);

  // Build lightweight summary for the event payload
  const chatSummary = (syncData.conversations || []).map(c => ({
    id:               c.id,
    name:             c.name || c.displayName || undefined,
    unreadCount:      c.unreadCount,
    lastMsgTimestamp: c.lastMsgTimestamp,
    messageCount:     (c.messages || []).length
  }));

  const contactSummary = (syncData.conversations || [])
    .filter(c => c.id)
    .map(c => ({
      id:          c.id,
      name:        c.name || c.displayName || undefined,
      username:    c.username || undefined,
      pnJid:       c.pnJid   || undefined,
      lidJid:      c.lidJid  || undefined
    }));

  return {
    syncType:      notification.syncType,
    syncTypeName:  typeName,
    progress:      notification.progress,
    chunkOrder:    notification.chunkOrder,
    chats:         chatSummary,
    contacts:      contactSummary,
    pushNames:     syncData.pushnames,
    lidPnMappings: syncData.lidPnMappings,
    // Every conversation as decoded, its messages with their content.
    conversations: syncData.conversations,
    nctSalt:            syncData.nctSalt,
    companionMetaNonce: syncData.companionMetaNonce,
    globalSettings:     syncData.globalSettings,
    merged
  };
}

// ─── Exports ──────────────────────────────────────────────────────────────────

module.exports = {
  processHistorySyncNotification,
  decodeHistorySyncNotification,
  decodeHistorySync,
  decodeWebMessageInfo,
  decodeAppStateSyncKeyShare,
  saveAppStateSyncKeys,
  adoptCompanionAppStateKeys,
  loadAppStateSyncKeys,
  mergeHistoryToStore,
  decryptHistoryBlob,
  deriveHistoryKeys,
  downloadUrl,
  inflateBuffer,
  HistorySyncType,
  HistorySyncTypeName
};
