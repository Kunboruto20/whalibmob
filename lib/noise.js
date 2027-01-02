'use strict';

const { Boom } = require('@hapi/boom');
const { statusFrom } = require('./errors');
const net          = require('net');
const { hkdfSha256 } = require('./hkdf');
const crypto       = require('crypto');
const EventEmitter = require('events');
const curveJs      = require('./curve');
const { sha256 }   = require('@noble/hashes/sha256');
const { MOBILE_PROLOGUE, WEB_PROLOGUE, WHATSAPP_HOST, WHATSAPP_PORT, WHATSAPP_FALLBACKS,
        platformForOs } = require('./constants');
const { encodeHandshakeClientHello, encodeHandshakeClientFinish,
        decodeServerHello, encodeClientPayload } = require('./proto');
const { dbg: _whaDbg } = require('./logger');
const { describeFailure, failureDetails } = require('./LoginFailure');
const { edgeHeader } = require('./EdgeRouting');
const { parsePhone, getCountryMeta, _verify: registrationFormat } = require('./Registration');

// Server certificate validator
// ServerHello.payload carries the certificate that authenticates the static
// Noise key the server presented in this handshake.

// The root of trust. A certificate that does not chain back to this key did
// not come from WhatsApp.
const NOISE_ROOT_CA_PUBLIC_KEY = Buffer.from(
  '142375574d0a587166aae71ebe516437c4a28b73e3695c6ce1f7f9545da8ee6b', 'hex'
);

function _pbReadVarint(buf, off) {
  let v = 0, shift = 0;
  while (off.pos < buf.length) {
    const b = buf[off.pos++];
    v |= (b & 0x7f) << shift;
    if (!(b & 0x80)) break;
    shift += 7;
  }
  return v;
}

function _pbReadFields(buf) {
  const fields = {};
  const off = { pos: 0 };
  while (off.pos < buf.length) {
    const tag = _pbReadVarint(buf, off);
    const fn  = tag >>> 3;
    const wt  = tag & 7;
    if (wt === 0) {
      fields[fn] = _pbReadVarint(buf, off);
    } else if (wt === 2) {
      const len = _pbReadVarint(buf, off);
      fields[fn] = buf.slice(off.pos, off.pos + len);
      off.pos += len;
    } else if (wt === 5) {
      off.pos += 4; // no message here uses fixed32/fixed64, but stepping over
    } else if (wt === 1) {
      off.pos += 8; // one costs nothing and keeps later fields readable
    } else {
      break; // unexpected wire type — stop parsing
    }
  }
  return fields;
}

function _certFail(what) {
  throw new Boom('WA server cert validation failed: ' + what, { statusCode: 502 });
}

function _certBytes(value, what) {
  if (!Buffer.isBuffer(value) || value.length === 0) _certFail('missing ' + what);
  return value;
}

// A public key travels either bare or behind the 0x05 Signal type byte. Accept
// both spellings so an encoding difference never reads as a forged key.
function _certKeyBytes(value, what) {
  const key = _certBytes(value, what);
  const bare = (key.length === 33 && key[0] === 0x05) ? key.slice(1) : key;
  if (bare.length !== 32) _certFail(what + ' is ' + bare.length + ' bytes, expected 32');
  return bare;
}

function _certVerifySignature(signerKey, details, signature, what) {
  const sig = _certBytes(signature, what + ' signature');
  if (sig.length !== 64) {
    _certFail(what + ' signature is ' + sig.length + ' bytes, expected 64');
  }
  if (!curveJs.verify(signerKey, details, sig)) {
    _certFail(what + ' has an invalid signature');
  }
}

// The certified key is what the rest of the handshake has been talking to.
function _certRequireBinding(certKey, serverStaticKey) {
  if (Buffer.compare(certKey, serverStaticKey) !== 0) {
    _certFail('certified key does not match the static key this server presented');
  }
}

// Flat NoiseCertificate: signed by the root CA, key in Details field 5.
function _validateFlatCert(cert, serverStaticKey) {
  const details = _certBytes(cert[1], 'certificate details');
  _certVerifySignature(NOISE_ROOT_CA_PUBLIC_KEY, details, cert[2], 'certificate');

  const det = _pbReadFields(details);
  _certRequireBinding(_certKeyBytes(det[5], 'certificate key'), serverStaticKey);
}

// CertChain: root CA signs the intermediate, the intermediate signs the leaf,
// and the leaf carries the key that must match the handshake.
function _validateCertChain(chain, serverStaticKey) {
  const intermediate = _pbReadFields(_certBytes(chain[2], 'intermediate certificate'));
  const intDetails   = _certBytes(intermediate[1], 'intermediate certificate details');
  _certVerifySignature(NOISE_ROOT_CA_PUBLIC_KEY, intDetails, intermediate[2],
    'intermediate certificate');

  const intDet = _pbReadFields(intDetails);
  if (intDet[2] !== undefined && intDet[2] !== 0) {
    _certFail('intermediate certificate was not issued by the root CA, issuerSerial=' + intDet[2]);
  }
  const intKey = _certKeyBytes(intDet[3], 'intermediate certificate key');

  const leaf       = _pbReadFields(_certBytes(chain[1], 'leaf certificate'));
  const leafDetail = _certBytes(leaf[1], 'leaf certificate details');
  _certVerifySignature(intKey, leafDetail, leaf[2], 'leaf certificate');

  const leafDet = _pbReadFields(leafDetail);
  if (leafDet[2] === undefined) _certFail('missing leaf certificate issuerSerial');
  if (intDet[1] === undefined)  _certFail('missing intermediate certificate serial');
  if (leafDet[2] !== intDet[1]) {
    _certFail('leaf certificate was not issued by the intermediate');
  }

  _certRequireBinding(_certKeyBytes(leafDet[3], 'leaf certificate key'), serverStaticKey);
}

