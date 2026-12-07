'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

// A sender's first message to us in a group comes as one stanza with two encs
// side by side: a pkmsg (or msg) holding its sender key, and the skmsg sealed
// with that key. The key has to be stored before the skmsg is opened, or every
// message from that sender fails with "No session found".

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Writer } = require('protobufjs/minimal');
const { WhalibmobClient } = require('../lib/Client');
const { createNewStore } = require('../lib/Store');
const { BinaryNode } = require('../lib/BinaryNode');

const PHONE = '15550000123';
const GROUP = '120363000000000001@g.us';
const MEMBER = '777000111:3@lid';
const AXOLOTL = Buffer.from('axolotl-sender-key');
const UNOPENABLE = Buffer.from('unopenable');

// Message { senderKeyDistributionMessage = 2 { groupId = 1, axolotlSenderKeyDistributionMessage = 2 } }
function skdmMessage(groupId) {
    const inner = Writer.create().uint32((1 << 3) | 2).string(groupId).uint32((2 << 3) | 2).bytes(AXOLOTL).finish();
    return Buffer.from(Writer.create().uint32((2 << 3) | 2).bytes(inner).finish());
}
// Message { conversation = 1 }
const textMessage = text => Buffer.from(Writer.create().uint32((1 << 3) | 2).string(text).finish());

function fixture(t) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-loose-skdm-test-'));
    const client = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
    client._store = createNewStore(PHONE);
    client._store.registered = true;
    client._myLid = '1234567890@lid';
    client._connected = true;
    client._scheduleReconnect = () => { };
    client._socket = { sendNode() { }, close() { } };
    client._sendRetryRequest = () => { };
    // Signal, reduced to what the receive path calls. A 1-to-1 enc carries its
    // plaintext where the ciphertext would be; a sender key is either stored or not.
    const keys = new Set();
    const order = [];
    client._signal = {
        store: null, senderKeyStore: null,
        async processSKDM(groupId, sender, axolotl) {
            order.push('skdm');
            assert.ok(axolotl.equals(AXOLOTL));
            keys.add(groupId + '|' + sender);
        }
    };
    client._decryptWithCandidates = async (candidates, encType, cipherBuf) => {
        if (cipherBuf.equals(UNOPENABLE)) throw new Error('Bad MAC');
        return cipherBuf;
    };
    client._senderKeyDecryptWithCandidates = async (group, candidates, cipherBuf) => {
        order.push('skmsg');
        if (!candidates.some(c => keys.has(group + '|' + c))) throw new Error('No session found to decrypt message');
        return cipherBuf;
    };
    const events = { messages: [], decryptErrors: [], skdmErrors: [] };
    client.on('message', m => events.messages.push(m));
    client.on('decrypt_error', e => events.decryptErrors.push(e));
    client.on('skdm_error', e => events.skdmErrors.push(e));
    t.after(() => { client.disconnect(); fs.rmSync(dir, { recursive: true, force: true }); });
    return {
        client, keys, order, events,
        async receive(node) {
            await client._handleMessage(node);
            await client._messageMutex.runExclusive(() => { });
        }
    };
}

const enc = (encType, content) => new BinaryNode('enc', { type: encType, v: '2' }, content);
const inGroup = (id, encs) => new BinaryNode('message',
    { from: GROUP, participant: MEMBER, addressing_mode: 'lid', id, t: '1790000000', type: 'text' }, encs);

for (const encType of ['pkmsg', 'msg']) {
    test(`a sender key in a ${encType} beside the skmsg is stored before the skmsg is opened`, async t => {
        const f = fixture(t);
        await f.receive(inGroup('G1', [enc(encType, skdmMessage(GROUP)), enc('skmsg', textMessage('first'))]));
        assert.deepEqual(f.order, ['skdm', 'skmsg']);
        assert.ok(f.keys.has(GROUP + '|' + MEMBER));
        assert.equal(f.events.decryptErrors.length, 0);
        assert.equal(f.events.messages.length, 1);
        assert.equal(f.events.messages[0].isGroup, true);
        assert.equal(f.events.messages[0].decoded.text, 'first');

        // The next message from the same sender carries the skmsg alone.
        await f.receive(inGroup('G2', [enc('skmsg', textMessage('second'))]));
        assert.equal(f.events.decryptErrors.length, 0);
        assert.equal(f.events.messages[1].decoded.text, 'second');
    });
}

test('a sender key beside the skmsg that cannot be opened is said on skdm_error, and the skmsg still fails as before', async t => {
    const f = fixture(t);
    await f.receive(inGroup('G3', [enc('pkmsg', UNOPENABLE), enc('skmsg', textMessage('lost'))]));
    assert.equal(f.events.skdmErrors.length, 1);
    assert.equal(f.events.skdmErrors[0].group, GROUP);
    assert.equal(f.events.skdmErrors[0].sender, MEMBER);
    assert.equal(f.events.decryptErrors.length, 1);
    assert.equal(f.events.messages.length, 0);
});

test('a sender key inside <participants> is still stored once', async t => {
    const f = fixture(t);
    const participants = new BinaryNode('participants', {}, [
        new BinaryNode('to', { jid: PHONE + '@s.whatsapp.net' }, [enc('pkmsg', skdmMessage(GROUP))])
    ]);
    await f.receive(inGroup('G4', [participants, enc('skmsg', textMessage('inside'))]));
    assert.deepEqual(f.order, ['skdm', 'skmsg']);
    assert.equal(f.events.messages.length, 1);
    assert.equal(f.events.messages[0].decoded.text, 'inside');
});
