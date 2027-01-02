'use strict';
// What this account's phone answers to the devices linked to it: a settings key
// they were never given, a message they could not open, older messages of a
// chat, the phone's own copy of a settings collection.
const fs = require('node:fs');
const zlib = require('node:zlib');
const { field, varint, encodeMessage, PeerDataOperationRequestType: OP } = require('../proto/MessageProto');
const H = require('./HistoryExport');
const SyncdProto = require('../appstate/SyncdProto');
const AppStateSync = require('../appstate/AppStateSync');
const { newState } = require('../appstate/LTHash');
const { COLLECTIONS } = require('../appstate/AppStateStore');
const { dbg } = require('../logger');

const LEN = 2, VARINT = 0;
const KEY_SHARE = 6, PEER_RESPONSE = 17, ON_DEMAND = 6;
const MAX_MESSAGES = 500;       // of one answer to a request for older ones
const MAX_RESENT = 100;         // messages asked for in one request
const MAX_ROUNDS = 20;          // of a settings collection given in pieces

const len = (id, value) => field(id, LEN, value);
const num = (id, value) => field(id, VARINT, varint(value));
const text = (id, value) => len(id, Buffer.from(String(value), 'utf8'));
const protocolMessage = (type, id, body) => encodeMessage('protocol', Buffer.concat([num(2, type), len(id, body)]));

// The identity key of the companion this phone linked under `deviceId`, from
// its own link journal; null for any other device, whatever the server says.
function linkedPeer(saved, deviceId) {
    const tx = saved.transaction, kept = saved.companion;
    if (tx && tx.peer && ['pair_device_sending', 'awaiting_confirmation', 'uncertain', 'committed'].includes(tx.phase)) {
        const id = [tx.deviceId, tx.bootstrap && tx.bootstrap.deviceId, tx.expectedDeviceId].find(Number.isSafeInteger);
        if (id === deviceId) return Buffer.from(tx.peer, 'base64');
    }
    return kept && kept.deviceId === deviceId ? Buffer.from(kept.peer, 'base64') : null;
}

// Keys, messages and settings go only to a device this phone linked itself, over
// the session of the very identity key it approved.
async function trusted(client, jid, deviceId) {
    const C = require('../PrimaryLinkCrypto'), { journalFile } = require('../PrimaryLinking');
    if (!fs.existsSync(journalFile(client))) return null;   // it never linked one
    const saved = client._primaryLinkingForSession().journal.snapshot(), peer = linkedPeer(saved, deviceId);
    if (!peer) return null;
    const identity = await client._signal.store.loadIdentityKey(client._signal.sessionAddress(jid));
    return identity && C.equal(C.bare(identity), peer) ? saved : null;
}

async function send(client, jid, message) {
    const { BinaryNode } = require('../BinaryNode'), { jidStrToObj } = require('../DeviceManager');
    const encrypt = () => client._signal.encrypt(jid, message), mutex = client._sender && client._sender._encryptMutex;
    const enc = mutex ? await mutex.runExclusive(encrypt) : await encrypt();
    if (!client._socket || !client._connected) return;
    client._socket.sendNode(new BinaryNode('message', { id: client._genMsgId(), to: jidStrToObj(jid), type: 'text', category: 'peer' }, [
        new BinaryNode('meta', { appdata: 'default' }, null),
        new BinaryNode('enc', { v: '2', type: enc.type }, enc.ciphertext)
    ]));
}

const respond = (type, requestId, results) => protocolMessage(PEER_RESPONSE, 17,
    Buffer.concat([num(1, type), text(2, requestId), ...results.map(r => len(3, r))]));

// ─── a settings key ──────────────────────────────────────────────────────────

function fingerprint(state) {
    return Buffer.concat([num(1, state.rawId), num(2, state.currentIndex), len(3, Buffer.concat(state.validIndexes.map(varint)))]);
}

// `given`: [hex id, key as the key file holds it], with the state of the linked
// devices to name instead of the one the key was made under.
function keyShareMessage(given, state) {
    return protocolMessage(KEY_SHARE, 7, Buffer.concat(given.map(([hex, key]) => {
        const made = key.fingerprint || {}, at = state || { rawId: made.rawId, currentIndex: made.currentIndex, validIndexes: made.deviceIndexes || [] };
        return len(1, Buffer.concat([len(1, len(1, Buffer.from(hex, 'hex'))),
            len(2, Buffer.concat([len(1, Buffer.from(key.keyData, 'base64')),
                Number.isSafeInteger(at.rawId) ? len(2, fingerprint(at)) : Buffer.alloc(0), num(3, key.timestamp)]))]));
    })));
}

function keyShare(client, saved, wanted) {
    // Only the keys this phone made for its companions.
    const { keys } = require('../PrimaryBootstrap').loadKeys(client);
    const given = wanted.map(id => id.toString('hex')).filter(hex => keys[hex]).map(hex => [hex, keys[hex]]);
    return given.length ? keyShareMessage(given, saved.transaction && saved.transaction.state) : null;
}

// ─── messages ────────────────────────────────────────────────────────────────

function resend(client, keys, requestId) {
    if (!client._messageStore) return null;
    const found = [];
    for (const key of keys.slice(0, MAX_RESENT)) {
        const record = client._messageStore.message(key.remoteJid, key.id, key.fromMe);
        if (record && Buffer.isBuffer(record.raw)) found.push(len(4, len(1, H.messageInfo(key, record))));
    }
    return found.length ? respond(OP.PLACEHOLDER_MESSAGE_RESEND, requestId, found) : null;
}

