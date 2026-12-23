'use strict';

// Wire fidelity of the registration funnel logs against a real-device capture
// (WhatsApp iOS 2.26.48.76, POST /v2/client_log and /v2/pre_pn_client_log):
//   • /client_log carries the full registration identity (cc, in, type, rc,
//     locale, the padded Signal key bundle, fdid, expid, access_session_id,
//     tos_version, reg_client_event_ts), then the screen triple + event_name,
//     then trace_id_int, is_foldable_device, access_funnel_type and t;
//   • /pre_pn_client_log carries lg, lc, rc, expid, fdid, access_session_id,
//     reg_client_event_ts, device_country, event_name, the screen triple and
//     access_funnel_type (no cc/in, no bundle);
//   • neither log sends the `id` field (that is /exist|/code|/register-only);
//   • the Signal bundle on iOS keeps its base64 padding.

const test   = require('node:test');
const assert = require('node:assert/strict');

const Registration = require('../lib/Registration');
const { buildFunnelBody, buildPrePnFunnelBody } = Registration._verify;
const { createNewStore } = require('../lib/Store');

const IOS = { os: 'ios', business: false, model: 'iPhone 7', osVersion: '15.8.8', uaModel: 'iPhone_7' };

function iosStore() {
  const store = createNewStore('15843009844');
  store.device = { ...IOS };
  return store;
}

const keysOf  = (body) => body.split('&').map(p => p.split('=')[0]);
const valueOf = (body, key) => {
  for (const p of body.split('&')) {
    const i = p.indexOf('=');
    if (p.slice(0, i) === key) return p.slice(i + 1);
  }
  return undefined;
};

// Field order as seen on the wire (no ab_key yet: present only after an ABProp
// pull, which the library does not perform).
const CLIENT_LOG_ORDER = [
  'cc', 'in', 'type', 'rc', 'lg', 'lc', 'authkey', 'e_regid', 'e_keytype',
  'e_ident', 'e_skey_id', 'e_skey_val', 'e_skey_sig', 'fdid', 'expid',
  'access_session_id', 'tos_version', 'reg_client_event_ts', 'current_screen',
  'previous_screen', 'action_taken', 'event_name', 'trace_id_int',
  'is_foldable_device', 'access_funnel_type', 't'
];
const PRE_PN_ORDER = [
  'lg', 'lc', 'rc', 'expid', 'fdid', 'access_session_id', 'reg_client_event_ts',
  'device_country', 'event_name', 'current_screen', 'previous_screen',
  'action_taken', 'access_funnel_type'
];

test('iOS /client_log funnel body matches the native field order', () => {
  const store = iosStore();
  const body  = buildFunnelBody(store, 'verify_sms', 'view', 'verify_sms_landing');
  assert.deepEqual(keysOf(body), CLIENT_LOG_ORDER);

  assert.equal(valueOf(body, 'type'), '0');
  assert.equal(valueOf(body, 'rc'), '0');
  assert.equal(valueOf(body, 'tos_version'), '5');
  assert.equal(valueOf(body, 'is_foldable_device'), '0');
  assert.equal(valueOf(body, 'access_funnel_type'), 'wa');
  assert.equal(valueOf(body, 'event_name'), 'verify_sms_landing');
  assert.ok(/^-?\d+$/.test(valueOf(body, 'trace_id_int')), 'trace_id_int is an integer');
  assert.ok(/^\d+$/.test(valueOf(body, 't')), 't is unix seconds');
  assert.ok(/^\d+$/.test(valueOf(body, 'reg_client_event_ts')), 'ts is ms');
  // No /exist|/code|/register-only id on a funnel log.
  assert.equal(valueOf(body, 'id'), undefined);
  // Signal bundle keeps base64 padding on iOS.
  assert.ok(valueOf(body, 'authkey').endsWith('='), 'authkey padded');
  assert.equal(valueOf(body, 'e_keytype'), 'BQ==');
});

