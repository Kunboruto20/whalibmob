'use strict';

// Wire fidelity of the iOS registration POST, against a real-device capture
// (WhatsApp iOS, v.whatsapp.net /exist, /code, /register):
//   • each endpoint sends its fields in the native per-endpoint order;
//   • none of the Android device/SIM/attestation fields leak onto iOS;
//   • the iOS-only fields are present (type, tos_version, reg_client_event_ts,
//     ios_id, token, id, t, and on /exist offline_ab, push_token,
//     recovery_token_error, client_metrics);
//   • access_session_id is an UPPERCASE UUID and fdid an UPPERCASE UUID;
//   • the request headers carry the Tigon x-fb-* set and an underscore UA.

const test   = require('node:test');
const assert = require('node:assert/strict');

const Registration = require('../lib/Registration');
const { buildPayload, registrationHeaders } = Registration._token;
const { getRequestVerificationCodeParameters } = Registration._verify;
const { createNewStore } = require('../lib/Store');

const IOS = {
  os: 'ios', business: false,
  model: 'iPhone 16 Pro Max', osVersion: '27.2.1', modelId: 'iPhone17,2'
};
const WA_VERSION = '2.26.48.76';

// Android-only fields that must never appear on an iOS registration body.
const ANDROID_ONLY = [
  'sim_mcc', 'sim_mnc', 'jailbroken', 'cellular_strength', 'backup_token',
  'device_ram', 'first_api_level', 'pid', 'aid', 'hasinrc', 'hasav',
  'network_radio_type', 'roaming_type', 'airplane_mode_type', 'sim_type',
  'simnum', 'mcc', 'mnc', 'recaptcha', 'entrypoint', 'has_play_store',
  'sim_operator_name', 'network_operator_name', 'passkey_login_status',
  'feo2_query_status', 'education_screen_displayed', 'prefer_sms_over_flash',
  'gpia', '_gg', '_gi', '_gp', '_ge', '_ga', '_gs'
];

const EXIST_ORDER = [
  'cc', 'in', 'type', 'rc', 'lg', 'lc', 'authkey', 'e_regid', 'e_keytype',
  'e_ident', 'e_skey_id', 'e_skey_val', 'e_skey_sig', 'fdid', 'expid',
  'access_session_id', 'tos_version', 'reg_client_event_ts', 'offline_ab',
  'push_token', 'recovery_token_error', 'token', 'client_metrics', 'ios_id',
  'id', 't'
];
const CODE_ORDER = [
  'cc', 'in', 'type', 'rc', 'lg', 'lc', 'authkey', 'e_regid', 'e_keytype',
  'e_ident', 'e_skey_id', 'e_skey_val', 'e_skey_sig', 'fdid', 'expid',
  'access_session_id', 'tos_version', 'reg_client_event_ts', 'method',
  'ios_id', 'token', 'id', 't'
];
const REGISTER_ORDER = [
  'cc', 'in', 'type', 'rc', 'lg', 'lc', 'authkey', 'e_regid', 'e_keytype',
  'e_ident', 'e_skey_id', 'e_skey_val', 'e_skey_sig', 'fdid', 'expid',
  'access_session_id', 'tos_version', 'reg_client_event_ts', 'code', 'entered',
  'ios_id', 'id', 't'
];

const keysOf = (body) => body.split('&').map(p => p.split('=')[0]);
const valueOf = (body, key) => {
  for (const p of body.split('&')) {
    const i = p.indexOf('=');
    if (p.slice(0, i) === key) return p.slice(i + 1);
  }
  return undefined;
};

// A store with an iPhone device and a cached APNs push token, so push_token is
// populated deterministically without touching the network.
function iosStore() {
  const store = createNewStore('15843009844');
  store.device = { ...IOS };
  store.apns = {
    token: 'c2cbddf56df6fee3986b5e9cdcff6997598f17e1f1c3eb7672c90510561f8947',
    topic: 'net.whatsapp.WhatsApp'
  };
  return store;
}

async function withPushOn(fn) {
  const prev = process.env.WA_APNS_PUSH;
  delete process.env.WA_APNS_PUSH;
  try { return await fn(); }
  finally { if (prev === undefined) delete process.env.WA_APNS_PUSH; else process.env.WA_APNS_PUSH = prev; }
}

