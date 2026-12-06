'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Reader } = require('protobufjs/minimal');

const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { createNewStore } = require('../lib/Store');
const { BinaryNode } = require('../lib/BinaryNode');

// A device that cannot read a group message sends a retry receipt carrying
// the keys it holds. The answer goes to that device alone, under the same
// message id, built from those keys, with the SenderKey distribution inside —
// the way whatsmeow answers it. Nobody else in the group is sent anything.
//
// Signal is real on both sides: the bot and the device that asks.

const PHONE   = '40700000001';
const OWN_LID = '111000111@lid';
const GROUP   = '120363000000000077@g.us';
const DEVICE  = '222000222:20@lid';      // the device that cannot decrypt
const MSG_ID  = 'C6ABA7CBBB6275E2';
const T       = '1796531698';

const text = s => Buffer.concat([Buffer.from([0x0a, Buffer.byteLength(s)]), Buffer.from(s)]);

function bot(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-retry-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const client = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  client._store = createNewStore(PHONE);
  client._store.registered = true;
  // A linked companion, as after /pair: it holds the identity the primary signed.
  client._store.advIdentity = Buffer.from('signed-device-identity');
  client._myLid = OWN_LID;
  client._connected = true;
  client._scheduleReconnect = () => { };
  client._signal = SignalProtocol.fromStore(client._store, null, null);
  const sent = [];
  client._socket = {
    close() { },
    sendNode(node) {
      sent.push(node);
      if (node.description === 'message') {
        queueMicrotask(() => client._handleAck(new BinaryNode('ack',
          { id: node.attrs.id, class: 'message', from: GROUP }, null)));
      }
    }
  };
  client._devMgr = {
    async bulkEnsureSessions() { return []; },
    async bulkEnsureSessionsForLid() { return []; },
    clearCache() { }
  };
  client._groupAddressingMode.set(GROUP, 'lid');
  client._sender = new MessageSender(client);
  client._cacheSentMessage({
    plaintext: text('salut'), toJid: GROUP, msgId: MSG_ID, mediaType: 'text',
    options: {}, isGroup: true, retryDepth: 0
  });
  t.after(() => { client._signal.store.detach(); client._signal.senderKeyStore.detach(); });
  return { client, sent, messages: () => sent.filter(n => n.description === 'message') };
}

function device(t, phone) {
  const ws = createNewStore(phone);
  const proto = SignalProtocol.fromStore(ws, null, null);
  t.after(() => { proto.store.detach(); proto.senderKeyStore.detach(); });
  return { ws, proto };
}

