'use strict';

// Shape-only contract for the two-step (2FA) PIN methods. No account, PIN or
// live server is involved: the fixture answers canned IQ results so the tests
// assert the stanza whalibmob builds, not the server's behaviour.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode, encodeNode, decodeNode } = require('../lib/BinaryNode');

const text = (tag, value) => new BinaryNode(tag, {}, Buffer.from(value));
const result = (request, content = []) => new BinaryNode('iq', {
  id: request.attrs.id, type: 'result', from: { user: null, server: 's.whatsapp.net' }
}, content);

function fixture(answer) {
  let serial = 0;
  const sent = [];
  const c = Object.assign(Object.create(WhalibmobClient.prototype), {
    _connected: true, _mode: 'mobile', _pendingIqs: new Map(), _pendingAcks: new Map(),
    _genMsgId: () => '2FA' + (++serial),
    _stopTimers() {}, _scheduleReconnect() {},
    _socket: { sendNode(node) {
      sent.push(node);
      const response = answer && answer(node);
      if (response) queueMicrotask(() => c._onNode(response));
    } }
  });
  c.sent = sent;
  return c;
}

test('setTwoStepPin sends a six-digit code under 2fa in the account namespace', async () => {
  // The live server answers a successful set with an empty result.
  const c = fixture(n => result(n, []));
  const st = await c.setTwoStepPin('012 345');
  assert.equal(c.sent.length, 1);
  const n = decodeNode(encodeNode(c.sent[0]));
  assert.equal(n.attrs.type, 'set');
  assert.equal(n.attrs.xmlns, 'urn:xmpp:whatsapp:account');
  assert.equal(n.content[0].description, '2fa');
  assert.equal(n.content[0].content[0].description, 'code');
  assert.equal(n.content[0].content[0].content.toString(), '012345', 'leading zero kept');
  assert.deepEqual(st, { enabled: true, email: null });
});

test('setTwoStepPin attaches a recovery email when given', async () => {
  const c = fixture(n => result(n, []));
  const st = await c.setTwoStepPin('123456', { email: 'recover@example.invalid' });
  const email = c.sent[0].content[0].content.find(x => x.description === 'email');
  assert.ok(email, 'email child present');
  assert.equal(email.content.toString(), 'recover@example.invalid');
  assert.deepEqual(st, { enabled: true, email: 'recover@example.invalid' });
});

test('setTwoStepPin rejects a pin that is not six digits', async () => {
  const c = fixture();
  await assert.rejects(() => c.setTwoStepPin('12345'), /exactly 6 digits/);
  await assert.rejects(() => c.setTwoStepPin('1234567'), /exactly 6 digits/);
  assert.equal(c.sent.length, 0, 'nothing sent for an invalid pin');
});

test('removeTwoStepPin sends an empty code', async () => {
  const c = fixture(n => result(n, []));
  const st = await c.removeTwoStepPin();
  const n = decodeNode(encodeNode(c.sent[0]));
  assert.equal(n.attrs.type, 'set');
  assert.equal(n.content[0].description, '2fa');
  assert.equal(n.content[0].content[0].description, 'code');
  assert.equal(n.content[0].content[0].content.toString(), '');
  assert.deepEqual(st, { enabled: false, email: null });
});

test('getTwoStepStatus reads an enabled PIN from the echoed empty <code/>', async () => {
  // Live shape: a set PIN comes back as <2fa><code/></2fa>, email alongside when bound.
  const c = fixture(n => result(n, [new BinaryNode('2fa', {}, [
    new BinaryNode('code', {}, null), text('email', 'r@example.invalid')
  ])]));
  const st = await c.getTwoStepStatus();
  const n = decodeNode(encodeNode(c.sent[0]));
  assert.equal(n.attrs.type, 'get');
  assert.equal(n.content[0].description, '2fa');
  assert.deepEqual(st, { enabled: true, email: 'r@example.invalid' });
});

test('getTwoStepStatus reports disabled for an empty <2fa/>', async () => {
  // Live shape when no PIN is set.
  const c = fixture(n => result(n, [new BinaryNode('2fa', {}, [])]));
  assert.deepEqual(await c.getTwoStepStatus(), { enabled: false, email: null });
});

test('getTwoStepStatus reports disabled when no 2fa node comes back', async () => {
  const c = fixture(n => result(n, []));
  assert.deepEqual(await c.getTwoStepStatus(), { enabled: false, email: null });
});

test('two-step methods are refused on a companion (web) session', async () => {
  const c = fixture();
  c._mode = 'web';
  await assert.rejects(() => c.getTwoStepStatus(), /primary-account feature/);
  await assert.rejects(() => c.setTwoStepPin('123456'), /primary-account feature/);
  await assert.rejects(() => c.removeTwoStepPin(), /primary-account feature/);
});

test('the /2fa command is listed in the CLI help and dispatched', () => {
  const cli = fs.readFileSync(path.join(__dirname, '..', 'cli.js'), 'utf8');
  assert.match(cli, /\/2fa status/, 'help lists /2fa status');
  assert.match(cli, /\/2fa set <pin>/, 'help lists /2fa set');
  assert.match(cli, /\/2fa remove/, 'help lists /2fa remove');
  assert.ok(cli.includes("case '/2fa':"), '/2fa is dispatched');
});

test('the two-step verification doc exists and is linked from the README', () => {
  const root = path.join(__dirname, '..');
  assert.ok(fs.existsSync(path.join(root, 'docs', 'two-step-verification.md')),
    'docs/two-step-verification.md exists');
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  assert.ok(readme.includes('docs/two-step-verification.md'), 'README links the doc');
});
