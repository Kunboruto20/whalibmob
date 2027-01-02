'use strict';
// The broadcast lists of a phone: one message, sent to everyone on the list,
// that each gets in the chat with this number. The phone keeps them itself. The
// server hears of a list by the first message sent to it; it can give the lists
// back to a phone that registered again, and forget one.

const fs   = require('fs');
const path = require('path');
const { Boom } = require('@hapi/boom');
const { BinaryNode } = require('../BinaryNode');
const { writeFileAtomic } = require('../atomicWrite');
const { dbg } = require('../logger');
const Mutations = require('../appstate/Mutations');

const MAX_RECIPIENTS = 256;
// The server's switches for refusing a list message once the month's quota is
// gone (both have to be on), and for how many minutes a quota is believed.
const AB_QUOTA_ON = 16585, AB_QUOTA_CLIENT = 13537, AB_QUOTA_MINUTES = 13818;

const isBroadcastList = (jid) => /^[1-9]\d{0,19}@broadcast$/.test(String(jid));
const bad  = (message, statusCode) => new Boom(message, { statusCode: statusCode || 400 });
const kids = (node, tag) => (node && Array.isArray(node.content) ? node.content.filter((c) => c && c.description === tag) : []);
const user = (jid) => String(jid).split('@')[0].split(':')[0];

