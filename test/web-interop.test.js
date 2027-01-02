'use strict';

// Differences found by putting whalibmob and an independent client on either end
// of the same simulated server and comparing what each sent and understood.

const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode: Node } = require('../lib/BinaryNode');
const { createNewStore } = require('../lib/Store');
const { MessageSender, makeJid, chatJid } = require('../lib/messages/MessageSender');
const { decodeMessageContainer: decode, decodeFields } = require('../lib/proto/MessageProto');

const PN = '40722222222@s.whatsapp.net', LID = '222222222222@lid', LID5 = '222222222222:5@lid';
const ME = '40711111111', MY_LID = '111111111111@lid', GROUP = '120363000000000001@g.us', NL = '120363000000000002@newsletter';

function varint(v) {
  const out = [];
  do { let b = v % 128; v = Math.floor(v / 128); if (v) b |= 0x80; out.push(b); } while (v);
  return Buffer.from(out);
}
const len = (n, b) => { b = Buffer.from(b); return Buffer.concat([varint(n * 8 + 2), varint(b.length), b]); };
const int = (n, v) => Buffer.concat([varint(n * 8), varint(v)]);
const dbl = (n, v) => { const b = Buffer.alloc(8); b.writeDoubleLE(v); return Buffer.concat([varint(n * 8 + 1), b]); };
const cat = (...b) => Buffer.concat(b);
const find = (n, d) => (n && Array.isArray(n.content) ? n.content.find(c => c.description === d) : null) || null;

function client(t, answer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-interop-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  c._store = createNewStore(ME);
  c._myLid = MY_LID.replace('@', ':3@');
  c._connected = true;
  c.sent = [];
  c._socket = { sendNode: n => c.sent.push(n) };
  c._sendIq = async n => { c.sent.push(n); return answer ? answer(n) : new Node('iq', { type: 'result' }, null); };
  c.on('error', () => {});
  return c;
}

function sender() {
  const s = Object.create(MessageSender.prototype);
  s._client = {};
  s.out = [];
  s._sendMessage = async (to, id, buf, type, opts) => { s.out.push({ to, id, buf, type, opts }); return { id }; };
  return s;
}

test('an edit is a new message that names the one it changes', async () => {
  const s = sender();
  const { id } = await s.editMessage('ORIG', PN, 'nou', { mentions: [LID5] });
  const { buf, opts } = s.out[0];
  assert.notEqual(id, 'ORIG');
  assert.equal(opts.edit, '1');
  const d = decode(buf);
  assert.deepEqual([d.type, d.subtype, d.protocolType, d.edited], ['protocol', 'message_edit', 14, true]);
  assert.deepEqual([d.key.remoteJid, d.key.fromMe, d.key.id], [PN, true, 'ORIG']);
  assert.equal(d.editedMessage.text, 'nou');
  assert.deepEqual(d.editedMessage.contextInfo.mentionedJid, [LID]);
  const protocol = decodeFields(decodeFields(decodeFields(decodeFields(buf)[58])[1])[12]);
  assert.ok(Math.abs(protocol[15] - Date.now()) < 60000, 'timestampMS');
});

test('a reaction taken back is marked edit=7, a reaction is not', async () => {
  const s = sender();
  await s.sendReaction(PN, 'M1', '👍');
  await s.sendReaction(PN, 'M1', '');
  assert.deepEqual(s.out.map(o => o.opts.edit), [undefined, '7']);
});

test('the disappearing timer says when it was set', async () => {
  const s = sender();
  await s.sendEphemeralTimerDM(PN, 86400);
  const protocol = decodeFields(decodeFields(s.out[0].buf)[12]);
  assert.equal(protocol[4], 86400);
  assert.ok(Math.abs(protocol[5] - Date.now() / 1000) < 60);
});

