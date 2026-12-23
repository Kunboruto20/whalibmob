'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { SignalStore } = require('../lib/signal/SignalStore');
const { TcTokenStore } = require('../lib/messages/TcTokenStore');
const { createNewStore } = require('../lib/Store');
const { BinaryNode } = require('../lib/BinaryNode');
const P = require('../lib/proto/MessageProto');

// The PN ↔ LID pairing is learned from every alternate address a stanza names
// and kept on disk; a contact's identity change drops their Signal state and
// re-issues our token; a send never waits on a token, carries the contact's
// token or a cstoken, and issues ours after it is out.

const ME_PN = '40700000001', ME_LID = '111000111';
const PEER_PN = '40711111111', PEER_LID = '222000222';
const GROUP = '120363000000000077@g.us';

function jidStr(j) {
  if (typeof j === 'string') return j;
  return (j.user ? j.user + (j.device ? ':' + j.device : '') : '') + '@' + j.server;
}

function client(t, mode = 'web') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lid-map-id-tc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  c._store = createNewStore(ME_PN);
  c._store.registered = true;
  c._mode = mode;
  c._myLid = `${ME_LID}@lid`;
  c._connected = true;
  c._scheduleReconnect = () => { };
  c._signal = SignalProtocol.fromStore(c._store, null, null);
  c._tcTokenStore = new TcTokenStore(path.join(dir, 'tc.json'));
  t.after(() => { c._signal.store.detach(); c._signal.senderKeyStore.detach(); });
  return c;
}
const mappings = c => c._signal.store.getLidMappings();

// ─── learning the pairing ─────────────────────────────────────────────────────

test('a group message teaches the pairing from participant_pn, and keeps it on disk', t => {
  const c = client(t);
  c._learnLidPnFromStanza({ participant: `${PEER_LID}:3@lid`, participant_pn: `${PEER_PN}@s.whatsapp.net`, addressing_mode: 'lid' }, GROUP);
  assert.equal(c._pnToLid.get(PEER_PN), PEER_LID);
  assert.equal(c._lidToPn.get(PEER_LID), PEER_PN);
  assert.equal(mappings(c)[PEER_PN], PEER_LID, 'persisted');
});

test('a phone-addressed group message teaches it from participant_lid', t => {
  const c = client(t);
  c._learnLidPnFromStanza({ participant: `${PEER_PN}:3@s.whatsapp.net`, participant_lid: `${PEER_LID}@lid` }, GROUP);
  assert.equal(c._pnToLid.get(PEER_PN), PEER_LID);
});

test('a LID-addressed group message does not take participant_lid', t => {
  const c = client(t);
  c._learnLidPnFromStanza({ participant: `${PEER_PN}@s.whatsapp.net`, participant_lid: `${PEER_LID}@lid`, addressing_mode: 'lid' }, GROUP);
  assert.equal(c._pnToLid.get(PEER_PN), undefined);
});

test('our own message from another device teaches the chat pairing from peer_recipient_*', t => {
  const a = client(t);
  a._learnLidPnFromStanza({ recipient: `${PEER_LID}@lid`, peer_recipient_pn: `${PEER_PN}@s.whatsapp.net` }, `${ME_LID}:2@lid`);
  assert.equal(a._pnToLid.get(PEER_PN), PEER_LID);
  const b = client(t);
  b._learnLidPnFromStanza({ recipient: `${PEER_PN}@s.whatsapp.net`, peer_recipient_lid: `${PEER_LID}@lid` }, `${ME_PN}:2@s.whatsapp.net`);
  assert.equal(b._pnToLid.get(PEER_PN), PEER_LID);
});

test('a direct message teaches it from sender_pn / sender_lid', t => {
  const a = client(t);
  a._learnLidPnFromStanza({ sender_pn: `${PEER_PN}@s.whatsapp.net` }, `${PEER_LID}@lid`);
  assert.equal(a._pnToLid.get(PEER_PN), PEER_LID);
  const b = client(t);
  b._learnLidPnFromStanza({ sender_lid: `${PEER_LID}@lid` }, `${PEER_PN}@s.whatsapp.net`);
  assert.equal(b._pnToLid.get(PEER_PN), PEER_LID);
});

test('two addresses in the same family are never paired', t => {
  const c = client(t);
  assert.equal(c._storeLidPnMapping(`${PEER_LID}@lid`, '333@lid'), false);
  assert.equal(c._storeLidPnMapping(`${PEER_PN}@s.whatsapp.net`, '407@s.whatsapp.net'), false);
  assert.deepEqual(mappings(c), {});
});

test('community participants are kept on disk too', async t => {
  const c = client(t);
  c._iqOrThrow = async () => new BinaryNode('iq', {}, [new BinaryNode('linked_groups_participants', {}, [
    new BinaryNode('participant', { jid: `${PEER_LID}@lid`, phone_number: `${PEER_PN}@s.whatsapp.net` }, null)
  ])]);
  await c.getLinkedGroupsParticipants('120363000000000099@g.us');
  assert.equal(mappings(c)[PEER_PN], PEER_LID);
});

