'use strict';
// A phone that logged in before shows the route it was given and opens with the
// server's key already known. The server here is a Noise responder written from
// the specification, on node's own crypto, so it shares nothing with lib/noise.

const test   = require('node:test');
const assert = require('node:assert/strict');
const net    = require('node:net');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

process.env.WA_VERSION = '2.26.49.78';
const curve = require('../lib/curve');
const { BinaryNode, encodeNode } = require('../lib/BinaryNode');
const { createNewStore, storeToJson, storeFromJson } = require('../lib/Store');
const { keepRoutingInfo, edgeHeader } = require('../lib/EdgeRouting');
const NOISE = require.resolve('../lib/noise');

const SPKI = Buffer.from('302a300506032b656e032100', 'hex');
const raw  = (pub) => pub.export({ type: 'spki', format: 'der' }).subarray(-32);
const keys = () => { const k = crypto.generateKeyPairSync('x25519'); return { priv: k.privateKey, pub: raw(k.publicKey) }; };
const dh   = (priv, pub) => crypto.diffieHellman({ privateKey: priv, publicKey: crypto.createPublicKey({ key: Buffer.concat([SPKI, pub]), format: 'der', type: 'spki' }) });
const sha  = (...b) => crypto.createHash('sha256').update(Buffer.concat(b)).digest();
const iv   = (n) => { const b = Buffer.alloc(12); b.writeUInt32BE(n, 8); return b; };
const lv   = (f, b) => { const n = b.length, len = n < 128 ? [n] : [n & 127 | 128, n >> 7]; return Buffer.concat([Buffer.from([f << 3 | 2, ...len]), b]); };
const frame = (b) => Buffer.concat([Buffer.from([b.length >> 16, b.length >> 8 & 255, b.length & 255]), b]);

function fields(buf) {
  const out = {};
  let i = 0;
  const varint = () => { let r = 0n, s = 0n, b; do { b = buf[i++]; r |= BigInt(b & 127) << s; s += 7n; } while (b & 128); return r; };
  while (i < buf.length) {
    const tag = Number(varint()), f = tag >> 3, w = tag & 7;
    if (w === 0) out[f] = varint();
    else if (w === 2) { const n = Number(varint()); out[f] = buf.subarray(i, i + n); i += n; }
    else { const n = w === 5 ? 4 : 8; out[f] = buf.subarray(i, i + n); i += n; }
  }
  return out;
}

class Noise {
  constructor(name, prologue) {
    const n = Buffer.from(name);
    this.h = n.length > 32 ? sha(n) : Buffer.concat([n, Buffer.alloc(32 - n.length)]);
    this.ck = this.h;
    this.mix(prologue);
  }
  mix(d) { this.h = sha(this.h, d); }
  key(secret) { const o = Buffer.from(crypto.hkdfSync('sha256', secret, this.ck, '', 64)); this.ck = o.subarray(0, 32); this.k = o.subarray(32); this.n = 0; }
  seal(p) { const c = crypto.createCipheriv('aes-256-gcm', this.k, iv(this.n++)).setAAD(this.h); const o = Buffer.concat([c.update(p), c.final(), c.getAuthTag()]); this.mix(o); return o; }
  open(c) { const d = crypto.createDecipheriv('aes-256-gcm', this.k, iv(this.n++)).setAAD(this.h); d.setAuthTag(c.subarray(-16)); const p = Buffer.concat([d.update(c.subarray(0, -16)), d.final()]); this.mix(c); return p; }
  split() { const o = Buffer.from(crypto.hkdfSync('sha256', Buffer.alloc(0), this.ck, '', 64)); return { in: o.subarray(0, 32), out: o.subarray(32) }; }
}

