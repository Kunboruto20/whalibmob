"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processPreKeyBundle = exports.hasSession = exports.encrypt = exports.deleteSession = exports.decrypt = exports.generateSignedPreKey = exports.generateRegistrationId = exports.generatePreKey = exports.generateIdentityKeyPair = exports.senderKeyId = exports.processSenderKeyDistribution = exports.groupEncrypt = exports.groupDecrypt = exports.createSenderKeyDistribution = exports.UntrustedIdentityError = exports.SignalError = exports.isSignalError = exports.parseAddress = exports.createAddress = exports.addressToString = void 0;
/**
 * Signal Protocol sessions and sender keys on the WebAssembly core.
 *
 * Operations are plain async functions over a small store interface: each
 * one reads the rows it needs, runs the protocol in the core, and passes
 * everything it changed to `store.commit` in a single call.
 */
var address_js_1 = require("./address.js");
Object.defineProperty(exports, "addressToString", { enumerable: true, get: function () { return address_js_1.addressToString; } });
Object.defineProperty(exports, "createAddress", { enumerable: true, get: function () { return address_js_1.createAddress; } });
Object.defineProperty(exports, "parseAddress", { enumerable: true, get: function () { return address_js_1.parseAddress; } });
var errors_js_1 = require("./errors.js");
Object.defineProperty(exports, "isSignalError", { enumerable: true, get: function () { return errors_js_1.isSignalError; } });
Object.defineProperty(exports, "SignalError", { enumerable: true, get: function () { return errors_js_1.SignalError; } });
Object.defineProperty(exports, "UntrustedIdentityError", { enumerable: true, get: function () { return errors_js_1.UntrustedIdentityError; } });
var group_js_1 = require("./group.js");
Object.defineProperty(exports, "createSenderKeyDistribution", { enumerable: true, get: function () { return group_js_1.createSenderKeyDistribution; } });
Object.defineProperty(exports, "groupDecrypt", { enumerable: true, get: function () { return group_js_1.groupDecrypt; } });
Object.defineProperty(exports, "groupEncrypt", { enumerable: true, get: function () { return group_js_1.groupEncrypt; } });
Object.defineProperty(exports, "processSenderKeyDistribution", { enumerable: true, get: function () { return group_js_1.processSenderKeyDistribution; } });
Object.defineProperty(exports, "senderKeyId", { enumerable: true, get: function () { return group_js_1.senderKeyId; } });
var keys_js_1 = require("./keys.js");
Object.defineProperty(exports, "generateIdentityKeyPair", { enumerable: true, get: function () { return keys_js_1.generateIdentityKeyPair; } });
Object.defineProperty(exports, "generatePreKey", { enumerable: true, get: function () { return keys_js_1.generatePreKey; } });
Object.defineProperty(exports, "generateRegistrationId", { enumerable: true, get: function () { return keys_js_1.generateRegistrationId; } });
Object.defineProperty(exports, "generateSignedPreKey", { enumerable: true, get: function () { return keys_js_1.generateSignedPreKey; } });
var session_js_1 = require("./session.js");
Object.defineProperty(exports, "decrypt", { enumerable: true, get: function () { return session_js_1.decrypt; } });
Object.defineProperty(exports, "deleteSession", { enumerable: true, get: function () { return session_js_1.deleteSession; } });
Object.defineProperty(exports, "encrypt", { enumerable: true, get: function () { return session_js_1.encrypt; } });
Object.defineProperty(exports, "hasSession", { enumerable: true, get: function () { return session_js_1.hasSession; } });
Object.defineProperty(exports, "processPreKeyBundle", { enumerable: true, get: function () { return session_js_1.processPreKeyBundle; } });
