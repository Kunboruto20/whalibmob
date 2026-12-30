'use strict';
// What this account's phone answers to the devices linked to it, and what it
// keeps to itself.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode } = require('../lib/BinaryNode');
const { createNewStore } = require('../lib/Store');
const { AppStateStore } = require('../lib/appstate/AppStateStore');
const AppStateSync = require('../lib/appstate/AppStateSync');
const SyncdProto = require('../lib/appstate/SyncdProto');
const Mutations = require('../lib/appstate/Mutations');
const { newState } = require('../lib/appstate/LTHash');
const { PrimaryMessageStore } = require('../lib/primary/MessageStore');
const { decodeHistorySync, decodeWebMessageInfo, saveAppStateSyncKeys } = require('../lib/HistorySyncHandler');
const P = require('../lib/proto/MessageProto');
const { linkedPeer } = require('../lib/primary/CompanionRequests');

const PHONE = '15550000123', LID = '1234567890', WEB = `${PHONE}:7@s.whatsapp.net`;
const ANA = '111@lid', ANA_PN = '40799999999@s.whatsapp.net', GROUP = '120363000000000000@g.us', T = 1790000000;
const KEY = 'a1b2c3d4e5f6', KEY_DATA = crypto.randomBytes(32);
const PEER = crypto.randomBytes(32);
const STATE = { rawId: 77, timestamp: T, currentIndex: 1, validIndexes: [0, 1] };
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
const words = s => P.field(1, 2, Buffer.from(s, 'utf8'));

// A connected phone. Signal is the identity function: what is sent is read as is.
function phone(t, { linked = true, identity = PEER, store = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'companion-requests-'));
  fs.chmodSync(dir, 0o700);
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false });
  c._store = createNewStore(PHONE);
  c._store.registered = true;
  c._myLid = LID + '@lid';
  c._connected = true;
  c._scheduleReconnect = () => {};
  c.sent = [];
  c.lists = [];
  c._socket = { sendNode: n => c.sent.push(n), close() {} };
  c._signal = {
    sessionAddress: jid => jid.split('@')[0].replace(':', '.'), async deleteSession(jid) { c.dropped = (c.dropped || []).concat(jid); },
    store: { async loadIdentityKey() { return identity && Buffer.concat([Buffer.from([5]), identity]); } },
    async encrypt(jid, m) { return { type: 'msg', ciphertext: m }; }
  };
  c._devMgr = { clearCache: keys => c.lists.push(keys) };
  c._sender = { async _uploadMedia(kind, buf) {
    c.uploaded = { kind, buf };
    return { directPath: '/v/x', mediaKey: Buffer.alloc(32, 1), fileSha256: crypto.createHash('sha256').update(buf).digest(), fileEncSha256: Buffer.alloc(32, 2), fileLength: buf.length };
  } };
  c._appState = new AppStateStore(path.join(dir, PHONE + '.appState.json'));
  if (store) c._messageStore = PrimaryMessageStore.open({ dir, phone: PHONE, now: () => (T + 1000) * 1000 / 1000 });
  fs.writeFileSync(path.join(dir, PHONE + '.appStateKeys.json'), JSON.stringify({ [KEY]: { keyData: KEY_DATA.toString('base64'), timestamp: T * 1000,
    fingerprint: { rawId: 77, currentIndex: 1, deviceIndexes: [0, 1] }, source: 'primary_bootstrap' } }), { mode: 0o600 });
  if (linked) {
    c._primaryLinkingForSession().journal.update(s => { s.transaction = { id: crypto.randomUUID(), method: 'code', phase: 'awaiting_confirmation', startedAt: T,
      peer: PEER.toString('base64'), state: STATE, before: [{ id: 0, hasKeyIndex: false, keyIndex: 0 }], expectedDeviceId: 7 }; });
  }
  t.after(() => { try { if (c._messageStore) c._messageStore.close(); } catch (_) {} c.disconnect(); fs.rmSync(dir, { recursive: true, force: true }); });
  c.dir = dir;
  // One request as it comes in, and the answers it brought, decoded.
  c.ask = async (message, { from = WEB, category = 'peer', own = true } = {}) => {
    c.sent.length = 0;
    c._handleProtocolMessage(P.decodeMessageContainer(message), 'REQ1', new BinaryNode('message', { id: 'REQ1', from, ...(category ? { category } : {}) }, null), own);
    await settle();
    return c.sent.filter(n => n.description === 'message').map(n => P.decodeMessageContainer(n.content.find(x => x.description === 'enc').content));
  };
  return c;
}
const keyRequest = (...ids) => P.encodeMessage('protocol', P.encodeProtocolMessage({ type: 7, appStateSyncKeyRequest: P.encodeAppStateSyncKeyRequest(ids.map(i => Buffer.from(i, 'hex'))) }));
const operation = pdo => P.encodeMessage('protocol', P.encodeProtocolMessage({ type: 16, peerDataOperationRequestMessage: P.encodePeerDataOperationRequestMessage(pdo) }));
const lost = (...keys) => operation({ peerDataOperationRequestType: 4, placeholderMessageResendRequest: keys.map(messageKey => ({ messageKey })) });
const older = o => operation({ peerDataOperationRequestType: 3, historySyncOnDemandRequest: o });
const copyOf = name => operation({ peerDataOperationRequestType: 8, syncdCollectionFatalRecoveryRequest: { collectionName: name, timestamp: T } });

