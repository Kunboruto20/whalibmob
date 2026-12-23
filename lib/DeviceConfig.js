'use strict';

const { Boom } = require('@hapi/boom');

const {
  IOS_DEVICE,
  IOS_DEVICE_PROFILES,
  DEFAULT_IOS_KEY,
  ANDROID_DEVICE_PROFILES,
  DEFAULT_ANDROID_KEY,
  DEFAULT_ANDROID_POOL,
  PLATFORM,
  platformForOs
} = require('./constants');

// Pre-build normalised lookup tables so that user-supplied profile keys in any
// separator style (underscores, dashes, spaces, or none) always resolve.
// Normalisation: lowercase, strip underscores / dashes / spaces.
function _normalise(s) { return String(s).toLowerCase().replace(/[\s_-]/g, ''); }

const _IOS_MAP     = {};
const _ANDROID_MAP = {};
for (const k of Object.keys(IOS_DEVICE_PROFILES))     _IOS_MAP[_normalise(k)]     = IOS_DEVICE_PROFILES[k];
for (const k of Object.keys(ANDROID_DEVICE_PROFILES)) _ANDROID_MAP[_normalise(k)] = ANDROID_DEVICE_PROFILES[k];

// ─────────────────────────────────────────────────────────────────────────────
// DeviceConfig — reads environment variables and returns the active device
// profile to be used during registration and connection.