// payloadBuf is the decrypted ServerHello.payload, serverStaticKey the static
// key decrypted out of the same ServerHello.
function validateServerCert(payloadBuf, serverStaticKey) {
  if (!Buffer.isBuffer(payloadBuf) || payloadBuf.length === 0) {
    _certFail('the server sent no certificate');
  }
  const staticKey = _certKeyBytes(serverStaticKey, 'server static key');
  const fields    = _pbReadFields(payloadBuf);

  // Tell the two shapes apart by what sits in field 2: a flat certificate keeps
  // its own 64-byte signature there, a chain keeps a whole nested certificate,
  // which is always longer.
  const flat = Buffer.isBuffer(fields[1]) &&
               Buffer.isBuffer(fields[2]) &&
               fields[2].length === 64;

  if (flat) _validateFlatCert(fields, staticKey);
  else      _validateCertChain(fields, staticKey);
}

// ClientPayload enum values
// ClientPayload.ConnectType, ClientPayload.ConnectReason and
// ClientPayload.UserAgent.DeviceType.
const CONNECT_TYPE_WIFI               = 1;  // WIFI_UNKNOWN
const CONNECT_REASON_USER_ACTIVATED   = 1;
// What Android writes unless the app was reopened within ten seconds of a drop.
const CONNECT_REASON_UNKNOWN          = 6;
const DEVICE_TYPE_PHONE               = 0;

// What the login says about the phone and its SIM. An Android session that knows
// its Build.DEVICE writes the fields the way the app reads them: the internal
// name, the full build of a Samsung, a three-digit MNC and the fdid as
// registration sent it. iOS, and sessions made before the internal name was
// kept, go on announcing what they always have.
function loginPhone(store) {
  const device = store.device || {};
  const { cc } = parsePhone(store.phoneNumber);
  // The SIM and the locale this number was registered with, when it names them.
  const meta = getCountryMeta(cc, store);
  if (device.os !== 'android' || !device.codename) {
    return { mcc: meta.mcc, mnc: meta.mnc, lg: meta.lg, lc: meta.lc, device: device.model,
      osBuildNumber: device.osBuildNumber, phoneId: store.fdid.toUpperCase() };
  }
  return { mcc: meta.mcc, mnc: registrationFormat.mnc3(meta.mnc), lg: meta.lg, lc: meta.lc, device: device.codename,
    osBuildNumber: /^samsung$/i.test(device.manufacturer) && device.osBuildIncremental
      ? device.osBuildNumber + '.' + device.osBuildIncremental : device.osBuildNumber,
    phoneId: store.fdid.toLowerCase() };
}

// The ClientPayload of a phone login.
function buildLoginPayload(store, version, reconnect) {
  const _device = store.device || {};
  const _phone  = loginPhone(store);
  const android = _device.os === 'android';
  return encodeClientPayload({
    username:           BigInt(store.phoneNumber),
    passive:            false,
    // A session starts out named "User" because the store needs something
    // there, not because the account is called that.
    pushName:           (store.registered && store.name &&
                         store.name !== 'User') ? store.name : null,
    shortConnect:       reconnect,
    // ConnectType is a closed set — 0 CELLULAR_UNKNOWN, 1 WIFI_UNKNOWN, and
    // 100-112 for the named cellular radios.
    connectType:        CONNECT_TYPE_WIFI,
    connectReason:      android ? CONNECT_REASON_UNKNOWN : CONNECT_REASON_USER_ACTIVATED,
    connectAttemptCount: (store.connectAttemptCount || 0),
    // Android names a device only when it is a linked one, and says that its
    // chats are kept by LID. iOS is left as it was.
    device:             android ? undefined : 0,
    lidDbMigrated:      android ? true : undefined,
    oc:                 false,
    // A real client always sends these.
    sessionId:          crypto.randomBytes(4).readUInt32BE(0) & 0x7fffffff,
    lc:                 (store.connectionLc || 0),
    yearClass:          yearClassFromRam(_device.ram),
    memClass:           memClassFromRam(_device.ram),
    // The remaining fields a real client always writes.
    dnsSource:          { dnsMethod: require('./socks').socksProxyUrl() ? 7 : 0, appCached: false },
    trafficAnonymization: 0,
    connectionSequenceInfo: 5,
    // Android writes sessionId and connectionSequenceInfo as the schema has them,
    // four bytes each. iOS is left as it was.
    fixedSession:       android,
    // paaLink (field 44) — the real 2.26.44.90 client writes this bool on
    // every fresh phone login as false; matching it keeps the payload's
    // field-set indistinguishable from the native client's.
    paaLink:            false,
    userAgent: {
      // Which client this says it is.
      platform:        platformForOs(_device.os, _device.business),
      // The version the session was registered with, unless WA_VERSION says
      // otherwise.
      version,
      // The real carrier and locale, derived from the number, on both
      // platforms, so the login never carries the telltale '000'/'000'.
      mcc:             _phone.mcc,
      mnc:             _phone.mnc,
      osVersion:       _device.osVersion,
      manufacturer:    _device.manufacturer,
      device:          _phone.device,
      osBuildNumber:   _phone.osBuildNumber,
      phoneId:         _phone.phoneId,
      releaseChannel:  0,
      localeLanguage:  _phone.lg,
      localeCountry:   _phone.lc,
      // Build.BOARD (14→13): sent only when the profile carries one, as the
      // native client does.
      deviceBoard:     _device.board || undefined,
      deviceExpId:     store.deviceId
        ? store.deviceId.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '').toLowerCase()
        : undefined,
      // DeviceType enum (field 15): PHONE. Every profile shipped here is a
      // phone — the numeric `deviceModelType` on the profiles is unrelated
      // to this and is read by nothing.
      deviceType:      DEVICE_TYPE_PHONE,
      deviceModelType: _device.modelId
    }
  });
}

