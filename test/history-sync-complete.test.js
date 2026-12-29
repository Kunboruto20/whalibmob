'use strict';

// History sync carries more than the list of messages, and protocol messages
// are acted on and answered.

const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode }      = require('../lib/BinaryNode');
const Proto = require('../lib/proto/MessageProto');
const H     = require('../lib/HistorySyncHandler');
const { TcTokenStore }       = require('../lib/messages/TcTokenStore');
const { MessageSecretStore } = require('../lib/messages/MessageSecretStore');

const { field, varint, varintS, WIRE_VARINT, WIRE_LEN } = Proto;
const s = x => Buffer.from(x);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'whalibmob-hist-'));

const ME    = '40712345678@s.whatsapp.net';
const MYLID = '112713111982325@lid';
const THEM  = '40799999999@s.whatsapp.net';
const THEM_LID = '250139683860650@lid';
const GROUP = '120363000000000000@g.us';
const SECRET = crypto.randomBytes(32);

// ─── building a HistorySync the way the phone writes it ──────────────────────

function msgKey(remoteJid, fromMe, id, participant) {
  return Buffer.concat([
    field(1, WIRE_LEN, s(remoteJid)), field(2, WIRE_VARINT, varint(fromMe ? 1 : 0)),
    field(3, WIRE_LEN, s(id)), participant ? field(4, WIRE_LEN, s(participant)) : Buffer.alloc(0)
  ]);
}
// HistorySyncMsg { message = WebMessageInfo { key, message, messageTimestamp } }
function histMsg(key, message, extra) {
  const wmi = Buffer.concat([field(1, WIRE_LEN, key), field(2, WIRE_LEN, message),
    field(3, WIRE_VARINT, varint(1700000000))].concat(extra || []));
  return field(1, WIRE_LEN, wmi);
}
const text = t => Proto.encodeMessage('text', Proto.encodeText(t));
const withSecret = (msg, secret) => Buffer.concat([msg, Proto.encodeMessageContextInfo({ messageSecret: secret })]);
function conversation(id, msgs, extra) {
  return Buffer.concat([field(1, WIRE_LEN, s(id))]
    .concat(msgs.map(m => field(2, WIRE_LEN, m))).concat(extra || []));
}
function historySync(convs, extra) {
  return Buffer.concat([field(1, WIRE_VARINT, varint(2))]
    .concat(convs.map(c => field(2, WIRE_LEN, c))).concat(extra || []));
}

// ─── decoding ────────────────────────────────────────────────────────────────

test('a history message comes with its content, and a conversation with its state', () => {
  const participant = Buffer.concat([field(1, WIRE_LEN, s(THEM)), field(2, WIRE_VARINT, varint(1))]);
  const hs = historySync([conversation(THEM, [histMsg(msgKey(THEM, false, 'M1'), withSecret(text('salut'), SECRET))], [
    field(25, WIRE_VARINT, varintS(-1)),      // muteEndTime: no end
    field(19, WIRE_VARINT, varint(1)),        // markedAsUnread
    field(16, WIRE_VARINT, varint(1)),        // archived
    field(20, WIRE_LEN, participant)
  ])], [
    field(19, WIRE_LEN, Buffer.alloc(32, 7)),                                   // nctSalt
    field(16, WIRE_LEN, s('nonce-1')),                                          // companionMetaNonce
    field(8,  WIRE_LEN, field(20, WIRE_VARINT, varint(1790000000)))             // globalSettings
  ]);
  const d = H.decodeHistorySync(hs);
  const c = d.conversations[0];
  const m = c.messages[0];
  assert.equal(m.message.type, 'text');
  assert.equal(m.message.text, 'salut');
  assert.ok(m.message.messageSecret.equals(SECRET));
  assert.equal(c.muteEndTime, -1);
  assert.equal(c.markedAsUnread, true);
  assert.equal(c.archived, true);
  assert.deepEqual(c.participants, [{ jid: THEM, rank: 1 }]);
  assert.equal(d.nctSalt.length, 32);
  assert.equal(d.companionMetaNonce, 'nonce-1');
  assert.equal(d.globalSettings.chatDbLidMigrationTimestamp, 1790000000);
});

