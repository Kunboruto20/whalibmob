'use strict';

// A companion's way through what goes wrong: messages that come twice or
// broken, answers that never come, lists that are out of date.

const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode: Node, encodeNode, decodeNode } = require('../lib/BinaryNode');
const { createNewStore } = require('../lib/Store');
const { createNewWebStore, saveWebStore, loadWebStore, webSessionPath } = require('../lib/WebStore');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { SignalStore } = require('../lib/signal/SignalStore');
const { DeviceManager, jidStrToObj: jid } = require('../lib/DeviceManager');
const { MessageSender, computePhash } = require('../lib/messages/MessageSender');
const { MessageSecretStore } = require('../lib/messages/MessageSecretStore');
const { TcTokenStore } = require('../lib/messages/TcTokenStore');
const { AppStateStore } = require('../lib/appstate/AppStateStore');
const { saveAppStateSyncKeys, loadAppStateSyncKeys } = require('../lib/HistorySyncHandler');
const { writeFileAtomic } = require('../lib/atomicWrite');
const P = require('../lib/proto/MessageProto');

const S = 's.whatsapp.net', ME = '40711111111', MY_LID = '111111111111', PN = '40722222222', LID = '222222222222';
const GROUP = '120363000000000001@g.us';
const { field, varint } = P, LEN = 2, INT = 0;
const text  = t => P.encodeMessage('text', P.encodeText(t));
const str   = s => Buffer.from(s);
const pause = ms => new Promise(r => setTimeout(r, ms));
const find  = (n, d) => (n && Array.isArray(n.content) ? n.content.find(c => c.description === d) : null) || null;

const quiet = [];
test.before(() => { quiet.push(process.getMaxListeners()); process.setMaxListeners(0); });
test.after(() => process.setMaxListeners(quiet[0]));

function client(t, answer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-repairs-'));
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  c._mode = 'web';
  c._sessionDir = dir;
  c._store = Object.assign(createNewWebStore(ME), { registered: true, deviceIndex: 3,
    me: { id: `${ME}:3@${S}`, lid: `${MY_LID}:3@lid` } });
  c._myLid = `${MY_LID}:3@lid`;
  c._connected = true;
  c.sent = [];
  c._socket = { sendNode: n => c.sent.push(n), close() {} };
  c._signal = SignalProtocol.fromStore(c._store);
  c._signal.setLidResolver(pn => c._lidUserForPn(pn), lid => c._lidToPn.get(String(lid)) || null);
  c._devMgr = new DeviceManager(c);
  c._sender = new MessageSender(c);
  c._appState = new AppStateStore(path.join(dir, 'a.json'));
  c._msgSecretStore = new MessageSecretStore(path.join(dir, 'm.json'));
  c._tcTokenStore = new TcTokenStore(path.join(dir, 't.json'));
  c.iqs = [];
  c._sendIq = async n => { c.iqs.push(n); return answer ? answer(n) : null; };
  c.on('error', () => {});
  const emit = c.emit.bind(c);
  c.got = [];
  c.emit = (name, p) => { c.got.push([name, p]); return emit(name, p); };
  c.events = name => c.got.filter(e => e[0] === name).map(e => e[1]);
  c.out = (tag, type) => c.sent.filter(n => n.description === tag && (type === undefined || n.attrs.type === type));
  t.after(() => { if (c._signal) { c._signal.store.detach(); c._signal.senderKeyStore.detach && c._signal.senderKeyStore.detach(); } fs.rmSync(dir, { recursive: true, force: true }); });
  return c;
}

// A contact's device, with a session towards the client.
async function contact(t, c) {
  const s = SignalProtocol.fromStore(createNewStore(PN));
  t.after(() => { s.store.detach(); s.senderKeyStore.detach && s.senderKeyStore.detach(); });
  const pk = c._signal.getPreKeysForUpload(1)[0], spk = c._signal.getSignedPreKeyForUpload();
  await s.buildSessionFromBundle(c._myLid, { registrationId: c._store.registrationId, identityKey: c._signal.getIdentityKey(),
    signedPreKey: { keyId: spk.keyId, publicKey: spk.keyPair.pubKey, signature: spk.signature }, preKey: { keyId: pk.keyId, publicKey: pk.pubKey } });
  return s;
}
const stanza = (id, enc, attrs, extra) => new Node('message', Object.assign({ id, from: jid(`${LID}:5@lid`), t: '1766000000', type: 'text', notify: 'Ana' }, attrs),
  [new Node('enc', { type: enc.type, v: '2' }, enc.ciphertext), ...(extra || [])]);
const broken = { type: 'msg', ciphertext: Buffer.alloc(80, 3) };

// ─── incoming ────────────────────────────────────────────────────────────────

test('a message delivered twice reaches the application once and is not asked for again', async t => {
  const c = client(t), s = await contact(t, c);
  const enc = await s.encrypt(c._myLid, text('salut'));
  await c._handleMessage(stanza('A1', enc)); await c._messageMutex.waitForUnlock();
  await c._handleMessage(stanza('A1', enc)); await c._messageMutex.waitForUnlock(); await pause(5);
  assert.deepEqual(c.events('message').map(m => m.decoded.text), ['salut']);
  assert.equal(c.events('message')[0].pushName, 'Ana');
  assert.equal(c.out('receipt', 'retry').length, 0);
  assert.equal(c.events('decrypt_error').length, 0);
});

test('a listener that throws is reported, and the message is not asked for again', async t => {
  const c = client(t), s = await contact(t, c);
  c.on('message', () => { throw new Error('in the application'); });
  await c._handleMessage(stanza('A2', await s.encrypt(c._myLid, text('x')))); await pause(5);
  assert.equal(c.out('receipt', 'retry').length, 0);
  assert.equal(c.events('decrypt_error').length, 0);
  assert.equal(c.events('node_error')[0].err.message, 'in the application');
});

test('what could not be opened is not receipted as delivered', async t => {
  const c = client(t);
  c.requestPlaceholderResend = async () => {};
  await c._handleMessage(stanza('A3', broken)); await pause(5);
  assert.deepEqual(c.out('receipt').map(n => n.attrs.type), ['retry']);
  assert.equal(c.out('ack').length, 1);
});

