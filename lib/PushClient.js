'use strict';
// push here ─── Push clients
// ─────────────────────────────────────────────────────────────

const { dbg: _whaDbg } = require('./logger');

/** The push client for a platform we have no transport for. */
const NONE_PUSH_CLIENT = {
  platform: 'none',
  supportsPush: false,

  async getPushToken() {
    return null;
  },

  async receivePushCode() {
    return null;
  }
};

/** The push client backed by Firebase Cloud Messaging, for Android profiles. */
const FCM_PUSH_CLIENT = {
  platform: 'android',
  supportsPush: true,

  async getPushToken(store, device) {
    return require('./fcm').getPushToken(store, device);
  },

  async receivePushCode(store, device, opts) {
    return require('./fcm').receivePushCode(store, device, opts);
  }
};

/**
 * The push client backed by Apple Push Notification service, for iOS profiles.
 */
const APNS_PUSH_CLIENT = {
  platform: 'ios',
  supportsPush: true,

  async getPushToken(store, device) {
    return require('./apns').getPushToken(store, device);
  },

  async receivePushCode(store, device, opts) {
    return require('./apns').receivePushCode(store, device, opts);
  }
};

/**
 * The push client matching a device profile.
 *
 * @param {object} device  a device config; only `device.os` is read
 * @returns {{platform: string, supportsPush: boolean,
 *            getPushToken: function, receivePushCode: function}}
 */
function pushClientFor(device) {
  if (device && device.os === 'android') return FCM_PUSH_CLIENT;
  if (device && device.os === 'ios') return APNS_PUSH_CLIENT;

  if (device && device.os) {
    _whaDbg('[DBG] no push transport for ' + device.os + ' — push fields omitted');
  }
  return NONE_PUSH_CLIENT;
}

/**
 * Whether this device profile can send and receive push at all.
 *
 * @param {object} device  a device config; only `device.os` is read
 * @returns {boolean}
 */
function supportsPush(device) {
  return pushClientFor(device).supportsPush;
}

module.exports = {
  pushClientFor,
  supportsPush,
  NONE_PUSH_CLIENT,
  FCM_PUSH_CLIENT,
  APNS_PUSH_CLIENT
};
