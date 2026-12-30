'use strict';

// A registered number is the phone: it makes the salt cstokens come from,
// sends them from the first message, and gives the salt to its linked devices.

const test   = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode } = require('../lib/BinaryNode');
const { createNewStore, loadStore, saveStore, storeToJson, storeFromJson } = require('../lib/Store');
const { createNewWebStore, webStoreToJson } = require('../lib/WebStore');
const MessageSender = require('../lib/messages/MessageSender');
const SyncdProto = require('../lib/appstate/SyncdProto');
const { nctSaltPatch } = require('../lib/appstate/Mutations');

const PHONE = '15550000123';
const LID   = '55443322110099';
const SENT = 24941, SHARED = 24915, EVERY = 26897;
const mac = (salt, jid) => crypto.createHmac('sha256', salt).update(jid, 'utf8').digest('hex');
const settle = () => new Promise(r => setImmediate(() => setImmediate(r)));

// A login without the network. props: the AB props the server answers with.
function phone(t, { dir, props, linked = false, mode = 'mobile' } = {}) {
  if (!dir) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'primary-cstoken-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  }
  const file = path.join(dir, PHONE + '.json');
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, messageStore: false });
  c._store = fs.existsSync(file) ? loadStore(file) : createNewStore(PHONE);
  c._store.registered = true;
  c._mode = mode;
  c.patches = [];
  Object.assign(c, {
    _scheduleReconnect() {}, _startTimers() {}, _sendActiveIq() {}, _requestMediaConnection() {},
    _sendUnifiedSession() {}, _acceptLoginTos() {}, _saveWebStore() {}, async _ensureServerPreKeys() {},
    async _verifyServerKeyBundle() {}, async queryPrivacySettings() {},
    async queryAbProps() { c._abProps = props ? { props } : null; },
    async _sendAppStatePatch(p) { if (c.refusePatch) throw new Error('refused'); c.patches.push(p); }
  });
  c._socket = { sendNode() {}, close() {} };
  c._appState = { get: () => ({ version: linked ? 1 : 0 }) };
  c._appStateKeys = () => ({});
  c._newestAppStateKey = () => (linked ? { id: Buffer.alloc(6), keyData: Buffer.alloc(32) } : null);
  c.login = async () => { c._onOpen(new BinaryNode('success', {}, [])); await settle(); return c; };
  c.dir = dir; c.file = file;
  return c;
}

// ─── the salt ────────────────────────────────────────────────────────────────

test('the first login makes a salt of 32 bytes and writes it to the session file', async t => {
  const c = await phone(t).login();
  assert.equal(c._nctSalt().length, 32);
  assert.equal(loadStore(c.file).nctSalt, c._store.nctSalt);
});

test('a salt once made stays the same over logins and restarts', async t => {
  const a = await phone(t).login();
  const salt = a._store.nctSalt;
  await a.login();
  assert.equal(a._store.nctSalt, salt);
  const b = await phone(t, { dir: a.dir }).login();
  assert.equal(b._store.nctSalt, salt);
});

test('a session file written before salts existed gets one at its next login', async t => {
  const c = phone(t);
  const json = storeToJson(c._store);
  delete json.nctSalt;
  delete json.nctSaltSyncedAt;
  c._store = storeFromJson(json);
  assert.equal(c._store.nctSalt, null);
  await c.login();
  assert.equal(c._nctSalt().length, 32);
});

test('a linked device never makes a salt nor gives one', async t => {
  const c = await phone(t, { mode: 'web', linked: true }).login();
  assert.equal(c._nctSalt(), null);
  c._store.nctSalt = crypto.randomBytes(32).toString('base64');
  await c._shareNctSalt();
  assert.equal(c.patches.length, 0);
});

test('the file of a linked device has the salt and nothing new', () => {
  const store = createNewWebStore();
  const json = JSON.parse(JSON.stringify(webStoreToJson(store)));
  assert.equal(json.nctSalt, null);
  assert.equal('nctSaltSyncedAt' in json, false);
});

test('the phone keeps its own salt, whatever comes in over app state or history', async t => {
  const c = await phone(t).login();
  const salt = c._store.nctSalt;
  let told = 0;
  c.on('nct_salt', () => told++);
  const index = ['nct_salt_sync'], action = { nctSaltSyncAction: { salt: crypto.randomBytes(32) } };
  c._applyAppStateMutation('regular_high', { index, action, operation: SyncdProto.SET });
  c._applyAppStateMutation('regular_high', { index, action: {}, operation: SyncdProto.REMOVE });
  c._storeHistoryAccountData({ nctSalt: crypto.randomBytes(32) });
  assert.equal(c._store.nctSalt, salt);
  assert.equal(told, 0);
});

// ─── the token ───────────────────────────────────────────────────────────────

test('the token is there from the first login, with nothing said by the server', async t => {
  const c = await phone(t).login();
  assert.equal(c._csTokenFor(LID + '@lid').toString('hex'), mac(c._nctSalt(), LID + '@lid'));
});

test('the server can switch the token off for the account, and on', async t => {
  assert.equal((await phone(t, { props: { [SENT]: '0' } }).login())._csTokenFor(LID + '@lid'), null);
  assert.equal((await phone(t, { props: { [SENT]: '1' } }).login())._csTokenFor(LID + '@lid').length, 32);
});

