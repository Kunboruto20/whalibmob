'use strict';

// What the Android app puts in /v2/code and /v2/register, value by value: the
// shapes both real-device captures share, and the conditions under which the
// app sends a field at all.

const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs     = require('fs');
const os     = require('os');
const path   = require('path');
const https  = require('https');
const { EventEmitter } = require('events');

const Registration = require('../lib/Registration');
const { buildPayload } = Registration._token;
const { getRequestVerificationCodeParameters, buildEncBody, percentEncode, operatorName,
        codeEntryMethod, deviceAid, buildFunnelBody } = Registration._verify;
const { getCountryMeta, parsePhone } = Registration;
const { createNewStore, storeToJson, storeFromJson } = require('../lib/Store');
const { ANDROID_DEVICE_PROFILES } = require('../lib/constants');

const PHONE = '40711111111';
const newAndroid = (phone, opts) => createNewStore(phone || PHONE, { device: 'samsung-a56', ...opts });
const reload = (s) => storeFromJson(JSON.parse(JSON.stringify(storeToJson(s))));

function withEnv(vars, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  const restore = () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  };
  let out;
  try { out = fn(); } catch (err) { restore(); throw err; }
  return out && typeof out.then === 'function' ? out.finally(restore) : (restore(), out);
}

function params(store, method, meta) {
  const { cc } = parsePhone(store.phoneNumber);
  const list = getRequestVerificationCodeParameters(
    store, method, meta || getCountryMeta(cc, store), store.device, 1);
  const out = {};
  for (let i = 0; i < list.length; i += 2) if (list[i + 1] != null) out[list[i]] = list[i + 1];
  return out;
}

const fields = (body) => new Map(body.split('&').map(p => {
  const i = p.indexOf('=');
  return [p.slice(0, i), p.slice(i + 1)];
}));

// ─── identifiers ─────────────────────────────────────────────────────────────

test('id is 20 bytes on Android and stays 16 on iOS', () => {
  assert.equal(newAndroid().identityId.length, 20);
  assert.equal(createNewStore(PHONE, { device: 'iphone18promax' }).identityId.length, 16);
});

test('expid is a version 3 UUID on Android and a version 4 one on iOS', () => {
  for (let i = 0; i < 50; i++) {
    const a = newAndroid().deviceId;
    assert.equal(a.length, 16);
    assert.equal(a[6] >> 4, 3);
    assert.equal(a[8] >> 6, 2);
    assert.equal(createNewStore(PHONE, { device: 'iphone18promax' }).deviceId[6] >> 4, 4);
  }
});

test('the Android registration id uses the whole 31-bit range', () => {
  const ids = Array.from({ length: 200 }, () => newAndroid().registrationId);
  assert.ok(ids.every(n => Number.isInteger(n) && n >= 1 && n <= 2147483646));
  assert.ok(ids.filter(n => n > 0x3fff).length > 190, 'not the 14 bits it used to be');
  assert.ok(createNewStore(PHONE, { device: 'iphone18promax' }).registrationId <= 0x4000,
    'iOS is left as it was');
});

test('a session keeps its identifiers through a save, old or new', () => {
  const s = newAndroid();
  const r = reload(s);
  assert.deepEqual(r.identityId, s.identityId);
  assert.deepEqual(r.deviceId, s.deviceId);
  assert.equal(r.registrationId, s.registrationId);

  const old = storeToJson(s);
  old.identityId = Buffer.alloc(16, 7).toString('base64');
  old.registrationId = 42;
  delete old.codeAttempts; delete old.phonePermission; delete old.simOperator;
  const o = storeFromJson(old);
  assert.equal(o.identityId.length, 16);
  assert.equal(o.registrationId, 42);
  assert.equal(o.codeAttempts, 0);
});

test('percentEncode leaves the RFC 3986 unreserved set and nothing else', () => {
  assert.equal(percentEncode('AZaz09-._~'), 'AZaz09-._~');
  assert.equal(percentEncode('+/= ,&*\'()!'), '%2B%2F%3D%20%2C%26%2A%27%28%29%21');
  assert.equal(percentEncode(Buffer.from([0x81, 0x5e, 0x57, 0x2a, 0x00])), '%81%5EW%2A%00');
});

