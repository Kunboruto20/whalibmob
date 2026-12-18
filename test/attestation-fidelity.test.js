'use strict';

// Fidelity of the registration/attestation fields against the live WhatsApp
// Android captures (WA_REVERSE_2026):
//   • the Play Integrity requestHash is the raw public authkey, not a hash of it
//     (05-integrity/_gg.md);
//   • gpia is the 8-field APK-attestation blob, carrying the same (code, token)
//     pair as _gg (05-integrity/gpia.md);
//   • _gi is reused byte-for-byte across /code and /register (05-integrity/_gi.md);
//   • inside the post-login integrity_payload _ga.bi keeps bare slashes while
//     every other value is escaped (12-post-login/integrity-payload.md).

const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const http   = require('http');

const attestation = require('../lib/Attestation');

const ANDROID = { os: 'android', model: 'Samsung Galaxy S25 Ultra', modelId: 'SM-S938B' };

function material() {
  return {
    packageName:       'com.whatsapp',
    classesDexSha256:  crypto.randomBytes(32),
    apkSize:           127447992,
    apkSha256Full:     crypto.randomBytes(32),
    apkSha256First10M: crypto.randomBytes(32),
    gpHash:            'XpccAx8EKQswlTL2MtpCnGIMXTCaUbAf95ElLECc6jk=',
    certificates:      [crypto.randomBytes(822)]
  };
}

const INSTALL = {
  did:       'TP1A.220624.014.A325FXXSBDXJ1',
  sourceDir: '/data/app/~~MrDQfLH2lFqZVpzZ9xK7Jg==/com.whatsapp-22KXkf5U5ar7mCfZlr8ltA==/base.apk'
};

function envelopeKey(authKeyRaw) {
  return crypto.createHash('sha256')
    .update(Buffer.from(authKeyRaw.toString('base64'), 'utf8')).digest();
}

// gpia / _gg / _gi values are percent-encoded base64 of IV || AES-256-CBC ct.
function decryptField(value, authKeyRaw) {
  const raw = Buffer.from(decodeURIComponent(value), 'base64');
  const d   = crypto.createDecipheriv('aes-256-cbc', envelopeKey(authKeyRaw), raw.subarray(0, 16));
  return Buffer.concat([d.update(raw.subarray(16)), d.final()]).toString('utf8');
}

const pairsToObject = (pairs) => {
  const out = {};
  for (let i = 0; i < pairs.length; i += 2) out[pairs[i]] = pairs[i + 1];
  return out;
};

// A stand-in for the on-device frida bridge: /integrity echoes a fixed token and
// records the authKey it was handed, so the test can check the derived nonce.
function fakeFrida(token) {
  const seen = {};
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/integrity') {
      seen.authKey = u.searchParams.get('authKey');
      res.end(JSON.stringify({ token }));
    } else {
      res.end(JSON.stringify({ error: 'unknown' }));
    }
  });
  return { server, seen };
}

function withFrida(token, fn) {
  return new Promise((resolve, reject) => {
    const { server, seen } = fakeFrida(token);
    server.listen(0, '127.0.0.1', async () => {
      const prev = { host: process.env.WA_FRIDA_HOST, port: process.env.WA_FRIDA_PORT };
      process.env.WA_FRIDA_HOST = '127.0.0.1';
      process.env.WA_FRIDA_PORT = String(server.address().port);
      try { resolve(await fn(seen)); }
      catch (e) { reject(e); }
      finally {
        if (prev.host === undefined) delete process.env.WA_FRIDA_HOST; else process.env.WA_FRIDA_HOST = prev.host;
        if (prev.port === undefined) delete process.env.WA_FRIDA_PORT; else process.env.WA_FRIDA_PORT = prev.port;
        server.close();
      }
    });
  });
}

