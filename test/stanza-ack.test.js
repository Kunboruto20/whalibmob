'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode } = require('../lib/BinaryNode');

// The ack for a notification or a receipt must carry the stanza's own
// `participant` / `recipient`, or the server never matches it.

const GROUP = '120363000000000000@g.us';
const MEMBER = '5511999999999@s.whatsapp.net';

function fixture() {
    const client = new WhalibmobClient({ sessionDir: require('node:os').tmpdir() });
    const sent = [];
    client._socket = { sendNode: node => sent.push(node) };
    client._connected = true;
    client._captureReceipt = () => {};
    client._handleRetryFromRecipient = () => {};
    return { client, sent };
}

test('notification ack echoes participant', () => {
    const { client, sent } = fixture();
    client._handleNotification(new BinaryNode('notification',
        { id: 'N1', type: 'w:gp2', from: GROUP, participant: MEMBER }, []));
    const ack = sent.find(n => n.description === 'ack');
    assert.deepEqual(ack.attrs,
        { id: 'N1', class: 'notification', to: GROUP, participant: MEMBER, type: 'w:gp2' });
});

test('retry receipt ack sends participant as participant, not recipient', () => {
    const { client, sent } = fixture();
    client._handleReceipt(new BinaryNode('receipt',
        { id: 'R1', type: 'retry', from: GROUP, participant: MEMBER }, []));
    const ack = sent.find(n => n.description === 'ack');
    assert.deepEqual(ack.attrs,
        { id: 'R1', class: 'receipt', to: GROUP, participant: MEMBER, type: 'retry' });
    assert.equal(ack.attrs.recipient, undefined);
});

test('receipt ack keeps recipient only when the receipt had one', () => {
    const { client, sent } = fixture();
    client._handleReceipt(new BinaryNode('receipt',
        { id: 'R2', from: GROUP, recipient: MEMBER }, []));
    const ack = sent.find(n => n.description === 'ack');
    assert.equal(ack.attrs.recipient, MEMBER);
    assert.equal(ack.attrs.participant, undefined);
});
