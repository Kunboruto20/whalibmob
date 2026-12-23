'use strict';

// Writing chat settings into app state: the shape the server takes, and what
// happens when another device wrote first.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');
const crypto = require('node:crypto');

const BinaryNode = require('../lib/BinaryNode');
const Node = BinaryNode.BinaryNode || BinaryNode;
const { WhalibmobClient } = require('../lib/Client');
const { createNewStore } = require('../lib/Store');
const { AppStateStore } = require('../lib/appstate/AppStateStore');
const Sync  = require('../lib/appstate/AppStateSync');
const Proto = require('../lib/appstate/SyncdProto');
const M     = require('../lib/appstate/Mutations');
const { decodeFields, field, varint, WIRE_LEN, WIRE_VARINT } = require('../lib/proto/MessageProto');

const THEM    = '40722222222@s.whatsapp.net';
const GROUP   = '120363000000000001@g.us';
const KEY_ID  = Buffer.from('00000000c5ed', 'hex');
const KEY     = crypto.randomBytes(32);
const getKey  = () => ({ keyData: KEY });
const fresh   = () => ({ version: 0, hash: Buffer.alloc(128), indexValueMap: {} });
// The server puts the version on the copies it hands out.
const served  = (patch, version) => Buffer.concat([field(1, WIRE_LEN, field(1, WIRE_VARINT, varint(version))), patch]);

// A server for one account: it holds each collection's patches, takes a write
// only on top of the last one, and refuses a patch that carries a version.
function client(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'app-state-write-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  c._store = createNewStore('40711111111');
  c._mode = 'web';
  c._connected = true;
  c._socket = { sendNode() {} };
  c._appState = new AppStateStore(path.join(dir, 'state.json'));
  c._appStateKeys = () => ({ [KEY_ID.toString('base64')]: { keyData: KEY, timestamp: 1 } });
  const server = { log: {}, writes: 0, plain409: false };
  c._sendIq = async iq => {
    const col  = iq.content[0].content[0];
    const { name, version } = col.attrs;
    const log  = server.log[name] || (server.log[name] = []);
    const node = Array.isArray(col.content) && col.content.find(n => n.description === 'patch');
    const since = v => new Node('patches', {}, log.slice(Number(v || 0)).map((p, i) => new Node('patch', {}, served(p, Number(v || 0) + i + 1))));
    const answer = (attrs, content) => new Node('iq', { type: 'result' }, [new Node('sync', {}, [new Node('collection', { name, ...attrs }, content)])]);
    if (!node) return answer({}, [since(version)]);
    server.writes++;
    if (decodeFields(node.content)[1] !== undefined) return new Node('iq', { type: 'error' }, [new Node('error', { code: '400', text: 'bad-request' }, null)]);
    if (Number(version) !== log.length) {
      return answer({ type: 'error' }, [new Node('error', { code: '409', text: 'conflict' }, null), ...(server.plain409 ? [] : [since(version)])]);
    }
    log.push(node.content);
    return answer({ version: String(log.length) }, null);
  };
  c.on('error', () => {});
  return { c, server };
}
// Reads a collection from the start, as another device of the account would.
function read(server, name) {
  const got = [];
  const r = Sync.decodePatches(name, server.log[name].map((p, i) => Proto.decodePatch(served(p, i + 1))), fresh(), getKey, m => got.push(m), true);
  assert.equal(r.macFailed, false, 'every MAC holds');
  assert.equal(r.skipped, 0);
  return got.map(m => [m.index, m.action]);
}

test('a patch goes out without a version, which the server refuses', () => {
  const { patch } = Sync.buildPatch(M.pinPatch(THEM, true), KEY_ID, KEY, fresh());
  assert.equal(decodeFields(patch)[1], undefined);
  assert.deepEqual(Object.keys(decodeFields(patch)), ['2', '4', '5', '6']);
});

test('archiving says up to when, and unpins in the same patch', () => {
  const { mutations, name } = M.archivePatch(THEM, true);
  assert.equal(name, 'regular_low');
  assert.deepEqual(mutations.map(m => m.index[0]), ['archive', 'pin_v1']);
  assert.equal(mutations[1].action.pinAction.pinned, false);
  assert.deepEqual(M.archivePatch(THEM, false).mutations.map(m => m.index[0]), ['archive']);
  for (const [action, at] of [[mutations[0].action, 17], [M.markReadPatch(THEM, true).action, 20]]) {
    const inner = decodeFields(decodeFields(Proto.encodeSyncActionValue(action, 1))[at]);
    assert.ok(Math.abs(Number(decodeFields(inner[2])[1]) - Date.now() / 1000) < 5, 'in seconds');
  }
});

test('stars live beside mutes, and name the sender in a group only', async t => {
  assert.equal(M.starPatch(THEM, 'ID', true, true).name, 'regular_high');
  const { c, server } = client(t);
  await c.starMessage('ID', GROUP, false, '40722222222:4@s.whatsapp.net');
  await c.starMessage('ID', GROUP, true, THEM);
  await c.starMessage('ID', THEM, false, THEM);
  assert.deepEqual(read(server, 'regular_high').map(m => m[0].slice(3)), [['0', THEM], ['1', '0'], ['0', '0']]);
});

test('every chat setting is taken by the server and read back by another device', async t => {
  const { c, server } = client(t);
  for (const change of [c.pinChat(THEM), c.archiveChat(THEM), c.unarchiveChat(THEM), c.markChatUnread(THEM), c.markChatRead(THEM),
    c.muteChat(THEM), c.unmuteChat(THEM)]) assert.equal(await change, true);
  assert.deepEqual(read(server, 'regular_low').map(m => m[0][0]), ['pin_v1', 'archive', 'pin_v1', 'archive', 'markChatAsRead', 'markChatAsRead']);
  assert.deepEqual(read(server, 'regular_high').map(m => m[1].muteAction.muted), [true, false]);
  assert.equal(c._getChatState(THEM).pinnedAt, 0);
  assert.equal(c._appState.get('regular_low').version, 5);
});

for (const plain409 of [false, true]) {
  test('a write another device got ahead of is made again on top of it' + (plain409 ? ', fetching what it wrote' : ''), async t => {
    const { c, server } = client(t);
    server.plain409 = plain409;
    await c.pinChat(THEM);
    const other = Sync.buildPatch(M.pinPatch(GROUP, true), KEY_ID, KEY, c._appState.get('regular_low'));
    server.log.regular_low.push(other.patch);
    const seen = [];
    c.on('chat_pinned', e => { if (e.remote) seen.push(e.jid); });
    assert.equal(await c.archiveChat(THEM), true);
    assert.deepEqual(seen, [GROUP], 'the other change is reported');
    assert.equal(server.writes, 3);
    assert.deepEqual(read(server, 'regular_low').map(m => m[0][0]), ['pin_v1', 'pin_v1', 'archive', 'pin_v1']);
  });
}

test('a refusal inside the answer is an error, and the state stays where it was', async t => {
  const { c } = client(t);
  c._sendIq = async () => new Node('iq', { type: 'result' }, [new Node('sync', {}, [
    new Node('collection', { name: 'regular_low', type: 'error' }, [new Node('error', { code: '400', text: 'bad-request' }, null)])])]);
  await assert.rejects(c.pinChat(THEM), /rejected by server \(400\)/);
  assert.equal(c._appState.get('regular_low').version || 0, 0);
});
