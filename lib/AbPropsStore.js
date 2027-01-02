'use strict';

// The server's settings for the account (AB props), as a phone keeps them
// between runs: asked for again only when the server has a newer set, or when
// the ones here are past their time.

const fs   = require('fs');
const path = require('path');
const { writeFileAtomic } = require('./atomicWrite');

const DEFAULT_REFRESH_S = 86400;
const MIN_REFRESH_S     = 600;
// After this many refusals in a row the next try waits a whole interval.
const MAX_ERRORS = 3;

const counts = (code) => code === 207 || code === 304 || (code >= 400 && code <= 503);

class AbPropsStore {
  constructor(filePath) {
    this._path = filePath;
    this._data = null;
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (raw && typeof raw.props === 'object' && raw.props) this._data = raw;
    } catch (_) {}
  }

  _save() {
    try {
      const dir = path.dirname(this._path);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      writeFileAtomic(this._path, JSON.stringify(this._data));
    } catch (_) {}
  }

  /** The set kept, in the shape queryAbProps() returns; null when there is none. */
  current() {
    const d = this._data;
    if (!d || !d.hash) return null;
    return { hash: d.hash, abKey: d.abKey || null, refresh: d.refresh || null, refreshId: d.refreshId || null,
      delta: false, props: Object.assign({}, d.props), sampling: Object.assign({}, d.sampling) };
  }

  /**
   * What to ask at login, or null when what is here still holds.
   * @param {number} [version] `abprops` of <success>: the set the server has now
   */
  plan(version, now) {
    const d = this._data, at = now == null ? Date.now() : now;
    if (!d || !d.hash) return { hash: '' };
    const mine = Number(d.refreshId) || 0;
    if (Number(version) > mine) return mine > 0 ? { hash: '', refreshId: String(mine) } : { hash: '' };
    const due = (d.refresh || DEFAULT_REFRESH_S) * 1000;
    // A clock set back leaves no way to tell how old they are.
    return at < d.fetchedAt || at - d.fetchedAt > due ? { hash: d.hash } : null;
  }

  /** Put an answer in place: a delta is added, a whole set takes over. */
  take(answer, now) {
    const at = now == null ? Date.now() : now;
    const d  = this._data;
    if (answer.delta && d) {
      Object.assign(d.props, answer.props);
      Object.assign(d.sampling, answer.sampling);
      if (answer.refreshId) d.refreshId = answer.refreshId;
    } else if (answer.hash && !answer.delta) {
      // Asked with our hash and nothing changed: only the time is new.
      const same = d && d.hash === answer.hash && !Object.keys(answer.props).length;
      this._data = {
        hash: answer.hash, abKey: answer.abKey || (same ? d.abKey : null), refreshId: answer.refreshId || (d && d.refreshId) || null,
        refresh: Math.max(MIN_REFRESH_S, answer.refresh || DEFAULT_REFRESH_S), fetchedAt: at, errors: 0,
        props: same ? d.props : Object.assign({}, answer.props), sampling: same ? d.sampling : Object.assign({}, answer.sampling)
      };
    } else {
      return this.current() || answer;
    }
    this._data.errors = 0;
    this._save();
    return Object.assign(this.current() || answer, { delta: !!answer.delta });
  }

  failed(code, now) {
    const d = this._data;
    if (!d || !counts(Number(code))) return;
    d.errors = (d.errors || 0) + 1;
    if (d.errors >= MAX_ERRORS) { d.errors = 0; d.fetchedAt = now == null ? Date.now() : now; }
    this._save();
  }
}

module.exports = { AbPropsStore };