test('aid is escaped in the request and stays plain for the login payload', () => {
  let plus = 0;
  for (let i = 0; i < 60; i++) {
    const s = newAndroid();
    const wire = params(s, 'sms').aid;
    assert.match(wire, /^(?:[A-Za-z0-9]|%2B|%2F|%3D)+$/);
    assert.match(wire, /%3D$/);
    assert.equal(new URLSearchParams('aid=' + wire).get('aid'), deviceAid(s));
    if (wire.includes('%2B')) plus++;
  }
  assert.ok(plus > 0, 'a + was seen, which a form reader turns into a space when it is bare');
});

test('id and access_session_id reach the body in the captured shapes', () => withEnv({ WA_FCM_PUSH: '0' }, async () => {
  const s = newAndroid();
  const f = fields(await buildPayload(s, '2.26.49.78', false, null, '/code'));
  assert.equal(f.get('id'), percentEncode(s.identityId));
  const session = Buffer.from(f.get('access_session_id'), 'base64url');
  assert.equal(session.length, 16);
  assert.equal(session[6] >> 4, 4);
  assert.equal(session[8] >> 6, 2);
  assert.equal(Buffer.from(f.get('e_regid'), 'base64url').readUInt32BE(0), s.registrationId);
  assert.equal(fields(buildFunnelBody(s, 'a', 'b', 'c')).get('id'), f.get('id'));
}));

// ─── what the phone says about itself ────────────────────────────────────────

test('no Samsung profile capitalises Build.MANUFACTURER', () => {
  const samsung = Object.values(ANDROID_DEVICE_PROFILES).filter(p => /^SM-/.test(p.modelId));
  assert.ok(samsung.length > 10);
  for (const p of samsung) assert.equal(p.manufacturer, 'samsung', p.modelId);
});

test('device_ram takes the decimal mark of the phone\'s own language', () => {
  assert.equal(params(newAndroid('40711111111'), 'sms').device_ram, '7%2C25');
  assert.equal(params(newAndroid('79001111111'), 'sms').device_ram, '7%2C25');
  assert.equal(params(newAndroid('12025550123'), 'sms').device_ram, '7.25');
  assert.equal(params(newAndroid('447700900123'), 'sms').device_ram, '7.25');
});

test('simnum and mistyped agree on the phone permission', () => {
  const sms = params(newAndroid(), 'sms');
  assert.deepEqual([sms.simnum, sms.mistyped, sms.call_log_permission], ['0', '7', 'false']);

  // A flash call needs the permission, and it stays granted afterwards.
  const s = newAndroid();
  const flash = params(s, 'flash');
  assert.deepEqual([flash.simnum, flash.mistyped, flash.call_log_permission], ['1', '0', 'true']);
  s.phonePermission = true;
  const later = params(reload(s), 'sms');
  assert.deepEqual([later.simnum, later.mistyped, later.call_log_permission], ['1', '0', 'true']);
});

test('client_metrics carries a SIM key for voice and flash only', () => {
  const m = (method) => Object.keys(JSON.parse(decodeURIComponent(params(newAndroid(), method).client_metrics)));
  const base = ['attempts', 'app_campaign_download_source'];
  assert.deepEqual(m('sms'), base);
  assert.deepEqual(m('wa_old'), base);
  assert.deepEqual(m('voice'), [...base, 'is_sim_absent']);
  assert.deepEqual(m('flash'), [...base, 'is_sim_number']);
});

test('hasav goes with an SMS request and no other', () => {
  assert.equal(params(newAndroid(), 'sms').hasav, '2');
  for (const m of ['voice', 'flash', 'wa_old', 'email_otp']) {
    assert.equal(params(newAndroid(), m).hasav, undefined, m);
  }
});

