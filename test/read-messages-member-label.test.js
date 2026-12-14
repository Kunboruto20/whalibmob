'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

// readMessages: read receipts for many messages across chats, one <receipt>
// per chat and sender. setGroupMemberLabel: the member-tag protocol message.

const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { encodeProtocolMessage, encodeMemberLabel, PROTOCOL_MSG_MEMBER_LABEL } = require('../lib/proto/MessageProto');

function client() {
  const c = Object.create(WhalibmobClient.prototype);
  const sent = [];
  c._connected = true;
  c._socket = { sendNode: n => sent.push(n) };
  c._readReceiptType = base => base;
  c._captureRead = () => {};
  return { c, sent };
}

const attr = (n, k) => {
  const v = n.attrs[k];
  if (v && typeof v === 'object') return v.user + (v.device ? ':' + v.device : '') + '@' + v.server;
  return v;
};
const ids = n => [n.attrs.id].concat(
  Array.isArray(n.content) && n.content[0] ? n.content[0].content.map(i => i.attrs.id) : []);

test('readMessages groups keys by chat and sender into one receipt each', () => {
  const { c, sent } = client();
  const res = c.readMessages([
    { chatJid: '15550000999', id: 'A1' },
    { remoteJid: '15550000999@s.whatsapp.net', id: 'A2' },
    { chatJid: '120363000000000001@g.us', id: 'G1', participant: '15550000888' },
    { chatJid: '120363000000000001@g.us', id: 'G2', participant: '15550000888' },
    { chatJid: '120363000000000001@g.us', id: 'G3', participant: '15550000777' }
  ]);
  assert.deepEqual(res, { receipts: 3, messages: 5 });
  assert.equal(sent.length, 3);
  assert.ok(sent.every(n => n.description === 'receipt' && n.attrs.type === 'read'));
  assert.deepEqual(ids(sent[0]), ['A1', 'A2']);
  assert.equal(sent[0].attrs.participant, undefined);
  assert.deepEqual(ids(sent[1]), ['G1', 'G2']);
  assert.equal(attr(sent[1], 'participant'), '15550000888@s.whatsapp.net');
  assert.deepEqual(ids(sent[2]), ['G3']);
});

test('readMessages skips own messages, duplicates and incomplete keys', () => {
  const { c, sent } = client();
  const res = c.readMessages([
    { chatJid: '15550000999', id: 'A1' },
    { chatJid: '15550000999', id: 'A1' },
    { chatJid: '15550000999', id: 'MINE', fromMe: true },
    { chatJid: '15550000999' },
    { id: 'NOCHAT' },
    null
  ]);
  assert.deepEqual(res, { receipts: 1, messages: 1 });
  assert.deepEqual(ids(sent[0]), ['A1']);
});

test('readMessages with type played sends played receipts', () => {
  const { c, sent } = client();
  c.readMessages([{ chatJid: '15550000999', id: 'V1' }], { type: 'played' });
  assert.equal(sent[0].attrs.type, 'played');
});

test('readMessages sends nothing when disconnected or empty', () => {
  const { c, sent } = client();
  assert.deepEqual(c.readMessages([]), { receipts: 0, messages: 0 });
  c._connected = false;
  assert.deepEqual(c.readMessages([{ chatJid: '15550000999', id: 'A1' }]), { receipts: 0, messages: 0 });
  assert.equal(sent.length, 0);
});

test('the member label encodes as ProtocolMessage type 30, field 27', () => {
  const payload = encodeProtocolMessage({ type: PROTOCOL_MSG_MEMBER_LABEL, memberLabel: { label: 'Org', labelTimestamp: 5 } });
  const label = encodeMemberLabel({ label: 'Org', labelTimestamp: 5 });
  assert.equal(PROTOCOL_MSG_MEMBER_LABEL, 30);
  assert.deepEqual(payload, Buffer.concat([Buffer.from([0x10, 30, 0xda, 0x01, label.length]), label]));
  assert.deepEqual(label, Buffer.from([0x0a, 3, 0x4f, 0x72, 0x67, 0x10, 5]));
});

test('setMemberLabel sends a protocol message to the group with the member_tag meta node', async () => {
  const sender = Object.create(MessageSender.prototype);
  const calls = [];
  sender._sendMessage = async (to, id, buf, type, opts) => { calls.push({ to, buf, opts }); return { id }; };
  const long = 'x'.repeat(40);
  const res = await sender.setMemberLabel('120363000000000001@g.us', long);
  assert.equal(res.label.length, 30);
  assert.equal(calls[0].to, '120363000000000001@g.us');
  assert.equal(calls[0].opts._protocol, true);
  const meta = calls[0].opts.additionalNodes[0];
  assert.equal(meta.description, 'meta');
  assert.deepEqual(meta.attrs, { tag_reason: 'user_update', appdata: 'member_tag' });
  assert.ok(calls[0].buf.includes(Buffer.from('x'.repeat(30))));
  assert.ok(!calls[0].buf.includes(Buffer.from('x'.repeat(31))));
  await assert.rejects(sender.setMemberLabel('15550000999', 'a'), /in a group/);
});

test('setGroupMemberLabel needs a connection; both methods are on the client and typed', async () => {
  const { c } = client();
  c._sender = null;
  await assert.rejects(c.setGroupMemberLabel('120363000000000001@g.us', 'a'), /Not connected/);
  const dts = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.d.ts'), 'utf8');
  assert.match(dts, /readMessages\(/);
  assert.match(dts, /setGroupMemberLabel\(/);
});
