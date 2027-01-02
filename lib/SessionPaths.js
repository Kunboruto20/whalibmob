'use strict';

// Where a session's files live.

const fs   = require('fs');
const path = require('path');
const os   = require('os');

// The file every session has, in either layout, and the one whose presence
// decides which layout a number is on.
const STORE_SUFFIX     = '.json';
const WEB_STORE_SUFFIX = '.web.json';

// Every per-number file whalibmob writes.
const SESSION_SUFFIXES = [
  '.json',
  '.signal.json',
  '.sk.json',
  '.tctoken.json',
  '.msgsecret.json',
  '.device-cache.json',
  '.lid-mapping.json',
  '.lid-reverse-mapping.json',
  '.history.json',
  '.messages.json',
  '.appState.json',
  '.appStateKeys.json',
  '.abProps.json',
  '.broadcasts.json',
  // The primary side: the message store (a journal, its compacted snapshot, and
  // the empty marker it leaves while a stretch of writes the disk refused is
  // not written down yet — its mtime says since when, and a rename keeps it),
  // the history-sync outbox, and the link journal.
  '.primary-messages.log',
  '.primary-messages.json',
  '.primary-messages.write-failed',
  '.primary-history-outbox.json',
  '.primary-linking.json',
  // The companion (pairing-code) half of the same number.
  '.web.json',
  '.web.signal.json',
  '.web.sk.json',
  '.web.tctoken.json',
  '.web.msgsecret.json',
  '.web.device-cache.json',
  '.web.lid-mapping.json',
  '.web.lid-reverse-mapping.json',
  '.web.history.json',
  '.web.messages.json',
  '.web.appState.json',
  '.web.appStateKeys.json',
  '.web.abProps.json',
  '.web.broadcasts.json',
  '.web.primary-messages.log',
  '.web.primary-messages.json',
  '.web.primary-messages.write-failed',
  '.web.primary-history-outbox.json',
  '.web.primary-linking.json'
];

// The files in the list above that are tied to the number itself and so must
// not be renamed when a session is re-filed under a different number
// (Client.adoptCanonicalNumber).
const PHONE_BOUND_SUFFIXES = Object.freeze([
  '.primary-linking.json',
  '.web.primary-linking.json'
]);

// The one-time pre-keys are the exception to the list above.
const PRE_KEY_FILE_RE = (phone) =>
  new RegExp('^' + String(phone).replace(/\D/g, '') + '(\\.web)?\\.pre-key-\\d+\\.json$');

/** Every pre-key file a number owns in a directory, by name. */
function preKeyFilesFor(dir, phone) {
  const re = PRE_KEY_FILE_RE(phone);
  let entries;
  try { entries = fs.readdirSync(dir); } catch (_) { return []; }
  return entries.filter(name => re.test(name));
}

// What a companion agreed with the account while it was linked: keys, sessions
// and app state. None of it means anything once the link is gone. Its history,
// messages and number mappings are not in here, nor is anything of a number
// registered in the same folder.
const LINK_STATE_SUFFIXES = Object.freeze([
  '.web.signal.json', '.web.sk.json', '.web.appState.json', '.web.appStateKeys.json', '.web.device-cache.json'
]);

/** The files of a companion's link, by name. */
function linkStateFilesFor(dir, phone) {
  const own = String(phone).replace(/\D/g, '');
  return LINK_STATE_SUFFIXES.map(suffix => own + suffix).filter(name => fs.existsSync(path.join(dir, name)))
    .concat(preKeyFilesFor(dir, own).filter(name => name.startsWith(own + '.web.pre-key-')));
}

// Files that belong to the installation rather than to any number, and stay at
// the top of the base directory.
const SHARED_FILES = [
  'android-apk-material.json',
  'android-apk-material-business.json'
];

function defaultBaseDir() {
  return process.env.WA_SESSION_DIR || path.join(os.homedir(), '.waSession');
}

function _isDir(p) {
  try { return fs.statSync(p).isDirectory(); } catch (_) { return false; }
}

function _exists(p) {
  try { fs.accessSync(p); return true; } catch (_) { return false; }
}

/**
 * Whether this number's files sit loose in the base directory rather than in
 * one of its own.
 */
