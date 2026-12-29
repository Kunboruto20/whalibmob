'use strict';

// Behaviour the documentation audit found wrong in the code, one test each.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');
const { spawnSync, spawn } = require('node:child_process');

const wa = require('..');
const BinaryNode = require('../lib/BinaryNode');
const Node = BinaryNode.BinaryNode || BinaryNode;
const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { createNewStore, saveStore, loadStore } = require('../lib/Store');
const { getCountryMeta } = require('../lib/Registration');
const { applyFlashFilter, codeForSubmission } = require('../lib/Registration')._verify;
const { buildLoginPayload, loginPhone } = require('../lib/noise');
const { decodeMessageContainer, decodeFields } = require('../lib/proto/MessageProto');
const { LoginFailure, ReachoutTimelock } = wa;

const ME    = '40711111111';
const GROUP = '120363000000000001@g.us';
const A     = '40722222222@s.whatsapp.net';
const B     = '40733333333@s.whatsapp.net';
// A JID as the decoder hands it over: an object, not a string.
const jid = s => ({ toString: () => s, user: s.split('@')[0], server: s.split('@')[1] });

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-fixes-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function client(t, answer) {
  const c = new WhalibmobClient({ sessionDir: tmp(t), refreshVersion: false, syncAbPropsOnConnect: false });
  c._store = createNewStore(ME);
  c._connected = true;
  c.sent = [];
  c._socket = { sendNode: n => c.sent.push(n) };
  c._sendIq = async n => { c.sent.push(n); return answer ? answer(n) : new Node('iq', { type: 'result' }, null); };
  c.on('error', () => {});
  return c;
}
const events = (c, name) => { const got = []; c.on(name, e => got.push(e)); return got; };
const refused = () => new Node('iq', { type: 'error' }, [new Node('error', { code: '403', text: 'forbidden' }, null)]);

function sender(sentCache) {
  const s = Object.create(MessageSender.prototype);
  s._client = { _sentMsgCache: sentCache || new Map() };
  s.out = [];
  s._sendMessage = async (to, id, buf, type, opts) => { s.out.push({ to, buf, type, opts }); return { id }; };
  s._uploadMedia = async () => ({ url: 'u', directPath: 'd', mediaKey: Buffer.alloc(32, 1),
    fileSha256: Buffer.alloc(32, 2), fileEncSha256: Buffer.alloc(32, 3), fileLength: 1 });
  s._toMediaBuffer = () => Buffer.from('x');
  return s;
}
const last = s => s.out[s.out.length - 1].buf;

// ─── events ──────────────────────────────────────────────────────────────────

test('presence.from is a string', t => {
  const c = client(t), got = events(c, 'presence');
  c._handlePresence(new Node('presence', { from: jid(A) }, null));
  assert.deepEqual(got, [{ from: A, available: true, lastSeen: null }]);
});

test('media_retry names the chat and the sender by string', t => {
  const c = client(t), got = events(c, 'media_retry');
  c._processNotification(new Node('notification', { from: jid(A), type: 'mediaretry', id: 'n', t: '1' },
    [new Node('rmr', { jid: jid(GROUP), from_me: 'false', participant: jid(A) }, null)]));
  assert.equal(got[0].chatJid, GROUP);
  assert.equal(got[0].participant, A);
});

test('a temporary ban passes on what the server said, refused at login or later', t => {
  const c = client(t), got = events(c, 'temporary_ban');
  c.disconnect = () => {};
  c._handleFailure(new Node('failure', { reason: '402', code: '101', expire: '60', message: 'spam', url: 'https://x' }, null));
  c._onSocketError(Object.assign(new Error('x'), { code: '402', banCode: '101', banExpireSecs: 60, details: { message: 'spam', url: 'https://x' } }));
  for (const { code, message, url } of got) assert.deepEqual([code, message, url], ['101', 'spam', 'https://x']);
  assert.equal(got.length, 2);
});