test('a linked device does not read the switch', async t => {
  const c = await phone(t, { mode: 'web', props: { [SENT]: '0' } }).login();
  c._store.nctSalt = crypto.randomBytes(32).toString('base64');
  assert.equal(c._csTokenFor(LID + '@lid').length, 32);
});

// A send that the server refuses with 479 as long as it carries a cstoken.
function sender({ mode = 'mobile', refuse, tcToken = null }) {
  const client = Object.assign(Object.create(WhalibmobClient.prototype), {
    _mode: mode, _store: { nctSalt: crypto.randomBytes(32).toString('base64') }, _pnToLid: new Map(), _tcTokenFor: () => tcToken
  });
  const s = Object.create(MessageSender.prototype || MessageSender.MessageSender.prototype);
  const tries = [];
  let id = 0;
  Object.assign(s, {
    _client: client, _newId: () => 'M' + (++id), async _resolveDmTarget(toJid, options) { return { toJid, options }; },
    async _clearSignalSessionsForJid() {},
    async _sendDMMessage(jid, msgId) {
      const token = !client._tcTokenFor(jid) && !!client._csTokenFor(jid);
      tries.push([msgId, token]);
      if (refuse(token, tries.length)) throw new Error('send rejected: 479');
      return { id: msgId };
    }
  });
  return { s, client, tries, send: () => s._sendMessage(LID + '@lid', 'M0', Buffer.alloc(1), null, {}) };
}

test('479 over a stale session: the second try keeps the token, and so do the next sends', async () => {
  const f = sender({ refuse: (token, n) => n === 1 });
  await f.send();
  assert.deepEqual(f.tries.map(x => x[1]), [true, true]);
  assert.equal(f.client._csTokenFor(LID + '@lid').length, 32);
});

test('479 because of the token: the third try goes without it, and so do the next sends', async () => {
  const f = sender({ refuse: token => token });
  await f.send();
  assert.deepEqual(f.tries.map(x => x[1]), [true, true, false]);
  assert.equal(new Set(f.tries.map(x => x[0])).size, 3, 'a new id each time');
  await f.send();
  assert.equal(f.tries.length, 4);
  assert.equal(f.tries[3][1], false);
});

test('479 whatever is sent: the send fails and the token is not blamed', async () => {
  const f = sender({ refuse: () => true });
  await assert.rejects(f.send(), /479/);
  assert.equal(f.tries.length, 3);
  assert.equal(f.client._csTokenFor(LID + '@lid').length, 32);
});

test('479 on a linked device, or with a tctoken: two tries, as before', async () => {
  const web = sender({ mode: 'web', refuse: () => true });
  await assert.rejects(web.send(), /479/);
  assert.equal(web.tries.length, 2);
  const tc = sender({ tcToken: Buffer.alloc(8), refuse: () => true });
  await assert.rejects(tc.send(), /479/);
  assert.equal(tc.tries.length, 2);
});

// ─── given to the linked devices ─────────────────────────────────────────────

test('the mutation reads back as the action a linked device takes the salt from', () => {
  const salt = crypto.randomBytes(32), patch = nctSaltPatch(salt);
  assert.equal(patch.name, 'regular_high');
  assert.deepEqual(patch.index, ['nct_salt_sync']);
  assert.equal(patch.apiVersion, 1);
  const read = SyncdProto.decodeSyncActionValue(SyncdProto.encodeSyncActionValue(patch.action, 1700000000000));
  assert.deepEqual(read.nctSaltSyncAction.salt, salt);
});

test('with no linked device nothing is written to app state', async t => {
  const c = await phone(t).login();
  assert.equal(c.patches.length, 0);
  assert.equal(c._store.nctSaltSyncedAt, 0);
});

test('with a linked device the salt is given once, and not again after a restart', async t => {
  const c = await phone(t, { linked: true }).login();
  assert.equal(c.patches.length, 1);
  assert.deepEqual(c.patches[0].action.nctSaltSyncAction.salt, c._nctSalt());
  await c.login();
  assert.equal(c.patches.length, 1);
  assert.equal((await phone(t, { dir: c.dir, linked: true }).login()).patches.length, 0);
});

test('the same salt is given again once the interval the server set is over', async t => {
  const c = await phone(t, { linked: true, props: { [EVERY]: '3600' } }).login();
  await c.login();
  assert.equal(c.patches.length, 1, 'not before');
  c._store.nctSaltSyncedAt -= 3600;
  await c.login();
  assert.equal(c.patches.length, 2);
  assert.deepEqual(c.patches[1], c.patches[0]);
});

test('switched off by the server, or refused: not given, and tried again at the next login', async t => {
  assert.equal((await phone(t, { linked: true, props: { [SHARED]: '0' } }).login()).patches.length, 0);
  const c = phone(t, { linked: true });
  c.refusePatch = true;
  await c.login();
  assert.equal(c._store.nctSaltSyncedAt, 0);
  c.refusePatch = false;
  await c.login();
  assert.equal(c.patches.length, 1);
});
