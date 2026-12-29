'use strict';

// What a linked device does with the history the phone hands it: it survives a
// bad moment of the network, goes through the proxy, and keeps all of it.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const EventEmitter = require('node:events');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const { WhalibmobClient } = require('../lib/Client');
const { MessageSecretStore } = require('../lib/messages/MessageSecretStore');
const { encryptMedia } = require('../lib/MediaService');
const H = require('../lib/HistorySyncHandler');
const { field, varint } = require('../lib/proto/MessageProto');

const INT = 0, LEN = 2, LID = '222222222222@lid', PN = '40722222222@s.whatsapp.net', GROUP = '120363000000000001@g.us', PHONE = '40711111111';
const str   = (n, s) => field(n, LEN, Buffer.from(s));
const num   = (n, v) => field(n, INT, varint(v));
const msg   = (n, ...parts) => field(n, LEN, Buffer.concat(parts));
const pause = ms => new Promise(r => setTimeout(r, ms));

const key  = (chat, id, participant) => [str(1, chat), str(3, id), ...(participant ? [str(4, participant)] : [])];
const info = (chat, id, body, ...more) => Buffer.concat([msg(1, ...key(chat, id)), msg(2, body), num(3, 1766000000), ...more]);
const conv = (chat, ...infos) => msg(2, str(1, chat), ...infos.map(i => msg(2, field(1, LEN, i))));
const says = t => str(1, t);

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-hist-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function client(t) {
  const c = new WhalibmobClient({ sessionDir: folder(t), refreshVersion: false });
  c._mode = 'web'; c._historyPauseMs = 1; c._sessionDir = folder(t);
  c._store = { phoneNumber: PHONE, me: { id: PHONE + ':3@s.whatsapp.net', lid: '111111111111:3@lid' } }; c._myLid = '111111111111:3@lid';
  c._msgSecretStore = new MessageSecretStore(path.join(c._sessionDir, 's.json'));
  c.on('error', () => {});
  c.seen = []; c.failed = [];
  c.on('history_sync', r => c.seen.push(r)); c.on('history_sync_error', e => c.failed.push(e));
  c.done = async n => { while (c.seen.length + c.failed.length < n) await pause(2); };
  c.file = kind => JSON.parse(fs.readFileSync(path.join(c._sessionDir, c._sessionFilePrefix() + kind), 'utf8'));
  return c;
}

const inline = (...parts) => ({ syncType: 0, initialHistBootstrapInlinePayload: zlib.deflateSync(Buffer.concat([num(1, 0), ...parts])) });

// A chunk as the phone uploads it, and a media server that answers `script` in
// turn: a status, a network error, or the file.
function served(t, name, parts, script) {
  const mediaKey = crypto.randomBytes(32);
  const { encrypted, sha256Enc, sha256Plain } = encryptMedia(zlib.deflateSync(Buffer.concat([num(1, 3), ...parts])), mediaKey, 'WhatsApp History Keys');
  const asked = [], real = https.get;
  t.after(() => { https.get = real; });
  https.get = (url, opts, cb) => {
    const at = asked.push({ host: new URL(url).hostname, agent: opts.agent }) - 1, step = script[Math.min(at, script.length - 1)];
    const req = Object.assign(new EventEmitter(), { setTimeout() { return req; }, destroy(e) { req.emit('error', e); } });
    setImmediate(() => {
      if (step === 'reset') return req.emit('error', Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }));
      const res = Object.assign(new EventEmitter(), { statusCode: step === 'cut' ? 200 : step, headers: {}, resume() {} });
      cb(res);
      if (step === 'cut') { res.emit('data', encrypted.subarray(0, 20)); return res.emit('aborted'); }
      res.emit('data', encrypted); res.emit('end');
    });
    return req;
  };
  return { asked, notification: { syncType: 3, directPath: '/v/' + name, mediaKey, fileEncSha256: sha256Enc, fileSha256: sha256Plain } };
}