// WA_BUSINESS selects the WhatsApp Business build.
function _wantsBusiness() {
  const v = String(process.env.WA_BUSINESS || '').toLowerCase().trim();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

// WA_DEVICE=auto rotates through DEFAULT_ANDROID_POOL. The pick is made once per
// process and cached, so every call in a run — store creation, version fetch,
// /code and /register — returns the same handset (the device must not change
// mid-registration), while separate runs vary.
let _autoAndroidKey = null;
function _autoAndroidProfileKey() {
  if (_autoAndroidKey) return _autoAndroidKey;
  const pool = (Array.isArray(DEFAULT_ANDROID_POOL) && DEFAULT_ANDROID_POOL.length)
    ? DEFAULT_ANDROID_POOL : [DEFAULT_ANDROID_KEY];
  _autoAndroidKey = _normalise(pool[Math.floor(Math.random() * pool.length)]);
  return _autoAndroidKey;
}

function getDeviceConfig() {
  const osType   = (process.env.WA_OS || 'ios').toLowerCase().trim();
  const business = _wantsBusiness();

  if (osType === 'android') {
    const raw = String(process.env.WA_DEVICE || '').trim();
    // No WA_DEVICE → the mass-market default (Galaxy A16 5G). WA_DEVICE=auto →
    // a handset picked for this run from the curated pool.
    const profileKey = raw
      ? (_normalise(raw) === 'auto' ? _autoAndroidProfileKey() : _normalise(raw))
      : _normalise(DEFAULT_ANDROID_KEY);
    const found = _ANDROID_MAP[profileKey] || null;
    if (found) {
      const picked = Object.assign({}, found, business
        ? { business: true, platform: PLATFORM.ANDROID_BUSINESS }
        : { business: false });
      // A named profile carries the handset's own RAM; WA_DEVICE_RAM overrides
      // it for someone running the same model in a different memory variant.
      if (process.env.WA_DEVICE_RAM) picked.ram = process.env.WA_DEVICE_RAM;
      // Likewise first_api_level: the profile pins the SDK the handset shipped
      // with, and WA_DEVICE_FIRST_API_LEVEL overrides it for a regional variant
      // that left the factory on a different one.
      if (process.env.WA_DEVICE_FIRST_API_LEVEL) {
        picked.firstApiLevel = process.env.WA_DEVICE_FIRST_API_LEVEL;
      }
      return picked;
    }

    return {
      os:              'android',
      business,
      platform:        business ? PLATFORM.ANDROID_BUSINESS : PLATFORM.ANDROID,
      model:           process.env.WA_DEVICE_MODEL        || 'Samsung Galaxy A16 5G',
      manufacturer:    process.env.WA_DEVICE_MANUFACTURER || 'samsung',
      osVersion:       process.env.WA_DEVICE_OS_VERSION   || '17',
      osBuildNumber:   process.env.WA_DEVICE_BUILD        || 'CP2A.260605.016',
      modelId:         process.env.WA_DEVICE_MODEL_ID     || 'SM-A166B',
      // Build.BOARD, announced as userAgent field 13 when set. Left unset by
      // default: the native client omits the field when the board is empty, so a
      // guessed value would be worse than none.
      board:           process.env.WA_DEVICE_BOARD        || undefined,
      // What the handset reports as usable RAM, in GiB. Registration sends it,
      // and it has to belong to the handset beside it — see deviceRam().
      ram:             process.env.WA_DEVICE_RAM          || '5.62',
      // The SDK the handset shipped with (ro.product.first_api_level), sent as
      // first_api_level. The default A16 5G shipped on 34 and was updated since;
      // with an explicit osVersion, registration derives it — see firstApiLevel().
      firstApiLevel:   process.env.WA_DEVICE_FIRST_API_LEVEL ||
        (process.env.WA_DEVICE_OS_VERSION ? undefined : 34),
      deviceModelType: 2
    };
  }

  // iOS (default)
  const profileKey = _normalise(process.env.WA_DEVICE || DEFAULT_IOS_KEY);
  const found = _IOS_MAP[profileKey] || null;
  if (found) {
    return Object.assign({}, found, business
      ? { business: true, platform: PLATFORM.IOS_BUSINESS }
      : { business: false });
  }

  return {
    os:              'ios',
    business,
    platform:        business ? PLATFORM.IOS_BUSINESS : PLATFORM.IOS,
    model:           process.env.WA_DEVICE_MODEL        || IOS_DEVICE.model,
    manufacturer:    process.env.WA_DEVICE_MANUFACTURER || IOS_DEVICE.manufacturer,
    osVersion:       process.env.WA_DEVICE_OS_VERSION   || IOS_DEVICE.osVersion,
    osBuildNumber:   process.env.WA_DEVICE_BUILD        || IOS_DEVICE.osBuildNumber,
    modelId:         process.env.WA_DEVICE_MODEL_ID     || IOS_DEVICE.modelId,
    deviceModelType: 2
  };
}

// What a device written out by hand has to say. A field left out would have to be
// borrowed from some other phone, so it is refused instead.
const _REQUIRED = {
  ios:     ['model', 'modelId', 'osVersion', 'osBuildNumber'],
  android: ['model', 'manufacturer', 'modelId', 'osVersion', 'osBuildNumber', 'ram']
};

/**
 * The device named by the `device` option of createNewStore().
 *
 * @param {string|object} [device]  a profile key in any separator style, 'auto'
 *   for an Android from the pool, or a complete profile object. Nothing given
 *   means the environment's device, as getDeviceConfig() reads it.
 * @returns {object} a profile of its own, safe to change
 * @throws a Boom 400 when the key is unknown or the object is incomplete
 */
function resolveDevice(device) {
  if (device === undefined || device === null) return getDeviceConfig();

  let profile;
  if (typeof device === 'string') {
    const key = _normalise(device.trim());
    profile = key === 'auto' ? _ANDROID_MAP[_autoAndroidProfileKey()]
      : Object.hasOwn(_IOS_MAP, key) ? _IOS_MAP[key]
      : Object.hasOwn(_ANDROID_MAP, key) ? _ANDROID_MAP[key] : null;
    if (!profile) {
      throw new Boom('unknown device "' + device + '". Use one of: ' +
        Object.keys(IOS_DEVICE_PROFILES).concat(Object.keys(ANDROID_DEVICE_PROFILES)).join(', ') +
        ', or auto', { statusCode: 400 });
    }
  } else if (typeof device === 'object' && !Array.isArray(device)) {
    if (device.os !== 'ios' && device.os !== 'android') {
      throw new Boom("device.os must be 'ios' or 'android'", { statusCode: 400 });
    }
    profile = device.os === 'ios' ? Object.assign({}, device, { manufacturer: device.manufacturer || 'Apple' }) : device;
    const missing = _REQUIRED[device.os].filter(f => !String(profile[f] == null ? '' : profile[f]).trim());
    if (missing.length) {
      throw new Boom('the device is missing: ' + missing.join(', '), { statusCode: 400 });
    }
  } else {
    throw new Boom('device must be a profile key or a profile object', { statusCode: 400 });
  }

  // Business comes from the object when it says so, else from WA_BUSINESS.
  const business = typeof profile.business === 'boolean' ? profile.business : _wantsBusiness();
  return Object.assign({}, profile, { business, platform: platformForOs(profile.os, business) });
}

module.exports = { getDeviceConfig, resolveDevice };