test('the content is written to disk, filling in messages that were saved without it', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, '4071.messages.json'),
    JSON.stringify({ OLD: { id: 'OLD', chatId: GROUP, fromMe: false, timestamp: 1 } }));
  const sync = H.decodeHistorySync(historySync([conversation(GROUP, [
    histMsg(msgKey(GROUP, false, 'OLD', THEM), text('first')),
    // The sender only on WebMessageInfo.participant (5), not in the key.
    histMsg(msgKey(GROUP, false, 'NEW'), text('second'), [field(5, WIRE_LEN, s(THEM_LID))])
  ])]));
  H.mergeHistoryToStore(dir, '4071', sync);
  const msgs = JSON.parse(fs.readFileSync(path.join(dir, '4071.messages.json'), 'utf8'));
  assert.equal(msgs.OLD.message.text, 'first');
  assert.equal(msgs.NEW.message.text, 'second');
  assert.equal(msgs.NEW.fromJid, THEM_LID);
  const hist = JSON.parse(fs.readFileSync(path.join(dir, '4071.history.json'), 'utf8'));
  assert.equal(hist.chats[GROUP].messageCount, 1);
});

const photo = (id) => Proto.encodeMessage('image', Proto.encodeImageMessage({
  url: 'https://mmg.whatsapp.net/v/x', mimetype: 'image/jpeg', caption: 'cap ' + id,
  mediaKey: Buffer.alloc(32, 1), fileSha256: Buffer.alloc(32, 2), fileEncSha256: Buffer.alloc(32, 3),
  fileLength: 1000, directPath: '/v/' + id, width: 10, height: 10, jpegThumbnail: crypto.randomBytes(20000)
}));

test('a photo is written without its thumbnail, and with what a download needs', () => {
  const dir = tmp();
  const sync = H.decodeHistorySync(historySync([conversation(THEM, [histMsg(msgKey(THEM, false, 'P'), photo('P'))])]));
  // The event still has the thumbnail.
  assert.equal(sync.conversations[0].messages[0].message.jpegThumbnail.length, 20000);
  H.mergeHistoryToStore(dir, '4071', sync);
  const raw = fs.readFileSync(path.join(dir, '4071.messages.json'), 'utf8');
  const m = JSON.parse(raw).P.message;
  assert.equal(m.jpegThumbnail, undefined);
  assert.equal(Buffer.from(m.mediaKey, 'base64').length, 32);
  assert.equal(m.directPath, '/v/P');
  assert.equal(m.caption, 'cap P');
  assert.ok(raw.length < 2000, 'written compact and small: ' + raw.length);
});

test('a large messages.json from 5.41.3 loses its thumbnails, and nothing else, when next read', () => {
  const dir = tmp();
  const thumb = crypto.randomBytes(20000).toString('base64');
  const longText = 'x'.repeat(10000);
  const old = {};
  for (let i = 0; i < 300; i++) {
    old['P' + i] = { id: 'P' + i, chatId: THEM, message: { type: 'image', caption: 'c' + i, jpegThumbnail: thumb,
      mediaKey: Buffer.alloc(32, 1).toString('base64') } };
  }
  old.T = { id: 'T', chatId: THEM, message: { type: 'text', text: longText } };
  // Indented, as 5.41.3 wrote it, and well over the size read in pieces.
  fs.writeFileSync(path.join(dir, '4071.messages.json'), JSON.stringify(old, null, 2));
  assert.ok(fs.statSync(path.join(dir, '4071.messages.json')).size > 4 * 1048576);
  H.mergeHistoryToStore(dir, '4071', { conversations: [], pushnames: [], lidPnMappings: [] });
  const after = JSON.parse(fs.readFileSync(path.join(dir, '4071.messages.json'), 'utf8'));
  assert.equal(Object.keys(after).length, 301);
  assert.equal(after.P7.message.jpegThumbnail, undefined);
  assert.equal(after.P7.message.caption, 'c7');
  assert.equal(after.P7.message.mediaKey, Buffer.alloc(32, 1).toString('base64'));
  assert.equal(after.T.message.text, longText);
});

// ─── the client ──────────────────────────────────────────────────────────────

function client(dir) {
  dir = dir || tmp();
  const sent = [], emitted = [], persisted = [];
  const c = Object.assign(Object.create(WhalibmobClient.prototype), {
    _mode: 'web', _connected: true,
    _store: { phoneNumber: '40712345678', deviceIndex: 7 },
    _myLid: '112713111982325:7@lid',
    _lidToPn: new Map([['250139683860650', '40799999999']]),
    _pnToLid: new Map([['40799999999', '250139683860650']]),
    _socket: { sendNode: (node) => sent.push(node) },
    _persistStore() { persisted.push(true); },
    _tcTokenStore: new TcTokenStore(path.join(dir, 'tc.json')),
    _msgSecretStore: new MessageSecretStore(path.join(dir, 'ms.json'))
  });
  c.emit = (name, payload) => { emitted.push({ name, payload }); return true; };
  Object.assign(c, { sent, emitted, persisted, dir });
  c.events = (name) => emitted.filter(e => e.name === name).map(e => e.payload);
  c.receipts = () => sent.filter(n => n.description === 'receipt').map(n => n.attrs);
  return c;
}

