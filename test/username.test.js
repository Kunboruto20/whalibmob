'use strict';
// Usernames: what is asked for from a phone and from a linked device, what a
// refusal means, and who is found by one.
const test = require('node:test');
const assert = require('node:assert/strict');
const { WhalibmobClient } = require('../lib/Client');
const { BinaryNode } = require('../lib/BinaryNode');
const { createNewStore } = require('../lib/Store');
const { problemWith } = require('../lib/Username');

const node = (tag, attrs, content) => new BinaryNode(tag, attrs || {}, content || null);

// The server answers each query by its root, or refuses it with a code.
function client(answers, { mode = 'mobile', props = {} } = {}) {
  const c = new WhalibmobClient({ refreshVersion: false });
  Object.assign(c, { _mode: mode, _connected: true, _store: createNewStore('40700000001'), _myLid: '999@lid', _socket: { sendNode() {}, close() {} }, _abProps: { props, sampling: {} }, asked: [], events: [] });
  c.on('username_update', e => c.events.push(e));
  c._sendIq = async n => {
    if (n.attrs.xmlns === 'usync') { c.asked.push(n); return answers.usync(n); }
    const q = n.content[0], body = JSON.parse(q.content.toString());
    c.asked.push({ id: q.attrs.query_id, body });
    const a = answers[q.attrs.query_id];
    if (typeof a === 'number') return node('iq', { type: 'result' }, [node('result', {}, Buffer.from(JSON.stringify({ data: null, errors: [{ message: 'no', extensions: { error_code: a } }] })))]);
    return node('iq', { type: 'result' }, [node('result', {}, Buffer.from(JSON.stringify({ data: a })))]);
  };
  return c;
}
const GET = '39273761942272284', CHECK = '28847520141576154', SET = '27108705368767936', KEY = '25529696019976770';
const ok = root => ({ [root]: { result: 'SUCCESS' } });

test('what a username may be', () => {
  for (const good of ['ana', '_ana.maria1', 'A'.repeat(35)]) assert.equal(problemWith(good), null, good);
  for (const bad of ['an', 'a'.repeat(36), '1234', '.ana', 'ana.', 'a..b', 'ană', 'a b']) assert.ok(problemWith(bad), bad);
});

test('a phone takes a username: looks at the one it has, then sets it, with its key', async () => {
  const c = client({ [GET]: 404, [SET]: ok('xwa2_username_set') });
  assert.deepEqual(await c.setUsername('@ana.maria', { key: '1234' }), { username: 'ana.maria', reserved: false });
  assert.deepEqual(c.asked.map(a => a.id), [GET, SET]);
  const { queryId, variables } = c.asked[1].body;
  assert.equal(queryId, SET);
  assert.match(variables.session_id, /^[0-9a-f-]{36}$/);
  assert.deepEqual({ ...variables, session_id: 0 }, { username: 'ana.maria', reserved: false, session_id: 0, source: 'USER_INPUT', pin: '1234' });
  await assert.rejects(c.setUsername('x'), /3 to 35/);
  await assert.rejects(c.setUsername('ana', { key: '12' }), /four digits/);
  assert.equal(c.asked.length, 2, 'a name that cannot be one is not sent');
});

test('where names are only kept for later, it says so', async () => {
  const held = client({ [GET]: 404, [SET]: ok('xwa2_username_set') }, { props: { 20189: '1' } });
  assert.equal((await held.setUsername('ana')).reserved, true);
  const both = client({ [GET]: 404, [SET]: ok('xwa2_username_set') }, { props: { 20189: '1', 4745: '1' } });
  assert.equal((await both.setUsername('ana')).reserved, false);
  const again = client({ [GET]: { xwa2_username_get: { username_info: { username: 'ana', state: 'RESERVED' } } }, [SET]: ok('xwa2_username_set') });
  assert.equal((await again.setUsername('ana2')).reserved, true);
});