test('group_update names the group by string, keeps a demoted member and drops the cached metadata', t => {
  const c = client(t), got = events(c, 'group_update');
  c._groupMetaCache.set(GROUP, { stale: true });
  c._groupMembers.set(GROUP, new Set([A, B]));
  const send = (tag) => c._processGroupUpdate(new Node('notification', { from: jid(GROUP), participant: jid(B), t: '1700000000' },
    [new Node(tag, {}, [new Node('participant', { jid: jid(A) }, null)])]));
  send('demote');
  assert.deepEqual(got[0], { type: 'demote', groupJid: GROUP, actor: B, participants: [A], timestamp: 1700000000 });
  assert.ok(c._groupMembers.get(GROUP).has(A), 'a demoted admin is still in the group');
  assert.equal(c._groupMetaCache.get(GROUP), undefined);
  send('remove');
  assert.ok(!c._groupMembers.get(GROUP).has(A));
});

test('group_update reports the settings by the tags the server sends', t => {
  const c = client(t), got = events(c, 'group_update');
  c._processGroupUpdate(new Node('notification', { from: jid(GROUP), t: '1' }, [
    new Node('locked', {}, null), new Node('not_announcement', {}, null),
    new Node('ephemeral', { expiration: '86400' }, null), new Node('subject', { subject: 'New' }, null),
    new Node('description', { id: 'x' }, [new Node('body', {}, Buffer.from('About'))]),
    new Node('member_add_mode', {}, Buffer.from('admin_add')),
    new Node('membership_approval_mode', {}, [new Node('group_join', { state: 'on' }, null)]),
    new Node('something_new', {}, null)
  ]));
  assert.deepEqual(got.map(({ groupJid, actor, timestamp, ...e }) => e), [
    { type: 'restrict', enabled: true }, { type: 'announce', enabled: false },
    { type: 'ephemeral', expiration: 86400 }, { type: 'subject', subject: 'New' },
    { type: 'description', description: 'About' }, { type: 'member_add_mode', mode: 'admin_add' },
    { type: 'membership_approval_mode', enabled: true }
  ]);
});

test('a receipt for several messages names them all', t => {
  const c = client(t), got = events(c, 'receipt');
  c._handleReceipt(new Node('receipt', { id: 'M1', from: jid(GROUP), participant: jid(A), type: 'read' },
    [new Node('list', {}, [new Node('item', { id: 'M2' }, null), new Node('item', { id: 'M3' }, null)])]));
  assert.deepEqual(got[0], { id: 'M1', ids: ['M1', 'M2', 'M3'], from: GROUP, participant: A, type: 'read', ts: 0 });
});

test('both identity notifications give the same payload', t => {
  const c = client(t), got = events(c, 'identity_change');
  c._purgeContactSessions = () => {};
  c._reissueTcTokenAfterIdentityChange = () => {};
  c._processNotification(new Node('notification', { from: jid(A), type: 'identity', t: '5', id: 'n' }, []));
  c._handleIdentityChange(new Node('notification', { from: jid(A), type: 'encrypt', t: '5' }, []));
  assert.equal(got.length, 2);
  for (const e of got) assert.deepEqual(e, { jid: A, user: A.split('@')[0], ts: 5 });
});

// ─── groups and communities ──────────────────────────────────────────────────

test('a refused group change throws with the server\'s code, and silence is a 408', async t => {
  const calls = c => [c.changeGroupSubject(GROUP, 'x'), c.changeGroupDescription(GROUP, 'x', { prevId: null }),
    c.leaveGroup(GROUP), c.changeEphemeralTimer(GROUP, 0), c.deactivateCommunity(GROUP)];
  for (const [answer, status] of [[refused, 403], [() => null, 408]]) {
    const c = client(t, answer);
    for (const r of await Promise.allSettled(calls(c))) {
      assert.equal(r.status, 'rejected');
      assert.equal(r.reason.output.statusCode, status);
    }
  }
  const ok = await Promise.all(calls(client(t)));
  assert.ok(ok.every(r => r.attrs.type === 'result'));
});

