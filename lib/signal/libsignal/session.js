"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteSession = exports.hasSession = exports.processPreKeyBundle = exports.decrypt = exports.encrypt = void 0;
const baileys_core_1 = require("../core/index.cjs");
const address_js_1 = require("./address.js");
const bytes_js_1 = require("./bytes.js");
const errors_js_1 = require("./errors.js");
const legacy_session_js_1 = require("./legacy-session.js");
const legacy_session_codec_js_1 = require("./legacy-session-codec.js");
const lock_js_1 = require("./lock.js");
const prekey_header_js_1 = require("./prekey-header.js");
const session_format_js_1 = require("./session-format.js");
const errorText = (error) => (error instanceof Error ? error.message : String(error));
const prepare = async (store, id, options, ciphertext) => {
    const [local, stored, peerIdentity] = await Promise.all([
        store.getLocalIdentity(),
        store.loadSession(id),
        store.loadIdentity(id)
    ]);
    const snapshot = {
        identity: { public: local.identityKeyPair.public, private: local.identityKeyPair.private },
        registrationId: local.registrationId,
        projectLegacySession: (options.sessionFormat ?? 'legacy') === 'legacy'
    };
    if (peerIdentity)
        snapshot.peerIdentity = peerIdentity;
    if ((0, legacy_session_js_1.isLegacySessionRecord)(stored)) {
        try {
            snapshot.legacySession = { record: (0, legacy_session_codec_js_1.toTypedRecord)(stored) };
            const limit = (0, legacy_session_js_1.legacySkippedKeyLimit)(stored);
            if (limit !== undefined)
                snapshot.legacySession.skippedKeyLimit = limit;
        }
        catch (error) {
            options.logger?.warn({ address: id, err: error }, 'stored session is unreadable, treating it as absent');
        }
    }
    else if (stored) {
        snapshot.session = stored;
    }
    if (ciphertext) {
        const { preKeyId, signedPreKeyId } = (0, prekey_header_js_1.readPreKeyHeader)(ciphertext);
        const [preKey, signedPreKey] = await Promise.all([
            preKeyId === undefined ? undefined : store.loadPreKey(preKeyId),
            store.loadSignedPreKey(signedPreKeyId ?? 0)
        ]);
        if (preKey && preKeyId !== undefined) {
            snapshot.preKeys = [{ id: preKeyId, keyPair: { public: preKey.public, private: preKey.private } }];
        }
        if (signedPreKey) {
            const { keyPair, signature } = signedPreKey;
            snapshot.signedPreKeys = [
                {
                    id: signedPreKeyId ?? 0,
                    keyPair: { public: keyPair.public, private: keyPair.private },
                    signature
                }
            ];
        }
    }
    return snapshot;
};
const toWrites = (id, changes, options) => {
    const writes = {};
    if (changes.sessionCleared) {
        writes.sessions = { [id]: null };
    }
    else if (changes.legacySession) {
        writes.sessions = { [id]: (0, session_format_js_1.toStoredSession)(changes.legacySession) };
    }
    else if (changes.session) {
        if ((options.sessionFormat ?? 'legacy') === 'legacy') {
            throw new errors_js_1.SignalError('PROTOCOL_ERROR', 'the core returned a native session for a legacy store');
        }
        writes.sessions = { [id]: (0, bytes_js_1.view)(changes.session) };
    }
    if (changes.identity)
        writes.identities = { [id]: (0, bytes_js_1.view)(changes.identity) };
    if (changes.removedPreKeyId !== undefined)
        writes.preKeys = { [changes.removedPreKeyId]: null };
    return writes;
};
/**
 * The shared lock → snapshot → core → commit sequence. `run` may throw core
 * errors; they come out as {@link SignalError}s.
 */
