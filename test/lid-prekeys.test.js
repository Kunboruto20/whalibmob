'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { WhalibmobClient } = require('../lib/Client');
const { DeviceManager } = require('../lib/DeviceManager');
const { createNewStore } = require('../lib/Store');

// Prekeys for LID devices are asked for by the LID, on a companion and on a
// primary alike.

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

test('a primary (SMS-registered) session also asks for LID device prekeys by the LID', async t => {
  assert.deepEqual(await lidFetch(t, 'mobile'), [`${PEER_LID}@lid`, `${PEER_LID}:7@lid`]);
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

// usync keeps <side_list/> on a primary (mobile API) session, by phone number
// and by LID, so the device list comes back the way that transport needs.
test('usync on a primary keeps <side_list/>, by phone number and by LID', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lid-prekeys-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const client = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  client._store = createNewStore(OWN_PN);
  client._mode = 'mobile';
  const dm = new DeviceManager(client);
  const iqs = [];
  client._sendIq = async node => { iqs.push(node); return null; };
  await dm._doUsyncIq([PEER_PN]).catch(() => { });
  await dm._doUsyncIqByJid(`${PEER_LID}@lid`, 'lid:' + PEER_LID, PEER_LID).catch(() => { });
  assert.ok(iqs.length >= 2, 'both lookups went out');
  for (const iq of iqs) {
    const usync = iq.content.find(c => c.description === 'usync');
    assert.ok(usync.content.some(c => c.description === 'side_list'), 'side_list present');
  }
});