// One server; `how(n)` says what the n-th connection does.
function server(t, how) {
  const S = { ...keys(), log: [] };
  t.mock.method(curve, 'verify', () => true);        // the root key is WhatsApp's
  delete require.cache[NOISE];
  const { NoiseSocket } = require('../lib/noise');
  t.after(() => { delete require.cache[NOISE]; });
  const cert = () => Buffer.concat([lv(1, lv(5, S.pub)), lv(2, Buffer.alloc(64, 1))]);
  t.mock.method(net, 'createConnection', () => {
    const sock = new EventEmitter(), turn = S.log.length, does = how(turn) || '';
    const seen = { does };
    S.log.push(seen);
    let buf = Buffer.alloc(0), noise = null, e = null, st = null;
    const say = (b) => setImmediate(() => sock.emit('data', b));
    const end = () => setImmediate(() => sock.emit('close'));
    const success = () => {
      const k = noise.split(), c = crypto.createCipheriv('aes-256-gcm', k.out, iv(0));
      say(frame(Buffer.concat([c.update(encodeNode(new BinaryNode('success', { lid: '1:0@lid' }, null))), c.final(), c.getAuthTag()])));
    };
    const full = (name, hello) => {
      noise = new Noise(name, Buffer.from('WA\x05\x03'));
      noise.mix(hello[1]);
      e = keys();
      noise.mix(e.pub);
      noise.key(dh(e.priv, hello[1]));
      const s = noise.seal(S.pub);
      noise.key(dh(S.priv, hello[1]));
      say(frame(lv(3, Buffer.concat([lv(1, e.pub), lv(2, s), lv(3, noise.seal(cert()))]))));
    };
    const onFrame = (f) => {
      const m = fields(f);
      if (m[2]) {
        const hello = fields(m[2]);
        seen.pattern = hello[2] ? 'IK' : 'XX';
        if (does === 'mute') return;
        if (does === 'close') return end();
        if (does === 'garbage') return say(frame(lv(3, Buffer.concat([lv(1, keys().pub), lv(3, Buffer.alloc(40, 9))]))));
        if (!hello[2]) return full('Noise_XX_25519_AESGCM_SHA256', hello);
        noise = new Noise('Noise_IK_25519_AESGCM_SHA256', Buffer.from('WA\x05\x03'));
        noise.mix(S.pub);
        noise.mix(hello[1]);
        noise.key(dh(S.priv, hello[1]));
        try { seen.client = noise.open(hello[2]); }
        catch (_) { seen.pattern = 'XXfallback'; return full('Noise_XXfallback_25519_AESGCM_SHA256', hello); }
        noise.key(dh(S.priv, seen.client));
        seen.login = fields(noise.open(hello[3]));
        e = keys();
        noise.mix(e.pub);
        noise.key(dh(e.priv, hello[1]));
        noise.key(dh(e.priv, seen.client));
        say(frame(lv(3, Buffer.concat([lv(1, e.pub), lv(3, noise.seal(cert()))]))));
        if (does === 'drop') return end();
        return success();
      }
      if (m[4]) {
        const fin = fields(m[4]);
        seen.client = noise.open(fin[1]);
        noise.key(dh(e.priv, seen.client));
        seen.login = fields(noise.open(fin[2]));
        success();
      }
    };
    Object.assign(sock, {
      setKeepAlive() {}, destroy() { sock.gone = true; },
      write(b) {
        buf = Buffer.concat([buf, b]);
        if (!st) {
          if (buf.subarray(0, 4).equals(Buffer.from('ED\0\x01'))) {
            const n = buf.readUIntBE(4, 3);
            seen.route = Buffer.from(buf.subarray(7, 7 + n));
            buf = buf.subarray(7 + n);
          }
          assert.deepEqual([...buf.subarray(0, 4)], [0x57, 0x41, 5, 3]);
          buf = buf.subarray(4);
          st = true;
        }
        while (buf.length >= 3 && buf.length >= 3 + buf.readUIntBE(0, 3)) {
          const n = buf.readUIntBE(0, 3), f = buf.subarray(3, 3 + n);
          buf = buf.subarray(3 + n);
          onFrame(f);
        }
      }
    });
    setImmediate(() => sock.emit('connect'));
    return sock;
  });
  S.login = (store) => {
    const s = new NoiseSocket(store);
    s.on('error', () => {});
    S.socket = s;
    return s.connect().then(() => 'in', (err) => err.message).finally(() => s.close());
  };
  return S;
}

function phone(os) {
  const was = process.env.WA_OS;
  process.env.WA_OS = os || 'android';
  const store = createNewStore('40700000001');
  if (was === undefined) delete process.env.WA_OS; else process.env.WA_OS = was;
  store.registered = true;
  return store;
}
const again = (store) => storeFromJson(JSON.parse(JSON.stringify(storeToJson(store))));

test('the first login is in full and leaves the server key; the next is short', async (t) => {
  const S = server(t, () => 'serve'), store = phone();
  assert.equal(await S.login(store), 'in');
  assert.equal(store.serverStatic, S.pub.toString('base64'));
  const later = again(store);
  assert.equal(await S.login(later), 'in');
  assert.deepEqual(S.log.map((x) => x.pattern), ['XX', 'IK']);
  for (const x of S.log) {
    assert.equal(x.login[1], 40700000001n);
    assert.deepEqual(Buffer.from(x.client), Buffer.from(store.noiseKeyPair.public).subarray(-32));
  }
});