// ClientPayload yearClass (field 36) and memClass (field 37): stationary device
// performance classes the native client derives from RAM/CPU and caches once
// per install.
function yearClassFromRam(ramGiB) {
  const bytes = Number(ramGiB) * 1073741824;
  if (!Number.isFinite(bytes) || bytes <= 0) return 2015;
  if (bytes <=  805306368) return 2010;   // ≤ 768 MiB
  if (bytes <= 1073741824) return 2012;   // ≤ 1 GiB
  if (bytes <= 1610612736) return 2013;   // ≤ 1.5 GiB
  if (bytes <= 2147483648) return 2013;   // ≤ 2 GiB
  if (bytes <= 3221225472) return 2014;   // ≤ 3 GiB
  if (bytes <= 5368709120) return 2015;   // ≤ 5 GiB
  return 2016;                            // > 5 GiB
}

function memClassFromRam(ramGiB) {
  const g = Number(ramGiB);
  if (!Number.isFinite(g) || g <= 0) return 256;
  if (g < 1) return 48;
  if (g < 2) return 96;
  if (g < 3) return 128;
  if (g < 4) return 192;
  return 256;
}

// ─── Curve25519 DH helpers ───────────────────────────────────────────────────

function stripKeyPrefix(pub) {
  if (pub.length === 33 && pub[0] === 0x05) return pub.slice(1);
  if (pub.length === 32) return pub;
  throw new Boom('Invalid DH public key length: ' + pub.length, { statusCode: 400 });
}

function dhShared(privKey32, pubKey) {
  return Buffer.from(curveJs.sharedKey(privKey32, stripKeyPrefix(pubKey)));
}

// ─── Noise_XX_25519_AESGCM_SHA256 ────────────────────────────────────────────

const NOISE_MODE = 'Noise_XX_25519_AESGCM_SHA256\0\0\0\0';
// With the server's key already known: our login goes in the first message.
const NOISE_IK   = 'Noise_IK_25519_AESGCM_SHA256\0\0\0\0';
// When that key has changed meanwhile, the server goes on from our first message.
const NOISE_XX_FALLBACK = 'Noise_XXfallback_25519_AESGCM_SHA256';
// How long the server may take to accept a login that used what an earlier one
// left, before it is made again without.
const SHORT_HANDSHAKE_MS = 10000;

function hash256(data) {
  return Buffer.from(sha256(data));
}

function aesgcmEncrypt(key, counter, plaintext, aad) {
  const iv = Buffer.alloc(12);
  iv.writeBigUInt64BE(BigInt(counter), 4);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aad) cipher.setAAD(aad);
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([enc, tag]);
}

function aesgcmDecrypt(key, counter, ciphertext, aad) {
  const iv  = Buffer.alloc(12);
  iv.writeBigUInt64BE(BigInt(counter), 4);
  const tag  = ciphertext.slice(ciphertext.length - 16);
  const data = ciphertext.slice(0, ciphertext.length - 16);
  const dec  = crypto.createDecipheriv('aes-256-gcm', key, iv);
  dec.setAuthTag(tag);
  if (aad) dec.setAAD(aad);
  return Buffer.concat([dec.update(data), dec.final()]);
}

function deriveHkdf(salt, ikm, length) {
  return hkdfSha256(ikm, salt, new Uint8Array(0), length);
}

class NoiseState {
  // The prologue is mixed into the handshake hash, so mobile and web produce
  // different transcripts from the first byte and a payload built for one
  // edition can never authenticate against the other.
  constructor(prologue, name) {
    // Noise spec: a name of up to 32 bytes is used as it is, padded with zeros;
    // a longer one is hashed.
    const nameBytes = Buffer.from(name || NOISE_MODE, 'utf8');
    const modeBytes = nameBytes.length > 32 ? hash256(nameBytes) : nameBytes;
    this.h       = modeBytes;
    this.ck      = Buffer.from(modeBytes);
    this.key     = null;  // single key for both enc+dec during handshake
    this.counter = 0;     // single counter for both encrypt+decrypt
    this.hash(prologue || MOBILE_PROLOGUE);
  }

  hash(data) {
    this.h = hash256(Buffer.concat([this.h, data]));
  }

  mixKey(dhResult) {
    const derived = deriveHkdf(this.ck, dhResult, 64);
    this.ck      = derived.slice(0, 32);
    this.key     = derived.slice(32, 64);
    this.counter = 0;
  }

  encryptWithAd(plaintext) {
    const ciphertext = aesgcmEncrypt(this.key, this.counter++, plaintext, this.h);
    this.hash(ciphertext);
    return ciphertext;
  }

