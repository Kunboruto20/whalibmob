"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateSignedPreKey = exports.generatePreKey = exports.generateRegistrationId = exports.generateIdentityKeyPair = void 0;
const baileys_core_1 = require("../core/index.cjs");
const curve_js_1 = require("./curve.js");
const checkKeyId = (keyId) => {
    if (!Number.isInteger(keyId) || keyId < 0 || keyId > 0xffff_ffff) {
        throw new RangeError(`invalid key id: ${keyId}`);
    }
};
const generateIdentityKeyPair = () => (0, curve_js_1.generateKeyPair)();
exports.generateIdentityKeyPair = generateIdentityKeyPair;
/** A random 14-bit registration id. */
const generateRegistrationId = () => (0, baileys_core_1.generateRegistrationId)();
exports.generateRegistrationId = generateRegistrationId;
const generatePreKey = (keyId) => {
    checkKeyId(keyId);
    return { keyId, keyPair: (0, curve_js_1.generateKeyPair)() };
};
exports.generatePreKey = generatePreKey;
/** A pre-key whose 33-byte public key is signed with the identity key. */
const generateSignedPreKey = (identityKeyPair, keyId) => {
    checkKeyId(keyId);
    const keyPair = (0, curve_js_1.generateKeyPair)();
    return { keyId, keyPair, signature: (0, curve_js_1.calculateSignature)(identityKeyPair.private, keyPair.public) };
};
exports.generateSignedPreKey = generateSignedPreKey;