test('a message carried only in <participants> is opened', async t => {
  const c = client(t), s = await contact(t, c);
  const enc = await s.encrypt(c._myLid, text('fan-out'));
  const n = new Node('message', { id: 'A4', from: jid(`${LID}:5@lid`), t: '1', type: 'text' }, [new Node('participants', {},
    [new Node('to', { jid: jid(`${MY_LID}@lid`) }, [new Node('enc', { type: enc.type, v: '2' }, enc.ciphertext)])])]);
  c._onNode(n); await pause(20);
  assert.equal(c.events('message')[0].decoded.text, 'fan-out');
});

test('the session is the device\'s that wrote, though the number beside it names none', async t => {
  const c = client(t), s = await contact(t, c);
  await c._handleMessage(stanza('A5', await s.encrypt(c._myLid, text('x')), { sender_pn: jid(`${PN}@${S}`) })); await pause(5);
  assert.equal(c.events('message').length, 1);
  assert.deepEqual(Object.keys(c._signal.store._sessions), [`${LID}.5`]);
});

test('a group message sent again to us alone is still a group message', async t => {
  const c = client(t), s = await contact(t, c);
  await c._handleMessage(stanza('A6', await s.encrypt(c._myLid, text('grup')), { from: jid(GROUP), participant: jid(`${LID}:5@lid`) })); await pause(5);
  const [m] = c.events('message');
  assert.deepEqual([m.isGroup, m.chat, m.participant, m.fromMe], [true, GROUP, `${LID}:5@lid`, false]);
});

test('a status under a sender key is opened, and not marked as seen', async t => {
  const c = client(t), s = await contact(t, c), who = `${LID}:5@lid`, chat = 'status@broadcast';
  const skdm = P.encodeSenderKeyDistributionMessage(chat, await s.buildSKDM(chat, who));
  const key  = await s.encrypt(c._myLid, skdm);
  const body = { type: 'skmsg', ciphertext: await s.senderKeyEncrypt(chat, who, text('stare')) };
  await c._handleMessage(stanza('A7', key, { from: chat, participant: jid(who) }, [new Node('enc', { type: 'skmsg', v: '2' }, body.ciphertext)])); await pause(10);
  const [m] = c.events('message');
  assert.deepEqual([m.decoded.text, m.chat, m.isGroup], ['stare', chat, undefined]);
  assert.equal(c.out('receipt', 'read').length, 0);
});

test('only our own devices can say what we sent', async t => {
  const c = client(t), s = await contact(t, c);
  const forged = P.encodeDeviceSentMessage('333333333333@lid', text('not me'));
  await c._handleMessage(stanza('A8', await s.encrypt(c._myLid, forged))); await pause(5);
  const [m] = c.events('message');
  assert.deepEqual([m.fromMe, m.chat], [false, `${LID}@lid`]);
});

test('our own message from the phone is acked and receipted for the chat it went to', async t => {
  const c = client(t);
  c._signal.decrypt = async () => P.encodeDeviceSentMessage(`${LID}@lid`, text('de pe telefon'));
  await c._handleMessage(stanza('A9', broken, { from: jid(`${MY_LID}@lid`), recipient: jid(`${LID}@lid`) })); await pause(5);
  assert.equal(String(c.out('ack')[0].attrs.recipient), `${LID}@lid`);
  const [r] = c.out('receipt');
  assert.deepEqual([r.attrs.type, String(r.attrs.recipient)], ['sender', `${LID}@lid`]);
  assert.deepEqual([c.events('message')[0].fromMe, c.events('message')[0].chat], [true, `${LID}@lid`]);
});

test('a view once held back is announced as such, anything else is asked for', async t => {
  const c = client(t), asked = [];
  c.requestPlaceholderResend = async k => { asked.push(k.id); };
  const held = (id, type) => new Node('message', { id, from: jid(`${LID}@lid`), t: '1', type: 'media' }, [new Node('unavailable', type ? { type } : {})]);
  await c._handleMessage(held('V1', 'view_once')); await c._handleMessage(held('V2', null));
  assert.deepEqual(c.events('message_unavailable').map(m => [m.id, m.viewOnce, m.chat]), [['V1', true, `${LID}@lid`], ['V2', false, `${LID}@lid`]]);
  assert.deepEqual(asked, ['V2']);
  assert.deepEqual([c.events('message').length, c.out('receipt').length, c.out('ack').length], [0, 0, 2]);
});

// WebMessageInfo { key = 1, message = 2, messageTimestamp = 3 } inside the phone's answer
const webMessage = (chat, id, body) => Buffer.concat([field(1, LEN, Buffer.concat([field(1, LEN, str(chat)), field(3, LEN, str(id))])),
  field(2, LEN, body), field(3, INT, varint(1766000000))]);
const phoneAnswer = info => P.encodeMessage('protocol', Buffer.concat([field(2, INT, varint(17)),
  field(17, LEN, Buffer.concat([field(1, INT, varint(4)), field(2, LEN, str('RQ')), field(3, LEN, field(4, LEN, field(1, LEN, info)))]))]));

test('the phone\'s copy of a lost message arrives as a message, once, and only from the phone', t => {
  const c = client(t), answer = c._decodeMsg(phoneAnswer(webMessage(`${LID}@lid`, 'LOST', text('gasit'))));
  const from = who => new Node('message', { from: jid(who), category: 'peer' }, null);
  c._handleProtocolMessage(answer, 'X0', from(`${LID}@lid`), false);
  c._handleProtocolMessage(answer, 'X1', from(`${MY_LID}:9@lid`), true);
  assert.equal(c.events('message').length, 0);
  c._handleProtocolMessage(answer, 'X2', from(`${MY_LID}@lid`), true);
  c._handleProtocolMessage(answer, 'X3', from(`${MY_LID}@lid`), true);
  const [m, ...more] = c.events('message');
  assert.deepEqual([m.id, m.chat, m.decoded.text, m.fromMe, m.resentByPhone, more.length], ['LOST', `${LID}@lid`, 'gasit', false, true, 0]);
});