function isLegacyLayout(baseDir, phone) {
  phone = String(phone).replace(/\D/g, '');
  if (_exists(path.join(baseDir, phone, phone + STORE_SUFFIX)) ||
      _exists(path.join(baseDir, phone, phone + WEB_STORE_SUFFIX))) {
    return false;
  }
  return _exists(path.join(baseDir, phone + STORE_SUFFIX)) ||
         _exists(path.join(baseDir, phone + WEB_STORE_SUFFIX));
}

/**
 * The directory a number's files belong in.
 *
 * @param {string} baseDir  the authentication folder
 * @param {string} phone    digits
 * @param {object} [opts]   { create } to make the directory if it is missing
 */
function sessionDirFor(baseDir, phone, opts) {
  phone = String(phone).replace(/\D/g, '');
  if (isLegacyLayout(baseDir, phone)) return baseDir;

  const dir = path.join(baseDir, phone);
  if (opts && opts.create) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** The store file for a number, wherever it lives. */
function storeFileFor(baseDir, phone) {
  phone = String(phone).replace(/\D/g, '');
  return path.join(sessionDirFor(baseDir, phone), phone + STORE_SUFFIX);
}

/** The companion store file for a number, wherever it lives. */
function webStoreFileFor(baseDir, phone) {
  phone = String(phone).replace(/\D/g, '');
  return path.join(sessionDirFor(baseDir, phone), phone + WEB_STORE_SUFFIX);
}

/**
 * Every number the base directory holds, in either layout.
 *
 * @returns {Array<{phone, dir, storeFile, webStoreFile, legacy, hasMobile, hasWeb}>}
 */
function listSessions(baseDir) {
  let entries;
  try { entries = fs.readdirSync(baseDir); } catch (_) { return []; }

  const found = new Map();

  const note = (phone, dir, legacy) => {
    if (!found.has(phone)) {
      found.set(phone, {
        phone,
        dir,
        storeFile:    path.join(dir, phone + STORE_SUFFIX),
        webStoreFile: path.join(dir, phone + WEB_STORE_SUFFIX),
        legacy,
        hasMobile: _exists(path.join(dir, phone + STORE_SUFFIX)),
        hasWeb:    _exists(path.join(dir, phone + WEB_STORE_SUFFIX))
      });
    }
  };

  // A directory named after a number, holding that number's store.
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    const dir = path.join(baseDir, entry);
    if (!_isDir(dir)) continue;
    if (_exists(path.join(dir, entry + STORE_SUFFIX)) ||
        _exists(path.join(dir, entry + WEB_STORE_SUFFIX))) {
      note(entry, dir, false);
    }
  }

  // Loose files from the old layout, for numbers not already found above.
  for (const entry of entries) {
    const m = /^(\d+)(\.web)?\.json$/.exec(entry);
    if (!m) continue;
    note(m[1], baseDir, true);
  }

  return [...found.values()].sort((a, b) => a.phone.localeCompare(b.phone));
}

/**
 * Move a number out of the old flat layout into a directory of its own.
 *
 * @returns {{phone, from, to, moved: string[], skipped: string[]}}
 */
function migrateSession(baseDir, phone) {
  phone = String(phone).replace(/\D/g, '');
  const to = path.join(baseDir, phone);

  const moved = [], skipped = [];
  fs.mkdirSync(to, { recursive: true });

  for (const suffix of SESSION_SUFFIXES) {
    const from = path.join(baseDir, phone + suffix);
    if (!_exists(from)) continue;
    const dest = path.join(to, phone + suffix);
    if (_exists(dest)) { skipped.push(phone + suffix); continue; }
    fs.renameSync(from, dest);
    moved.push(phone + suffix);
  }

  for (const name of preKeyFilesFor(baseDir, phone)) {
    const dest = path.join(to, name);
    if (_exists(dest)) { skipped.push(name); continue; }
    fs.renameSync(path.join(baseDir, name), dest);
    moved.push(name);
  }

  return { phone, from: baseDir, to, moved, skipped };
}

module.exports = {
  defaultBaseDir,
  isLegacyLayout,
  sessionDirFor,
  storeFileFor,
  webStoreFileFor,
  listSessions,
  migrateSession,
  preKeyFilesFor,
  linkStateFilesFor,
  SESSION_SUFFIXES,
  PHONE_BOUND_SUFFIXES,
  SHARED_FILES
};