// ─── a settings key ──────────────────────────────────────────────────────────

test('a settings key the companion lacks is given to it, as a peer message to that device', async t => {
  const c = phone(t);
  const [got] = await c.ask(keyRequest(KEY, 'ffffffffffff'));
  assert.equal(got.subtype, 'app_state_sync_key_share');
  assert.equal(got.appStateSyncKeyShare.keys.length, 1, 'only the one it has');
  assert.equal(got.appStateSyncKeyShare.keys[0].keyId, KEY);
  assert.deepEqual(got.appStateSyncKeyShare.keys[0].keyData, KEY_DATA);
  const node = c.sent.find(n => n.description === 'message');
  assert.equal(node.attrs.category, 'peer');
  assert.equal(String(node.attrs.to.user) + ':' + node.attrs.to.device, PHONE + ':7');
  assert.ok(c.sent.some(n => n.description === 'receipt' && n.attrs.type === 'peer_msg'), 'and the request has its receipt');
});

test('a key nobody here made is not answered', async t => {
  assert.equal((await phone(t).ask(keyRequest('ffffffffffff'))).length, 0);
});

test('nothing is given to a device this phone did not link', async t => {
  assert.equal((await phone(t).ask(keyRequest(KEY), { from: `${PHONE}:9@s.whatsapp.net` })).length, 0, 'another device number');
  assert.equal((await phone(t, { identity: crypto.randomBytes(32) }).ask(keyRequest(KEY))).length, 0, 'the number, with another key');
  assert.equal((await phone(t, { identity: null }).ask(keyRequest(KEY))).length, 0, 'no key known');
  const never = phone(t, { linked: false });
  assert.equal((await never.ask(keyRequest(KEY))).length, 0, 'none was ever linked');
  assert.equal(fs.existsSync(path.join(never.dir, PHONE + '.primary-linking.json')), false, 'and no journal is made for it');
});

test('nothing is given to another account, outside a peer message, or by a companion', async t => {
  assert.equal((await phone(t).ask(keyRequest(KEY), { own: false })).length, 0);
  assert.equal((await phone(t).ask(keyRequest(KEY), { category: null })).length, 0);
  const web = phone(t);
  web._mode = 'web';
  assert.equal((await web.ask(keyRequest(KEY))).length, 0);
});

test('the companion is known by the last link, and by the one kept after another approval', () => {
  const peer = PEER.toString('base64'), other = crypto.randomBytes(32).toString('base64');
  const tx = phase => ({ transaction: { phase, peer, bootstrap: { deviceId: 7 } } });
  assert.deepEqual(linkedPeer(tx('awaiting_confirmation'), 7), PEER);
  assert.deepEqual(linkedPeer(tx('committed'), 7), PEER);
  assert.equal(linkedPeer(tx('awaiting_confirmation'), 8), null);
  assert.equal(linkedPeer(tx('abandoned'), 7), null, 'a link given up');
  assert.equal(linkedPeer(tx('exchange_failed'), 7), null);
  const kept = { companion: { deviceId: 7, peer }, transaction: { phase: 'awaiting_confirmation', peer: other, expectedDeviceId: 8 } };
  assert.deepEqual(linkedPeer(kept, 7), PEER);
});

// ─── a message it could not open ─────────────────────────────────────────────