  decryptWithAd(ciphertext) {
    const plaintext = aesgcmDecrypt(this.key, this.counter++, ciphertext, this.h);
    this.hash(ciphertext);
    return plaintext;
  }

  split() {
    const derived = deriveHkdf(this.ck, Buffer.alloc(0), 64);
    return {
      writeKey: derived.slice(0, 32),
      readKey:  derived.slice(32, 64)
    };
  }
}

// ─── Frame helpers ────────────────────────────────────────────────────────────

// A frame is a 3-byte big-endian length followed by that many bytes, and the
// wire is symmetric: what we write is shaped exactly like what we read below.
const FRAME_HEADER_SIZE = 3;
const MAX_FRAME_LENGTH  = 0xffffff; // what a 3-byte length can express

function makeFrame(payload) {
  const len = payload.length;
  if (len > MAX_FRAME_LENGTH) {
    // Silently truncating the length here would desync the stream for good.
    throw new Boom('Frame length ' + len + ' exceeds ' + MAX_FRAME_LENGTH, { statusCode: 413 });
  }
  const header = Buffer.alloc(FRAME_HEADER_SIZE);
  header[0] = (len >>> 16) & 0xff;
  header[1] = (len >>>  8) & 0xff;
  header[2] =  len         & 0xff;
  return Buffer.concat([header, payload]);
}

function readFrameLength(data) {
  if (data.length < FRAME_HEADER_SIZE) return -1;
  return (data[0] << 16) | (data[1] << 8) | data[2];
}

// Handshake trace
// The handshake runs before there are stanzas to log, so without this the debug
// output jumps from "connecting" to either a secured channel or an error with
// nothing in between — and when it fails, nothing to say which step it got to.
function _hsKey(buf) {
  if (!Buffer.isBuffer(buf)) return String(buf);
  return buf.toString('hex') + ' (' + buf.length + 'B)';
}

function _hsSize(buf) {
  return Buffer.isBuffer(buf) ? buf.length + 'B' : 'absent';
}

// How long an address may take to open before the next one is tried beside it.
const NEXT_ADDRESS_MS = 4000;
// The address that opened last in this process, and one that opened but closed
// before the login was through: the first to try next, and the last.
let lastAddress = null, deadAddress = null;

function mobileAddresses() {
  const list = [{ host: WHATSAPP_HOST, port: WHATSAPP_PORT }].concat(WHATSAPP_FALLBACKS)
    .map(at => (at.edge ? { host: 'e' + (1 + crypto.randomInt(at.edge)) + '.whatsapp.net', port: at.port } : at));
  const same = (a, b) => !!b && a.host === b.host && a.port === b.port;
  return [lastAddress, ...list.filter(at => !same(at, lastAddress) && !same(at, deadAddress)), deadAddress].filter(Boolean);
}

// The server key an earlier login left, for the short handshake.
function knownServerKey(store) {
  if (!store || !store.serverStatic || process.env.WA_SHORT_HANDSHAKE === '0') return null;
  const key = Buffer.from(String(store.serverStatic), 'base64');
  return key.length === 32 ? key : null;
}

// ─── NoiseSocket ─────────────────────────────────────────────────────────────
//
// Events emitted:
//   'open'        — handshake complete, channel secured
//   'node'(node)  — received a decoded BinaryNode
//   'close'       — TCP connection closed
//   'error'(err)  — an error occurred
//
class NoiseSocket extends EventEmitter {
  /**
   * @param {object} store   session store
   * @param {object} [opts]
   *   transport      'mobile' (raw TLS to g.whatsapp.net) or 'web' (WebSocket
   *                  to web.whatsapp.com). Defaults to mobile — every existing
   *                  caller keeps its behaviour without passing anything.
   *   buildPayload   () => Buffer, replaces the mobile ClientPayload. Web mode
   *                  supplies the companion register/login payload here.
   *   expectSuccess  when false the connect() promise resolves as soon as the
   *                  channel is secured instead of waiting for <success>. A
   *                  companion that has not been paired yet never receives one:
   *                  the server replies with pair-device and waits for a human.
   */
  constructor(store, opts) {
    super();
    opts = opts || {};
    this.transport     = opts.transport === 'web' ? 'web' : 'mobile';
    this._buildPayload = opts.buildPayload || null;
    this._expectSuccess = opts.expectSuccess !== false;
    this._prologue     = this.transport === 'web' ? WEB_PROLOGUE : MOBILE_PROLOGUE;
    this.store        = store;
    this.socket       = null;
    this.noiseState   = null;
    this.writeKey     = null;
    this.readKey      = null;
    this.writeCounter = 0;
    this.readCounter  = 0;
    this.connected    = false;
    this.secured      = false;
    this._awaitingAuth = false;  // true after ClientFinish sent, before server <success>/<failure>
    this.rxBuf        = Buffer.alloc(0);
    this._ephemeralKeyPair = null;
    this._short = false;                       // the short handshake is under way
    this._shortTimer = null;
    this._extras = false;                      // this try used what an earlier login left
    this._lastRxAt           = Date.now();   // updated on every TCP data received
    this._connectTimeoutTimer = null;         // cleared once TCP connect fires
  }

  connect() {
    return new Promise((resolve, reject) => {
      this._connectResolve = resolve;
      this._connectReject  = reject;

      this._open();
    });
  }

