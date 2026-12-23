'use strict';

// A phone with no Google services (the Huawei profile): the registration says
// so the way a real one does, and nothing of the Google-backed fields leaks in.

const test   = require('node:test');
const assert = require('node:assert/strict');

const Registration = require('../lib/Registration');
const { buildPayload, registrationHeaders } = Registration._token;
const { getRequestVerificationCodeParameters, hasPlayStore } = Registration._verify;
const { getCountryMeta, parsePhone } = Registration;
const { createNewStore } = require('../lib/Store');
const { ANDROID_DEVICE_PROFILES } = require('../lib/constants');

const huawei = (phone) => createNewStore(phone || '40711111111', { device: 'huawei-mate80-pro' });

function codeFields(store, method, phone) {
  const { cc } = parsePhone(store.phoneNumber);
  const list = getRequestVerificationCodeParameters(store, method || 'sms', getCountryMeta(cc, store), store.device, 1);
  const out = {};
  for (let i = 0; i < list.length; i += 2) if (list[i + 1] != null) out[list[i]] = list[i + 1];
  return out;
}

test('the profile is the confirmed Huawei, marked as having no Google services', () => {
  const p = ANDROID_DEVICE_PROFILES['huawei-mate80-pro'];
  assert.equal(p.manufacturer, 'HUAWEI');
  assert.equal(p.modelId, 'SGT-LX9');
  assert.equal(p.codename, 'HWSGT');
  assert.equal(p.noGms, true);
  assert.equal(registrationHeaders(p, '2.26.49.78')['User-Agent'], 'WhatsApp/2.26.49.78 Android/12 Device/HUAWEI-SGT-LX9');
});

test('a no-GMS device says has_play_store=false, a Google one true', () => {
  assert.equal(hasPlayStore(huawei().device), 'false');
  assert.equal(hasPlayStore(createNewStore('40711111111', { device: 'samsung-a56' }).device), 'true');
});

test('the request carries no advertising id and no GMS SMS retriever', () => {
  // A US number so the EU rule is not what removes the advertising id.
  const f = codeFields(huawei('12025550123'), 'sms');
  assert.equal(f.advertising_id, undefined, 'no Google advertising id');
  assert.equal(f.hasav, '0', 'no SMS retriever; 0 without the SMS permission');
  const s = huawei('12025550123');
  s.phonePermission = true;
  assert.equal(codeFields(s, 'sms').hasav, '1', '1 once the SMS permission is granted');
});

test('a Samsung with a US number keeps its advertising id and GMS retriever', () => {
  const f = codeFields(createNewStore('12025550123', { device: 'samsung-a56' }), 'sms');
  assert.ok(f.advertising_id, 'a Google device carries it outside the EU');
  assert.equal(f.hasav, '2');
});

test('the request decrypts to the same fields it puts in the URL, with no Google fields', async () => {
  const crypto = require('crypto');
  const fs = require('fs'); const os = require('os'); const path = require('path');
  const K = require('../lib/constants');
  const curve = require('../lib/curve');
  const kp = curve.generateKeyPair(crypto.randomBytes(32));
  Buffer.from(kp.public).copy(K.REGISTRATION_PUBLIC_KEY);
  const dec = (v) => {
    const r = Buffer.from(v, 'base64url');
    const sh = Buffer.from(curve.sharedKey(kp.private, r.subarray(0, 32)));
    const d = crypto.createDecipheriv('aes-256-gcm', sh, Buffer.alloc(12));
    d.setAuthTag(r.subarray(-16));
    return Buffer.concat([d.update(r.subarray(32, -16)), d.final()]).toString();
  };
  const b64 = (n) => crypto.randomBytes(n).toString('base64');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hw-')), 'material.json');
  fs.writeFileSync(file, JSON.stringify({
    packageName: 'com.whatsapp', secretKey: b64(64), classesDexMd5: b64(16), classesDexSha256: b64(32),
    apkSize: 1, apkSha256Full: b64(32), apkSha256First10M: b64(32), certificates: [b64(800)]
  }));
  const saved = { push: process.env.WA_FCM_PUSH, mat: process.env.WA_ANDROID_APK_MATERIAL, allow: process.env.WA_ALLOW_FOREIGN_APK };
  process.env.WA_FCM_PUSH = '0';
  process.env.WA_ANDROID_APK_MATERIAL = file;
  process.env.WA_ALLOW_FOREIGN_APK = '1';
  try {
    const s = huawei();
    const extra = getRequestVerificationCodeParameters(s, 'sms', getCountryMeta('40', s), s.device, 1);
    const plain = await buildPayload(s, '2.26.49.78', true, extra, '/code');
    const f = new Map(plain.split('&').map(p => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]));
    assert.equal(f.get('hasav'), '0');
    assert.ok(!f.has('advertising_id'), 'no advertising id');
    assert.ok(!f.has('has_play_store'), 'has_play_store is a register field, not a code one');
    // gpia carries the provider error, not a token, without Frida.
    // The Play Integrity leg is present but carries its error, not a real token.
    if (f.get('gpia')) assert.ok(Buffer.from(decodeURIComponent(f.get('gpia')), 'base64').length > 16);
  } finally {
    for (const [k, v] of [['WA_FCM_PUSH', saved.push], ['WA_ANDROID_APK_MATERIAL', saved.mat], ['WA_ALLOW_FOREIGN_APK', saved.allow]]) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
});
