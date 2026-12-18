'use strict';

// Client-side behaviour of the post-login ACS privatestats requests. A mobile
// client opens this exchange right after <success>: version 1 immediately
// (native) and version 2 WA_StatusMusic a little later (Java). whalibmob sends
// both by default. The blinded credentials are valid 32-byte Curve25519 points
// and the signed results are not consumed — this covers that the requests go out
// in the right shape, under the right gates (WA_REVERSE_2026,
// 12-post-login/acs-privatestats.md).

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

const signCred = (iq) => iq.content.find(n => n && n.description === 'sign_credential');
const child    = (node, name) => node.content.find(n => n && n.description === name);

test('sends sign_credential v1 and v2 by default', async () => {
  await withEnv('WA_NO_ACS_PRIVATESTATS', undefined, async () => {
    const { c, sent } = makeClient('android', 'mobile');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 2, 'two IQs sent (v1 and v2)');

    for (const iq of sent) {
      assert.equal(iq.description, 'iq');
      assert.equal(iq.attrs.xmlns, 'privatestats');
      assert.equal(iq.attrs.type, 'get');
      const sc = signCred(iq);
      assert.ok(sc, 'has sign_credential');
      const bc = child(sc, 'blinded_credential');
      assert.ok(bc && Buffer.isBuffer(bc.content), 'blinded credential is raw bytes');
      assert.equal(bc.content.length, 32, 'a Curve25519 point is 32 bytes');
    }

    // v1: version '1', no project_name.
    const v1 = signCred(sent[0]);
    assert.equal(v1.attrs.version, '1');
    assert.ok(!child(v1, 'project_name'), 'v1 carries no project_name');

    // v2: version '2' with project_name WA_StatusMusic.
    const v2 = signCred(sent[1]);
    assert.equal(v2.attrs.version, '2');
    const pn = child(v2, 'project_name');
    assert.ok(pn, 'v2 carries a project_name');
    assert.equal(pn.content.toString('utf8'), 'WA_StatusMusic');
  });
});

test('stays silent when disabled via WA_NO_ACS_PRIVATESTATS', async () => {
  await withEnv('WA_NO_ACS_PRIVATESTATS', '1', async () => {
    const { c, sent } = makeClient('android', 'mobile');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 0, 'opt-out suppresses both exchanges');
  });
});

test('does not send off the mobile (primary) path', async () => {
  await withEnv('WA_NO_ACS_PRIVATESTATS', undefined, async () => {
    const { c, sent } = makeClient('android', 'web');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 0, 'companion sessions do not emit it');
  });
});

test('does not send on non-Android platforms', async () => {
  await withEnv('WA_NO_ACS_PRIVATESTATS', undefined, async () => {
    const { c, sent } = makeClient('ios', 'mobile');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 0, 'gated to Android');
  });
});

test('every blinded point is freshly randomised', async () => {
  await withEnv('WA_NO_ACS_PRIVATESTATS', undefined, async () => {
    const { c, sent } = makeClient('android', 'mobile');
    c._sendAcsPrivateStats();
    await new Promise(r => setImmediate(r));
    assert.equal(sent.length, 2);
    const a = child(signCred(sent[0]), 'blinded_credential').content;
    const b = child(signCred(sent[1]), 'blinded_credential').content;
    assert.ok(!a.equals(b), 'v1 and v2 blinds differ');
  });
});