test('the NCT salt, meta nonce and LID migration time are kept from a history sync', () => {
  const c = client();
  c._storeHistoryAccountData({
    nctSalt: Buffer.alloc(32, 9), companionMetaNonce: 'nonce-1',
    globalSettings: { chatDbLidMigrationTimestamp: 1790000000 }
  });
  assert.equal(c._store.nctSalt, Buffer.alloc(32, 9).toString('base64'));
  assert.equal(c._store.companionMetaNonce, 'nonce-1');
  assert.equal(c._store.lidMigrationTimestamp, 1790000000);
  assert.equal(c.persisted.length, 1);
});

test('message secrets from history are filed by chat, sender and id', () => {
  const c = client();
  const sync = H.decodeHistorySync(historySync([
    conversation(THEM, [
      histMsg(msgKey(THEM, false, 'IN'), withSecret(text('a'), SECRET)),
      histMsg(msgKey(THEM, true, 'OUT'), withSecret(text('b'), SECRET))
    ]),
    conversation(GROUP, [histMsg(msgKey(GROUP, false, 'G', THEM), withSecret(text('c'), SECRET))])
  ]));
  assert.equal(c._storeHistoryMessageSecrets(sync.conversations), 3);
  assert.ok(c.getMessageSecret(THEM, THEM, 'IN').equals(SECRET));
  assert.ok(c.getMessageSecret(THEM, ME, 'OUT').equals(SECRET));
  assert.ok(c.getMessageSecret(GROUP, THEM, 'G').equals(SECRET));
  // Found under the other name of the same person.
  assert.ok(c.getMessageSecret(GROUP, THEM_LID, 'G').equals(SECRET));
  assert.equal(c.getMessageSecret(GROUP, ME, 'G'), null);
});

test('a vote opens without its key when the poll\'s secret was kept', async () => {
  const c = client();
  const sentRaw = [];
  c._sender = { sendRaw: async (to, message) => { sentRaw.push(message); return { id: 'V' }; } };
  c._genMsgId = () => 'IQ';
  await c.sendPollVote(THEM, { id: 'POLL1', sender: THEM, encKey: SECRET }, ['Sushi']);
  const decoded = Proto.decodeMessageContainer(sentRaw[0]);
  c._rememberMessageSecret(THEM, THEM, 'POLL1', SECRET);
  const vote = c.decryptPollVote({ decoded, from: ME, chat: THEM }, { options: ['Pizza', 'Sushi'] });
  assert.deepEqual(vote.selected, ['Sushi']);
  assert.throws(() => client().decryptPollVote({ decoded, from: ME, chat: THEM }), /encKey is required/);
});

test('the secret store survives a restart and keeps only the newest', () => {
  const dir = tmp();
  const a = new MessageSecretStore(path.join(dir, 'ms.json'), { maxEntries: 2 });
  a.put(THEM, THEM, '1', SECRET);
  a.put(THEM, THEM, '2', SECRET);
  a.put('40799999999:3@s.whatsapp.net', THEM, '3', SECRET);   // a device JID is kept bare
  a.flush();
  const b = new MessageSecretStore(path.join(dir, 'ms.json'));
  assert.equal(b.size, 2);
  assert.equal(b.get(THEM, THEM, '1'), null);
  assert.ok(b.get(THEM, THEM, '3').equals(SECRET));
});

// ─── tctokens from history ───────────────────────────────────────────────────

test('a newer history token replaces an older one, an older one changes nothing', () => {
  const c = client();
  const now = Math.floor(Date.now() / 1000);
  c._tcTokenStore.setToken(THEM_LID, s('live'), now - 100);
  c._tcTokenStore.setSenderTimestamp(THEM_LID, now - 50);

  const chat = (token, ts, senderTs) => ({ merged: { chats: { [THEM]: {
    tcToken: s(token).toString('base64'), tcTokenTimestamp: ts, tcTokenSenderTimestamp: senderTs } } } });

  c._seedTcTokensFromHistory(chat('older', now - 1000, now - 900).merged);
  let e = c._tcTokenStore.get(THEM_LID);
  assert.equal(e.token.toString(), 'live');
  assert.equal(e.senderTimestamp, now - 50);

  c._seedTcTokensFromHistory(chat('newer', now - 10, now - 5).merged);
  e = c._tcTokenStore.get(THEM_LID);
  assert.equal(e.token.toString(), 'newer');
  assert.equal(e.senderTimestamp, now - 5);
});

// ─── protocol messages ───────────────────────────────────────────────────────

