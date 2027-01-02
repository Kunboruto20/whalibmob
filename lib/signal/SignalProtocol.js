'use strict';

const libsignal = require('./libsignal');
const { Boom } = require('../errors');
const { SignalStore }   = require('./SignalStore');
const { SenderKeyStore } = require('./SenderKey');

// The Signal Protocol itself — X3DH, the double ratchet, sender keys — runs in
// the WebAssembly core under ./core, driven through ./libsignal.

// The pre-key pool, sized the way the reference client sizes it.
const INITIAL_PREKEY_COUNT = 812;
const MIN_PREKEY_COUNT     = 5;

// Below this many keys left, a session that is starting up refills to the full
// pool rather than waiting for the server to ask.
const PRE_KEY_LOW_WATER    = 50;

// ─── Per-JID async mutex ────────────
// Prevents race conditions when two messages are encrypted simultaneously
// for the same Signal session (e.g. rapid sends or parallel fanout calls).

const _mutexQueues = new Map();

async function _withMutex(key, fn) {
  // If no queue exists for this key, run immediately
  if (!_mutexQueues.has(key)) {
    _mutexQueues.set(key, Promise.resolve());
  }
  const prev = _mutexQueues.get(key);
  let releasePrev;
  const next = new Promise(r => { releasePrev = r; });
  _mutexQueues.set(key, next);
  await prev;
  try {
    return await fn();
  } finally {
    releasePrev();
    // Cleanup: if no more waiters, remove from map
    if (_mutexQueues.get(key) === next) _mutexQueues.delete(key);
  }
}

// Store bindings
// The protocol reads what an operation needs, runs it, and hands back every
// change in one commit({ sessions, identities, preKeys, senderKeys }).

const toBuf = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength);

function sessionStoreFor(proto) {
  const store = proto.store;
  return {
    async getLocalIdentity() {
      const kp = await store.getOurIdentity();
      return {
        identityKeyPair: { public: kp.pubKey, private: kp.privKey },
        registrationId:  await store.getOurRegistrationId()
      };
    },
    async loadSession(address) {
      const row = await store.loadSession(address);
      return row == null ? null : row;
    },
    async loadIdentity(address) {
      if (typeof store.loadIdentityKey !== 'function') return null;
      const key = await store.loadIdentityKey(address);
      return key || null;
    },
    async loadPreKey(id) {
      const kp = await store.loadPreKey(id);
      return kp ? { public: kp.pubKey, private: kp.privKey } : null;
    },
    async loadSignedPreKey(id) {
      const kp = await store.loadSignedPreKey(id);
      if (!kp) return null;
      // The store keeps the pair; the signature is the one this account
      // published, held on the protocol object. Only the pair takes part in
      // decrypting a prekey message.
      const spk = proto.signedPreKey;
      const signature = spk && Number(spk.keyId) === Number(id) && spk.signature
        ? spk.signature : Buffer.alloc(64);
      return { keyPair: { public: kp.pubKey, private: kp.privKey }, signature };
    },
    // No isTrustedIdentity: a peer's identity is trusted on first use and a
    // changed one replaces it, starting a new session — which is what this
    // library has always done.
    async commit(writes) {
      for (const [address, row] of Object.entries(writes.sessions || {})) {
        if (row === null) await store.deleteSession(address);
        else              await store.storeSession(address, row);
      }
      if (typeof store.saveIdentity === 'function') {
        for (const [address, key] of Object.entries(writes.identities || {})) {
          await store.saveIdentity(address, toBuf(key));
        }
      }
      for (const id of Object.keys(writes.preKeys || {})) {
        await store.removePreKey(Number(id));
      }
    }
  };
}

function senderKeyStoreFor(senderKeyStore) {
  return {
    async loadSenderKey(id) {
      const raw = senderKeyStore.loadRecord(id);
      return raw && raw.length ? raw : null;
    },
    async commit(writes) {
      for (const [id, bytes] of Object.entries(writes.senderKeys || {})) {
        senderKeyStore.saveRecord(id, toBuf(bytes));
      }
    }
  };
}

