'use strict';

// A contact's status update can arrive as a top-level <status> stanza rather
// than as a <message> from status@broadcast. It needs its own transport ack
// (class="status"): one left unacked holds back the offline backlog and every
// live message queued behind it, and the server then ends the stream with
// <stream:error><ack class="status"/>. These tests pin the ack, the delivery
// receipt and the routing — live and offline, in both modes.

const test   = require('node:test');
const assert = require('node:assert/strict');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode }      = require('../lib/BinaryNode');

const AUTHOR = '100000000000000@lid';

function client(mode) {
  const sent = [];
  const emitted = [];
  const c = Object.assign(Object.create(WhalibmobClient.prototype), {
    _mode:      mode,
    _connected: true,
    _socket:    { secured: true, sendNode: (node) => sent.push(node) },
    _store:     { phoneNumber: '40700000000' },
    _lidToPn:   new Map(),
    _pnToLid:   new Map(),
    _sendActiveReceipts: true
  });
  c.emit = (name, payload) => { emitted.push({ name, payload }); return true; };
  c._captureDecryptFailure = () => {};
  c._captureInflight = () => {};
  c.sent = sent;
  c.emitted = emitted;
  c.of = (tag) => sent.filter(n => n.description === tag);
  return c;
}

const statusStanza = (attrs, content) => new BinaryNode('status', Object.assign({
  id: 'STATUS1', from: 'status@broadcast', participant: AUTHOR, type: 'text', t: '1700000000'
}, attrs || {}), content || null);

const settle = () => new Promise(resolve => setImmediate(resolve));

for (const mode of ['primary', 'web']) {
  test(`${mode}: a live <status> is acked with class="status", type and participant`, () => {
    const c = client(mode);
    c._onNode(statusStanza());
    const acks = c.of('ack');
    assert.equal(acks.length, 1);
    assert.deepEqual(acks[0].attrs, {
      id: 'STATUS1', class: 'status', to: 'status@broadcast', participant: AUTHOR, type: 'text'
    });
  });

  test(`${mode}: a <status> gets a delivery receipt to status@broadcast and no read receipt`, () => {
    const c = client(mode);
    c._onNode(statusStanza());
    const receipts = c.of('receipt');
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].attrs.id, 'STATUS1');
    assert.equal(receipts[0].attrs.to, 'status@broadcast');
    assert.equal(receipts[0].attrs.participant, AUTHOR);
    assert.notEqual(receipts[0].attrs.type, 'read');
  });

  test(`${mode}: a <status> is emitted as a message from status@broadcast`, () => {
    const c = client(mode);
    c._onNode(statusStanza());
    const msg = c.emitted.find(e => e.name === 'message');
    assert.ok(msg, 'a message event');
    assert.equal(msg.payload.from, 'status@broadcast');
    assert.equal(msg.payload.participant, AUTHOR);
    assert.equal(msg.payload.id, 'STATUS1');
    assert.equal(msg.payload.fromMe, false);
  });

  test(`${mode}: an offline <status> goes through the offline queue and is acked`, async () => {
    const c = client(mode);
    c._onNode(statusStanza({ id: 'STATUS_OFF', offline: '1' }));
    for (let i = 0; i < 10 && c.of('ack').length === 0; i++) await settle();
    const acks = c.of('ack');
    assert.equal(acks.length, 1);
    assert.equal(acks[0].attrs.id, 'STATUS_OFF');
    assert.equal(acks[0].attrs.class, 'status');
  });

  test(`${mode}: an encrypted <status> is acked as a status before decryption runs`, () => {
    const c = client(mode);
    c._signal = {};
    let queued = null;
    c._queueIncoming = (_mutex, _tag, fn) => { queued = fn; };
    const enc = new BinaryNode('enc', { v: '2', type: 'pkmsg' }, Buffer.from([0x33, 1, 2, 3]));
    c._onNode(statusStanza({ id: 'STATUS_ENC' }, [enc]));
    const acks = c.of('ack');
    assert.equal(acks.length, 1);
    assert.equal(acks[0].attrs.class, 'status');
    assert.equal(acks[0].attrs.id, 'STATUS_ENC');
    assert.equal(typeof queued, 'function', 'decryption is queued after the ack');
  });

  test(`${mode}: a <message> is still acked with class="message" and no type`, () => {
    const c = client(mode);
    c._onNode(new BinaryNode('message', {
      id: 'M1', from: '40711111111@s.whatsapp.net', type: 'text', t: '1700000000'
    }, null));
    const acks = c.of('ack');
    assert.equal(acks.length, 1);
    assert.equal(acks[0].attrs.class, 'message');
    assert.equal(acks[0].attrs.type, undefined);
    // and a plain message keeps its read receipt
    assert.ok(c.of('receipt').some(r => r.attrs.type === 'read'));
  });
}