test('a lost message is sent again from the store, asked for under either jid', async t => {
  const c = phone(t);
  c._messageStore.setChatMeta(ANA, { pnJid: ANA_PN });
  c._messageStore.recordIncoming({ id: 'M1', chat: ANA, ts: T, pushName: 'Ana', raw: words('salut'), info: { kind: 'content' } });
  c._messageStore.recordIncoming({ id: 'G1', chat: GROUP, participant: ANA, ts: T + 1, raw: words('in grup'), info: { kind: 'content' } });
  const [got] = await c.ask(lost({ remoteJid: ANA_PN, fromMe: false, id: 'M1' }, { remoteJid: GROUP, fromMe: false, id: 'G1', participant: ANA }, { remoteJid: ANA, fromMe: false, id: 'NONE' }));
  assert.equal(got.subtype, 'peer_data_operation_response');
  const answer = got.peerDataOperationResponse;
  assert.equal(answer.type, 4);
  assert.equal(answer.requestId, 'REQ1');
  const infos = answer.webMessages.map(decodeWebMessageInfo);
  assert.deepEqual(infos.map(i => [i.key.remoteJid, i.key.id, i.message.text]), [[ANA_PN, 'M1', 'salut'], [GROUP, 'G1', 'in grup']]);
  assert.equal(infos[1].key.participant, ANA);
});

test('a revoked message, or one of a chat it is not in, is not sent again', async t => {
  const c = phone(t);
  c._messageStore.recordIncoming({ id: 'M1', chat: ANA, ts: T, raw: words('sters'), info: { kind: 'content' } });
  c._messageStore.recordIncoming({ id: 'M2', chat: ANA, ts: T, raw: words('al ei'), info: { kind: 'content' } });
  c._messageStore.tombstone(ANA, 'M1', 'revoked');
  assert.equal((await c.ask(lost({ remoteJid: ANA, fromMe: false, id: 'M1' }))).length, 0);
  assert.equal((await c.ask(lost({ remoteJid: '222@lid', fromMe: false, id: 'M2' }))).length, 0);
  assert.equal((await c.ask(lost({ remoteJid: ANA, fromMe: true, id: 'M2' }))).length, 0, 'theirs is not ours');
});

// ─── older messages ──────────────────────────────────────────────────────────

function chatOf(c, n) {
  for (let i = 1; i <= n; i++) c._messageStore.recordIncoming({ id: 'M' + i, chat: ANA, ts: T + i, raw: words('nr ' + i), info: { kind: 'content' } });
}
const chunkOf = c => { assert.equal(c.uploaded.kind, 'md-msg-hist'); return decodeHistorySync(zlib.inflateSync(c.uploaded.buf)); };
const idsOf = chunk => chunk.conversations[0].messages.map(m => m.key.id);

test('the messages before the oldest one it has, newest first, numbered as in the whole chat', async t => {
  const c = phone(t);
  chatOf(c, 10);
  const [got] = await c.ask(older({ chatJid: ANA, oldestMsgId: 'M8', oldestMsgFromMe: false, onDemandMsgCount: 3, oldestMsgTimestampMs: (T + 8) * 1000 }));
  assert.equal(got.subtype, 'history_sync');
  assert.equal(got.historySyncNotification.syncType, 6);
  const chunk = chunkOf(c);
  assert.equal(chunk.syncType, 6);
  assert.deepEqual(idsOf(chunk), ['M7', 'M6', 'M5']);
  const f = P.decodeFields(P.decodeFields(zlib.inflateSync(c.uploaded.buf))[2]);
  assert.deepEqual([].concat(f[2]).map(b => P.decodeFields(b)[2]), [7, 6, 5]);
  assert.equal(f[11], 2, 'more is left on the phone');
  const note = P.decodeFields(P.decodeFields(P.decodeFields(c.sent.find(n => n.description === 'message').content[1].content)[12])[6]);
  assert.equal(note[12].toString(), 'REQ1', 'names the request');
  assert.equal(note[10], T + 5, 'and the oldest message in it');
});

test('the first messages of a chat say that nothing is left, and so does a chat it has nothing of', async t => {
  const c = phone(t);
  chatOf(c, 4);
  const end = () => P.decodeFields(P.decodeFields(zlib.inflateSync(c.uploaded.buf))[2])[11];
  await c.ask(older({ chatJid: ANA, oldestMsgId: 'M3', oldestMsgFromMe: false, onDemandMsgCount: 50 }));
  assert.deepEqual(idsOf(chunkOf(c)), ['M2', 'M1']);
  assert.equal(end(), 1);
  assert.equal((await c.ask(older({ chatJid: '222@lid', oldestMsgId: 'X', onDemandMsgCount: 50 }))).length, 1);
  assert.deepEqual(chunkOf(c).conversations[0].messages, []);
  assert.equal(end(), 1);
});