// The errors callers tell apart by their text — the address search in the
// client asks "is this simply not where the session lives?" — keep the wording
// they have always had, with the stable code alongside.
const NO_MATCHING_SESSIONS = 'No matching sessions found for message';
const WORDING = {
  msg: {
    NO_SESSION:        NO_MATCHING_SESSIONS,
    INVALID_MESSAGE:   NO_MATCHING_SESSIONS,
    DUPLICATE_MESSAGE: NO_MATCHING_SESSIONS,
    INVALID_SESSION:   NO_MATCHING_SESSIONS
  },
  pkmsg: {
    MISSING_PRE_KEY:   'Invalid PreKey ID',
    DUPLICATE_MESSAGE: 'Key used already or never filled'
  },
  group: {
    NO_SESSION:        'No session found to decrypt message'
  },
  send: {
    NO_SESSION:        'No open session'
  }
};

function legacyError(err, kind) {
  if (!libsignal.isSignalError(err)) return err;
  const head = (WORDING[kind] || {})[err.code];
  if (!head) return err;
  // 404 when the session or key that had to exist is missing, 400 otherwise.
  const status = err.code === 'NO_SESSION' || err.code === 'MISSING_PRE_KEY' ? 404 : 400;
  const out = new Boom(head + ': ' + err.message, { statusCode: status, data: { code: err.code } });
  out.code  = err.code;
  out.cause = err;
  return out;
}

const BLOCK_SIZE = 16;

function pad(plaintext) {
  const buf = Buffer.from(plaintext);
  const paddingLength = BLOCK_SIZE - (buf.length % BLOCK_SIZE);
  const padded = Buffer.alloc(buf.length + paddingLength);
  buf.copy(padded);
  padded.fill(paddingLength, buf.length);
  return padded;
}

// Signal padding: last byte = pad length, strip it unconditionally
function unpad(data) {
  if (!data || data.length === 0) return data;
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const padLen = buf[buf.length - 1];
  if (padLen === 0 || padLen > buf.length) return buf;
  return buf.slice(0, buf.length - padLen);
}

// ─── SignalProtocol ───────────────────────────────────────────────────────────

class SignalProtocol {
  constructor(store) {
    this.store              = store;
    this.senderKeyStore     = new SenderKeyStore();
    this._lidResolver       = null;
    this._pnResolver        = null;
    this._migratedPn        = new Set();
  }

  // ─── Phone number → LID ───────────────────────────────────────────────────
  // Once a phone number's LID is known, everything Signal keeps for its
  // devices lives under the LID: a phone-number JID handed to any method
  // below is read and written at the LID address, and what was filed under
  // the phone number is moved there the first time that number comes up.
  // The JIDs on the wire are left to the caller.

  /**
   * lidFor(pnUser) → lidUser or null; pnFor(lidUser) → pnUser or null, so a
   * LID that comes up first still brings over what its phone number holds.
   * Pass null to turn the mapping off.
   */
  setLidResolver(lidFor, pnFor) {
    this._lidResolver = typeof lidFor === 'function' ? lidFor : null;
    this._pnResolver  = this._lidResolver && typeof pnFor === 'function' ? pnFor : null;
  }

  /** Move what a phone number's devices hold to its LID. Runs once per number. */
  migratePnToLid(pnUser, lidUser) {
    const pn = String(pnUser || ''), lid = String(lidUser || '');
    if (!pn || !lid || pn === lid || this._migratedPn.has(pn)) return null;
    this._migratedPn.add(pn);
    const moved = this.store.migratePnToLid ? this.store.migratePnToLid(pn, lid) : { sessions: 0, identities: 0 };
    moved.senderKeys = this.senderKeyStore.migratePnToLid ? this.senderKeyStore.migratePnToLid(pn, lid) : 0;
    return moved;
  }

