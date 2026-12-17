'use strict';

// Client-side behaviour of the post-login ACS privatestats (version 1) request.
// A mobile client opens this exchange right after <success>; whalibmob sends it
// when opted in. The blinded credential is a valid 32-byte Curve25519 point and
// the signed result is not consumed — this covers that the request goes out in
// the right shape, under the right gates.

const test   = require('node:test');
const assert = require('node:assert/strict');

const { WhalibmobClient } = require('../lib/Client');
const { createNewStore }  = require('../lib/Store');

function makeClient(os, mode) {
  const sent = [];
  const c = Object.create(WhalibmobClient.prototype);
  c._store  = createNewStore('40700000001');
  c._store.device = { os };
  c._mode   = mode;
  c._socket = { sendNode() {} };
  // Capture the IQ instead of putting it on the wire; resolve as the server would.
  c._sendIq = (node) => { sent.push(node); return Promise.resolve({ attrs: { type: 'result' } }); };
  return { c, sent };
}

function withEnv(key, value, fn) {
  const had = Object.prototype.hasOwnProperty.call(process.env, key);
  const prev = process.env[key];
  if (value === undefined) delete process.env[key]; else process.env[key] = value;
  return Promise.resolve().then(fn)
    .finally(() => { if (had) process.env[key] = prev; else delete process.env[key]; });
}

test('sends sign_credential v1 with a 32-byte blinded point when opted in', async () => {
  await withEnv('WA_ACS_PRIVATESTATS', '1', async () => {
    const { c, sent } = makeClient('android', 'mobile');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 1, 'one IQ sent');
    const iq = sent[0];
    assert.equal(iq.description, 'iq');
    assert.equal(iq.attrs.xmlns, 'privatestats');
    assert.equal(iq.attrs.type, 'get');
    const sc = iq.content.find(n => n && n.description === 'sign_credential');
    assert.ok(sc, 'has sign_credential');
    assert.equal(sc.attrs.version, '1');
    const bc = sc.content.find(n => n && n.description === 'blinded_credential');
    assert.ok(bc, 'has blinded_credential');
    assert.ok(Buffer.isBuffer(bc.content), 'blinded credential is raw bytes');
    assert.equal(bc.content.length, 32, 'a Curve25519 point is 32 bytes');
  });
});

test('stays silent when not opted in', async () => {
  await withEnv('WA_ACS_PRIVATESTATS', undefined, async () => {
    const { c, sent } = makeClient('android', 'mobile');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 0, 'opt-in only');
  });
});

test('does not send off the mobile (primary) path', async () => {
  await withEnv('WA_ACS_PRIVATESTATS', '1', async () => {
    const { c, sent } = makeClient('android', 'web');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 0, 'companion sessions do not emit it');
  });
});

test('does not send on non-Android platforms', async () => {
  await withEnv('WA_ACS_PRIVATESTATS', '1', async () => {
    const { c, sent } = makeClient('ios', 'mobile');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 0, 'gated to Android');
  });
});

test('two requests carry different blinded points', async () => {
  await withEnv('WA_ACS_PRIVATESTATS', '1', async () => {
    const { c, sent } = makeClient('android', 'mobile');
    c._sendAcsPrivateStats();
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 2);
    const a = sent[0].content[0].content[0].content;
    const b = sent[1].content[0].content[0].content;
    assert.ok(!a.equals(b), 'each blind is freshly randomised');
  });
});
