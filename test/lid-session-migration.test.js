'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { SignalStore } = require('../lib/signal/SignalStore');
const { createNewStore } = require('../lib/Store');
const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { BinaryNode } = require('../lib/BinaryNode');
const P = require('../lib/proto/MessageProto');

// Once a phone number's LID is known, Signal state for its devices lives under
// the LID: sessions, identities and sender keys move there, and a phone-number
// JID reads and writes the LID address.

const ME_PN = '40700000001', ME_LID = '111000111';
const PEER_PN = '40711111111', PEER_LID = '222000222';
const GROUP = '120363000000000077@g.us';

function party(pn) {
  const store = createNewStore(pn);
  return { store, signal: SignalProtocol.fromStore(store, null, null) };
}
function bundleOf(p) {
  const { preKeys, update } = p.signal.getNextPreKeys(1); p.signal.commitPreKeyUpload(update);
  const spk = p.signal.getSignedPreKeyForUpload();
  return {
    registrationId: p.store.registrationId, identityKey: p.store.identityKeyPair.public,
    signedPreKey: { keyId: spk.keyId, publicKey: spk.keyPair.pubKey, signature: spk.signature },
    preKey: { keyId: preKeys[0].keyId, publicKey: preKeys[0].pubKey }
  };
}
const text = s => P.encodeMessage('text', P.encodeText(s));

test('the store moves sessions and identities by device, only that number, keeping the LID\'s', async () => {
  const s = new SignalStore();
  s._sessions = { [`${PEER_PN}.0`]: 'a', [`${PEER_PN}.5`]: 'b', [`${PEER_PN}9.0`]: 'other', [`${PEER_LID}.5`]: 'old' };
  s._identities = { [`${PEER_PN}.5`]: 'idb' };
  const moved = s.migratePnToLid(PEER_PN, PEER_LID);
  assert.deepEqual(moved, { sessions: 2, identities: 1 });
  assert.deepEqual(s._sessions, { [`${PEER_LID}.0`]: 'a', [`${PEER_LID}.5`]: 'old', [`${PEER_PN}9.0`]: 'other' },
    'a row the LID already holds is never replaced');
  assert.deepEqual(s._identities, { [`${PEER_LID}.5`]: 'idb' });
});

test('sender keys move by device in every group', () => {
  const me = party(ME_PN);
  const sk = me.signal.senderKeyStore;
  sk._data = { [`wsg:${GROUP}::${PEER_PN}::3`]: 'r1', [`wsg:g2@g.us::${PEER_PN}::0`]: 'r2', [`wsg:${GROUP}::${PEER_PN}9::0`]: 'x' };
  assert.equal(sk.migratePnToLid(PEER_PN, PEER_LID), 2);
  assert.deepEqual(Object.keys(sk._data).sort(),
    [`wsg:${GROUP}::${PEER_LID}::3`, `wsg:${GROUP}::${PEER_PN}9::0`, `wsg:g2@g.us::${PEER_LID}::0`].sort());
});

test('a session built on the phone number keeps working once the LID is known', async () => {
  const me = party(ME_PN), peer = party(PEER_PN);
  await me.signal.buildSessionFromBundle(`${PEER_PN}:5@s.whatsapp.net`, bundleOf(peer));
  const first = await me.signal.encrypt(`${PEER_PN}:5@s.whatsapp.net`, text('unu'));

  me.signal.setLidResolver(pn => (pn === PEER_PN ? PEER_LID : null));
  assert.equal(await me.signal.hasSession(`${PEER_PN}:5@s.whatsapp.net`), true);
  assert.equal(await me.signal.hasSession(`${PEER_LID}:5@lid`), true, 'same session under the LID');
  assert.deepEqual(Object.keys(me.signal.store._sessions), [`${PEER_LID}.5`], 'nothing left under the phone number');
  assert.equal(me.signal.sessionAddress(`${PEER_PN}:5@s.whatsapp.net`), `${PEER_LID}.5`);

  const second = await me.signal.encrypt(`${PEER_LID}:5@lid`, text('doi'));
  assert.equal(second.type, 'pkmsg', 'still the same session, not a new one');
  const p1 = await peer.signal.decrypt(`${ME_PN}@s.whatsapp.net`, first.type, first.ciphertext);
  const p2 = await peer.signal.decrypt(`${ME_PN}@s.whatsapp.net`, second.type, second.ciphertext);
  assert.ok(Buffer.from(p1).includes(Buffer.from('unu')));
  assert.ok(Buffer.from(p2).includes(Buffer.from('doi')));
});