test('a login of an Android phone names no device and says its chats go by LID; an iPhone is as before', async (t) => {
  const S = server(t, () => 'serve');
  await S.login(phone('android'));
  await S.login(phone('ios'));
  const [android, ios] = S.log.map((x) => x.login);
  assert.ok(!(18 in android));
  assert.equal(android[41], 1n);
  assert.equal(ios[18], 0n);
  assert.ok(!(41 in ios));
});

test('the route goes out first, on either handshake', async (t) => {
  const S = server(t, () => 'serve'), store = phone(), route = Buffer.from('a route of 20 bytes.');
  assert.equal(keepRoutingInfo(store, route), true);
  assert.equal(keepRoutingInfo(store, route), false);
  await S.login(store);
  await S.login(again(store));
  assert.deepEqual(S.log.map((x) => x.pattern), ['XX', 'IK']);
  for (const x of S.log) assert.deepEqual(x.route, route);
});

test('a server with a new key goes on from the first message, and the new key is kept', async (t) => {
  const S = server(t, () => 'serve'), store = phone();
  store.serverStatic = keys().pub.toString('base64');
  assert.equal(await S.login(store), 'in');
  assert.deepEqual(S.log.map((x) => x.pattern), ['XXfallback']);
  assert.equal(store.serverStatic, S.pub.toString('base64'));
});

for (const bad of ['close', 'garbage', 'drop']) {
  test('short handshake that ends in ' + bad + ': the same connect goes on in full, without the route', async (t) => {
    const S = server(t, (n) => (n === 0 ? bad : 'serve')), store = phone();
    store.serverStatic = S.pub.toString('base64');
    store.routingInfo = Buffer.from('old').toString('base64');
    assert.equal(await S.login(store), 'in');
    assert.deepEqual(S.log.map((x) => x.pattern), ['IK', 'XX']);
    assert.equal(S.log[1].route, undefined);
    assert.equal(store.routingInfo, null);
  });
}

test('a server that stays silent is asked again in full after ten seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const S = server(t, (n) => (n === 0 ? 'mute' : 'serve')), store = phone();
  store.serverStatic = S.pub.toString('base64');
  const done = S.login(store);
  for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
  assert.equal(S.log.length, 1);
  t.mock.timers.tick(10001);
  assert.equal(await done, 'in');
  assert.deepEqual(S.log.map((x) => x.pattern), ['IK', 'XX']);
});

test('a full handshake that fails is reported, and not tried twice', async (t) => {
  const S = server(t, () => 'close');
  assert.match(await S.login(phone()), /closed during handshake/);
  assert.equal(S.log.length, 1);
});

test('the switch, and keys or routes that are no good', async (t) => {
  const S = server(t, () => 'serve');
  process.env.WA_SHORT_HANDSHAKE = '0';
  const store = phone();
  store.serverStatic = S.pub.toString('base64');
  try { await S.login(store); } finally { delete process.env.WA_SHORT_HANDSHAKE; }
  store.serverStatic = 'c2hvcnQ=';
  await S.login(store);
  assert.deepEqual(S.log.map((x) => x.pattern), ['XX', 'XX']);
  assert.equal(keepRoutingInfo(store, Buffer.alloc(257)), false);
  assert.equal(keepRoutingInfo(store, null), false);
  assert.equal(edgeHeader({}).length, 0);
  assert.equal(edgeHeader({ routingInfo: Buffer.alloc(300).toString('base64') }).length, 0);
});

test('the client keeps the route the server sends, on a phone only', () => {
  const { WhalibmobClient } = require('..');
  const ib = new BinaryNode('ib', { from: 's.whatsapp.net' }, [new BinaryNode('edge_routing', {}, [new BinaryNode('routing_info', {}, Buffer.from([8, 5]))])]);
  for (const mode of ['mobile', 'web']) {
    const c = new WhalibmobClient({});
    let saved = 0;
    Object.assign(c, { _mode: mode, _store: {}, _persistStore() { saved++; } });
    c._handleIb(ib);
    c._handleIb(ib);
    assert.equal(c._store.routingInfo, mode === 'mobile' ? 'CAU=' : undefined);
    assert.equal(saved, mode === 'mobile' ? 1 : 0);
  }
});