test('a history sync from our own phone is acted on and answered with hist_sync and peer_msg', () => {
  const c = client();
  const handled = [];
  c._handleHistorySync = (n, id) => handled.push(id);
  const node = new BinaryNode('message', { id: 'H1', category: 'peer' }, null);
  const show = c._handleProtocolMessage(
    { type: 'protocol', subtype: 'history_sync', protocolType: 5, historySyncNotification: {} }, 'H1', node, true);
  assert.equal(show, false);
  assert.deepEqual(handled, ['H1']);
  assert.deepEqual(c.receipts(), [
    { id: 'H1', type: 'hist_sync', to: ME },
    { id: 'H1', type: 'peer_msg', to: ME }
  ]);
});

test('a history sync or a key share from anybody else is ignored', () => {
  const c = client();
  let touched = false;
  c._handleHistorySync = () => { touched = true; };
  c._handleAppStateSyncKeyShare = () => { touched = true; };
  c._handleProtocolMessage({ type: 'protocol', protocolType: 5, historySyncNotification: {} }, 'X',
    new BinaryNode('message', { id: 'X' }, null), false);
  c._handleProtocolMessage({ type: 'protocol', protocolType: 6, appStateSyncKeyShare: { keys: [] } }, 'Y',
    new BinaryNode('message', { id: 'Y' }, null), false);
  assert.equal(touched, false);
  assert.deepEqual(c.receipts(), []);
});

test('a revoke and an edit are for the application; the bookkeeping ones are not', () => {
  const c = client();
  const n = new BinaryNode('message', { id: 'P' }, null);
  assert.equal(c._handleProtocolMessage({ protocolType: 0 }, 'P', n, false), true);
  assert.equal(c._handleProtocolMessage({ protocolType: 3 }, 'P', n, false), true);
  assert.equal(c._handleProtocolMessage({ protocolType: 14 }, 'P', n, false), true);
  for (const t of [4, 5, 6, 7, 16, 17]) assert.equal(c._handleProtocolMessage({ protocolType: t }, 'P', n, true), false);
});

test('an edit carries the new content, decoded', () => {
  // ProtocolMessage { key = 1, type = 2 (14, edit), editedMessage = 14 }
  const pm = Buffer.concat([field(1, WIRE_LEN, msgKey(THEM, true, 'M1')), field(2, WIRE_VARINT, varint(14)),
    field(14, WIRE_LEN, text('corrected'))]);
  const d = Proto.decodeMessageContainer(field(12, WIRE_LEN, pm));
  assert.equal(d.type, 'protocol');
  assert.equal(d.subtype, 'message_edit');
  assert.equal(d.editedMessage.text, 'corrected');
});

// ─── group messages ──────────────────────────────────────────────────────────

function groupClient() {
  const c = client();
  c._resolveRetry = () => {};
  c._captureIncoming = () => {};
  c._senderKeyDecryptWithCandidates = async (_g, _c, buf) => buf;
  return c;
}
const groupMsg = (c, participant, plaintext) => c._decryptGroupMessage({
  node: new BinaryNode('message', { id: 'G1', from: GROUP, participant }, null),
  from: GROUP, participant, fromRaw: GROUP, partRaw: participant, id: 'G1', ts: 1,
  skmsgNode: { content: plaintext }
});

// The delivery receipt goes out with every message that opened.
const reads = c => c.receipts().filter(r => r.type === 'read');

test('a group message we sent from the phone is fromMe and is not marked read', async () => {
  const c = groupClient();
  await groupMsg(c, '40712345678:0@s.whatsapp.net', text('mine'));
  const [m] = c.events('message');
  assert.equal(m.fromMe, true);
  assert.equal(m.decoded.text, 'mine');
  assert.deepEqual(reads(c), []);
});

test('a group message from somebody else is not fromMe and is marked read', async () => {
  const c = groupClient();
  await groupMsg(c, THEM, text('theirs'));
  const [m] = c.events('message');
  assert.equal(m.fromMe, false);
  assert.equal(reads(c).length, 1);
});

test('a revoke in a group reaches the application instead of being dropped', async () => {
  const c = groupClient();
  const pm = Buffer.concat([field(1, WIRE_LEN, msgKey(GROUP, false, 'OLD', THEM)), field(2, WIRE_VARINT, varint(0))]);
  await groupMsg(c, THEM, field(12, WIRE_LEN, pm));
  const [m] = c.events('message');
  assert.equal(m.decoded.type, 'protocol');
  assert.equal(m.decoded.subtype, 'revoke');
  assert.equal(m.decoded.key.id, 'OLD');
  assert.deepEqual(reads(c), []);
});

test('our own account is recognised by the JID the pairing named, too', () => {
  const c = client();
  c._store.phoneNumber = '40700000000';          // a number typed that was not the one paired
  c._myLid = null;
  c._store.me = { id: '40712345678:7@s.whatsapp.net' };
  assert.equal(c._isOwnUser('40712345678:0@s.whatsapp.net'), true);
  assert.equal(c._isOwnUser(THEM), false);
});