test('a chunk is downloaded again after the network failed, from the next host in the end', async t => {
  const c = client(t); c._sender = { _mediaHosts: ['media.one', { hostname: 'media.two' }], deleteMedia: async () => true };
  const s = served(t, 'a', [conv(LID, info(LID, 'A', says('sosit')))], ['reset', 503, 'cut', 429, 'reset', 'reset', 200]);
  c._handleHistorySync(s.notification, 'M1'); await c.done(1);
  assert.deepEqual(c.failed, []);
  assert.equal(c.file('.messages.json').A.message.text, 'sosit');
  assert.deepEqual(s.asked.map(a => a.host), [...Array(5).fill('mmg.whatsapp.net'), 'media.one', 'media.one']);
});

test('a chunk that is gone is asked for once, and the event names the message that announced it', async t => {
  const c = client(t), s = served(t, 'b', [], [404]);
  c._handleHistorySync(s.notification, 'M2'); await c.done(1);
  assert.equal(s.asked.length, 1);
  assert.equal(c.failed[0].err.output.statusCode, 404);
  assert.equal(c.failed[0].msgId, 'M2');
});

test('the history goes through the proxy', async t => {
  const socks = require('../lib/socks'), real = socks.proxyAgent, agent = {};
  socks.proxyAgent = () => agent; t.after(() => { socks.proxyAgent = real; });
  const c = client(t), s = served(t, 'c', [], [200]);
  c._handleHistorySync(s.notification, 'M3'); await c.done(1);
  assert.equal(s.asked[0].agent, agent);
});

test('chunks are read one at a time, in order, and one that fails does not hold up the rest', async t => {
  const c = client(t), real = https.get, order = []; let open = 0, most = 0;
  t.after(() => { https.get = real; });
  https.get = (url, _o, cb) => {
    open++; most = Math.max(most, open); order.push(url.slice(-1));
    const req = Object.assign(new EventEmitter(), { setTimeout() { return req; } });
    setTimeout(() => { open--; cb(Object.assign(new EventEmitter(), { statusCode: 404, headers: {}, resume() {} })); }, 5);
    return req;
  };
  c.once('history_sync_error', () => { throw new Error('the bot'); });
  for (const n of ['1', '2', '3']) c._handleHistorySync({ syncType: 3, directPath: '/v/' + n, mediaKey: Buffer.alloc(32) }, n);
  c._handleHistorySync(inline(conv(LID, info(LID, 'B', says('la urma')))), '4');
  while (!c.seen.length) await pause(2);
  assert.equal(most, 1);
  assert.deepEqual(order, ['1', '2', '3']);
  assert.equal(c.file('.messages.json').B.message.text, 'la urma');
});

test('what waits when the link is dropped is not written for the next one', async t => {
  const c = client(t);
  c._handleHistorySync(inline(conv(LID, info(LID, 'C', says('vechi')))), '1');
  c._historyLink = 1; await pause(30);
  assert.equal(c.seen.length, 0);
  assert.deepEqual(fs.readdirSync(c._sessionDir), []);
});

test('the secret beside a message is kept, so a vote on an old poll can be opened', async t => {
  const c = client(t), secret = crypto.randomBytes(32), poll = msg(49, str(2, 'q'), msg(3, str(1, 'da')), msg(3, str(1, 'nu')));
  const votes = msg(45, msg(1, ...key(LID, 'V1')), msg(2, field(1, LEN, crypto.createHash('sha256').update('nu').digest())), num(3, 5));
  c._handleHistorySync(inline(conv(LID, info(LID, 'POLL', poll, field(49, LEN, secret), votes))), '1'); await c.done(1);
  assert.ok(Buffer.from(c._lookupMessageSecret([LID], LID, 'POLL')).equals(secret));
  const m = c.seen[0].conversations[0].messages[0];
  assert.ok(m.message.messageSecret.equals(secret));
  assert.deepEqual(m.pollVotes.map(v => [v.key.id, v.selected, v.votedAt]), [['V1', ['nu'], 5]]);
  assert.deepEqual(c.file('.messages.json').POLL.pollVotes[0].selected, ['nu']);
});

