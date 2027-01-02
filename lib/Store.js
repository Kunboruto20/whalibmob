'use strict';
//
const { Boom } = require('@hapi/boom');
const { warn: _whaWarn, dbg: _whaDbg } = require('./logger');

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const curveJs = require('./curve');
const { writeFileAtomic } = require('./atomicWrite');
const { v4: uuidv4 } = require('uuid');
const { IOS_DEVICE_PROFILES, IOS_VERSION_FALLBACK, ANDROID_VERSION_FALLBACK,
        platformForOs, isBusinessPlatform } = require('./constants');
const { getDeviceConfig, resolveDevice, withFirmware } = require('./DeviceConfig');

// ─────────────────────────────────────────────────────────
// Key prefix byte (Signal protocol DH key type)
// ─────────────────────────────────────────────────────────
const KEY_BUNDLE_TYPE = Buffer.from([0x05]);

function prefixPubKey(raw32) {
  return Buffer.concat([KEY_BUNDLE_TYPE, Buffer.from(raw32)]);
}

function stripPubKeyPrefix(pub) {
  if (pub.length === 33 && pub[0] === 0x05) return pub.slice(1);
  if (pub.length === 32) return pub;
  throw new Boom('Invalid public key length: ' + pub.length, { statusCode: 400 });
}

// ─────────────────────────────────────────────────────────
// Key generation using curve25519-js (XEdDSA-compatible)
// ─────────────────────────────────────────────────────────

function generateKeyPair() {
  const seed = crypto.randomBytes(32);
  const kp = curveJs.generateKeyPair(seed);
  return {
    private: Buffer.from(kp.private),
    public:  prefixPubKey(kp.public)     // 33 bytes: 0x05 || 32
  };
}

// Sign message with X25519 private key using curve25519-js XEdDSA
// message should be the 33-byte public key (with 0x05 prefix) per Signal protocol convention
function sign(privKey32, message) {
  return Buffer.from(curveJs.sign(privKey32, message));
}

// ─────────────────────────────────────────────────────────
// Store creation
// ─────────────────────────────────────────────────────────

// What is safe to announce as a display name.
const MAX_PUSH_NAME_LENGTH = 25;

function normalizePushName(name) {
  if (name === null || name === undefined) return null;
  const clean = String(name).replace(/[\r\n\t]+/g, ' ').trim().replace(/\s{2,}/g, ' ');
  if (!clean || clean === 'User') return null;
  return clean.length > MAX_PUSH_NAME_LENGTH ? clean.slice(0, MAX_PUSH_NAME_LENGTH).trim() : clean;
}

// The Signal registration id. The Android app draws it from 1..2147483646, so
// a value that never passes 14 bits is one no Android install would hold.
function newRegistrationId(android) {
  if (android) return crypto.randomInt(1, 2147483647);
  return (crypto.randomBytes(2).readUInt16BE(0) & 0x3fff) + 1;
}

// The 16 bytes behind expid. Android names a UUID (version 3, MD5) after the
// ANDROID_ID, 16 hex characters; iOS draws a random one (version 4).
function newExpid(android) {
  if (!android) return Buffer.from(uuidv4().replace(/-/g, ''), 'hex');
  const androidId = crypto.randomBytes(8).toString('hex');
  const id = crypto.createHash('md5').update(androidId, 'utf8').digest();
  id[6] = (id[6] & 0x0f) | 0x30;
  id[8] = (id[8] & 0x3f) | 0x80;
  return id;
}

/**
 * @param {string} phoneNumber  digits, no +
 * @param {object} [opts]
 *   name  the display name this account announces to people who have not saved
 *         the number. Setting it here is what makes the first connection carry
 *         it: the handshake reads this field, and it only announces a name that
 *         is not the placeholder below. Left unset, the account stays nameless
 *         until something calls changeName().
 *   device  the phone to register as: a profile key ('iphone_18_pro') or a
 *         profile object. Left unset, WA_OS / WA_DEVICE decide. Throws when the
 *         key is unknown or the object is incomplete.
 */