test('a chat is a person, whichever device the message came from', async () => {
  assert.equal(chatJid(LID5), LID);
  assert.equal(chatJid('40722222222:12@s.whatsapp.net'), PN);
  assert.equal(chatJid('40722222222'), PN);
  assert.equal(chatJid(GROUP), GROUP);
  assert.equal(chatJid('status@broadcast'), 'status@broadcast');
  assert.equal(makeJid(LID5), LID5, 'the exported makeJid leaves a JID alone');
  const s = sender();
  await s.sendText(LID5, 'x');
  await s.sendReaction(LID5, 'M1', '👍');
  await s.deleteMessage('M1', LID5, true, true);
  assert.deepEqual(s.out.map(o => o.to), [LID, LID, LID]);
  assert.equal(decode(s.out[1].buf).key.remoteJid, LID);
});

test('msg.chat has no device, msg.from keeps it', async t => {
  const c = client(t);
  const got = [];
  c.on('message', m => got.push(m));
  await c._handleMessage(new Node('message', { id: 'A1', from: LID5, type: 'text', t: '1766000000' }, [new Node('body', {}, Buffer.from('x'))]));
  assert.deepEqual([got[0].from, got[0].chat], [LID5, LID]);
});

test('reading is told to the person, delivery to the device', t => {
  const c = client(t);
  c._sendReadReceipt('A1', LID5, null);
  c._sendReadReceipt('A2', GROUP, LID5);
  c._sendDeliveryReceipt('A1', LID5, null);
  c.markRead(LID5, 'A3');
  c.markRead(GROUP, 'A4', { participant: LID5 });
  assert.deepEqual(c.sent.map(n => [String(n.attrs.to), n.attrs.participant ? String(n.attrs.participant) : null]),
    [[LID, null], [GROUP, LID], [LID5, null], [LID, null], [GROUP, LID]]);
});

test('votes in a direct chat are sealed and keyed under the same name', async t => {
  const c = client(t);
  const raw = [];
  c._sender = { sendRaw: async (to, message) => { raw.push({ to, message }); return { id: 'V' }; } };
  const encKey = crypto.randomBytes(32);
  // Their poll, answered in a chat named by its number.
  await c.sendPollVote(PN, { id: 'P1', sender: LID5, encKey }, ['da']);
  let d = decode(raw[0].message);
  assert.deepEqual([d.pollKey.remoteJid, d.pollKey.fromMe], [LID, false]);
  assert.deepEqual(c.decryptPollVote({ decoded: d, from: MY_LID }, { encKey, options: ['da', 'nu'] }).selected, ['da']);
  // Our own poll, once their LID is known: the vote leaves from our LID.
  c._pnToLid.set('40722222222', '222222222222');
  await c.sendPollVote(PN, { id: 'P2', fromMe: true, encKey }, ['nu']);
  d = decode(raw[1].message);
  assert.deepEqual([d.pollKey.remoteJid, d.pollKey.fromMe], [PN, true]);
  assert.deepEqual(c.decryptPollVote({ decoded: d, from: MY_LID }, { encKey, options: ['da', 'nu'] }).selected, ['nu']);
  // Not known: it leaves from our number.
  c._pnToLid.clear();
  await c.sendPollVote(PN, { id: 'P3', fromMe: true, encKey }, ['nu']);
  assert.deepEqual(c.decryptPollVote({ decoded: decode(raw[2].message), from: ME + '@s.whatsapp.net' }, { encKey, options: ['da', 'nu'] }).selected, ['nu']);
});

test('our own number and LID stand for each other', t => {
  const c = client(t);
  assert.equal(c._counterpartJid(ME + '@s.whatsapp.net'), MY_LID);
  assert.equal(c._counterpartJid(MY_LID), ME + '@s.whatsapp.net');
  const secret = crypto.randomBytes(32), kept = new Map();
  c._msgSecretStore = { put: (chat, from, id, v) => kept.set([chat, from, id].join(), v),
    get: (chats, senders, id) => { for (const a of chats) for (const b of senders) if (kept.has([a, b, id].join())) return kept.get([a, b, id].join()); return null; } };
  c._rememberMessageSecret(PN, ME + '@s.whatsapp.net', 'P1', secret);
  assert.deepEqual(c._lookupMessageSecret([PN], MY_LID, 'P1'), secret);
});