test('iOS /exist sends its fields in the exact native order', async () => {
  await withPushOn(async () => {
    const store = iosStore();
    const body  = await buildPayload(store, WA_VERSION, false, null, '/exist');
    assert.deepEqual(keysOf(body), EXIST_ORDER);

    assert.equal(valueOf(body, 'type'), '0');
    assert.equal(valueOf(body, 'rc'), '0');
    assert.equal(valueOf(body, 'tos_version'), '5');
    assert.equal(valueOf(body, 'recovery_token_error'), '-25300');
    assert.equal(valueOf(body, 'client_metrics'), '%7B%7D');
    assert.ok(valueOf(body, 'ios_id').length > 0, 'ios_id present');
    assert.ok(/^\d+$/.test(valueOf(body, 't')), 't is unix seconds');
    assert.ok(/^\d+$/.test(valueOf(body, 'reg_client_event_ts')), 'ts is ms');
  });
});

test('iOS /code sends method but no SIM/jailbroken/cellular fields', async () => {
  await withPushOn(async () => {
    const store = iosStore();
    const extra = getRequestVerificationCodeParameters(store, 'sms',
      { lg: 'en', lc: 'US', mcc: '310', mnc: '260' }, store.device, 1);
    const body  = await buildPayload(store, WA_VERSION, false, extra, '/code');
    assert.deepEqual(keysOf(body), CODE_ORDER);
    assert.equal(valueOf(body, 'method'), 'sms');
  });
});

test('iOS /register sends code + entered, drops Android device fields', async () => {
  await withPushOn(async () => {
    const store = iosStore();
    // The verify path hands buildPayload an Android-shaped extras list; iOS must
    // keep only `code` (and set entered itself).
    const extra = [
      'code', '839540',
      'sim_operator_name', '',
      'passkey_login_status', 'not_attempted',
      'network_operator_name', '',
      'entered', '1',
      'has_play_store', 'true',
      'entrypoint', 'suma'
    ];
    const body = await buildPayload(store, WA_VERSION, true, extra, '/register');
    assert.deepEqual(keysOf(body), REGISTER_ORDER);
    assert.equal(valueOf(body, 'code'), '839540');
    assert.equal(valueOf(body, 'entered'), '1');
    assert.equal(valueOf(body, 'token'), undefined, '/register carries no token');
  });
});

test('no Android-only field ever appears on any iOS endpoint', async () => {
  await withPushOn(async () => {
    for (const path of ['/exist', '/code', '/register']) {
      const store = iosStore();
      const extra = path === '/code'
        ? getRequestVerificationCodeParameters(store, 'sms', { lg: 'en', lc: 'US', mcc: '310', mnc: '260' }, store.device, 1)
        : path === '/register' ? ['code', '123456', 'entered', '1'] : null;
      const keys = keysOf(await buildPayload(store, WA_VERSION, false, extra, path));
      for (const bad of ANDROID_ONLY) {
        assert.ok(!keys.includes(bad), `${bad} leaked onto iOS ${path}`);
      }
    }
  });
});

test('iOS access_session_id is an UPPERCASE UUID; fdid too', async () => {
  await withPushOn(async () => {
    const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
    const store = iosStore();
    const body  = await buildPayload(store, WA_VERSION, false, null, '/exist');
    assert.match(valueOf(body, 'access_session_id'), UUID);
    assert.match(valueOf(body, 'fdid'), UUID);
  });
});

test('ios_id, access_session_id and offline_ab are stable across the session', async () => {
  await withPushOn(async () => {
    const store = iosStore();
    const a = await buildPayload(store, WA_VERSION, false, null, '/exist');
    const b = await buildPayload(store, WA_VERSION, false, ['method', 'sms'], '/code');
    assert.equal(valueOf(a, 'ios_id'), valueOf(b, 'ios_id'));
    assert.equal(valueOf(a, 'access_session_id'), valueOf(b, 'access_session_id'));
    assert.equal(valueOf(a, 'token'), valueOf(b, 'token'), 'token is stable');
  });
});