function createNewStore(phoneNumber, opts) {
  opts = opts || {};
  const device  = withFirmware(resolveDevice(opts.device));
  const version = device.os === 'android' ? ANDROID_VERSION_FALLBACK : IOS_VERSION_FALLBACK;

  const noiseKeyPair     = generateKeyPair();
  const identityKeyPair  = generateKeyPair();
  const signedPreKeyPair = generateKeyPair();

  const signedPreKeyId = (crypto.randomBytes(3).readUIntBE(0, 3) & 0xffffff) || 1;
  const signature      = sign(identityKeyPair.private, signedPreKeyPair.public);

  const android        = device.os === 'android';
  const registrationId = newRegistrationId(android);
  const fdid           = uuidv4();
  // expid goes on the wire as a UUID and WhatsApp reads its version/variant
  // nibbles (the native client builds it with
  // UUID.nameUUIDFromBytes/randomUUID).
  const deviceId       = newExpid(android);
  // `id`: 16 bytes on iOS, 20 on Android (a 160-bit key), as both captures show.
  const identityId     = crypto.randomBytes(android ? 20 : 16);
  // Device fingerprint fields the native client sends on /code (see
  // Registration.js): advertising id (UUID) and the 20-byte backup token.
  const advertisingId  = uuidv4();
  const backupToken    = crypto.randomBytes(20);

  const normalizedPhone = String(phoneNumber || '').replace(/^\+/, '');

  return {
    phoneNumber: normalizedPhone,
    noiseKeyPair,
    identityKeyPair,
    signedPreKey: {
      id:        signedPreKeyId,
      public:    signedPreKeyPair.public,    // 33 bytes
      private:   signedPreKeyPair.private,   // 32 bytes
      signature                              // 64 bytes
    },
    registrationId,
    fdid,
    deviceId,
    identityId,
    advertisingId,
    backupToken,
    registered:    false,
    codePending:   false,  // true after /code request, cleared on successful /register
    connectionLc:  0,      // successful-login counter (ClientPayload field 24)
    name:          normalizePushName(opts.name) || 'User',
    // Local rename intent is distinct from the name last reported by the
    // server. A stale <success display_name> must not undo a requested rename.
    pendingPushName: normalizePushName(opts.name),
    serverPushName: null,
    // Which SIM is actually in the phone.
    simMcc:        opts.simMcc ? String(opts.simMcc).trim() : null,
    simMnc:        opts.simMnc ? String(opts.simMnc).trim() : null,
    simOperator:   opts.simOperator ? String(opts.simOperator).trim() : null,
    version,
    device,
    // ADVSignedDeviceIdentity bytes received from server <success> node.
    // Persisted so device_identity can be attached to pkmsg stanzas after restart.
    advIdentity:   null
  };
}

// ─────────────────────────────────────────────────────────
// Serialisation / deserialisation
// ─────────────────────────────────────────────────────────

// The device profile as it should be announced, whatever a session file happens
// to hold.
function normaliseDevice(device) {
  // A session file with no device, or part of one, was announced as the iPhone
  // 16 Pro Max. It stays that phone whatever the default for new sessions is.
  const merged = Object.assign({}, IOS_DEVICE_PROFILES.iphone16promax, device || null);

  // Which variant this session is.
  const business = merged.business === true || isBusinessPlatform(merged.platform);
  merged.business = business;

  const expected = platformForOs(merged.os, business);
  if (merged.platform !== expected) {
    _whaDbg('[DBG] DEVICE_PLATFORM_FIXED os=' + merged.os +
      (business ? ' business' : '') +
      ' ' + merged.platform + ' → ' + expected);
    merged.platform = expected;
  }
  return merged;
}

// What the /code reply said about reading a flash call's number. The code is
// usually confirmed by another command, which has only the file to go by.
const FLASH_FIELDS = ['flashCliFilter', 'flashCliPrefix', 'flashCliCc', 'flashCodeLength', 'flashMatchLength', 'flashTimeout', 'flashSentAt'];
function flashFields(from) {
  return Object.fromEntries(FLASH_FIELDS.filter((k) => from[k]).map((k) => [k, from[k]]));
}

