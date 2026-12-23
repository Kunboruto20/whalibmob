#!/usr/bin/env node
'use strict';
// Asks the server which part of the login it objects to.

const path = require('path');
const os   = require('os');
const fs   = require('fs');

const LIB = path.join(__dirname, '..', 'lib');
const { loadStore }           = require(path.join(LIB, 'Store.js'));
const { NoiseSocket, buildLoginPayload } = require(path.join(LIB, 'noise.js'));
const { platformForOs }       = require(path.join(LIB, 'constants.js'));
const { sessionDirFor }       = require(path.join(LIB, 'SessionPaths.js'));

// Keep the whole <failure> node, not just the reason the library keeps.
const BinaryNode = require(path.join(LIB, 'BinaryNode.js'));
const decodeNode = BinaryNode.decodeNode;
let lastNode = null;
BinaryNode.decodeNode = function () {
  lastNode = decodeNode.apply(this, arguments);
  return lastNode;
};

const args    = process.argv.slice(2);
const phone   = String(args[0] || '').replace(/\D/g, '');
const sessArg = args.indexOf('--session');
// The same folder the CLI uses: --session, WA_SESSION_DIR, the one it remembers,
// then ~/.waSession. Either the base folder or the number's own will do.
function rememberedDir() {
  try { return JSON.parse(fs.readFileSync(path.join(os.homedir(), '.whalibmob.json'), 'utf8')).sessionDir; }
  catch (_) { return null; }
}
const baseDir = (sessArg !== -1 && args[sessArg + 1]) || process.env.WA_SESSION_DIR || rememberedDir() ||
  path.join(os.homedir(), '.waSession');

if (!phone) {
  console.error('usage: node tools/diagnose-405.js <phone> [--session <dir>]');
  process.exit(2);
}

const file  = [baseDir, sessionDirFor(baseDir, phone)].map(d => path.join(d, phone + '.json'))
  .find(f => fs.existsSync(f));
const store = file && loadStore(file);
if (!store) {
  console.error('no session for ' + phone + ' in ' + baseDir);
  process.exit(2);
}

const device = store.device || {};
const isAndroid = String(device.os).toLowerCase() === 'android';

// The payload a connect builds, from a copy of the session with one thing
// changed, so a row that behaves differently from the first one names the
// field responsible.
function payloadFor(over) {
  over = over || {};
  const s = Object.assign({}, store, { device: Object.assign({}, device) });
  if (over.noCarrier) { s.simMcc = '000'; s.simMnc = '000'; }
  if (over.noLocale)  { s.lg = 'en'; s.lc = 'US'; }
  if (over.noBuild)   { s.device.osBuildNumber = null; s.device.osBuildIncremental = null; }
  if (over.useModelId) { s.device.model = device.modelId; if (device.codename) s.device.codename = device.modelId; }
  if (over.flipPhoneId) {
    const id = isAndroid ? store.fdid.toUpperCase() : store.fdid.toLowerCase();
    s.fdid = { toUpperCase: () => id, toLowerCase: () => id };
  }
  if (over.os) s.device.os = over.os;
  return buildLoginPayload(s, process.env.WA_VERSION || store.version, false);
}

function attempt(over) {
  return new Promise(resolve => {
    lastNode = null;
    const sock = new NoiseSocket(store,
      Object.keys(over).length ? { buildPayload: () => payloadFor(over) } : {});
    let settled = false;
    const finish = (verdict) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { sock.close(); } catch (_) {}
      const attrs = lastNode && lastNode.description === 'failure' && lastNode.attrs;
      resolve(verdict + (attrs ? '   ' + JSON.stringify(attrs) : ''));
    };
    const timer = setTimeout(() => finish('timeout'), 30000);
    sock.on('open',  () => finish('ok — LOGIN ACCEPTED'));
    sock.on('error', e  => finish(e.code ? String(e.code) : e.message));
    sock.connect().catch(() => {});
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// One variable at a time, starting from what this library actually sends.
const ROWS = [
  ['what this library sends',        {}],
  ['  without the carrier (000/000)',{ noCarrier: true }],
  ['  without the locale (en/US)',   { noLocale: true }],
  ['  without osBuildNumber',        { noBuild: true }],
  ['  model id as the device',       { useModelId: true }],
  ['  phoneId in the other case',    { flipPhoneId: true }],
  ['  none of the above',            { noCarrier: true, noLocale: true, noBuild: true }],
  isAndroid ? ['announced as iOS', { os: 'ios' }] : ['announced as Android', { os: 'android' }]
];

// --dry-run builds every row's payload and prints its size without opening a
// socket, so the tool itself can be checked without talking to the server.
if (args.includes('--dry-run')) {
  console.log('session   +' + store.phoneNumber + '   (dry run — nothing is sent)\n');
  for (const [label, over] of ROWS) {
    console.log(label.padEnd(34) + payloadFor(over).length + ' bytes');
  }
  process.exit(0);
}

(async () => {
  console.log('session   +' + store.phoneNumber);
  console.log('platform  ' + (isAndroid ? 'android' : 'ios') + '  (' + platformForOs(device.os) + ')');
  console.log('version   ' + store.version);
  console.log('device    ' + device.manufacturer + ' / ' + device.model + ' / ' + device.modelId);
  console.log('build     ' + (device.osBuildNumber || '—'));
  console.log('');
  for (const [label, over] of ROWS) {
    process.stdout.write(label.padEnd(34));
    const verdict = await attempt(over);
    console.log(verdict);
    await sleep(4000);
  }
  console.log('\nthe first row that is not 405 names what the server objected to.');
  process.exit(0);
})();
