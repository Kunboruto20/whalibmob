'use strict';
// Where a phone finds the server when the first address does not answer.
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('node:net');
const { EventEmitter } = require('node:events');

const NOISE = require.resolve('../lib/noise');
const FIRST = 'g.whatsapp.net:443';
const tick = () => new Promise(r => setImmediate(r));

// Sockets that open, fail or hang as `plan` says for their address.
function dialer(t, plan) {
  delete require.cache[NOISE];                       // the address that worked last is kept in the module
  const { NoiseSocket } = require('../lib/noise');
  const tried = [], sockets = [];
  t.mock.method(net, 'createConnection', at => {
    const name = at.host + ':' + at.port, sock = new EventEmitter();
    Object.assign(sock, { name, setKeepAlive() {}, write() {}, destroy() { this.destroyed = true; } });
    tried.push(name);
    sockets.push(sock);
    const what = plan(name);
    if (what === 'open') setImmediate(() => sock.emit('connect'));
    if (what instanceof Error) setImmediate(() => sock.emit('error', what));
    return sock;
  });
  const dial = (login = true) => {
    const s = new NoiseSocket({});
    s.events = [];
    s._startHandshake = () => { s.events.push('up'); if (login) { s._connectResolve(); s._connectReject = null; } };
    s.on('error', e => s.events.push('error ' + e.code));
    s.on('close', () => s.events.push('close'));
    s.result = s.connect().then(() => 'connected', e => e.code || e.message);
    return s;
  };
  t.after(() => { delete require.cache[NOISE]; });
  return { dial, tried, sockets };
}
const refused = code => Object.assign(new Error(code), { code });

test('the usual address is the first and, when it opens, the only one', async t => {
  const d = dialer(t, () => 'open'), s = d.dial();
  assert.equal(await s.result, 'connected');
  assert.deepEqual(d.tried, [FIRST]);
  assert.equal(s.socket, d.sockets[0]);
  assert.deepEqual(s.events, ['up']);
});

test('one that refuses is followed at once by the next, which is first the next time', async t => {
  const d = dialer(t, name => (name.startsWith('g-fallback') ? 'open' : refused('ECONNREFUSED')));
  assert.equal(await d.dial().result, 'connected');
  assert.deepEqual(d.tried, [FIRST, 'g.whatsapp.net:5222', 'g-fallback.whatsapp.net:443']);
  d.tried.length = 0;
  assert.equal(await d.dial().result, 'connected');
  assert.deepEqual(d.tried, ['g-fallback.whatsapp.net:443']);
});

test('one that is slow goes on trying beside the next; the first to open wins', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const d = dialer(t, () => 'hang'), s = d.dial();
  t.mock.timers.tick(3900);
  assert.equal(d.tried.length, 1);
  t.mock.timers.tick(200);
  assert.deepEqual(d.tried, [FIRST, 'g.whatsapp.net:5222']);
  d.sockets[0].emit('connect');
  assert.equal(await s.result, 'connected');
  assert.equal(s.socket, d.sockets[0]);
  assert.equal(d.sockets[1].destroyed, true);
  t.mock.timers.tick(60000);
  assert.equal(d.tried.length, 2, 'and no other is started after that');
});

test('when none opens, the first failure is the one reported, then the close', async t => {
  const d = dialer(t, name => refused(name === FIRST ? 'ENOTFOUND' : 'ECONNREFUSED')), s = d.dial();
  assert.equal(await s.result, 'ENOTFOUND');
  await tick();
  assert.equal(d.tried.length, 5);
  assert.match(d.tried[4], /^e([1-9]|1[0-6])\.whatsapp\.net:443$/);
  assert.deepEqual(s.events, ['error ENOTFOUND', 'close']);
});

test('one that opens and closes before the login is through is tried last the next time', async t => {
  const d = dialer(t, () => 'open'), s = d.dial(false);
  await tick(); await tick();
  d.sockets[0].emit('close');
  assert.match(await s.result, /closed during handshake/);
  assert.equal(await d.dial().result, 'connected');
  assert.deepEqual(d.tried, [FIRST, 'g.whatsapp.net:5222']);
  d.tried.length = 0;
  const own = d.dial(false);
  await tick(); await tick();
  own.close();
  d.sockets[2].emit('close');
  await own.result;
  d.tried.length = 0;
  await d.dial().result;
  assert.deepEqual(d.tried, ['g.whatsapp.net:5222'], 'a close of our own does not count against it');
});

test('twenty seconds is the most it takes, and nothing is left open', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const d = dialer(t, () => 'hang'), s = d.dial();
  for (let i = 0; i < 20; i++) t.mock.timers.tick(1000);
  assert.match(await s.result, /timeout/);
  await tick();
  assert.equal(d.tried.length, 5);
  assert.ok(d.sockets.every(x => x.destroyed));
  assert.deepEqual(s.events, ['close']);
});

test('a disconnect meanwhile ends it without an error', async t => {
  const d = dialer(t, () => 'hang'), s = d.dial();
  s.close();
  assert.match(await s.result, /closed/);
  assert.ok(d.sockets.every(x => x.destroyed));
  assert.deepEqual(s.events, ['close']);
});
