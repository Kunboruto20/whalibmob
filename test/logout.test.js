'use strict';

// Unlinking a companion: what the library leaves on disk, and the shell's /logout.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');
const { spawn } = require('node:child_process');

const BinaryNode = require('../lib/BinaryNode');
const Node = BinaryNode.BinaryNode || BinaryNode;
const { WhalibmobClient } = require('../lib/Client');
const { createNewWebStore, saveWebStore, loadWebStore } = require('../lib/WebStore');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { DeviceManager } = require('../lib/DeviceManager');

const ME = '40711111111';
const DEAD = ['.web.signal.json', '.web.sk.json', '.web.appState.json', '.web.appStateKeys.json', '.web.device-cache.json', '.web.pre-key-7.json'];
const KEPT = ['.json', '.signal.json', '.sk.json', '.pre-key-7.json', '.appState.json', '.web.history.json', '.web.messages.json', '.web.lid-mapping.json'];

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logout-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function linked(t, reply) {
  const dir = tmp(t);
  for (const s of [...DEAD, ...KEPT]) fs.writeFileSync(path.join(dir, ME + s), '{}');
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  c._mode = 'web';
  c._sessionDir = dir;
  c._webSessionFile = path.join(dir, ME + '.web.json');
  c._store = Object.assign(createNewWebStore(ME), { registered: true, deviceIndex: 3, advSecretKey: 'x',
    me: { id: ME + ':3@s.whatsapp.net', lid: '1:3@lid' }, browser: ['Mine', 'Chrome', '1'], syncFullHistory: false });
  saveWebStore(c._store, c._webSessionFile);
  c._signal = SignalProtocol.fromStore(c._store, path.join(dir, ME + '.web.signal.json'), path.join(dir, ME + '.web.sk.json'));
  c._devMgr = new DeviceManager(c);
  c._devMgr.attachSession(dir, ME + '.web');
  c._connected = true;
  c._socket = { sendNode() {}, close() {} };
  c._sendIq = async n => reply(c, n);
  const failures = [];
  c.on('auth_failure', e => failures.push(e));
  return { c, dir, failures, has: s => fs.existsSync(path.join(dir, ME + s)) };
}

test('an accepted logout drops the keys of the link and nothing else', async t => {
  const { c, dir, has } = linked(t, () => new Node('iq', { type: 'result' }, null));
  const identity = Buffer.from(c._store.identityKeyPair.public).toString('hex');
  c._devMgr._dcAdd && c._devMgr._dcAdd('40722222222', 0);
  assert.equal(await c.logout(), true);
  await new Promise(r => setTimeout(r, 1500));     // a write still waiting must not bring one back
  assert.deepEqual(DEAD.filter(has), []);
  assert.deepEqual(KEPT.filter(s => !has(s)), []);
  const store = loadWebStore(path.join(dir, ME + '.web.json'));
  assert.equal(store.registered, false);
  assert.equal(store.me, null);
  assert.deepEqual(store.browser, ['Mine', 'Chrome', '1']);
  assert.equal(store.syncFullHistory, false);
  assert.notEqual(Buffer.from(store.identityKeyPair.public).toString('hex'), identity, 'the next link is a new device');
});

test('a refused logout keeps every file', async t => {
  const { c, dir, has } = linked(t, () => new Node('iq', { type: 'error' }, null));
  assert.equal(await c.logout(), false);
  c._releaseSessionFiles();
  assert.deepEqual([...DEAD, ...KEPT].filter(s => !has(s)), []);
  assert.equal(loadWebStore(path.join(dir, ME + '.web.json')).registered, true);
});

test('being dropped before the answer is a logout too, and no failure', async t => {
  const gone = new Node('stream:error', { code: '401' }, [new Node('conflict', { type: 'device_removed' }, null)]);
  const { c, failures } = linked(t, c => { c._onNode(gone); return null; });
  assert.equal(await c.logout(), true);
  assert.deepEqual(failures, []);

});