test('the pairs of numbers and LIDs the phone sends are kept', t => {
  const c = client(t);
  const pair = field(1, LEN, Buffer.concat([field(1, INT, varint(40755555555)), field(2, INT, varint(555555555555555))]));
  const pm = Buffer.concat([field(2, INT, varint(22)), field(23, LEN, field(1, LEN, Buffer.concat([pair, field(2, INT, varint(1766000000))])))]);
  c._handleProtocolMessage(c._decodeMsg(P.encodeMessage('protocol', pm)), 'X', new Node('message', { from: jid(`${MY_LID}@lid`) }), true);
  assert.equal(c.getLIDForPN('40755555555'), '555555555555555@lid');
  assert.equal(c._store.lidMigrationTimestamp, 1766000000);
});

test('a Meta AI reply opens under the secret of the message it answers', async t => {
  const { hkdfSha256 } = require('../lib/hkdf');
  const c = client(t), secret = crypto.randomBytes(32), bot = '867051314767696@bot', me = `${MY_LID}@lid`;
  c._rememberMessageSecret(bot, me, 'ASK', secret);
  const none = Buffer.alloc(0), base = hkdfSha256(secret, none, str('Bot Message'), 32), iv = crypto.randomBytes(12);
  const g = crypto.createCipheriv('aes-256-gcm', hkdfSha256(base, none, str('ANS' + me + bot), 32), iv);
  g.setAAD(str('ANS\0' + bot));
  const sealed = Buffer.concat([g.update(text('raspuns')), g.final(), g.getAuthTag()]);
  const reply = target => new Node('message', { id: 'ANS', from: bot, t: '1', type: 'text' }, [
    new Node('enc', { type: 'msmsg', v: '2' }, Buffer.concat([field(2, LEN, iv), field(3, LEN, sealed)])), new Node('meta', { target_id: target, target_sender_jid: me })]);
  await c._handleMessage(reply('ASK')); await pause(5);
  assert.equal(c.events('message')[0].decoded.text, 'raspuns');
  await c._handleMessage(reply('OTHER')); await pause(5);
  assert.equal(c.events('decrypt_error').length, 1);
  assert.equal(c.out('ack').pop().attrs.error, '495');
  assert.equal(c.out('receipt', 'retry').length, 0);
});

test('a retry is answered only for the chat the message went to', async t => {
  const c = client(t), answered = [];
  c._sender._resendDMToDevice = async a => { answered.push(a.deviceJid); return {}; };
  c._cacheSentMessage({ msgId: 'S1', toJid: `${LID}@lid`, plaintext: text('x'), options: { _peerRecipientPn: `${PN}@${S}` } });
  for (const who of ['999999999999@lid', `${LID}:5@lid`, `${PN}@${S}`, `${MY_LID}@lid`]) {
    c._onNode(new Node('receipt', { id: 'S1', type: 'retry', from: jid(who) }, [new Node('retry', { id: 'S1', count: '1', t: '1' })])); await pause(2);
  }
  assert.deepEqual(answered, [`${LID}:5@lid`, `${PN}@${S}`, `${MY_LID}@lid`]);
});

// ─── numbers, LIDs and what is kept on disk ──────────────────────────────────

test('a LID belongs to one number, in memory and on disk', t => {
  const c = client(t);
  c._storeLidPnMapping('111@lid', `40700@${S}`); c._storeLidPnMapping('111@lid', `40799@${S}`);
  assert.deepEqual([c.getLIDForPN('40700'), c.getLIDForPN('40799'), c.getPNForLID('111')], [null, '111@lid', `40799@${S}`]);
  assert.deepEqual(c._signal.store.getLidMappings(), { 40799: '111' });
  c._storeLidPnMapping('222@lid', `40799@${S}`);
  assert.deepEqual([c.getLIDForPN('40799'), c.getPNForLID('111')], ['222@lid', null]);
  const s = new SignalStore(); t.after(() => s.detach());
  s._lidMappings = { a: '1', b: '1', c: '2' };
  assert.deepEqual(s.getLidMappings(), { b: '1', c: '2' });
});

test('a group notification teaches the pairs it names', t => {
  const c = client(t);
  c._processGroupUpdate(new Node('notification', { from: jid(GROUP) }, [new Node('add', {},
    [new Node('participant', { jid: jid(`${LID}@lid`), phone_number: jid(`${PN}@${S}`) })])]));
  assert.equal(c.getPNForLID(LID), `${PN}@${S}`);
});

test('a privacy token filed under the number is found under the LID', t => {
  const c = client(t);
  c._tcTokenStore.setToken(`${PN}@${S}`, str('token'), Math.floor(Date.now() / 1000));
  c._storeLidPnMapping(`${LID}@lid`, `${PN}@${S}`);
  assert.equal(String(c._tcTokenFor(`${LID}@lid`)), 'token');
});

test('a disk that fills up leaves the session file as it was', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'atomic-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 's.json'), real = fs.writeFileSync;
  writeFileAtomic(file, 'old'); fs.chmodSync(file, 0o600);
  fs.writeFileSync = (f, d, o) => { real(f, String(d).slice(0, 1), o); throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }); };
  try { assert.throws(() => writeFileAtomic(file, 'new content'), /no space/); } finally { fs.writeFileSync = real; }
  assert.deepEqual([fs.readFileSync(file, 'utf8'), fs.readdirSync(dir)], ['old', ['s.json']]);
  writeFileAtomic(file, 'new');
  assert.deepEqual([fs.readFileSync(file, 'utf8'), fs.statSync(file).mode & 0o777], ['new', 0o600]);
});

