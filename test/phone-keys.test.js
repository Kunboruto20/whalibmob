'use strict';
// The keys a phone renews by itself: the one its settings are sealed with, and
// the signed pre-key. A linked device follows along here with only what it was
// given, the way the real one has to.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode } = require('../lib/BinaryNode');
const { createNewStore, storeToJson, storeFromJson } = require('../lib/Store');
const { AppStateStore } = require('../lib/appstate/AppStateStore');
const Sync = require('../lib/appstate/AppStateSync');
const SyncdProto = require('../lib/appstate/SyncdProto');
const Mutations = require('../lib/appstate/Mutations');
const { newState } = require('../lib/appstate/LTHash');
const P = require('../lib/proto/MessageProto');
const { lostDevice } = require('../lib/primary/SettingsKey');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const curve = require('../lib/curve');

const PHONE = '15550000123', DAY = 86400000, FIRST = 'a1b2c3d4e5f6', CHAT = '111@lid';
const PEER = crypto.randomBytes(32);

function phone(t, { age = 0, devices = [[7, 1]], state = { rawId: 77, timestamp: 1, currentIndex: 1, validIndexes: [0, 1] }, made = [0, 1], peer = PEER } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-keys-'));
  fs.chmodSync(dir, 0o700);
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false });
  Object.assign(c, { _store: createNewStore(PHONE), _connected: true, _scheduleReconnect() {}, sent: [], queries: 0, patches: [], devices, _ownDevicesSeen: false });
  c._store.registered = true;
  c._socket = { sendNode: (n) => c.sent.push(n), close() {} };
  c._signal = {
    sessionAddress: (jid) => jid.split('@')[0].replace(':', '.'), async deleteSession() {},
    store: { async loadIdentityKey() { return peer && Buffer.concat([Buffer.from([5]), peer]); } },
    async encrypt(jid, m) { return { type: 'msg', ciphertext: m }; }
  };
  c._devMgr = { clearCache() {} };
  c._appState = new AppStateStore(path.join(dir, PHONE + '.appState.json'));
  const first = { keyData: crypto.randomBytes(32).toString('base64'), timestamp: Date.now() - age,
    fingerprint: { rawId: 77, currentIndex: 1, deviceIndexes: made }, source: 'primary_bootstrap' };
  fs.writeFileSync(path.join(dir, PHONE + '.appStateKeys.json'), JSON.stringify({ [FIRST]: first }), { mode: 0o600 });
  c._primaryLinkingForSession().journal.update((s) => { s.transaction = { id: crypto.randomUUID(), method: 'code', phase: 'awaiting_confirmation', startedAt: 1,
    peer: PEER.toString('base64'), state, before: [{ id: 0, hasKeyIndex: false, keyIndex: 0 }], expectedDeviceId: 7 }; });
  // The server: who is linked, and the settings it keeps.
  c._sendIq = async (n) => {
    if (n.attrs.xmlns === 'usync') {
      c.queries++;
      const list = [[0, 0], ...c.devices].map(([id, k]) => new BinaryNode('device', k ? { id: String(id), 'key-index': String(k) } : { id: String(id) }, null));
      return new BinaryNode('iq', { type: 'result', id: n.attrs.id }, [new BinaryNode('usync', { sid: n.content[0].attrs.sid }, [new BinaryNode('list', {}, [
        new BinaryNode('user', { jid: PHONE + '@s.whatsapp.net' }, [new BinaryNode('devices', {}, [new BinaryNode('device-list', {}, list)])])])])]);
    }
    const col = n.content[0].content[0];
    c.patches.push(SyncdProto.decodePatch(col.content[0].content));
    c.patches[c.patches.length - 1].version = c.patches.length;
    return new BinaryNode('iq', { type: 'result' }, [new BinaryNode('sync', {}, [new BinaryNode('collection', { name: col.attrs.name }, null)])]);
  };
  c._primaryLinkingForSession().iq = async (content, xmlns, type) => c._sendIq(new BinaryNode('iq', { id: 'q', xmlns, type }, content));
  t.after(() => { c.disconnect(); fs.rmSync(dir, { recursive: true, force: true }); });
  c.keys = () => JSON.parse(fs.readFileSync(path.join(dir, PHONE + '.appStateKeys.json'), 'utf8'));
  // What the linked device makes of it, with the keys it was given.
  c.companion = () => {
    const keys = { [Buffer.from(FIRST, 'hex').toString('base64')]: { keyData: Buffer.from(first.keyData, 'base64') } };
    for (const n of c.sent.filter((x) => x.description === 'message')) {
      const m = P.decodeMessageContainer(n.content.find((x) => x.description === 'enc').content);
      for (const k of (m.appStateSyncKeyShare || { keys: [] }).keys) keys[Buffer.from(k.keyId, 'hex').toString('base64')] = { keyData: k.keyData };
    }
    const seen = [], r = Sync.decodePatches('regular_low', c.patches, newState(), (id) => keys[id] || null, (m) => seen.push(m), true);
    return { seen, macOk: !r.macFailed, skipped: r.skipped, records: Object.keys(r.state.indexValueMap).length };
  };
  return c;
}
const pin = (c, on) => c._sendAppStatePatch(Mutations.pinPatch(CHAT, on));
const shares = (c) => c.sent.filter((n) => n.description === 'message').length;