test('linkGroupsToCommunity names the groups by jid and reports only what was linked', async t => {
  await assert.rejects(client(t, refused).linkGroupsToCommunity(GROUP, '1@g.us'), /403/);
  const c = client(t, () => new Node('iq', { type: 'result' }, [new Node('links', {}, [
    new Node('link', { link_type: 'sub_group' }, [
      new Node('group', { jid: jid('1@g.us') }, null), new Node('group', { jid: jid('2@g.us'), error: '406' }, null)])])]));
  assert.deepEqual(await c.linkGroupsToCommunity(GROUP, ['1@g.us', '2@g.us']), ['1@g.us']);
  assert.equal(String(c.sent[0].content[0].content[0].content[0].attrs.jid), '1@g.us');
});

test('refreshGroupMembers asks the server although the metadata is cached', async t => {
  const c = client(t, () => new Node('iq', {}, [new Node('group', { id: '120363000000000001' },
    [new Node('participant', { jid: jid(A) }, null)])]));
  c._groupMetaCache.set(GROUP, { participants: [], addressingMode: 'pn' });
  assert.deepEqual((await c.refreshGroupMembers(GROUP)).map(p => p.jid), [A]);
});

// ─── messages ────────────────────────────────────────────────────────────────

test('a forwarded message is marked as forwarded', async () => {
  const s = sender();
  await s.forwardDecodedMessage(A, { type: 'text', text: 'hi' });
  const ctx = decodeFields(decodeFields(decodeFields(last(s))[6])[17]);
  assert.equal(Number(ctx[21]), 1);
  assert.equal(Number(ctx[22]), 1);
});

test('reactions and admin deletes name the sender in a group, and are read back', async () => {
  const s = sender();
  await s.sendReaction(GROUP, 'M1', '👍', { participant: '40722222222:7@s.whatsapp.net' });
  const d = decodeMessageContainer(last(s));
  assert.equal(d.emoji, '👍');
  assert.deepEqual(d.key, { remoteJid: GROUP, fromMe: false, id: 'M1', participant: A });
  await s.sendReaction(A, 'M1', '', { fromMe: true, participant: B });
  const gone = decodeMessageContainer(last(s));
  assert.equal(gone.emoji, '');
  assert.equal(gone.key.fromMe, true);
  assert.equal(gone.key.participant, undefined, 'a direct chat names nobody');
  await s.deleteMessage('M2', GROUP, false, true, { participant: A });
  assert.equal(decodeMessageContainer(last(s)).key.participant, A);
  assert.equal(s.out[s.out.length - 1].opts.edit, '8');
});

test('a sender is named the way the group names its members', async () => {
  const s = sender(), LID = '123456789@lid';
  s._client._pnToLid = new Map([['40722222222', '123456789']]);
  s._client._lidToPn = new Map([['123456789', '40722222222']]);
  s._client._groupAddressingMode = new Map([[GROUP, 'lid']]);
  const named = async who => {
    await s.sendReaction(GROUP, 'M1', '👍', { participant: who });
    return decodeMessageContainer(last(s)).key.participant;
  };
  assert.equal(await named(A), LID);
  assert.equal(await named(LID), LID);
  assert.equal(await named(B), B, 'no pairing known: as it was given');
  await s.sendReply(GROUP, 'X', '40722222222', 'answer');
  assert.equal(decodeFields(decodeFields(decodeFields(last(s))[6])[17])[2].toString(), LID);
  s._client._groupAddressingMode.set(GROUP, 'pn');
  assert.equal(await named(LID), A);
});