test('one id in two chats keeps both messages; one chat under both its names keeps one', async t => {
  const c = client(t);
  c._handleHistorySync(inline(conv(LID, info(LID, 'SAME', says('unu'))), conv('5@lid', info('5@lid', 'SAME', says('doi'))),
    msg(15, str(1, PN), str(2, LID))), '1');
  c._handleHistorySync(inline(conv(PN, info(PN, 'SAME', says('unu')))), '2');
  c._handleHistorySync(inline(conv('5@lid', info('5@lid', 'SAME', says('doi')))), '3'); await c.done(3);
  const m = c.file('.messages.json');
  assert.deepEqual(Object.entries(m).map(([k, v]) => [k, v.id, v.chatId, v.message.text]),
    [['SAME', 'SAME', LID, 'unu'], ['SAME|5@lid', 'SAME', '5@lid', 'doi']]);
  assert.equal(c.file('.history.json').chats['5@lid'].messageCount, 1);
});

test('statuses, reactions, calls, past members and inline contacts are read and kept', async t => {
  const c = client(t);
  const status = Buffer.concat([msg(1, str(1, 'status@broadcast'), str(3, 'ST'), str(4, LID)), msg(2, says('status')), num(3, 7)]);
  const like   = text => msg(41, msg(1, ...key(LID, 'R1')), str(2, text), num(4, 9));
  const calls  = msg(13, num(1, 4), num(4, 30), num(5, 8), num(6, 1), num(7, 1), str(11, 'CALL'), str(12, LID), msg(14, str(1, LID), num(2, 0)));
  const past   = msg(12, str(1, GROUP), msg(2, str(1, LID), num(2, 1), num(3, 6)), msg(2, str(1, '5@lid'), num(3, 6)));
  const person = msg(20, str(1, PN), str(2, LID), str(3, 'Ana Pop'), str(4, 'Ana'));
  c._handleHistorySync(inline(conv(LID, info(LID, 'M', says('x'), like('👍'))), field(3, LEN, status), calls, past, person), '1');
  c._handleHistorySync(inline(conv(LID, info(LID, 'M', says('x'), like('❤️')))), '2'); await c.done(2);
  const r = c.seen[0], h = c.file('.history.json'), m = c.file('.messages.json');
  assert.deepEqual(r.statuses.map(s => [s.key.id, s.message.text]), [['ST', 'status']]);
  assert.deepEqual([m.ST.chatId, m.ST.fromJid, h.chats['status@broadcast']], ['status@broadcast', LID, undefined]);
  assert.equal(r.conversations[0].messages[0].reactions[0].text, '👍');
  assert.equal(m.M.reactions[0].text, '❤️', 'the later sync has the last word');
  assert.deepEqual(r.calls[0], { callId: 'CALL', result: 'missed', callType: 'regular', startTime: 8, duration: 30, isIncoming: true,
    isVideo: true, isCallLink: false, creatorJid: LID, groupJid: null, participants: [{ jid: LID, result: 'connected' }] });
  assert.equal(h.calls.CALL.result, 'missed');
  assert.deepEqual(h.pastParticipants[GROUP], [{ jid: LID, reason: 'removed', leftAt: 6 }, { jid: '5@lid', reason: 'left', leftAt: 6 }]);
  assert.equal(r.inlineContacts[0].fullName, 'Ana Pop');
  assert.equal(h.inlineContacts[LID].firstName, 'Ana');
  assert.equal((h.contacts[LID] || {}).name, undefined, 'who a status goes to is not changed');
});

test('a push name of "-" is no name', async t => {
  const c = client(t);
  c._handleHistorySync(inline(msg(7, str(1, PN), str(2, 'Ana')), msg(7, str(1, '5@s.whatsapp.net'), str(2, '-'))), '1'); await c.done(1);
  assert.deepEqual(c.file('.history.json').pushNames, { [PN]: 'Ana' });
  assert.deepEqual(c.seen[0].pushNames.map(p => p.pushname), ['Ana']);
});

test('a history without any of this gives empty lists', () => {
  const r = H.decodeHistorySync(num(1, 0));
  assert.deepEqual([r.statuses, r.calls, r.pastParticipants, r.inlineContacts], [[], [], [], []]);
});