test('a damaged web session is set aside with its keys, and said so', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'damaged-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const own = path.join(dir, ME), file = webSessionPath(own, ME); fs.mkdirSync(own);
  saveWebStore(createNewWebStore(ME), file); assert.ok(loadWebStore(file));
  fs.writeFileSync(file, ''); fs.writeFileSync(path.join(own, ME + '.web.signal.json'), '{"sessions":{"1.0":{}}}');
  const c = new WhalibmobClient({ sessionDir: dir }), said = [];
  c.on('session_damaged', e => said.push(e)); c._connectWebSocket = async () => {};
  await c.connectWeb(ME, { fetchVersion: false }); t.after(() => { c._signal.store.detach(); });
  assert.equal(said[0].setAside.length, 2);
  assert.ok(said[0].setAside.every(f => fs.existsSync(f)));
  assert.deepEqual(c._signal.store._sessions, {});
  assert.ok(loadWebStore(file));
});

test('an app state key already held is not replaced by another under its id', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keys-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const share = n => ({ keys: [{ keyId: 'aabb', keyData: Buffer.alloc(32, n), timestamp: n }] });
  saveAppStateSyncKeys(dir, 'x', share(1)); saveAppStateSyncKeys(dir, 'x', share(2));
  assert.equal(loadAppStateSyncKeys(dir, 'x').aabb.keyData[0], 1);
});

test('the newest app state key is found even when its id reads as hex', t => {
  const c = client(t), id = Buffer.from([0, 0, 0, 0, 0, 1]);
  saveAppStateSyncKeys(c._sessionDir, c._appStateKeyOwner(), { keys: [{ keyId: id.toString('hex'), keyData: Buffer.alloc(32, 1), timestamp: 1 }] });
  assert.equal(c._newestAppStateKey(c._appStateKeys()).id, id.toString('base64'));
});

test('a device of a LID goes on the wire in its own byte', () => {
  const back = decodeNode(encodeNode(new Node('x', { jid: `${LID}:5@lid` }, null))).attrs.jid;
  assert.deepEqual([back.user, back.agent, back.device, String(back)], [LID, 1, 5, `${LID}:5@lid`]);
});

// ─── device lists ────────────────────────────────────────────────────────────

const listed = users => new Node('iq', { type: 'result' }, [new Node('usync', {}, [new Node('list', {}, users.map(([u, ids]) =>
  new Node('user', { jid: jid(u) }, [new Node('devices', {}, ids ? [new Node('device-list', {}, ids.map(i => new Node('device', i ? { id: String(i), 'key-index': '1' } : { id: '0' })))]
    : [new Node('error', { code: '429' })])])))])]);

test('a device list the server did not give is not kept', async t => {
  let reply = null;
  const c = client(t, () => reply), key = 'lid:' + LID, ask = () => c._devMgr._doUsyncIqByJid(`${LID}@lid`, key, LID);
  await ask(); assert.equal(c._devMgr._dcGet(key), null);
  assert.equal(c._devMgr._dcMissing(key), false, 'and not asked for again at once');
  reply = listed([[`${LID}@lid`, null]]); await ask(); assert.equal(c._devMgr._dcGet(key), null);
  c._devMgr._guessUntil.set(key, Date.now() - 1); assert.equal(c._devMgr._dcMissing(key), true);
  reply = listed([[`${LID}@lid`, [0, 5]]]); await ask(); assert.deepEqual(c._devMgr._dcGet(key), [0, 5]);
});

test('a group asks about all its members at once, and leaves out who has no keys', async t => {
  const members = ['222222222222', '333333333333', '444444444444'];
  const c = client(t, n => (n.attrs.xmlns === 'usync' ? listed(members.map(m => [`${m}@lid`, [0, 2]])) : null));
  const ns = () => c.iqs.splice(0).map(n => n.attrs.xmlns);
  assert.deepEqual(await c._devMgr.bulkEnsureSessionsForLids(members, c._signal), []);
  const query = find(find(c.iqs[0], 'usync'), 'list').content;
  assert.deepEqual(query.map(u => String(u.attrs.jid)), members.map(m => `${m}@lid`));
  assert.deepEqual(ns(), ['usync', 'encrypt', 'usync', 'encrypt']);
  await c._devMgr.bulkEnsureSessionsForLids(members, c._signal);
  assert.deepEqual(ns(), []);
  assert.equal(c._devMgr.listedDevices(members, []).length, 6, 'the hash still counts them');
});

const devices = (user, server, ids) => computePhash(ids.map(d => user + (d ? ':' + d : '') + '@' + server));

test('a contact\'s new device is taken in under both names', t => {
  const c = client(t), change = hash => new Node('notification', { type: 'devices', id: 'N', from: jid(`${PN}@${S}`), lid: jid(`${LID}@lid`) },
    [new Node('add', { device_hash: devices(PN, S, [0, 7]), device_lid_hash: hash }, [new Node('device', { jid: jid(`${PN}:7@${S}`), lid: jid(`${LID}:7@lid`) })])]);
  c._devMgr._dcSet('lid:' + LID, [0]); c._onNode(change(devices(LID, 'lid', [0, 7])));
  assert.deepEqual(c._devMgr._dcGet('lid:' + LID), [0, 7]);
  c._devMgr._dcSet('lid:' + LID, [0]); c._onNode(change('2:wrong'));
  assert.equal(c._devMgr._dcGet('lid:' + LID), null);
});

test('our own new device is taken in under both names', t => {
  const c = client(t), ids = [0, 3, 9], change = dhash => new Node('notification', { type: 'account_sync', id: 'N', from: jid(`${ME}@${S}`) },
    [new Node('devices', { dhash }, ids.map(d => new Node('device', { jid: jid(`${ME}${d ? ':' + d : ''}@${S}`) })))]);
  for (const k of [ME, 'lid:' + MY_LID]) c._devMgr._dcSet(k, [0, 3]);
  c._onNode(change(devices(ME, S, ids)));
  assert.deepEqual([c._devMgr._dcGet(ME), c._devMgr._dcGet('lid:' + MY_LID)], [ids, ids]);
  c._onNode(change('2:wrong'));
  assert.deepEqual([c._devMgr._dcGet(ME), c._devMgr._dcGet('lid:' + MY_LID)], [null, null]);
});

// ─── groups ──────────────────────────────────────────────────────────────────