const runSession = (store, address, options, direction, run, prekeyMessage) => {
    const id = (0, address_js_1.addressToString)(address);
    return (0, lock_js_1.withLock)(store, [
        { type: 'session', id },
        { type: 'identity', id }
    ], async () => {
        const snapshot = await prepare(store, id, options, prekeyMessage);
        const result = await (0, lock_js_1.withCoreAddress)(address, async (handle) => {
            try {
                return await run(snapshot, handle);
            }
            catch (error) {
                const failure = (0, errors_js_1.fromCoreError)(error);
                // A 6.x row the core cannot import is treated as absent, as a
                // missing row would be. Too large a backlog is not: dropping
                // it would lose messages the peer already sent.
                if (!snapshot.legacySession ||
                    failure.code !== 'INVALID_SESSION' ||
                    !failure.message.startsWith('snapshot.legacySession:')) {
                    throw failure;
                }
                options.logger?.warn({ address: id, err: failure }, 'stored session is unreadable, treating it as absent');
                delete snapshot.legacySession;
                try {
                    return await run(snapshot, handle);
                }
                catch (retryError) {
                    throw (0, errors_js_1.fromCoreError)(retryError);
                }
            }
        });
        const { changes } = result;
        if (changes.identity && store.isTrustedIdentity) {
            const identity = (0, bytes_js_1.view)(changes.identity);
            if (!(await store.isTrustedIdentity(id, identity, direction))) {
                throw new errors_js_1.UntrustedIdentityError(id, identity);
            }
        }
        if (changes.sessionCleared) {
            options.logger?.info?.({ address: id }, 'identity key changed, session will be re-established');
        }
        const writes = toWrites(id, changes, options);
        if ((0, lock_js_1.hasWrites)(writes))
            await store.commit(writes);
        return result;
    });
};
/** Encrypts for an established session. Throws `NO_SESSION` without one. */
const encrypt = async (store, address, plaintext, options = {}) => {
    const { ciphertext, messageType } = await runSession(store, address, options, 'sending', (snapshot, handle) => (0, baileys_core_1.encryptWithSnapshot)(snapshot, handle, plaintext));
    return { type: messageType === 3 ? 'pkmsg' : 'msg', ciphertext: (0, bytes_js_1.view)(ciphertext) };
};
exports.encrypt = encrypt;
/**
 * Decrypts a `pkmsg` (which may start a session) or a `msg`. Consumes the
 * message key, so a second decrypt of the same ciphertext throws
 * `DUPLICATE_MESSAGE`.
 */
const decrypt = async (store, address, message, options = {}) => {
    const { type, ciphertext } = message;
    if (type !== 'pkmsg' && type !== 'msg') {
        throw new errors_js_1.SignalError('INVALID_MESSAGE', `unknown message type: ${String(type)}`);
    }
    const { plaintext } = await runSession(store, address, options, 'receiving', async (snapshot, handle) => {
        if (type === 'msg')
            return (0, baileys_core_1.decryptWhisperWithSnapshot)(snapshot, handle, ciphertext);
        try {
            return await (0, baileys_core_1.decryptPreKeyWithSnapshot)(snapshot, handle, ciphertext);
        }
        catch (error) {
            // A prekey message carries everything needed to build a new
            // session, so a stored native row the core cannot read is
            // replaced rather than leaving the conversation stuck on it.
            if (!snapshot.session || !errorText(error).includes('snapshot.session'))
                throw error;
            options.logger?.warn({ address: (0, address_js_1.addressToString)(address) }, 'stored session is unreadable, rebuilding from the prekey message');
            return (0, baileys_core_1.decryptPreKeyWithSnapshot)({ ...snapshot, session: undefined }, handle, ciphertext);
        }
    }, type === 'pkmsg' ? ciphertext : undefined);
    return (0, bytes_js_1.view)(plaintext);
};
exports.decrypt = decrypt;
/**
 * Starts an outgoing session from a peer's bundle. The next {@link encrypt}
 * produces a `pkmsg`. An existing session is kept as a previous state.
 */
const processPreKeyBundle = async (store, address, bundle, options = {}) => {
    await runSession(store, address, options, 'sending', (snapshot, handle) => (0, baileys_core_1.processBundleWithSnapshot)(snapshot, handle, {
        registrationId: bundle.registrationId,
        identityKey: bundle.identityKey,
        preKey: bundle.preKey ? { keyId: bundle.preKey.keyId, publicKey: bundle.preKey.publicKey } : undefined,
        signedPreKey: {
            keyId: bundle.signedPreKey.keyId,
            publicKey: bundle.signedPreKey.publicKey,
            signature: bundle.signedPreKey.signature
        }
    }));
};
exports.processPreKeyBundle = processPreKeyBundle;
/** True when the stored row for `address` has a session that can send. */
const hasSession = async (store, address) => (0, session_format_js_1.hasOpenSession)(await store.loadSession((0, address_js_1.addressToString)(address)));
exports.hasSession = hasSession;
/** Deletes the session rows for the given addresses in one commit. */
const deleteSession = async (store, addresses) => {
    const ids = (Array.isArray(addresses) ? addresses : [addresses]).map(address_js_1.addressToString);
    if (!ids.length)
        return;
    await (0, lock_js_1.withLock)(store, ids.map(id => ({ type: 'session', id })), async () => {
        await store.commit({ sessions: Object.fromEntries(ids.map(id => [id, null])) });
    });
};
exports.deleteSession = deleteSession;