test('a forwarded message says so', () => {
  const d = decode(len(6, cat(len(1, 'fw'), len(17, cat(int(21, 2), int(22, 1))))));
  assert.deepEqual(d.contextInfo, { isForwarded: true, forwardingScore: 2 });
});

test('every poll number is a poll, with its context', () => {
  const poll = cat(len(2, 'Q?'), len(3, len(1, 'a')), len(3, len(1, 'b')), int(4, 1), len(5, len(1, 'QUOTED')));
  const secret = crypto.randomBytes(32), info = len(35, len(3, secret));
  for (const n of [49, 60, 64, 111, 119]) {
    const d = decode(cat(len(n, poll), info));
    assert.deepEqual([d.type, d.question, d.options, d.selectableOptionsCount], ['poll', 'Q?', ['a', 'b'], 1], 'field ' + n);
    assert.deepEqual(d.encKey, secret);
    assert.equal(d.contextInfo.stanzaId, 'QUOTED');
  }
  assert.equal(decode(cat(len(93, len(1, len(64, poll))), info)).question, 'Q?', 'V4 wraps one of the others');
});

test('contacts, live location, event, album, video note and document caption are read', () => {
  assert.deepEqual(decode(len(13, cat(len(1, '2 contacts'), len(2, cat(len(1, 'A'), len(16, 'VA'))), len(2, cat(len(1, 'B'), len(16, 'VB')))))),
    { type: 'contacts', displayName: '2 contacts', contacts: [{ displayName: 'A', vcard: 'VA' }, { displayName: 'B', vcard: 'VB' }] });
  const live = decode(len(18, cat(dbl(1, 44.5), dbl(2, 26.1), int(3, 10), len(6, 'aici'), int(7, 3))));
  assert.deepEqual([live.type, live.latitude, live.longitude, live.accuracyInMeters, live.caption, live.sequenceNumber],
    ['liveLocation', 44.5, 26.1, 10, 'aici', 3]);
  const ev = decode(len(75, cat(len(3, 'Ev'), len(4, 'D'), len(5, cat(dbl(1, 1), dbl(2, 2), len(3, 'L'))), len(6, 'J'), int(7, 1766000000), int(8, 1766003600), int(9, 1))));
  assert.deepEqual(ev, { type: 'event', name: 'Ev', description: 'D', location: { latitude: 1, longitude: 2, name: 'L', address: '' },
    joinLink: 'J', startTime: 1766000000, endTime: 1766003600, isCanceled: false, extraGuestsAllowed: true, isScheduleCall: false, reminder: null });
  assert.deepEqual(decode(len(83, cat(int(2, 3), int(3, 1)))), { type: 'album', expectedImageCount: 3, expectedVideoCount: 1 });
  const ptv = decode(len(66, cat(len(2, 'video/mp4'), len(6, crypto.randomBytes(32)))));
  assert.deepEqual([ptv.type, ptv.ptv], ['video', true]);
  assert.equal(decode(len(9, len(2, 'video/mp4'))).ptv, undefined);
  assert.equal(decode(len(53, len(1, len(7, cat(len(8, 'f.pdf'), len(20, 'cap')))))).caption, 'cap');
});

test('every message envelope is opened', () => {
  const inner = len(1, 'salut');
  for (const [n, flag] of [[62], [67, 'botInvoke'], [74], [91], [96, 'groupStatus'], [103, 'groupStatus'], [104], [118, 'spoiler'], [134]]) {
    const d = decode(len(n, len(1, inner)));
    assert.equal(d.text, 'salut', 'field ' + n);
    if (flag) assert.equal(d[flag], true);
  }
});

