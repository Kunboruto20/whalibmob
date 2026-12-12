'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { createNewStore } = require('../lib/Store');
const { BinaryNode } = require('../lib/BinaryNode');
const { PeerDataOperationRequestType } = require('../lib/proto/MessageProto');
const { MessageSender } = require('../lib/messages/MessageSender');
const { DeviceManager } = require('../lib/DeviceManager');

// Peer messages (asking our own phone for something) go to our own user with no device
// part, one bare <enc> for the session with our primary, no prekey fetch.

const OWN_PN  = '40700000001';
const OWN_LID = '111000111';

function jidStr(j) {
  if (typeof j === 'string') return j;
  if (!j) return String(j);
  return (j.user ? j.user + (j.device ? ':' + j.device : '') : '') + '@' + j.server;
}

function companion(t, { session = true, mode = 'web' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'peer-messages-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const client = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  client._store = createNewStore(OWN_PN);
  client._store.registered = true;
  client._store.me = { id: `${OWN_PN}:38@s.whatsapp.net` };
  client._store.deviceIndex = 38;
  client._mode = mode;
  client._myLid = `${OWN_LID}:38@lid`;
  client._connected = true;
  client._scheduleReconnect = () => { };
  client._signal = SignalProtocol.fromStore(client._store, null, null);

  const calls = { hasSession: [], encrypt: [], fetched: [], deleted: [] };
  client._signal.hasSession = async jid => { calls.hasSession.push(jid); return session; };
  client._signal.encrypt = async (jid, buf) => {
    calls.encrypt.push(jid);
    return { type: 'msg', ciphertext: Buffer.from('ct') };
  };
  client._signal.deleteSession = async jid => { calls.deleted.push(jid); };
  client._devMgr = new DeviceManager(client);
  client._devMgr.fetchBundles = async jids => { calls.fetched.push(...jids); return new Map(); };
  client._sender = new MessageSender(client);
  t.after(() => { client._signal.store.detach(); client._signal.senderKeyStore.detach(); });

  const sent = [];
  client._socket = { close() { }, sendNode(node) { sent.push(node); } };
  return { client, sent, calls };
}

const childTags = node => (node.content || []).map(c => c.description);

test('a placeholder resend goes to our own user, encrypted for the primary LID, as a bare <enc>', async t => {
  const { client, sent, calls } = companion(t);
  await client.sendPeerDataOperationMessage({
    peerDataOperationRequestType: PeerDataOperationRequestType.PLACEHOLDER_MESSAGE_RESEND,
    placeholderMessageResendRequest: [{ messageKey: { remoteJid: '40711111111@s.whatsapp.net', fromMe: false, id: 'ABC' } }]
  });

  assert.equal(sent.length, 1);
  const msg = sent[0];
  assert.equal(msg.description, 'message');
  assert.equal(jidStr(msg.attrs.to), `${OWN_PN}@s.whatsapp.net`, 'no device part on the destination');
  assert.equal(msg.attrs.category, 'peer');
  assert.equal(msg.attrs.type, 'text');
  assert.equal(msg.attrs.push_priority, undefined, 'only history-on-demand is pushed with high_force');
  assert.deepEqual(childTags(msg), ['meta', 'enc']);
  assert.equal(msg.content[0].attrs.appdata, 'default');
  assert.deepEqual(calls.encrypt, [`${OWN_LID}@lid`], 'encrypted once, for the primary (device 0) LID');
  assert.deepEqual(calls.fetched, [], 'no prekey fetch');
});

test('a history-on-demand request is pushed high_force and marked privacy sensitive', async t => {
  const { client, sent } = companion(t);
  await client.fetchMessageHistory(50, { remoteJid: '40711111111@s.whatsapp.net', id: 'X', fromMe: true }, 1700000000000);
  assert.equal(sent[0].attrs.push_priority, 'high_force');
  assert.equal(sent[0].attrs.privacy_sensitive, '1');
});

test('an app-state key request is a peer message pushed high', async t => {
  const { client, sent, calls } = companion(t);
  const id = await client.requestAppStateKeys([Buffer.from([0, 0, 1, 2]).toString('base64')]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].attrs.id, id);
  assert.equal(jidStr(sent[0].attrs.to), `${OWN_PN}@s.whatsapp.net`);
  assert.equal(sent[0].attrs.category, 'peer');
  assert.equal(sent[0].attrs.push_priority, 'high');
  assert.deepEqual(childTags(sent[0]), ['meta', 'enc']);
  assert.deepEqual(calls.fetched, []);
});

