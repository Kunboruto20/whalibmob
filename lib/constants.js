'use strict';
//
const WHATSAPP_HOST = 'g.whatsapp.net';
const WHATSAPP_PORT = 443;
const REGISTRATION_ENDPOINT = 'https://v.whatsapp.net/v2';
const REGISTRATION_PUBLIC_KEY = Buffer.from('8e8c0f74c3ebc5d7a6865c6c3c843856b06121cce8ea774d22fb6f122512302d', 'hex');

const MOBILE_PROLOGUE = Buffer.from([0x57, 0x41, 0x05, 0x03]);

// WhatsApp Web (companion) transport
// The mobile client speaks the same Noise handshake and the same binary node
// dictionary over a raw TLS socket to g.whatsapp.net.
const WEB_PROLOGUE   = Buffer.from([0x57, 0x41, 0x06, 0x03]);
const WEB_SOCKET_URL = 'wss://web.whatsapp.com/ws/chat';
const WEB_ORIGIN     = 'https://web.whatsapp.com';

// Version the companion announces.
const WEB_VERSION_FALLBACK = [2, 3000, 1035194821];

// [os, browser] pair. Decides the DeviceProps.platformType we register with and
// the name the account owner sees in the linked-devices list on their phone.
const WEB_BROWSER = ['Ubuntu', 'Chrome', '120.0.0.0'];

// Static tokens used in the iOS registration token computation.
const IOS_STATIC_TOKEN          = '0a1mLfGUIBVrMKF1RdvLI5lkRBvof6vn0fD2QRSM';
const IOS_BUSINESS_STATIC_TOKEN = 'USUDuDYDeQhY4RF2fCSp5m3F6kJ1M2J8wS7bbNA2';

// WhatsApp version fallbacks — used only when the live version fetch fails
// (iTunes lookup for iOS, Play listing for Android). Keep these current: a
// stale value makes the server answer "old version" when the fetch is down.
// They are also the floor for a looked-up version (see _notBelow). Both builds
// exist for WhatsApp and for WhatsApp Business (December 2026).
const IOS_VERSION_FALLBACK     = '2.26.49.75';
const ANDROID_VERSION_FALLBACK = '2.26.49.78';

// Safari UA for the iTunes lookup only.
const IOS_USER_AGENT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1';

// ClientPayload.UserAgent.Platform
// The enum the handshake announces the client with, straight off the schema:
const PLATFORM = {
  ANDROID:          0,
  IOS:              1,
  ANDROID_BUSINESS: 10,
  IOS_BUSINESS:     12,
  WEB:              14
};

// The platform an `os` string announces itself as.
function platformForOs(os, business) {
  const android = String(os).toLowerCase() === 'android';
  if (business) return android ? PLATFORM.ANDROID_BUSINESS : PLATFORM.IOS_BUSINESS;
  return android ? PLATFORM.ANDROID : PLATFORM.IOS;
}

// Whether a stored platform number is one of the Business ones, so a session
// written before this existed keeps answering the same way.
function isBusinessPlatform(platform) {
  return platform === PLATFORM.ANDROID_BUSINESS || platform === PLATFORM.IOS_BUSINESS;
}

// The Play Store packages and the App Store bundle ids, per variant. The
// Android token material is read out of whichever APK the account is being
// registered as, and the two builds sign with different material entirely.
const WHATSAPP_PACKAGE          = 'com.whatsapp';
const WHATSAPP_BUSINESS_PACKAGE = 'com.whatsapp.w4b';
const IOS_BUNDLE_ID             = 'net.whatsapp.WhatsApp';
const IOS_BUSINESS_BUNDLE_ID    = 'net.whatsapp.WhatsAppSMB';

// A note on the `deviceModelType` numbers in the profiles below: nothing reads
// them.

// Default iOS device (iPhone 18 Pro Max, iOS 27.3).
const IOS_DEVICE = {
  os:              'ios',
  platform:        PLATFORM.IOS,
  model:           'iPhone 18 Pro Max',
  manufacturer:    'Apple',
  osVersion:       '27.3',
  osBuildNumber:   '24C69',
  modelId:         'iPhone19,7',
  deviceModelType: 2
};

