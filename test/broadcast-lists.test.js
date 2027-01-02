'use strict';
// Broadcast lists of a phone: kept here, sent to once, and told apart from groups.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { createNewStore } = require('../lib/Store');
const { BinaryNode } = require('../lib/BinaryNode');
const { BroadcastLists, isBroadcastList } = require('../lib/primary/BroadcastLists');
const { PrimaryMessageStore } = require('../lib/primary/MessageStore');
const { decodeFields } = require('../lib/proto/MessageProto');
const SyncdProto = require('../lib/appstate/SyncdProto');

const LIDS = { '40711111111': '111', '40722222222': '222', '40733333333': '333' };
const ME = '40700000001';

function phone(t, { props = {}, answers = {}, store = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lists-'));
  fs.chmodSync(dir, 0o700);
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false });
  c._store = Object.assign(createNewStore(ME), { registered: true });
  Object.assign(c, { _myLid: '999@lid', _connected: true, _scheduleReconnect() {}, sent: [], asked: [], settings: [], usyncs: [], _abProps: { props, sampling: {} } });
  c._signal = SignalProtocol.fromStore(c._store, null, null);
  c._socket = { close() {}, sendNode(n) {
    c.sent.push(n);
    if (n.description === 'message') queueMicrotask(() => c._handleAck(new BinaryNode('ack', { id: n.attrs.id, class: 'message', from: n.attrs.to, t: '5' }, null)));
  } };
  const none = async () => [];
  c._devMgr = { bulkEnsureSessions: none, ensureOwnLidDeviceSessions: none, ensureOwnDeviceSessions: none, clearCache() {},
    async bulkEnsureSessionsForLid(lid) { return [lid + '@lid']; },
    async _doUsyncIq(numbers) { c.usyncs.push(numbers); for (const n of numbers) if (LIDS[n]) c._storeLidPnMapping(LIDS[n] + '@lid', n + '@s.whatsapp.net'); } };
  c._sender = new MessageSender(c);
  c._sender._encryptForDevices = async (jids) => { c.keysTo = jids; return jids.map(jid => ({ jid, type: 'msg', ciphertext: Buffer.from('k') })); };
  c._appStatePatchOrFallback = async patch => { c.settings.push(patch); return true; };
  c._sendIq = async n => {
    const what = n.content && n.content[0] ? n.content[0].description : 'quota';
    c.asked.push([what, n]);
    return answers[what] ? answers[what](n) : new BinaryNode('iq', { type: 'result' }, null);
  };
  c._broadcastLists = new BroadcastLists(c, path.join(dir, ME + '.broadcasts.json'));
  if (store) c._messageStore = PrimaryMessageStore.open({ dir, phone: ME });
  t.after(() => { try { if (c._messageStore) c._messageStore.close(); } catch (_) {} c.disconnect(); c._signal.store.detach(); c._signal.senderKeyStore.detach(); fs.rmSync(dir, { recursive: true, force: true }); });
  c.reopen = () => new BroadcastLists(c, path.join(dir, ME + '.broadcasts.json')).all();
  return c;
}
const messages = c => c.sent.filter(n => n.description === 'message');
const child = (n, tag) => n.content.find(x => x.description === tag);

test('a list is made of people by their LID, asked for in one go; who has none is named', async t => {
  const c = phone(t);
  const list = await c.createBroadcastList(['40711111111', '+40 722 222 222', '40711111111', '40799999999', ME], { name: 'Familie' });
  assert.ok(isBroadcastList(list.jid));
  assert.deepEqual(list.recipients, ['111@lid', '222@lid']);
  assert.deepEqual(list.left, ['40799999999@s.whatsapp.net']);
  assert.deepEqual(c.usyncs, [['40711111111', '40722222222', '40799999999']]);
  assert.deepEqual(c.asked.map(a => a[0]), ['lists'], 'the server is asked for earlier lists, and told nothing of this one');
  assert.deepEqual(c.reopen(), await c.getBroadcastLists(), 'kept on disk');
  const other = await c.createBroadcastList(['333@lid']);
  assert.notEqual(other.jid, list.jid);
  await assert.rejects(c.createBroadcastList(['40799999999']), /on WhatsApp/);
  await assert.rejects(c.createBroadcastList(Array.from({ length: 257 }, (_, i) => (1000 + i) + '@lid')), /at most 256/);
});

test('one message to the list, under its own key, which goes to everyone on it', async t => {
  const c = phone(t), list = await c.createBroadcastList(['111@lid', '222@lid']);
  await c.sendText(list.jid, 'La mulți ani!');
  const [m] = messages(c);
  assert.equal(String(m.attrs.to.user) + '@' + m.attrs.to.server, list.jid);
  assert.equal(m.attrs.addressing_mode, 'lid');
  assert.match(m.attrs.phash, /^2:/);
  assert.equal(child(m, 'enc').attrs.type, 'skmsg');
  assert.deepEqual(c.keysTo.sort(), ['111@lid', '222@lid']);
  assert.ok(!child(m, 'cap'));
  await c.sendText(list.jid, 'încă una');
  assert.ok(!child(messages(c)[1], 'participants'), 'the key went out once');
  await assert.rejects(c.sendText('1766000000@broadcast', 'x'), /no broadcast list/);
});