test('without a session with the primary the send fails, with no key fetch and no session wipe', async t => {
  const { client, sent, calls } = companion(t, { session: false });
  await assert.rejects(
    client.sendPeerDataOperationMessage({
      peerDataOperationRequestType: PeerDataOperationRequestType.PLACEHOLDER_MESSAGE_RESEND,
      placeholderMessageResendRequest: [{ messageKey: { remoteJid: 'a@s.whatsapp.net', id: 'Z' } }]
    }),
    /NO_SESSION/);
  assert.equal(sent.length, 0);
  assert.deepEqual(calls.fetched, []);
  assert.deepEqual(calls.deleted, []);
});

test('without a known LID the primary is addressed by phone number', async t => {
  const { client, calls } = companion(t);
  client._myLid = null;
  await client._sendPeerMessage(Buffer.from([1]));
  assert.deepEqual(calls.encrypt, [`${OWN_PN}@s.whatsapp.net`]);
});

test('placeholder message keys name the chat, sender and fromMe correctly', async t => {
  const { client } = companion(t);
  const dm = client._placeholderMessageKey(
    new BinaryNode('message', { from: '40711111111:3@s.whatsapp.net' }, null), 'M1');
  assert.deepEqual(dm, { remoteJid: '40711111111@s.whatsapp.net', fromMe: false, id: 'M1' });

  const group = client._placeholderMessageKey(
    new BinaryNode('message', { from: '120363000000000077@g.us', participant: '222333:5@lid' }, null), 'M2');
  assert.deepEqual(group, { remoteJid: '120363000000000077@g.us', fromMe: false, id: 'M2', participant: '222333@lid' });

  const ownInGroup = client._placeholderMessageKey(
    new BinaryNode('message', { from: '120363000000000077@g.us', participant: `${OWN_LID}:2@lid` }, null), 'M3');
  assert.deepEqual(ownInGroup, { remoteJid: '120363000000000077@g.us', fromMe: true, id: 'M3' });

  const ownDm = client._placeholderMessageKey(
    new BinaryNode('message', { from: `${OWN_PN}:2@s.whatsapp.net` }, null), 'M4');
  assert.equal(ownDm.fromMe, true);
});

test('only a companion asks its phone to resend', async t => {
  for (const [mode, expected] of [['web', 1], ['mobile', 0]]) {
    const { client } = companion(t, { mode });
    let asked = 0;
    client.requestPlaceholderResend = async () => { asked++; };
    client._sendRetryRequest('R1', new BinaryNode('message', { from: '40711111111@s.whatsapp.net', id: 'R1' }, null));
    assert.equal(asked, expected, mode);
  }
});

test('prekey fetches carry reason="identity" on every user', async t => {
  const { client } = companion(t);
  delete client._devMgr.fetchBundles;
  let iq = null;
  client._sendIq = async node => { iq = node; return new BinaryNode('iq', { type: 'error' }, null); };
  await client._devMgr.fetchBundles([`${OWN_PN}@s.whatsapp.net`, '40711111111:2@s.whatsapp.net']).catch(() => { });
  const users = iq.content[0].content;
  assert.equal(users.length, 2);
  for (const u of users) assert.equal(u.attrs.reason, 'identity');
});
