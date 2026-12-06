'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');

// test/fixtures/signal-legacy was written by the JavaScript Signal
// implementation this library used before 5.41: two accounts with a session
// between them, a sender key for a group, and messages encrypted by the old
// code that were never read. The files are the ones a session directory
// holds, untouched. Everything here has to work on them as it did before.

const FIX = path.join(__dirname, 'fixtures', 'signal-legacy');
const meta = JSON.parse(fs.readFileSync(path.join(FIX, 'fixture.json'), 'utf8'));
const b = s => Buffer.from(s, 'base64');

function openAll() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-legacy-'));
  for (const f of fs.readdirSync(FIX)) fs.copyFileSync(path.join(FIX, f), path.join(dir, f));
  const [A, B] = meta.accounts.map(acct => {
    const ws = {
      registrationId: acct.registrationId,
      identityKeyPair: { public: b(acct.identityKeyPair.public), private: b(acct.identityKeyPair.private) },
      signedPreKey: { id: acct.signedPreKey.id, public: b(acct.signedPreKey.public),
        private: b(acct.signedPreKey.private), signature: b(acct.signedPreKey.signature) }
    };
    const proto = SignalProtocol.fromStore(ws,
      path.join(dir, acct.phone + '.signal.json'), path.join(dir, acct.phone + '.sk.json'));
    return { proto, jid: acct.phone + '@s.whatsapp.net' };
  });
  const close = () => { for (const p of [A, B]) { p.proto.store.detach(); p.proto.senderKeyStore.detach(); } };
  return { A, B, dir, close };
}

test('a session written by the old implementation is open and decrypts what it sent', async () => {
  const { A, B, close } = openAll();
  try {
    assert.equal(await A.proto.hasSession(B.jid), true);
    assert.equal(await B.proto.hasSession(A.jid), true);
    // Out of order, as they can arrive.
    for (const i of [2, 0, 1]) {
      const m = meta.pending[i];
      const out = await B.proto.decrypt(A.jid, m.type, b(m.ciphertext));
      assert.equal(Buffer.from(out).toString(), m.text);
    }
    // And it carries on in both directions.
    const r = await B.proto.encrypt(A.jid, Buffer.from('reply'));
    assert.equal(r.type, 'msg');
    assert.equal(Buffer.from(await A.proto.decrypt(B.jid, r.type, r.ciphertext)).toString(), 'reply');
    const n = await A.proto.encrypt(B.jid, Buffer.from('next'));
    assert.equal(Buffer.from(await B.proto.decrypt(A.jid, n.type, n.ciphertext)).toString(), 'next');
  } finally { close(); }
});

test('a session advanced by the new implementation is still read back from disk', async () => {
  const { A, B, dir, close } = openAll();
  const m = await A.proto.encrypt(B.jid, Buffer.from('across a restart'));
  close();
  const metaPath = path.join(dir, meta.accounts[1].phone + '.signal.json');
  const saved = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  assert.ok(saved.sessions[meta.accounts[0].phone + '.0'], 'the row is still where it was');
  // Reopen from the same directory.
  const ws = meta.accounts[1];
  const B2 = SignalProtocol.fromStore({
    registrationId: ws.registrationId,
    identityKeyPair: { public: b(ws.identityKeyPair.public), private: b(ws.identityKeyPair.private) },
    signedPreKey: { id: ws.signedPreKey.id, public: b(ws.signedPreKey.public), private: b(ws.signedPreKey.private), signature: b(ws.signedPreKey.signature) }
  }, metaPath, path.join(dir, ws.phone + '.sk.json'));
  try {
    assert.equal(Buffer.from(await B2.decrypt(A.jid, m.type, m.ciphertext)).toString(), 'across a restart');
  } finally { B2.store.detach(); B2.senderKeyStore.detach(); }
});

test('a sender key written by the old implementation decrypts the group messages it sent', async () => {
  const { A, B, close } = openAll();
  try {
    assert.equal(await B.proto.hasSenderKey(meta.group, A.jid), true);
    for (const i of [1, 2, 0]) {
      const m = meta.groupPending[i];
      const out = await B.proto.senderKeyDecrypt(meta.group, A.jid, b(m.ciphertext));
      assert.equal(Buffer.from(out).toString(), m.text);
    }
    const next = await A.proto.senderKeyEncrypt(meta.group, A.jid, Buffer.from('group next'));
    assert.equal(Buffer.from(await B.proto.senderKeyDecrypt(meta.group, A.jid, next)).toString(), 'group next');
  } finally { close(); }
});

test('failures keep the wording the address search matches on', async () => {
  const { A, B, close } = openAll();
  try {
    const m = meta.pending[0];
    await B.proto.decrypt(A.jid, m.type, b(m.ciphertext));
    await assert.rejects(B.proto.decrypt(A.jid, m.type, b(m.ciphertext)), /no matching sessions/i);
    await assert.rejects(B.proto.decrypt('40799999999@s.whatsapp.net', m.type, b(m.ciphertext)),
      /no matching sessions|no session|invalid prekey/i);
    await assert.rejects(B.proto.senderKeyDecrypt(meta.group, '40799999999@s.whatsapp.net',
      b(meta.groupPending[0].ciphertext)), /no session found|no senderkeyrecord/i);
    await assert.rejects(A.proto.encrypt('40799999999@s.whatsapp.net', Buffer.from('x')), /no open session/i);
  } finally { close(); }
});
