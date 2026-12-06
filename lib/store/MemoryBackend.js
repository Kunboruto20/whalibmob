'use strict';

// A session that is never written down.

const { Boom } = require('@hapi/boom');
const { isValidKey } = require('./Backend');

class MemoryBackend {
  constructor() {
    this._data = new Map();
  }

  read(key) {
    this._assertKey(key);
    const v = this._data.get(key);
    return v === undefined ? null : v;
  }

  write(key, value) {
    this._assertKey(key);
    if (typeof value !== 'string') {
      throw new TypeError('MemoryBackend: value must be a string, got ' + typeof value);
    }
    this._data.set(key, value);
  }

  remove(key) {
    this._assertKey(key);
    this._data.delete(key);
  }

  list(prefix) {
    const want = prefix == null ? '' : String(prefix);
    return [...this._data.keys()].filter(k => k.startsWith(want)).sort();
  }

  /** How many keys are held. Not part of the contract — for tests. */
  get size() {
    return this._data.size;
  }

  /** Drop everything. Not part of the contract — for tests. */
  clear() {
    this._data.clear();
  }

  // The file backend rejects a key it has no file name for, so this one has to
  // reject it too — otherwise a typo passes in tests and fails in production,
  // which is the one failure a second implementation exists to catch.
  _assertKey(key) {
    if (!isValidKey(key)) {
      throw new Boom('MemoryBackend: unknown key ' + JSON.stringify(key), { statusCode: 400 });
    }
  }
}

module.exports = { MemoryBackend };