test('a reply carries what it quotes', async () => {
  const own = sender();
  await own.sendText(A, 'mine');
  const s = sender(new Map([['MINE', { plaintext: last(own) }]]));
  const quoted = async (id, opts) => {
    await s.sendReply('40722222222', id, '40722222222', 'answer', opts);
    const d = decodeMessageContainer(last(s));
    assert.equal(d.text, 'answer');
    const ctx = decodeFields(decodeFields(decodeFields(last(s))[6])[17]);
    assert.equal(ctx[2].toString(), A);
    return ctx[3] ? decodeMessageContainer(ctx[3]) : null;
  };
  assert.equal((await quoted('MINE')).text, 'mine');
  assert.equal((await quoted('X', { quoted: 'theirs' })).text, 'theirs');
  assert.equal((await quoted('X', { quoted: { decoded: { type: 'text', text: 'event' } } })).text, 'event');
  const image = await quoted('X', { quoted: { type: 'image', caption: 'cat', url: 'u', directPath: 'd', mediaKey: Buffer.alloc(32),
    fileSha256: Buffer.alloc(32), fileEncSha256: Buffer.alloc(32), fileLength: 5, mimetype: 'image/png' } });
  assert.equal(image.type, 'image');
  assert.equal(image.caption, 'cat');
  assert.equal(await quoted('X'), null, 'nothing known about it: only the id');
});

test('a quote leaves out what it quoted itself, and the content of a view-once', async () => {
  const cache = new Map(), s = sender(cache), send = s._sendMessage;
  s._sendMessage = async (to, id, buf, ...rest) => { cache.set(id, { plaintext: buf }); return send(to, id, buf, ...rest); };
  let { id } = await s.sendText(A, 'first');
  const sizes = [];
  for (let i = 0; i < 6; i++) { ({ id } = await s.sendReply(A, id, A, 'answer ' + i)); sizes.push(last(s).length); }
  assert.ok(sizes[5] - sizes[1] < 5, 'a run of replies does not grow: ' + sizes);
  const quoted = () => decodeFields(decodeFields(decodeFields(last(s))[6])[17])[3];
  assert.equal(decodeMessageContainer(quoted()).text, 'answer 4');
  await s.sendReply(A, 'V', A, 'hm', { quoted: { decoded: { type: 'image', viewOnce: true, mediaKey: Buffer.alloc(32, 7), url: 'u' } } });
  assert.equal(quoted(), undefined);
  assert.ok(!last(s).includes(Buffer.alloc(32, 7)));
});

