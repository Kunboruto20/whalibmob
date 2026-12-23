'use strict';

// The Android app describes its phone from /v2/exist to the login: which fields
// /exist carries, how the headers are written, which locale the funnel logs
// speak, and what the first login says about the handset.

const test   = require('node:test');
const assert = require('node:assert/strict');
const http   = require('http');

const Registration = require('../lib/Registration');
const { buildPayload, registrationHeaders } = Registration._token;
const { getExistDeviceParameters, getRegisterDeviceParameters, requestHeaders,
        buildFunnelBody, buildPrePnFunnelBody } = Registration._verify;
const { getCountryMeta } = Registration;
const { createNewStore, storeToJson, storeFromJson } = require('../lib/Store');
const { loginPhone } = require('../lib/noise');
const { ANDROID_DEVICE_PROFILES, IOS_DEVICE_PROFILES } = require('../lib/constants');

const PHONE  = '40711111111';
const create = (device, phone, opts) => createNewStore(phone || PHONE, { device: device || 'samsung-a56', ...opts });
const reload = (s) => storeFromJson(JSON.parse(JSON.stringify(storeToJson(s))));
const fields = (body) => new Map(body.split('&').map(p => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]));
const pairs  = (list) => { const o = {}; for (let i = 0; i < list.length; i += 2) o[list[i]] = list[i + 1]; return o; };

async function body(store, path) {
  const saved = [process.env.WA_FCM_PUSH, process.env.WA_APNS_PUSH];
  process.env.WA_FCM_PUSH = '0'; process.env.WA_APNS_PUSH = '0';
  try { return await buildPayload(store, '2.26.49.78', false, null, path); }
  finally {
    ['WA_FCM_PUSH', 'WA_APNS_PUSH'].forEach((k, i) => {
      if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i];
    });
  }
}

// ─── /exist ──────────────────────────────────────────────────────────────────

test('/exist describes the phone with the values /code will repeat', async () => {
  const s = create();
  const f = fields(await body(s, '/exist'));
  const code = pairs(Registration._verify.getRequestVerificationCodeParameters(s, 'sms', getCountryMeta('40', s), s.device, 1));
  for (const k of ['backup_token', 'sim_mcc', 'sim_mnc', 'mcc', 'mnc', 'device_ram', 'db', 'network_radio_type',
    'pid', 'cellular_strength', 'hasinrc', 'aid', 'roaming_type', 'airplane_mode_type', 'recaptcha']) {
    assert.ok(f.has(k), k + ' is there');
    assert.equal(f.get(k), code[k], k);
  }
  assert.equal(f.get('sim_state'), '5');
  assert.equal(f.get('read_phone_permission_granted'), '0');
  assert.equal(f.get('sim_operator_name'), 'Orange');
  assert.equal(f.get('feo2_query_status'), 'did_not_query');
  assert.deepEqual(JSON.parse(decodeURIComponent(f.get('client_metrics'))),
    { attempts: 1, app_campaign_download_source: 'google-play|unknown', was_activated_from_stub: false });
});

test('/exist leaves out what the app sends on /code and /register only', async () => {
  const f = fields(await body(create(), '/exist'));
  for (const k of ['simnum', 'sim_type', 'mistyped', 'method', 'reason', 'hasav', 'token', 'code', 'entered',
    'education_screen_displayed', 'prefer_sms_over_flash', 'passkey_login_status', 'tos_version', 'entrypoint']) {
    assert.ok(!f.has(k), k);
  }
});

test('/exist without a SIM says so everywhere', () => {
  const s = create();
  const p = pairs(getExistDeviceParameters(s, { lg: 'en', lc: 'US', mcc: '000', mnc: '000' }, s.device));
  assert.deepEqual([p.sim_state, p.sim_mcc, p.sim_mnc, p.sim_operator_name, p.cellular_strength], ['1', '000', '000', '', '5']);
});

test('no field is sent twice, on any endpoint', async () => {
  for (const path of ['/exist', '/code', '/register']) {
    const keys = (await body(create(), path)).split('&').map(p => p.split('=')[0]);
    assert.equal(new Set(keys).size, keys.length, path);
  }
});

test('an iOS /exist gains nothing', () => {
  const s = create('iphone18promax');
  assert.deepEqual(getExistDeviceParameters(s, getCountryMeta('40'), s.device), []);
});

test('/register carries first_api_level, and tos_version where the experiment runs', () => {
  const ro = create();
  const a  = pairs(getRegisterDeviceParameters(ro, getCountryMeta('40'), ro.device));
  assert.equal(a.first_api_level, '35');
  assert.equal(a.tos_version, undefined);
  const br = create('samsung-a56', '5511999999999');
  assert.equal(pairs(getRegisterDeviceParameters(br, getCountryMeta('55'), br.device)).tos_version, '5');
});

// ─── headers ─────────────────────────────────────────────────────────────────

test('the Android User-Agent has no space inside a model', () => {
  for (const [key, p] of Object.entries(ANDROID_DEVICE_PROFILES)) {
    const ua = registrationHeaders(p, '2.26.49.78')['User-Agent'];
    assert.match(ua, /^WhatsApp\/[\d.]+ Android\/\d+ Device\/[\w.,()-]+$/, key);
  }
  assert.match(registrationHeaders(ANDROID_DEVICE_PROFILES.pixel9pro, '1')['User-Agent'], /Device\/Google-Pixel_9_Pro$/);
});