const groupNote = (...kids) => new Node('notification', { type: 'w:gp2', id: 'G', t: '7', from: jid(GROUP), participant: jid(`${LID}@lid`) }, kids);

test('members of a group we have not read are not made up from a notification', t => {
  const c = client(t);
  c._processGroupUpdate(groupNote(new Node('add', {}, [new Node('participant', { jid: jid(`${LID}@lid`) })])));
  assert.deepEqual(c._getGroupMembers(GROUP), []);
});

test('once somebody is removed the group gets a new key', async t => {
  const c = client(t), me = c._ownDeviceLidJid(), key = () => c._signal.buildSKDM(GROUP, me);
  const before = await key(); assert.ok(before.equals(await key()));
  c._processGroupUpdate(groupNote(new Node('remove', {}, [new Node('participant', { jid: jid(`${LID}@lid`) })])));
  assert.ok(!before.equals(await key()));
});

test('group_update tells of new groups, links, communities and suspensions', t => {
  const c = client(t), other = '120363000000000009@g.us';
  c._processGroupUpdate(groupNote(
    new Node('create', { reason: 'invite' }, [new Node('group', { id: GROUP.split('@')[0], subject: 'Nou' }, [new Node('participant', { jid: jid(`${LID}@lid`) })])]),
    new Node('invite', { code: 'abc' }), new Node('link', { link_type: 'sub_group' }, [new Node('group', { jid: jid(other), subject: 'S' })]),
    new Node('unlink', { unlink_type: 'sub_group', unlink_reason: 'unlink_group' }, [new Node('group', { jid: jid(other) })]),
    new Node('suspended', {}), new Node('unsuspended', {}), new Node('delete', { reason: 'x' })));
  const e = c.events('group_update');
  assert.deepEqual(e.map(x => x.type), ['create', 'invite', 'link', 'unlink', 'suspended', 'suspended', 'delete']);
  assert.deepEqual([e[0].metadata.subject, e[0].reason, e[1].link], ['Nou', 'invite', 'https://chat.whatsapp.com/abc']);
  assert.deepEqual([e[2].linkType, e[2].linkedGroup.jid, e[3].reason, e[4].enabled, e[5].enabled], ['sub_group', other, 'unlink_group', true, false]);
  assert.deepEqual(c._getGroupMembers(GROUP), [`${LID}@lid`]);
});

// ─── sending ─────────────────────────────────────────────────────────────────

const out = id => new Node('message', { id, to: jid(`${LID}@lid`) }, []);

test('a send the server never acknowledges fails', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const c = client(t), sent = c._sender._dispatchAndAck(out('S1'), 'S1', false, null);
  t.mock.timers.tick(75000);
  await assert.rejects(sent, e => e.output.statusCode === 408 && e.messageId === 'S1');
  c._mode = 'mobile'; const phone = c._sender._dispatchAndAck(out('S2'), 'S2', false, null);
  t.mock.timers.tick(20000); assert.deepEqual(await phone, { id: 'S2', status: 'sent' });
});

test('a send cut off by a lost connection goes out again on the next, once', async t => {
  const c = client(t); c._scheduleReconnect = () => {};
  const sent = c._sender._dispatchAndAck(out('S3'), 'S3', false, null), next = [];
  c._onClose();
  c._socket = { sendNode: n => next.push(n) }; c._connected = true; c._settleReconnectWaiters(true); await pause(1);
  assert.deepEqual([c.out('message').length, next.map(n => n.attrs.id)], [1, ['S3']]);
  c._handleAck(new Node('ack', { class: 'message', id: 'S3', t: '9' })); assert.equal((await sent).t, '9');

  const gone = c._sender._dispatchAndAck(out('S4'), 'S4', false, null);
  c._closing = true; c._onClose(); await assert.rejects(gone, e => e.output.statusCode === 428);
});

test('mentions are kept on media too', async t => {
  const c = client(t), got = [];
  c._sender._sendMessage = async (_to, _id, buf) => { got.push(P.decodeMessageContainer(buf)); };
  c._sender._uploadMedia = async () => ({ url: 'u', directPath: '/p', mediaKey: Buffer.alloc(32), fileSha256: Buffer.alloc(32), fileEncSha256: Buffer.alloc(32) });
  const o = { mentions: [`${LID}:5@lid`] }, b = Buffer.from('x');
  await c._sender.sendImage(GROUP, b, o); await c._sender.sendVideo(GROUP, b, o); await c._sender.sendAudio(GROUP, b, o);
  await c._sender.sendDocument(GROUP, b, o); await c._sender.sendSticker(GROUP, b, o);
  for (const d of got) assert.deepEqual(d.contextInfo.mentionedJid, [`${LID}@lid`], d.type);
  assert.equal(got.length, 5);
});

test('the secret of a sent message is kept', async t => {
  const c = client(t), secret = crypto.randomBytes(32);
  c._sender._keepSentSecret(`${LID}@lid`, 'K1', Buffer.concat([text('x'), P.encodeMessageContextInfo({ messageSecret: secret })]), {});
  assert.deepEqual(c.getMessageSecret(`${LID}@lid`, `${MY_LID}@lid`, 'K1'), secret);
});

test('a media host that goes silent is given up on', async () => {
  const https = require('node:https'), EventEmitter = require('node:events'), { uploadMedia } = require('../lib/MediaService'), real = https.request, tried = [];
  https.request = o => {
    const req = new EventEmitter(); tried.push([o.hostname, o.timeout > 0]);
    req.write = () => true; req.end = () => setImmediate(() => req.emit('timeout')); req.destroy = e => req.emit('error', e);
    return req;
  };
  try { await assert.rejects(uploadMedia('image', Buffer.from('x'), ['a', 'b'], 'auth')); } finally { https.request = real; }
  assert.deepEqual(tried, [['a', true], ['b', true]]);
});

// ─── the connection ──────────────────────────────────────────────────────────