test('a message the phone does not have is placed by its time', async t => {
  const c = phone(t);
  chatOf(c, 6);
  await c.ask(older({ chatJid: ANA, oldestMsgId: 'GONE', onDemandMsgCount: 2, oldestMsgTimestampMs: (T + 4) * 1000 }));
  assert.deepEqual(idsOf(chunkOf(c)), ['M3', 'M2']);
  await c.ask(older({ chatJid: ANA, oldestMsgId: 'GONE', onDemandMsgCount: 2, oldestMsgTimestampMs: T + 4 }));
  assert.deepEqual(idsOf(chunkOf(c)), ['M3', 'M2'], 'given in seconds');
});

test('without the message store the phone does not answer for messages', async t => {
  const c = phone(t, { store: false });
  assert.equal((await c.ask(older({ chatJid: ANA, oldestMsgId: 'M3', onDemandMsgCount: 5 }))).length, 0);
  assert.equal((await c.ask(lost({ remoteJid: ANA, fromMe: false, id: 'M1' }))).length, 0);
});

// ─── its own copy of a settings collection ───────────────────────────────────

// The server: patches it was given, each with the version it put on it.
function settings(c, descs, held = descs.length) {
  const patches = [];
  let state = newState();
  for (const d of descs) {
    const built = AppStateSync.buildPatch(d, Buffer.from(KEY, 'hex'), KEY_DATA, state);
    state = built.state;
    patches.push(Buffer.concat([P.field(1, 2, P.field(1, 0, P.varint(state.version))), built.patch]));
  }
  c._appState.set('regular_low', state);
  c._sendIq = async iq => {
    const col = iq.content[0].content[0], from = Number(col.attrs.version || 0);
    c.asked = (c.asked || []).concat(col.attrs);
    const given = patches.slice(from, held).map(p => new BinaryNode('patch', {}, p));
    return new BinaryNode('iq', { type: 'result' }, [new BinaryNode('sync', {}, [new BinaryNode('collection', { name: 'regular_low' }, given.length ? [new BinaryNode('patches', {}, given)] : null)])]);
  };
  return state;
}

test('the copy of a collection holds each setting in the clear, with the phone\'s version and hash', async t => {
  const c = phone(t);
  const state = settings(c, [Mutations.pinPatch(ANA, true), Mutations.pinPatch('222@lid', true), Mutations.pinPatch(ANA, false)]);
  const [got] = await c.ask(copyOf('regular_low'));
  const [snap] = got.peerDataOperationResponse.snapshots;
  assert.equal(snap.compressed, true);
  const copy = SyncdProto.decodeRecovery(zlib.gunzipSync(snap.data)), seen = [];
  assert.equal(copy.name, 'regular_low');
  const taken = AppStateSync.decodeRecovery(copy, () => ({ keyData: KEY_DATA }), m => seen.push([m.index[1], m.action.pinAction.pinned]));
  assert.equal(taken.version, 3);
  assert.deepEqual(taken.hash, state.hash);
  assert.deepEqual(Object.keys(taken.indexValueMap).sort(), Object.keys(state.indexValueMap).sort());
  assert.deepEqual(seen.sort(), [[ANA, false], ['222@lid', true]].sort());
});

test('settings the server hands over as one file are read back too', async t => {
  const c = phone(t);
  const { len, state } = { len: (id, b) => P.field(id, 2, b), state: settings(c, [Mutations.pinPatch(ANA, true), Mutations.pinPatch('222@lid', true)]) };
  const patches = (await c._sendIq(new BinaryNode('iq', {}, [new BinaryNode('sync', {}, [new BinaryNode('collection', {}, null)])]))).content[0].content[0].content[0].content;
  const records = patches.flatMap(p => SyncdProto.decodePatch(p.content).mutations)
    .map(m => len(2, Buffer.concat([len(1, len(1, m.indexBlob)), len(2, len(1, m.valueBlob)), len(3, len(1, m.keyId))])));
  const file = Buffer.concat([len(1, P.field(1, 0, P.varint(2))), ...records, len(4, len(1, Buffer.from(KEY, 'hex')))]);
  c._fetchAppStateBlob = async () => file;
  c._sendIq = async iq => new BinaryNode('iq', { type: 'result' }, [new BinaryNode('sync', {}, [new BinaryNode('collection', { name: 'regular_low' },
    iq.content[0].content[0].attrs.return_snapshot === 'true' ? [new BinaryNode('snapshot', {}, Buffer.alloc(4))] : null)])]);
  const [got] = await c.ask(copyOf('regular_low'));
  const copy = SyncdProto.decodeRecovery(zlib.gunzipSync(got.peerDataOperationResponse.snapshots[0].data));
  assert.equal(copy.records.length, 2);
  assert.deepEqual(copy.hash, state.hash);
});

