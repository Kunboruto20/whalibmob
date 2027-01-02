'use strict';

const { Boom } = require('@hapi/boom');

// Where a session's state is kept.

/**
 * @typedef {object} StorageBackend
 * @property {(key: string) => (string|null)} read
 * @property {(key: string, value: string) => void} write
 * @property {(key: string) => void} remove
 * @property {(prefix?: string) => string[]} list
 */

/** Every key that is a fixed name rather than one generated per record. */
const KEYS = Object.freeze([
  'auth',
  'signal',
  'sender-key',
  'tc-token',
  'message-secrets',
  'device-cache',
  'lid-mapping',
  'lid-reverse-mapping',
  'history',
  'messages',
  'app-state',
  'app-state-keys',
  'ab-props',
  'broadcast-lists',
  'primary-messages-log',
  'primary-messages',
  'primary-messages-write-failed',
  'primary-history-outbox',
  'primary-linking'
]);

/** The prefix the per-record pre-key keys are built on. */
const PRE_KEY_PREFIX = 'pre-key/';

/** The key one pre-key id is stored under. */
function preKeyKey(id) {
  const n = Number(id);
  if (!Number.isInteger(n) || n < 0) {
    throw new Boom('preKeyKey: id must be a non-negative integer, got ' + id, { statusCode: 400 });
  }
  return PRE_KEY_PREFIX + n;
}

/** The id back out of a pre-key key, or null when the key is not one. */
function preKeyId(key) {
  if (typeof key !== 'string' || !key.startsWith(PRE_KEY_PREFIX)) return null;
  const rest = key.slice(PRE_KEY_PREFIX.length);
  if (!/^\d+$/.test(rest)) return null;
  return Number(rest);
}

/** Whether a string is a key any backend is required to accept. */
function isValidKey(key) {
  if (typeof key !== 'string' || key.length === 0) return false;
  return KEYS.includes(key) || preKeyId(key) !== null;
}

/** Throw unless `backend` implements the contract. */
function assertBackend(backend, what) {
  const label = what || 'backend';
  if (!backend || typeof backend !== 'object') {
    throw new TypeError(label + ' must be an object implementing the storage contract');
  }
  for (const method of ['read', 'write', 'remove', 'list']) {
    if (typeof backend[method] !== 'function') {
      throw new TypeError(label + ' is missing ' + method + '()');
    }
  }
  return backend;
}

module.exports = {
  KEYS,
  PRE_KEY_PREFIX,
  preKeyKey,
  preKeyId,
  isValidKey,
  assertBackend
};
