'use strict';
// A username: a name this account can be found by without giving its number, and
// the key that, when there is one, must be known to write to it first.

const crypto = require('crypto');
const { Boom } = require('@hapi/boom');
const { BinaryNode } = require('./BinaryNode');
const { dbg } = require('./logger');

// The phone and the web client each have queries of their own.
const QUERIES = {
  mobile: { get: '39273761942272284', check: '28847520141576154', set: '27108705368767936', key: '25529696019976770' },
  web:    { get: '25347099718279209', check: '26122779627399568', set: '25757341163897635', key: '9749436995157074' }
};
const AB = { MIN: 20494, MAX: 20459, KEY: 34350, CREATION: 4745, RESERVATION: 20189 };
const KEY_FORM = '^([0-9]{4}|[A-Z0-9]{6})$';

// What the server's refusals mean, as the app words them.
const REFUSALS = {
  406:   'this username is not available',
  40601: 'this username is not available',
  40602: 'the username cannot be changed any more for now',
  40603: 'the username cannot be changed right now',
  429:   'too many requests, try again later',
  503:   'the server asks to try again later',
  529:   'the server asks to try again later'
};

const bad = message => new Boom(message, { statusCode: 400 });
const nameOf = name => String(name == null ? '' : name).trim().replace(/^@/, '');
const child = (node, tag) => (node && Array.isArray(node.content) ? node.content.find(c => c && c.description === tag) : null) || null;

/** Why a username cannot be one, or null. */
function problemWith(name, min = 3, max = 35) {
  if (!/^[A-Za-z0-9_.]*$/.test(name)) return 'it is made of letters, digits, periods and underscores';
  if (name.length < min || name.length > max) return 'it has ' + min + ' to ' + max + ' characters';
  if (/^\.|\.$|\.\./.test(name)) return 'it cannot start or end with a period, or have two in a row';
  if (!/[A-Za-z]/.test(name)) return 'it needs at least one letter';
  return null;
}

async function ask(client, what, query, variables, path) {
  try {
    return await client._mexQuery(QUERIES[client._mode === 'web' ? 'web' : 'mobile'][query], variables, path, { named: client._mode !== 'web' });
  } catch (err) {
    const meaning = REFUSALS[err.code];
    if (meaning) err.message = what + ': ' + meaning + ' (' + err.code + ')';
    throw err;
  }
}

const session = client => client._usernameSession || (client._usernameSession = crypto.randomUUID());

async function get(client) {
  let info;
  try {
    const reply = await ask(client, 'getUsername', 'get', {}, 'xwa2_username_get');
    info = reply && reply.username_info;
  } catch (err) {
    if (Number(err.code) !== 404) throw err;   // none was ever set
  }
  const state = info && info.state ? String(info.state).toLowerCase() : null;
  return { username: (info && info.username) || null, state, key: (info && info.pin) || null };
}

function checked(client, method, name) {
  const username = nameOf(name);
  const problem = problemWith(username, client.abPropInt(AB.MIN, 3) || 3, client.abPropInt(AB.MAX, 35) || 35);
  if (problem) throw bad(method + ': "' + username + '" is not a username: ' + problem);
  return username;
}

function checkedKey(client, method, key) {
  let form;
  try { form = new RegExp(String(client.abProp(AB.KEY, KEY_FORM) || '^[0-9]{4}$')); } catch (_) { form = new RegExp(KEY_FORM); }
  if (!form.test(String(key))) throw bad(method + ': a key is four digits, or six capital letters and digits');
  return String(key);
}

async function check(client, name, { suggestions = false } = {}) {
  const username = checked(client, 'checkUsername', name);
  const about = { source: 'USER_INPUT', session_id: session(client) };
  const reply = await ask(client, 'checkUsername', 'check',
    client._mode === 'web' ? { input: username, ...about } : { username, include_suggestions: !!suggestions, ...about }, 'xwa2_username_check');
  const r = reply || {};
  return { available: r.result === 'SUCCESS', suggestions: r.suggestions || [], reasons: (r.rejection_reasons || []).map(x => String(x).toLowerCase()) };
}

// `reserved`: the name is only kept for now, where usernames are not open yet.
async function set(client, name, { key } = {}) {
  const username = checked(client, 'setUsername', name);
  const pin = key == null ? {} : { pin: checkedKey(client, 'setUsername', key) };
  const { state } = await get(client);
  const reserved = state === 'reserved' ||
    (!state && client._mode !== 'web' && !client.abPropBool(AB.CREATION, false) && client.abPropBool(AB.RESERVATION, false) === true);
  const about = { reserved, session_id: session(client), source: 'USER_INPUT' };
  await change(client, 'setUsername', 'set', client._mode === 'web' ? { input: username, ...about, ...pin } : { username, ...about, ...pin }, 'xwa2_username_set');
  return { username, reserved };
}