  _open() {
    // Armed before the socket exists so it covers a SOCKS handshake that
    // never completes, not just a TCP one.
    this._connectTimeoutTimer = setTimeout(() => {
      if (this._connectReject) {
        const err = new Boom('WA TCP connect timeout (20s)', { statusCode: 408 });
        this._connectReject(err);
        this._connectResolve = null;
        this._connectReject  = null;
      }
      if (this._stopDialing) this._stopDialing();
      try { if (this.socket) this.socket.destroy(); } catch (_) {}
    }, 20000);

    // `alreadyConnected` is the SOCKS case: the proxy hands back a socket
    // whose handshake is finished, so no 'connect' event will ever fire on
    // it and waiting for one would stall until the watchdog fires.
    const attach = (sock, alreadyConnected) => {
      this.socket = sock;
      // OS-level TCP keepalive: detects silently-dead NAT connections that
      // never send FIN/RST.
      sock.setKeepAlive(true, 15000);

      sock.on('data',  (data) => this._onData(data));
      sock.on('error', (err)  => this._onTcpError(err));
      sock.on('close', ()     => this._onTcpClose());

      const onUp = () => {
        clearTimeout(this._connectTimeoutTimer);
        this._connectTimeoutTimer = null;
        this._onTcpConnect();
      };
      if (alreadyConnected) onUp();
      else sock.on('connect', onUp);
    };

    if (this.transport === 'web') {
      const { WebSocketStream } = require('./WebSocketStream');
      attach(new WebSocketStream().connect(), false);
      return;
    }

    // Mobile is a raw TCP socket, and net.createConnection has no notion of
    // a proxy. Dial through SOCKS when one is configured so the mobile
    // transport is reachable from the same networks the web one is.
    this._dialMobile().then(sock => attach(sock, true), err => {
      if (err && this._connectReject) this._onTcpError(err);
      // A direct connection that never opened ends in a close, as any does.
      if (!err || !err.viaProxy) this._onTcpClose();
    });
  }

  // The addresses in order, the next one started when one fails or is slow to
  // open, the slow ones left trying; the first to open is the one used, and goes
  // first the next time. Once a socket is open, what happens on it is the
  // handshake's business.
  _dialMobile() {
    const { socksProxyUrl, socksConnect } = require('./socks');
    const proxyUrl = socksProxyUrl(), list = mobileAddresses(), trying = new Set();
    let next = 0, waiting = 0, first = null, done = false, timer = null;
    return new Promise((resolve, reject) => {
      const finish = (settle, value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        for (const sock of trying) sock.destroy();
        settle(value);
      };
      const start = () => {
        clearTimeout(timer);
        if (done || next >= list.length) return;
        const at = list[next++], name = at.host + ':' + at.port;
        waiting++;
        if (next < list.length) timer = setTimeout(start, NEXT_ADDRESS_MS);
        _whaDbg('[DBG] TCP ' + (proxyUrl ? 'via SOCKS proxy ' : '') + '→ ' + name);
        const opened = sock => {
          trying.delete(sock);
          if (done) { sock.destroy(); return; }
          lastAddress = this._address = at;
          finish(resolve, sock);
        };
        const failed = err => {
          waiting--;
          first = first || err;
          if (done) return;
          _whaDbg('[DBG] TCP ' + name + ' did not open: ' + ((err && (err.code || err.message)) || err));
          if (next < list.length) start();
          else if (!waiting) {
            lastAddress = null;
            finish(reject, proxyUrl ? Object.assign(first, { viaProxy: true }) : first);
          }
        };
        if (proxyUrl) { socksConnect(proxyUrl, at.host, at.port).then(opened, failed); return; }
        const sock = net.createConnection({ host: at.host, port: at.port });
        trying.add(sock);
        const onError = err => { trying.delete(sock); failed(err); };
        sock.once('error', onError);
        sock.once('connect', () => { sock.removeListener('error', onError); opened(sock); });
      };
      this._stopDialing = () => finish(reject, null);
      start();
    });
  }

  _onTcpConnect() {
    this.connected = true;
    this._startHandshake();
  }

  _startHandshake() {
    const seed = crypto.randomBytes(32);
    const kp   = curveJs.generateKeyPair(seed);
    this._ephemeralKeyPair = {
      private: Buffer.from(kp.private),
      public:  Buffer.from(kp.public)
    };
    const mobile = this.transport === 'mobile' && !this._buildPayload;
    const route  = mobile ? edgeHeader(this.store) : Buffer.alloc(0);
    const known  = mobile ? knownServerKey(this.store) : null;
    this._short  = !!known;
    this._extras = this._short || route.length > 0;

    _whaDbg('[DBG] NOISE handshake begin  transport=' + this.transport +
      '  prologue=' + this._prologue.toString('hex') +
      '  pattern=' + (known ? NOISE_IK : NOISE_MODE).replace(/\0/g, '') +
      (route.length ? '  route=' + route.length + 'B' : ''));
    _whaDbg('[DBG] NOISE ──▶ ClientHello  ephemeral=' + _hsKey(this._ephemeralKeyPair.public));

    const helloPayload = known ? this._shortHello(known) : this._fullHello();
    const frame        = Buffer.concat([route, this._prologue, makeFrame(helloPayload)]);
    _whaDbg('[DBG] NOISE ──▶ ClientHello  ' + frame.length + 'B on the wire = ' +
      (route.length ? 'route ' + route.length + 'B + ' : '') + 'prologue ' +
      this._prologue.length + 'B + header ' + FRAME_HEADER_SIZE + 'B + payload ' +
      helloPayload.length + 'B');
    this.socket.write(frame);
    _whaDbg('[DBG] NOISE     waiting for ServerHello');
    if (this._extras) {
      this._shortTimer = setTimeout(() => this._connectAgainInFull('no answer'), SHORT_HANDSHAKE_MS);
    }
  }

