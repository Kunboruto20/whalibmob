'use strict';

// The 32-byte secret a message carries in messageContextInfo, kept so that a
// poll vote, an encrypted reaction or comment, or an edit sealed under that
// message can be opened later. Keyed by chat, sender and message id, and filled
// from live messages and from history sync.

const fs   = require('fs');
const path = require('path');
const { writeFileAtomic } = require('../atomicWrite');

// The newest secrets kept; older ones are dropped first. A poll from months
// ago is rarely voted on, and the file is rewritten whole.
const MAX_ENTRIES = 50000;
const SAVE_DELAY_MS = 500;

function bare(jid) {
  if (!jid) return '';
  const s = String(jid);
  const at = s.indexOf('@');
  if (at < 0) return s;
  let user = s.slice(0, at);
  const colon = user.indexOf(':');
  if (colon >= 0) user = user.slice(0, colon);
  let server = s.slice(at + 1);
  if (server === 'c.us') server = 's.whatsapp.net';
  return user + '@' + server;
}

function keyOf(chat, sender, id) {
  return bare(chat) + '|' + bare(sender) + '|' + String(id);
}

class MessageSecretStore {
  constructor(filePath, opts) {
    this._path  = filePath;
    this._max   = (opts && opts.maxEntries) || MAX_ENTRIES;
    this._map   = new Map();   // key → base64 secret, oldest first
    this._timer = null;
    this._load();
  }

  get size() { return this._map.size; }

  _load() {
    try {
      if (!this._path || !fs.existsSync(this._path)) return;
      const raw = JSON.parse(fs.readFileSync(this._path, 'utf8'));
      for (const [k, v] of Object.entries(raw || {})) {
        if (typeof v === 'string' && v) this._map.set(k, v);
      }
    } catch (_) {}
  }

  _scheduleSave() {
    if (!this._path || this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this.flush(); }, SAVE_DELAY_MS);
    if (this._timer.unref) this._timer.unref();
  }

  /** Write pending changes now. */
  flush() {
    if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    if (!this._path) return;
    try {
      const dir = path.dirname(this._path);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      writeFileAtomic(this._path, JSON.stringify(Object.fromEntries(this._map)), { sync: false });
    } catch (_) {}
  }

  _set(chat, sender, id, secret) {
    if (!chat || !sender || !id) return false;
    if (!secret || secret.length !== 32) return false;
    const k = keyOf(chat, sender, id);
    const v = Buffer.from(secret).toString('base64');
    if (this._map.get(k) === v) return false;
    // Re-inserted so it counts as newest.
    this._map.delete(k);
    this._map.set(k, v);
    while (this._map.size > this._max) this._map.delete(this._map.keys().next().value);
    return true;
  }

  /** Keep one message's secret. */
  put(chat, sender, id, secret) {
    if (this._set(chat, sender, id, secret)) this._scheduleSave();
  }

  /** Keep many at once: [{ chat, sender, id, secret }]. Returns how many were new. */
  putMany(entries) {
    let n = 0;
    for (const e of entries || []) if (e && this._set(e.chat, e.sender, e.id, e.secret)) n++;
    if (n) this._scheduleSave();
    return n;
  }

  /**
   * The secret of a message, or null. `chats` and `senders` may each be a JID
   * or a list of JIDs for the same chat or person (a phone number and its LID).
   */
  get(chats, senders, id) {
    if (!id) return null;
    const cs = [].concat(chats || []).filter(Boolean);
    const ss = [].concat(senders || []).filter(Boolean);
    for (const c of cs) {
      for (const s of ss) {
        const v = this._map.get(keyOf(c, s, id));
        if (v) return Buffer.from(v, 'base64');
      }
    }
    return null;
  }
}

module.exports = { MessageSecretStore, MAX_ENTRIES };
