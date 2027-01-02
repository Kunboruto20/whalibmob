'use strict';

const { Boom }   = require('@hapi/boom');
const crypto     = require('crypto');
const { hkdfSha256 } = require('../hkdf');
const { sha256 } = require('@noble/hashes/sha256');
const { makeGenerator, newState } = require('./LTHash');
const S = require('./SyncdProto');

// The five keys every app-state mutation is worked with, expanded from the one
// key the primary device shares over an encrypted message.
const KEY_EXPANSION_INFO = 'WhatsApp Mutation Keys';
const KEY_EXPANSION_LEN  = 160;

function mutationKeys(keyData) {
  const ikm = Buffer.isBuffer(keyData) ? keyData : Buffer.from(keyData);
  const e   = hkdfSha256(ikm, Buffer.alloc(0),
    Buffer.from(KEY_EXPANSION_INFO, 'utf8'), KEY_EXPANSION_LEN);
  return {
    indexKey:           e.subarray(0, 32),
    valueEncryptionKey: e.subarray(32, 64),
    valueMacKey:        e.subarray(64, 96),
    snapshotMacKey:     e.subarray(96, 128),
    patchMacKey:        e.subarray(128, 160)
  };
}

function hmac(data, key, alg) {
  return crypto.createHmac(alg || 'sha256', key).update(data).digest();
}

// The value MAC covers the operation, the key it was encrypted under, the
// ciphertext, and the length of that prefix. Binding the operation in is what
// stops a SET being replayed as a REMOVE.
function valueMac(operation, encContent, keyId, key) {
  const id     = Buffer.isBuffer(keyId) ? keyId : Buffer.from(keyId, 'base64');
  const prefix = Buffer.concat([Buffer.from([operation === S.REMOVE ? 0x02 : 0x01]), id]);
  const last   = Buffer.alloc(8);
  last[7]      = prefix.length;
  return hmac(Buffer.concat([prefix, encContent, last]), key, 'sha512').subarray(0, 32);
}

// Version numbers go into the MACs as 8 bytes, big-endian.
function versionBytes(version) {
  const b = Buffer.alloc(8);
  b.writeUInt32BE(version >>> 0, 4);
  return b;
}

function snapshotMac(hash, version, name, key) {
  return hmac(Buffer.concat([hash, versionBytes(version), Buffer.from(name, 'utf8')]), key);
}

function patchMac(snapMac, valueMacs, version, name, key) {
  return hmac(Buffer.concat([snapMac, ...valueMacs, versionBytes(version),
    Buffer.from(name, 'utf8')]), key);
}

function aesDecrypt(buf, key) {
  const iv = buf.subarray(0, 16);
  const d  = crypto.createDecipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([d.update(buf.subarray(16)), d.final()]);
}

function aesEncrypt(buf, key) {
  const iv = crypto.randomBytes(16);
  const c  = crypto.createCipheriv('aes-256-cbc', key, iv);
  return Buffer.concat([iv, c.update(buf), c.final()]);
}

class MissingAppStateKeyError extends Error {
  constructor(keyId) {
    super('app state key "' + keyId + '" has not been shared with this device yet');
    this.name         = 'MissingAppStateKeyError';
    this.isMissingKey = true;
    this.keyId        = keyId;
  }
}

// ─── decoding ────────────────────────────────────────────────────────────────