  _fullHello() {
    this.noiseState = new NoiseState(this._prologue);
    this.noiseState.hash(this._ephemeralKeyPair.public);
    return encodeHandshakeClientHello(this._ephemeralKeyPair.public);
  }

  // Noise IK: → e, es, s, ss, and the login itself.
  _shortHello(serverKey) {
    const noise = this.noiseState = new NoiseState(this._prologue, NOISE_IK);
    noise.hash(serverKey);
    noise.hash(this._ephemeralKeyPair.public);
    noise.mixKey(dhShared(this._ephemeralKeyPair.private, serverKey));
    const encStatic = noise.encryptWithAd(stripKeyPrefix(this.store.noiseKeyPair.public));
    noise.mixKey(dhShared(this.store.noiseKeyPair.private, serverKey));
    const encPayload = noise.encryptWithAd(this._loginPayload());
    return encodeHandshakeClientHello(this._ephemeralKeyPair.public, encStatic, encPayload);
  }

  // ← e, ee, se. Only the holder of the key we know can have answered this.
  _finishShort(serverHello) {
    if (!serverHello.payload) throw new Boom('the server proved nothing in the short handshake', { statusCode: 502 });
    this.noiseState.hash(serverHello.ephemeral);
    this.noiseState.mixKey(dhShared(this._ephemeralKeyPair.private, serverHello.ephemeral));
    this.noiseState.mixKey(dhShared(this.store.noiseKeyPair.private, serverHello.ephemeral));
    this.noiseState.decryptWithAd(serverHello.payload);
    _whaDbg('[DBG] NOISE ◀── short handshake accepted');
    this._secure();
    this._awaitingAuth = true;
  }

  _secure() {
    const keys        = this.noiseState.split();
    this.writeKey     = keys.writeKey;
    this.readKey      = keys.readKey;
    this.writeCounter = 0;
    this.readCounter  = 0;
    this.secured      = true;
    _whaDbg('[DBG] NOISE     split() derived the send and receive keys — channel secured');
  }

  // The phone's login, built for either handshake.
  _loginPayload() {
    const _device     = this.store.device || {};
    const _reconnect  = (this.store.connectAttemptCount || 0) > 0;
    const _version    = process.env.WA_VERSION || this.store.version;

    this._announcedVersion    = _version;
    this._versionFromEnv      = !!process.env.WA_VERSION;
    this._sessionVersion      = this.store.version;
    _whaDbg('[DBG] ANNOUNCING version=' + _version +
      (this._versionFromEnv ? ' (from WA_VERSION, session holds ' +
        this.store.version + ')' : ' (from the session)') +
      ' platform=' + platformForOs(_device.os, _device.business));
    return buildLoginPayload(this.store, _version, _reconnect);
  }

  // Not logged in yet, and by a way that a plain connection does not need.
  _mayTryInFull() {
    return this._extras && !!this._connectReject && (!this.secured || this._awaitingAuth);
  }

  // What an earlier login left did not help: forget it and open a new
  // connection without it, inside the same connect().
  _connectAgainInFull(why) {
    _whaDbg('[DBG] NOISE     ' + (this._short ? 'short handshake' : 'route') + ' led nowhere (' + why + ') — connecting again in full');
    clearTimeout(this._shortTimer);
    clearTimeout(this._connectTimeoutTimer);
    this._short = this._extras = this.secured = this._awaitingAuth = false;
    this.store.serverStatic = null;
    this.store.routingInfo  = null;
    const old = this.socket;
    this.socket = null;
    this.rxBuf  = Buffer.alloc(0);
    if (old) {
      old.removeAllListeners();
      old.on('error', () => {});
      old.destroy();
    }
    this._open();
  }

  _onData(data) {
    this._lastRxAt = Date.now();   // watchdog uses this to detect dead connections
    this.rxBuf = Buffer.concat([this.rxBuf, data]);
    this._processBuffer();
  }

  _processBuffer() {
    while (true) {
      if (this.rxBuf.length < FRAME_HEADER_SIZE) break;
      const frameLen = readFrameLength(this.rxBuf);
      if (this.rxBuf.length < FRAME_HEADER_SIZE + frameLen) break;
      const frame    = this.rxBuf.slice(FRAME_HEADER_SIZE, FRAME_HEADER_SIZE + frameLen);
      this.rxBuf     = this.rxBuf.slice(FRAME_HEADER_SIZE + frameLen);

      if (!this.secured) {
        this._handleHandshakeFrame(frame);
      } else {
        this._handleSecuredFrame(frame);
      }
    }
  }