test('documents and audio take their type from the file name', async () => {
  const s = sender();
  const mime = async (fn) => { await fn(); return decodeMessageContainer(last(s)).mimetype; };
  assert.equal(await mime(() => s.sendDocument(A, './r.pdf')), 'application/pdf');
  assert.equal(await mime(() => s.sendDocument(A, Buffer.from('x'), { fileName: 'r.docx' })),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(await mime(() => s.sendDocument(A, Buffer.from('x'))), 'application/octet-stream');
  assert.equal(await mime(() => s.sendAudio(A, './s.mp3')), 'audio/mpeg');
  assert.equal(await mime(() => s.sendAudio(A, './s.mp3', { ptt: true })), 'audio/ogg; codecs=opus');
  assert.equal(await mime(() => s.sendAudio(A, './s.mp3', { mimetype: 'audio/x' })), 'audio/x');
  assert.equal(await mime(() => s.sendAudio(A, './s.mp4')), 'audio/mp4', 'sent as audio, never announced as a video');
  assert.equal(await mime(() => s.sendAudio(A, './s.webm')), 'audio/mp4');
});

test('markMessagePlayed takes a bare number and a group member', t => {
  const c = client(t);
  c.markMessagePlayed('M', '40722222222');
  c.markMessagePlayed('M', GROUP, A);
  assert.equal(String(c.sent[0].attrs.to), A);
  assert.equal(c.sent[0].attrs.participant, undefined);
  assert.equal(String(c.sent[1].attrs.participant), A);
});

test('the resend after a 463 carries the token that came in', async () => {
  const s = Object.create(MessageSender.prototype);
  const nodes = [];
  let token = null;
  const client = {
    _pendingAcks: new Map(), _inFlight463Recoveries: new Set(),
    _tcTokenStore: { get: () => token },
    _resolveTcTokenJid: String, _resolveTcTokenIssuanceJid: String,
    _issuePrivacyTokens: async () => null,
    _storeTcTokenFromIqResult: () => { token = { token: Buffer.from('fresh'), timestamp: Math.floor(Date.now() / 1000) }; }
  };
  Object.defineProperty(s, '_client', { value: client });
  const socket = { sendNode: n => { nodes.push(n);
    setImmediate(() => client._pendingAcks.get(n.attrs.id)(nodes.length === 1 ? { error: '463', from: A } : { t: '1' })); } };
  Object.defineProperty(s, '_socket', { value: socket });
  await s._dispatchAndAck(new Node('message', { id: 'ONE', to: A },
    [new Node('enc', {}, Buffer.from('e')), new Node('cstoken', {}, Buffer.from('old'))]), 'ONE');
  assert.deepEqual(nodes[1].content.map(n => n.description), ['enc', 'tctoken']);
  assert.equal(nodes[1].content[1].content.toString(), 'fresh');
  assert.notEqual(nodes[1].attrs.id, 'ONE');
});

test('media requests announce the session\'s version', () => {
  const { mediaDevice } = require('../lib/MediaService');
  const d = mediaDevice({ device: { os: 'ios', model: 'x' }, version: '2.26.50.1' });
  assert.deepEqual(d, { os: 'ios', model: 'x', version: '2.26.50.1' });
  assert.equal(mediaDevice(null), undefined);
});

// ─── account state ───────────────────────────────────────────────────────────

test('a restriction with no end time does not end by itself', () => {
  const state = ReachoutTimelock.parseTimelockPayload({ is_active: true }, { now: 1000 });
  assert.equal(ReachoutTimelock.describe(state, 1000 + 3600e3).active, true);
  const timed = ReachoutTimelock.parseTimelockPayload({ is_active: true, time_enforcement_ends: '2' });
  assert.equal(ReachoutTimelock.describe(timed, 3000).active, false);
});

test('a login refusal says what it means to a phone and to a companion, with the server\'s details', t => {
  assert.match(LoginFailure.describeFailure('406', false).text, /new login/);
  assert.match(LoginFailure.describeFailure('403', false).text, /policy/);
  assert.match(LoginFailure.describeFailure('403', true).text, /primary device/);
  assert.equal(LoginFailure.describeFailure('416', false).spent, true);
  const c = client(t), got = events(c, 'auth_failure');
  c.disconnect = () => {};
  c._handleFailure(new Node('failure', { reason: '403', vt: '7', violation_reason: 'spam', appeal_token: 'tok' }, null));
  const { reason, loggedOut, violationType, violationReason, appealToken, message } = got[0];
  assert.deepEqual([reason, loggedOut, violationType, violationReason, appealToken], ['403', true, '7', 'spam', 'tok']);
  assert.match(message, /blocked/);
});

test('a companion keeps its app-state keys apart from the registered number\'s', t => {
  const c = client(t), dir = tmp(t), key = id => ({ keys: [{ keyId: id, keyData: Buffer.alloc(32, 1), timestamp: 1 }] });
  c._sessionDir = dir;
  const shared = path.join(dir, ME + '.appStateKeys.json'), own = path.join(dir, ME + '.web.appStateKeys.json');
  c._handleAppStateSyncKeyShare(key('aa'));
  assert.ok(fs.existsSync(shared));
  c._mode = 'web';
  assert.ok(c._appStateKeys().aa, 'a key kept in the old place is still found');
  assert.ok(fs.existsSync(own) && !fs.existsSync(shared));
  c._handleAppStateSyncKeyShare(key('bb'));
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(own))), ['aa', 'bb']);

  fs.rmSync(own);
  fs.writeFileSync(shared, JSON.stringify({ cc: { keyData: Buffer.alloc(32).toString('base64'), timestamp: 1, source: 'primary_bootstrap' } }));
  assert.deepEqual(c._appStateKeys(), {}, 'the keys the number made for itself are not a companion\'s');
  assert.ok(fs.existsSync(shared));
});

