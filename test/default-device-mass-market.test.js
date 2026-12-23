'use strict';

// The default Android handset is the mass-market Galaxy A16 5G (the best-selling
// Android worldwide), not the S25 Ultra flagship. WA_DEVICE=auto rotates through
// a curated pool, and the former flagships stay reachable by key.

const test   = require('node:test');
const assert = require('node:assert/strict');

const { getDeviceConfig } = require('../lib/DeviceConfig');
const {
  ANDROID_DEVICE_PROFILES,
  DEFAULT_ANDROID_KEY,
  DEFAULT_ANDROID_POOL
} = require('../lib/constants');

function withEnv(env, fn) {
  const keys = Object.keys(env);
  const prev = {};
  for (const k of keys) { prev[k] = process.env[k]; if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  try { return fn(); }
  finally { for (const k of keys) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k]; } }
}

test('the new default Android handset is the Galaxy A16 5G', () => {
  withEnv({ WA_OS: 'android', WA_DEVICE: undefined }, () => {
    const d = getDeviceConfig();
    assert.equal(d.os, 'android');
    assert.equal(d.model, 'Samsung Galaxy A16 5G');
    assert.equal(d.modelId, 'SM-A166B');
    assert.equal(d.manufacturer, 'samsung', 'Build.MANUFACTURER, in lower case');
    assert.equal(d.osVersion, '17');
    assert.equal(d.firstApiLevel, 34);
  });
});

test('the newly added mass-market profiles are all present and well-formed', () => {
  const added = ['samsung-a16-5g', 'samsung-a15-5g', 'samsung-a35-5g',
    'samsung-a14', 'samsung-a05s', 'redmi-note-13'];
  for (const key of added) {
    const p = ANDROID_DEVICE_PROFILES[key];
    assert.ok(p, 'profile exists: ' + key);
    for (const field of ['os', 'platform', 'model', 'manufacturer', 'osVersion',
      'osBuildNumber', 'modelId', 'deviceModelType', 'ram', 'firstApiLevel']) {
      assert.ok(p[field] !== undefined && p[field] !== null, key + ' has ' + field);
    }
    assert.equal(p.os, 'android');
  }
});

test('the flagships, including the S25 Ultra, stay reachable by key', () => {
  withEnv({ WA_OS: 'android', WA_DEVICE: 'samsung-s25-ultra' }, () => {
    assert.equal(getDeviceConfig().modelId, 'SM-S938B');
  });
  withEnv({ WA_OS: 'android', WA_DEVICE: 'samsung-a16-5g' }, () => {
    assert.equal(getDeviceConfig().modelId, 'SM-A166B');
  });
});

test('WA_DEVICE=auto picks a handset from the curated pool', () => {
  const poolModelIds = new Set(DEFAULT_ANDROID_POOL.map(k => ANDROID_DEVICE_PROFILES[k].modelId));
  withEnv({ WA_OS: 'android', WA_DEVICE: 'auto' }, () => {
    const d = getDeviceConfig();
    assert.ok(poolModelIds.has(d.modelId), 'auto resolves to a pool member');
    // Stable within a process: a second read returns the same handset, so the
    // device never changes mid-registration.
    assert.equal(getDeviceConfig().modelId, d.modelId, 'auto pick is stable per run');
  });
});

test('DEFAULT_ANDROID_KEY is the A16 5G and heads the pool', () => {
  assert.equal(DEFAULT_ANDROID_KEY, 'samsung-a16-5g');
  assert.ok(ANDROID_DEVICE_PROFILES[DEFAULT_ANDROID_KEY], 'the default key resolves');
  assert.equal(DEFAULT_ANDROID_POOL[0], DEFAULT_ANDROID_KEY);
  for (const k of DEFAULT_ANDROID_POOL) {
    assert.ok(ANDROID_DEVICE_PROFILES[k], 'pool key resolves: ' + k);
  }
});