// ─── iOS device profiles ───────────────────────────────────────────────────
// Set WA_OS=ios  WA_DEVICE=<key>  in .env to select one.
const IOS_DEVICE_PROFILES = {
  'iphoneduo': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone Duo', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone19,4', deviceModelType: 2
  },
  'iphone18promax': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 18 Pro Max', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone19,7', deviceModelType: 2
  },
  'iphone18pro': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 18 Pro', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone19,2', deviceModelType: 2
  },
  'iphone17promax': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 17 Pro Max', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone18,2', deviceModelType: 2
  },
  'iphone17pro': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 17 Pro', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone18,1', deviceModelType: 2
  },
  'iphone17': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 17', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone18,3', deviceModelType: 2
  },
  'iphone17e': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 17e', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone18,5', deviceModelType: 2
  },
  'iphoneair': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone Air', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone18,4', deviceModelType: 2
  },
  'iphone16promax': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 16 Pro Max', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone17,2', deviceModelType: 2
  },
  'iphone16pro': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 16 Pro', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone17,1', deviceModelType: 2
  },
  'iphone15pro': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 15 Pro', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone16,1', deviceModelType: 2
  },
  'iphone15': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 15', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone15,4', deviceModelType: 2
  },
  'iphone14': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 14', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone14,7', deviceModelType: 2
  },
  'iphone14pro': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 14 Pro', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone15,2', deviceModelType: 2
  },
  'iphone13': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 13', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone14,5', deviceModelType: 2
  },
  'iphone12': {
    os: 'ios', platform: PLATFORM.IOS,
    model: 'iPhone 12', manufacturer: 'Apple',
    osVersion: '27.3', osBuildNumber: '24C69',
    modelId: 'iPhone13,2', deviceModelType: 1
  }
};

// The iOS profile registered as when WA_DEVICE is not set.
const DEFAULT_IOS_KEY = 'iphone18promax';

