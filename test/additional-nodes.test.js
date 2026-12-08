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
const { BinaryNode, encodeNode, decodeNode } = require('../lib/BinaryNode');
const { normalizeAdditionalNodes } = require('../lib/messages/AdditionalNodes');

// `additionalNodes`: extra children on the <message> stanza, given as
// BinaryNode or as plain { tag, attrs, content } objects.

const OWN_LID = '111000111@lid';
const GROUP   = '120363000000000077@g.us';

function bot(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'additional-nodes-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const client = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  client._store = createNewStore('40700000001');
  client._store.registered = true;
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
          { id: node.attrs.id, class: 'message', from: node.attrs.to }, null)));
      }
    }
  };
  client._devMgr = {
    async bulkEnsureSessions() { return []; },
    async bulkEnsureSessionsForLid() { return []; },
    async ensureOwnLidDeviceSessions() { return []; },
    async ensureOwnDeviceSessions() { return []; },
    clearCache() { }
  };
  client._groupAddressingMode.set(GROUP, 'lid');
  client._getGroupMembers = () => [OWN_LID];
  client._sender = new MessageSender(client);
  t.after(() => { client._signal.store.detach(); client._signal.senderKeyStore.detach(); });
  return { client, messages: () => sent.filter(n => n.description === 'message') };
}

const tags = node => node.content.map(c => c.description);
const child = (node, tag) => node.content.find(c => c.description === tag);

test('plain objects and BinaryNode encode to the same bytes', () => {
  const plain = normalizeAdditionalNodes([{
    tag: 'biz', attrs: {},
    content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: 1 },
      content: { tag: 'native_flow', attrs: { v: '9', name: 'mixed' } } }]
  }]);
  const native = [new BinaryNode('biz', {}, [
    new BinaryNode('interactive', { type: 'native_flow', v: '1' }, [
      new BinaryNode('native_flow', { v: '9', name: 'mixed' }, null)
    ])
  ])];
  assert.ok(plain[0] instanceof BinaryNode);
  assert.deepEqual(encodeNode(plain[0]), encodeNode(native[0]));
});

test('a plain { tag } node no longer encodes without its tag', () => {
  // Before: the encoder read `description`, so { tag: 'meta' } went out with
  // no tag at all. Now it round-trips.
  const [n] = normalizeAdditionalNodes({ tag: 'meta', attrs: { appdata: 'default' } });
  const back = decodeNode(encodeNode(n));
  assert.equal(back.description, 'meta');
  assert.equal(back.attrs.appdata, 'default');
});

test('attribute values are strings; null attributes and null nodes are dropped', () => {
  const out = normalizeAdditionalNodes([null, undefined,
    { tag: 'x', attrs: { a: 1, b: true, c: null, d: undefined, e: 's' }, content: 'txt' }]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].attrs, { a: '1', b: 'true', e: 's' });
  assert.equal(out[0].content, 'txt');
  assert.deepEqual(normalizeAdditionalNodes(undefined), []);
  assert.deepEqual(normalizeAdditionalNodes(null), []);
});

test('bytes stay bytes', () => {
  const [n] = normalizeAdditionalNodes([{ tag: 'x', content: new Uint8Array([1, 2, 3]) }]);
  assert.ok(Buffer.isBuffer(n.content));
  assert.deepEqual([...n.content], [1, 2, 3]);
});

test('malformed nodes throw TypeError', () => {
  assert.throws(() => normalizeAdditionalNodes([{ attrs: {} }]), TypeError);
  assert.throws(() => normalizeAdditionalNodes([{ tag: '' }]), TypeError);
  assert.throws(() => normalizeAdditionalNodes(['meta']), TypeError);
  assert.throws(() => normalizeAdditionalNodes([{ tag: 'x', attrs: [] }]), TypeError);
  assert.throws(() => normalizeAdditionalNodes([{ tag: 'x', attrs: { a: { b: 1 } } }]), TypeError);
  assert.throws(() => normalizeAdditionalNodes([{ tag: 'x', content: [{ attrs: {} }] }]), /\[0\]\.x\[0\]/);
  assert.throws(() => normalizeAdditionalNodes([{ tag: 'x', content: () => 1 }]), TypeError);
});

test('sendText puts the nodes on the stanza, after the encrypted content', async t => {
  const { client, messages } = bot(t);
  await client.sendText(GROUP, 'salut', {
    additionalNodes: [
      { tag: 'meta', attrs: { appdata: 'default' } },
      new BinaryNode('custom', { k: 'v' }, [new BinaryNode('inner', {}, null)])
    ]
  });
  const [msg] = messages();
  assert.ok(msg, 'a message stanza went out');
  const order = tags(msg);
  assert.ok(order.indexOf('enc') < order.indexOf('meta'), 'after the ciphertext');
  assert.equal(child(msg, 'meta').attrs.appdata, 'default');
  assert.equal(child(msg, 'custom').content[0].description, 'inner');
  // The whole stanza still encodes and decodes.
  const back = decodeNode(encodeNode(msg));
  assert.ok(back.content.some(c => c.description === 'meta'));
});

test('a single node, not in a list, is accepted', async t => {
  const { client, messages } = bot(t);
  await client.sendText(GROUP, 'salut', { additionalNodes: { tag: 'meta', attrs: { appdata: 'default' } } });
  assert.ok(child(messages()[0], 'meta'));
});

test('sendRawMessage carries them too', async t => {
  const { client, messages } = bot(t);
  const msg = Buffer.from([0x0a, 0x02, 0x68, 0x69]);   // conversation: "hi"
  await client.sendRawMessage(GROUP, msg, { additionalNodes: [{ tag: 'meta', attrs: { appdata: 'default' } }] });
  assert.ok(child(messages()[0], 'meta'));
});

test('sendInteractive keeps its <biz> node first, the caller\'s after it', async t => {
  const { client, messages } = bot(t);
  await client.sendInteractive(GROUP, {
    text: 'alege',
    buttons: [{ type: 'quick_reply', text: 'Da', id: 'da' }],
    additionalNodes: [{ tag: 'meta', attrs: { appdata: 'default' } }]
  });
  const order = tags(messages()[0]);
  assert.ok(order.includes('biz'));
  assert.ok(order.indexOf('biz') < order.indexOf('meta'));
});

test('a malformed node fails the call before anything is sent', async t => {
  const { client, messages } = bot(t);
  await assert.rejects(client.sendText(GROUP, 'salut', { additionalNodes: [{ attrs: {} }] }), TypeError);
  assert.equal(messages().length, 0);
});

test('no additionalNodes: the stanza is unchanged', async t => {
  const { client, messages } = bot(t);
  await client.sendText(GROUP, 'salut');
  assert.ok(!child(messages()[0], 'meta'));
});
