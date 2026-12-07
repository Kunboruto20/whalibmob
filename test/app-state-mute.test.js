'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const EventEmitter = require('events');
const { WhalibmobClient } = require('../lib/Client');
const { decodeFields, varintS } = require('../lib/proto/MessageProto');
const SyncdProto = require('../lib/appstate/SyncdProto');
const AppMutations = require('../lib/appstate/Mutations');

const THEM = '40700000002@s.whatsapp.net';
const OTHER = '40700000003@s.whatsapp.net';

function client() {
  const c = Object.create(WhalibmobClient.prototype);
  EventEmitter.call(c);
  c._mode = 'web';
  c._connected = true;
  return c;
}

const muteForever = jid => ({ index: ['mute', jid], operation: SyncdProto.SET,
  action: { muteAction: { muted: true, muteEndTimestamp: -1 } } });
const pin = jid => ({ index: ['pin_v1', jid], operation: SyncdProto.SET,
  action: { timestamp: 1796531698000, pinAction: { pinned: true } } });

test('a ten-byte varint is read as a signed int64, as protobuf does', () => {
  const read = n => decodeFields(Buffer.concat([Buffer.from([0x10]), varintS(n)]))[2];
  assert.equal(read(-1), -1);
  assert.equal(read(-2), -2);
  assert.equal(read(-1796531698000), -1796531698000);
  assert.equal(read(0), 0);
  assert.equal(read(1796531698000), 1796531698000);
  assert.equal(read(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER);
});

test('a mute with no end is -1 on the wire, in the ten bytes protobuf uses', () => {
  const buf = SyncdProto.encodeSyncActionValue({ muteAction: { muted: true, muteEndTimestamp: -1 } }, 1);
  assert.ok(buf.includes(Buffer.from('10ffffffffffffffffff01', 'hex')));
  const back = SyncdProto.decodeSyncActionValue(buf);
  assert.equal(back.muteAction.muted, true);
  assert.equal(back.muteAction.muteEndTimestamp, -1);
});

test('a timed mute keeps its end', () => {
  const end = 1796531698000;
  const back = SyncdProto.decodeSyncActionValue(
    SyncdProto.encodeSyncActionValue({ muteAction: { muted: true, muteEndTimestamp: end } }, 1));
  assert.equal(back.muteAction.muteEndTimestamp, end);
});

test('a mute with no end from the phone is recorded and announced as -1', () => {
  // SyncActionValue as the phone writes it: muteAction (4) { muted (1) = 1,
  // muteEndTimestamp (2) = -1 as a ten-byte int64 }.
  const inner = Buffer.from('0801' + '10ffffffffffffffffff01', 'hex');
  const value = Buffer.concat([Buffer.from([0x22, inner.length]), inner]);
  const action = SyncdProto.decodeSyncActionValue(value);
  const c = client();
  const seen = [];
  c.on('chat_muted', u => seen.push(u));
  const n = c._applyAppStateMutations('regular_high',
    [{ index: ['mute', THEM], operation: SyncdProto.SET, action }]);
  assert.equal(n, 1);
  assert.equal(c._getChatState(THEM).muted, true);
  assert.equal(c._getChatState(THEM).muteUntilMs, -1);
  assert.deepEqual(seen, [{ jid: THEM, muted: true, until: -1, remote: true }]);
});

test('a listener that throws does not stop the mutations after it', () => {
  const c = client();
  c.on('chat_muted', () => { throw new RangeError('Invalid time value'); });
  const pinned = [];
  c.on('chat_pinned', u => pinned.push(u.jid));
  const n = c._applyAppStateMutations('regular_high', [muteForever(THEM), pin(OTHER)]);
  assert.equal(n, 1);
  assert.equal(c._getChatState(THEM).muteUntilMs, -1);
  assert.deepEqual(pinned, [OTHER]);
  assert.ok(c._getChatState(OTHER).pinnedAt > 0);
});

test('muteChat with no duration sends a mute with no end, not one that ended in 1970', async () => {
  const c = client();
  let patch;
  c._appStatePatchOrFallback = async p => { patch = p; return true; };
  await c.muteChat(THEM);
  assert.deepEqual(patch.action.muteAction, { muted: true, muteEndTimestamp: -1 });
  assert.equal(c._getChatState(THEM).muteUntilMs, -1);
  assert.deepEqual(AppMutations.mutePatch(THEM, 0).action.muteAction,
    { muted: false, muteEndTimestamp: undefined });
});