test('who is taken off does not get the key of what follows; the settings say who is on it', async t => {
  const c = phone(t), list = await c.createBroadcastList(['40711111111', '40722222222'], { name: 'A' });
  await c.sendText(list.jid, 'x');
  const now = await c.updateBroadcastList(list.jid, { remove: ['40722222222'], add: ['40733333333'], name: 'B' });
  assert.deepEqual([now.name, now.recipients], ['B', ['111@lid', '333@lid']]);
  await c.sendText(list.jid, 'y');
  assert.deepEqual(c.keysTo.sort(), ['111@lid', '333@lid']);

  const [patch] = c.settings;
  assert.deepEqual([patch.name, patch.index, patch.apiVersion, patch.operation], ['regular', ['business_broadcast_list', list.jid], 7, 0]);
  const value = decodeFields(SyncdProto.encodeSyncActionValue(patch.action, 1)), l = decodeFields(value[69]);
  assert.deepEqual([l[1], l[3].toString(), l[2].map(p => { const f = decodeFields(p); return [f[1].toString(), f[2].toString()]; })],
    [0, 'B', [['111@lid', '40711111111@s.whatsapp.net'], ['333@lid', '40733333333@s.whatsapp.net']]]);
});

test('a list is deleted at the server, here and among the settings', async t => {
  const c = phone(t), list = await c.createBroadcastList(['111@lid']);
  await c.deleteBroadcastList(list.jid);
  const [, iq] = c.asked.find(a => a[0] === 'delete');
  assert.deepEqual([iq.attrs.xmlns, iq.attrs.type, iq.content[0].content[0].attrs.id], ['w:b', 'set', list.jid]);
  assert.deepEqual(c.reopen(), []);
  assert.equal(c.settings[0].operation, 1);
  await assert.rejects(c.deleteBroadcastList(list.jid), /no broadcast list/);

  const refused = phone(t, { answers: { delete: () => new BinaryNode('iq', { type: 'error' }, [new BinaryNode('error', { code: '403' }, null)]) } });
  const kept = await refused.createBroadcastList(['111@lid']);
  await assert.rejects(refused.deleteBroadcastList(kept.jid), /403/);
  assert.equal((await refused.getBroadcastLists()).length, 1, 'refused: it stays');
});

test('the lists the server kept come back once, after a registration', async t => {
  const c = phone(t, { answers: { lists: () => new BinaryNode('iq', { type: 'result' }, [new BinaryNode('lists', {}, [
    new BinaryNode('list', { id: '1760000000@broadcast', name: 'Vechi' }, [new BinaryNode('recipient', { jid: '111@lid', pn_jid: '40711111111@s.whatsapp.net' }, null)])])]) } });
  await c._broadcastLists.restore();
  await c._broadcastLists.restore();
  assert.equal(c.asked.length, 1);
  assert.deepEqual((await c.getBroadcastLists())[0], { jid: '1760000000@broadcast', name: 'Vechi', recipients: ['111@lid'], createdAt: 1760000000 });
  assert.equal(c.getPNForLID('111@lid'), '40711111111@s.whatsapp.net');
});

const quota = left => () => new BinaryNode('iq', { type: 'result' }, [new BinaryNode('limits', { is_heavy_sender: 'false', messages_left: String(left), total_limit: '30' }, null),
  new BinaryNode('timeframe', { start_ts_s: '1', end_ts_s: '2', reset_ts_s: String(Math.floor(Date.now() / 1000) + 9999) }, null)]);

test('the quota of the month, and no message once the server has it at zero', async t => {
  const c = phone(t, { answers: { quota: quota(1) }, props: { 16585: '1', 13537: '1', 16656: '1' } });
  const q = await c.getBroadcastQuota();
  assert.deepEqual([q.messagesLeft, q.totalLimit, q.heavySender], [1, 30, false]);
  assert.equal(c.asked[0][1].attrs.smax_id, '143');
  const list = await c.createBroadcastList(['111@lid']);
  await c.sendText(list.jid, 'ultima');
  assert.deepEqual(child(messages(c)[0], 'cap').attrs, { client_capping_ready: 'true' });
  await assert.rejects(c.sendText(list.jid, 'prea mult'), /used up; new ones from/);
  assert.equal(messages(c).length, 1);

  const off = phone(t, { answers: { quota: quota(0) } }), free = await off.createBroadcastList(['111@lid']);
  await off.sendText(free.jid, 'x');
  assert.equal(messages(off).length, 1, 'the switches are off: nothing is counted');
});

test('the message is kept in the chat of each person, and their receipts reach it there', async t => {
  const c = phone(t, { store: true }), list = await c.createBroadcastList(['40711111111', '40722222222']);
  const { id } = await c.sendText(list.jid, 'salut');
  const chats = () => ['40711111111', '40722222222'].map(n => c._messageStore.message(n + '@s.whatsapp.net', id, true));
  assert.ok(chats().every(m => m && m.fromMe));
  c._captureReceipt(new BinaryNode('receipt', { id, from: list.jid, participant: '111@lid', type: 'read' }, null));
  const [a, b] = chats();
  assert.ok(a.status > b.status, a.status + ' > ' + b.status);
});

test('only who is on the list is answered a retry', async t => {
  const c = phone(t), list = await c.createBroadcastList(['40711111111']);
  const sent = { toJid: list.jid, isGroup: true };
  assert.equal(c._retryIsFor(sent, { from: list.jid, participant: '111:3@lid' }), true);
  assert.equal(c._retryIsFor(sent, { from: list.jid, participant: '40711111111@s.whatsapp.net' }), true);
  assert.equal(c._retryIsFor(sent, { from: list.jid, participant: '222@lid' }), false);
  assert.equal(c._retryIsFor(sent, { from: list.jid, participant: '999:1@lid' }), true, 'a device of ours');
});

test('a linked device has no lists', async t => {
  const c = phone(t);
  c._mode = 'web';
  await assert.rejects(c.createBroadcastList(['111@lid']), /belong to the phone/);
  await assert.rejects(c.sendText('1760000000@broadcast', 'x'), /belong to the phone/);
});