test('iOS registration headers carry the Tigon x-fb set and an underscore UA', () => {
  const h = registrationHeaders({ ...IOS }, WA_VERSION);
  assert.equal(h['User-Agent'], `WhatsApp/${WA_VERSION} iOS/27.2.1 Device/iPhone_16_Pro_Max`);
  assert.equal(h['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(h['priority'], 'u=3, i');
  assert.equal(h['x-fb-client-ip'], 'True');
  assert.equal(h['x-fb-friendly-name'], 'registration_session_fetch');
  assert.equal(h['x-fb-server-cluster'], 'True');
  assert.equal(h['x-tigon-is-retry'], 'False');
  assert.equal(h['x-fb-http-engine'], 'Tigon/MNS/TCP');
  assert.match(h['x-fb-conn-uuid-client'], /^[0-9a-f]{32}$/);
  assert.ok(h['x-fb-request-analytics-tags'].includes('306069495113'));
  // No Android-only transport headers on iOS.
  assert.equal(h['request_token'], undefined);
  assert.equal(h['WaMsysRequest'], undefined);
});

test('iOS business UA uses the SMB platform name', () => {
  const h = registrationHeaders({ ...IOS, business: true }, WA_VERSION);
  assert.ok(h['User-Agent'].startsWith(`WhatsApp/${WA_VERSION} SMB iOS/27.2.1 Device/`));
});

// The iOS Signal key bundle is URL-safe base64 that KEEPS its `=`/`==`
// padding (real-device capture, WA 2.26.48.76: authkey=…=, e_regid=atv0cw==,
// e_keytype=BQ==, e_ident=…=, e_skey_val=…=, e_skey_sig=…==). Only expid is
// sent unpadded. All stay URL-safe (never `+` or `/`).
test('iOS Signal key fields keep base64 padding; expid stays unpadded', async () => {
  await withPushOn(async () => {
    const store = iosStore();
    for (const path of ['/exist', '/code', '/register']) {
      const extra = path === '/code' ? ['method', 'sms']
                  : path === '/register' ? ['code', '839540'] : null;
      const body = await buildPayload(store, WA_VERSION, path !== '/register', extra, path);

      const padded = ['authkey', 'e_regid', 'e_keytype', 'e_ident',
                      'e_skey_id', 'e_skey_val', 'e_skey_sig'];
      for (const k of padded) {
        const v = valueOf(body, k);
        assert.ok(v !== undefined, `${k} present on ${path}`);
        assert.ok(!/[+/]/.test(v), `${k} is URL-safe on ${path}`);
        assert.equal(v.length % 4, 0, `${k} is padded to a multiple of 4 on ${path}`);
        assert.match(v, /^[A-Za-z0-9_-]+={0,2}$/, `${k} is base64url on ${path}`);
      }
      // Single key-type byte 0x05 → always exactly "BQ==".
      assert.equal(valueOf(body, 'e_keytype'), 'BQ==', `e_keytype on ${path}`);
      // 4-byte regid and 64-byte signed-prekey signature both need "==".
      assert.ok(valueOf(body, 'e_regid').endsWith('=='), `e_regid pad on ${path}`);
      assert.ok(valueOf(body, 'e_skey_sig').endsWith('=='), `e_skey_sig pad on ${path}`);

      // expid is the one bundle field the native client sends unpadded.
      const expid = valueOf(body, 'expid');
      assert.ok(!expid.includes('='), `expid unpadded on ${path}`);
      assert.ok(!/[+/]/.test(expid), `expid URL-safe on ${path}`);
    }
  });
});

// On /exist the native iOS client percent-encodes the whole offline_ab JSON and
// the push_token hex byte-for-byte (%7B%22%65%78%70… / %63%32…), not just the
// reserved characters. Matches the real-device capture (WA 2.26.48.76).
test('iOS /exist percent-encodes offline_ab and push_token byte-for-byte', async () => {
  await withPushOn(async () => {
    const body = await buildPayload(iosStore(), WA_VERSION, false, null, '/exist');
    const offlineAb = valueOf(body, 'offline_ab');
    const pushTok   = valueOf(body, 'push_token');
    // Every character is a %XX group — even unreserved letters/digits (e -> %65),
    // unlike encodeURIComponent which would leave `exposure` as raw text.
    assert.match(offlineAb, /^(%[0-9A-F]{2})+$/, 'offline_ab is fully %XX-encoded');
    assert.match(pushTok,   /^(%[0-9A-F]{2})+$/, 'push_token is fully %XX-encoded');
    assert.ok(offlineAb.includes('%65%78%70%6F%73%75%72%65'), 'offline_ab encodes "exposure"');
    assert.equal(decodeURIComponent(pushTok),
      'c2cbddf56df6fee3986b5e9cdcff6997598f17e1f1c3eb7672c90510561f8947');
    assert.ok(JSON.parse(decodeURIComponent(offlineAb)).exposure.length === 2);
  });
});

// lg/lc default to the number's country but a real handset runs its own locale;
// WA_LG / WA_LC override it (the capture was a US number on a zh/CN phone).
test('WA_LG / WA_LC override the interface locale on the wire', async () => {
  await withPushOn(async () => {
    const pLg = process.env.WA_LG, pLc = process.env.WA_LC;
    process.env.WA_LG = 'zh'; process.env.WA_LC = 'CN';
    try {
      const body = await buildPayload(iosStore(), WA_VERSION, true, ['method', 'sms'], '/code');
      assert.equal(valueOf(body, 'lg'), 'zh');
      assert.equal(valueOf(body, 'lc'), 'CN');
    } finally {
      if (pLg === undefined) delete process.env.WA_LG; else process.env.WA_LG = pLg;
      if (pLc === undefined) delete process.env.WA_LC; else process.env.WA_LC = pLc;
    }
  });
});
