'use strict';

const {
  IOS_DEVICE,
  IOS_DEVICE_PROFILES,
  ANDROID_DEVICE_PROFILES,
  PLATFORM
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

function getDeviceConfig() {
  const osType   = (process.env.WA_OS || 'ios').toLowerCase().trim();
  const business = _wantsBusiness();

  if (osType === 'android') {
    const profileKey = _normalise(process.env.WA_DEVICE || 'samsungs25ultra');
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
      model:           process.env.WA_DEVICE_MODEL        || 'Samsung Galaxy S25 Ultra',
      manufacturer:    process.env.WA_DEVICE_MANUFACTURER || 'Samsung',
      osVersion:       process.env.WA_DEVICE_OS_VERSION   || '15',
      osBuildNumber:   process.env.WA_DEVICE_BUILD        || 'AP3A.240905.015',
      modelId:         process.env.WA_DEVICE_MODEL_ID     || 'SM-S938B',
      // Build.BOARD, announced as userAgent field 13 when set. Left unset by
      // default: the native client omits the field when the board is empty, so a
      // guessed value would be worse than none.
      board:           process.env.WA_DEVICE_BOARD        || undefined,
      // What the handset reports as usable RAM, in GiB. Registration sends it,
      // and it has to belong to the handset beside it — see deviceRam().
      ram:             process.env.WA_DEVICE_RAM          || '11.55',
      // The SDK the handset shipped with (ro.product.first_api_level), sent as
      // first_api_level. Left to the profile default here; when unset,
      // registration derives it from osVersion — see firstApiLevel().
      firstApiLevel:   process.env.WA_DEVICE_FIRST_API_LEVEL || undefined,
      deviceModelType: 2
    };
  }

  // iOS (default)
  const profileKey = _normalise(process.env.WA_DEVICE || 'iphone16promax');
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

module.exports = { getDeviceConfig };