test('the APK is judged even when the session\'s version is current', t => {
  const src = WhalibmobClient.prototype._refreshAnnouncedVersion.toString();
  assert.ok(src.indexOf('_warnIfApkMaterialStale') < src.indexOf('VERSION already current'));
});

test('a login refused only because the number is filed differently is not reported as a spent session', async t => {
  const TYPED = '5511987654321', FILED = '551187654321';
  const run = async canonical => {
    const dir = tmp(t);
    fs.mkdirSync(path.join(dir, TYPED));
    saveStore(createNewStore(TYPED), path.join(dir, TYPED, TYPED + '.json'));
    const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, messageStore: false });
    const seen = [];
    for (const e of ['auth_failure', 'error', 'number_corrected']) c.on(e, () => seen.push(e));
    c._connectSocket = async function () {
      if (this._store.phoneNumber === FILED) return;
      const err = Object.assign(new Error('WhatsApp auth failure 401'), { code: '401', loggedOut: true });
      this._onSocketError(err);      // the socket reports it before the promise rejects
      throw err;
    };
    c.checkSessionAlive = async () => ({ mismatch: canonical !== TYPED, canonical, current: TYPED });
    const result = await c.init(TYPED).then(() => 'connected', e => e.code);
    c._releaseSessionFiles();
    return { seen, result, fatal: c._fatal };
  };
  assert.deepEqual(await run(FILED), { seen: ['number_corrected'], result: 'connected', fatal: false });
  assert.deepEqual(await run(TYPED), { seen: ['auth_failure', 'error'], result: '401', fatal: true });
});

// ─── registration ────────────────────────────────────────────────────────────

test('the registration statics take a phone number and keep its session', async t => {
  const dir = tmp(t);
  await assert.rejects(WhalibmobClient.confirmCode(ME, '123456', { sessionDir: dir }), /request the code first/);
  const Registration = require('../lib/Registration');
  assert.equal(typeof Registration.requestSmsCode, 'function');
  await assert.rejects(WhalibmobClient.requestCode('', 'sms'), /store or a phone number/);
});

test('flash is refused before anything about the session changes', async () => {
  const s = createNewStore(ME, { device: 'iphone18pro' });
  const before = s.version;
  await assert.rejects(wa.requestSmsCode(s, 'flash'), /Android-only[\s\S]*start this number over/);
  assert.equal(s.version, before);
});

test('a prefix that comes back inside the flash code does not cut it', () => {
  assert.equal(applyFlashFilter('12542541234', '(.*)254(.*)'), '1234', 'the filter alone is greedy');
  const store = { codeMethod: 'flash', flashCliFilter: '(.*)254(.*)', flashCodeLength: 6 };
  assert.equal(codeForSubmission(store, '+1 254 254 1234'), '541234');
  assert.equal(codeForSubmission(store, '+12549876543'), '876543');
});

test('+1 and +7 numbers get their own country', () => {
  const of = (cc, phoneNumber) => { const m = getCountryMeta(cc, { phoneNumber }); return [m.lc, m.mcc, m.lg].join(' '); };
  assert.equal(of('1', '12125550100'), 'US 310 en');
  assert.equal(of('1', '14165550100'), 'CA 302 en');
  assert.equal(of('1', '18095550100'), 'DO 370 es');
  assert.equal(of('1', '17875550100'), 'PR 330 es');
  assert.equal(of('7', '77012345678'), 'KZ 401 ru');
  assert.equal(of('7', '79161234567'), 'RU 250 ru');
  assert.equal(of('590', '590690000000'), 'GP 340 fr');
  assert.equal(of('262', '262692000000'), 'RE 647 fr');
  assert.equal(of('591', '59170000000'), 'BO 736 es');
  assert.equal(of('595', '595981000000'), 'PY 744 es');
});

