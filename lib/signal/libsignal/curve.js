"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifySignature = exports.calculateSignature = exports.calculateAgreement = exports.getPublicKey = exports.generateKeyPair = void 0;
/**
 * Curve25519: X25519 agreement and XEdDSA signatures, run in the core.
 *
 * Public keys come out in Signal's serialized form, 33 bytes with a leading
 * 0x05 type byte. Inputs accept that form or the raw 32 bytes.
 */
const baileys_core_1 = require("../core/index.cjs");
const bytes_js_1 = require("./bytes.js");
const errors_js_1 = require("./errors.js");
const BASE_POINT = new Uint8Array(32);
BASE_POINT[0] = 9;
const KEY_TYPE = 0x05;
const run = (work) => {
    try {
        return work();
    }
    catch (error) {
        throw (0, errors_js_1.fromCoreError)(error, 'INVALID_KEY');
    }
};
const generateKeyPair = () => {
    const { pubKey, privKey } = (0, baileys_core_1.generateKeyPair)();
    return { public: (0, bytes_js_1.view)(pubKey), private: (0, bytes_js_1.view)(privKey) };
};
exports.generateKeyPair = generateKeyPair;
/** The X25519 public key (33 bytes, 0x05-prefixed) for a private key. */
const getPublicKey = (privateKey) => {
    const raw = run(() => (0, baileys_core_1.calculateAgreement)(BASE_POINT, privateKey));
    const out = new Uint8Array(33);
    out[0] = KEY_TYPE;
    out.set(raw, 1);
    return out;
};
exports.getPublicKey = getPublicKey;
/** X25519 shared secret, 32 bytes. */
const calculateAgreement = (publicKey, privateKey) => (0, bytes_js_1.view)(run(() => (0, baileys_core_1.calculateAgreement)(publicKey, privateKey)));
exports.calculateAgreement = calculateAgreement;
/** XEdDSA signature, 64 bytes. */
const calculateSignature = (privateKey, message) => (0, bytes_js_1.view)(run(() => (0, baileys_core_1.calculateSignature)(privateKey, message)));
exports.calculateSignature = calculateSignature;
/**
 * True when `signature` is a valid XEdDSA signature of `message`. A signature
 * of the wrong length is simply invalid; a malformed key throws `INVALID_KEY`.
 */
const verifySignature = (publicKey, message, signature) => {
    if (signature.length !== 64)
        return false;
    return run(() => (0, baileys_core_1.verifySignature)(publicKey, message, signature));
};
exports.verifySignature = verifySignature;