  /** The JID Signal keeps a device under: its LID once that is known. */
  signalJid(jid) {
    if (!this._lidResolver || jid == null) return jid;
    let user, device = 0, server;
    if (typeof jid === 'string') {
      const at = jid.indexOf('@');
      if (at < 0) return jid;
      server = jid.slice(at + 1);
      user   = jid.slice(0, at);
      const colon = user.indexOf(':');
      if (colon >= 0) { device = parseInt(user.slice(colon + 1), 10) || 0; user = user.slice(0, colon); }
    } else if (jid && jid.user) {
      server = jid.server;
      user   = String(jid.user);
      device = jid.device || 0;
      const colon = user.indexOf(':');
      if (colon >= 0) { if (!device) device = parseInt(user.slice(colon + 1), 10) || 0; user = user.slice(0, colon); }
    } else {
      return jid;
    }
    if (server === 'lid' && user && this._pnResolver) {
      let pn = null;
      try { pn = this._pnResolver(user); } catch (_) { pn = null; }
      pn = pn ? String(pn).split('@')[0].split(':')[0] : null;
      if (pn && pn !== user) this.migratePnToLid(pn, user);
      return jid;
    }
    if (server !== 's.whatsapp.net' || !user) return jid;
    let lid = null;
    try { lid = this._lidResolver(user); } catch (_) { lid = null; }
    if (!lid) return jid;
    lid = String(lid).split('@')[0].split(':')[0];
    if (!lid || lid === user) return jid;
    this.migratePnToLid(user, lid);
    return device ? `${lid}:${device}@lid` : `${lid}@lid`;
  }

  /** The stored address ("user.device") a JID's session is kept under. */
  sessionAddress(jid) {
    return jidToAddress(this.signalJid(jid)).toString();
  }

  // Built per call rather than kept, so a store or sender-key store that is
  // swapped on the instance is the one the next operation sees.
  get _sessionStore()   { return sessionStoreFor(this); }
  get _senderKeyStore() { return senderKeyStoreFor(this.senderKeyStore); }

  static fromStore(waStore, signalFilePath, skFilePath) {
    const store = new SignalStore();
    store.init(
      {
        pubKey:  Buffer.from(waStore.identityKeyPair.public),
        privKey: Buffer.from(waStore.identityKeyPair.private)
      },
      waStore.registrationId
    );
    if (signalFilePath) store.attachFile(signalFilePath);

    const proto = new SignalProtocol(store);
    if (skFilePath) proto.senderKeyStore.attachFile(skFilePath);

    proto._ensureSignedPreKey(waStore);
    proto._ensurePreKeys();
    return proto;
  }

  _ensureSignedPreKey(waStore) {
    const spk = waStore.signedPreKey;
    const id  = spk.id;
    this.store.storeSignedPreKey(id, {
      pubKey:  Buffer.from(spk.public),
      privKey: Buffer.from(spk.private)
    });
    this.signedPreKey = {
      keyId:     id,
      keyPair:   { pubKey: Buffer.from(spk.public), privKey: Buffer.from(spk.private) },
      signature: Buffer.from(spk.signature)
    };
  }

  /**
   * A new signed pre-key, kept so that a session begun with it can be opened.
   * Not in use until useSignedPreKey(): the server has to have it first.
   */
  newSignedPreKey() {
    const keyId = this.signedPreKey.keyId >= 0xfffffe ? 1 : this.signedPreKey.keyId + 1;
    const made  = libsignal.generateSignedPreKey(
      { public: this.store._identityKeyPair.pubKey, private: this.store._identityKeyPair.privKey }, keyId);
    const next  = { keyId, signature: toBuf(made.signature),
      keyPair: { pubKey: toBuf(made.keyPair.public), privKey: toBuf(made.keyPair.private) } };
    this.store.storeSignedPreKey(keyId, next.keyPair);
    return next;
  }