test('a young key stays, and who is linked is asked only once', async (t) => {
  const c = phone(t);
  await pin(c, true); await pin(c, false);
  assert.deepEqual(Object.keys(c.keys()), [FIRST]);
  assert.equal(c.queries, 1);
  assert.equal(shares(c), 0);
});

test('a month old: a new one, next in number, given to the linked device before it is used', async (t) => {
  const c = phone(t);
  await pin(c, true);
  const keys = c.keys();
  keys[FIRST].timestamp -= 31 * DAY;
  fs.writeFileSync(path.join(c._sessionDir, PHONE + '.appStateKeys.json'), JSON.stringify(keys), { mode: 0o600 });
  await pin(c, false);

  const ids = Object.keys(c.keys());
  assert.equal(ids.length, 2);
  const made = ids.find((id) => id !== FIRST);
  assert.equal(made, '0000' + (parseInt(FIRST.slice(4), 16) + 1).toString(16).padStart(8, '0'));
  assert.deepEqual(c.keys()[made].fingerprint, { rawId: 77, currentIndex: 1, deviceIndexes: [0, 1] });
  assert.equal(shares(c), 1);

  const web = c.companion();
  assert.equal(web.macOk, true);
  assert.equal(web.skipped, 0);
  assert.equal(web.records, 1, 'the record under the old key is gone, not doubled');
  const last = web.seen[web.seen.length - 1];
  assert.equal(last.operation, SyncdProto.SET);
  assert.equal(last.action.pinAction.pinned, false);

  await pin(c, true);
  assert.equal(Object.keys(c.keys()).length, 2, 'and then it holds for a month');
  assert.equal(c.companion().records, 1);
});

test('a device that is gone: a new key, at the next change after the phone hears of it', async (t) => {
  const c = phone(t, { devices: [[7, 2]], state: { rawId: 77, timestamp: 2, currentIndex: 2, validIndexes: [0, 2] } });
  await pin(c, true);
  assert.equal(Object.keys(c.keys()).length, 2, 'the key was made for index 1, which is gone');
  await pin(c, false);
  assert.equal(Object.keys(c.keys()).length, 2);

  c.devices = [];
  c._forgetOwnDeviceList();
  const before = shares(c);
  await pin(c, true);
  assert.equal(Object.keys(c.keys()).length, 3);
  assert.equal(shares(c), before, 'nobody is left to give it to');
});

test('a device this phone did not link gets no key, and the old one stays in use', async (t) => {
  for (const c of [phone(t, { age: 31 * DAY, devices: [[7, 1], [9, 3]] }), phone(t, { age: 31 * DAY, peer: crypto.randomBytes(32) })]) {
    await pin(c, true);
    assert.deepEqual(Object.keys(c.keys()), [FIRST]);
    assert.equal(shares(c), 0);
    assert.equal(c.patches.length, 1, 'the change itself goes out');
  }
});

test('the server can set another age; an error on the way does not stop the change', async (t) => {
  const c = phone(t, { age: 10 * DAY });
  c._abProps = { props: { 14488: '7' }, sampling: {} };
  await pin(c, true);
  assert.equal(Object.keys(c.keys()).length, 2);

  const d = phone(t, { age: 31 * DAY });
  d._primaryLinkingForSession().queryOwn = async () => { throw new Error('no answer'); };
  await pin(d, true);
  assert.equal(d.patches.length, 1);
});

test('which devices the key was made for', () => {
  const made = { rawId: 1, currentIndex: 2, deviceIndexes: [0, 2] }, at = (rawId, currentIndex) => ({ rawId, currentIndex });
  assert.equal(lostDevice(made, at(1, 2), new Set([0, 2])), false);
  assert.equal(lostDevice(made, at(1, 3), new Set([0, 2, 3])), false, 'one linked since was given the key');
  assert.equal(lostDevice(made, at(1, 3), new Set([0, 3])), true);
  assert.equal(lostDevice(made, at(1, 2), new Set([0])), true);
  assert.equal(lostDevice(made, at(9, 2), new Set([0, 2])), true);
  assert.equal(lostDevice(null, at(1, 2), new Set([0])), false);
});

