"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.groupDecrypt = exports.groupEncrypt = exports.processSenderKeyDistribution = exports.createSenderKeyDistribution = exports.senderKeyId = void 0;
const baileys_core_1 = require("../core/index.cjs");
const bytes_js_1 = require("./bytes.js");
const errors_js_1 = require("./errors.js");
const lock_js_1 = require("./lock.js");
const using = async (handle, work) => {
    try {
        return await work(handle);
    }
    finally {
        handle.free();
    }
};
const nameOf = (groupId, handle) => {
    const name = new baileys_core_1.SenderKeyName(groupId, handle);
    try {
        return name.toString();
    }
    finally {
        name.free();
    }
};
/** The id a sender's record for `groupId` is stored under. */
const senderKeyId = (groupId, sender) => {
    const handle = new baileys_core_1.ProtocolAddress(sender.name, sender.deviceId);
    try {
        return nameOf(groupId, handle);
    }
    finally {
        handle.free();
    }
};
exports.senderKeyId = senderKeyId;
/**
 * Locks the sender's record, lets the core read it through an in-memory
 * overlay, and commits what the core wrote once the operation succeeds.
 */
const runGroup = (store, groupId, sender, options, work) => (0, lock_js_1.withCoreAddress)(sender, async (handle) => {
    const id = nameOf(groupId, handle);
    return (0, lock_js_1.withLock)(store, [{ type: 'sender-key', id }], async () => {
        const pending = new Map();
        const storage = {
            legacySenderKeyWrites: (options.senderKeyFormat ?? 'legacy') === 'legacy',
            loadSenderKey: async (key) => pending.get(key) ?? (await store.loadSenderKey(key)),
            storeSenderKey: (key, record) => {
                pending.set(key, new Uint8Array(record));
            }
        };
        let result;
        try {
            result = await work({ storage, handle, name: () => new baileys_core_1.SenderKeyName(groupId, handle) });
        }
        catch (error) {
            throw (0, errors_js_1.fromCoreError)(error, 'SENDER_KEY_ERROR');
        }
        if (pending.size)
            await store.commit({ senderKeys: Object.fromEntries(pending) });
        return result;
    });
});
const distribute = ({ storage, name }) => using(new baileys_core_1.GroupSessionBuilder(storage), builder => using(name(), async (senderKeyName) => using(await builder.create(senderKeyName), message => (0, bytes_js_1.view)(message.serialize()))));
/**
 * Our distribution message for `groupId`, creating our sender key on first
 * use. Send it to every member over their 1:1 sessions.
 */
const createSenderKeyDistribution = (store, groupId, sender, options = {}) => runGroup(store, groupId, sender, options, distribute);
exports.createSenderKeyDistribution = createSenderKeyDistribution;
/** Stores a member's sender key from the distribution message they sent us. */
const processSenderKeyDistribution = (store, groupId, sender, distribution, options = {}) => runGroup(store, groupId, sender, options, ({ storage, name }) => using(baileys_core_1.SenderKeyDistributionMessage.deserialize(distribution), message => using(new baileys_core_1.GroupSessionBuilder(storage), builder => using(name(), senderKeyName => builder.process(senderKeyName, message)))));
exports.processSenderKeyDistribution = processSenderKeyDistribution;
/**
 * Encrypts with our sender key for `groupId`, creating it on first use. The
 * distribution message is returned too, for members that do not have it yet.
 */
const groupEncrypt = (store, groupId, sender, plaintext, options = {}) => runGroup(store, groupId, sender, options, async (context) => {
    const senderKeyDistributionMessage = await distribute(context);
    const ciphertext = await using(new baileys_core_1.GroupCipher(context.storage, groupId, context.handle), cipher => cipher.encrypt(plaintext));
    return { ciphertext: (0, bytes_js_1.view)(ciphertext), senderKeyDistributionMessage };
});
exports.groupEncrypt = groupEncrypt;
/** Decrypts a member's group message. Throws `NO_SESSION` without their sender key. */
const groupDecrypt = (store, groupId, sender, ciphertext, options = {}) => runGroup(store, groupId, sender, options, async ({ storage, handle }) => (0, bytes_js_1.view)(await using(new baileys_core_1.GroupCipher(storage, groupId, handle), cipher => cipher.decrypt(ciphertext))));
exports.groupDecrypt = groupDecrypt;