  _handleHandshakeFrame(frame) {
    try {
      _whaDbg('[DBG] NOISE ◀── ServerHello  ' + frame.length + 'B frame');
      const serverHello = decodeServerHello(frame);
      _whaDbg('[DBG] NOISE ◀── ServerHello  ephemeral=' + _hsSize(serverHello.ephemeral) +
        '  static=' + _hsSize(serverHello.staticEnc) + ' encrypted' +
        '  certificate=' + _hsSize(serverHello.payload) + ' encrypted');
      if (!serverHello.ephemeral) throw new Boom('No server ephemeral in ServerHello', { statusCode: 502 });
      _whaDbg('[DBG] NOISE ◀── server ephemeral=' + _hsKey(serverHello.ephemeral));

      if (this._short && !serverHello.staticEnc) { this._finishShort(serverHello); return; }
      if (this._short) {
        _whaDbg('[DBG] NOISE ◀── the server has another key now — going on with the full handshake');
        this._short = false;
        this.noiseState = new NoiseState(this._prologue, NOISE_XX_FALLBACK);
        this.noiseState.hash(this._ephemeralKeyPair.public);
      }

      this.noiseState.hash(serverHello.ephemeral);
      const sharedEE  = dhShared(this._ephemeralKeyPair.private, serverHello.ephemeral);
      this.noiseState.mixKey(sharedEE);
      _whaDbg('[DBG] NOISE     mixed DH(our ephemeral, server ephemeral)');

      const serverStaticDec = this.noiseState.decryptWithAd(serverHello.staticEnc);
      _whaDbg('[DBG] NOISE ◀── server static key decrypted=' + _hsKey(serverStaticDec));
      const sharedSE        = dhShared(this._ephemeralKeyPair.private, serverStaticDec);
      this.noiseState.mixKey(sharedSE);
      _whaDbg('[DBG] NOISE     mixed DH(our ephemeral, server static)');

      // The server is authenticated here, before ClientFinish hands it our
      // static key and payload. A ServerHello without a certificate leaves
      // nothing to authenticate it with, so it does not get that far.
      if (!serverHello.payload) {
        throw new Boom('WA server cert validation failed: the server sent no certificate', { statusCode: 502 });
      }
      const certPlain = this.noiseState.decryptWithAd(serverHello.payload);
      _whaDbg('[DBG] NOISE ◀── certificate decrypted=' + certPlain.length + 'B — verifying');
      validateServerCert(certPlain, serverStaticDec);
      _whaDbg('[DBG] NOISE ◀── certificate verified: signed by the root CA and ' +
        'certifying the static key above — server authenticated');
      this._serverStatic = stripKeyPrefix(serverStaticDec);

      const noisePriv  = this.store.noiseKeyPair.private;
      // Send the raw 32-byte noise public key (no 0x05 Signal prefix)
      const noisePub   = stripKeyPrefix(this.store.noiseKeyPair.public);
      const encStatic  = this.noiseState.encryptWithAd(noisePub);
      _whaDbg('[DBG] NOISE ──▶ our static key=' + _hsKey(noisePub) +
        ' encrypted to ' + encStatic.length + 'B');
      const sharedSS   = dhShared(noisePriv, serverHello.ephemeral);
      this.noiseState.mixKey(sharedSS);
      _whaDbg('[DBG] NOISE     mixed DH(our static, server ephemeral)');

      // Web mode hands us a finished companion payload; there is no phone
      // identity to derive anything from, and the fields below do not exist on
      // that side of the protocol.
      if (this._buildPayload) {
        const encPayload = this.noiseState.encryptWithAd(this._buildPayload());
        const finish     = encodeHandshakeClientFinish(encStatic, encPayload);
        _whaDbg('[DBG] NOISE ──▶ ClientFinish  static=' + encStatic.length + 'B  payload=' +
          encPayload.length + 'B (companion)  ' + (finish.length + FRAME_HEADER_SIZE) +
          'B on the wire');
        this.socket.write(makeFrame(finish));

        this._secure();

        if (this._expectSuccess) {
          this._awaitingAuth = true;
        } else {
          // An unpaired companion gets pair-device, not <success>. Hand the
          // caller a live channel and let the pairing flow drive from here.
          this._awaitingAuth = false;
          if (this._connectResolve) {
            this._connectResolve();
            this._connectResolve = null;
            this._connectReject  = null;
          }
          this.emit('secured');
        }
        return;
      }

      const payload = this._loginPayload();

      const encPayload = this.noiseState.encryptWithAd(payload);
      const finish     = encodeHandshakeClientFinish(encStatic, encPayload);
      _whaDbg('[DBG] NOISE ──▶ ClientFinish  static=' + encStatic.length + 'B  payload=' +
        encPayload.length + 'B (username=' + this.store.phoneNumber + ' version=' +
        this._announcedVersion + ')  ' + (finish.length + FRAME_HEADER_SIZE) + 'B on the wire');
      this.socket.write(makeFrame(finish));

      this._secure();
      _whaDbg('[DBG] NOISE     waiting for the server to accept the payload');

      // Wait for the server's <success> or <failure> confirmation before
      // declaring the channel open. _processBuffer() will call
      // _handleSecuredFrame() for the next frame, which handles auth.
      this._awaitingAuth = true;

    } catch (err) {
      // The step that failed is the one after the last line traced above.
      _whaDbg('[DBG] NOISE ✗ handshake failed: ' + (err && err.message));
      if (this._extras && !this.secured) { this._connectAgainInFull(err && err.message); return; }
      if (this._connectReject) {
        this._connectReject(err);
        this._connectResolve = null;
        this._connectReject  = null;
      }
      this.emit('error', err);
    }
  }