// ─── identity change ──────────────────────────────────────────────────────────

test('the store drops every session and identity of one user only', () => {
  const s = new SignalStore();
  s._sessions = { [`${PEER_LID}.0`]: 1, [`${PEER_LID}.5`]: 2, [`${PEER_LID}9.0`]: 3 };
  s._identities = { [`${PEER_LID}.0`]: 'a', [`${PEER_PN}.0`]: 'b' };
  assert.equal(s.deleteAllForUser(PEER_LID), 3);
  assert.deepEqual(s._sessions, { [`${PEER_LID}9.0`]: 3 });
  assert.deepEqual(s._identities, { [`${PEER_PN}.0`]: 'b' });
});

test('an identity change drops the contact under both addresses, re-issues our token and emits identity_change', async t => {
  const c = client(t);
  c._storeLidPnMapping(`${PEER_LID}@lid`, `${PEER_PN}@s.whatsapp.net`);
  const st = c._signal.store;
  st._sessions[`${PEER_LID}.0`] = 'x'; st._sessions[`${PEER_LID}.5`] = 'y'; st._sessions[`${PEER_PN}.0`] = 'z';
  st._identities[`${PEER_LID}.0`] = 'i'; st._sessions[`${ME_LID}.2`] = 'keep';
  const senderTs = Math.floor(Date.now() / 1000) - 3600;
  c._tcTokenStore.setSenderTimestamp(`${PEER_LID}@lid`, senderTs);

  const issued = [];
  c._issuePrivacyTokens = async (jid, ts) => { issued.push([jid, ts]); return new BinaryNode('iq', { type: 'result' }, null); };
  let replenished = 0;
  c._checkAndReplenishPreKeys = () => { replenished++; };
  const events = [];
  c.on('identity_change', e => events.push(e));

  c._processNotification(new BinaryNode('notification', { from: `${PEER_PN}@s.whatsapp.net`, type: 'encrypt', t: '1797000000', id: 'n1' },
    [new BinaryNode('identity', {}, null)]));
  await new Promise(r => setTimeout(r, 20));

  assert.deepEqual(Object.keys(st._sessions), [`${ME_LID}.2`], 'only the contact was dropped');
  assert.deepEqual(st._identities, {});
  assert.deepEqual(issued, [[`${PEER_LID}@lid`, senderTs]], 'our token re-issued with the last issuance time');
  assert.deepEqual(events, [{ jid: `${PEER_PN}@s.whatsapp.net`, user: PEER_PN, ts: 1797000000 }]);
  assert.equal(replenished, 0);
});

test('without a previous issuance an identity change re-issues nothing', async t => {
  const c = client(t);
  const issued = [];
  c._issuePrivacyTokens = async (jid, ts) => { issued.push([jid, ts]); return null; };
  c._processNotification(new BinaryNode('notification', { from: `${PEER_LID}@lid`, type: 'encrypt', id: 'n2' },
    [new BinaryNode('identity', {}, null)]));
  await new Promise(r => setTimeout(r, 20));
  assert.deepEqual(issued, []);
});

test('an encrypt notification with a key count still tops up our prekeys', t => {
  const c = client(t);
  let replenished = 0;
  c._checkAndReplenishPreKeys = () => { replenished++; };
  c._processNotification(new BinaryNode('notification', { from: 's.whatsapp.net', type: 'encrypt', id: 'n3' },
    [new BinaryNode('count', { value: '3' }, null)]));
  assert.equal(replenished, 1);
});

// ─── tctoken on send ──────────────────────────────────────────────────────────

function sender(t, { token, salt = true } = {}) {
  const c = client(t);
  c._storeLidPnMapping(`${PEER_LID}@lid`, `${PEER_PN}@s.whatsapp.net`);
  if (salt) c._store.nctSalt = Buffer.alloc(32, 7).toString('base64');
  if (token) c._tcTokenStore.setToken(`${PEER_LID}@lid`, Buffer.from('peer-token'), token);
  c._devMgr = {
    async _doUsyncIq() { }, async bulkEnsureSessions() { return []; },
    async bulkEnsureSessionsForLid(lid) { return [`${lid}@lid`]; },
    async ensureOwnLidDeviceSessions() { return []; }, async ensureOwnDeviceSessions() { return []; }, clearCache() { }
  };
  c._signal.encrypt = async () => ({ type: 'msg', ciphertext: Buffer.from('ct') });
  const order = [];
  c._issuePrivacyTokens = async (jid, ts) => { order.push(['issue', jid, ts]); return new BinaryNode('iq', { type: 'result' }, null); };
  c._socket = { close() { }, sendNode(n) {
    if (n.description === 'message') order.push(['message', n]);
    if (n.description === 'message') queueMicrotask(() => c._handleAck(new BinaryNode('ack', { id: n.attrs.id, class: 'message', from: n.attrs.to }, null)));
  } };
  c._sender = new MessageSender(c);
  return { c, order };
}
const tags = n => n.content.map(x => x.description);
const settle = () => new Promise(r => setTimeout(r, 20));

