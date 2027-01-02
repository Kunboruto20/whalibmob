'use strict';
// What a phone keeps of the server's settings between runs, when it asks for
// them again, and the push token it gives the server after a login.
const test   = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { WhalibmobClient } = require('..');
const { BinaryNode } = require('../lib/BinaryNode');
const { AbPropsStore } = require('../lib/AbPropsStore');
const { createNewStore } = require('../lib/Store');

const PHONE = '40700000001', DAY = 86400000;
const tmp  = () => fs.mkdtempSync(path.join(os.tmpdir(), 'abp-'));
const answer = (o) => Object.assign({ hash: null, abKey: null, refresh: null, refreshId: null, delta: false, props: {}, sampling: {} }, o);

test('the whole set is kept on disk; a delta is added; nothing new changes nothing', () => {
  const file = path.join(tmp(), 'x.abProps.json');
  const a = new AbPropsStore(file);
  assert.equal(a.current(), null);
  assert.deepEqual(a.plan(0), { hash: '' });
  a.take(answer({ hash: 'H1', abKey: 'K', refresh: 3600, refreshId: '7', props: { 1: 'a', 2: 'b' }, sampling: { 9: 5 } }), 1000);

  const b = new AbPropsStore(file);
  assert.deepEqual(b.current().props, { 1: 'a', 2: 'b' });
  b.take(answer({ delta: true, refreshId: '8', props: { 2: 'c', 3: 'd' } }), 2000);
  assert.deepEqual(new AbPropsStore(file).current().props, { 1: 'a', 2: 'c', 3: 'd' });
  assert.equal(b.current().hash, 'H1');
  assert.equal(b.current().refreshId, '8');

  b.take(answer({}), 3000);
  b.take(answer({ hash: 'H1' }), 4000);                          // same set: the values stay
  assert.deepEqual(b.current().props, { 1: 'a', 2: 'c', 3: 'd' });
  b.take(answer({ hash: 'H2', props: { 5: 'e' } }), 5000);       // another one takes over
  assert.deepEqual(b.current().props, { 5: 'e' });
  assert.equal(b.current().refresh, 86400);
});

test('when to ask: a newer set, an old one, a clock set back; not otherwise', () => {
  const s = new AbPropsStore(path.join(tmp(), 'x.json'));
  s.take(answer({ hash: 'H', refresh: 60, refreshId: '7', props: { 1: 'a' } }), 10 * DAY);
  const at = 10 * DAY;
  assert.equal(s.plan(7, at + 1000), null);
  assert.equal(s.plan(0, at + 1000), null);
  assert.deepEqual(s.plan(8, at + 1000), { hash: '', refreshId: '7' });
  assert.equal(s.plan(7, at + 599000), null, 'never more often than every ten minutes');
  assert.deepEqual(s.plan(7, at + 601000), { hash: 'H' });
  assert.deepEqual(s.plan(7, at - 1), { hash: 'H' });
});

test('three refusals in a row put the next try off', () => {
  const s = new AbPropsStore(path.join(tmp(), 'x.json'));
  s.take(answer({ hash: 'H', props: { 1: 'a' } }), 0);
  const late = 2 * DAY;
  s.failed(503, late); s.failed(304, late);
  assert.ok(s.plan(0, late));
  s.failed(599, late);                                           // not one that counts
  assert.ok(s.plan(0, late));
  s.failed(400, late);
  assert.equal(s.plan(0, late), null);
});

test('a damaged file is as good as none', () => {
  const file = path.join(tmp(), 'x.json');
  fs.writeFileSync(file, '{"props":');
  assert.equal(new AbPropsStore(file).current(), null);
});

// A phone session that is "connected", with every request answered by `reply`.
function phone(mode, reply, os = 'android') {
  const dir = tmp(), c = new WhalibmobClient({ sessionDir: dir }), asked = [];
  const was = process.env.WA_OS;
  process.env.WA_OS = os;
  c._store = createNewStore(PHONE);
  if (was === undefined) delete process.env.WA_OS; else process.env.WA_OS = was;
  Object.assign(c, { _mode: mode, _sessionDir: dir, _connected: true, _socket: { sendNode() {} }, saved: 0, _persistStore() { c.saved++; } });
  c._abPropsStore = new AbPropsStore(path.join(dir, 'p.json'));
  c._sendIq = async (n) => { asked.push(n); return reply(n, asked.length); };
  return Object.assign(c, { asked });
}
const props = (attrs, list) => new BinaryNode('iq', { type: 'result' }, [new BinaryNode('props', attrs,
  Object.entries(list || {}).map(([k, v]) => new BinaryNode('prop', { config_code: k, config_value: v }, null)))]);
