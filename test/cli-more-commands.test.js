'use strict';
// The shell commands of lib/cli/moreCommands.js: what a line turns into.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { COMMANDS, runCommand, parseEvent, restAfter } = require('../lib/cli/moreCommands');

const toJid = s => (s.includes('@') ? s : s.replace(/\D/g, '') + '@s.whatsapp.net');
// A client that writes down what it is asked for.
function recorder(answers = {}) {
  const calls = [];
  return { calls, client: new Proxy({}, { get: (_, method) => async (...args) => {
    calls.push([method, ...args]);
    return method in answers ? answers[method] : { id: 'ID1' };
  } }) };
}
const run = async (line, answers) => {
  const r = recorder(answers), out = await runCommand(line, { client: r.client, toJid });
  return { out, calls: r.calls, call: r.calls[0] };
};
const ANA = '40711111111@s.whatsapp.net';

test('the rest of a line keeps its spaces', () => {
  assert.equal(restAfter('/once 407 a  b   c', 2), 'a  b   c');
  assert.equal(restAfter('/once 407', 2), '');
});

test('a command that is not here, and one without what it needs', async () => {
  assert.equal(await runCommand('/nope x', { client: {}, toJid }), null);
  for (const name of Object.keys(COMMANDS)) {
    assert.ok(COMMANDS[name].usage.startsWith(name), name);
    assert.ok(COMMANDS[name].about, name);
  }
  for (const line of ['/once 40711111111', '/ptv', '/event', '/event 40711111111 Masa', '/rsvp 40711111111 ID x perhaps', '/stickerpack 40711111111 dir name',
    '/broadcast', '/broadcast create Familie', '/broadcast send 1760000000', '/username', '/username set', '/report', '/report 40711111111 now', '/report admins g1@g.us']) {
    assert.ok((await run(line)).out.usage, line);
  }
});

test('/once goes by what the file is, or sends the words', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'more-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = name => { const f = path.join(dir, name); fs.writeFileSync(f, 'x'); return f; };
  const jpg = file('a.jpg'), ogg = file('a.ogg'), pdf = file('a.pdf');
  assert.deepEqual((await run(`/once 40711111111 ${jpg} for you`)).call, ['sendImage', ANA, jpg, { viewOnce: true, caption: 'for you' }]);
  assert.deepEqual((await run(`/once 40711111111 ${ogg}`)).call, ['sendAudio', ANA, ogg, { viewOnce: true, ptt: true }]);
  assert.deepEqual((await run('/once 40711111111 the code  is 1')).call, ['sendText', ANA, 'the code  is 1', { viewOnce: true }]);
  await assert.rejects(run(`/once 40711111111 ${pdf}`), /only photos/);

  file('cover.png'); file('b.webp'); file('a.webp');
  const pack = (await run(`/stickerpack 40711111111 ${dir} My cats | Me`)).call;
  assert.deepEqual(pack.slice(0, 2), ['sendStickerPack', ANA]);
  assert.deepEqual(pack[2], { name: 'My cats', publisher: 'Me', stickers: [path.join(dir, 'a.webp'), path.join(dir, 'b.webp')], cover: path.join(dir, 'cover.png') });
});

test('/event and /rsvp', async () => {
  const e = parseEvent('Dinner | 2027-05-01 18:00 | end=2027-05-01 21:00 | place=Our place | about=a = b | call=video | remind=15 | guests');
  assert.deepEqual(e, { name: 'Dinner', startTime: new Date('2027-05-01T18:00'), endTime: new Date('2027-05-01T21:00'), location: { name: 'Our place' },
    description: 'a = b', call: 'video', reminder: 900, extraGuestsAllowed: true });
  assert.throws(() => parseEvent('Dinner | soon'), /not a date/);
  assert.throws(() => parseEvent('Dinner | 2027-05-01 18:00 | colour=red'), /not understood/);

  const r = await run('/rsvp g1@g.us EV1 40722222222 going 2');
  assert.deepEqual(r.call, ['sendEventResponse', 'g1@g.us', { id: 'EV1', sender: '40722222222@s.whatsapp.net' }, 'going', { extraGuests: 2 }]);
  assert.deepEqual(r.out.lines, ['sent  ID1']);
  assert.deepEqual((await run('/rsvp g1@g.us EV1 me no')).call.slice(2, 4), [{ id: 'EV1', fromMe: true }, 'not_going']);
});

test('/broadcast', async () => {
  const list = { jid: '1760000000@broadcast', name: 'Familie', recipients: ['111@lid'], left: ['40799999999@s.whatsapp.net'] };
  const made = await run('/broadcast create Familie mare | 40711111111, 40722222222', { createBroadcastList: list });
  assert.deepEqual(made.call, ['createBroadcastList', [ANA, '40722222222@s.whatsapp.net'], { name: 'Familie mare' }]);
  assert.deepEqual(made.out.lines, ['1760000000@broadcast  Familie  1 people', 'not on WhatsApp, left out: 40799999999@s.whatsapp.net']);
  assert.deepEqual((await run('/broadcast send 1760000000 La  mulți ani')).call, ['sendText', '1760000000@broadcast', 'La  mulți ani']);
  assert.deepEqual((await run('/broadcast remove 1760000000 40711111111', { updateBroadcastList: list })).call, ['updateBroadcastList', '1760000000@broadcast', { remove: [ANA] }]);
  assert.deepEqual((await run('/broadcast rename 1760000000 Rude și vecini', { updateBroadcastList: list })).call[2], { name: 'Rude și vecini' });
  assert.deepEqual((await run('/broadcast quota', { getBroadcastQuota: { messagesLeft: 3, totalLimit: 30, resetAt: 1790000000 } })).out.lines, ['3 of 30 messages to lists left, new ones from 2026-09-21']);
});

test('/username and /report', async () => {
  assert.deepEqual((await run('/username set ana 1234', { setUsername: { username: 'ana' } })).call, ['setUsername', 'ana', { key: '1234' }]);
  assert.deepEqual((await run('/username key off')).call, ['setUsernameKey', null]);
  assert.match((await run('/username find ion', { findUsername: { jid: null, keyRequired: true } })).out.lines[0], /key/);
  assert.deepEqual((await run('/username check ana', { checkUsername: { available: false, suggestions: ['ana1'], reasons: ['already_taken'] } })).out.lines, ['taken  (already_taken)', 'free ones: ana1']);
  assert.deepEqual((await run('/report 40711111111 block', { report: { reportId: 'R1', messages: 5 } })).call, ['report', ANA, { block: true, leave: false }]);
  assert.deepEqual((await run('/report admins g1@g.us M1')).call, ['reportToAdmins', 'g1@g.us', 'M1']);
});