// ─── Android device profiles ───────────────────────────────────────────────
// Set WA_OS=android WA_DEVICE=<key> in .env to select one. `codename` is
// Build.DEVICE, taken from published build fingerprints; a phone whose name could
// not be confirmed has none, and the login announces its model instead.
const ANDROID_DEVICE_PROFILES = {
  'samsung-s26-ultra': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy S26 Ultra', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-S948B', codename: 'm3q', deviceModelType: 2, ram: '10.83', firstApiLevel: 36
  },
  'samsung-s26': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy S26', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-S942B', codename: 'm1s', deviceModelType: 2, ram: '11.36', firstApiLevel: 36
  },
  'samsung-a57': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A57 5G', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-A576B', codename: 'a57x', deviceModelType: 1, ram: '7.26', firstApiLevel: 36
  },
  'samsung-a56': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A56 5G', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-A566B', codename: 'a56x', deviceModelType: 1, ram: '7.25', firstApiLevel: 35
  },
  'samsung-a36': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A36 5G', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-A366B', codename: 'a36xq', deviceModelType: 1, ram: '7.18', firstApiLevel: 35
  },
  'samsung-a17-5g': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A17 5G', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-A176B', codename: 'a17x', deviceModelType: 1, ram: '7.29', firstApiLevel: 35
  },
  'pixel11pro': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Pixel 11 Pro', manufacturer: 'Google',
    osVersion: '17', osBuildNumber: 'CP4A.261205.008.B2',
    modelId: 'Pixel 11 Pro', codename: 'grizzly', deviceModelType: 2, ram: '15.29', firstApiLevel: 37
  },
  'pixel10pro': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Pixel 10 Pro', manufacturer: 'Google',
    osVersion: '17', osBuildNumber: 'CP4A.261205.008.B3',
    modelId: 'Pixel 10 Pro', codename: 'blazer', deviceModelType: 2, ram: '15.21', firstApiLevel: 36
  },
  'pixel9pro': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Pixel 9 Pro', manufacturer: 'Google',
    osVersion: '17', osBuildNumber: 'CP4A.261205.008.B2',
    modelId: 'Pixel 9 Pro', codename: 'caiman', deviceModelType: 2, ram: '15.19', firstApiLevel: 34
  },
  'samsung-s25-ultra': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy S25 Ultra', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-S938B', codename: 'pa3q', deviceModelType: 2, ram: '11.55', firstApiLevel: 35
  },
  'samsung-s25': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy S25', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-S931B', codename: 'pa1q', deviceModelType: 2, ram: '11.55', firstApiLevel: 35
  },
  'samsung-s24': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy S24', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-S921B', codename: 'e1s', deviceModelType: 2, ram: '7.63', firstApiLevel: 34
  },
  'samsung-s23': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy S23', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-S911B', codename: 'dm1q', deviceModelType: 2, ram: '7.63', firstApiLevel: 33
  },
  'samsung-s23-ultra': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy S23 Ultra', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-S918B', codename: 'dm3q', deviceModelType: 2, ram: '11.55', firstApiLevel: 33
  },
  'samsung-a55': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A55', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-A556B', codename: 'a55x', deviceModelType: 1, ram: '7.44', firstApiLevel: 34
  },
  // ─── Mass-market mid-range: the handsets most WhatsApp registrations actually
  // run on (Samsung Galaxy A-series — the A16 5G is the best-selling Android in
  // the world — and a popular Redmi). These make the default blend into the
  // crowd rather than announce a flagship.
  'samsung-a16-5g': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A16 5G', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-A166B', codename: 'a16x', deviceModelType: 1, ram: '5.62', firstApiLevel: 34
  },
  'samsung-a15-5g': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A15 5G', manufacturer: 'samsung',
    osVersion: '16', osBuildNumber: 'BP4A.251205.006',
    modelId: 'SM-A156B', codename: 'a15x', deviceModelType: 1, ram: '5.62', firstApiLevel: 34
  },
  'samsung-a35-5g': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A35 5G', manufacturer: 'samsung',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'SM-A356B', codename: 'a35x', deviceModelType: 1, ram: '7.44', firstApiLevel: 34
  },
  'samsung-a14': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A14', manufacturer: 'samsung',
    osVersion: '15', osBuildNumber: 'AP3A.240905.015.A2',
    modelId: 'SM-A145F', codename: 'a14', deviceModelType: 1, ram: '3.63', firstApiLevel: 33
  },
  'samsung-a05s': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Samsung Galaxy A05s', manufacturer: 'samsung',
    osVersion: '15', osBuildNumber: 'AP3A.240905.015.A2',
    modelId: 'SM-A057F', codename: 'a05s', deviceModelType: 1, ram: '3.63', firstApiLevel: 33
  },
  'redmi-note-13': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Redmi Note 13 5G', manufacturer: 'Xiaomi',
    osVersion: '15', osBuildNumber: 'AP3A.240905.015.A2',
    modelId: '2312DRAABG', codename: 'gold', deviceModelType: 1, ram: '5.62', firstApiLevel: 33
  },
  'pixel8pro': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Pixel 8 Pro', manufacturer: 'Google',
    osVersion: '17', osBuildNumber: 'CP4A.261205.008.B2',
    modelId: 'Pixel 8 Pro', codename: 'husky', deviceModelType: 2, ram: '11.44', firstApiLevel: 34
  },
  'pixel8': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Pixel 8', manufacturer: 'Google',
    osVersion: '17', osBuildNumber: 'CP4A.261205.008.B2',
    modelId: 'Pixel 8', codename: 'shiba', deviceModelType: 2, ram: '7.53', firstApiLevel: 34
  },
  'pixel7': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Pixel 7', manufacturer: 'Google',
    osVersion: '17', osBuildNumber: 'CP4A.261205.008.B2',
    modelId: 'Pixel 7', codename: 'panther', deviceModelType: 2, ram: '7.53', firstApiLevel: 33
  },
  'pixel7a': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Pixel 7a', manufacturer: 'Google',
    osVersion: '17', osBuildNumber: 'CP4A.261205.008.B2',
    modelId: 'Pixel 7a', codename: 'lynx', deviceModelType: 1, ram: '7.44', firstApiLevel: 33
  },
  'xiaomi14': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Xiaomi 14', manufacturer: 'Xiaomi',
    osVersion: '16', osBuildNumber: 'BP2A.250605.031.A3',
    modelId: '23127PN0CG', codename: 'houji', deviceModelType: 2, ram: '11.36', firstApiLevel: 34
  },
  'xiaomi13': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'Xiaomi 13', manufacturer: 'Xiaomi',
    osVersion: '16', osBuildNumber: 'BP2A.250605.031.A3',
    modelId: '2211133G', codename: 'fuxi', deviceModelType: 2, ram: '7.51', firstApiLevel: 33
  },
  'oneplus12': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'OnePlus 12', manufacturer: 'OnePlus',
    osVersion: '17', osBuildNumber: 'CP2A.260605.016',
    modelId: 'CPH2573', codename: 'OP595DL1', deviceModelType: 2, ram: '11.48', firstApiLevel: 34
  },
  'oneplus11': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'OnePlus 11', manufacturer: 'OnePlus',
    osVersion: '16', osBuildNumber: 'TP1A.220905.001',
    modelId: 'CPH2449', codename: 'OP594DL1', deviceModelType: 2, ram: '15.32', firstApiLevel: 33
  },
  'oppo-find-x7': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'OPPO Find X7', manufacturer: 'OPPO',
    osVersion: '16', osBuildNumber: 'BP2A.250605.015',
    modelId: 'CPH2599', deviceModelType: 2, ram: '11.40', firstApiLevel: 34
  },
  'realme-gt5': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'realme GT 5 Pro', manufacturer: 'realme',
    osVersion: '16', osBuildNumber: 'BP2A.250605.015',
    modelId: 'RMX3888', codename: 'RE5C37', deviceModelType: 2, ram: '15.28', firstApiLevel: 34
  },
  // A phone with no Google services. `noGms` makes the request say so the way a
  // real Huawei does: has_play_store=false, no advertising id, hasav without the
  // GMS SMS retriever, and the Play Integrity leg carrying its error rather than
  // a token. Build.DEVICE (HWSGT), MODEL (SGT-LX9, the global model), MANUFACTURER
  // (HUAWEI) and the Android-12 EMUI 15 base come from published fingerprints; the
  // exact global build string and RAM figure are the closest confirmed values.
  'huawei-mate80-pro': {
    os: 'android', platform: PLATFORM.ANDROID,
    model: 'HUAWEI Mate 80 Pro', manufacturer: 'HUAWEI',
    osVersion: '12', osBuildNumber: 'SGT-LX9 15.0.0.302',
    modelId: 'SGT-LX9', codename: 'HWSGT', deviceModelType: 2, ram: '15.47',
    firstApiLevel: 31, noGms: true
  }
};