test('the Play Integrity requestHash is the raw public authkey, not a hash of it', async () => {
  const authKeyRaw = crypto.randomBytes(32);
  const token = 'CtMCARCnMGtY4sAcXVJL6Fwo';
  await withFrida(token, async (seen) => {
    await attestation.attestationFields(ANDROID, attestation.toBase64Url(authKeyRaw), {
      authKeyRaw, apkMaterial: material(), install: INSTALL
    });
    // The bridge URL-decodes the authKey; it must come back to the raw authkey.
    const decoded = Buffer.from(seen.authKey.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    assert.ok(decoded.equals(authKeyRaw), 'the nonce decodes to the raw authkey');
    // Guard against the old behaviour (SHA256 of identityId || noisePub).
    const hashed = crypto.createHash('sha256').update(authKeyRaw).digest();
    assert.ok(!decoded.equals(hashed), 'the nonce is not a hash of the key');
  });
});

test('gpia is the 8-field blob and shares its (code, token) with _gg on success', async () => {
  const authKeyRaw = crypto.randomBytes(32);
  const mat = material();
  const token = 'CtMCARCnMGtY4sAcXVJL6Fwo';
  await withFrida(token, async () => {
    const fields = pairsToObject(await attestation.attestationFields(ANDROID, attestation.toBase64Url(authKeyRaw), {
      authKeyRaw, apkMaterial: mat, install: INSTALL
    }));

    const gpia = JSON.parse(decryptField(fields.gpia, authKeyRaw).replace(/\\\//g, '/'));
    assert.deepEqual(Object.keys(gpia),
      ['sizeInBytes', 'packageName', 'p', 'cert', 'sha256', 'shatr', 'code', 'token']);
    assert.equal(gpia.sizeInBytes, '127447992');
    assert.equal(gpia.packageName, 'com.whatsapp');
    assert.equal(gpia.p, INSTALL.sourceDir);
    assert.equal(gpia.cert, crypto.createHash('sha1').update(mat.certificates[0]).digest('base64'));
    assert.equal(gpia.sha256, mat.apkSha256Full.toString('base64'));
    assert.equal(gpia.shatr, mat.apkSha256First10M.toString('base64'));
    assert.equal(gpia.code, 0);
    assert.equal(gpia.token, token);

    const gg = JSON.parse(decryptField(fields._gg, authKeyRaw).replace(/\\\//g, '/'));
    assert.equal(gg._ic, 0);
    assert.equal(gg._it, token);
    assert.equal(gg._it, gpia.token, 'gpia.token == _gg._it');
  });
});

test('without a provider gpia and _gg carry code 1003 and "undefined"', async () => {
  const authKeyRaw = crypto.randomBytes(32);
  const fields = pairsToObject(await attestation.attestationFields(ANDROID, attestation.toBase64Url(authKeyRaw), {
    authKeyRaw, apkMaterial: material(), install: INSTALL
  }));
  const gpia = JSON.parse(decryptField(fields.gpia, authKeyRaw).replace(/\\\//g, '/'));
  assert.equal(gpia.code, 1003);
  assert.equal(gpia.token, 'undefined');
  const gg = JSON.parse(decryptField(fields._gg, authKeyRaw).replace(/\\\//g, '/'));
  assert.equal(gg._ic, 1003);
  assert.equal(gg._it, 'undefined');
});

test('a passed-in _gi is reused verbatim while gpia/_gg/_gs are redrawn', async () => {
  const authKeyRaw = crypto.randomBytes(32);
  const gi = attestation.generateGiToken(authKeyRaw, material(), INSTALL);
  assert.equal(typeof gi, 'string');

  const first = pairsToObject(await attestation.attestationFields(ANDROID, attestation.toBase64Url(authKeyRaw), {
    authKeyRaw, apkMaterial: material(), install: INSTALL, gi
  }));
  const second = pairsToObject(await attestation.attestationFields(ANDROID, attestation.toBase64Url(authKeyRaw), {
    authKeyRaw, apkMaterial: material(), install: INSTALL, gi
  }));

  assert.equal(first._gi, gi, 'the cached _gi is used as-is');
  assert.equal(second._gi, first._gi, '_gi is identical across the two requests');
  assert.notEqual(second._gs, first._gs, '_gs is redrawn');
  assert.notEqual(second.gpia, first.gpia, 'gpia is redrawn (fresh IV)');
});

test('_gi survives byte-for-byte between /code and /register', async () => {
  const fs   = require('fs');
  const os   = require('os');
  const path = require('path');
  const AndroidApk   = require('../lib/AndroidApk');
  const Registration = require('../lib/Registration');
  const { buildPayload } = Registration._token;
  const { createNewStore, storeToJson, storeFromJson } = require('../lib/Store');

  const mat = {
    packageName: 'com.whatsapp', secretKey: crypto.randomBytes(20),
    classesDexMd5: crypto.randomBytes(16), classesDexSha256: crypto.randomBytes(32),
    apkSize: 127447992, apkSha256Full: crypto.randomBytes(32),
    apkSha256First10M: crypto.randomBytes(32), certificates: [crypto.randomBytes(822)]
  };
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gi-')), 'material.json');
  fs.writeFileSync(file, JSON.stringify(AndroidApk.materialToJson(mat)));

  const saved = { push: process.env.WA_FCM_PUSH, mat: process.env.WA_ANDROID_APK_MATERIAL };
  process.env.WA_FCM_PUSH = '0';
  process.env.WA_ANDROID_APK_MATERIAL = file;
  try {
    const store = createNewStore('40711111111');
    store.device = { ...ANDROID };
    const first = await buildPayload(store, '2.26.35.75', false, null);

    // /register is a separate command that reloads the session from disk.
    const reloaded = storeFromJson(JSON.parse(JSON.stringify(storeToJson(store))));
    reloaded.device = { ...ANDROID };
    const second = await buildPayload(reloaded, '2.26.35.75', false, null);

    const pick = (body, k) => body.split('&').find(p => p.startsWith(k + '='));
    assert.ok(pick(first, '_gi'), '_gi is present');
    assert.equal(pick(second, '_gi'), pick(first, '_gi'), '_gi is identical across the pair');
    // gpia is redrawn per request, so it must differ.
    assert.notEqual(pick(second, 'gpia'), pick(first, 'gpia'), 'gpia is redrawn');
  } finally {
    for (const [k, v] of [['WA_FCM_PUSH', saved.push], ['WA_ANDROID_APK_MATERIAL', saved.mat]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});

test('integrity_payload keeps _ga.bi slashes bare while escaping every other value', () => {
  const authKeyRaw = crypto.randomBytes(32);
  // aid carries a slash on the wire, so the escaping of the ordinary fields is
  // exercised regardless of the random digests.
  const aid = 'VM60VU78/F6NzE1CSRYipwztp4PCM/2hlFoIdUZBb4g=';
  const blob = attestation.generateIntegrityPayload({
    authKeyRaw, material: material(), aid, serverNonce: 'ATbE74Q57yF6lIkJ5w6BK8vaZoMQS1TZjH'
  });
  // generateIntegrityPayload returns raw standard base64 (XMPP body, no percent).
  const raw = Buffer.from(blob, 'base64');
  const d   = crypto.createDecipheriv('aes-256-cbc', envelopeKey(authKeyRaw), raw.subarray(0, 16));
  const json = Buffer.concat([d.update(raw.subarray(16)), d.final()]).toString('utf8');

  // Ordinary values are escaped: aid's slash is written \/.
  assert.ok(json.includes('"aid":"VM60VU78\\/F6NzE1CSRYipwztp4PCM\\/2hlFoIdUZBb4g="'),
    'aid slashes are escaped');

  // _ga.bi keeps bare slashes: the bi value has no backslash before a slash.
  const bi = json.match(/"bi":"([^"]*)"/);
  assert.ok(bi, '_ga.bi is present');
  assert.ok(!bi[1].includes('\\/'), '_ga.bi has no escaped slashes');
});
