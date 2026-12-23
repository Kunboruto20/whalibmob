'use strict';

// The 2025-2026 handsets, what each puts on the wire, and the docs that list them.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');

const Registration = require('../lib/Registration');
const { IOS_DEVICE_PROFILES, ANDROID_DEVICE_PROFILES } = require('../lib/constants');
const { getDeviceConfig } = require('../lib/DeviceConfig');
const { createNewStore }  = require('../lib/Store');
const { getRequestVerificationCodeParameters } = Registration._verify;

const norm = (s) => s.toLowerCase().replace(/[\s_-]/g, '');

function pick(os, key) {
  const names = ['WA_OS', 'WA_DEVICE', 'WA_DEVICE_RAM', 'WA_DEVICE_FIRST_API_LEVEL', 'WA_BUSINESS'];
  const saved = names.map(n => process.env[n]);
  try {
    for (const n of names) delete process.env[n];
    process.env.WA_OS = os;
    process.env.WA_DEVICE = key;
    return getDeviceConfig();
  } finally {
    names.forEach((n, i) => { if (saved[i] === undefined) delete process.env[n]; else process.env[n] = saved[i]; });
  }
}

const IOS = [
  ['iphone_duo',        'iPhone Duo',        'iPhone19,4'],
  ['iphone_18_pro_max', 'iPhone 18 Pro Max', 'iPhone19,7'],
  ['iphone_18_pro',     'iPhone 18 Pro',     'iPhone19,2'],
  ['iphone_17_pro_max', 'iPhone 17 Pro Max', 'iPhone18,2'],
  ['iphone_17_pro',     'iPhone 17 Pro',     'iPhone18,1'],
  ['iphone_17',         'iPhone 17',         'iPhone18,3'],
  ['iphone_17e',        'iPhone 17e',        'iPhone18,5'],
  ['iphone_air',        'iPhone Air',        'iPhone18,4']
];

const ANDROID = [
  ['samsung_s26_ultra', 'SM-S948B',     'CP2A.260605.016',    '10.83', '36'],
  ['samsung_s26',       'SM-S942B',     'CP2A.260605.016',    '11.36', '36'],
  ['samsung_a57',       'SM-A576B',     'CP2A.260605.016',    '7.26',  '36'],
  ['samsung_a56',       'SM-A566B',     'CP2A.260605.016',    '7.25',  '35'],
  ['samsung_a36',       'SM-A366B',     'CP2A.260605.016',    '7.18',  '35'],
  ['samsung_a17_5g',    'SM-A176B',     'CP2A.260605.016',    '7.29',  '35'],
  ['pixel_11_pro',      'Pixel 11 Pro', 'CP4A.261205.008.B2', '15.29', '37'],
  ['pixel_10_pro',      'Pixel 10 Pro', 'CP4A.261205.008.B3', '15.21', '36'],
  ['pixel_9_pro',       'Pixel 9 Pro',  'CP4A.261205.008.B2', '15.19', '34']
];

test('each new iPhone resolves and announces itself in the User-Agent', () => {
  for (const [key, model, modelId] of IOS) {
    const d = pick('ios', key);
    assert.equal(d.model, model, key);
    assert.equal(d.modelId, modelId, key);
    assert.equal(d.osVersion + ' ' + d.osBuildNumber, '27.3 24C69', key);
    const ua = Registration._token.registrationHeaders(d, '2.26.49.75')['User-Agent'];
    assert.equal(ua, 'WhatsApp/2.26.49.75 iOS/27.3 Device/' + model.replace(/ /g, '_'));
  }
});

test('each new Android phone sends its own model, memory and shipped SDK', () => {
  const store = createNewStore('40711111111');
  for (const [key, modelId, build, ram, sdk] of ANDROID) {
    const d = pick('android', key);
    assert.equal(d.modelId, modelId, key);
    assert.equal(d.osBuildNumber, build, key);
    const flat = getRequestVerificationCodeParameters(store, 'sms', { mcc: '226', mnc: '010' }, d, 1);
    const at = (name) => flat[flat.indexOf(name) + 1];
    assert.equal(at('device_ram'), ram, key);
    assert.equal(at('first_api_level'), sdk, key);
    const ua = Registration._token.registrationHeaders(d, '2.26.49.78')['User-Agent'];
    assert.equal(ua, 'WhatsApp/2.26.49.78 Android/17 Device/' + d.manufacturer + '-' + modelId.replace(/ /g, '_'));
  }
});

test('no two profiles share a model identifier', () => {
  for (const set of [IOS_DEVICE_PROFILES, ANDROID_DEVICE_PROFILES]) {
    const ids = Object.values(set).map(p => p.modelId);
    assert.equal(new Set(ids).size, ids.length);
  }
});

test('the docs tables list exactly the profiles the code has', () => {
  for (const file of ['docs/internals.md', 'Brasil.md']) {
    const text = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    const rows = [...text.matchAll(/^\| `((?:iphone|pixel|samsung|oneplus|xiaomi|redmi|oppo|realme|huawei)_[a-z0-9_]+)` \| ([^|]+) \| ([\d.]+) \|$/gm)];
    const listed = {};
    for (const [, key, model, version] of rows) listed[norm(key)] = [model.trim(), version];
    const expected = {};
    for (const set of [IOS_DEVICE_PROFILES, ANDROID_DEVICE_PROFILES]) {
      for (const [key, p] of Object.entries(set)) expected[norm(key)] = [p.model, p.osVersion];
    }
    assert.deepEqual(listed, expected, file);
  }
});
