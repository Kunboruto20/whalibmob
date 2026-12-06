'use strict';

// Moving a session from one backend to another.

const { Boom } = require('@hapi/boom');
const { assertBackend } = require('./Backend');

/**
 * Copy every key from one backend to another.
 *
 * @param {object} from  the backend to read from
 * @param {object} to    the backend to write to
 * @param {object} [opts]
 * @param {boolean} [opts.overwrite]  replace keys the destination already has
 * @returns {{copied: string[], skipped: string[], bytes: number}}
 */
function copySession(from, to, opts) {
  assertBackend(from, 'source backend');
  assertBackend(to, 'destination backend');
  if (from === to) throw new Boom('copySession: source and destination are the same backend', { statusCode: 400 });

  const overwrite = !!(opts && opts.overwrite);
  const copied = [], skipped = [];
  let bytes = 0;

  for (const key of from.list()) {
    if (!overwrite && to.read(key) !== null) { skipped.push(key); continue; }

    const value = from.read(key);
    // A key that list() named and read() will not return has gone since the
    // listing — a pre-key consumed by a message arriving mid-copy. It is not
    // an error and it is not ours to invent a value for.
    if (value === null) { skipped.push(key); continue; }

    to.write(key, value);
    bytes += Buffer.byteLength(value, 'utf8');
    copied.push(key);
  }

  return { copied: copied.sort(), skipped: skipped.sort(), bytes };
}

/**
 * Check that two backends hold the same state, key for key.
 *
 * @returns {{ok: boolean, missing: string[], differing: string[], extra: string[]}}
 */
function compareSessions(a, b) {
  assertBackend(a, 'first backend');
  assertBackend(b, 'second backend');

  const aKeys = new Set(a.list());
  const bKeys = new Set(b.list());
  const missing = [], differing = [], extra = [];

  for (const key of aKeys) {
    if (!bKeys.has(key)) { missing.push(key); continue; }
    if (a.read(key) !== b.read(key)) differing.push(key);
  }
  for (const key of bKeys) if (!aKeys.has(key)) extra.push(key);

  return {
    ok: missing.length === 0 && differing.length === 0 && extra.length === 0,
    missing: missing.sort(),
    differing: differing.sort(),
    extra: extra.sort()
  };
}

module.exports = { copySession, compareSessions };