const sent = (n) => n.content[0].attrs;

test('a phone asks in full once, then only for what is newer', async () => {
  const c = phone('mobile', (n, i) => (i === 1 ? props({ hash: 'H', refresh: '86400', refresh_id: '5' }, { 24941: '1' })
    : props({ delta_update: 'true', refresh_id: '6' }, { 24941: '0' })));
  c._parseSuccessNode(new BinaryNode('success', { abprops: '5' }, null));
  await c._syncAbProps();
  assert.deepEqual(sent(c.asked[0]), { protocol: '1', hash: '' });
  assert.equal(c.abPropBool(24941), true);

  await c._syncAbProps();
  assert.equal(c.asked.length, 1, 'the same set is not asked for again');

  c._parseSuccessNode(new BinaryNode('success', { abprops: '6' }, null));
  await c._syncAbProps();
  assert.deepEqual(sent(c.asked[1]), { protocol: '1', hash: '', refresh_id: '5' });
  assert.equal(c.abPropBool(24941), false);
});

test('a switch the server set is known before the next login', async () => {
  const c = phone('mobile', () => props({ hash: 'H' }, { 24941: '0' }));
  await c._syncAbProps();
  const again = new AbPropsStore(c._abPropsStore._path);
  assert.equal(again.current().props['24941'], '0');
});

test('a push that the settings changed fetches the whole set', async () => {
  const c = phone('mobile', () => props({ hash: 'H' }, { 1: '1' }));
  c._handleIb(new BinaryNode('ib', {}, [new BinaryNode('abprops', {}, null)]));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(sent(c.asked[0]), { protocol: '1', hash: '' });
});

test('a linked device asks as it always did, and keeps nothing', async () => {
  const c = phone('web', () => props({ hash: 'H' }, { 1: '1' }));
  await c._syncAbProps();
  await c._syncAbProps();
  assert.deepEqual(c.asked.map(sent), [{ protocol: '1' }, { protocol: '1', hash: 'H' }]);
  assert.equal(c._abPropsStore.current(), null);
  c._handleIb(new BinaryNode('ib', {}, [new BinaryNode('abprops', {}, null)]));
  assert.equal(c.asked.length, 2);
});

// ─── the push token ─────────────────────────────────────────────────────────

const ok = () => new BinaryNode('iq', { type: 'result' }, null);

test('the token goes to the server once, and again when it or the key is new', async () => {
  const c = phone('mobile', ok);
  assert.equal(c._pushTokenDue(), false, 'no token, nothing to give');
  c._store.fcm = { token: 'tok:1' };
  assert.equal(c._pushTokenDue(), true);
  assert.equal(await c.sendPushToken(), true);

  const n = c.asked[0];
  assert.deepEqual([n.attrs.type, n.attrs.xmlns, n.attrs.to], ['set', 'urn:xmpp:whatsapp:push', 's.whatsapp.net']);
  const { pkey, ...rest } = n.content[0].attrs;
  assert.deepEqual(rest, { id: 'tok:1', platform: 'gcm', num_acc: '1' });
  assert.equal(Buffer.from(pkey, 'base64url').length, 32);
  assert.equal(c.saved, 1);
  assert.equal(c._pushTokenDue(), false);

  c._store.fcm.token = 'tok:2';
  assert.equal(c._pushTokenDue(), true);
  await c.sendPushToken();
  assert.equal(c.asked[1].content[0].attrs.pkey, pkey, 'the key holds for thirty days');
  c._store.pushConfig.pkeyAt -= 31 * DAY;
  assert.equal(c._pushTokenDue(), true);
  await c.sendPushToken();
  assert.notEqual(c.asked[2].content[0].attrs.pkey, pkey);
});

test('a refusal leaves it for the next login', async () => {
  const c = phone('mobile', () => new BinaryNode('iq', { type: 'error' }, [new BinaryNode('error', { code: '400' }, null)]));
  c._store.fcm = { token: 't' };
  await assert.rejects(c.sendPushToken(), /400/);
  assert.equal(c._pushTokenDue(), true);
});

test('not from an iPhone, nor from a linked device', async () => {
  for (const c of [phone('mobile', ok, 'ios'), phone('web', ok)]) {
    c._store.fcm = { token: 't' };
    if (c._mode === 'web') c._store.device = null;
    assert.equal(c._pushTokenDue(), false);
    await assert.rejects(c.sendPushToken(), /Android/);
    assert.equal(c.asked.length, 0);
  }
});
