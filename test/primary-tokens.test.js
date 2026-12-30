'use strict';
// The trusted-contact tokens of a phone: taken in with the time they came, and
// handed to a new companion with the chats they belong to.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode } = require('../lib/BinaryNode');
const { TcTokenStore } = require('../lib/messages/TcTokenStore');
const { buildHistorySync } = require('../lib/primary/HistoryExport');
const { decodeHistorySync } = require('../lib/HistorySyncHandler');

const NOW = Math.floor(Date.now() / 1000), PN = '40799999999@s.whatsapp.net', LID = '111@lid';

function client(t, mode = 'mobile') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'primary-tokens-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return Object.assign(Object.create(WhalibmobClient.prototype), {
    _mode: mode, _store: { phoneNumber: '15550000123' }, _tcTokenStore: new TcTokenStore(path.join(dir, 'tokens.json')),
    _pnToLid: new Map([['40799999999', '111']]), _lidToPn: new Map([['111', '40799999999']])
  });
}
const notice = (token, attrs, t = NOW) => new BinaryNode('notification', { type: 'privacy_token', from: PN, sender_lid: LID, t: String(t) },
  [new BinaryNode('tokens', {}, [new BinaryNode('token', { type: 'trusted_contact', ...attrs }, token)])]);

test('a token without a time of its own is as old as its notification', t => {
  const c = client(t), token = crypto.randomBytes(12);
  c._handlePrivacyTokenNotification(notice(token, {}));
  assert.deepEqual(c._tcTokenFor(LID), token);
  assert.equal(c._tcTokenStore.get(LID).timestamp, NOW);
});

test('its own time is the one that counts, and an older token never takes the place of a newer', t => {
  const c = client(t), token = crypto.randomBytes(12);
  c._handlePrivacyTokenNotification(notice(token, { t: String(NOW - 60) }));
  assert.equal(c._tcTokenStore.get(LID).timestamp, NOW - 60);
  c._handlePrivacyTokenNotification(notice(crypto.randomBytes(12), {}, NOW - 3600));
  assert.deepEqual(c._tcTokenFor(LID), token);
});

test('a companion takes only a token that says when it was made, as before', t => {
  const c = client(t, 'web');
  c._handlePrivacyTokenNotification(notice(crypto.randomBytes(12), {}));
  assert.equal(c._tcTokenFor(LID), null);
});

const chat = extra => ({ id: LID, conversationTimestamp: NOW, unreadCount: 0, ...extra });
const history = (c, ...chats) => decodeHistorySync(zlib.inflateSync(buildHistorySync({ seq: 1, chats, records: {}, pushNames: [] }, { tokenOf: x => c._tcTokenEntry(x) }))).conversations;

test('a chat goes over with the token held for it, under either jid', t => {
  const c = client(t), token = crypto.randomBytes(12);
  c._tcTokenStore.setToken(LID, token, NOW - 100);
  c._tcTokenStore.setSenderTimestamp(LID, NOW - 50);
  for (const x of [chat({ pnJid: PN }), chat({ id: PN, lidJid: LID }), chat({ id: PN })]) {
    const [got] = history(c, x);
    assert.deepEqual([got.tcToken, got.tcTokenTimestamp, got.tcTokenSenderTimestamp], [token, NOW - 100, NOW - 50]);
  }
});

test('an expired token stays behind, and a chat without one says nothing of it', t => {
  const c = client(t);
  c._tcTokenStore.setToken(LID, crypto.randomBytes(12), NOW - 60 * 86400);
  const [old, none, group] = history(c, chat(), chat({ id: '222@lid' }), chat({ id: '120363000000000000@g.us' }));
  for (const x of [old, none, group]) assert.deepEqual([x.tcToken, x.tcTokenTimestamp, x.tcTokenSenderTimestamp], [undefined, undefined, undefined]);
});
