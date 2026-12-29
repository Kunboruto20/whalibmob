'use strict';

const fs   = require('fs');
const path = require('path');
const { hasOpenSession } = require('./libsignal/session-format.js');

// Debounced async writer
// Signal state is written asynchronously so encryption never blocks the event
// loop waiting for disk I/O.

const DEBOUNCE_MS = 300;

// Pre-key files
// One-time pre-keys do not live in the snapshot above.

const PRE_KEY_INFIX      = '.pre-key-';
const SIGNAL_KEY_PREFIX  = 0x05;

// How many pre-key files may be in flight at once. Eight hundred parallel
// writes is a reliable way to meet EMFILE.
const PRE_KEY_WRITE_CONCURRENCY = 32;

function _escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// A BufferJSON field, in any of the shapes it is written in.
function _bufFrom(field) {
  if (!field) return null;
  if (Buffer.isBuffer(field)) return field;
  if (typeof field === 'string') return Buffer.from(field, 'base64');
  if (field.type === 'Buffer') {
    return Array.isArray(field.data)
      ? Buffer.from(field.data)
      : Buffer.from(String(field.data), 'base64');
  }
  return null;
}

function _encodePreKeyFile(entry) {
  const pub = Buffer.from(entry.pubKey, 'base64');
  const raw = (pub.length === 33 && pub[0] === SIGNAL_KEY_PREFIX) ? pub.slice(1) : pub;
  return JSON.stringify({
    private: { type: 'Buffer', data: entry.privKey },
    public:  { type: 'Buffer', data: raw.toString('base64') }
  });
}

function _decodePreKeyFile(text) {
  const obj  = JSON.parse(text);
  const priv = _bufFrom(obj && obj.private);
  let   pub  = _bufFrom(obj && obj.public);
  if (!priv || !pub || priv.length !== 32) return null;
  if (pub.length === 32) pub = Buffer.concat([Buffer.from([SIGNAL_KEY_PREFIX]), pub]);
  if (pub.length !== 33) return null;
  return { pubKey: pub.toString('base64'), privKey: priv.toString('base64') };
}

// A stored counter, or 1 when the file predates it or holds nonsense.
function _counter(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}

// Two stored session records for the same device, merged without losing
// either: every state in `kept` stays as it is, and the states only `extra`
// has are added as previous ones (closed when `kept` already has an open
// one). Records not in the stored shape are not merged: `kept` wins.
function mergeSessionRows(kept, extra) {
  const parse = v => {
    if (v === undefined || v === null) return null;
    if (typeof v === 'string') { try { return JSON.parse(v); } catch (_) { return null; } }
    return v;
  };
  const a = parse(kept), b = parse(extra);
  if (!a || !b || typeof a._sessions !== 'object' || typeof b._sessions !== 'object' ||
      !a._sessions || !b._sessions) {
    return kept;
  }
  const keptOpen = Object.values(a._sessions)
    .some(e => e && e.indexInfo && e.indexInfo.closed === -1);
  const merged = Object.assign({}, a, { _sessions: Object.assign({}, a._sessions) });
  const now = Date.now();
  for (const [baseKey, entry] of Object.entries(b._sessions)) {
    if (!entry || merged._sessions[baseKey]) continue;
    const copy = JSON.parse(JSON.stringify(entry));
    if (keptOpen && copy.indexInfo && copy.indexInfo.closed === -1) copy.indexInfo.closed = now;
    merged._sessions[baseKey] = copy;
  }
  return typeof kept === 'string' ? JSON.stringify(merged) : merged;
}