  _handleSecuredFrame(frame) {
    try {
      const plain = aesgcmDecrypt(this.readKey, this.readCounter++, frame, null);
      const { decodeNode } = require('./BinaryNode');
      const node  = decodeNode(plain);

      // ── Auth confirmation from server ─────────────────────────────────────
      // The very first secured frame must be <success> or <failure>.
      // Only after <success> do we resolve the connect() promise and emit 'open'.
      if (this._awaitingAuth) {
        this._awaitingAuth = false;
        clearTimeout(this._shortTimer);
        const tag = node && node.description;
        _whaDbg('[DBG] NOISE ◀── <' + tag + '> — the first frame over the secured channel, ' +
          'and the server\'s answer on the payload');

        if (tag === 'success') {
          // The server's key, for the next connection.
          if (this._serverStatic && this.transport === 'mobile' && !this._buildPayload) {
            this.store.serverStatic = this._serverStatic.toString('base64');
          }
          if (this._connectResolve) {
            this._connectResolve();
            this._connectResolve = null;
            this._connectReject  = null;
          }
          // Pass the full success node so Client can extract ADV identity,
          // platform, expiration, and other server-provided account info.
          this.emit('open', node);
          return;
        }

        if (tag === 'failure') {
          const attrs  = (node && node.attrs) || {};
          const reason = String(attrs.reason || attrs.location || '401');
          const info = describeFailure(reason, this.store && this.store.mode === 'web');
          let detail = info ? info.text : '';

          // A refused client is a refused *version*, so name the one that went
          // out and say where it came from.
          if (reason === '405' && !this._announcedVersion) {
            detail += ' The server refused the version this connect announced.';
          } else if (reason === '405') {
            detail += ' The server refused the version this connect announced, ' +
              'which was ' + this._announcedVersion + '.';
            detail += this._versionFromEnv
              ? ' That value came from WA_VERSION in the environment — the CLI ' +
                'also reads it out of a .env file in the directory it runs from ' +
                '— while the session itself holds ' + this._sessionVersion +
                '. Unset WA_VERSION to announce the session\'s own version again.'
              : ' It came from the session file. Announce a current one with ' +
                'WA_VERSION, or on Android re-read it from the store with ' +
                '`wa apk-material --download`.';
            detail += ' Nothing about the session is wrong and there is nothing ' +
              'to re-register.';
          }

          const err = new Boom('WhatsApp auth failure ' + reason +
            (detail ? ' — ' + detail : ''), { statusCode: statusFrom(reason, 401) });
          err.code     = reason;
          // A temporary ban says which kind and for how long.
          if (reason === '402') {
            err.banCode = attrs.code != null ? String(attrs.code) : null;
            err.banExpireSecs = attrs.expire != null && Number.isFinite(Number(attrs.expire))
              ? Number(attrs.expire) : null;
          }
          // True when the session is spent and the caller should register or
          // link again rather than retry.
          err.loggedOut = !!(info && info.spent);
          err.details   = failureDetails(attrs);
          if (this._connectReject) {
            this._connectReject(err);
            this._connectResolve = null;
            this._connectReject  = null;
          }
          this.emit('error', err);
          return;
        }

        // Unexpected first node — log it as an error but try to continue
        const err = new Boom('Unexpected first server node after handshake: ' + tag, { statusCode: 502 });
        if (this._connectReject) {
          this._connectReject(err);
          this._connectResolve = null;
          this._connectReject  = null;
        }
        this.emit('error', err);
        return;
      }
      // ─────────────────────────────────────────────────────────────────────

      // A companion that connected unpaired resolves connect() early, so
      // <success> arrives here as an ordinary node once the link completes.
      // It still means the same thing, so it still opens the session.
      if (!this._expectSuccess && node && node.description === 'success') {
        this.emit('open', node);
        return;
      }

      this.emit('node', node);
    } catch (err) {
      this.emit('error', err);
    }
  }

  sendNode(node) {
    if (!this.secured) throw new Boom('Channel not secured — handshake incomplete', { statusCode: 428 });
    const { encodeNode } = require('./BinaryNode');
    const plain      = encodeNode(node);
    const ciphertext = aesgcmEncrypt(this.writeKey, this.writeCounter++, plain, null);
    this.socket.write(makeFrame(ciphertext));
  }

  _onTcpError(err) {
    if (this._mayTryInFull()) { this._connectAgainInFull(err && (err.code || err.message)); return; }
    clearTimeout(this._connectTimeoutTimer);
    this._connectTimeoutTimer = null;
    if (this._connectReject) {
      this._connectReject(err);
      this._connectResolve = null;
      this._connectReject  = null;
    }
    this.emit('error', err);
  }

  _onTcpClose() {
    if (this._mayTryInFull()) { this._connectAgainInFull('closed'); return; }
    clearTimeout(this._shortTimer);
    clearTimeout(this._connectTimeoutTimer);
    this._connectTimeoutTimer = null;
    this.connected = false;
    this.secured   = false;
    // If the TCP connection closed while the WA handshake was still in progress,
    // the Promise returned by connect() would hang forever — reject it now.
    if (this._connectReject) {
      if (this._address) { deadAddress = this._address; lastAddress = null; }
      this._connectReject(new Boom('WA TCP closed during handshake', { statusCode: 428 }));
      this._connectResolve = null;
      this._connectReject  = null;
    }
    this.emit('close');
  }

  close() {
    clearTimeout(this._shortTimer);
    this._extras = false;
    if (this._stopDialing) this._stopDialing();
    this._address = null;                               // our own close says nothing of it
    if (this.socket) {
      try { this.socket.destroy(); } catch (_) {}
      this.socket = null;
    }
  }
}

module.exports = { NoiseSocket, loginPhone, buildLoginPayload };