  useSignedPreKey(next) { this.signedPreKey = next; }

  _ensurePreKeys() {
    if (this.store.preKeyCount() >= PRE_KEY_LOW_WATER) return;
    this.replenishPreKeys();
  }

  /** Top the local pool back up to INITIAL_PREKEY_COUNT. */
  replenishPreKeys() {
    const need = INITIAL_PREKEY_COUNT - this.store.preKeyCount();
    if (need <= 0) return [];
    return this.generatePreKeys(need);
  }

  /** Generate `count` fresh pre-keys, continuing the id sequence. */
  generatePreKeys(count) {
    const startId = this.store.nextPreKeyId();
    const newKeys = [];
    for (let i = 0; i < count; i++) {
      const kp = libsignal.generatePreKey(startId + i);
      // 33-byte 0x05-prefixed public half and 32-byte private half, as before.
      const keyPair = { pubKey: toBuf(kp.keyPair.public), privKey: toBuf(kp.keyPair.private) };
      this.store.storePreKey(kp.keyId, keyPair);
      newKeys.push({ keyId: kp.keyId, pubKey: keyPair.pubKey });
    }
    return newKeys;
  }

  preKeyCount() {
    return this.store.preKeyCount();
  }

  /** The id of the newest pre-key generated, 0 when none ever was. */
  currentPreKeyId() {
    return this.store.nextPreKeyId() - 1;
  }

  hasPreKey(keyId) {
    return this.store.hasPreKey(keyId);
  }

  firstUnuploadedPreKeyId() {
    return this.store.firstUnuploadedPreKeyId();
  }

  /**
   * The next batch to send the server, generating whatever is missing to make
   * `count` of them — the same arithmetic the reference client does.
   *
   * @returns {{preKeys: Array<{keyId, pubKey}>, update: {firstUnuploadedPreKeyId: number}}}
   */
  getNextPreKeys(count) {
    count = count > 0 ? Math.floor(count) : MIN_PREKEY_COUNT;

    const first     = this.store.firstUnuploadedPreKeyId();
    const available = this.store.nextPreKeyId() - first;
    const remaining = count - available;
    if (remaining > 0) this.generatePreKeys(remaining);

    const last = first + count - 1;
    const preKeys = [];
    for (let id = first; id <= last; id++) {
      const raw = this.store._preKeys[String(id)];
      // An id in the range whose key has already been consumed. The reference
      // client would put an undefined key on the wire here; skip it instead.
      if (!raw) continue;
      preKeys.push({ keyId: id, pubKey: Buffer.from(raw.pubKey, 'base64') });
    }

    return { preKeys, update: { firstUnuploadedPreKeyId: last + 1 } };
  }

  /** Record that the batch getNextPreKeys() returned reached the server. */
  commitPreKeyUpload(update) {
    if (!update) return;
    this.store.setFirstUnuploadedPreKeyId(update.firstUnuploadedPreKeyId);
  }

  /** Every pre-key still in the pool, oldest id first. */
  getPreKeysForUpload(max) {
    max = max || INITIAL_PREKEY_COUNT;
    const ids = Object.keys(this.store._preKeys)
      .map(Number)
      .filter(n => Number.isFinite(n))
      .sort((a, b) => a - b);

    const preKeys = [];
    for (const id of ids.slice(0, max)) {
      const raw = this.store._preKeys[String(id)];
      preKeys.push({
        keyId: id,
        pubKey: Buffer.from(raw.pubKey, 'base64')
      });
    }
    return preKeys;
  }

  getSignedPreKeyForUpload() {
    return this.signedPreKey;
  }

  getIdentityKey() {
    return this.store._identityKeyPair.pubKey;
  }

  // ─── Session management ───────────────────────────────────────────────────

  async hasSession(jid) {
    const addr = jidToAddress(this.signalJid(jid));
    return this.store.hasSession(addr.toString());
  }