class SignalStore {
  constructor() {
    this._identityKeyPair  = null;
    this._registrationId   = 0;
    this._sessions         = {};
    this._preKeys          = {};
    this._signedPreKeys    = {};
    this._identities       = {};
    this._filePath         = null;
    this._lidMappings      = {};   // phone → lid — persisted alongside sessions
    // address → { value, open } — memoises the haveOpenSession() check below.
    // Keyed on the stored record value, so storeSession() (which always assigns
    // a freshly serialised object) invalidates the entry by identity.
    this._openSessionMemo  = new Map();

    // Debounce state.  _rev counts mutations so an async write that started
    // before a mutation landed cannot clear _dirty on its behalf.
    this._dirty            = false;
    this._rev              = 0;
    this._saveTimer        = null;
    // The revision the file on disk actually holds.  An async write compares
    // against it before renaming: if a synchronous flush got there first, the
    // write it is holding is stale and must not land.
    this._writtenRev       = 0;
    // One async write at a time.  Two of them running together on one path
    // interleave, and _writeAgain remembers that another one came due while
    // the first was still going so it can be re-run from a fresh snapshot.
    this._writing          = false;
    this._writeAgain       = false;

    // Where the pre-key files go, and which ids are waiting to be written or
    // unlinked. Empty until attachFile() — a store with nowhere to write keeps
    // its pre-keys in memory and queues nothing.
    this._pkDir            = null;
    this._pkPrefix         = null;
    this._pkPending        = new Set();
    this._pkTimer          = null;
    this._pkWriting        = false;

    // The two pre-key counters.
    this._nextPreKeyId            = 1;
    this._firstUnuploadedPreKeyId = 1;

    // Flush synchronously on exit so no state is ever lost.
    this._onExit    = () => this._flushSync();
    this._onSigTerm = () => { this._flushSync(); process.exit(0); };
    this._onSigInt  = () => { this._flushSync(); process.exit(0); };
    process.once('exit',    this._onExit);
    process.once('SIGTERM', this._onSigTerm);
    process.once('SIGINT',  this._onSigInt);
  }