test('a message from a phone number with a known LID is decrypted on the LID, and the reply uses that session', async () => {
  const me = party(ME_PN), peer = party(PEER_PN);
  me.signal.setLidResolver(pn => (pn === PEER_PN ? PEER_LID : null));
  await peer.signal.buildSessionFromBundle(`${ME_PN}@s.whatsapp.net`, bundleOf(me));
  const incoming = await peer.signal.encrypt(`${ME_PN}@s.whatsapp.net`, text('salut'));

  const plain = await me.signal.decrypt(`${PEER_PN}@s.whatsapp.net`, incoming.type, incoming.ciphertext);
  assert.ok(Buffer.from(plain).includes(Buffer.from('salut')));
  assert.deepEqual(Object.keys(me.signal.store._sessions), [`${PEER_LID}.0`]);

  const reply = await me.signal.encrypt(`${PEER_LID}@lid`, text('raspuns'));
  assert.equal(reply.type, 'msg', 'the reply rides the session the message opened');
  const back = await peer.signal.decrypt(`${ME_PN}@s.whatsapp.net`, reply.type, reply.ciphertext);
  assert.ok(Buffer.from(back).includes(Buffer.from('raspuns')));
});

test('a sender key taken on the phone number decrypts under the LID', async () => {
  const me = party(ME_PN), peer = party(PEER_PN);
  const skdm = await peer.signal.buildSKDM(GROUP, `${PEER_PN}:2@s.whatsapp.net`);
  await me.signal.processSKDM(GROUP, `${PEER_PN}:2@s.whatsapp.net`, skdm);
  const ct = await peer.signal.senderKeyEncrypt(GROUP, `${PEER_PN}:2@s.whatsapp.net`, text('grup'));

  me.signal.setLidResolver(pn => (pn === PEER_PN ? PEER_LID : null), lid => (lid === PEER_LID ? PEER_PN : null));
  const plain = await me.signal.senderKeyDecrypt(GROUP, `${PEER_LID}:2@lid`, ct);
  assert.ok(Buffer.from(plain).includes(Buffer.from('grup')));
  assert.equal(await me.signal.hasSenderKey(GROUP, `${PEER_PN}:2@s.whatsapp.net`), true);
});

test('a LID seen first still brings over what its phone number holds', async () => {
  const me = party(ME_PN), peer = party(PEER_PN);
  await me.signal.buildSessionFromBundle(`${PEER_PN}:5@s.whatsapp.net`, bundleOf(peer));
  me.signal.setLidResolver(pn => (pn === PEER_PN ? PEER_LID : null), lid => (lid === PEER_LID ? PEER_PN : null));
  assert.equal(await me.signal.hasSession(`${PEER_LID}:5@lid`), true);
  assert.deepEqual(Object.keys(me.signal.store._sessions), [`${PEER_LID}.5`]);
});

test('without a resolver nothing is mapped', async () => {
  const me = party(ME_PN), peer = party(PEER_PN);
  await me.signal.buildSessionFromBundle(`${PEER_PN}:5@s.whatsapp.net`, bundleOf(peer));
  assert.deepEqual(Object.keys(me.signal.store._sessions), [`${PEER_PN}.5`]);
  assert.equal(me.signal.signalJid(`${PEER_PN}:5@s.whatsapp.net`), `${PEER_PN}:5@s.whatsapp.net`);
});

// ─── client wiring ────────────────────────────────────────────────────────────