test('advertising_id is left out for the EU, tos_version outside its experiment', () => {
  for (const phone of ['40711111111', '4915112345678', '33612345678']) {
    assert.equal(params(newAndroid(phone), 'sms').advertising_id, undefined, phone);
  }
  const us = newAndroid('12025550123');
  assert.equal(params(us, 'sms').advertising_id, us.advertisingId);
  assert.equal(params(us, 'sms').tos_version, undefined);
  assert.equal(params(newAndroid('5511999999999'), 'sms').tos_version, '5');
});

test('a phone with no earlier account sends no entrypoint', () => {
  assert.equal(params(newAndroid(), 'sms').entrypoint, undefined);
});

test('the MNC is three digits in every country of the table', () => {
  for (const phone of ['79001111111', '4915112345678', '40711111111', '12025550123', '5215512345678']) {
    const p = params(newAndroid(phone), 'sms');
    assert.match(p.mnc, /^\d{3}$/, phone);
    assert.equal(p.sim_mnc, p.mnc);
  }
  assert.equal(params(newAndroid('79001111111'), 'sms').mnc, '001');
});

test('the operator name belongs to the operator the codes name', () => withEnv(
  { WA_SIM_OPERATOR: undefined, WA_SIM_MCC: undefined, WA_SIM_MNC: undefined }, () => {
    const name = (s) => operatorName(s, getCountryMeta(parsePhone(s.phoneNumber).cc, s));
    assert.equal(name(newAndroid()), 'Orange');
    assert.equal(name(newAndroid('40711111111', { simMnc: '77' })), '', 'an unknown one is not made up');
    assert.equal(name(reload(newAndroid('40711111111', { simMnc: '01', simOperator: 'Vodafone RO' }))), 'Vodafone RO');
    assert.equal(operatorName({ simOperator: 'x' }, { mcc: '000', mnc: '000' }), '', 'no SIM, no name');
  }));

test('entered says how the code came in, on Android', () => {
  const a = { os: 'android' };
  for (const m of ['sms', 'flash', '', undefined]) assert.equal(codeEntryMethod(a, m), '2', String(m));
  for (const m of ['voice', 'email_otp', 'wa_old']) assert.equal(codeEntryMethod(a, m), '1', m);
  assert.equal(codeEntryMethod({ os: 'ios' }, 'sms'), '1');
});

test('ENC loses its padding on Android and keeps it escaped on iOS', () => {
  assert.equal(buildEncBody('ab_-==', { os: 'android' }), 'ENC=ab_-');
  assert.equal(buildEncBody('ab_-==', { os: 'ios' }), 'ENC=ab_-%3D%3D');
});

test('the Business certificate has no padding on Android', () => {
  const { buildVerifiedNameCertificate } = Registration._token;
  const s = newAndroid();
  assert.match(buildVerifiedNameCertificate(s, { os: 'android', business: true }), /^[A-Za-z0-9_-]+$/);
  assert.equal(buildVerifiedNameCertificate(s, { os: 'ios', business: true }).length % 4, 0, 'iOS keeps it');
  assert.equal(buildVerifiedNameCertificate(s, { os: 'android' }), null);
});

// ─── the requests as they are posted ─────────────────────────────────────────