test('the SIM a session was given is used by the login and by initAuthCreds', () => {
  const s = wa.initAuthCreds('40712345678', { device: 'iphone18pro', simMcc: '226', simMnc: '03' });
  assert.equal(s.simMnc, '03');
  assert.equal(loginPhone(s).mnc, '03');
  assert.equal(loginPhone(createNewStore('40712345678', { device: 'iphone18pro' })).mnc, getCountryMeta('40').mnc);
});

// ─── tools ───────────────────────────────────────────────────────────────────

test('diagnose-405 finds the number\'s folder and sends what a connect sends', t => {
  const dir = tmp(t), phone = '40712345678';
  const store = createNewStore(phone, { device: 'pixel8' });
  fs.mkdirSync(path.join(dir, phone));
  saveStore(store, path.join(dir, phone, phone + '.json'));
  const tool = path.join(__dirname, '..', 'tools', 'diagnose-405.js');
  for (const args of [['--session', dir], ['--session', path.join(dir, phone)]]) {
    const r = spawnSync(process.execPath, [tool, phone, '--dry-run', ...args], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const bytes = Number(/what this library sends +(\d+) bytes/.exec(r.stdout)[1]);
    assert.ok(Math.abs(bytes - buildLoginPayload(store, store.version, false).length) <= 5, r.stdout);
  }
});

// ─── the shell ───────────────────────────────────────────────────────────────

const CLI  = path.join(__dirname, '..', 'cli.js');
const FAKE = path.join(__dirname, 'helpers', 'fake-cli-client.js');

test('asking for flash as an iPhone saves no session', t => {
  const dir = tmp(t);
  const r = spawnSync(process.execPath, [CLI, 'registration', '--request-code', ME, '--method', 'flash', '--no-debug'],
    { encoding: 'utf8', cwd: dir, timeout: 20000,
      env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, WA_SESSION_DIR: path.join(dir, 's'), WA_NO_DONATE: '1' } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /WA_OS=android/);
  assert.equal(loadStore(path.join(dir, 's', ME, ME + '.json')), null);
});

test('flash never suggests deleting a session that is registered', t => {
  const dir = tmp(t), at = path.join(dir, 's', ME);
  const env = { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, WA_SESSION_DIR: path.join(dir, 's'), WA_NO_DONATE: '1' };
  const store = createNewStore(ME, { device: 'iphone18pro' });
  fs.mkdirSync(at, { recursive: true });
  const ask = () => { const r = spawnSync(process.execPath, [CLI, 'registration', '--request-code', ME, '--method', 'flash', '--no-debug'],
    { encoding: 'utf8', cwd: dir, timeout: 20000, env }); return r.stdout + r.stderr; };
  saveStore(store, path.join(at, ME + '.json'));
  assert.match(ask(), /Delete it to start over/);
  store.registered = true;
  saveStore(store, path.join(at, ME + '.json'));
  const text = ask();
  assert.match(text, /already registered[\s\S]*Keep the session file/);
  assert.doesNotMatch(text, /Delete it/);
});

test('wa listen stays on after a passing refusal and says what a final one means', async t => {
  const run = async (failure, wait) => {
    const dir = tmp(t), file = path.join(dir, 'scenario.json'), at = path.join(dir, 's', ME);
    fs.mkdirSync(at, { recursive: true });
    fs.writeFileSync(path.join(at, ME + '.json'), JSON.stringify({ registered: true, phoneNumber: ME }));
    fs.writeFileSync(file, JSON.stringify({ log: path.join(dir, 'calls.jsonl'), onConnect: [['auth_failure', failure]] }));
    const child = spawn(process.execPath, ['-r', FAKE, CLI, 'listen', ME, '--no-debug'], { cwd: dir, stdio: 'pipe',
      env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, WA_SESSION_DIR: path.join(dir, 's'), WA_NO_DONATE: '1', WA_FAKE_CLIENT: file } });
    t.after(() => { if (child.exitCode === null) child.kill(); });
    let text = '';
    child.stdout.on('data', d => { text += d; });
    child.stderr.on('data', d => { text += d; });
    for (let i = 0; i < 300 && !wait.test(text); i++) await new Promise(r => setTimeout(r, 50));
    await new Promise(r => setTimeout(r, 300));
    return { text, exit: child.exitCode };
  };
  const passing = await run({ reason: '503', loggedOut: false, message: 'busy' }, /reconnecting/);
  assert.match(passing.text, /still good/);
  assert.equal(passing.exit, null, 'still running');
  const final = await run({ reason: '403', loggedOut: true, message: 'blocked', violationReason: 'spam' }, /not the way back/);
  assert.match(final.text, /reason given: spam/);
  assert.doesNotMatch(final.text, /register it again with/);
  assert.equal(final.exit, 1);
});