function client(t, mode) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lid-migration-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false, syncAbPropsOnConnect: false });
  c._store = createNewStore(ME_PN);
  c._store.registered = true;
  c._mode = mode;
  c._myLid = `${ME_LID}:40@lid`;
  c._connected = true;
  c._scheduleReconnect = () => { };
  c._signal = SignalProtocol.fromStore(c._store, null, null);
  c._pnToLid.set(PEER_PN, PEER_LID); c._lidToPn.set(PEER_LID, PEER_PN);
  t.after(() => { c._signal.store.detach(); c._signal.senderKeyStore.detach(); });
  return c;
}

test('a companion issues privacy tokens to the LID, a primary to the phone number', t => {
  const web = client(t, 'web');
  assert.equal(web._resolveTcTokenIssuanceJid(`${PEER_PN}@s.whatsapp.net`), `${PEER_LID}@lid`);
  assert.equal(web._resolveTcTokenIssuanceJid(`${PEER_LID}@lid`), `${PEER_LID}@lid`);
  const primary = client(t, 'mobile');
  assert.equal(primary._resolveTcTokenIssuanceJid(`${PEER_LID}@lid`), `${PEER_PN}@s.whatsapp.net`);
});

test('a DM retry is answered only to the device that asked, and the others can still ask', async t => {
  const c = client(t, 'web');
  c._signal.setLidResolver(pn => c._lidUserForPn(pn));
  const devA = party(PEER_PN), devB = party(PEER_PN);
  const sent = [];
  c._socket = { close() { }, sendNode(n) {
    sent.push(n);
    queueMicrotask(() => c._handleAck(new BinaryNode('ack', { id: n.attrs.id, class: 'message', from: n.attrs.to }, null)));
  } };
  c._devMgr = { async bulkEnsureSessions() { return []; }, async bulkEnsureSessionsForLid() { return []; }, clearCache() { } };
  c._sender = new MessageSender(c);
  c._cacheSentMessage({ plaintext: text('original'), toJid: `${PEER_LID}@lid`, msgId: 'M1', mediaType: 'text', options: {} });

  const retry = (from, dev) => {
    const b = bundleOf(dev);
    const node = new BinaryNode('receipt', { from, id: 'M1', type: 'retry' }, [
      new BinaryNode('retry', { count: '1', id: 'M1', t: '1797000000', v: '1' }, null)
    ]);
    return { node, b };
  };

  // Drive the per-device answer directly with the keys the device sent.
  for (const [from, dev] of [[`${PEER_LID}:5@lid`, devA], [`${PEER_LID}:9@lid`, devB]]) {
    const { node, b } = retry(from, dev);
    const cached = c._sentMsgCache.get('M1');
    assert.ok(cached, 'still cached for the next device');
    await c._answerDMRetry(cached, node.attrs, node, b);
  }

  assert.equal(sent.length, 2);
  for (const [i, from, dev] of [[0, `${PEER_LID}:5@lid`, devA], [1, `${PEER_LID}:9@lid`, devB]]) {
    const n = sent[i];
    const to = n.attrs.to;
    const toStr = typeof to === 'string' ? to : `${to.user}${to.device ? ':' + to.device : ''}@${to.server}`;
    assert.equal(toStr, from, 'sent to the device that asked');
    assert.equal(n.attrs.device_fanout, 'false');
    assert.equal(n.attrs.id, 'M1');
    const enc = n.content.find(x => x.description === 'enc');
    assert.equal(enc.attrs.count, '1');
    assert.ok(!n.content.find(x => x.description === 'participants'), 'one device, no fan-out');
    const plain = await dev.signal.decrypt(`${ME_LID}:40@lid`, enc.attrs.type, enc.content);
    assert.ok(Buffer.from(plain).includes(Buffer.from('original')));
  }
});