class BroadcastLists {
  constructor(client, file) {
    this.client = client;
    this.file   = file;
    this.data   = { restored: false, lists: {} };
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (raw && raw.lists && typeof raw.lists === 'object') this.data = raw;
    } catch (_) {}
  }

  _save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileAtomic(this.file, JSON.stringify(this.data));
  }

  _view(jid) {
    const l = this.data.lists[jid];
    return l ? { jid, name: l.name, recipients: l.recipients.slice(), createdAt: l.createdAt } : null;
  }

  all() { return Object.keys(this.data.lists).map((jid) => this._view(jid)); }

  get(jid) {
    const list = this._view(String(jid));
    if (!list) throw bad('no broadcast list ' + jid + ' here; a message that came on somebody else\'s list is answered to its sender', 404);
    return list;
  }

  has(jid, person) {
    const l = this.data.lists[String(jid)];
    return !!l && l.recipients.some((r) => user(r) === user(person) || user(this.client.getPNForLID(r) || '') === user(person));
  }

  // The LIDs of people named by number or JID; `left` are those without one.
  async _lids(people) {
    const c = this.client, lids = [], left = [];
    const named = [...new Set((Array.isArray(people) ? people : [people]).map((p) => c._userJid(p)))].filter((j) => !c._isOwnUser(j));
    const unknown = named.filter((j) => !j.endsWith('@lid') && !c.getLIDForPN(j)).map(user);
    if (unknown.length) await c._devMgr._doUsyncIq(unknown);
    for (const jid of named) {
      const lid = jid.endsWith('@lid') ? jid : c.getLIDForPN(jid);
      if (!lid) left.push(jid); else if (!lids.includes(lid)) lids.push(lid);
    }
    return { lids, left };
  }

  _fits(recipients) {
    if (!recipients.length) throw bad('a broadcast list needs at least one person who is on WhatsApp');
    if (recipients.length > MAX_RECIPIENTS) throw bad('a broadcast list holds at most ' + MAX_RECIPIENTS + ' people, got ' + recipients.length);
  }

  async create(people, { name } = {}) {
    await this.restore().catch(() => {});
    const { lids, left } = await this._lids(people);
    this._fits(lids);
    let id = Math.floor(Date.now() / 1000);
    while (this.data.lists[id + '@broadcast']) id++;
    const jid = id + '@broadcast';
    this.data.lists[jid] = { name: String(name || ''), recipients: lids, createdAt: id };
    this._save();
    return { ...this._view(jid), left };
  }

  async update(jid, { name, add, remove } = {}) {
    const list = this.get(jid), entry = this.data.lists[list.jid];
    const more = add ? await this._lids(add) : { lids: [], left: [] }, less = remove ? (await this._lids(remove)).lids : [];
    const recipients = [...new Set([...entry.recipients, ...more.lids])].filter((r) => !less.includes(r));
    this._fits(recipients);
    const gone = entry.recipients.some((r) => less.includes(r));
    Object.assign(entry, { recipients }, name === undefined ? {} : { name: String(name) });
    this._save();
    if (gone) this._newKey(list.jid);
    await this._tell(list.jid);
    return { ...this._view(list.jid), left: more.left };
  }

  async remove(jid) {
    const list = this.get(jid);
    await this.client._iqOrThrow(this._iq('set', [new BinaryNode('delete', {}, [new BinaryNode('list', { id: list.jid }, null)])]), 'deleteBroadcastList');
    delete this.data.lists[list.jid];
    this._save();
    this._newKey(list.jid);
    await this._tell(list.jid);
  }

  _iq(type, content, extra) {
    return new BinaryNode('iq', { id: this.client._genMsgId(), to: 's.whatsapp.net', type, xmlns: 'w:b', ...extra }, content || null);
  }

  // Whoever left has the key messages to the list were made with.
  _newKey(jid) {
    const signal = this.client._signal;
    if (!signal) return;
    for (const me of [this.client._ownDeviceLidJid(), this.client._ownDeviceJid()]) if (me) signal.deleteSenderKey(jid, me);
    signal.senderKeyStore.invalidateSKDM(jid);
  }

  // Written among the settings too, for the linked devices.
  async _tell(jid) {
    const l = this.data.lists[jid];
    const patch = Mutations.broadcastListPatch(jid, l && { name: l.name,
      participants: l.recipients.map((lidJid) => ({ lidJid, pnJid: this.client.getPNForLID(lidJid) })) });
    await this.client._appStatePatchOrFallback(patch).catch((err) => dbg('[DBG] BROADCAST_LIST not among the settings: ' + (err && err.message)));
  }

  /** What the server kept of this number's lists: asked once after a registration. */
  async restore(force) {
    if (this.data.restored && !force) return this.all();
    const reply = await this.client._iqOrThrow(this._iq('get', [new BinaryNode('lists', {}, null)]), 'getBroadcastLists');
    for (const node of kids(kids(reply, 'lists')[0], 'list')) {
      const jid = String(node.attrs.id || '');
      if (!isBroadcastList(jid) || this.data.lists[jid]) continue;
      const recipients = [];
      for (const r of kids(node, 'recipient')) {
        const who = String(r.attrs.jid || ''), pn = r.attrs.pn_jid && String(r.attrs.pn_jid);
        if (pn) this.client._storeLidPnMapping(who, pn);
        const lid = who.endsWith('@lid') ? who : this.client.getLIDForPN(who);
        if (lid) recipients.push(lid);
      }
      this.data.lists[jid] = { name: String(node.attrs.name || ''), recipients, createdAt: Number(user(jid)) };
    }
    this.data.restored = true;
    this._save();
    return this.all();
  }

  /** How many list messages are left this month. */
  async quota(force) {
    const keep = (this.client.abPropInt(AB_QUOTA_MINUTES, 1440) || 1440) * 60000, now = Date.now();
    if (!force && this._quota && now - this._quota.at < keep && now / 1000 < this._quota.resetAt) return this._quotaView();
    const reply = await this.client._iqOrThrow(this._iq('get', null, { smax_id: '143' }), 'getBroadcastQuota');
    const limits = kids(reply, 'limits')[0], time = kids(reply, 'timeframe')[0];
    if (!limits) throw bad('getBroadcastQuota: the server named no limit', 502);
    const t = (time && time.attrs) || {};
    this._quota = { at: now, messagesLeft: Number(limits.attrs.messages_left), totalLimit: Number(limits.attrs.total_limit),
      heavySender: limits.attrs.is_heavy_sender === 'true', startsAt: Number(t.start_ts_s) || 0, endsAt: Number(t.end_ts_s) || 0, resetAt: Number(t.reset_ts_s) || Infinity };
    return this._quotaView();
  }

  _quotaView() {
    const { at, ...q } = this._quota;
    return { ...q, resetAt: q.resetAt === Infinity ? 0 : q.resetAt };
  }

  /** Who a message to the list goes to, or a refusal when the month's are gone. */
  async recipients(jid) {
    const list = this.get(jid), c = this.client;
    if (c.abPropBool(AB_QUOTA_ON, false) && c.abPropBool(AB_QUOTA_CLIENT, false)) {
      const q = await this.quota().catch(() => null);
      if (q && q.messagesLeft <= 0) {
        throw bad('the broadcast messages of this month are used up' + (q.resetAt ? '; new ones from ' + new Date(q.resetAt * 1000).toISOString() : ''), 429);
      }
      if (this._quota) this._quota.messagesLeft--;
    }
    return list.recipients;
  }
}

module.exports = { BroadcastLists, isBroadcastList, MAX_RECIPIENTS };
