'use strict';

// QR-code companion login, the scan-to-connect alternative to the pairing code.

// Companion web-client type, keyed by browser name. Matches the ids the phone
// expects; anything unknown is "other web client".
const COMPANION_WEB_CLIENT = {
  CHROME: 1, EDGE: 2, FIREFOX: 3, IE: 4, OPERA: 5, SAFARI: 6,
  ELECTRON: 7, UWP: 8, OTHER: 9
};

// A [os, browserName] description → the numeric platform id in the QR.
function companionPlatformId(browser) {
  const os   = browser && browser[0];
  const name = String((browser && browser[1]) || 'Chrome');
  if (name === 'Desktop') return os === 'Windows' ? COMPANION_WEB_CLIENT.UWP : COMPANION_WEB_CLIENT.ELECTRON;
  const key = name.toUpperCase();
  return COMPANION_WEB_CLIENT[key] !== undefined ? COMPANION_WEB_CLIENT[key] : COMPANION_WEB_CLIENT.OTHER;
}

/**
 * Build the string a WhatsApp camera scans to link this device.
 *
 * @param {string} ref            one ref from the server's pair-device node
 * @param {string} noisePubB64    base64 of the 32-byte noise public key
 * @param {string} identityPubB64 base64 of the 32-byte signed-identity public key
 * @param {string} advB64         base64 of the 32-byte adv secret
 * @param {Array}  browser        [os, browserName, version]
 * @param {object} [opts]         { wrap } — prefix the wa.me linked-devices URL
 * @returns {string}
 */
function buildQrData(ref, noisePubB64, identityPubB64, advB64, browser, opts) {
  const fields = [ref, noisePubB64, identityPubB64, advB64, String(companionPlatformId(browser))].join(',');
  return (opts && opts.wrap) ? 'https://wa.me/settings/linked_devices#' + fields : fields;
}

module.exports = { buildQrData, companionPlatformId, COMPANION_WEB_CLIENT };
