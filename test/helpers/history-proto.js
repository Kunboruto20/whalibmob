'use strict';

// The independent reader for history-sync bytes.

const path     = require('node:path');
const protobuf = require('protobufjs');

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'history-sync.proto');

let root = null;

function type(name) {
  if (root === null) root = protobuf.loadSync(FIXTURE);
  return root.lookupType('watest.' + name);
}

module.exports = { type };
