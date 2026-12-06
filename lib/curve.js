'use strict';

// X25519, through Node's own OpenSSL rather than a JavaScript field arithmetic
// implementation.

const { Boom } = require('@hapi/boom');
const crypto  = require('crypto');
const curveJs = require('curve25519-js');

// The DER wrappers Node wants around a bare 32-byte X25519 key. Both are fixed
// prefixes — the algorithm identifier and the length header — so a raw key
// becomes an importable one by concatenation.
const PRIVATE_KEY_DER_PREFIX = Buffer.from([
  48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 110, 4, 34, 4, 32
]);
const PUBLIC_KEY_DER_PREFIX = Buffer.from([
  48, 42, 48, 5, 6, 3, 43, 101, 110, 3, 33, 0
]);

// Whether this Node was built with X25519. Everything below falls back to the
// JavaScript implementation when it was not, so an unusual build keeps working
// rather than failing at the first handshake.
const NATIVE = (() => {
  try {
    if (typeof crypto.diffieHellman !== 'function') return false;
    const seed = Buffer.alloc(32, 1);
    _importPrivate(seed);
    return true;
  } catch (_) { return false; }
})();

function _importPrivate(raw32) {
  return crypto.createPrivateKey({
    key:    Buffer.concat([PRIVATE_KEY_DER_PREFIX, raw32]),
    format: 'der',
    type:   'pkcs8'
  });
}

function _importPublic(raw32) {
  return crypto.createPublicKey({
    key:    Buffer.concat([PUBLIC_KEY_DER_PREFIX, raw32]),
    format: 'der',
    type:   'spki'
  });
}

// The clamp RFC 7748 specifies for X25519 private scalars, applied to a copy so
// a caller's seed is never modified underneath it.
function clamp(seed) {
  const k = Buffer.from(seed);
  k[0]  &= 248;
  k[31] &= 127;
  k[31] |= 64;
  return k;
}

/**
 * A key pair from 32 bytes of seed.
 *
 * @param {Buffer|Uint8Array} seed  32 bytes
 * @returns {{private: Buffer, public: Buffer}}
 */
function generateKeyPair(seed) {
  if (!seed || seed.length !== 32) {
    throw new Boom('generateKeyPair: seed must be 32 bytes, got ' +
      (seed ? seed.length : 'nothing'), { statusCode: 400 });
  }
  if (!NATIVE) {
    const kp = curveJs.generateKeyPair(seed);
    return { private: Buffer.from(kp.private), public: Buffer.from(kp.public) };
  }
  const priv = clamp(seed);
  const pub  = crypto.createPublicKey(_importPrivate(priv))
    .export({ format: 'der', type: 'spki' })
    .subarray(PUBLIC_KEY_DER_PREFIX.length);
  return { private: priv, public: Buffer.from(pub) };
}

/**
 * The X25519 shared secret between our private key and their public key.
 *
 * @param {Buffer|Uint8Array} priv  32 bytes
 * @param {Buffer|Uint8Array} pub   32 bytes
 * @returns {Buffer} 32 bytes
 */
function sharedKey(priv, pub) {
  if (!priv || priv.length !== 32) throw new Boom('sharedKey: private key must be 32 bytes', { statusCode: 400 });
  if (!pub  || pub.length  !== 32) throw new Boom('sharedKey: public key must be 32 bytes', { statusCode: 400 });
  if (!NATIVE) return Buffer.from(curveJs.sharedKey(priv, pub));
  return crypto.diffieHellman({
    privateKey: _importPrivate(Buffer.from(priv)),
    publicKey:  _importPublic(Buffer.from(pub))
  });
}

/**
 * XEdDSA signature.
 *
 * @returns {Buffer} 64 bytes
 */
function sign(priv, message) {
  return Buffer.from(curveJs.sign(priv, message));
}

/** XEdDSA verification. Not native — see the note at the top of this file. */
function verify(pub, message, signature) {
  return curveJs.verify(pub, message, signature);
}

module.exports = {
  generateKeyPair,
  sharedKey,
  sign,
  verify,
  /** Whether Node's X25519 is being used. `false` means the JS fallback is. */
  NATIVE
};
