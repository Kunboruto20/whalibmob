'use strict';
// Reports: what goes along, what stays here, and who it is about.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode, encodeNode, decodeNode } = require('../lib/BinaryNode');
const { createNewStore } = require('../lib/Store');
const P = require('../lib/proto/MessageProto');
const { buildReportingNode } = require('../lib/messages/ReportingToken');
const { PrimaryMessageStore } = require('../lib/primary/MessageStore');
const { withoutSecrets, kindOf } = require('../lib/Report');

const ME = '40700000001', ANA = '222@lid', GROUP = '120363000000000077@g.us', CHANNEL = '120363000000000099@newsletter';
const node = (tag, attrs, content) => new BinaryNode(tag, attrs || {}, content || null);
const find = (n, tag) => n.content.find(c => c.description === tag);

function client(t, { mode = 'mobile', answer, store = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'report-'));
  fs.chmodSync(dir, 0o700);
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false });
  Object.assign(c, { _mode: mode, _connected: true, _store: createNewStore(ME), _myLid: '999@lid', _socket: { sendNode() {}, close() {} }, asked: [], did: [] });
  c._sendIq = async n => { c.asked.push(decodeNode(encodeNode(n))); return answer ? answer(n) : node('iq', { type: 'result' }, [node('report', { id: 'R1' })]); };
  c.getGroupMetadata = async () => ({ subject: 'Bloc' });
  c.queryNewsletterMetadata = async () => ({ name: 'Canal' });
  for (const m of ['blockContact', 'leaveGroup', 'leaveNewsletter']) c[m] = async j => { c.did.push([m, j]); };
  if (store) c._messageStore = PrimaryMessageStore.open({ dir, phone: ME });
  t.after(() => { if (c._messageStore) c._messageStore.close(); c.disconnect(); fs.rmSync(dir, { recursive: true, force: true }); });
  return c;
}
// A message as its event gives it, with the token its sender put beside it.
function arrived(content, { from = ANA, participant = from, to = '999@lid', id = 'M1', token = true } = {}) {
  const secret = crypto.randomBytes(32);
  const raw = Buffer.concat([content, P.encodeMessageContextInfo({ messageSecret: secret })]);
  const reporting = buildReportingNode({ plaintext: raw, msgId: id, remoteJid: to, senderJid: participant, BinaryNode });
  const event = { id, from, participant, ts: 1790000000, fromMe: false, node: node('message', { id, from }, token ? [reporting] : []) };
  Object.defineProperty(event, 'raw', { value: raw, enumerable: false });
  return { event, raw, secret, token: reporting && reporting.content[0].content };
}

test('a person, with a message: its content, its token, and the key that proves it', async t => {
  const c = client(t), m = arrived(P.encodeText('câștigi 1000 euro'));
  assert.deepEqual(await c.report(ANA, { messages: [m.event] }), { reportId: 'R1', messages: 1 });
  const [iq] = c.asked, list = iq.content[0];
  assert.deepEqual([iq.attrs.xmlns, iq.attrs.type, String(list.attrs.jid), list.attrs.spam_flow], ['spam', 'set', ANA, 'message_menu']);
  const [msg] = list.content;
  assert.deepEqual([String(msg.attrs.from), msg.attrs.id, msg.attrs.t], [ANA, 'M1', '1790000000']);
  const raw = find(msg, 'raw');
  assert.deepEqual(raw.attrs, { v: '2', local_message_type: '0' });
  assert.deepEqual(raw.content, P.encodeText('câștigi 1000 euro'));
  assert.ok(!raw.content.includes(m.secret), 'the secret of the message stays here');
  const proof = find(msg, 'content_validation');
  assert.equal(proof.attrs.type, 'e2e_proto_message');
  assert.deepEqual(find(proof, 'reporting_token').content, m.token);
  const key = find(proof, 'reporting_token_key').content;
  assert.equal(key.length, 32);
  // Without the sender's token in the stanza the same one is made here.
  const bare = client(t), again = arrived(P.encodeText('x'), { token: false });
  await bare.report(ANA, { messages: [again.event] });
  assert.deepEqual(find(find(bare.asked[0].content[0].content[0], 'content_validation'), 'reporting_token').content, again.token || buildReportingNode({ plaintext: again.raw, msgId: 'M1', remoteJid: '999@lid', senderJid: ANA, BinaryNode }).content[0].content);
});

test('a group is named, and each message by who sent it; the group can be left', async t => {
  const c = client(t), m = arrived(P.encodeText('x'), { from: GROUP, participant: ANA, to: GROUP });
  await c.report(GROUP, { messages: [m.event], leave: true });
  const list = c.asked[0].content[0];
  assert.deepEqual([String(list.attrs.jid), list.attrs.subject, String(list.content[0].attrs.from)], [GROUP, 'Bloc', ANA]);
  assert.deepEqual(find(find(list.content[0], 'content_validation'), 'reporting_token').content, m.token);
  assert.deepEqual(c.did, [['leaveGroup', GROUP]]);
});