/** Walk a run of mutations, decrypting each and folding it into the hash. */
function decodeMutations(mutations, state, getKey, onMutation, validateMacs, opts) {
  const gen   = makeGenerator(state, opts);
  const cache = new Map();
  let skipped = 0;

  const keysFor = (keyId) => {
    const b64 = Buffer.from(keyId).toString('base64');
    if (cache.has(b64)) return cache.get(b64);
    const rec = getKey(b64);
    if (!rec || !rec.keyData) throw new MissingAppStateKeyError(b64);
    const k = mutationKeys(rec.keyData);
    cache.set(b64, k);
    return k;
  };

  for (const m of mutations) {
    // The index MAC is what the value is filed under in the hash, so a record
    // that arrived without one cannot be folded in at all — skip it the same
    // way as any other malformed row rather than let it take the run down.
    if (!m || !m.valueBlob || !m.keyId || !m.indexBlob || !m.indexBlob.length) {
      skipped++;
      continue;
    }
    const keys = keysFor(m.keyId);

    const encContent = m.valueBlob.subarray(0, -32);
    const theirMac   = m.valueBlob.subarray(-32);

    if (validateMacs) {
      const ours = valueMac(m.operation, encContent, m.keyId, keys.valueMacKey);
      if (!ours.equals(theirMac)) { skipped++; continue; }
    }

    let plain;
    try { plain = aesDecrypt(encContent, keys.valueEncryptionKey); }
    catch (_) { skipped++; continue; }

    let data;
    try { data = S.decodeSyncActionData(plain); }
    catch (_) { skipped++; continue; }

    if (validateMacs && m.indexBlob) {
      const ours = hmac(data.index, keys.indexKey);
      if (!ours.equals(m.indexBlob)) { skipped++; continue; }
    }

    let index;
    try { index = JSON.parse(data.index.toString('utf8')); }
    catch (_) { skipped++; continue; }

    onMutation({
      ...(opts && opts.data ? { data: plain, keyId: m.keyId } : null),
      index,
      action:    data.value,
      operation: m.operation,
      // The api version the mutation was written under. The server sends it, so
      // report it: a caller that has to tell an old write from a new one has
      // nothing else to go on.
      version:   data.version,
      indexMac:  m.indexBlob,
      valueMac:  theirMac
    });
    gen.mix({
      indexMac: m.indexBlob,
      valueMac: theirMac,
      remove:   m.operation === S.REMOVE
    });
  }

  return Object.assign(gen.finish(), { skipped });
}

/** Decode a snapshot — the whole collection, at one version, from nothing. */
function decodeSnapshot(name, snapshot, getKey, getMutation, validateMacs) {
  const state = newState();
  state.version = snapshot.version;

  const res = decodeMutations(snapshot.records, state, getKey, getMutation,
    validateMacs, { snapshot: true });
  state.hash          = res.hash;
  state.indexValueMap = res.indexValueMap;

  let macOk = true;
  if (validateMacs && snapshot.keyId) {
    const b64 = Buffer.from(snapshot.keyId).toString('base64');
    const rec = getKey(b64);
    if (!rec || !rec.keyData) throw new MissingAppStateKeyError(b64);
    const k = mutationKeys(rec.keyData);
    macOk = snapshotMac(state.hash, state.version, name, k.snapshotMacKey)
      .equals(snapshot.mac || Buffer.alloc(0));
  }

  return { state, macOk, skipped: res.skipped };
}

/** Apply a run of patches on top of a state we already hold. */
function decodePatches(name, patches, initial, getKey, getMutation, validateMacs) {
  const state = {
    version:       initial.version || 0,
    hash:          Buffer.from(initial.hash),
    indexValueMap: Object.assign({}, initial.indexValueMap || {})
  };

  let macFailed = false;
  let skipped   = 0;

  for (const p of patches) {
    if (p.version != null) state.version = p.version;

    if (validateMacs && p.keyId) {
      const b64 = Buffer.from(p.keyId).toString('base64');
      const rec = getKey(b64);
      if (!rec || !rec.keyData) throw new MissingAppStateKeyError(b64);
      const k    = mutationKeys(rec.keyData);
      // A mutation with no value blob has no value MAC to contribute, and the
      // server computed this patch MAC over every one of them.
      const macs = p.mutations
        .filter(m => m && m.valueBlob)
        .map(m => m.valueBlob.subarray(-32));
      if (!patchMac(p.snapshotMac, macs, state.version, name, k.patchMacKey)
            .equals(p.patchMac || Buffer.alloc(0))) {
        macFailed = true;
        break;
      }
    }

    const res = decodeMutations(p.mutations, state, getKey, getMutation, validateMacs);
    state.hash          = res.hash;
    state.indexValueMap = res.indexValueMap;
    skipped            += res.skipped;

    if (validateMacs && p.keyId) {
      const k = mutationKeys(getKey(Buffer.from(p.keyId).toString('base64')).keyData);
      if (!snapshotMac(state.hash, state.version, name, k.snapshotMacKey)
            .equals(p.snapshotMac || Buffer.alloc(0))) {
        macFailed = true;
        break;
      }
    }
  }

  return { state, macFailed, skipped };
}

/**
 * Read the phone's own copy of a collection. It comes over an encrypted message
 * and in the clear, with the hash the collection has at that version.
 */