  /** Flush, stop writing, and stop holding the process open. */
  detach() {
    this._flushSync();
    if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; }
    try {
      process.removeListener('exit',    this._onExit);
      process.removeListener('SIGTERM', this._onSigTerm);
      process.removeListener('SIGINT',  this._onSigInt);
    } catch (_) {}
    // Clearing the path is also what tells a write that is still in flight to
    // stand down — it checks the path it started with before renaming.
    const stale = this._filePath ? [this._tmpPath(true), this._tmpPath(false)] : [];
    this._filePath   = null;
    this._writeAgain = false;
    // Same for the pre-key files: _flushSync() above has written whatever was
    // outstanding, so let the directory go before the caller moves it.
    if (this._pkTimer) { clearTimeout(this._pkTimer); this._pkTimer = null; }
    this._pkDir    = null;
    this._pkPrefix = null;
    this._pkPending.clear();
    for (const f of stale) { try { fs.unlinkSync(f); } catch (_) {} }
  }

  init(identityKeyPair, registrationId) {
    this._identityKeyPair = identityKeyPair;
    this._registrationId  = registrationId;
  }

  attachFile(filePath) {
    this._filePath = filePath;
    // The pre-key files sit beside the snapshot and share its stem, so
    // 919634847671.signal.json gives 919634847671.pre-key-<id>.json and
    // 919634847671.web.signal.json gives 919634847671.web.pre-key-<id>.json.
    const base = path.basename(filePath);
    this._pkDir    = path.dirname(filePath);
    this._pkPrefix = base.endsWith('.signal.json')
      ? base.slice(0, -'.signal.json'.length)
      : base.replace(/\.json$/, '');
    this._load();
  }

  /** Where a pre-key of this id belongs on disk. */
  _preKeyFile(id) {
    return path.join(this._pkDir, this._pkPrefix + PRE_KEY_INFIX + id + '.json');
  }

  // Read every pre-key file this session owns.
  _loadPreKeyFiles() {
    if (!this._pkDir) return 0;
    let entries;
    try { entries = fs.readdirSync(this._pkDir); } catch (_) { return 0; }

    const re = new RegExp('^' + _escapeRe(this._pkPrefix + PRE_KEY_INFIX) + '(\\d+)\\.json$');
    let count = 0;
    for (const name of entries) {
      const m = re.exec(name);
      if (!m) continue;
      try {
        const entry = _decodePreKeyFile(
          fs.readFileSync(path.join(this._pkDir, name), 'utf8'));
        if (entry) { this._preKeys[m[1]] = entry; count++; }
      } catch (_) {}
    }
    return count;
  }

  _load() {
    this._preKeys = {};

    let raw = null;
    if (this._filePath && fs.existsSync(this._filePath)) {
      try { raw = JSON.parse(fs.readFileSync(this._filePath, 'utf8')); } catch (_) {}
    }
    if (raw) {
      this._sessions      = raw.sessions      || {};
      this._signedPreKeys = raw.signedPreKeys || {};
      this._identities    = raw.identities    || {};
      this._lidMappings   = raw.lidMappings   || {};  // phone → lid, persisted
      this._nextPreKeyId            = _counter(raw.nextPreKeyId);
      this._firstUnuploadedPreKeyId = _counter(raw.firstUnuploadedPreKeyId);
    }

    // Files first — they are where a pre-key lives now.
    this._loadPreKeyFiles();

    // Anything still only in the old aggregate block moves out to a file of its
    // own.
    let migrated = 0;
    const legacy = (raw && raw.preKeys) || {};
    for (const id of Object.keys(legacy)) {
      if (this._preKeys[id]) continue;
      const entry = legacy[id];
      if (!entry || !entry.pubKey || !entry.privKey) continue;
      this._preKeys[id] = entry;
      this._pkPending.add(id);
      migrated++;
    }
    if (migrated) {
      this._flushPreKeysSync();
      this._save();   // rewrites the snapshot without the old block
    }

    // An id on disk is an id that has been used, whatever the counter says.
    const ids   = Object.keys(this._preKeys).map(Number).filter(n => Number.isFinite(n) && n > 0);
    const maxId = ids.length ? Math.max(...ids) : 0;
    if (this._nextPreKeyId <= maxId) this._nextPreKeyId = maxId + 1;
    if (this._firstUnuploadedPreKeyId > this._nextPreKeyId) {
      this._firstUnuploadedPreKeyId = this._nextPreKeyId;
    }
  }

  // Persist a phone ↔ LID mapping.  Called any time we learn a new mapping from
  // incoming messages or from a contact usync fallback query.
  // A LID belongs to one phone number: when it moves, the old number lets go.
  setLidMapping(phone, lid) {
    if (!phone || !lid) return;
    if (this._lidMappings[phone] === lid) return; // already stored, skip disk write
    const owners = this._lidOwners();
    const before = owners.get(lid);
    if (before !== undefined && before !== phone) delete this._lidMappings[before];
    if (this._lidMappings[phone]) owners.delete(this._lidMappings[phone]);
    this._lidMappings[phone] = lid;
    owners.set(lid, phone);
    this._save();
  }

  // lid → phone, rebuilt whenever the mapping object itself is replaced. Where
  // a stored file names one LID under two numbers, the later one is kept.
  _lidOwners() {
    if (this._lidOwnersOf !== this._lidMappings) {
      const owners = new Map();
      for (const [phone, lid] of Object.entries(this._lidMappings)) {
        const before = owners.get(lid);
        if (before !== undefined) delete this._lidMappings[before];
        owners.set(lid, phone);
      }
      this._lidOwnersMap = owners;
      this._lidOwnersOf  = this._lidMappings;
    }
    return this._lidOwnersMap;
  }

  // Return all stored phone → lid mappings (used to populate Client._pnToLid on startup)
  getLidMappings() {
    this._lidOwners();
    return this._lidMappings;
  }

  // Everything that is persisted, as it goes on disk.
  _snapshot() {
    return JSON.stringify({
      sessions:      this._sessions,
      signedPreKeys: this._signedPreKeys,
      identities:    this._identities,
      lidMappings:   this._lidMappings,
      nextPreKeyId:            this._nextPreKeyId,
      firstUnuploadedPreKeyId: this._firstUnuploadedPreKeyId
    });
  }

  // ─── Pre-key writing ──────────────────────────────────────────────────────

  // Mark one pre-key id as needing its file written (or removed, when the key
  // is no longer in memory) and arm the debounce.
  _savePreKey(id) {
    if (!this._pkDir) return;
    this._pkPending.add(String(id));
    if (this._pkTimer) clearTimeout(this._pkTimer);
    this._pkTimer = setTimeout(() => {
      this._pkTimer = null;
      this._flushPreKeysAsync();
    }, DEBOUNCE_MS);
  }

  _flushPreKeysAsync() {
    if (!this._pkDir || this._pkWriting || !this._pkPending.size) return;
    try { fs.mkdirSync(this._pkDir, { recursive: true }); } catch (_) { return; }

    this._pkWriting = true;
    const ids = [...this._pkPending];
    this._pkPending.clear();

    let next = 0, active = 0, done = false;
    const pump = () => {
      while (active < PRE_KEY_WRITE_CONCURRENCY && next < ids.length) {
        active++;
        this._writePreKeyAsync(ids[next++], () => { active--; pump(); });
      }
      if (!active && next >= ids.length && !done) {
        done = true;
        this._pkWriting = false;
        // Something came due while this batch was running — and cleared the
        // debounce that would have picked it up, since _savePreKey only arms a
        // timer. Arm one now.
        if (this._pkPending.size) this._savePreKey([...this._pkPending][0]);
      }
    };
    pump();
  }

  _writePreKeyAsync(id, cb) {
    if (!this._pkDir) return cb();
    const file  = this._preKeyFile(id);
    const entry = this._preKeys[id];
    if (!entry) return fs.unlink(file, () => cb());

    let data;
    try { data = _encodePreKeyFile(entry); } catch (_) { return cb(); }
    fs.writeFile(file, data, 'utf8', () => {
      // Consumed while the write was in flight. A key that has been used is one
      // the account must not offer again, so take it back off the disk rather
      // than leave the write that overtook the unlink standing.
      if (!this._preKeys[id]) return fs.unlink(file, () => cb());
      cb();
    });
  }

  _flushPreKeysSync() {
    if (!this._pkDir || !this._pkPending.size) return;
    if (this._pkTimer) { clearTimeout(this._pkTimer); this._pkTimer = null; }

    const ids = [...this._pkPending];
    this._pkPending.clear();
    try { fs.mkdirSync(this._pkDir, { recursive: true }); } catch (_) { return; }

    for (const id of ids) {
      const file  = this._preKeyFile(id);
      const entry = this._preKeys[id];
      try {
        if (entry) fs.writeFileSync(file, _encodePreKeyFile(entry), 'utf8');
        else       fs.unlinkSync(file);
      } catch (_) {}
    }
  }

  // Where a write assembles the file before it becomes the file. The sync and
  // async writers get separate names so the one can never find the other's
  // half-written temp file under it.
  _tmpPath(sync) {
    return this._filePath + (sync ? '.stmp' : '.atmp');
  }

  // A rename replaces the file, so the one that lands carries the temp file's
  // permissions and not the old file's.
  _modeOf(file) {
    try { return fs.statSync(file).mode & 0o777; } catch (_) { return null; }
  }

  // Immediate synchronous flush (process exit, and detach())
  _flushSync() {
    // Pre-keys have their own dirty set — a pool that changed while the
    // snapshot did not still has files owed to it.
    this._flushPreKeysSync();
    if (!this._dirty || !this._filePath) return;
    if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; }
    const rev  = this._rev;
    const file = this._filePath;
    const tmp  = this._tmpPath(true);
    try {
      const dir  = path.dirname(file);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const mode = this._modeOf(file);
      fs.writeFileSync(tmp, this._snapshot(), mode !== null
        ? { encoding: 'utf8', mode } : 'utf8');
      if (mode !== null) fs.chmodSync(tmp, mode);
      fs.renameSync(tmp, file);
      // Take the async writer's temp file away from it.
      try { fs.unlinkSync(this._tmpPath(false)); } catch (_) {}
      // Nothing ran between the snapshot and the rename — this is synchronous —
      // so the file now holds exactly this revision and there is nothing left
      // to write.
      this._writtenRev = rev;
      this._dirty      = false;
    } catch (_) {
      try { fs.unlinkSync(tmp); } catch (_) {}
    }
  }

  // Schedule an async (non-blocking) write after DEBOUNCE_MS inactivity.
  // Called on every in-memory mutation — replaces the old synchronous _save().
  _save() {
    this._dirty = true;
    this._rev++;
    if (!this._filePath) return;
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._writeAsync();
    }, DEBOUNCE_MS);
  }

  // The debounced write itself: temp file, then rename into place, and only if
  // nothing newer reached the disk in the meantime.
  _writeAsync() {
    if (!this._filePath || !this._dirty) return;
    // Fold a write that comes due mid-write into the one already running
    // rather than starting a second one over the same temp file.
    if (this._writing) { this._writeAgain = true; return; }

    // The revision this write is a snapshot of, and the path it is for. Both
    // are read once, here: by the time the callbacks run either may have moved
    // on, and that is exactly what they have to notice.
    const rev  = this._rev;
    const file = this._filePath;
    const tmp  = this._tmpPath(false);

    let data, mode;
    try {
      const dir = path.dirname(file);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      mode = this._modeOf(file);
      data = this._snapshot();
    } catch (_) { return; }

    this._writing    = true;
    this._writeAgain = false;

    const finish = () => {
      this._writing = false;
      // A write came due while this one was running and was folded into it.
      // Every other mutation armed its own debounce timer, which is still
      // pending and will write what is current.
      if (this._writeAgain && this._dirty && this._filePath) this._writeAsync();
    };
    const abandon = () => { fs.unlink(tmp, () => {}); finish(); };

    // Create the temp file already tight rather than widening the window in
    // which a store full of private keys sits at the umask default.
    fs.writeFile(tmp, data, mode !== null ? { encoding: 'utf8', mode } : 'utf8', (err) => {
      if (err) return abandon();
      // detach() let the file go, or a synchronous flush wrote newer state
      // while this one was running. Renaming now would put an older snapshot
      // back and take every session written since with it.
      if (file !== this._filePath || rev <= this._writtenRev) return abandon();
      if (mode !== null) { try { fs.chmodSync(tmp, mode); } catch (_) {} }
      fs.rename(tmp, file, (renameErr) => {
        if (renameErr) return abandon();
        // Never walk it backwards: a synchronous flush can land — and record a
        // higher revision — between the check above and this callback.
        if (rev > this._writtenRev) this._writtenRev = rev;
        // Only clear the flag when nothing changed while the write was running.
        if (this._rev === rev) this._dirty = false;
        finish();
      });
    });
  }

  // ─── Identity / registration ─────────────────────────────────────────────

  async getOurIdentity() {
    return this._identityKeyPair;
  }

  async getIdentityKeyPair() {
    return this._identityKeyPair;
  }

  async getLocalRegistrationId() {
    return this._registrationId;
  }

  async getOurRegistrationId() {
    return this._registrationId;
  }

  async isTrustedIdentity(identifier, identityKey) {
    const stored = this._identities[identifier];
    if (!stored) return true;
    return stored === identityKey.toString('base64');
  }

  async saveIdentity(identifier, identityKey) {
    const existing = this._identities[identifier];
    const keyStr   = identityKey.toString('base64');
    const changed  = existing !== undefined && existing !== keyStr;
    this._identities[identifier] = keyStr;
    this._save();
    return changed;
  }

  async loadIdentityKey(identifier) {
    const stored = this._identities[identifier];
    if (!stored) return null;
    return Buffer.from(stored, 'base64');
  }

  // ─── Sessions ─────────────────────────────────────────────────────────────

  // A session crosses this boundary as the stored row itself — the JSON object
  // that is written to the .signal.json file, in the same shape it has always
  // had there. The protocol reads and returns that shape directly.
  async loadSession(encodedAddress) {
    const data = this._sessions[encodedAddress];
    if (!data) return undefined;
    return typeof data === 'string' ? JSON.parse(data) : data;
  }

  async storeSession(encodedAddress, record) {
    // A row from an older caller may still be an object with serialize().
    this._sessions[encodedAddress] =
      record && typeof record.serialize === 'function' ? record.serialize() : record;
    this._save();
  }

  async deleteSession(encodedAddress) {
    delete this._sessions[encodedAddress];
    this._save();
  }

  /**
   * Move every session and identity filed under a phone number's devices
   * ("<pn>.<device>") to the same devices of its LID ("<lid>.<device>"),
   * then drop the phone-number rows.
   *
   * Nothing the LID already holds is lost. When both addresses hold a session
   * for a device, the two records are merged: the LID's states are kept as
   * they are, and the phone number's join them as previous states (closed
   * when the LID already has an open one), so a message on either chain still
   * decrypts and a repeated prekey message still finds its base key. A record
   * that cannot be merged leaves the LID's in place. An identity the LID
   * already holds is kept.
   *
   * @returns {{ sessions: number, identities: number }}
   */
  migratePnToLid(pnUser, lidUser) {
    const pn = String(pnUser), lid = String(lidUser);
    const moved = { sessions: 0, identities: 0 };
    if (!pn || !lid || pn === lid) return moved;
    const prefix = pn + '.';
    const move = (table, counter, combine) => {
      for (const key of Object.keys(table)) {
        if (!key.startsWith(prefix) || !/^\d+$/.test(key.slice(prefix.length))) continue;
        const target = lid + '.' + key.slice(prefix.length);
        table[target] = table[target] === undefined || table[target] === null
          ? table[key]
          : combine(table[target], table[key]);
        delete table[key];
        if (this._openSessionMemo) {
          this._openSessionMemo.delete(key);
          this._openSessionMemo.delete(target);
        }
        moved[counter]++;
      }
    };
    move(this._sessions, 'sessions', mergeSessionRows);
    move(this._identities, 'identities', kept => kept);
    if (moved.sessions || moved.identities) this._save();
    return moved;
  }

  /**
   * Drop every session and identity kept for a user's devices ("<user>.<n>").
   * @returns {number} how many rows went
   */
  deleteAllForUser(user) {
    const prefix = String(user || '') + '.';
    if (prefix === '.') return 0;
    let n = 0;
    for (const table of [this._sessions, this._identities]) {
      for (const key of Object.keys(table)) {
        if (!key.startsWith(prefix) || !/^\d+$/.test(key.slice(prefix.length))) continue;
        delete table[key];
        if (this._openSessionMemo) this._openSessionMemo.delete(key);
        n++;
      }
    }
    if (n) this._save();
    return n;
  }

  // True only when the stored record still has an OPEN session — i.e. one we
  // can actually encrypt with.
  hasSession(encodedAddress) {
    if (!this._openSessionMemo) this._openSessionMemo = new Map();
    const data = this._sessions[encodedAddress];
    if (!data) {
      this._openSessionMemo.delete(encodedAddress);
      return false;
    }
    const memo = this._openSessionMemo.get(encodedAddress);
    if (memo && memo.value === data) return memo.open;

    let open = false;
    try {
      const obj = typeof data === 'string' ? JSON.parse(data) : data;
      open = hasOpenSession(obj);
    } catch (_) {
      open = false;
    }
    this._openSessionMemo.set(encodedAddress, { value: data, open });
    return open;
  }

  // ─── PreKeys ──────────────────────────────────────────────────────────────

  async loadPreKey(keyId) {
    const data = this._preKeys[String(keyId)];
    if (!data) return undefined;
    return {
      pubKey:  Buffer.from(data.pubKey,  'base64'),
      privKey: Buffer.from(data.privKey, 'base64')
    };
  }

  async storePreKey(keyId, keyPair) {
    const id = String(keyId);
    this._preKeys[id] = {
      pubKey:  Buffer.from(keyPair.pubKey).toString('base64'),
      privKey: Buffer.from(keyPair.privKey).toString('base64')
    };
    this._savePreKey(id);
    // Storing an id spends it, whether it was generated here or restored from
    // somewhere else.
    this.setNextPreKeyId(Number(keyId) + 1);
  }

  async removePreKey(keyId) {
    delete this._preKeys[String(keyId)];
    this._savePreKey(keyId);
  }

  // ─── Signed PreKeys ───────────────────────────────────────────────────────

  async loadSignedPreKey(keyId) {
    const data = this._signedPreKeys[String(keyId)];
    if (!data) return undefined;
    return {
      pubKey:  Buffer.from(data.pubKey,  'base64'),
      privKey: Buffer.from(data.privKey, 'base64')
    };
  }

  async storeSignedPreKey(keyId, keyPair) {
    this._signedPreKeys[String(keyId)] = {
      pubKey:  Buffer.from(keyPair.pubKey).toString('base64'),
      privKey: Buffer.from(keyPair.privKey).toString('base64')
    };
    this._save();
  }

  async removeSignedPreKey(keyId) {
    delete this._signedPreKeys[String(keyId)];
    this._save();
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  preKeyCount() {
    return Object.keys(this._preKeys).length;
  }

  /** Whether this id is still in the pool — i.e. nobody has spent it yet. */
  hasPreKey(keyId) {
    return Object.prototype.hasOwnProperty.call(this._preKeys, String(keyId));
  }

  /** The id the next generated pre-key takes. Never goes backwards. */
  nextPreKeyId() {
    return this._nextPreKeyId;
  }

  setNextPreKeyId(id) {
    const n = Number(id);
    if (!Number.isFinite(n) || n <= this._nextPreKeyId) return;
    this._nextPreKeyId = Math.floor(n);
    if (this._firstUnuploadedPreKeyId > this._nextPreKeyId) {
      this._firstUnuploadedPreKeyId = this._nextPreKeyId;
    }
    this._save();
  }

  /** The lowest id the server has not been sent. Never goes backwards. */
  firstUnuploadedPreKeyId() {
    return this._firstUnuploadedPreKeyId;
  }

  setFirstUnuploadedPreKeyId(id) {
    const n = Number(id);
    if (!Number.isFinite(n) || n <= this._firstUnuploadedPreKeyId) return;
    this._firstUnuploadedPreKeyId = Math.min(Math.floor(n), this._nextPreKeyId);
    this._save();
  }
}

module.exports = { SignalStore };