test('a linked device reports the way the web client does', async t => {
  const c = client(t, { mode: 'web' }), m = arrived(P.encodeText('x'), { from: GROUP, participant: ANA, to: GROUP });
  await c.report(GROUP, { messages: [m.event] });
  const [msg] = c.asked[0].content[0].content;
  assert.deepEqual([String(msg.attrs.from), String(msg.attrs.participant), msg.attrs.participant_type, msg.attrs.type], [GROUP, ANA, 'original_sender', 'text']);
  assert.equal(find(msg, 'raw').attrs.local_message_type, '8');
  assert.equal(msg.content.length, 1);
});

test('a person alone, blocked too; a channel by its name', async t => {
  const c = client(t);
  c._storeLidPnMapping(ANA, '40722222222@s.whatsapp.net');
  assert.deepEqual(await c.report('40722222222', { block: true }), { reportId: 'R1', messages: 0 });
  assert.equal(String(c.asked[0].content[0].attrs.jid), ANA, 'by their LID once it is known');
  assert.equal(c.asked[0].content[0].attrs.spam_flow, 'account_info_report');
  assert.deepEqual(c.did, [['blockContact', '40722222222']]);
  await c.report(CHANNEL);
  assert.deepEqual([c.asked[1].content[0].attrs.subject, c.asked[1].content[0].attrs.spam_flow], ['Canal', 'newsletter_info_report']);
});

test('without messages a phone sends the last five it keeps of that chat, not its own', async t => {
  const c = client(t, { store: true });
  for (let i = 1; i <= 7; i++) c._messageStore.recordIncoming({ id: 'S' + i, chat: ANA, ts: 1790000000 + i, raw: P.encodeText('m' + i), info: { kind: 'content' } });
  c._messageStore.recordOutgoing({ id: 'O1', chat: ANA, ts: 1790000100, raw: P.encodeText('al meu'), info: { kind: 'content' } });
  assert.equal((await c.report(ANA)).messages, 5);
  const sent = c.asked[0].content[0].content;
  assert.deepEqual(sent.map(m => m.attrs.id), ['S3', 'S4', 'S5', 'S6', 'S7']);
  assert.equal(sent[0].content.length, 1, 'nothing to prove them with');
});

test('refused by the server, and what the app takes as done', async t => {
  const refuse = code => () => node('iq', { type: 'error' }, [node('error', { code: String(code) })]);
  await assert.rejects(client(t, { answer: refuse(429) }).report(ANA), /429/);
  assert.deepEqual(await client(t, { answer: refuse(548) }).report(ANA), { reportId: null, messages: 0 });
});

test('who and what cannot be reported', async t => {
  const c = client(t), m = arrived(P.encodeText('x'));
  await assert.rejects(c.report(ME), /this account/);
  await assert.rejects(c.report('status@broadcast'), /neither/);
  await assert.rejects(c.report(ANA, { messages: [{ id: 'X', node: null }] }), /message event/);
  await assert.rejects(c.report(ANA, { messages: [Object.assign(Object.create(m.event, { raw: { value: m.raw } }), { fromMe: true })] }), /our own/);
  assert.equal(c.asked.length, 0);
});

test('the keys in a message stay here; its kind is found through its envelopes', () => {
  const text = P.encodeText('x'), skdm = P.encodeSenderKeyDistributionMessage(GROUP, Buffer.alloc(40, 7));
  assert.deepEqual(withoutSecrets(Buffer.concat([skdm, text, P.encodeMessageContextInfo({ messageSecret: Buffer.alloc(32, 9) })])), text);
  assert.throws(() => withoutSecrets(Buffer.from([0x0a, 0x7f, 1])), /cannot be read/);
  const img = P.encodeMessage('image', P.encodeImageMessage({ fileLength: 1 }));
  assert.deepEqual(kindOf(P.encodeViewOnce(55, img), false), { mediatype: 'image', number: 1 });
  assert.deepEqual(kindOf(P.encodeMessage('audio', P.encodeAudioMessage({ fileLength: 1, ptt: true })), true), { mediatype: 'ptt', number: 47 });
});

test('to the admins of a group only the id; an admin reads what was reported', async t => {
  const c = client(t, { answer: n => node('iq', { type: 'result' }, n.attrs.type === 'get' ? [node('reports', {}, [node('report', { message_id: 'M1' }, [node('reporter', { jid: ANA, timestamp: '1790000000' })])])] : null) });
  await c.reportToAdmins(GROUP, 'M1');
  const [iq] = c.asked;
  assert.deepEqual([iq.attrs.xmlns, String(iq.attrs.to), iq.content[0].description, iq.content[0].content[0].attrs], ['w:g2', GROUP, 'reports', { message_id: 'M1' }]);
  assert.deepEqual(await c.getReportedMessages(GROUP), [{ messageId: 'M1', reporters: [{ jid: ANA, ts: 1790000000 }] }]);
  await c.changeGroupSetting(GROUP, 'report_to_admins', 'all');
  assert.equal(c.asked[2].content[0].description, 'allow_admin_reports');
});