test('/react, /delete, /vcard, /autoread and a restriction found by a send', async t => {
  const dir = tmp(t), log = path.join(dir, 'calls.jsonl'), file = path.join(dir, 'scenario.json');
  const at = path.join(dir, 's', ME);
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, ME + '.json'), JSON.stringify({ registered: true, phoneNumber: ME }));
  const ok = [{ result: { id: 'ID' } }];
  fs.writeFileSync(file, JSON.stringify({ log, answers: { sendReaction: ok, deleteMessage: ok, sendContact: ok },
    onConnect: [['account_restriction', { source: 'query', active: true, reason: 'r', remaining: '01:00:00' }]] }));
  const child = spawn(process.execPath, ['-r', FAKE, CLI, 'connect', ME, '--no-debug'], { cwd: dir, stdio: 'pipe',
    env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, WA_SESSION_DIR: path.join(dir, 's'), WA_NO_DONATE: '1', WA_FAKE_CLIENT: file } });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let text = '';
  child.stdout.on('data', d => { text += d; });
  child.stderr.on('data', d => { text += d; });
  const until = async p => { for (let i = 0; i < 300 && !p.test(text); i++) await new Promise(r => setTimeout(r, 50)); assert.match(text, p); };
  const type = async (line, p) => { text = ''; child.stdin.write(line + '\n'); await until(p); };
  await until(/ACCOUNT RESTRICTED/);
  await type(`/react ${GROUP} M1 👍 ${A}`, /sent {2}ID/);
  await type('/react 40722222222 M1 remove me', /sent {2}ID/);
  await type(`/delete ${GROUP} M1 all ${A}`, /for everyone/);
  await type('/delete 40722222222 M1', /for me/);
  await type('/vcard 40722222222 Ion BEGIN:VCARD\\nFN:Ion\\nEND:VCARD', /sent {2}ID/);
  await type('/autoread off', /auto read receipts {2}off/);
  await type('/reconnect', /connected as/);
  const calls = fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  const args = m => calls.filter(c => c.method === m).map(c => c.args);
  assert.deepEqual(args('sendReaction'), [[GROUP, 'M1', '👍', { fromMe: false, participant: A }], [A, 'M1', '', { fromMe: true }]]);
  assert.deepEqual(args('deleteMessage'), [['M1', GROUP, false, true, { participant: A }], ['M1', A, true, false, {}]]);
  assert.equal(args('sendContact')[0][2], 'BEGIN:VCARD\nFN:Ion\nEND:VCARD');
  assert.deepEqual(args('constructor').map(a => a[0].autoRead), [undefined, false]);
});