function storeToJson(store) {
  if (!store) {
    throw new Boom('storeToJson: store is undefined or null', { statusCode: 400 });
  }

  const normalizedPhone = store.phoneNumber
    ? String(store.phoneNumber).replace(/^\+/, '')
    : '';

  const name    = store.name || 'User';
  const version = store.version || IOS_VERSION_FALLBACK;
  const device  = normaliseDevice(store.device);

  const advIdentity = store.advIdentity
    ? store.advIdentity.toString('base64')
    : null;

  return {
    phoneNumber:    normalizedPhone,
    noiseKeyPair: {
      private: store.noiseKeyPair.private.toString('base64'),
      public:  store.noiseKeyPair.public.toString('base64')
    },
    identityKeyPair: {
      private: store.identityKeyPair.private.toString('base64'),
      public:  store.identityKeyPair.public.toString('base64')
    },
    signedPreKey: {
      id:        store.signedPreKey.id,
      private:   store.signedPreKey.private.toString('base64'),
      public:    store.signedPreKey.public.toString('base64'),
      signature: store.signedPreKey.signature.toString('base64'),
      // When the server got it; it is given another about once a month.
      at:        store.signedPreKey.at || undefined
    },
    registrationId: store.registrationId,
    fdid:           store.fdid,
    deviceId:       store.deviceId.toString('base64'),
    identityId:     store.identityId.toString('base64'),
    advertisingId:  store.advertisingId || null,
    backupToken:    store.backupToken ? store.backupToken.toString('base64') : null,
    registered:     !!store.registered,
    simMcc:         store.simMcc || null,
    simMnc:         store.simMnc || null,
    simOperator:    store.simOperator || null,
    codePending:    store.codePending || false,
    // Which delivery method the pending code actually went out by.
    codeMethod:     store.codeMethod || null,
    ...flashFields(store),
    // When, and with which token, a forgotten two-step PIN can be reset.
    pinReset:       store.pinReset || undefined,
    // How many codes this install has asked for (client_metrics.attempts), and
    // whether a flash call was, which takes the phone permission.
    codeAttempts:   store.codeAttempts || 0,
    existAttempts:  store.existAttempts || 0,
    phonePermission: !!store.phonePermission,
    // /code and /register come from one running app, which sends the same
    // access_session_id and the same _ga in both; the steps are usually
    // separate commands, so both are written down rather than drawn again.
    accessSessionId: store._accessSessionId || null,
    gaToken:         store._gaToken || null,
    // _gi is likewise one value per registration: the native client reuses the
    // same encrypted blob on /code and /register (only gpia, _gg and _gs are
    // redrawn), so it is written down rather than re-encrypted with a fresh IV.
    giToken:         store._giToken || null,
    // Successful-login counter (ClientPayload field 24, lc). Starts at 0 on
    // registration and increments after each accepted <success>, so the number
    // the account logs in with grows the way a real install's does.
    connectionLc:    store.connectionLc || 0,
    // Firebase identity behind the push_token. Google issues an android id once
    // and expects it back; discarding it would mint a new phantom device on
    // every registration step, which is worse than carrying one.
    fcm:            store.fcm || null,
    // The same thing on the iOS side: the Apple-signed device certificate, the
    // keypair it was issued against, and the tokens derived from them.
    apns:           store.apns || null,
    // The salt a cstoken is made from, and when it was last given to the linked
    // devices over app state (seconds).
    nctSalt:        store.nctSalt || null,
    nctSaltSyncedAt: store.nctSaltSyncedAt || undefined,
    // What the server gave for the next connection: the route to ask for, and
    // its own key, with which the handshake is one trip shorter.
    // The push token the server was given, and the key it seals pushes with.
    pushConfig:     store.pushConfig || undefined,
    routingInfo:    store.routingInfo || undefined,
    serverStatic:   store.serverStatic || undefined,
    name,
    pendingPushName: normalizePushName(store.pendingPushName),
    serverPushName: typeof store.serverPushName === 'string' ? store.serverPushName : null,
    version,
    device,
    advIdentity
  };
}

function storeFromJson(obj) {
  if (!obj) {
    throw new Boom('storeFromJson: input object is undefined or null', { statusCode: 400 });
  }

  const name    = obj.name || 'User';
  const version = obj.version || IOS_VERSION_FALLBACK;
  const device  = normaliseDevice(obj.device);

  return {
    phoneNumber:    obj.phoneNumber,
    noiseKeyPair: {
      private: Buffer.from(obj.noiseKeyPair.private, 'base64'),
      public:  Buffer.from(obj.noiseKeyPair.public, 'base64')
    },
    identityKeyPair: {
      private: Buffer.from(obj.identityKeyPair.private, 'base64'),
      public:  Buffer.from(obj.identityKeyPair.public, 'base64')
    },
    signedPreKey: {
      id:        obj.signedPreKey.id,
      private:   Buffer.from(obj.signedPreKey.private, 'base64'),
      public:    Buffer.from(obj.signedPreKey.public, 'base64'),
      signature: Buffer.from(obj.signedPreKey.signature, 'base64'),
      at:        obj.signedPreKey.at || 0
    },
    registrationId: obj.registrationId,
    fdid:           obj.fdid,
    deviceId:       Buffer.from(obj.deviceId, 'base64'),
    identityId:     Buffer.from(obj.identityId, 'base64'),
    // Backward-compat: older stores predate these fields — regenerate so the
    // enriched /code request always has stable values.
    advertisingId:  obj.advertisingId || uuidv4(),
    backupToken:    obj.backupToken ? Buffer.from(obj.backupToken, 'base64') : crypto.randomBytes(20),
    registered:     !!obj.registered,
    // Null on stores written before the SIM could be declared, which simply
    // means the country table's guess stands.
    simMcc:         obj.simMcc || null,
    simMnc:         obj.simMnc || null,
    simOperator:    obj.simOperator || null,
    codePending:    obj.codePending || false,
    codeMethod:     obj.codeMethod || null,
    ...flashFields(obj),
    pinReset:       obj.pinReset || null,
    codeAttempts:   obj.codeAttempts || 0,
    existAttempts:  obj.existAttempts || 0,
    phonePermission: !!obj.phonePermission,
    _accessSessionId: obj.accessSessionId || undefined,
    _gaToken:         obj.gaToken || undefined,
    _giToken:         obj.giToken || undefined,
    // Absent on stores written before the counter existed; 0 is the same value
    // a fresh registration starts from.
    connectionLc:     obj.connectionLc || 0,
    // Absent on stores written before push tokens existed; null simply means
    // the first registration step will fetch one.
    fcm:            obj.fcm || null,
    // Same, for the APNs side. Absent means the first registration step runs
    // the activation handshake once and writes the result back here.
    apns:           obj.apns || null,
    // Absent on stores written before it was made; the next login makes it.
    nctSalt:        obj.nctSalt || null,
    nctSaltSyncedAt: obj.nctSaltSyncedAt || 0,
    pushConfig:     obj.pushConfig || null,
    routingInfo:    obj.routingInfo || null,
    serverStatic:   obj.serverStatic || null,
    name,
    pushName: normalizePushName(obj.pendingPushName) || name,
    pendingPushName: normalizePushName(obj.pendingPushName),
    serverPushName: typeof obj.serverPushName === 'string' ? obj.serverPushName : null,
    version,
    device,
    advIdentity:    obj.advIdentity
      ? Buffer.from(obj.advIdentity, 'base64')
      : null
  };
}

