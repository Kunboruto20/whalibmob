'use strict';

// Every stanza the server pushes needs a transport <ack>. One that does not get
// it is held server-side for ~5 minutes, after which the server ends the stream
// with <stream:error><ack/></stream:error> and closes it — on every connection,
// in both primary (mobile) and companion (web) mode, since they share the
// handlers below.
//
// The notification handler acked only at the end of its body, so a branch that
// returned early (a devices delta that verified, a mediaretry) or a listener
// that threw left the stanza unacked. These tests pin the ack on every path.

const test   = require('node:test');
const assert = require('node:assert/strict');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode }      = require('../lib/BinaryNode');

function client(mode, emitImpl) {
  const sent = [];
  const c = Object.assign(Object.create(WhalibmobClient.prototype), {
    _mode:      mode,
    _connected: true,
    _socket:    { secured: true, sendNode: (node) => sent.push(node) },
    _lidToPn:   new Map(),
    _pnToLid:   new Map()
  });
  c.emit = emitImpl || (() => true);
  c.sent = sent;
  c.acks = () => sent.filter(n => n.description === 'ack');
  return c;
}

const notif = (type, extra, content) =>
  new BinaryNode('notification', Object.assign({ id: 'N1', type, from: 's.whatsapp.net' }, extra || {}), content || null);

for (const mode of ['primary', 'web']) {
  test(`${mode}: a devices notification whose delta verifies is still acked`, () => {
    const c = client(mode);
    c._parseDeviceDelta = () => [{}];
    c._devMgr = { applyDeviceDelta: () => ({ primaryOk: true, lidOk: true }), _dcDel: () => {} };
    c._handleNotification(notif('devices', { from: '40712345678@s.whatsapp.net' }));
    const acks = c.acks();
    assert.equal(acks.length, 1);
    assert.deepEqual(acks[0].attrs, {
      id: 'N1', class: 'notification', type: 'devices', to: '40712345678@s.whatsapp.net'
    });
  });

  test(`${mode}: a mediaretry notification is acked`, () => {
    const c = client(mode);
    c._handleNotification(notif('mediaretry'));
    assert.equal(c.acks().length, 1);
    assert.equal(c.acks()[0].attrs.type, 'mediaretry');
  });

  test(`${mode}: a notification is acked even when a listener throws`, () => {
    const c = client(mode, () => { throw new Error('listener failed'); });
    assert.throws(() => c._handleNotification(notif('status')), /listener failed/);
    assert.equal(c.acks().length, 1);
  });

  test(`${mode}: an ordinary notification is acked exactly once`, () => {
    const c = client(mode);
    c._handleNotification(notif('picture'));
    assert.equal(c.acks().length, 1);
  });

  test(`${mode}: the ack echoes participant and recipient when the stanza carries them`, () => {
    const c = client(mode);
    c._handleNotification(notif('picture', {
      participant: '40700000000@s.whatsapp.net',
      recipient:   '40711111111@s.whatsapp.net'
    }));
    const a = c.acks()[0].attrs;
    assert.equal(a.participant, '40700000000@s.whatsapp.net');
    assert.equal(a.recipient,   '40711111111@s.whatsapp.net');
  });

  test(`${mode}: the ack omits participant and recipient when the stanza lacks them`, () => {
    const c = client(mode);
    c._handleNotification(notif('picture'));
    const a = c.acks()[0].attrs;
    assert.ok(!('participant' in a));
    assert.ok(!('recipient' in a));
  });

  test(`${mode}: a receipt is acked even when a listener throws`, () => {
    const c = client(mode, () => { throw new Error('listener failed'); });
    c._captureReceipt = () => {};
    assert.throws(() => c._handleReceipt(new BinaryNode('receipt',
      { id: 'R1', from: '40712345678@s.whatsapp.net', type: 'read' }, null)), /listener failed/);
    const acks = c.acks();
    assert.equal(acks.length, 1);
    assert.equal(acks[0].attrs.class, 'receipt');
    assert.equal(acks[0].attrs.type, 'read');
  });

  test(`${mode}: a group receipt's participant is acked as participant, not recipient`, () => {
    const c = client(mode);
    c._captureReceipt = () => {};
    c._handleRetryFromRecipient = () => {};  // retry receipt would trigger a resend
    c._handleReceipt(new BinaryNode('receipt', {
      id: 'R2', from: '120363000000000000@g.us', type: 'retry',
      participant: '5511999999999@s.whatsapp.net'
    }, null));
    const a = c.acks()[0].attrs;
    assert.equal(a.class, 'receipt');
    assert.equal(a.type, 'retry');
    assert.equal(a.participant, '5511999999999@s.whatsapp.net');
    assert.ok(!('recipient' in a), 'participant must not be put on recipient');
  });
}

test('primary: the pairing notification keeps its own ack (no second one)', () => {
  const c = client('primary');
  c._primaryLinkingForSession = () => ({ handleNotification: () => {} });
  c._handleNotification(notif('link_code_companion_reg'));
  assert.equal(c.acks().length, 0);
});

test('a stream error naming an unacked stanza is reported as such', () => {
  const events = [];
  const c = client('primary', (name, payload) => { events.push({ name, payload }); return true; });
  c._handleStreamError(new BinaryNode('stream:error', {}, [
    new BinaryNode('ack', { id: 'N1', class: 'notification', type: 'devices' }, null)
  ]));
  const err = events.find(e => e.name === 'stream_error');
  assert.ok(err);
  assert.equal(err.payload.childTag, 'ack');
  assert.equal(err.payload.reason, 'ack');
});
