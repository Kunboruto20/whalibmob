'use strict';

const fs     = require('fs');
const crypto = require('crypto');

// Where a rename is not allowed (a file mounted on its own, a directory that
// takes no new files), writing in place is all that is left.
const IN_PLACE = new Set(['EACCES', 'EPERM', 'EROFS', 'EBUSY', 'EXDEV']);

/**
 * Write a file whole or not at all: into a temporary file beside it, then over
 * it. A disk that fills up half way leaves the old content where it was.
 *
 * @param {string} file
 * @param {string|Buffer} data
 * @param {object} [opts]  { sync: false } skips the flush to the disk
 */
function writeFileAtomic(file, data, opts) {
  let target = file, mode;
  try { target = fs.realpathSync(file); mode = fs.statSync(target).mode & 0o777; } catch (_) { /* new file */ }
  const tmp = target + '.tmp-' + crypto.randomBytes(6).toString('hex');
  try {
    const fd = fs.openSync(tmp, 'wx', mode === undefined ? 0o666 : mode);
    try {
      fs.writeFileSync(fd, data);
      if (!opts || opts.sync !== false) fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, target);
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    if (!IN_PLACE.has(err && err.code)) throw err;
    fs.writeFileSync(target, data);
  }
}

module.exports = { writeFileAtomic };