test('a business profile is asked for by jid and read from its children', async t => {
  const text = (d, v) => new Node(d, {}, Buffer.from(v));
  const c = client(t, () => new Node('iq', { type: 'result' }, [new Node('business_profile', { v: '244' }, [
    new Node('profile', { jid: PN }, [text('address', 'Str. 1'), text('description', 'Pizza'), text('email', 'a@b.ro'),
      text('website', 'https://a.ro'), text('website', 'https://b.ro'),
      new Node('categories', {}, [new Node('category', { id: '7' }, Buffer.from('Restaurant'))]),
      new Node('business_hours', { timezone: 'Europe/Bucharest' }, [
        new Node('business_hours_config', { day_of_week: 'mon', mode: 'specific_hours', open_time: '540', close_time: '1080' }, null)])])])]));
  const p = await c.queryBusinessProfile('40722222222');
  const ask = find(find(c.sent[0], 'business_profile'), 'profile');
  assert.equal(String(ask.attrs.jid), PN);
  assert.equal(ask.attrs.value, undefined);
  assert.deepEqual(p, { jid: PN, description: 'Pizza', email: 'a@b.ro', website: 'https://a.ro', websites: ['https://a.ro', 'https://b.ro'],
    address: 'Str. 1', category: 'Restaurant', categories: [{ id: '7', name: 'Restaurant' }],
    businessHours: { timezone: 'Europe/Bucharest', config: [{ dayOfWeek: 'mon', mode: 'specific_hours', openTime: '540', closeTime: '1080' }] } });
  assert.equal(await client(t, () => new Node('iq', { type: 'result' }, [new Node('business_profile', {}, null)])).queryBusinessProfile(PN), null);
});

test('channels are created and read with their own queries', async t => {
  const channel = { id: NL, state: { type: 'ACTIVE' }, viewer_metadata: { mute: 'OFF', role: 'OWNER' },
    thread_metadata: { creation_time: '1766000000', invite: 'CODE', name: { text: 'Stiri', id: '1' }, description: { text: 'D' },
      subscribers_count: '12', verification: 'UNVERIFIED' } };
  const want = { jid: NL, name: 'Stiri', description: 'D', subscriberCount: 12, creationTime: 1766000000,
    inviteCode: 'CODE', verified: false, role: 'owner', muted: false };
  const answer = data => () => new Node('iq', { type: 'result' }, [new Node('result', {}, Buffer.from(JSON.stringify({ data })))]);
  const asked = c => { const q = find(c.sent[0], 'query'); return [q.attrs.query_id, JSON.parse(q.content.toString()).variables]; };

  let c = client(t, answer({ xwa2_newsletter_create: channel }));
  assert.deepEqual(await c.createNewsletter('Stiri', 'D'), want);
  assert.deepEqual(asked(c), ['6234210096708695', { newsletter_input: { name: 'Stiri', description: 'D' } }]);

  c = client(t, answer({ xwa2_newsletter: channel }));
  assert.deepEqual(await c.queryNewsletterMetadata(NL), want);
  assert.equal(asked(c)[0], '6563316087068696');
  assert.deepEqual(asked(c)[1].input, { key: NL, type: 'JID' });
  assert.equal(await client(t, answer({ xwa2_newsletter: null })).queryNewsletterMetadata(NL), null);
});

test('a refused channel call throws instead of passing for done', async t => {
  const no = () => new Node('iq', { type: 'result' }, [new Node('result', {}, Buffer.from(JSON.stringify({ data: null, errors: [{ message: 'Not allowed' }] })))]);
  for (const call of [c => c.joinNewsletter(NL), c => c.leaveNewsletter(NL), c => c.changeNewsletterDescription(NL, 'x'),
    c => c.createNewsletter('x'), c => c.queryNewsletterMetadata(NL)]) {
    await assert.rejects(call(client(t, no)), /Not allowed/);
  }
});

test('a protobuf group is stepped over, and a broken one ends the reading', () => {
  const tag = (n, w) => varint(n * 8 + w);
  const group = cat(tag(19, 3), int(1, 7), tag(6, 3), tag(3, 5), Buffer.alloc(4), len(4, 'x'), tag(2, 1), Buffer.alloc(8), tag(6, 4), tag(19, 4));
  assert.equal(decode(cat(group, len(1, 'dupa'))).text, 'dupa');
  assert.equal(decode(cat(tag(19, 3), tag(18, 4), len(1, 'x'))).type, 'unknown');
  assert.equal(decode(cat(tag(19, 3), int(1, 1))).type, 'unknown');
  assert.equal(decode(cat(...Array(5000).fill(tag(19, 3)))).type, 'unknown', 'depth is bounded');
});