test('a connection silent for three minutes is dropped and dialled again', async t => {
  const c = client(t); let dialled = 0; c._scheduleReconnect = () => dialled++;
  c._sendIq = async () => { throw Object.assign(new Error('deadline'), { code: 'IQ_TIMEOUT' }); };
  c._socket.close = () => c._onClose();
  c._keepAliveLastOk = Date.now() - 170000; c._keepAlivePing(); await pause(1); assert.equal(dialled, 0);
  c._keepAliveLastOk = Date.now() - 190000; c._keepAlivePing(); await pause(1); assert.deepEqual([dialled, c._closing], [1, false]);
});

test('a companion comes back only from a refusal that will pass', t => {
  const after = reason => { const c = client(t); c._handleFailure(new Node('failure', { reason, expire: '60' })); return [c.events('auth_failure').map(e => [e.willReconnect, e.loggedOut])[0], c._fatal]; };
  for (const r of ['500', '503', '413', '414']) assert.deepEqual(after(r), [[true, false], false], r);
  for (const r of ['400', '402', '409', '418', '999']) assert.deepEqual(after(r), [[false, false], true], r);
  for (const r of ['401', '403', '406']) assert.deepEqual(after(r), [[false, true], true], r);
  const c = client(t); c._onSocketError(Object.assign(new Error('banned'), { code: '402', banExpireSecs: 60 }));
  assert.deepEqual([c._fatal, c.events('temporary_ban').length, c.events('auth_failure')[0].willReconnect], [true, 1, false]);
  const p = client(t); p._mode = 'mobile'; p._handleFailure(new Node('failure', { reason: '402', expire: '60' })); assert.equal(p._fatal, false);
});

test('a socket that was replaced cannot close the new one, and the backlog goes with its connection', t => {
  const c = client(t); c._scheduleReconnect = () => {};
  c._onClose({}); assert.equal(c._connected, true);
  c._offlineQueue.enqueue('receipt', new Node('receipt', { id: '1', from: jid(`${LID}@lid`) }));
  c._offlineQueue.enqueue('receipt', new Node('receipt', { id: '2', from: jid(`${LID}@lid`) }));
  c._onClose(c._socket); assert.deepEqual([c._connected, c._offlineQueue.size], [false, 0]);
});

// ─── events ──────────────────────────────────────────────────────────────────

test('typing, last seen, our own picture and who read in a group are events', t => {
  const c = client(t);
  c._onNode(new Node('chatstate', { from: jid(GROUP), participant: jid(`${LID}@lid`) }, [new Node('composing', { media: 'audio' })]));
  assert.deepEqual(c.events('chat_presence')[0], { chat: GROUP, participant: `${LID}@lid`, isGroup: true, state: 'composing', media: 'audio' });
  c._onNode(new Node('presence', { from: jid(`${LID}@lid`), type: 'unavailable', last: '1766000000' }));
  c._onNode(new Node('presence', { from: jid(`${LID}@lid`), type: 'unavailable', last: 'deny' }));
  assert.deepEqual(c.events('presence').map(p => p.lastSeen), [1766000000, null]);
  c._onNode(new Node('notification', { type: 'account_sync', id: 'P', from: jid(`${ME}@${S}`), t: '5' }, [new Node('picture', {})]));
  assert.deepEqual(c.events('picture_update')[0], { jid: `${ME}@${S}`, author: null, removed: false, pictureId: null, ts: 5 });
  c._onNode(new Node('receipt', { id: 'R', from: jid(GROUP), type: 'read', t: '1' }, [new Node('participants', { key: 'M1' },
    [new Node('user', { jid: jid(`${LID}@lid`), t: '2' }), new Node('user', { jid: jid('333333333333@lid'), t: '3', type: 'played' })])]));
  assert.deepEqual(c.events('receipt').map(r => [r.id, r.participant, r.type, r.ts]), [['M1', `${LID}@lid`, 'read', 2], ['M1', '333333333333@lid', 'played', 3]]);
});

test('a change made on the phone is read as soon as it is announced', async t => {
  const c = client(t, () => new Node('iq', { type: 'result' }, [new Node('sync', {}, [new Node('collection', { name: 'regular_low', type: 'error' }, [new Node('error', { code: '429', backoff: '60' })])])]));
  saveAppStateSyncKeys(c._sessionDir, c._appStateKeyOwner(), { keys: [{ keyId: '00', keyData: Buffer.alloc(32), timestamp: 1 }] });
  const note = () => c._onNode(new Node('notification', { type: 'server_sync', id: 'S', from: jid(`${ME}@${S}`) }, [new Node('collection', { name: 'regular_low', version: '9' })]));
  note(); await pause(5); assert.equal(find(find(c.iqs[0], 'sync'), 'collection').attrs.name, 'regular_low');
  note(); await pause(5); assert.equal(c.iqs.length, 1, 'the server asked to be left alone');
});

// ─── message kinds ───────────────────────────────────────────────────────────

test('business messages, invitations and the rest are read, and what is not is handed over whole', () => {
  const kind = (n, ...parts) => P.decodeMessageContainer(field(n, LEN, Buffer.concat(parts))), s = (n, v) => field(n, LEN, str(v));
  const button = Buffer.concat([s(1, 'id1'), field(2, LEN, s(1, 'Da'))]);
  assert.deepEqual(kind(42, s(1, 'T'), s(6, 'B'), field(9, LEN, button)), { type: 'buttons', title: 'T', text: 'B', footer: '', media: null, buttons: [{ id: 'id1', text: 'Da' }] });
  assert.deepEqual(kind(36, s(2, 'd'), field(5, LEN, Buffer.concat([s(1, 'S'), field(2, LEN, Buffer.concat([s(1, 'R'), s(3, 'r1')]))]))).sections, [{ title: 'S', rows: [{ id: 'r1', title: 'R', description: '' }] }]);
  const flow = field(6, LEN, field(1, LEN, Buffer.concat([s(1, 'cta_url'), s(2, '{"url":"https://a"}')])));
  assert.equal(kind(45, field(2, LEN, s(1, 'x')), flow).buttons[0].params.url, 'https://a');
  assert.equal(kind(88, s(1, 'q'), field(2, LEN, Buffer.concat([s(1, 'da'), field(2, INT, varint(3))]))).votes[0].count, 3);
  assert.deepEqual([kind(69, field(2, INT, varint(1))).outcome, kind(54).type, kind(77, field(1, LEN, text('c'))).comment.text], ['missed', 'requestPhoneNumber', 'c']);
  assert.equal(P.decodeMessageContainer(field(87, LEN, field(1, LEN, text('x')))).statusMention, true);
  const raw = field(22, LEN, s(3, 'x')), d = P.decodeMessageContainer(raw);
  assert.deepEqual([d.type, d.name, d.raw.equals(raw)], ['unknown', 'requestPayment', true]);
});