test('a linked device writes as before: one record, no key of its own', async (t) => {
  const c = phone(t, { age: 31 * DAY });
  c._mode = 'web';
  c._appStateKeyOwner = () => PHONE;
  await pin(c, true);
  assert.deepEqual(Object.keys(c.keys()), [FIRST]);
  assert.equal(c.patches[0].mutations.length, 1);
  assert.equal(c.queries, 0);
});

// ─── the signed pre-key ──────────────────────────────────────────────────────

function signer(reply) {
  const c = new WhalibmobClient({});
  const store = createNewStore(PHONE);
  Object.assign(c, { _store: store, _connected: true, _socket: { sendNode() {} }, _signal: SignalProtocol.fromStore(store), asked: [], saved: 0, _persistStore() { c.saved++; } });
  c._sendIq = async (n) => { c.asked.push(n); return reply ? reply(n) : new BinaryNode('iq', { type: 'result' }, null); };
  return c;
}
const bare = (b) => Buffer.from(b).subarray(-32);

test('the signed pre-key: a new one goes to the server, signed, and the old one is still held', async () => {
  const c = signer(), was = c._store.signedPreKey;
  const id = await c.rotateSignedPreKey();
  assert.equal(id, was.id + 1);
  const n = c.asked[0], skey = n.content[0].content[0];
  assert.deepEqual([n.attrs.xmlns, n.attrs.type, n.content[0].description, skey.description], ['encrypt', 'set', 'rotate', 'skey']);
  const part = (tag) => skey.content.find((x) => x.description === tag).content;
  assert.equal(part('id').readUIntBE(0, 3), id);
  assert.ok(curve.verify(bare(c._store.identityKeyPair.public), Buffer.concat([Buffer.from([5]), part('value')]), part('signature')));
  assert.deepEqual(bare(c._signal.getSignedPreKeyForUpload().keyPair.pubKey), part('value'));
  assert.ok(await c._signal.store.loadSignedPreKey(was.id));
  assert.ok(await c._signal.store.loadSignedPreKey(id));
  const again = storeFromJson(JSON.parse(JSON.stringify(storeToJson(c._store))));
  assert.equal(again.signedPreKey.id, id);
  assert.ok(again.signedPreKey.at > 0);
});

test('refused by the server: the old one stays in use', async () => {
  const c = signer(() => new BinaryNode('iq', { type: 'error' }, [new BinaryNode('error', { code: '409' }, null)]));
  const was = c._store.signedPreKey.id;
  await assert.rejects(c.rotateSignedPreKey(), /409/);
  assert.equal(c._store.signedPreKey.id, was);
  assert.equal(c._signal.getSignedPreKeyForUpload().keyId, was);
});

test('not rotated: a refusal waits for the next time, a fault of the server a day, silence the next login', async () => {
  for (const [code, left] of [['409', 27], ['503', 1]]) {
    const c = signer(() => new BinaryNode('iq', { type: 'error' }, [new BinaryNode('error', { code }, null)]));
    c._store.signedPreKey.at = Date.now() - 28 * DAY;
    await c._rotateSignedPreKeyWhenDue();
    assert.equal(Math.round((c._store.signedPreKey.at + 27 * DAY - Date.now()) / DAY), left);
  }
  const c = signer(() => null), at = Date.now() - 28 * DAY;
  c._store.signedPreKey.at = at;
  await c._rotateSignedPreKeyWhenDue();
  assert.equal(c._store.signedPreKey.at, at);
});

test('a phone rotates it every 27 days, a linked device never by itself', async () => {
  const c = signer();
  await c._rotateSignedPreKeyWhenDue();
  assert.equal(c.asked.length, 0, 'its month begins when it is first seen');
  await c._rotateSignedPreKeyWhenDue();
  assert.equal(c.asked.length, 0);
  c._store.signedPreKey.at -= 31 * DAY;
  await c._rotateSignedPreKeyWhenDue();
  assert.equal(c.asked.length, 1);
  await c._rotateSignedPreKeyWhenDue();
  assert.equal(c.asked.length, 1);

  const web = signer();
  web._mode = 'web';
  web._store.signedPreKey.at = 1;
  await web._rotateSignedPreKeyWhenDue();
  assert.equal(web.asked.length, 0);
});