function decodeRecovery(snapshot, getKey, onMutation) {
  const { HASH_BYTES } = require('./LTHash');
  if (!snapshot.hash || snapshot.hash.length !== HASH_BYTES) throw new Boom('the phone sent no usable app state hash', { statusCode: 502 });
  const indexValueMap = {};
  for (const r of snapshot.records) {
    const b64 = Buffer.from(r.keyId).toString('base64');
    const rec = getKey(b64);
    if (!rec || !rec.keyData) throw new MissingAppStateKeyError(b64);
    const data     = S.decodeSyncActionData(r.data);
    const indexMac = hmac(data.index, mutationKeys(rec.keyData).indexKey);
    indexValueMap[indexMac.toString('base64')] = { valueMac: r.valueMac };
    onMutation({ index: JSON.parse(data.index.toString('utf8')), action: data.value, operation: S.SET,
      version: data.version, indexMac, valueMac: r.valueMac });
  }
  return { version: snapshot.version, hash: snapshot.hash, indexValueMap };
}

// ─── encoding (the write path) ───────────────────────────────────────────────

/**
 * The change, with the records it replaces taken out where an older key sealed
 * them: under a new key the same setting sits at another place, and the old
 * record would stay beside it.
 *
 * @param {Array<{id: string, keyData: Buffer}>} older  the other keys held, ids in base64
 */
function replaceOlder(desc, older, state) {
  const held = (state && state.indexValueMap) || {};
  const out  = [];
  for (const m of desc.mutations || [desc]) {
    const indexBuf = Buffer.from(JSON.stringify(m.index), 'utf8');
    const before   = older.filter(k => held[hmac(indexBuf, mutationKeys(k.keyData).indexKey).toString('base64')]);
    for (const k of before) out.push(Object.assign({}, m, { operation: S.REMOVE, sealedWith: k }));
    if (!(before.length && m.operation === S.REMOVE)) out.push(m);
  }
  return out.length > 1 || out[0].sealedWith ? { name: desc.name, mutations: out } : desc;
}

/**
 * Turn a change into a patch, and advance the state it applies to. `desc` is one
 * mutation, or `{ name, mutations }` for several that go together.
 */
function buildPatch(desc, keyId, keyData, state) {
  const name     = desc.name;
  const keys     = mutationKeys(keyData);
  const encKeyId = Buffer.isBuffer(keyId) ? keyId : Buffer.from(keyId, 'base64');
  const now      = Date.now();

  const next = {
    version:       state.version || 0,
    hash:          Buffer.from(state.hash),
    indexValueMap: Object.assign({}, state.indexValueMap || {})
  };
  const gen = makeGenerator(next);

  const mutations = (desc.mutations || [desc]).map(({ index, action, apiVersion, operation, sealedWith }) => {
    const own      = sealedWith ? mutationKeys(sealedWith.keyData) : keys;
    const ownId    = sealedWith ? Buffer.from(sealedWith.id, 'base64') : encKeyId;
    const indexBuf = Buffer.from(JSON.stringify(index), 'utf8');
    const op       = operation == null ? S.SET : operation;
    const body     = S.encodeSyncActionData({ index: indexBuf, value: action, apiVersion, timestampMs: now });
    const encValue = aesEncrypt(body, own.valueEncryptionKey);
    const vMac     = valueMac(op, encValue, ownId, own.valueMacKey);
    const iMac     = hmac(indexBuf, own.indexKey);
    gen.mix({ indexMac: iMac, valueMac: vMac, remove: op === S.REMOVE });
    return { operation: op, indexMac: iMac, valueMac: vMac,
      valueBlob: Buffer.concat([encValue, vMac]), keyId: ownId };
  });

  const mixed = gen.finish();
  next.hash          = mixed.hash;
  next.indexValueMap = mixed.indexValueMap;
  next.version      += 1;

  const sMac  = snapshotMac(next.hash, next.version, name, keys.snapshotMacKey);
  const patch = S.encodePatch({
    snapshotMac: sMac,
    patchMac:    patchMac(sMac, mutations.map(m => m.valueMac), next.version, name, keys.patchMacKey),
    keyId:       encKeyId,
    mutations
  });

  return { patch, state: next };
}

module.exports = {
  mutationKeys, valueMac, snapshotMac, patchMac, versionBytes,
  aesEncrypt, aesDecrypt,
  decodeMutations, decodeSnapshot, decodePatches, decodeRecovery, buildPatch, replaceOlder,
  MissingAppStateKeyError,
  KEY_EXPANSION_INFO
};