// ─── ids, requests and the phone's help ──────────────────────────────────────

test('a linked device marks its message ids, an SMS session does not', async t => {
  const c = client(t), ids = [], web = /^3EB0[0-9A-F]{18}$/;
  c._sender._sendMessage = async (_to, id) => { ids.push(id); return { id }; };
  await c._sender.sendText(GROUP, 'x'); await c._sender.sendPoll(GROUP, 'q', ['a', 'b'], 1); await c.sendPoll(GROUP, 'q', ['a', 'b'], 1);
  c.rejectCall('CALL', `${LID}@lid`); ids.push(c.out('call')[0].attrs.id);
  for (const id of ids) assert.match(id, web);
  assert.equal(new Set(ids).size, 4);
  c._mode = 'mobile'; await c._sender.sendText(GROUP, 'x'); assert.match(ids.pop(), /^[0-9A-F]{16}$/);
});

function asking(t) {
  const c = client(t);
  delete c._sendIq;
  c._scheduleReconnect = () => {};
  const iq = () => new Node('iq', { id: 'Q1', type: 'get' }, null);
  const back = () => { const s = { out: [], sendNode: n => s.out.push(n), close() {} }; c._socket = s; c._connected = true; c._settleReconnectWaiters(true); return s; };
  return { c, iq, back };
}

test('a request cut off by a lost connection is sent again on the next, once', async t => {
  const { c, iq, back } = asking(t), answer = c._sendIq(iq());
  c._onClose(); const next = back(); await pause(1);
  assert.deepEqual(next.out.map(n => n.attrs.id), ['Q1']);
  c._pendingIqs.get('Q1')(new Node('iq', { id: 'Q1', type: 'result' }, null));
  assert.equal((await answer).attrs.type, 'result');

  const twice = c._sendIq(iq()); c._onClose(); back(); await pause(1); c._onClose();
  assert.equal(await twice, null, 'not a third time');
  back(); const ping = c._sendIq(iq(), { noRetry: true, rejectOnNoReply: true }); c._onClose();
  await assert.rejects(ping, e => e.code === 'IQ_DISCONNECTED');
});

test('a request waits 75 seconds on a linked device and 15 on an SMS session', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { c, iq } = asking(t); let web = 'waiting', sms = 'waiting';
  c._sendIq(iq()).then(r => { web = r; }); t.mock.timers.tick(74999); await null; assert.equal(web, 'waiting');
  t.mock.timers.tick(1); await new Promise(setImmediate); assert.equal(web, null);
  c._mode = 'mobile'; c._sendIq(iq()).then(r => { sms = r; }); t.mock.timers.tick(15000); await new Promise(setImmediate); assert.equal(sms, null);
});

test('any number of sends may wait for the connection without a listener each', async t => {
  const { c, back } = asking(t), before = ['connected', 'close'].map(e => c.listenerCount(e));
  c._onClose(); const waits = Array.from({ length: 40 }, () => c._waitForReconnect(1000));
  assert.deepEqual(['connected', 'close'].map(e => c.listenerCount(e)), before);
  back(); assert.ok((await Promise.all(waits)).every(Boolean));
  c._onClose(); const last = c._waitForReconnect(1000); c.disconnect(); assert.equal(await last, false);
});

test('a message is asked for four times, with our keys from the second, or at once without a sender key', async t => {
  const c = client(t), kinds = r => r.content.map(x => x.description), asked = [];
  c.requestPlaceholderResend = async k => { asked.push(k.id); };
  for (let i = 0; i < 6; i++) await c._handleMessage(stanza('R1', broken));
  await pause(5);
  const [first, ...more] = c.out('receipt', 'retry');
  assert.deepEqual(kinds(first), ['retry', 'registration']);
  assert.deepEqual(first.content[0].attrs, { count: '1', id: 'R1', t: '1766000000', v: '1' });
  assert.deepEqual(more.map(r => [r.content[0].attrs.count, kinds(r).includes('keys')]), [['2', true], ['3', true], ['4', true]]);
  assert.deepEqual(asked, ['R1'], 'the phone is asked once');

  const s = await contact(t, c), who = `${LID}:5@lid`; await s.buildSKDM(GROUP, who);
  await c._handleMessage(stanza('R2', { type: 'skmsg', ciphertext: await s.senderKeyEncrypt(GROUP, who, text('x')) }, { from: jid(GROUP), participant: jid(`${LID}:5@lid`) })); await pause(5);
  assert.ok(kinds(c.out('receipt', 'retry').pop()).includes('keys'));
  c._mode = 'mobile'; await c._handleMessage(stanza('R3', broken)); await pause(5);
  const sms = c.out('receipt', 'retry').pop();
  assert.deepEqual([kinds(sms).includes('keys'), sms.content[0].attrs.error], [true, '0']);
});

test('a message held back reaches the application once, whoever sends it first', async t => {
  const c = client(t), s = await contact(t, c); c.requestPlaceholderResend = async () => {};
  const held = id => c._handleMessage(new Node('message', { id, from: jid(`${LID}:5@lid`), t: '1', type: 'text' }, [new Node('unavailable', { type: 'fanout' })]));
  const phone = id => c._handleProtocolMessage(c._decodeMsg(phoneAnswer(webMessage(`${LID}@lid`, id, text('o data')))), 'X', new Node('message', { from: jid(`${MY_LID}@lid`) }), true);
  const theirs = async id => { await c._handleMessage(stanza(id, await s.encrypt(c._myLid, text('o data')))); await pause(5); };
  await held('H1'); await theirs('H1'); phone('H1');
  await held('H2'); phone('H2'); await theirs('H2');
  assert.deepEqual(c.events('message').map(m => m.id), ['H1', 'H2']);
});