function saveStore(store, filePath) {
  // MAIN FIX: avoid crashing when called with undefined/null store
  if (!store) {
    _whaWarn('saveStore: called with empty store, skipping write for ' + filePath);
    return;
  }

  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const json = storeToJson(store);
  writeFileAtomic(filePath, JSON.stringify(json, null, 2));
}

function loadStore(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const raw = fs.readFileSync(filePath, 'utf8');
  return storeFromJson(JSON.parse(raw));
}

// ─────────────────────────────────────────────────────────
// Six-parts format
// ─────────────────────────────────────────────────────────

function toSixParts(store) {
  if (!store) {
    throw new Boom('toSixParts: store is undefined or null', { statusCode: 400 });
  }

  const normalizedPhone = store.phoneNumber
    ? String(store.phoneNumber).replace(/^\+/, '')
    : '';

  return [
    normalizedPhone,
    store.noiseKeyPair.public.toString('base64'),
    store.noiseKeyPair.private.toString('base64'),
    store.identityKeyPair.public.toString('base64'),
    store.identityKeyPair.private.toString('base64'),
    store.identityId.toString('base64')
  ].join(',');
}

function fromSixParts(sixParts) {
  const parts = sixParts.replace(/\s+/g, '').split(',');
  if (parts.length !== 6) throw new Boom('Invalid six parts — expected 6 comma-separated values', { statusCode: 400 });

  const phoneNumber    = parts[0].replace(/^\+/, '');
  const noisePublic    = Buffer.from(parts[1], 'base64');
  const noisePrivate   = Buffer.from(parts[2], 'base64');
  const identPublic    = Buffer.from(parts[3], 'base64');
  const identPrivate   = Buffer.from(parts[4], 'base64');
  const identityId     = Buffer.from(parts[5], 'base64');

  // Regenerate signed pre-key from identity key pair
  const spkPair = generateKeyPair();
  const sig     = sign(identPrivate, spkPair.public);
  const device  = getDeviceConfig();

  return {
    phoneNumber,
    noiseKeyPair:    { private: noisePrivate, public: noisePublic },
    identityKeyPair: { private: identPrivate, public: identPublic },
    signedPreKey: {
      id:        1,
      public:    spkPair.public,
      private:   spkPair.private,
      signature: sig
    },
    registrationId: newRegistrationId(device.os === 'android'),
    fdid:           uuidv4(),
    // expid must be a valid UUID on the wire — see createNewStore above.
    deviceId:       newExpid(device.os === 'android'),
    identityId,
    advertisingId:  uuidv4(),
    backupToken:    crypto.randomBytes(20),
    registered:     true,
    name:           'User',
    version:        IOS_VERSION_FALLBACK,
    device,
    advIdentity:    null
  };
}

module.exports = {
  createNewStore,
  normalizePushName,
  MAX_PUSH_NAME_LENGTH,
  saveStore,
  loadStore,
  toSixParts,
  fromSixParts,
  storeToJson,
  storeFromJson,
  generateKeyPair,
  sign,
  prefixPubKey,
  stripPubKeyPrefix
};
