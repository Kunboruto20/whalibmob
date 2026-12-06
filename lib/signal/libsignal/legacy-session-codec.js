"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fromTypedRecord = exports.toTypedRecord = void 0;
/** libsignal chain roles, from `chain_type.js`. */
const RECEIVER_CHAIN = 2;
const decode = (value, label) => {
    if (typeof value !== 'string') {
        throw new TypeError(`legacy session: ${label} must be base64 text`);
    }
    return Buffer.from(value, 'base64');
};
const encode = (value) => Buffer.from(value.buffer, value.byteOffset, value.byteLength).toString('base64');
const toTypedChain = (ratchetKey, chain) => {
    const messageKeys = [];
    for (const [index, seed] of Object.entries(chain.messageKeys || {})) {
        // The stored value is the message-key SEED; the core re-derives the
        // cipher/mac/iv split from it. Copying it in as a cipher key (and zeroing
        // the rest) produces a session that fails its MAC on first use.
        messageKeys.push({ index: Number(index), seed: decode(seed, `messageKeys[${index}]`) });
    }
    return {
        ratchetKey: decode(ratchetKey, 'chain ratchetKey'),
        role: chain.chainType ?? RECEIVER_CHAIN,
        chainKey: {
            counter: chain.chainKey?.counter ?? 0,
            key: chain.chainKey?.key ? decode(chain.chainKey.key, 'chainKey.key') : undefined
        },
        messageKeys
    };
};
const toTypedSession = (entry, recordRegistrationId) => {
    const ratchet = entry.currentRatchet;
    const index = entry.indexInfo;
    const registrationId = typeof entry.registrationId === 'number' ? entry.registrationId : recordRegistrationId;
    if (!ratchet || !index || typeof registrationId !== 'number') {
        throw new TypeError('legacy session: entry is missing registrationId/currentRatchet/indexInfo');
    }
    return {
        registrationId,
        ratchet: {
            keyPair: {
                public: decode(ratchet.ephemeralKeyPair?.pubKey, 'ephemeralKeyPair.pubKey'),
                private: decode(ratchet.ephemeralKeyPair?.privKey, 'ephemeralKeyPair.privKey')
            },
            lastRemoteEphemeralKey: decode(ratchet.lastRemoteEphemeralKey, 'lastRemoteEphemeralKey'),
            previousCounter: ratchet.previousCounter ?? 0,
            rootKey: decode(ratchet.rootKey, 'rootKey')
        },
        index: {
            baseKey: decode(index.baseKey, 'indexInfo.baseKey'),
            baseKeyRole: index.baseKeyType ?? 0,
            closedTimestamp: index.closed ?? -1,
            usedAtMs: index.used ?? 0,
            createdAtMs: index.created ?? 0,
            remoteIdentityKey: decode(index.remoteIdentityKey, 'indexInfo.remoteIdentityKey')
        },
        chains: Object.entries(entry._chains || {}).map(([ratchetKey, chain]) => toTypedChain(ratchetKey, chain)),
        pendingPreKey: entry.pendingPreKey
            ? {
                preKeyId: entry.pendingPreKey.preKeyId,
                signedPreKeyId: entry.pendingPreKey.signedKeyId ?? 0,
                baseKey: decode(entry.pendingPreKey.baseKey, 'pendingPreKey.baseKey')
            }
            : undefined
    };
};
/** Legacy on-disk JSON → the bridge's typed model. */
const toTypedRecord = (record) => {
    const sessions = [];
    for (const [indexKey, entry] of Object.entries(record._sessions ?? {})) {
        // A hole in the record can coexist with live sessions.
        if (entry === undefined || entry === null)
            continue;
        sessions.push({
            indexKey: decode(indexKey, 'session index key'),
            session: toTypedSession(entry, record.registrationId)
        });
    }
    return { sessions };
};
exports.toTypedRecord = toTypedRecord;
/** The bridge's typed model → legacy on-disk JSON, byte-for-byte comparable. */
const fromTypedRecord = (record) => {
    const sessions = {};
    for (const indexed of record.sessions) {
        const s = indexed.session;
        const chains = {};
        for (const chain of s.chains) {
            const messageKeys = {};
            for (const key of chain.messageKeys) {
                messageKeys[String(key.index)] = encode(key.seed);
            }
            chains[encode(chain.ratchetKey)] = {
                chainKey: {
                    counter: chain.chainKey.counter,
                    ...(chain.chainKey.key ? { key: encode(chain.chainKey.key) } : {})
                },
                chainType: chain.role,
                messageKeys
            };
        }
        sessions[encode(indexed.indexKey)] = {
            registrationId: s.registrationId,
            currentRatchet: {
                ephemeralKeyPair: {
                    pubKey: encode(s.ratchet.keyPair.public),
                    privKey: encode(s.ratchet.keyPair.private)
                },
                lastRemoteEphemeralKey: encode(s.ratchet.lastRemoteEphemeralKey),
                previousCounter: s.ratchet.previousCounter,
                rootKey: encode(s.ratchet.rootKey)
            },
            indexInfo: {
                baseKey: encode(s.index.baseKey),
                baseKeyType: s.index.baseKeyRole,
                closed: s.index.closedTimestamp,
                used: s.index.usedAtMs,
                created: s.index.createdAtMs,
                remoteIdentityKey: encode(s.index.remoteIdentityKey)
            },
            _chains: chains,
            ...(s.pendingPreKey
                ? {
                    pendingPreKey: {
                        preKeyId: s.pendingPreKey.preKeyId,
                        signedKeyId: s.pendingPreKey.signedPreKeyId,
                        baseKey: encode(s.pendingPreKey.baseKey)
                    }
                }
                : {})
        };
    }
    return { _sessions: sessions, version: 'v1' };
};
exports.fromTypedRecord = fromTypedRecord;
