'use strict';
// Reporting a person, a group or a channel to WhatsApp, with the messages it is
// about, and a message to the admins of its group.

const { Boom } = require('@hapi/boom');
const { BinaryNode } = require('./BinaryNode');
const { jidStrToObj } = require('./DeviceManager');
const { decodeVarint, inspectMessage, tokenFor } = require('./messages/ReportingToken');
const { decodeFields, MESSAGE_WRAPPERS } = require('./proto/MessageProto');

// The most messages one report takes, and how many go along when none are named.
const MAX_MESSAGES = { user: 210, group: 210, channel: 65 }, LATEST = 5;
const FLOW = { user: 'account_info_report', group: 'group_info_report', channel: 'newsletter_info_report' };
// The report was taken, but what proves its messages was not: the app counts it
// as done.
const TOKEN_REFUSED = 548;

// What a message is called in a report: [field, mediatype, number on a phone,
// number in the web client]. A kind whose number is not known goes without one.
const KINDS = [
  [1, null, 0, 8], [6, null, 0, 8], [3, 'image', 1, 23], [9, 'video', 3, 61], [66, 'ptv', null, 48], [8, 'audio', 2, 1], [7, 'document', 9, 13],
  [26, 'sticker', 20, 56], [86, 'sticker_pack', null, 57], [4, 'vcard', 4, 60], [13, 'contact_array', 14, 60], [5, 'location', 5, 29],
  [18, 'livelocation', 16, 29], [49, null, 66, 42], [64, null, 66, 42], [111, null, 66, 42], [119, null, 66, 42], [75, null, 92, 15],
  [45, null, null, 24], [36, 'list', null, 27], [39, 'list_response', null, 28], [42, null, null, 8], [43, 'buttons_response', null, 6], [28, 'url', 24, null]
];
const WEB_VOICE = 47;

const bad  = message => new Boom('report: ' + message, { statusCode: 400 });
const find = (node, tag) => (node && Array.isArray(node.content) ? node.content.find(c => c && c.description === tag) : null) || null;

// A message without what must not leave this device: the sender key and the
// secret that came with it.
const PRIVATE = new Set([2, 15, 35]);
function withoutSecrets(raw) {
  const kept = [];
  for (let i = 0; i < raw.length;) {
    const tag = decodeVarint(raw, i), start = i, type = tag.value & 7;
    i += tag.bytes;
    if (type === 0) i += decodeVarint(raw, i).bytes;
    else if (type === 1) i += 8;
    else if (type === 5) i += 4;
    else if (type === 2) { const len = decodeVarint(raw, i); i += len.bytes + len.value; }
    else throw bad('a message cannot be read');
    if (!tag.ok || i > raw.length) throw bad('a message cannot be read');
    if (!PRIVATE.has(tag.value >>> 3)) kept.push(raw.subarray(start, i));
  }
  return Buffer.concat(kept);
}

function kindOf(raw, web) {
  let fields = decodeFields(raw);
  for (let depth = 0; depth < 8; depth++) {
    const w = MESSAGE_WRAPPERS.find(x => Buffer.isBuffer(fields[x.field]));
    const inner = w && decodeFields(fields[w.field])[w.inner];
    if (!Buffer.isBuffer(inner)) break;
    fields = decodeFields(inner);
  }
  const kind = KINDS.find(([field]) => fields[field] !== undefined);
  if (!kind) return {};
  const [field, , phone, webNumber] = kind;
  const body = Buffer.isBuffer(fields[field]) && field !== 1 ? decodeFields(fields[field]) : {};
  const voice = field === 8 && body[6], gif = field === 9 && body[8];
  return { mediatype: voice ? 'ptt' : gif ? 'gif' : kind[1], number: web ? (voice ? WEB_VOICE : webNumber) : gif ? 13 : phone };
}

// One message of the report: what it says, and what proves it is what was sent.
function messageNode(client, target, m) {
  const raw = m.raw;
  if (!Buffer.isBuffer(raw) || !m.id) throw bad('a message is the one from the message event, which carries its content');
  if (m.fromMe) throw bad('messages of our own are not reported');
  const web = client._mode === 'web', group = target.kind === 'group';
  const sender = client._userJid(m.participant || m.from || target.jid), { mediatype, number } = kindOf(raw, web);
  const content = [new BinaryNode('raw', { v: '2', ...(number == null ? {} : { local_message_type: String(number) }), ...(mediatype ? { mediatype } : {}) }, withoutSecrets(raw))];
  const secret = inspectMessage(raw).messageSecret, arrived = find(find(m.node, 'reporting'), 'reporting_token');
  // Made by the sender for the chat as they see it: a direct one is with us.
  const ours = sender.endsWith('@lid') ? client._myLid && client._userJid(client._myLid) : client._ownBareJid();
  // Only the stanza says under which addresses, so a message from the store goes without.
  const own = !web && m.node && secret && tokenFor({ plaintext: raw, msgId: m.id, senderJid: sender, remoteJid: group ? target.jid : ours, messageSecret: secret });
  if (own) {
    const token = arrived && Buffer.isBuffer(arrived.content) && arrived.content.length >= 6 ? arrived.content : own.token;
    content.push(new BinaryNode('content_validation', { type: 'e2e_proto_message' }, [
      new BinaryNode('reporting_token', { v: String((arrived && arrived.attrs.v) || 2) }, token), new BinaryNode('reporting_token_key', {}, own.key)]));
  }
  const attrs = { from: jidStrToObj(group && !web ? sender : target.jid), t: String(m.ts || Math.floor(Date.now() / 1000)), id: String(m.id) };
  if (web) {
    attrs.type = mediatype ? 'media' : number === 42 ? 'poll' : 'text';
    if (group) Object.assign(attrs, { participant: jidStrToObj(sender), participant_type: 'original_sender' });
  }
  return new BinaryNode('message', attrs, content);
}

