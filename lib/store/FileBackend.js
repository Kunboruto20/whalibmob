'use strict';

// The session on disk, as JSON files — what whalibmob has always done.

const { Boom } = require('@hapi/boom');
const fs   = require('fs');
const path = require('path');

const { preKeyId } = require('./Backend');

// key → the part of the file name that follows the number (and the .web that
// marks the companion half). These are the names in SessionPaths.SESSION_SUFFIXES;
// the two lists describe the same files and have to stay in step.
const KEY_SUFFIX = Object.freeze({
  'auth':                '.json',
  'signal':              '.signal.json',
  'sender-key':          '.sk.json',
  'tc-token':            '.tctoken.json',
  'message-secrets':     '.msgsecret.json',
  'device-cache':        '.device-cache.json',
  'lid-mapping':         '.lid-mapping.json',
  'lid-reverse-mapping': '.lid-reverse-mapping.json',
  'history':             '.history.json',
  'messages':            '.messages.json',
  'app-state':           '.appState.json',
  'app-state-keys':      '.appStateKeys.json',
  'ab-props':            '.abProps.json',
  'broadcast-lists':     '.broadcasts.json',
  'primary-messages-log':   '.primary-messages.log',
  'primary-messages':       '.primary-messages.json',
  'primary-messages-write-failed': '.primary-messages.write-failed',
  'primary-history-outbox': '.primary-history-outbox.json',
  'primary-linking':        '.primary-linking.json'
});

// The one-time pre-keys are a file each, named by id.
const PRE_KEY_INFIX = '.pre-key-';

function _escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

class FileBackend {
  /**
   * @param {object} opts
   * @param {string} opts.dir    the directory this session's files live in
   * @param {string} opts.phone  the number, digits only
   * @param {boolean} [opts.web] the companion half rather than the mobile one
   */
  constructor(opts) {
    if (!opts || !opts.dir) throw new TypeError('FileBackend: dir is required');
    if (!opts.phone)        throw new TypeError('FileBackend: phone is required');

    this.dir   = String(opts.dir);
    this.phone = String(opts.phone).replace(/\D/g, '');
    this.web   = !!opts.web;

    if (!this.phone) throw new TypeError('FileBackend: phone must contain digits');

    // <phone> for the mobile half, <phone>.web for the companion.
    this._stem = this.phone + (this.web ? '.web' : '');
  }

  /** The file a key is kept in. Absolute, whether or not it exists. */
  fileFor(key) {
    const id = preKeyId(key);
    if (id !== null) {
      return path.join(this.dir, this._stem + PRE_KEY_INFIX + id + '.json');
    }
    const suffix = KEY_SUFFIX[key];
    if (!suffix) throw new Boom('FileBackend: unknown key ' + JSON.stringify(key), { statusCode: 400 });
    return path.join(this.dir, this._stem + suffix);
  }

  read(key) {
    let raw;
    try {
      raw = fs.readFileSync(this.fileFor(key), 'utf8');
    } catch (err) {
      // A key that was never written reads as absent, the way a fresh session
      // reads.
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) return null;
      throw err;
    }
    return raw;
  }

  write(key, value) {
    if (typeof value !== 'string') {
      throw new TypeError('FileBackend: value must be a string, got ' + typeof value);
    }
    const file = this.fileFor(key);
    const dir  = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    // Rename is atomic within a filesystem, so a reader sees either the whole
    // old file or the whole new one and never the half-written middle.
    const tmp = file + '.tmp-' + process.pid + '-' + Date.now().toString(36);
    try {
      fs.writeFileSync(tmp, value, 'utf8');
      fs.renameSync(tmp, file);
    } catch (err) {
      try { fs.unlinkSync(tmp); } catch (_) {}
      throw err;
    }
  }

  remove(key) {
    try {
      fs.unlinkSync(this.fileFor(key));
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) return;
      throw err;
    }
  }

  list(prefix) {
    const want = prefix == null ? '' : String(prefix);

    let entries;
    try {
      entries = fs.readdirSync(this.dir);
    } catch (_) {
      return [];   // no directory yet is no keys, not an error
    }

    const found = [];

    // The pre-keys, by name.
    const preKeyRe = new RegExp(
      '^' + _escapeRe(this._stem + PRE_KEY_INFIX) + '(\\d+)\\.json$');

    for (const name of entries) {
      const m = preKeyRe.exec(name);
      if (!m) continue;
      const key = 'pre-key/' + Number(m[1]);
      if (key.startsWith(want)) found.push(key);
    }

    // The named keys. Read off the file names rather than statted one by one,
    // so a directory of 812 pre-keys is still one readdir.
    const present = new Set(entries);
    for (const key of Object.keys(KEY_SUFFIX)) {
      if (!key.startsWith(want)) continue;
      if (present.has(this._stem + KEY_SUFFIX[key])) found.push(key);
    }

    return found.sort();
  }
}

// The name table hangs off the class rather than travelling as a second export:
// anything that needs it — a tool migrating a session between backends, say —
// has the class already, and a loose export of the same object would be one more
// thing to keep reachable from the package for no gain.
FileBackend.KEY_SUFFIX    = KEY_SUFFIX;
FileBackend.PRE_KEY_INFIX = PRE_KEY_INFIX;

module.exports = { FileBackend };
