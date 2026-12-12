'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { createNewStore } = require('../lib/Store');
const { BinaryNode } = require('../lib/BinaryNode');

// A companion sends a direct message on the recipient's LID, with the phone
// number as peer_recipient_pn, so devices, prekeys and sessions are all
// LID-addressed.

const OWN_PN   = '40700000001';
const OWN_LID  = '111000111';
const PEER_PN  = '40711111111';
const PEER_LID = '222000222';

function jidStr(j) {
  if (typeof j === 'string') return j;
  return (j.user ? j.user + (j.device ? ':' + j.device : '') : '') + '@' + j.server;
}

function companion(t, { mode = 'web', mapped = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-lid-route-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const client = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  client._store = createNewStore(OWN_PN);
  client._store.registered = true;
  client._mode = mode;
  client._myLid = `${OWN_LID}@lid`;
  client._connected = true;
  client._scheduleReconnect = () => { };
  client._signal = SignalProtocol.fromStore(client._store, null, null);
  if (mapped) { client._pnToLid.set(PEER_PN, PEER_LID); client._lidToPn.set(PEER_LID, PEER_PN); }

  const calls = { usync: [], pnDevices: [], lidDevices: [] };
  client._devMgr = {
    async _doUsyncIq(phones) { calls.usync.push(...phones); },
    async bulkEnsureSessions(phones) { calls.pnDevices.push(...phones); return phones.map(p => `${p}@s.whatsapp.net`); },
    async bulkEnsureSessionsForLid(lid) { calls.lidDevices.push(lid); return [`${lid}@lid`, `${lid}:7@lid`]; },
    async ensureOwnLidDeviceSessions() { return []; },
    async ensureOwnDeviceSessions() { return []; },
    clearCache() { }
  };
  client._signal.encrypt = async () => ({ type: 'msg', ciphertext: Buffer.from('ct') });

  const sent = [];
  client._socket = {
    close() { },
    sendNode(node) {
      sent.push(node);
      if (node.description === 'message') {
        queueMicrotask(() => client._handleAck(new BinaryNode('ack',
          { id: node.attrs.id, class: 'message', from: node.attrs.to }, null)));
      }
    }
  };
  client._sender = new MessageSender(client);
  t.after(() => { client._signal.store.detach(); client._signal.senderKeyStore.detach(); });
  return { client, sent, calls, sender: client._sender };
}

test('a phone-addressed DM from a companion goes out on the LID with peer_recipient_pn', async t => {
  const { client, sent, calls } = companion(t);
  await client.sendText(`${PEER_PN}@s.whatsapp.net`, 'salut');

  const msg = sent.find(n => n.description === 'message');
  assert.equal(jidStr(msg.attrs.to), `${PEER_LID}@lid`);
  assert.equal(jidStr(msg.attrs.peer_recipient_pn), `${PEER_PN}@s.whatsapp.net`);
  assert.deepEqual(calls.lidDevices, [PEER_LID], 'devices enumerated on the LID');
  assert.deepEqual(calls.pnDevices, [], 'no phone-number device enumeration');
  const tos = msg.content.find(c => c.description === 'participants').content.map(c => jidStr(c.attrs.jid));
  assert.deepEqual(tos, [`${PEER_LID}@lid`, `${PEER_LID}:7@lid`]);
});

test('with no mapping held, usync is asked for the LID first', async t => {
  const { sender, calls, client } = companion(t, { mapped: false });
  client._devMgr._doUsyncIq = async phones => { calls.usync.push(...phones); client._pnToLid.set(PEER_PN, PEER_LID); };
  const r = await sender._resolveDmTarget(`${PEER_PN}@s.whatsapp.net`, {});
  assert.deepEqual(calls.usync, [PEER_PN]);
  assert.equal(r.toJid, `${PEER_LID}@lid`);
  assert.equal(r.options._peerRecipientPn, `${PEER_PN}@s.whatsapp.net`);
});

test('a mapping kept on disk is used without asking usync', async t => {
  const { sender, calls, client } = companion(t, { mapped: false });
  client._signal.store.getLidMappings = () => ({ [PEER_PN]: PEER_LID });
  const r = await sender._resolveDmTarget(`${PEER_PN}@s.whatsapp.net`, {});
  assert.equal(r.toJid, `${PEER_LID}@lid`);
  assert.deepEqual(calls.usync, []);
  assert.equal(client._lidToPn.get(PEER_LID), PEER_PN, 'and remembered both ways');
});

test('when the server knows no LID the phone number is kept', async t => {
  const { sender, calls } = companion(t, { mapped: false });
  const r = await sender._resolveDmTarget(`${PEER_PN}@s.whatsapp.net`, {});
  assert.deepEqual(calls.usync, [PEER_PN]);
  assert.equal(r.toJid, `${PEER_PN}@s.whatsapp.net`);
  assert.equal(r.options._peerRecipientPn, undefined);
});

test('a LID-addressed DM carries the phone number we know', async t => {
  const { sender } = companion(t);
  const r = await sender._resolveDmTarget(`${PEER_LID}@lid`, {});
  assert.equal(r.toJid, `${PEER_LID}@lid`);
  assert.equal(r.options._peerRecipientPn, `${PEER_PN}@s.whatsapp.net`);
});

test('a DM to ourselves goes to our own LID', async t => {
  const { sender, client } = companion(t);
  client._pnToLid.set(OWN_PN, OWN_LID);
  const r = await sender._resolveDmTarget(`${OWN_PN}@s.whatsapp.net`, {});
  assert.equal(r.toJid, `${OWN_LID}@lid`);
  assert.equal(r.options._peerRecipientPn, `${OWN_PN}@s.whatsapp.net`);
});

test('left as addressed: a primary session, a peer message, an unknown own LID', async t => {
  const primary = companion(t, { mode: 'mobile' });
  let r = await primary.sender._resolveDmTarget(`${PEER_PN}@s.whatsapp.net`, {});
  assert.equal(r.toJid, `${PEER_PN}@s.whatsapp.net`);

  const peer = companion(t);
  r = await peer.sender._resolveDmTarget(`${OWN_PN}@s.whatsapp.net`, { category: 'peer' });
  assert.equal(r.toJid, `${OWN_PN}@s.whatsapp.net`);

  const noLid = companion(t);
  noLid.client._myLid = null;
  r = await noLid.sender._resolveDmTarget(`${PEER_PN}@s.whatsapp.net`, {});
  assert.equal(r.toJid, `${PEER_PN}@s.whatsapp.net`);
  assert.deepEqual(noLid.calls.usync, []);
});

test('a primary session still sends on the phone number with no peer_recipient_pn', async t => {
  const { client, sent, calls } = companion(t, { mode: 'mobile' });
  await client.sendText(`${PEER_PN}@s.whatsapp.net`, 'salut');
  const msg = sent.find(n => n.description === 'message');
  assert.equal(jidStr(msg.attrs.to), `${PEER_PN}@s.whatsapp.net`);
  assert.equal(msg.attrs.peer_recipient_pn, undefined);
  assert.deepEqual(calls.pnDevices, [PEER_PN]);
});