async function olderMessages(client, wanted, requestId) {
    if (!client._messageStore || !wanted.chatJid) return null;
    const older = H.buildOlderMessages(client._messageStore.snapshot(), {
        ...wanted, count: Math.min(MAX_MESSAGES, wanted.count > 0 ? wanted.count : 50) });
    const blob = await client._sender._uploadMedia('md-msg-hist', older.bytes);
    return H.buildNotification({ blob }, { syncType: ON_DEMAND, requestId, oldest: older.oldest });
}

// ─── a settings collection ───────────────────────────────────────────────────

// Every record the server holds of a collection, in the clear, by index MAC.
async function readRecords(client, name) {
    const { BinaryNode } = require('../BinaryNode');
    const part = (node, tag) => (node && Array.isArray(node.content) ? node.content : []).find(n => n && n.description === tag);
    const keys = client._appStateKeys(), getKey = id => keys[id] || null, records = new Map();
    let state = newState();
    const collect = m => {
        const at = m.indexMac.toString('base64');
        if (m.operation === SyncdProto.REMOVE) records.delete(at);
        else records.set(at, { data: m.data, keyId: m.keyId, valueMac: m.valueMac });
    };
    const read = (mutations, opts) => { state = AppStateSync.decodeMutations(mutations, state, getKey, collect, true, { ...opts, data: true }); };
    for (let round = 0, version = 0; round < MAX_ROUNDS; round++) {
        const attrs = version ? { name, return_snapshot: 'false', version: String(version) } : { name, return_snapshot: 'true' };
        const reply = await client._sendIq(new BinaryNode('iq', { id: client._genMsgId(), to: 's.whatsapp.net', type: 'set', xmlns: 'w:sync:app:state' },
            [new BinaryNode('sync', {}, [new BinaryNode('collection', attrs, null)])]));
        const collection = part(part(reply, 'sync'), 'collection');
        if (!collection || collection.attrs.type === 'error') break;
        const snapshot = part(collection, 'snapshot');
        if (snapshot) {
            const held = SyncdProto.decodeSnapshot(await client._fetchAppStateBlob(SyncdProto.decodeExternalBlobReference(snapshot.content)));
            records.clear();
            read(held.records, { snapshot: true });
            version = held.version;
        }
        for (const node of (part(collection, 'patches') || {}).content || []) {
            const patch = SyncdProto.decodePatch(node.content);
            read(patch.externalMutations ? patch.mutations.concat(SyncdProto.decodeMutations(await client._fetchAppStateBlob(patch.externalMutations))) : patch.mutations);
            if (patch.version != null) version = patch.version;
        }
        if (collection.attrs.has_more_patches !== 'true' || !version) break;
    }
    return records;
}

// The phone's copy is the one that counts, so it goes only whole: each record
// of our own state, read back in the clear, under our own version and hash.
async function collectionCopy(client, name, requestId) {
    if (!COLLECTIONS.includes(name) || !client._appState) return null;
    return client._appStateWriteMutex.runExclusive(async () => {
        await client._syncAppState([name]);
        const state = client._appState.get(name), records = [];
        if (!state.version) return null;
        const held = await readRecords(client, name);
        for (const [at, { valueMac }] of Object.entries(state.indexValueMap || {})) {
            const record = held.get(at);
            if (!record || !record.valueMac.equals(Buffer.from(valueMac))) return null;
            records.push(record);
        }
        const copy = SyncdProto.encodeRecovery({ version: state.version, name, hash: state.hash, records });
        return respond(OP.COMPANION_SYNCD_SNAPSHOT_FATAL_RECOVERY, requestId, [len(8, Buffer.concat([len(1, zlib.gzipSync(copy)), num(2, 1)]))]);
    });
}

// ─── the request ─────────────────────────────────────────────────────────────

const isRequest = decoded => !!(decoded.appStateSyncKeyRequest || decoded.peerDataOperationRequest);

/** Answer one request; resolves to whether an answer went out. */
async function answer(client, decoded, jid, deviceId, requestId) {
    const saved = await trusted(client, jid, deviceId);
    if (!saved) {
        dbg('[DBG] COMPANION_REQUEST from device ' + deviceId + ' not answered: this phone did not link it');
        return false;
    }
    const asked = decoded.peerDataOperationRequest || {};
    const reply = decoded.appStateSyncKeyRequest ? keyShare(client, saved, decoded.appStateSyncKeyRequest)
        : asked.type === OP.PLACEHOLDER_MESSAGE_RESEND ? resend(client, asked.messageKeys, requestId)
        : asked.type === OP.HISTORY_SYNC_ON_DEMAND ? await olderMessages(client, asked.olderMessages, requestId)
        : asked.type === OP.COMPANION_SYNCD_SNAPSHOT_FATAL_RECOVERY ? await collectionCopy(client, asked.collection, requestId) : null;
    const what = decoded.appStateSyncKeyRequest ? 'key' : 'operation ' + asked.type;
    if (reply) await send(client, jid, reply);
    dbg('[DBG] COMPANION_REQUEST ' + what + ' from device ' + deviceId + (reply ? ' answered' : ': nothing to give'));
    return !!reply;
}

module.exports = { answer, isRequest, linkedPeer, trusted, send, keyShareMessage };
