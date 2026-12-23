'use strict';

// createNewStore(phone, { device }): what it accepts, what it refuses, and that
// the chosen phone is the one the requests announce.

const test   = require('node:test');
const assert = require('node:assert/strict');

const { createNewStore, initAuthCreds, storeToJson, storeFromJson, Constants } = require('..');
const { _token } = require('../lib/Registration');
const { IOS_DEVICE_PROFILES, ANDROID_DEVICE_PROFILES, DEFAULT_ANDROID_POOL, PLATFORM } = Constants;

const PHONE = '40711111111';

function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(process.env)) {
    if (k === 'WA_OS' || k === 'WA_BUSINESS' || k.startsWith('WA_DEVICE')) { saved[k] = process.env[k]; delete process.env[k]; }
  }
  Object.assign(process.env, vars);
  try { return fn(); } finally {
    for (const k of Object.keys(vars)) delete process.env[k];
    Object.assign(process.env, saved);
  }
}

test('every profile key works, in any style, and wins over the environment', () => {
  withEnv({ WA_OS: 'ios', WA_DEVICE: 'iphone12', WA_DEVICE_RAM: '3.00' }, () => {
    for (const set of [IOS_DEVICE_PROFILES, ANDROID_DEVICE_PROFILES]) {
      for (const [key, profile] of Object.entries(set)) {
        for (const name of [key, key.toUpperCase(), key.replace(/-/g, '_'), ' ' + key.replace(/-/g, ' ') + ' ']) {
          // A Samsung is given the firmware it runs; the profile is the rest.
          const { osBuildIncremental, ...device } = createNewStore(PHONE, { device: name }).device;
          assert.deepEqual(device, Object.assign({}, profile, { business: false }), name);
          assert.equal(osBuildIncremental !== undefined, /^SM-/.test(profile.modelId), name);
        }
      }
    }
  });
});

test('the phone survives a save and is what registration announces', () => {
  withEnv({}, () => {
    const store = createNewStore(PHONE, { device: 'samsung_s26_ultra' });
    assert.equal(store.version, Constants.ANDROID_VERSION_FALLBACK);
    const back = storeFromJson(JSON.parse(JSON.stringify(storeToJson(store))));
    const device = _token.deviceForRegistration(back, { onProgress() {} });
    assert.equal(_token.registrationHeaders(device, '2.26.49.78')['User-Agent'],
      'WhatsApp/2.26.49.78 Android/17 Device/samsung-SM-S948B');
  });
});

test('without the option the environment decides, as before', () => {
  assert.equal(withEnv({}, () => createNewStore(PHONE)).device.model, 'iPhone 18 Pro Max');
  for (const device of [undefined, null]) {
    const store = withEnv({ WA_OS: 'android', WA_DEVICE: 'pixel8' }, () => createNewStore(PHONE, { device }));
    assert.equal(store.device.model, 'Pixel 8');
  }
});

test('auto is an Android from the pool', () => {
  const pool = DEFAULT_ANDROID_POOL.map(k => ANDROID_DEVICE_PROFILES[k].modelId);
  assert.ok(pool.includes(withEnv({}, () => createNewStore(PHONE, { device: 'auto' })).device.modelId));
});

test('an unknown key throws and lists the known ones', () => {
  for (const device of ['iphone_18', '', 'constructor', '__proto__']) {
    assert.throws(() => createNewStore(PHONE, { device }), (e) =>
      e.isBoom && e.output.statusCode === 400 && /unknown device/.test(e.message) &&
      /iphone18pro,/.test(e.message) && /samsung-s26-ultra/.test(e.message), JSON.stringify(device));
  }
});

test('a phone written out in full is used as given; a partial one throws', () => {
  withEnv({}, () => {
    const iphone = { os: 'ios', model: 'iPhone 11', modelId: 'iPhone12,1', osVersion: '27.3', osBuildNumber: '24C69' };
    const d = createNewStore(PHONE, { device: iphone }).device;
    assert.deepEqual(d, Object.assign({}, iphone, { manufacturer: 'Apple', business: false, platform: PLATFORM.IOS }));

    assert.throws(() => createNewStore(PHONE, { device: { os: 'android', model: 'X', modelId: 'X' } }),
      /missing: manufacturer, osVersion, osBuildNumber, ram/);
    assert.throws(() => createNewStore(PHONE, { device: { model: 'X' } }), /device\.os/);
    for (const device of [5, true, []]) assert.throws(() => createNewStore(PHONE, { device }), /profile key/);
  });
});

test('Business comes from the object, else from WA_BUSINESS', () => {
  const s25 = ANDROID_DEVICE_PROFILES['samsung-s25'];
  const make = (env, device) => withEnv(env, () => createNewStore(PHONE, { device })).device;
  assert.equal(make({}, Object.assign({}, s25, { business: true })).platform, PLATFORM.ANDROID_BUSINESS);
  assert.equal(make({ WA_BUSINESS: '1' }, 'iphone_18_pro').platform, PLATFORM.IOS_BUSINESS);
  assert.equal(make({ WA_BUSINESS: '1' }, Object.assign({}, s25, { business: false })).business, false);
});

test('a session does not share its device with the profile tables', () => {
  createNewStore(PHONE, { device: 'iphone17' }).device.model = 'changed';
  assert.equal(IOS_DEVICE_PROFILES.iphone17.model, 'iPhone 17');
});

test('initAuthCreds takes the same option', () => {
  const store = withEnv({}, () => initAuthCreds(PHONE, { name: 'Bot', device: 'pixel_11_pro' }));
  assert.equal(store.device.modelId, 'Pixel 11 Pro');
  assert.equal(store.name, 'Bot');
});
