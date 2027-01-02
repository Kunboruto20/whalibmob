'use strict';
// A phone answers a device that could not read a message by sending it again.
// That resend carries the contact's token, or a cstoken, like the first copy.
const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { TcTokenStore } = require('../lib/messages/TcTokenStore');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { createNewStore } = require('../lib/Store');
const { BinaryNode, encodeNode, decodeNode } = require('../lib/BinaryNode');
const P = require('../lib/proto/MessageProto');

const ME_PN = '40700000001', ME_LID = '111000111', PEER_PN = '40711111111', PEER_LID = '222000222';
const PEER = `${PEER_LID}@lid`, NOW = Math.floor(Date.now() / 1000), CSTOKEN_SWITCH = 24941;
const text = s => P.encodeMessage('text', P.encodeText(s));
const kid  = (n, d) => (Array.isArray(n.content) ? n.content : []).find(c => c.description === d) || null;
const kids = n => n.content.map(c => c.description);
const settle = () => new Promise(r => setTimeout(r, 30));

const detach = signal => { signal.store.detach(); signal.senderKeyStore.detach(); };

function party(t, pn) {
  const store = createNewStore(pn), signal = SignalProtocol.fromStore(store, null, null);
  t.after(() => detach(signal));
  return { store, signal };
}
// The keys a device puts in its receipt when it asks for a message again.
function keysOf(p) {
  const { preKeys, update } = p.signal.getNextPreKeys(1); p.signal.commitPreKeyUpload(update);
  const spk = p.signal.getSignedPreKeyForUpload();
  return {
    registrationId: p.store.registrationId, identityKey: p.store.identityKeyPair.public,
    signedPreKey: { keyId: spk.keyId, publicKey: spk.keyPair.pubKey, signature: spk.signature },
    preKey: { keyId: preKeys[0].keyId, publicKey: preKeys[0].pubKey }
  };
}

// strict: a server that refuses, with 463, what carries neither token.
function client(t, { mode = 'mobile', strict = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resend-token-'));
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false, messageStore: false });
  c._store = Object.assign(createNewStore(ME_PN), { registered: true, nctSalt: crypto.randomBytes(32).toString('base64') });
  Object.assign(c, { _mode: mode, _myLid: `${ME_LID}@lid`, _connected: true, _scheduleReconnect() {} });
  c._signal = SignalProtocol.fromStore(c._store, null, null);
  c._tcTokenStore = new TcTokenStore(path.join(dir, 'tokens.json'));
  c._pnToLid.set(PEER_PN, PEER_LID); c._lidToPn.set(PEER_LID, PEER_PN);
  c._devMgr = { async bulkEnsureSessions() { return []; }, async bulkEnsureSessionsForLid() { return []; }, clearCache() {} };
  c.sent = [];
  c._socket = { close() {}, sendNode(n) {
    if (n.description !== 'message') return;
    const wire = decodeNode(encodeNode(n));
    c.sent.push(wire);
    const refused = strict && !kid(wire, 'tctoken') && !kid(wire, 'cstoken');
    queueMicrotask(() => c._handleAck(new BinaryNode('ack', Object.assign({ id: String(n.attrs.id), class: 'message', from: n.attrs.to }, refused ? { error: '463' } : {}), null)));
  } };
  c._sender = new MessageSender(c);
  c.on('error', () => {});
  t.after(() => { detach(c._signal); fs.rmSync(dir, { recursive: true, force: true }); });
  return c;
}
const resend = (c, dev, extra = {}) => c._sender._resendDMToDevice(Object.assign({
  toJid: PEER, msgId: 'M1', plaintext: text('salut'), mediaType: 'text', options: {},
  deviceJid: PEER, bundle: keysOf(dev), retryCount: 1, t: '1798894928'
}, extra));
const csToken = (c, jid) => crypto.createHmac('sha256', Buffer.from(c._store.nctSalt, 'base64')).update(jid, 'utf8').digest();

test('a resend carries the token the contact gave us, next to the message for that one device', async t => {
  const c = client(t), dev = party(t, PEER_PN), token = crypto.randomBytes(11);
  c._tcTokenStore.setToken(PEER, token, NOW - 60);
  for (const to of [PEER, `${PEER_LID}:24@lid`]) {
    await resend(c, dev, { deviceJid: to });
    const n = c.sent.pop();
    assert.deepEqual(kids(n), ['enc', 'tctoken']);
    assert.deepEqual(Buffer.from(kid(n, 'tctoken').content), token);
    assert.equal(String(n.attrs.to), to);
    assert.equal(n.attrs.id, 'M1');
    assert.equal(n.attrs.device_fanout, 'false');
  }
  await resend(c, dev);
  const enc = kid(c.sent.pop(), 'enc');
  const plain = await dev.signal.decrypt(`${ME_LID}@lid`, enc.attrs.type, Buffer.from(enc.content));
  assert.ok(Buffer.from(plain).includes(Buffer.from('salut')));
});