test('Android headers reach the wire in the captured order', async () => {
  const { device } = create();
  let seen;
  const server = http.createServer((req, res) => {
    seen = req.rawHeaders.filter((_, i) => i % 2 === 0);
    res.end();
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const send = (auth) => new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: server.address().port, method: 'POST',
      headers: requestHeaders(device, registrationHeaders(device, '1'), 3, 'v.whatsapp.net', auth) },
      res => { res.resume(); res.on('end', () => resolve(seen)); });
    req.on('error', reject);
    req.end('abc');
  });
  try {
    assert.deepEqual(await send(), ['User-Agent', 'WaMsysRequest', 'request_token', 'Content-Type',
      'Content-Length', 'Host', 'Connection', 'Accept-Encoding']);
    assert.deepEqual((await send('x')).slice(0, 4), ['User-Agent', 'WaMsysRequest', 'Authorization', 'request_token']);
  } finally { server.close(); }
});

test('iOS headers keep the order they had', () => {
  const { device } = create('iphone18promax');
  const base = registrationHeaders(device, '1');
  assert.deepEqual(Object.keys(requestHeaders(device, base, 3, 'v.whatsapp.net', 'x')),
    [...Object.keys(base), 'Content-Length', 'Authorization']);
});

// ─── funnel logs ─────────────────────────────────────────────────────────────

test('the funnel logs speak the language of the registration', () => {
  for (const [phone, lg, lc] of [[PHONE, 'ro', 'RO'], ['79001111111', 'ru', 'RU'], ['12025550123', 'en', 'US']]) {
    const s = create('samsung-a56', phone);
    for (const f of [fields(buildFunnelBody(s, 'a', 'b', 'c')), fields(buildPrePnFunnelBody(s, 'a', 'b'))]) {
      assert.deepEqual([f.get('lg'), f.get('lc')], [lg, lc]);
      assert.equal(f.get('access_session_id'), s._accessSessionId);
    }
  }
  assert.ok(!fields(buildFunnelBody(create(), 'a', 'b', 'c')).has('advertising_id'), 'not for an EU number');
  assert.ok(!fields(buildPrePnFunnelBody(create(), 'a', 'b')).has('id'), 'no number, no id');
});

// ─── the login ───────────────────────────────────────────────────────────────

test('a new Android session logs in under its internal name and full build', () => {
  const s = create();
  const p = loginPhone(s);
  assert.equal(p.device, 'a56x');
  assert.match(p.osBuildNumber, /^CP2A\.260605\.016\.A566BXXU[1-9]CZ[I-L][1-9]$/);
  assert.equal(p.phoneId, s.fdid.toLowerCase());
  assert.deepEqual([p.mcc, p.mnc, p.lg, p.lc], ['226', '010', 'ro', 'RO']);
  assert.deepEqual(loginPhone(reload(s)), p, 'the same after a restart');

  const pixel = loginPhone(create('pixel9pro'));
  assert.deepEqual([pixel.device, pixel.osBuildNumber], ['caiman', ANDROID_DEVICE_PROFILES.pixel9pro.osBuildNumber]);
});

test('the login names the SIM registration named, in three digits', () => {
  assert.equal(loginPhone(create('samsung-a56', '79001111111')).mnc, '001');
  assert.equal(loginPhone(create('samsung-a56', PHONE, { simMnc: '05' })).mnc, '005');
});

test('the firmware in _gi is the one the login announces', () => {
  const s = create();
  const { did } = Registration._verify.getInstallIdentity(s, s.device, 'com.whatsapp');
  assert.equal(loginPhone(s).osBuildNumber, did);
});

test('an Android session made before this logs in exactly as it did', () => {
  const old = storeToJson(create());
  delete old.device.codename; delete old.device.osBuildIncremental;
  const s = storeFromJson(old);
  assert.deepEqual(loginPhone(s), { mcc: '226', mnc: '010', lg: 'ro', lc: 'RO',
    device: 'Samsung Galaxy A56 5G', osBuildNumber: 'CP2A.260605.016', phoneId: s.fdid.toUpperCase() });
});

test('every iPhone logs in exactly as it did', () => {
  for (const [key, d] of Object.entries(IOS_DEVICE_PROFILES)) {
    const s = create(key, '79001111111');
    assert.deepEqual(loginPhone(s), { mcc: '250', mnc: '01', lg: 'ru', lc: 'RU',
      device: d.model, osBuildNumber: d.osBuildNumber, phoneId: s.fdid.toUpperCase() }, key);
    assert.equal(s.device.osBuildIncremental, undefined);
  }
});

test('creating a session never writes into the shared profile', () => {
  create('samsung-a56');
  assert.equal(ANDROID_DEVICE_PROFILES['samsung-a56'].osBuildIncremental, undefined);
  const mine = { os: 'android', model: 'X', manufacturer: 'samsung', modelId: 'SM-S936B', osVersion: '17',
    osBuildNumber: 'B', ram: '11', osBuildIncremental: 'S936BXXU1AZK1' };
  assert.equal(create(mine).device.osBuildIncremental, 'S936BXXU1AZK1', 'a stated firmware stands');
});