test('reading it, checking one, taking it off, and its key', async () => {
  const c = client({ [GET]: { xwa2_username_get: { username_info: { username: 'ana', state: 'ACTIVE', pin: '1234' } } },
    [CHECK]: { xwa2_username_check: { result: 'INVALID', suggestions: ['ana1'], rejection_reasons: ['ALREADY_TAKEN'] } }, [SET]: ok('xwa2_username_set'), [KEY]: ok('xwa2_username_pin_set') });
  assert.deepEqual(await c.getUsername(), { username: 'ana', state: 'active', key: '1234' });
  assert.deepEqual(await c.checkUsername('ana', { suggestions: true }), { available: false, suggestions: ['ana1'], reasons: ['already_taken'] });
  assert.equal(c.asked[1].body.variables.include_suggestions, true);
  await c.deleteUsername();
  assert.deepEqual(c.asked[2].body.variables, { reserved: false });
  await c.setUsernameKey('AB12CD');
  await c.setUsernameKey(null);
  assert.deepEqual(c.asked.slice(3).map(a => a.body.variables), [{ pin: 'AB12CD' }, {}]);
});

test('a refusal says what it means; "not modified" is no refusal', async () => {
  const c = client({ [GET]: 404, [SET]: 40601 });
  await assert.rejects(c.setUsername('ana'), err => err.code === 40601 && /not available/.test(err.message));
  await client({ [GET]: 404, [SET]: 304 }).setUsername('ana');
});

test('a linked device asks with the queries of the web client', async () => {
  const c = client({ '25347099718279209': 404, '25757341163897635': ok('xwa2_username_set'), '26122779627399568': { xwa2_username_check: { result: 'SUCCESS' } } }, { mode: 'web' });
  await c.setUsername('ana');
  assert.deepEqual([c.asked[1].body.queryId, c.asked[1].body.variables.input, c.asked[1].body.variables.username], [undefined, 'ana', undefined]);
  assert.equal((await c.checkUsername('ana')).available, true);
  await c.deleteUsername();
  assert.deepEqual(c.asked[3].body.variables, {});
});

test('found by a username: their LID, a key that is missing, nobody', async () => {
  const user = (attrs, contact) => () => node('iq', { type: 'result' }, [node('usync', {}, [node('list', {}, [node('user', attrs, [contact])])])]);
  const c = client({ usync: user({ jid: '222@lid' }, node('contact', { type: 'in' })) });
  assert.deepEqual(await c.findUsername('@Ion', { key: '1234' }), { jid: '222@lid', username: 'Ion' });
  const q = c.asked[0].content[0];
  assert.deepEqual([q.attrs.mode, q.attrs.context], ['query', 'interactive']);
  assert.deepEqual(q.content[1].content[0].content[0].attrs, { username: 'Ion', pin: '1234' });
  assert.deepEqual(await client({ usync: user({}, node('contact', { type: 'in' })) }).findUsername('ion'), { jid: null, username: 'ion', keyRequired: true });
  assert.equal(await client({ usync: user({}, node('contact', { type: 'out' })) }).findUsername('ion'), null);
  await assert.rejects(client({ usync: user({}, node('contact', {}, [node('error', { code: '429' })])) }).findUsername('ion'), err => err.code === 429 && /too many/.test(err.message));
});

test('the usernames of people, asked for by their LID', async () => {
  const c = client({ usync: () => node('iq', { type: 'result' }, [node('usync', {}, [node('list', {}, [
    node('user', { jid: '222@lid' }, [node('username', {}, Buffer.from('ion'))]), node('user', { jid: '333@lid' }, [node('username')])])])]) });
  c._storeLidPnMapping('222@lid', '40722222222@s.whatsapp.net');
  assert.deepEqual(await c.getUsernames(['40722222222', '333@lid']), { '40722222222@s.whatsapp.net': 'ion', '333@lid': null });
});

test('a change the server tells of', () => {
  const c = client({}), push = (op, data) => c._handleMexUpdate(node('update', { op_name: op }, Buffer.from(JSON.stringify({ data }))));
  push('UsernameSetNotification', { xwa2_notify_username_on_change: { lid: '222@lid', username: 'ion' } });
  push('UsernameDeleteNotification', { xwa2_notify_username_delete: { lid: '222@lid' } });
  push('AccountSyncUsernameNotification', { xwa2_notify_wa_user: { lid_jid: '999@lid', username_info: { username: 'eu' } } });
  push('UsernameUpdateNotification', { hash: 'x' });
  assert.deepEqual(c.events, [{ jid: '222@lid', username: 'ion', own: false }, { jid: '222@lid', username: null, own: false }, { jid: '999@lid', username: 'eu', own: true }]);
});
