'use strict';

// HKDF-SHA256, through Node's own OpenSSL.

const crypto = require('crypto');

// Whether this Node has hkdfSync. It arrived in Node 15; the fallback keeps an
// older one working rather than failing at the first key derivation.
const NATIVE = typeof crypto.hkdfSync === 'function';

let _nobleHkdf = null, _nobleSha = null;
function _noble() {
  if (!_nobleHkdf) {
    _nobleHkdf = require('@noble/hashes/hkdf').hkdf;
    _nobleSha  = require('@noble/hashes/sha256').sha256;
  }
  return { hkdf: _nobleHkdf, sha256: _nobleSha };
}

/**
 * Expand key material into `length` bytes.
 *
 * @param {Buffer|Uint8Array} ikm     the input key material
 * @param {Buffer|Uint8Array|string} salt  may be empty
 * @param {Buffer|Uint8Array|string} info  may be empty
 * @param {number} length             how many bytes to produce
 * @returns {Buffer}
 */
function hkdfSha256(ikm, salt, info, length) {
  if (!NATIVE) {
    const n = _noble();
    return Buffer.from(n.hkdf(n.sha256, ikm, salt, info, length));
  }
  // Buffer.from(ArrayBuffer) is a view over the same memory rather than a copy,
  // which is fine here because the ArrayBuffer is freshly allocated by
  // hkdfSync and nothing else holds a reference to it.
  return Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, length));
}

module.exports = {
  hkdfSha256,
  /** Whether Node's HKDF is in use; `false` means the JavaScript fallback is. */
  NATIVE
};