test('a copy that would not be whole is not sent, nor one of nothing', async t => {
  const c = phone(t);
  settings(c, [Mutations.pinPatch(ANA, true), Mutations.pinPatch('222@lid', true)], 1);
  assert.equal((await c.ask(copyOf('regular_low'))).length, 0, 'the server gives one of two');
  const d = phone(t);
  settings(d, []);
  assert.equal((await d.ask(copyOf('regular_low'))).length, 0);
  assert.equal((await d.ask(copyOf('no_such_collection'))).length, 0);
});

// ─── unlinking one from the phone ────────────────────────────────────────────

function server(c, devices, { keeps = false } = {}) {
  c.iqs = [];
  c._sendIq = async iq => {
    c.iqs.push(iq);
    const reply = content => new BinaryNode('iq', { id: iq.attrs.id, type: 'result', from: 's.whatsapp.net' }, content);
    if (iq.attrs.xmlns === 'md') {
      const { jid, all } = iq.content[0].attrs;
      if (!keeps) devices = devices.filter(id => id === 0 || !(all === 'true' || id === jid.device));
      return reply([]);
    }
    return reply([new BinaryNode('usync', {}, [new BinaryNode('list', {}, [new BinaryNode('user', { jid: PHONE + '@s.whatsapp.net' }, [new BinaryNode('devices', {}, [
      new BinaryNode('device-list', {}, devices.map(id => new BinaryNode('device', id ? { id: String(id), 'key-index': String(id) } : { id: '0' }, null)))])])])])]);
  };
  return () => devices;
}
const removal = c => c.iqs.find(i => i.attrs.xmlns === 'md').content[0];

test('one companion is unlinked, and what the phone held for it goes', async t => {
  const c = phone(t), left = server(c, [0, 7, 8]);
  c._primaryLinkingForSession().journal.update(s => { s.companion = { deviceId: 7, keyIndex: 1, peer: PEER.toString('base64') }; });
  assert.deepEqual(await c.removeLinkedDevice({ deviceId: 7 }), { removed: [7] });
  assert.deepEqual(left(), [0, 8]);
  assert.equal(removal(c).description, 'remove-companion-device');
  assert.equal(removal(c).attrs.reason, 'user_initiated');
  assert.deepEqual([removal(c).attrs.jid.user, removal(c).attrs.jid.device], [PHONE, 7]);
  assert.deepEqual(c.dropped, [WEB], 'its session');
  assert.deepEqual(c.lists.at(-1), [PHONE, 'lid:' + LID], 'the list that named it');
  const saved = c._primaryLinkingForSession().journal.snapshot();
  assert.equal(saved.transaction.phase, 'abandoned', 'a new approval is not held up');
  assert.equal(saved.reservationFloor.currentIndex, 1, 'its key index is not used again');
  assert.equal(saved.companion, undefined);
  assert.equal((await c.ask(keyRequest(KEY))).length, 0, 'and it gets no more answers');
});

test('every companion at once, or none when there is none', async t => {
  const c = phone(t), left = server(c, [0, 7, 8]);
  assert.deepEqual(await c.removeLinkedDevice({ all: true }), { removed: [7, 8] });
  assert.deepEqual(left(), [0]);
  assert.equal(removal(c).attrs.all, 'true');
  assert.equal(removal(c).attrs.jid, undefined);
  const d = phone(t);
  server(d, [0]);
  assert.deepEqual(await d.removeLinkedDevice({ all: true }), { removed: [] });
  assert.equal(d.iqs.some(i => i.attrs.xmlns === 'md'), false);
});

test('another companion leaves the link as it is', async t => {
  const c = phone(t);
  server(c, [0, 7, 8]);
  await c.removeLinkedDevice({ deviceId: 8 });
  assert.equal(c._primaryLinkingForSession().journal.snapshot().transaction.phase, 'awaiting_confirmation');
  assert.equal((await c.ask(keyRequest(KEY))).length, 1);
});

test('the phone itself, an unknown number or none is refused before anything is sent', async t => {
  const c = phone(t);
  server(c, [0, 7]);
  for (const which of [{ deviceId: 0 }, {}, undefined, { deviceId: 7, all: true }, { deviceId: '7' }]) {
    await assert.rejects(c.removeLinkedDevice(which), { code: 'PRIMARY_LINK_DEVICE_REQUIRED' });
  }
  await assert.rejects(c.removeLinkedDevice({ deviceId: 9 }), { code: 'PRIMARY_LINK_DEVICE_UNKNOWN' });
  assert.equal(c.iqs.some(i => i.attrs.xmlns === 'md'), false);
});