  async deleteSession(jid) {
    const addr = jidToAddress(this.signalJid(jid));
    await this.store.deleteSession(addr.toString());
  }

  async buildSessionFromBundle(jid, bundle) {
    const addr = jidToAddress(this.signalJid(jid));
    await libsignal.processPreKeyBundle(this._sessionStore, addr, {
      registrationId: bundle.registrationId,
      identityKey:    bundle.identityKey,
      signedPreKey:   {
        keyId:     bundle.signedPreKey.keyId,
        publicKey: bundle.signedPreKey.publicKey,
        signature: bundle.signedPreKey.signature
      },
      preKey: bundle.preKey ? {
        keyId:     bundle.preKey.keyId,
        publicKey: bundle.preKey.publicKey
      } : undefined
    }).catch(err => { throw legacyError(err, 'bundle'); });
  }

  async buildSessionsFromBundles(bundleMap) {
    const results = {};
    for (const [jid, bundle] of bundleMap) {
      try {
        await this.buildSessionFromBundle(jid, bundle);
        results[jid] = 'ok';
      } catch (err) {
        results[jid] = 'error:' + err.message;
      }
    }
    return results;
  }

  // ─── 1-to-1 encrypt / decrypt ─────────────────────────────────────────────

  async encrypt(jid, plaintext) {
    jid = this.signalJid(jid);
    // Mutex per JID — prevents Signal session race conditions
    return _withMutex(jid, async () => {
      const addr   = jidToAddress(jid);
      const padded = pad(Buffer.from(plaintext));
      let result;
      try {
        result = await libsignal.encrypt(this._sessionStore, addr, padded);
      } catch (err) {
        throw legacyError(err, 'send');
      }
      return {
        type:       result.type === 'pkmsg' ? 'pkmsg' : 'msg',
        ciphertext: toBuf(result.ciphertext)
      };
    });
  }

  async decrypt(jid, type, ciphertext) {
    const addr = jidToAddress(this.signalJid(jid));
    const kind = type === 'pkmsg' ? 'pkmsg' : 'msg';
    let plaintext;
    try {
      plaintext = await libsignal.decrypt(this._sessionStore, addr, {
        type: kind, ciphertext: Buffer.from(ciphertext)
      });
    } catch (err) {
      throw legacyError(err, kind);
    }
    return unpad(toBuf(plaintext));
  }

  // ─── Bulk encrypt for multiple devices (MD fanout) ─────────────────────────
  // All devices encrypted in parallel.
  async bulkEncryptForDevices(jids, plaintext) {
    const { encrypted } = await this.bulkEncryptForDevicesDetailed(jids, plaintext);
    return encrypted;
  }