// The Android profile whalibmob registers as when nothing is chosen: the
// Galaxy A16 5G, the best-selling Android handset worldwide and the single most
// common phone behind WhatsApp registrations in the regions where WhatsApp
// dominates. The former default (the S25 Ultra flagship) stays available by key.
const DEFAULT_ANDROID_KEY = 'samsung-a16-5g';

// The pool WA_DEVICE=auto rotates through: a mix of the most-used mid-range
// handsets and strong flagships, so an automatically chosen default blends into
// real-world traffic. DEFAULT_ANDROID_KEY (index 0) is the plain default.
const DEFAULT_ANDROID_POOL = [
  'samsung-a16-5g',
  'samsung-a15-5g',
  'samsung-a35-5g',
  'samsung-a14',
  'redmi-note-13',
  'samsung-s25-ultra',
  'samsung-s24',
  'pixel8'
];

const SIGNAL_KEY_TYPE  = 5;
const RELEASE_CHANNEL  = 0;

const TAG = {
  LIST_EMPTY:   0,
  STREAM_END:   2,
  DICTIONARY_0: 236,
  DICTIONARY_1: 237,
  DICTIONARY_2: 238,
  DICTIONARY_3: 239,
  AD_JID:       247,
  LIST_8:       248,
  LIST_16:      249,
  JID_PAIR:     250,
  HEX_8:        251,
  BINARY_8:     252,
  BINARY_20:    253,
  BINARY_32:    254,
  NIBBLE_8:     255
};

module.exports = {
  WHATSAPP_HOST,
  WHATSAPP_PORT,
  REGISTRATION_ENDPOINT,
  REGISTRATION_PUBLIC_KEY,
  MOBILE_PROLOGUE,
  WEB_PROLOGUE,
  WEB_SOCKET_URL,
  WEB_ORIGIN,
  WEB_VERSION_FALLBACK,
  WEB_BROWSER,
  IOS_STATIC_TOKEN,
  IOS_BUSINESS_STATIC_TOKEN,
  IOS_VERSION_FALLBACK,
  ANDROID_VERSION_FALLBACK,
  IOS_USER_AGENT,
  PLATFORM,
  platformForOs,
  isBusinessPlatform,
  WHATSAPP_PACKAGE,
  WHATSAPP_BUSINESS_PACKAGE,
  IOS_BUNDLE_ID,
  IOS_BUSINESS_BUNDLE_ID,
  IOS_DEVICE,
  IOS_DEVICE_PROFILES,
  DEFAULT_IOS_KEY,
  ANDROID_DEVICE_PROFILES,
  DEFAULT_ANDROID_KEY,
  DEFAULT_ANDROID_POOL,
  SIGNAL_KEY_TYPE,
  RELEASE_CHANNEL,
  TAG
};