function targetOf(client, jid) {
  const s = String(jid || '');
  if (s.endsWith('@g.us')) return { kind: 'group', jid: s };
  if (s.endsWith('@newsletter')) return { kind: 'channel', jid: s };
  if (/@(?!lid$|s\.whatsapp\.net$)/.test(s)) throw bad(s + ' is neither a person, a group nor a channel');
  const user = client._userJid(s);
  if (!/^\d+@/.test(user)) throw bad('who to report is required');
  if (client._isOwnUser(user)) throw bad('that is this account');
  return { kind: 'user', jid: client.getLIDForPN(user) || user };
}

// The last messages of the chat, where this phone keeps them.
function latest(client, target) {
  const store = client._mode === 'mobile' && target.kind !== 'channel' ? client._messageStore : null;
  if (!store) return [];
  const names = [target.jid, client._counterpartJid(target.jid)].filter(Boolean);
  return names.flatMap(chat => store.latest(chat, LATEST, true)).sort((a, b) => a.ts - b.ts).slice(-LATEST);
}

/**
 * @param {object} [opts]
 * @param {object[]} [opts.messages]  `message` events of that chat; the last
 *        five when this phone keeps its messages and none are named
 * @param {boolean} [opts.block]      a person: block them too
 * @param {boolean} [opts.leave]      a group or a channel: leave it too
 * @returns {Promise<{reportId: string|null, messages: number}>}
 */
async function report(client, jid, { messages, block, leave } = {}) {
  const target = targetOf(client, jid), named = messages ? [].concat(messages) : null;
  const about = named || latest(client, target);
  if (about.length > MAX_MESSAGES[target.kind]) throw bad('at most ' + MAX_MESSAGES[target.kind] + ' messages in one report');
  const attrs = { jid: jidStrToObj(target.jid), spam_flow: named && named.length && target.kind !== 'channel' ? 'message_menu' : FLOW[target.kind] };
  if (target.kind !== 'user') {
    const info = await (target.kind === 'group' ? client.getGroupMetadata(target.jid) : client.queryNewsletterMetadata(target.jid)).catch(() => null);
    attrs.subject = String((info && (info.subject || info.name)) || '');
  }
  const content = target.kind === 'channel' ? [] : about.map(m => messageNode(client, target, m));
  let reportId = null;
  try {
    const reply = await client._iqOrThrow(new BinaryNode('iq', { id: client._genMsgId(), to: 's.whatsapp.net', type: 'set', xmlns: 'spam' },
      [new BinaryNode('spam_list', attrs, content.length ? content : null)]), 'report');
    const node = find(reply, 'report');
    reportId = node && node.attrs.id ? String(node.attrs.id) : null;
  } catch (err) {
    if (Number(err.code) !== TOKEN_REFUSED) throw err;
  }
  if (block && target.kind === 'user') await client.blockContact(jid);
  if (leave && target.kind === 'group') await client.leaveGroup(target.jid);
  if (leave && target.kind === 'channel') await client.leaveNewsletter(target.jid);
  return { reportId, messages: content.length };
}

const groupIq = (client, jid, type, node) => new BinaryNode('iq', { id: client._genMsgId(), to: jid, type, xmlns: 'w:g2' }, [node]);

/** Show a message to the admins of its group. Only its id is sent. */
async function toAdmins(client, groupJid, messageId) {
  if (!messageId) throw bad('the id of the message is required');
  await client._iqOrThrow(groupIq(client, groupJid, 'set',
    new BinaryNode('reports', {}, [new BinaryNode('report', { message_id: String(messageId) }, null)])), 'reportToAdmins');
}

/** As an admin: what members reported, `[{ messageId, reporters: [{ jid, ts }] }]`. */
async function reported(client, groupJid) {
  const reply = await client._iqOrThrow(groupIq(client, groupJid, 'get', new BinaryNode('reports', {}, null)), 'getReportedMessages');
  const list = find(reply, 'reports') || reply, all = node => (Array.isArray(node.content) ? node.content : []);
  return all(list).filter(n => n && n.description === 'report').map(n => ({ messageId: String(n.attrs.message_id || ''),
    reporters: all(n).filter(r => r && r.description === 'reporter').map(r => ({ jid: String(r.attrs.jid || ''), ts: Number(r.attrs.timestamp) || 0 })) }));
}

module.exports = { report, toAdmins, reported, withoutSecrets, kindOf };