test('a DM retry from one of our own devices gets the DeviceSentMessage copy', async t => {
  const c = client(t, 'web');
  const mine = party(ME_PN);
  const sent = [];
  c._socket = { close() { }, sendNode(n) {
    sent.push(n);
    queueMicrotask(() => c._handleAck(new BinaryNode('ack', { id: n.attrs.id, class: 'message', from: n.attrs.to }, null)));
  } };
  c._devMgr = { async bulkEnsureSessions() { return []; }, async bulkEnsureSessionsForLid() { return []; }, clearCache() { } };
  c._sender = new MessageSender(c);
  c._cacheSentMessage({ plaintext: text('copie'), toJid: `${PEER_LID}@lid`, msgId: 'M2', mediaType: 'text', options: {} });
  const node = new BinaryNode('receipt', { from: `${ME_LID}@lid`, id: 'M2', type: 'retry', recipient: `${PEER_LID}@lid` }, [
    new BinaryNode('retry', { count: '2', id: 'M2', v: '1' }, null)
  ]);
  await c._answerDMRetry(c._sentMsgCache.get('M2'), node.attrs, node, bundleOf(mine));

  const n = sent[0];
  assert.equal(n.attrs.recipient, `${PEER_LID}@lid`, 'recipient copied from the receipt');
  const enc = n.content.find(x => x.description === 'enc');
  assert.equal(enc.attrs.count, '2');
  const plain = await mine.signal.decrypt(`${ME_LID}:40@lid`, enc.attrs.type, enc.content);
  assert.ok(Buffer.from(plain).includes(Buffer.from(`${PEER_LID}@lid`)), 'a DeviceSentMessage naming the chat');
  assert.ok(Buffer.from(plain).includes(Buffer.from('copie')));
});

// ─── both addresses already hold a session ────────────────────────────────────

test('when both hold a session, the LID one stays current and the phone-number one still decrypts', async () => {
  const me = party(ME_PN), peer = party(PEER_PN);
  // Old chain, on the phone number: peer → me.
  await peer.signal.buildSessionFromBundle(`${ME_PN}@s.whatsapp.net`, bundleOf(me));
  const oldPk = await peer.signal.encrypt(`${ME_PN}@s.whatsapp.net`, text('vechi 1'));
  await me.signal.decrypt(`${PEER_PN}@s.whatsapp.net`, oldPk.type, oldPk.ciphertext);
  // The peer's later message on that same old chain, still in flight.
  const peerOld = { signal: peer.signal };
  const lateOld = await peerOld.signal.encrypt(`${ME_PN}@s.whatsapp.net`, text('vechi 2'));

  // A second peer device-state on the LID: a fresh chain the LID session holds.
  const peer2 = party(PEER_PN);
  await peer2.signal.buildSessionFromBundle(`${ME_LID}@lid`, bundleOf(me));
  const lidPk = await peer2.signal.encrypt(`${ME_LID}@lid`, text('lid 1'));
  await me.signal.decrypt(`${PEER_LID}@lid`, lidPk.type, lidPk.ciphertext);
  const lidRowBefore = JSON.stringify(me.signal.store._sessions[`${PEER_LID}.0`]);

  me.signal.setLidResolver(pn => (pn === PEER_PN ? PEER_LID : null), lid => (lid === PEER_LID ? PEER_PN : null));
  assert.ok(await me.signal.hasSession(`${PEER_LID}@lid`));
  assert.deepEqual(Object.keys(me.signal.store._sessions), [`${PEER_LID}.0`]);
  const merged = me.signal.store._sessions[`${PEER_LID}.0`];
  const states = Object.values(merged._sessions);
  assert.equal(states.length, 2, 'both chains kept');
  assert.equal(states.filter(e => e.indexInfo.closed === -1).length, 1, 'one open state');
  assert.ok(lidRowBefore.includes(Object.keys(merged._sessions).find(k => merged._sessions[k].indexInfo.closed === -1)),
    'the open state is the LID one');

  // A message on the LID chain and one on the old phone-number chain both decrypt.
  const lid2 = await peer2.signal.encrypt(`${ME_LID}@lid`, text('lid 2'));
  const p1 = await me.signal.decrypt(`${PEER_LID}@lid`, lid2.type, lid2.ciphertext);
  assert.ok(Buffer.from(p1).includes(Buffer.from('lid 2')));
  const p2 = await me.signal.decrypt(`${PEER_LID}@lid`, lateOld.type, lateOld.ciphertext);
  assert.ok(Buffer.from(p2).includes(Buffer.from('vechi 2')), 'the old chain still decrypts after the merge');
});