test('iOS /pre_pn_client_log funnel body matches the native field order', () => {
  const store = iosStore();
  const body  = buildPrePnFunnelBody(store, 'view', 'enter_number_landing',
    'enter_number', 'eula_screen');
  assert.deepEqual(keysOf(body), PRE_PN_ORDER);

  assert.equal(valueOf(body, 'rc'), '0');
  assert.equal(valueOf(body, 'access_funnel_type'), 'wa');
  assert.equal(valueOf(body, 'event_name'), 'enter_number_landing');
  assert.equal(valueOf(body, 'current_screen'), 'enter_number');
  assert.equal(valueOf(body, 'previous_screen'), 'eula_screen');
  assert.ok(valueOf(body, 'device_country').length > 0, 'device_country present');
  // No number identity, no bundle, no id before the number is entered.
  for (const k of ['cc', 'in', 'authkey', 'e_ident', 'id', 'type', 'tos_version']) {
    assert.equal(valueOf(body, k), undefined, `${k} absent on pre_pn`);
  }
});

test('ab_key is appended in the native slot once present', () => {
  const store = iosStore();
  store._abKey = 'igN,am9,Mj,53Q,dO';
  const cl = keysOf(buildFunnelBody(store, 'verify_sms', 'view', 'verify_sms_landing'));
  // client_log tail: … trace_id_int, is_foldable_device, ab_key, access_funnel_type, t
  assert.deepEqual(cl.slice(-4), ['is_foldable_device', 'ab_key', 'access_funnel_type', 't']);

  const pp = keysOf(buildPrePnFunnelBody(store, 'view', 'enter_number_landing',
    'enter_number', 'eula_screen'));
  // pre_pn: … action_taken, ab_key, access_funnel_type
  assert.deepEqual(pp.slice(-3), ['action_taken', 'ab_key', 'access_funnel_type']);
});

// The native client sends tos_version on the funnel events fired before
// <success>, but drops it from the post-success completion events
// (account_verification_complete / account_registration_complete).
test('funnel drops tos_version on post-success completion events', () => {
  const store = iosStore();
  const pre  = buildFunnelBody(store, 'verify_sms', 'view', 'verify_sms_landing');
  const post = buildFunnelBody(store, 'verify_sms', 'unknown', 'account_verification_complete');
  assert.equal(valueOf(pre, 'tos_version'), '5');
  assert.equal(valueOf(post, 'tos_version'), undefined);
  // Everything else stays; only tos_version differs between the two.
  assert.ok(keysOf(post).includes('access_session_id'));
  assert.ok(keysOf(post).includes('trace_id_int'));
});

// The enriched funnel is iOS-only. Android carries the identifiers of the
// install and none of the Signal bundle, tos_version, trace_id_int or
// access_funnel_type; before the number is entered it has no `id` either.
test('Android funnel carries the install identifiers and no iOS enrichment', () => {
  const store = createNewStore('15843009844');
  store.device = { os: 'android', business: false, model: 'Galaxy A16', osVersion: '14' };

  const cl = keysOf(buildFunnelBody(store, 'enter_number', 'exist_check', 'exist_attempt'));
  assert.deepEqual(cl, ['cc', 'in', 'lg', 'lc', 'expid', 'fdid', 'id',
    'backup_token', 'access_session_id', 'advertising_id',
    'current_screen', 'previous_screen', 'action_taken', 'event_name']);

  const pp = keysOf(buildPrePnFunnelBody(store, 'session_start', 'registration_session_start'));
  assert.deepEqual(pp, ['lg', 'lc', 'expid', 'fdid', 'access_session_id',
    'current_screen', 'previous_screen', 'action_taken', 'event_name']);

  // None of the iOS-only fields leak onto Android.
  for (const k of ['authkey', 'e_ident', 'type', 'rc', 'tos_version', 'trace_id_int',
                   'is_foldable_device', 'access_funnel_type', 't']) {
    assert.ok(!cl.includes(k), `${k} absent on Android client_log`);
  }
});