// The retry receipt the device sends: its registration id and the keys it
// holds right now — one pre-key, its signed pre-key, its identity.
function retryReceipt(dev, count = 1) {
  const { preKeys, update } = dev.proto.getNextPreKeys(1);
  dev.proto.commitPreKeyUpload(update);
  const spk = dev.proto.getSignedPreKeyForUpload();
  const id3 = n => Buffer.from([(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
  const reg = Buffer.alloc(4); reg.writeUInt32BE(dev.ws.registrationId);
  const raw = k => Buffer.from(k).subarray(1);   // 0x05-prefixed → 32 bytes
  const attrs = { from: GROUP, type: 'retry', id: MSG_ID, participant: DEVICE, t: T };
  return {
    attrs,
    node: new BinaryNode('receipt', attrs, [
      new BinaryNode('keys', {}, [
        new BinaryNode('identity', {}, raw(dev.ws.identityKeyPair.public)),
        new BinaryNode('key', {}, [
          new BinaryNode('id', {}, id3(preKeys[0].keyId)),
          new BinaryNode('value', {}, raw(preKeys[0].pubKey))
        ]),
        new BinaryNode('skey', {}, [
          new BinaryNode('id', {}, id3(spk.keyId)),
          new BinaryNode('value', {}, raw(spk.keyPair.pubKey)),
          new BinaryNode('signature', {}, Buffer.from(spk.signature))
        ]),
        new BinaryNode('type', {}, Buffer.from([5]))
      ]),
      new BinaryNode('registration', {}, reg),
      new BinaryNode('retry', { count: String(count), id: MSG_ID, t: T, v: '1' }, null)
    ])
  };
}

// The length-delimited fields of a protobuf message, by field number.
function fields(buf) {
  const r = Reader.create(buf), out = {};
  while (r.pos < r.len) {
    const tag = r.uint32();
    if ((tag & 7) !== 2) { r.skipType(tag & 7); continue; }
    out[tag >>> 3] = Buffer.from(r.bytes());
  }
  return out;
}

const child = (node, tag) => node.content.find(c => c && c.description === tag);

test('a group retry is answered to that device alone, under the same id, from the keys it sent', async (t) => {
  const { client, messages } = bot(t);
  const dev = device(t, '40700000020');
  const { attrs, node } = retryReceipt(dev);

  await client._handleRetryFromRecipient(attrs, node);

  const out = messages();
  assert.equal(out.length, 1, 'one message, not a resend to the group');
  const m = out[0];
  assert.equal(m.attrs.id, MSG_ID, 'the id the device could not read');
  assert.equal(String(m.attrs.to), GROUP);
  assert.equal(String(m.attrs.participant), DEVICE, 'addressed to the device that asked');
  assert.equal(m.attrs.t, T, 'the original timestamp');
  assert.equal(child(m, 'participants'), undefined, 'no fan-out to anyone else');
  assert.equal(child(m, 'enc') && child(m, 'enc').attrs.type, 'pkmsg');
  assert.equal(child(m, 'enc').attrs.count, '1');
  assert.deepEqual(child(m, 'device-identity').content, Buffer.from('signed-device-identity'),
    'a pkmsg carries the device identity');

  // The device reads it with the pre-key it sent: the message and our
  // SenderKey distribution together.
  const plain = await dev.proto.decrypt(OWN_LID, 'pkmsg', child(m, 'enc').content);
  const f = fields(plain);
  assert.equal(f[1].toString(), 'salut');
  const skdm = fields(f[2]);
  assert.equal(skdm[1].toString(), GROUP);

  // And with that distribution, it reads what we send to the group next.
  const sender = client._ownDeviceLidJid() || OWN_LID;
  await dev.proto.processSKDM(GROUP, sender, skdm[2]);
  const next = await client._signal.senderKeyEncrypt(GROUP, sender, text('next'));
  assert.equal(fields(await dev.proto.senderKeyDecrypt(GROUP, sender, next))[1].toString(), 'next');
});

test('each device is answered on its own and bounded on its own', async (t) => {
  const { client, messages } = bot(t);
  const dev = device(t, '40700000020');

  for (let i = 1; i <= 7; i++) {
    const { attrs, node } = retryReceipt(dev, i);
    await client._handleRetryFromRecipient(attrs, node);
  }
  const out = messages();
  assert.equal(out.length, client._maxRetryResends, 'stops after the limit');
  assert.ok(out.every(m => m.attrs.id === MSG_ID), 'never a new id');
  assert.ok(out.every(m => String(m.attrs.participant) === DEVICE));

  // A second device asking about the same message is still answered.
  const other = device(t, '40700000022');
  const { attrs, node } = retryReceipt(other);
  attrs.participant = '222000222:22@lid';
  node.attrs.participant = attrs.participant;
  await client._handleRetryFromRecipient(attrs, node);
  const last = messages().at(-1);
  assert.equal(String(last.attrs.participant), '222000222:22@lid');
  assert.equal(last.attrs.id, MSG_ID);
});

test('a group retry without a participant sends nothing', async (t) => {
  const { client, messages } = bot(t);
  await client._handleRetryFromRecipient({ from: GROUP, type: 'retry', id: MSG_ID },
    new BinaryNode('receipt', { from: GROUP, type: 'retry', id: MSG_ID }, []));
  assert.equal(messages().length, 0);
});