test('the sidecar of a video covers each 64 KiB and the block before it', async () => {
  const { encryptMedia, deriveMediaKeyData, streamingSidecar, uploadMedia } = require('../lib/MediaService'), https = require('node:https'), EventEmitter = require('node:events');
  const key = crypto.randomBytes(32), name = 'WhatsApp Video Keys', { encrypted } = encryptMedia(crypto.randomBytes(150000), key, name);
  const keys = deriveMediaKeyData(key, name), all = Buffer.concat([keys.subarray(0, 16), encrypted]), macs = [];
  for (let i = 0; i * 65536 < encrypted.length; i++) macs.push(crypto.createHmac('sha256', keys.subarray(48, 80)).update(all.subarray(i * 65536, i * 65536 + 65552)).digest().subarray(0, 10));
  assert.deepEqual(streamingSidecar(encrypted, key, name), Buffer.concat(macs));

  const real = https.request;
  https.request = (o, cb) => { const q = new EventEmitter(); q.write = () => true; q.end = () => { const r = new EventEmitter(); r.statusCode = 200; cb(r); r.emit('data', Buffer.from('{"url":"u","direct_path":"/p"}')); r.emit('end'); }; return q; };
  try {
    const up = (kind, web) => uploadMedia(kind, Buffer.alloc(70000), ['h'], 'a', null, { web });
    assert.equal((await up('video', true)).streamingSidecar.length, 20);
    assert.equal((await up('video', false)).streamingSidecar, undefined);
    assert.equal((await up('image', true)).streamingSidecar, undefined);
  } finally { https.request = real; }
  const vid = P.decodeFields(P.decodeFields(P.encodeMessage('video', P.encodeVideoMessage({ url: 'u', directPath: '/p', fileLength: 1, streamingSidecar: Buffer.from('side') })))[9]);
  assert.equal(String(vid[18]), 'side');
});

test('a history chunk is taken off the server once it has been read, by a linked device', async t => {
  const zlib = require('node:zlib'), c = client(t), gone = [];
  c._sender.deleteMedia = async (kind, file) => { gone.push([kind, file.directPath]); return true; };
  const chunk = (directPath, body) => ({ syncType: 0, directPath, initialHistBootstrapInlinePayload: body });
  const good = zlib.deflateSync(field(1, INT, varint(0)));
  c._handleHistorySync(chunk('/v/one', good), 'H'); c._handleHistorySync(chunk('/v/two', Buffer.from('not a chunk')), 'H'); await pause(30);
  assert.deepEqual(gone, [['md-msg-hist', '/v/one']]);
  assert.deepEqual([c.events('history_sync').length, c.events('history_sync_error').length], [1, 1]);
});

test('an app state collection that cannot be verified is asked of the phone, and its copy taken', async t => {
  const zlib = require('node:zlib'), Sync = require('../lib/appstate/AppStateSync'), Syncd = require('../lib/appstate/SyncdProto');
  const c = client(t, () => new Node('iq', { type: 'result' }, [new Node('sync', {}, [new Node('collection', { name: 'regular_low', version: '5' }, [new Node('snapshot', {}, Buffer.alloc(1))])])]));
  const keyId = Buffer.from([0, 0, 0, 0, 0, 1]), keyData = Buffer.alloc(32, 7), asked = [];
  saveAppStateSyncKeys(c._sessionDir, c._appStateKeyOwner(), { keys: [{ keyId: keyId.toString('hex'), keyData, timestamp: 1 }] });
  // The server's snapshot, version 5, under a MAC that is not its own.
  c._fetchAppStateBlob = async () => Buffer.concat([field(1, LEN, field(1, INT, varint(5))), field(3, LEN, Buffer.alloc(32, 9)), field(4, LEN, field(1, LEN, keyId))]);
  c.sendPeerDataOperationMessage = async pdo => { asked.push([pdo.peerDataOperationRequestType, pdo.syncdCollectionFatalRecoveryRequest.collectionName]); return 'RQ'; };
  await c.syncAppState(['regular_low']); await c.syncAppState(['regular_low'], { snapshot: true });
  assert.deepEqual(asked, [[8, 'regular_low']], 'once');
  assert.equal(await c.requestAppStateRecovery('regular_low'), null);
  await assert.rejects(c.requestAppStateRecovery('nothing'), /unknown app state collection/);

  const index = Buffer.from(JSON.stringify(['pin_v1', `${LID}@lid`])), valueMac = crypto.randomBytes(32), hash = crypto.randomBytes(128);
  const copy = version => Buffer.concat([field(1, LEN, field(1, INT, varint(version))), field(2, LEN, str('regular_low')),
    field(3, LEN, Buffer.concat([field(1, LEN, Syncd.encodeSyncActionData({ index, value: { pinAction: { pinned: true } }, apiVersion: 5, timestampMs: 1 })), field(2, LEN, keyId), field(3, LEN, valueMac)])), field(4, LEN, hash)]);
  await c._handleAppStateRecovery({ data: copy(4), compressed: false });
  assert.equal(c.events('chat_pinned').length, 0, 'older than ours');
  await c._handleAppStateRecovery({ data: zlib.gzipSync(copy(5)), compressed: true });
  const state = c._appState.get('regular_low'), mac = crypto.createHmac('sha256', Sync.mutationKeys(keyData).indexKey).update(index).digest('base64');
  assert.deepEqual([state.version, state.hash.equals(hash), state.indexValueMap[mac].valueMac.equals(valueMac)], [5, true, true]);
  assert.deepEqual(c.events('chat_pinned').map(e => [e.jid, e.pinned, e.remote]), [[`${LID}@lid`, true, true]]);
  assert.equal(c.events('app_state_sync').pop().collections.regular_low.recovery, true);
  await c._handleAppStateRecovery({ data: copy(5), compressed: false });
  assert.equal(c.events('chat_pinned').length, 1, 'ours is sound again');
});