const remove = client => change(client, 'deleteUsername', 'set', client._mode === 'web' ? {} : { reserved: false }, 'xwa2_username_set');

const setKey = (client, key) => change(client, 'setUsernameKey', 'key',
  key == null ? {} : { pin: checkedKey(client, 'setUsernameKey', key) }, 'xwa2_username_pin_set');

async function change(client, method, query, variables, path) {
  let reply;
  try { reply = await ask(client, method, query, variables, path); } catch (err) {
    if (Number(err.code) === 304) return;   // it was so already
    throw err;
  }
  if (reply && typeof reply === 'object' && reply.result && reply.result !== 'SUCCESS') {
    throw new Boom(method + ': the server answered ' + reply.result, { statusCode: 502 });
  }
}

const lookup = (client, asked, user) => new BinaryNode('iq', { id: client._genMsgId(), to: 's.whatsapp.net', type: 'get', xmlns: 'usync' }, [
  new BinaryNode('usync', { sid: client._genMsgId(), mode: 'query', last: 'true', index: '0', context: 'interactive' }, [
    new BinaryNode('query', {}, asked), new BinaryNode('list', {}, user), new BinaryNode('side_list', {}, null)])]);

/** Who has a username: `{ jid }`, `{ jid: null, keyRequired: true }`, or null when nobody has. */
async function find(client, name, { key } = {}) {
  const username = nameOf(name);
  if (!username) throw bad('findUsername: a username is required');
  const attrs = { username, ...(key == null ? {} : { pin: String(key) }) };
  const reply = await client._iqOrThrow(lookup(client,
    [new BinaryNode('contact', client._mode === 'web' ? { addressing_mode: 'lid' } : {}, null)],
    [new BinaryNode('user', {}, [new BinaryNode('contact', attrs, null)])]), 'findUsername');
  const user = child(child(child(reply, 'usync'), 'list'), 'user'), contact = child(user, 'contact');
  if (!contact) return null;
  const error = child(contact, 'error');
  if (error) {
    const code = Number(error.attrs.code);
    throw Object.assign(new Boom('findUsername: ' + (REFUSALS[code] || 'refused by the server') + ' (' + code + ')',
      { statusCode: code >= 400 && code <= 599 ? code : 502 }), { code });
  }
  if (contact.attrs.type === 'out') return null;
  // The address is left out when the key is missing or wrong.
  const jid = user.attrs.jid ? String(user.attrs.jid) : null;
  return jid && jid.endsWith('@lid') ? { jid, username } : { jid: null, username, keyRequired: true };
}

/** The usernames of people by their JIDs: `{ [jid]: username or null }`. */
async function of(client, jids) {
  const { jidStrToObj } = require('./DeviceManager');
  const out = {}, people = [...new Set([].concat(jids).map(j => client._userJid(j)))].map(j => [j, client.getLIDForPN(j) || j]);
  if (!people.length) return out;
  const reply = await client._iqOrThrow(lookup(client, [new BinaryNode('contact', {}, null), new BinaryNode('username', {}, null)],
    people.map(([, lid]) => new BinaryNode('user', { jid: jidStrToObj(lid) }, null))), 'getUsernames');
  const list = child(child(reply, 'usync'), 'list');
  for (const user of (list && Array.isArray(list.content) ? list.content : [])) {
    const asked = people.find(([pn, lid]) => String(user.attrs.jid) === lid || String(user.attrs.jid) === pn);
    const name = child(user, 'username');
    if (asked && name) out[asked[0]] = name.content && name.content.length ? name.content.toString() : null;
  }
  return out;
}

// What the server pushes when a username changes; null for anything else.
function fromNotification(client, opName, data) {
  const on = data.xwa2_notify_username_on_change, gone = data.xwa2_notify_username_delete, mine = data.xwa2_notify_wa_user;
  if (opName === 'UsernameSetNotification' && on && on.lid) return { jid: String(on.lid), username: on.username || null, own: client._isOwnUser(String(on.lid)) };
  if (opName === 'UsernameDeleteNotification' && gone && gone.lid) return { jid: String(gone.lid), username: null, own: client._isOwnUser(String(gone.lid)) };
  if (opName === 'AccountSyncUsernameNotification' && mine && mine.username_info && client._isOwnUser(String(mine.lid_jid))) {
    return { jid: String(mine.lid_jid), username: mine.username_info.username || null, own: true };
  }
  if (/^Username|^AccountSyncUsername/.test(opName)) dbg('[DBG] USERNAME push ' + opName + ' names nobody');
  return null;
}

module.exports = { get, check, set, remove, setKey, find, of, fromNotification, problemWith };