test('a first message goes out at once with a cstoken, and our token is issued after it', async t => {
  const { c, order } = sender(t);
  await c.sendText(`${PEER_PN}@s.whatsapp.net`, 'salut');
  await settle();
  assert.equal(order[0][0], 'message', 'the message is not held for a token');
  const msg = order[0][1];
  assert.ok(tags(msg).includes('cstoken'));
  assert.ok(!tags(msg).includes('tctoken'));
  assert.equal(order[1][0], 'issue');
  assert.equal(order[1][1], `${PEER_LID}@lid`);
  assert.equal(c._tcTokenStore.get(`${PEER_LID}@lid`).senderTimestamp, order[1][2], 'issuance time recorded');
});

test('a live token from the contact rides once on the stanza, for every device', async t => {
  const { c, order } = sender(t, { token: Math.floor(Date.now() / 1000) - 60 });
  await c.sendText(`${PEER_PN}@s.whatsapp.net`, 'salut');
  const msg = order.find(o => o[0] === 'message')[1];
  assert.equal(tags(msg).filter(x => x === 'tctoken').length, 1);
  assert.ok(!tags(msg).includes('cstoken'));
  assert.ok(!msg.content.find(x => x.description === 'participants').content.some(to => to.content.some(e => e.description === 'tctoken')),
    'not per device');
});

test('an expired token is not attached and is not cleared', async t => {
  const old = Math.floor(Date.now() / 1000) - 40 * 24 * 3600;
  const { c, order } = sender(t, { token: old });
  await c.sendText(`${PEER_PN}@s.whatsapp.net`, 'salut');
  const msg = order.find(o => o[0] === 'message')[1];
  assert.ok(!tags(msg).includes('tctoken'));
  assert.ok(tags(msg).includes('cstoken'));
  assert.ok(c._tcTokenStore.get(`${PEER_LID}@lid`).token, 'left for the prune');
});

test('a protocol message carries a cstoken and issues our token too', async t => {
  const { c, order } = sender(t);
  const payload = P.encodeMessage('protocol', P.encodeProtocolMessage({ type: 0 }));
  await c._sender._sendMessage(`${PEER_PN}@s.whatsapp.net`, 'PROTO1', payload, 'text', { _protocol: true });
  await settle();
  const msg = order.find(o => o[0] === 'message')[1];
  assert.ok(tags(msg).includes('cstoken'));
  assert.ok(order.some(o => o[0] === 'issue'));
});

test('the status query carries the contact\'s token', async t => {
  const c = client(t);
  c._storeLidPnMapping(`${PEER_LID}@lid`, `${PEER_PN}@s.whatsapp.net`);
  c._tcTokenStore.setToken(`${PEER_LID}@lid`, Buffer.from('peer-token'), Math.floor(Date.now() / 1000));
  let iq = null;
  c._sendIq = async n => { iq = n; return null; };
  await c.queryAbout(`${PEER_PN}@s.whatsapp.net`).catch(() => { });
  const user = iq.content[0].content.find(x => x.description === 'list').content[0];
  assert.equal(user.content[0].description, 'tctoken');
  assert.equal(Buffer.from(user.content[0].content).toString(), 'peer-token');
});

test('a new session from a contact (pkmsg) does not re-issue our token', async t => {
  const c = client(t);
  c._storeLidPnMapping(`${PEER_LID}@lid`, `${PEER_PN}@s.whatsapp.net`);
  c._tcTokenStore.setSenderTimestamp(`${PEER_LID}@lid`, Math.floor(Date.now() / 1000) - 60);
  let reissued = 0;
  c._reissueTcTokenAfterIdentityChange = () => { reissued++; };
  c._socket = { close() { }, sendNode() { } };
  c._sender = new MessageSender(c);
  const { preKeys, update } = c._signal.getNextPreKeys(1); c._signal.commitPreKeyUpload(update);
  const spk = c._signal.getSignedPreKeyForUpload();
  const peerStore = createNewStore(PEER_PN); const peer = SignalProtocol.fromStore(peerStore, null, null);
  await peer.buildSessionFromBundle(`${ME_LID}@lid`, {
    registrationId: c._store.registrationId, identityKey: c._store.identityKeyPair.public,
    signedPreKey: { keyId: spk.keyId, publicKey: spk.keyPair.pubKey, signature: spk.signature },
    preKey: { keyId: preKeys[0].keyId, publicKey: preKeys[0].pubKey }
  });
  const enc = await peer.encrypt(`${ME_LID}@lid`, P.encodeMessage('text', P.encodeText('salut')));
  assert.equal(enc.type, 'pkmsg');
  const got = new Promise(r => c.once('message', r));
  await c._handleMessage(new BinaryNode('message', { from: `${PEER_LID}@lid`, sender_pn: `${PEER_PN}@s.whatsapp.net`, id: 'IN1', type: 'text', t: '1797000000' },
    [new BinaryNode('enc', { v: '2', type: 'pkmsg' }, enc.ciphertext)]));
  await got;
  await settle();
  assert.equal(reissued, 0);
});
