'use strict';

// Post-login Play Integrity <ib><gpia><jws> envelope and its gating. The server
// asks for a token with <gpia><request nonce>; the client answers with the
// encrypted envelope {retries, code, packageName, sha256, token, nonce}. The
// token is a real Google-signed classic Play Integrity token, so the answer only
// goes out when the frida bridge is present (WA_REVERSE_2026,
// 12-post-login/gpia-jws.md).

const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const attestation = require('../lib/Attestation');
const { WhalibmobClient } = require('../lib/Client');
const { createNewStore }  = require('../lib/Store');

function material() {
  return {
    packageName:   'com.whatsapp',
    apkSha256Full: crypto.randomBytes(32),
    certificates:  [crypto.randomBytes(822)]
  };
}

function decrypt(blob, authKeyRaw) {
  const key = crypto.createHash('sha256')
    .update(Buffer.from(authKeyRaw.toString('base64'), 'utf8')).digest();
  const raw = Buffer.from(blob, 'base64');
  const d   = crypto.createDecipheriv('aes-256-cbc', key, raw.subarray(0, 16));
  return Buffer.concat([d.update(raw.subarray(16)), d.final()]).toString('utf8');
}

test('gpia jws envelope decrypts with the shared key and uses the exact key order', () => {
  const authKeyRaw = crypto.randomBytes(32);
  const mat   = material();
  const nonce = 'AeGnsZKe2wR1JPjPnMSTdyTWCM0Kb-aPyn9WRhGFruxwfLyJBUEMkOIFzTYYIqGmMb6uZxsXFc5A';
  const token = 'eyJhbGciOiJBMjU2S1ciLCJlbmMiOiJBMjU2R0NNIn0.cRBoBfP5.IGM5reMakLSxk7x1CnkYfQ';

  const blob = attestation.generateGpiaJws({
    authKeyRaw, material: mat, token, code: 0, retries: 2, serverNonce: nonce
  });
  assert.equal(typeof blob, 'string');
  assert.match(blob, /^[A-Za-z0-9+/]+=*$/, 'standard base64, no percent-encoding');

  const json = decrypt(blob, authKeyRaw);
  const keys = [...json.matchAll(/(?:^|[{,])"([a-zA-Z0-9]+)":/g)].map(m => m[1]);
  assert.deepEqual(keys, ['retries', 'code', 'packageName', 'sha256', 'token', 'nonce']);

  const obj = JSON.parse(json.replace(/\\\//g, '/'));
  assert.equal(obj.retries, 2);
  assert.equal(obj.code, 0);
  assert.equal(obj.packageName, 'com.whatsapp');
  assert.equal(obj.sha256, mat.apkSha256Full.toString('base64'));
  assert.equal(obj.token, token);
  assert.equal(obj.nonce, nonce, 'the server nonce is echoed in plaintext');
});

test('gpia jws is omitted without a token, nonce, authkey or material', () => {
  const authKeyRaw = crypto.randomBytes(32);
  assert.equal(attestation.generateGpiaJws({
    authKeyRaw, material: material(), serverNonce: 'N'
  }), null, 'no token');
  assert.equal(attestation.generateGpiaJws({
    authKeyRaw, material: material(), token: 'undefined', serverNonce: 'N'
  }), null, 'token "undefined" is treated as absent');
  assert.equal(attestation.generateGpiaJws({
    authKeyRaw, material: material(), token: 'T'
  }), null, 'no nonce');
  assert.equal(attestation.generateGpiaJws({
    authKeyRaw: Buffer.alloc(10), material: material(), token: 'T', serverNonce: 'N'
  }), null, 'bad authkey');
  assert.equal(attestation.generateGpiaJws({
    authKeyRaw, token: 'T', serverNonce: 'N'
  }), null, 'no material');
});

test('_sendGpiaJws stays silent when the frida bridge is absent', async () => {
  const had = Object.prototype.hasOwnProperty.call(process.env, 'WA_FRIDA_HOST');
  const prev = process.env.WA_FRIDA_HOST;
  delete process.env.WA_FRIDA_HOST;                 // no bridge → no real token
  try {
    let sentNodes = 0;
    const c = Object.create(WhalibmobClient.prototype);
    c._store = createNewStore('40700000001');
    c._store.device = { os: 'android' };
    c._socket = { sendNode() { sentNodes++; } };

    await c._sendGpiaJws('AeGnsZKe2wR1JPjPnMSTdyTWCM0Kb-aP');
    assert.equal(sentNodes, 0, 'no jws node is sent without frida');
  } finally {
    if (had) process.env.WA_FRIDA_HOST = prev; else delete process.env.WA_FRIDA_HOST;
  }
});
