'use strict';

// Client-side behaviour of the post-login SafetyNet answer: whalibmob sends
// <ib><integrity_payload> by default on Android when the APK token material is
// available, and stays silent when opted out or off-platform. The payload
// itself is covered by post-login-integrity.test.js.

const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const { WhalibmobClient } = require('../lib/Client');
const { createNewStore }  = require('../lib/Store');
const Registration        = require('../lib/Registration');

function sampleMaterial() {
  return {
    packageName:       'com.whatsapp',
    classesDexSha256:  crypto.randomBytes(32),
    apkSize:           129472282,
    apkSha256Full:     crypto.randomBytes(32),
    apkSha256First10M: crypto.randomBytes(32),
    gpHash:            'XpccAx8EKQswlTL2MtpCnGIMXTCaUbAf95ElLECc6jk=',
    certificates:      [crypto.randomBytes(300)]
  };
}

// A minimal client with a captured socket and an Android store, without the
// full connect path.
function makeClient(os) {
  const sent = [];
  const c = Object.create(WhalibmobClient.prototype);
  c._store = createNewStore('40700000001');
  c._store.device = { os };
  c._socket = { sendNode(node) { sent.push(node); } };
  return { c, sent };
}

// Force the material source so the test never touches disk or the network.
function withMaterial(material, fn) {
  const orig = Registration.tryLoadAndroidMaterial;
  Registration.tryLoadAndroidMaterial = () => material;
  try { return fn(); } finally { Registration.tryLoadAndroidMaterial = orig; }
}

function withEnv(key, value, fn) {
  const had = Object.prototype.hasOwnProperty.call(process.env, key);
  const prev = process.env[key];
  if (value === undefined) delete process.env[key]; else process.env[key] = value;
  return Promise.resolve()
    .then(fn)
    .finally(() => { if (had) process.env[key] = prev; else delete process.env[key]; });
}

test('sends <ib><integrity_payload> by default on Android when material is present', async () => {
  await withEnv('WA_NO_INTEGRITY_PAYLOAD', undefined, () =>
    withMaterial(sampleMaterial(), async () => {
      const { c, sent } = makeClient('android');
      await c._sendIntegrityPayload('ATbE74Q57yF6lIkJ5w6BK8vaZoMQS1TZjH_NbI4AciTkxFV2');
      assert.equal(sent.length, 1, 'one node sent');
      assert.equal(sent[0].description, 'ib');
      const child = sent[0].content.find(n => n && n.description === 'integrity_payload');
      assert.ok(child, 'has an integrity_payload child');
      assert.ok(typeof child.content === 'string' && child.content.length > 0, 'carries the blob');
    }));
});

test('stays silent when WA_NO_INTEGRITY_PAYLOAD=1', async () => {
  await withEnv('WA_NO_INTEGRITY_PAYLOAD', '1', () =>
    withMaterial(sampleMaterial(), async () => {
      const { c, sent } = makeClient('android');
      await c._sendIntegrityPayload('NONCE');
      assert.equal(sent.length, 0, 'nothing sent when opted out');
    }));
});

test('does not send on non-Android platforms', async () => {
  await withEnv('WA_NO_INTEGRITY_PAYLOAD', undefined, () =>
    withMaterial(sampleMaterial(), async () => {
      const { c, sent } = makeClient('ios');
      await c._sendIntegrityPayload('NONCE');
      assert.equal(sent.length, 0, 'iOS answers App Attest elsewhere, not here');
    }));
});

test('stays silent when no APK material can be obtained', async () => {
  await withEnv('WA_NO_INTEGRITY_PAYLOAD', undefined, () =>
    withEnv('WA_NO_APK_DOWNLOAD', '1', () =>
      withMaterial(null, async () => {
        const { c, sent } = makeClient('android');
        await c._sendIntegrityPayload('NONCE');
        assert.equal(sent.length, 0, 'no material, no node');
      })));
});
