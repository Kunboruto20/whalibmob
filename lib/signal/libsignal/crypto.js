"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deriveSecrets = exports.hkdf = exports.sha512 = exports.verifyMac = exports.hmacSha256 = exports.aesCbcDecrypt = exports.aesCbcEncrypt = void 0;
/**
 * Symmetric primitives the Signal protocol is built from: AES-256-CBC,
 * HMAC-SHA256, SHA-512 and HKDF-SHA256. Implemented on `node:crypto`.
 */
const node_crypto_1 = require("node:crypto");
const bytes_js_1 = require("./bytes.js");
const errors_js_1 = require("./errors.js");
const checkLength = (value, length, label) => {
    if (!(value instanceof Uint8Array) || value.length !== length) {
        throw new errors_js_1.SignalError('INVALID_KEY', `${label} must be ${length} bytes`);
    }
};
/** AES-256-CBC with PKCS#7 padding. */
const aesCbcEncrypt = (key, plaintext, iv) => {
    checkLength(key, 32, 'key');
    checkLength(iv, 16, 'iv');
    const cipher = (0, node_crypto_1.createCipheriv)('aes-256-cbc', key, iv);
    return (0, bytes_js_1.view)(Buffer.concat([cipher.update(plaintext), cipher.final()]));
};
exports.aesCbcEncrypt = aesCbcEncrypt;
/** AES-256-CBC with PKCS#7 padding. Throws `INVALID_MESSAGE` on bad padding. */
const aesCbcDecrypt = (key, ciphertext, iv) => {
    checkLength(key, 32, 'key');
    checkLength(iv, 16, 'iv');
    const decipher = (0, node_crypto_1.createDecipheriv)('aes-256-cbc', key, iv);
    try {
        return (0, bytes_js_1.view)(Buffer.concat([decipher.update(ciphertext), decipher.final()]));
    }
    catch (error) {
        throw new errors_js_1.SignalError('INVALID_MESSAGE', 'AES-CBC decryption failed', { cause: error });
    }
};
exports.aesCbcDecrypt = aesCbcDecrypt;
const hmacSha256 = (key, data) => (0, bytes_js_1.view)((0, node_crypto_1.createHmac)('sha256', key).update(data).digest());
exports.hmacSha256 = hmacSha256;
/**
 * Compares `mac` against the HMAC-SHA256 of `data`, truncated to `mac.length`
 * bytes, in constant time.
 */
const verifyMac = (key, data, mac) => {
    if (mac.length === 0 || mac.length > 32)
        return false;
    return (0, node_crypto_1.timingSafeEqual)((0, exports.hmacSha256)(key, data).subarray(0, mac.length), mac);
};
exports.verifyMac = verifyMac;
const sha512 = (data) => (0, bytes_js_1.view)((0, node_crypto_1.createHash)('sha512').update(data).digest());
exports.sha512 = sha512;
/** HKDF-SHA256 (RFC 5869). */
const hkdf = (input, salt, info, length) => new Uint8Array((0, node_crypto_1.hkdfSync)('sha256', input, salt, info, length));
exports.hkdf = hkdf;
/**
 * HKDF-SHA256 split into 32-byte chunks, the form Signal's root, chain and
 * message keys are derived in. `chunks` defaults to 3.
 */
const deriveSecrets = (input, salt, info, chunks = 3) => {
    if (!Number.isInteger(chunks) || chunks < 1 || chunks > 255) {
        throw new RangeError('chunks must be an integer between 1 and 255');
    }
    const okm = (0, exports.hkdf)(input, salt, info, 32 * chunks);
    return Array.from({ length: chunks }, (_, i) => okm.subarray(i * 32, (i + 1) * 32));
};
exports.deriveSecrets = deriveSecrets;