test('without a live token from the contact it carries the cstoken', async t => {
  const c = client(t), dev = party(t, PEER_PN);
  await resend(c, dev);
  c._tcTokenStore.setToken(PEER, crypto.randomBytes(11), NOW - 60 * 86400);
  await resend(c, dev);
  for (const n of c.sent) {
    assert.deepEqual(kids(n), ['enc', 'cstoken']);
    assert.deepEqual(Buffer.from(kid(n, 'cstoken').content), csToken(c, PEER));
  }
  assert.equal(c.sent.length, 2);
});

test('a message that went to the phone number finds the same tokens', async t => {
  const c = client(t), dev = party(t, PEER_PN), token = crypto.randomBytes(11), toJid = `${PEER_PN}@s.whatsapp.net`;
  await resend(c, dev, { toJid, deviceJid: toJid });
  assert.deepEqual(Buffer.from(kid(c.sent.pop(), 'cstoken').content), csToken(c, PEER));
  c._tcTokenStore.setToken(PEER, token, NOW);
  await resend(c, dev, { toJid, deviceJid: toJid });
  assert.deepEqual(Buffer.from(kid(c.sent.pop(), 'tctoken').content), token);
});

test('no cstoken goes out when the server switched it off or turned it down', async t => {
  const c = client(t), dev = party(t, PEER_PN);
  c._abProps = { props: { [CSTOKEN_SWITCH]: '0' } };
  await resend(c, dev);
  c._abProps = null;
  c._csTokenRefused = true;
  await resend(c, dev);
  assert.deepEqual(c.sent.map(kids), [['enc'], ['enc']]);
});

test('one of our own devices gets its copy without a token', async t => {
  const c = client(t), mine = party(t, ME_PN);
  c._tcTokenStore.setToken(PEER, crypto.randomBytes(11), NOW);
  await resend(c, mine, { deviceJid: `${ME_LID}:6@lid`, receiptAttrs: { recipient: PEER } });
  assert.deepEqual(kids(c.sent[0]), ['enc']);
  assert.equal(String(c.sent[0].attrs.recipient), PEER);
});

test('a poll keeps its own node after the token', async t => {
  const c = client(t), dev = party(t, PEER_PN);
  c._tcTokenStore.setToken(PEER, crypto.randomBytes(11), NOW);
  await resend(c, dev, { mediaType: 'poll' });
  assert.deepEqual(kids(c.sent[0]), ['enc', 'tctoken', 'meta']);
});

test('a resend to a member of a group has no token', async t => {
  const c = client(t), dev = party(t, PEER_PN);
  c._tcTokenStore.setToken(PEER, crypto.randomBytes(11), NOW);
  await c._sender._resendGroupToDevice({
    groupJid: '120363000000000077@g.us', msgId: 'G1', plaintext: text('grup'), mediaType: 'text', options: {},
    deviceJid: PEER, bundle: keysOf(dev), retryCount: 1, t: '1798894928'
  });
  assert.equal(c.sent.length, 1);
  assert.ok(!kid(c.sent[0], 'tctoken') && !kid(c.sent[0], 'cstoken'));
});

test('a linked device resends without a token, as before', async t => {
  const c = client(t, { mode: 'web' }), dev = party(t, PEER_PN);
  await resend(c, dev);
  c._tcTokenStore.setToken(PEER, crypto.randomBytes(11), NOW);
  await resend(c, dev);
  for (const n of c.sent) assert.ok(!kid(n, 'tctoken') && !kid(n, 'cstoken'));
  assert.equal(c.sent.length, 2);
});

test('a server that refuses messages without a token takes the resend a receipt asks for', async t => {
  const c = client(t, { strict: true }), dev = party(t, PEER_PN);
  c._tcTokenStore.setToken(PEER, crypto.randomBytes(11), NOW);
  await c._signal.buildSessionFromBundle(PEER, keysOf(dev));
  c._cacheSentMessage({ plaintext: text('salut'), toJid: PEER, msgId: 'M1', mediaType: 'text', options: {} });
  const acks = [], real = c._handleAck.bind(c);
  c._handleAck = n => { acks.push(n.attrs.error || 'ok'); return real(n); };
  c._handleReceipt(new BinaryNode('receipt', { from: PEER, type: 'retry', id: 'M1', t: '1798894929' }, [
    new BinaryNode('registration', {}, Buffer.alloc(4, 1)),
    new BinaryNode('retry', { count: '1', id: 'M1', t: '1798894928', v: '1' }, null)
  ]));
  await settle();
  assert.deepEqual(acks, ['ok']);
  assert.equal(c.sent.length, 1);
  assert.equal(kid(c.sent[0], 'enc').attrs.count, '1');
});