test('a repeated prekey message on the LID chain still decrypts after the merge (no "unknown prekey")', async () => {
  const me = party(ME_PN), peer = party(PEER_PN), oldPeer = party(PEER_PN);
  // An old phone-number session.
  await oldPeer.signal.buildSessionFromBundle(`${ME_PN}@s.whatsapp.net`, bundleOf(me));
  const o = await oldPeer.signal.encrypt(`${ME_PN}@s.whatsapp.net`, text('vechi'));
  await me.signal.decrypt(`${PEER_PN}@s.whatsapp.net`, o.type, o.ciphertext);
  // The peer opens a LID session and keeps sending prekey messages (we never replied).
  await peer.signal.buildSessionFromBundle(`${ME_LID}@lid`, bundleOf(me));
  const pk1 = await peer.signal.encrypt(`${ME_LID}@lid`, text('unu'));
  await me.signal.decrypt(`${PEER_LID}@lid`, pk1.type, pk1.ciphertext);
  const pk2 = await peer.signal.encrypt(`${ME_LID}@lid`, text('doi'));
  assert.equal(pk2.type, 'pkmsg');

  me.signal.setLidResolver(pn => (pn === PEER_PN ? PEER_LID : null), lid => (lid === PEER_LID ? PEER_PN : null));
  await me.signal.hasSession(`${PEER_PN}@s.whatsapp.net`); // migration runs here
  const plain = await me.signal.decrypt(`${PEER_LID}@lid`, pk2.type, pk2.ciphertext);
  assert.ok(Buffer.from(plain).includes(Buffer.from('doi')), 'the prekey was used once; the kept LID state decrypts it');
});

test('an identity the LID already holds is kept', () => {
  const s = new SignalStore();
  s._identities = { [`${PEER_PN}.0`]: 'pn-id', [`${PEER_LID}.0`]: 'lid-id' };
  s.migratePnToLid(PEER_PN, PEER_LID);
  assert.deepEqual(s._identities, { [`${PEER_LID}.0`]: 'lid-id' });
});

test('sender keys: the LID record stays current and the phone number adds the states it lacks', async () => {
  const me = party(ME_PN), oldDev = party(PEER_PN), newDev = party(PEER_PN);
  const oldSkdm = await oldDev.signal.buildSKDM(GROUP, `${PEER_PN}:2@s.whatsapp.net`);
  await me.signal.processSKDM(GROUP, `${PEER_PN}:2@s.whatsapp.net`, oldSkdm);
  const oldCt = await oldDev.signal.senderKeyEncrypt(GROUP, `${PEER_PN}:2@s.whatsapp.net`, text('vechi'));
  const newSkdm = await newDev.signal.buildSKDM(GROUP, `${PEER_LID}:2@lid`);
  await me.signal.processSKDM(GROUP, `${PEER_LID}:2@lid`, newSkdm);
  const newCt = await newDev.signal.senderKeyEncrypt(GROUP, `${PEER_LID}:2@lid`, text('nou'));

  me.signal.setLidResolver(pn => (pn === PEER_PN ? PEER_LID : null), lid => (lid === PEER_LID ? PEER_PN : null));
  const a = await me.signal.senderKeyDecrypt(GROUP, `${PEER_LID}:2@lid`, newCt);
  const b = await me.signal.senderKeyDecrypt(GROUP, `${PEER_LID}:2@lid`, oldCt);
  assert.ok(Buffer.from(a).includes(Buffer.from('nou')));
  assert.ok(Buffer.from(b).includes(Buffer.from('vechi')), 'the old key still decrypts after the merge');
});