// Each way the server says the link is over, on a live connection and at login.
const WAYS = {
  'removed on the phone':  [c => c._onNode(new Node('stream:error', { code: '401' }, [new Node('conflict', { type: 'device_removed' }, null)])), '401'],
  'refused while online':  [c => c._handleFailure(new Node('failure', { reason: '403' }, null)), '403'],
  'refused at login':      [c => c._onSocketError(Object.assign(new Error('WhatsApp auth failure 401'), { code: '401', loggedOut: true })), '401']
};
for (const [name, [happen, reason]] of Object.entries(WAYS)) {
  test('a link ' + name + ' can be made again: the dead session is gone before anyone is told', t => {
    const { c, dir, failures, has } = linked(t, () => null);
    let atEvent = null;
    c.on('error', () => {});
    c.on('auth_failure', () => { atEvent = loadWebStore(path.join(dir, ME + '.web.json')).registered; });
    happen(c);
    assert.equal(failures.length, 1);
    assert.equal(failures[0].reason, reason);
    assert.equal(failures[0].loggedOut, true);
    assert.equal(atEvent, false);
    assert.deepEqual(DEAD.filter(has), []);
    assert.deepEqual(KEPT.filter(s => !has(s)), []);
  });
}

test('a passing refusal, or a registered number\'s 401, drops nothing', t => {
  const busy = linked(t, () => null);
  busy.c._scheduleReconnect = () => {};
  busy.c._handleFailure(new Node('failure', { reason: '503' }, null));
  assert.equal(busy.failures[0].loggedOut, false);
  assert.equal(loadWebStore(path.join(busy.dir, ME + '.web.json')).registered, true);
  busy.c._releaseSessionFiles();

  const own = linked(t, () => null);
  own.c._mode = 'mobile';
  own.c.on('error', () => {});
  own.c._handleFailure(new Node('failure', { reason: '401' }, null));
  own.c._releaseSessionFiles();
  assert.deepEqual([...DEAD, ...KEPT].filter(s => !own.has(s)), []);
});

// ─── /logout ─────────────────────────────────────────────────────────────────

const CLI  = path.join(__dirname, '..', 'cli.js');
const FAKE = path.join(__dirname, 'helpers', 'fake-cli-client.js');

async function shell(t, kind, answers) {
  const dir = tmp(t), at = path.join(dir, 's', ME), log = path.join(dir, 'calls.jsonl'), file = path.join(dir, 'scenario.json');
  fs.mkdirSync(at, { recursive: true });
  fs.writeFileSync(path.join(at, ME + (kind === 'web' ? '.web.json' : '.json')),
    JSON.stringify({ registered: true, phoneNumber: ME, me: { id: ME + ':5@s.whatsapp.net' } }));
  fs.writeFileSync(file, JSON.stringify({ log, answers }));
  const child = spawn(process.execPath, ['-r', FAKE, CLI, 'connect', ME, '--no-debug'], { cwd: dir, stdio: 'pipe',
    env: { PATH: process.env.PATH, HOME: dir, USERPROFILE: dir, WA_SESSION_DIR: path.join(dir, 's'), WA_NO_DONATE: '1', WA_FAKE_CLIENT: file } });
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let text = '';
  child.stdout.on('data', d => { text += d; });
  child.stderr.on('data', d => { text += d; });
  const until = async p => { for (let i = 0; i < 300 && !p.test(text); i++) await new Promise(r => setTimeout(r, 50)); assert.match(text, p); return text; };
  await until(/connected as/);
  return {
    type: async (line, p) => { text = ''; child.stdin.write(line + '\n'); return until(p); },
    asked: () => fs.readFileSync(log, 'utf8').split('\n').filter(l => l.includes('"logout"')).length
  };
}

test('/logout asks first, unlinks, and leaves the shell disconnected', async t => {
  const wa = await shell(t, 'web', { logout: [{ result: true }] });
  await wa.type('/logout', /unlink this device from \+40711111111\? {2}\[y\/N\] $/);
  await wa.type('', /still linked/);
  assert.equal(wa.asked(), 0);
  await wa.type('/logout', /\[y\/N\] $/);
  const seen = await wa.type('y', /\/qrcode 40711111111/);
  assert.match(seen, /unlinked/);
  assert.equal(wa.asked(), 1);
  await wa.type('/logout', /not connected/);
});

test('/logout says so when WhatsApp did not confirm it', async t => {
  const wa = await shell(t, 'web', { logout: [{ result: false }] });
  await wa.type('/logout', /\[y\/N\] $/);
  await wa.type('y', /did not confirm the removal[\s\S]*Linked devices/);
});

test('/logout on a registered number explains itself and touches nothing', async t => {
  const wa = await shell(t, 'mobile', {});
  const seen = await wa.type('/logout', /\/disconnect closes/);
  assert.match(seen, /the account's own phone/);
  assert.equal(wa.asked(), 0);
  await wa.type('/autoread on', /auto read receipts/);
});
