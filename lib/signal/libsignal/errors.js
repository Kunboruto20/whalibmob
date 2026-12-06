"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fromCoreError = exports.isSignalError = exports.UntrustedIdentityError = exports.SignalError = void 0;
class SignalError extends Error {
    code;
    constructor(code, message, options) {
        super(message, options);
        this.name = 'SignalError';
        this.code = code;
    }
}
exports.SignalError = SignalError;
class UntrustedIdentityError extends SignalError {
    /** The address string the identity was checked for. */
    address;
    identityKey;
    constructor(address, identityKey) {
        super('UNTRUSTED_IDENTITY', `untrusted identity key for ${address}`);
        this.name = 'UntrustedIdentityError';
        this.address = address;
        this.identityKey = identityKey;
    }
}
exports.UntrustedIdentityError = UntrustedIdentityError;
const isSignalError = (error, code) => error instanceof SignalError && (code === undefined || error.code === code);
exports.isSignalError = isSignalError;
/** The core rejects with plain strings, or with Errors that may carry a `code`. */
const describe = (error) => {
    if (typeof error === 'string')
        return { message: error };
    if (error instanceof Error) {
        const code = error.code;
        return { message: error.message, code: typeof code === 'string' ? code : undefined };
    }
    return { message: String(error) };
};
/**
 * The core reports snapshot operations with Debug-style names
 * (`DuplicatedMessage(..)`) and sender-key operations with libsignal's
 * Display text (`duplicate message, ..`), so both spellings are matched.
 */
const PATTERNS = [
    [/DuplicatedMessage|duplicate message/, 'DUPLICATE_MESSAGE'],
    [/UntrustedIdentity|untrusted identity/, 'UNTRUSTED_IDENTITY'],
    [/SessionNotFound|no session for|no sender key record|sender key state missing/, 'NO_SESSION'],
    [/InvalidPreKeyId|InvalidSignedPreKeyId|unknown prekey|unknown signed prekey/, 'MISSING_PRE_KEY'],
    [/^session cannot be persisted in the legacy format/, 'LEGACY_FORMAT_UNREPRESENTABLE'],
    [/^snapshot\.(legacyS|s)ession|invalid persisted session|invalid sender key session/, 'INVALID_SESSION'],
    [/^(processBundle failed|bundle)/, 'INVALID_BUNDLE'],
    [/public key|private key|key length/i, 'INVALID_KEY'],
    [
        /BadMac|InvalidMessage|authentication failed|invalid message|invalid protobuf|ProtobufEncoding|too short|ciphertext version|message version|invalid signature|^invalid /i,
        'INVALID_MESSAGE'
    ]
];
const classify = (message, code) => {
    if (code === 'LEGACY_SESSION_IMPORT_LIMIT')
        return 'LEGACY_SESSION_IMPORT_LIMIT';
    return PATTERNS.find(([pattern]) => pattern.test(message))?.[1] ?? 'PROTOCOL_ERROR';
};
/**
 * Wraps a core rejection in a {@link SignalError}. The core's text is kept as
 * the message so existing logs stay readable; the original is the `cause`.
 */
const fromCoreError = (error, fallback) => {
    if (error instanceof SignalError)
        return error;
    const { message, code } = describe(error);
    const classified = classify(message, code);
    return new SignalError(classified === 'PROTOCOL_ERROR' && fallback ? fallback : classified, message, {
        cause: error
    });
};
exports.fromCoreError = fromCoreError;