  // Same fanout, but also reports the devices that could NOT be encrypted.
  async bulkEncryptForDevicesDetailed(jids, plaintext) {
    const settled = await Promise.allSettled(
      jids.map(jid => this.encrypt(jid, plaintext).then(enc => ({ jid, type: enc.type, ciphertext: enc.ciphertext })))
    );
    const encrypted = [];
    const failed    = [];
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') {
        encrypted.push(r.value);
      } else {
        failed.push({ jid: jids[i], reason: (r.reason && r.reason.message) || String(r.reason) });
      }
    });
    return { encrypted, failed };
  }

  // ─── SenderKey group encrypt / decrypt ────────────────────────────────────
  //
  // A sender key is stored under groupId::user::device — the same key string
  // as always, so the records already on disk are found where they are.

  _senderKeyName(groupId, senderId) {
    // A SenderKey belongs to a device, not to an account.
    const mapped  = typeof senderId === 'string' ? this.signalJid(senderId) : senderId;
    const raw     = typeof mapped === 'string' ? mapped : String(mapped);
    const userPart = raw.split('@')[0];
    const colon    = userPart.indexOf(':');
    const user     = colon >= 0 ? userPart.slice(0, colon) : userPart;
    const deviceId = colon >= 0 ? (parseInt(userPart.slice(colon + 1), 10) || 0) : 0;
    return libsignal.createAddress(user, deviceId);
  }

  async senderKeyEncrypt(groupId, senderId, plaintext) {
    const sender = this._senderKeyName(groupId, senderId);
    const padded = pad(Buffer.from(plaintext));
    try {
      const { ciphertext } = await libsignal.groupEncrypt(this._senderKeyStore, groupId, sender, padded);
      return toBuf(ciphertext);
    } catch (err) {
      throw legacyError(err, 'group');
    }
  }

  async senderKeyDecrypt(groupId, senderId, ciphertext) {
    const sender = this._senderKeyName(groupId, senderId);
    let raw;
    try {
      raw = await libsignal.groupDecrypt(this._senderKeyStore, groupId, sender, Buffer.from(ciphertext));
    } catch (err) {
      throw legacyError(err, 'group');
    }
    return unpad(toBuf(raw));
  }

  async buildSKDM(groupId, senderId) {
    const sender = this._senderKeyName(groupId, senderId);
    try {
      return toBuf(await libsignal.createSenderKeyDistribution(this._senderKeyStore, groupId, sender));
    } catch (err) {
      throw legacyError(err, 'group');
    }
  }

  /** Drop a sender key, so the next group message is sealed under a new one. */
  deleteSenderKey(groupId, senderId) {
    this.senderKeyStore.deleteRecord(libsignal.senderKeyId(groupId, this._senderKeyName(groupId, senderId)));
  }

  async processSKDM(groupId, senderId, skdmBytes) {
    const sender = this._senderKeyName(groupId, senderId);
    try {
      await libsignal.processSenderKeyDistribution(this._senderKeyStore, groupId, sender, Buffer.from(skdmBytes));
    } catch (err) {
      throw legacyError(err, 'group');
    }
  }

  async hasSenderKey(groupId, senderId) {
    const id  = libsignal.senderKeyId(groupId, this._senderKeyName(groupId, senderId));
    const raw = this.senderKeyStore.loadRecord(id);
    if (!raw || !raw.length) return false;
    // A record with no state in it holds no key. The stored record is the JSON
    // list of sender-key states.
    try {
      const parsed = JSON.parse(raw.toString('utf8'));
      return Array.isArray(parsed) ? parsed.length > 0 : true;
    } catch (_) {
      return true;
    }
  }
}

// ─── jidToAddress ─────────────────────────────────────────────────────────────

function jidToAddress(jid) {
  let user, deviceId = 0;
  if (typeof jid === 'string') {
    const atIdx = jid.indexOf('@');
    user = atIdx >= 0 ? jid.slice(0, atIdx) : jid;
    const colonIdx = user.indexOf(':');
    if (colonIdx >= 0) {
      deviceId = parseInt(user.slice(colonIdx + 1), 10) || 0;
      user     = user.slice(0, colonIdx);
    }
  } else if (jid && jid.user) {
    user     = jid.user;
    deviceId = jid.device || 0;
    // A @lid JID is encoded as JID_PAIR with the device kept inside the user
    // part ("112713111982325:49"), so an object can carry its device there
    // rather than in .device. Without this the address came out as device 0.
    const colonIdx = String(user).indexOf(':');
    if (colonIdx >= 0) {
      if (!deviceId) deviceId = parseInt(String(user).slice(colonIdx + 1), 10) || 0;
      user = String(user).slice(0, colonIdx);
    }
  } else {
    user = String(jid);
  }
  // A plain { name, deviceId }. toString() keeps the "user.device" form the
  // session files are keyed by, so code that printed an address still does.
  const addr = libsignal.createAddress(user, deviceId);
  Object.defineProperty(addr, 'toString', {
    value: () => libsignal.addressToString(addr), enumerable: false
  });
  return addr;
}

module.exports = {
  SignalProtocol, jidToAddress, pad, unpad,
  INITIAL_PREKEY_COUNT, MIN_PREKEY_COUNT
};