test('/code and /register go out with the captured fields, once in the URL and once in ENC', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'reg-')), 'material.json');
  const b64 = (n) => crypto.randomBytes(n).toString('base64');
  fs.writeFileSync(file, JSON.stringify({
    packageName: 'com.whatsapp', secretKey: b64(64), classesDexMd5: b64(16), classesDexSha256: b64(32),
    apkSize: 1, apkSha256Full: b64(32), apkSha256First10M: b64(32), certificates: [b64(800)]
  }));
  const posts = [];
  const realRequest = https.request;
  https.request = (opts, cb) => {
    const req = new EventEmitter();
    req.setTimeout = () => req; req.destroy = () => {};
    req.write = (b) => posts.push({ path: opts.path, headers: opts.headers, body: b.toString() });
    req.end = () => setImmediate(() => {
      const res = new EventEmitter();
      res.statusCode = 200; res.headers = {};
      cb(res);
      res.emit('data', Buffer.from(/\/v2\/code/.test(opts.path)
        ? '{"status":"sent","length":6}' : '{"status":"ok","login":"' + PHONE + '"}'));
      res.emit('end');
    });
    return req;
  };
  try {
    await withEnv({ WA_ANDROID_APK_MATERIAL: file, WA_ALLOW_FOREIGN_APK: '1', WA_FCM_PUSH: '0',
      WA_REG_PACING: '0', WA_VERSION: '2.26.49.78', WA_FRIDA_HOST: undefined, SOCKS_PROXY: undefined,
      TOR_PROXY: undefined }, async () => {
      const store = newAndroid();
      await Registration.requestSmsCode(store, 'sms');
      await Registration.requestSmsCode(store, 'voice');
      const again = reload(store);
      again.codeMethod = 'sms';
      await Registration.verifyCode(again, '123456');
    });
  } finally { https.request = realRequest; }

  const [first, second] = posts.filter(p => p.path.startsWith('/v2/code?'));
  const register = posts.find(p => p.path.startsWith('/v2/register?'));
  const f = fields(first.path.split('?')[1]);
  const g = fields(register.path.split('?')[1]);

  for (const p of posts) assert.match(p.body, /^ENC=[A-Za-z0-9_-]+$/);
  assert.equal(first.headers['User-Agent'], 'WhatsApp/2.26.49.78 Android/17 Device/samsung-SM-A566B');
  // pub(32) + the query itself + tag(16)
  assert.equal(Buffer.from(first.body.slice(4), 'base64url').length,
    48 + Buffer.byteLength(first.path.split('?')[1]));

  const attempts = (m) => JSON.parse(decodeURIComponent(m.get('client_metrics'))).attempts;
  assert.equal(attempts(f), 1);
  assert.equal(attempts(fields(second.path.split('?')[1])), 2, 'the counter runs over the install');
  assert.equal(attempts(g), 0);

  assert.equal(g.get('entered'), '2');
  assert.equal(g.get('sim_operator_name'), 'Orange');
  assert.equal(g.get('network_operator_name'), 'Orange');
  assert.ok(!g.has('entrypoint'));
  for (const k of ['id', 'backup_token', 'aid', 'expid', 'access_session_id', 'fdid', 'e_regid',
    'authkey', 'device_ram', 'simnum', 'mistyped', 'cellular_strength', 'mnc', 'sim_mnc', '_ga', 'pid']) {
    assert.equal(g.get(k), f.get(k), k + ' is the same in both');
  }
  for (const v of [...f.values(), ...g.values()]) {
    assert.match(v, /^(?:[A-Za-z0-9\-._~*!'()]|%[0-9A-F]{2})*$/, 'every value is escaped: ' + v.slice(0, 40));
  }
});

test('two accounts with registration ids at the top of the range can write to each other', async () => {
  const { SignalProtocol } = require('../lib/signal/SignalProtocol');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'regid-'));
  const open = (phone, registrationId) => {
    const s = newAndroid(phone);
    s.registrationId = registrationId;
    return { s, jid: phone + '@s.whatsapp.net',
      proto: SignalProtocol.fromStore(s, path.join(dir, phone + '.json'), path.join(dir, phone + '.sk.json')) };
  };
  const a = open('40711111111', 2147483646);
  const b = open('40722222222', 2065390071);
  try {
    await a.proto.buildSessionFromBundle(b.jid, {
      registrationId: b.s.registrationId,
      identityKey:    b.s.identityKeyPair.public,
      signedPreKey:   { keyId: b.s.signedPreKey.id, publicKey: b.s.signedPreKey.public, signature: b.s.signedPreKey.signature }
    });
    const hello = await a.proto.encrypt(b.jid, Buffer.from('salut'));
    assert.equal(Buffer.from(await b.proto.decrypt(a.jid, hello.type, hello.ciphertext)).toString(), 'salut');
    const back = await b.proto.encrypt(a.jid, Buffer.from('salut si tie'));
    assert.equal(Buffer.from(await a.proto.decrypt(b.jid, back.type, back.ciphertext)).toString(), 'salut si tie');
  } finally {
    for (const x of [a, b]) { x.proto.store.detach(); x.proto.senderKeyStore.detach(); }
  }
});
