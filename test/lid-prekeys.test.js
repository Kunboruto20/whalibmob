'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { DeviceManager } = require('../lib/DeviceManager');
const { createNewStore } = require('../lib/Store');

// Prekeys for LID devices are asked for by the LID on a companion, and by
// the phone number on a primary.

const OWN_PN   = '40700000001';
const PEER_PN  = '40711111111';
const PEER_LID = '222000222';

async function lidFetch(t, mode, pnOverride) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lid-prekeys-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const client = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  client._store = createNewStore(OWN_PN);
  client._mode = mode;
  client._lidToPn.set(PEER_LID, PEER_PN);
  const dm = new DeviceManager(client);
  const asked = [];
  dm.fetchBundles = async jids => { asked.push(...jids); return new Map(); };
  const signalProto = { store: { hasSession: () => false }, async buildSessionFromBundle() { } };
  await dm._ensureLidSessions(PEER_LID, [`${PEER_LID}@lid`, `${PEER_LID}:7@lid`], signalProto, true, pnOverride);
  return asked;
}

test('a companion asks for LID device prekeys by the LID', async t => {
  assert.deepEqual(await lidFetch(t, 'web'), [`${PEER_LID}@lid`, `${PEER_LID}:7@lid`]);
});

test('a companion ignores the phone number passed for its own devices', async t => {
  assert.deepEqual(await lidFetch(t, 'web', PEER_PN), [`${PEER_LID}@lid`, `${PEER_LID}:7@lid`]);
});

test('a primary still asks for LID device prekeys by the phone number', async t => {
  assert.deepEqual(await lidFetch(t, 'mobile'), [`${PEER_PN}@s.whatsapp.net`, `${PEER_PN}:7@s.whatsapp.net`]);
});

test('a session built from a LID bundle is filed under the LID device', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lid-prekeys-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const client = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  client._store = createNewStore(OWN_PN);
  client._mode = 'web';
  const dm = new DeviceManager(client);
  dm.fetchBundles = async jids => new Map(jids.map(j => [j, { fake: true }]));
  const built = [];
  const signalProto = { store: { hasSession: () => false }, async buildSessionFromBundle(jid) { built.push(jid); } };
  const ready = await dm._ensureLidSessions(PEER_LID, [`${PEER_LID}:7@lid`], signalProto, true);
  assert.deepEqual(built, [`${PEER_LID}:7@lid`]);
  assert.deepEqual(ready, [`${PEER_LID}:7@lid`]);
});
