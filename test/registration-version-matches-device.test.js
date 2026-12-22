'use strict';

// /exist once announced an iPhone session with a version looked up for the
// WA_OS / WA_BUSINESS of the environment, and the server refused it as
// "old_version". The version must follow the handset stored in the session, and
// a stale store page must never push it below the pinned release.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');
const https  = require('node:https');
const { EventEmitter } = require('node:events');
const { spawnSync }    = require('node:child_process');

const ROOT  = path.join(__dirname, '..');
const CLI   = path.join(ROOT, 'cli.js');
const PHONE = '40711111111';

const { fetchIosVersion, fetchAndroidVersion, clearVersionCache } = require('../lib/Registration');
const { IOS_VERSION_FALLBACK, ANDROID_VERSION_FALLBACK, IOS_DEVICE_PROFILES } = require('../lib/constants');

// Loaded before cli.js: seeds an iPhone session, stubs the network calls and
// prints the device each version lookup is made for.
const PRELOAD = `
const R = require(${JSON.stringify(path.join(ROOT, 'lib', 'Registration.js'))});
const { createNewStore, saveStore } = require(${JSON.stringify(path.join(ROOT, 'lib', 'Store.js'))});
const { IOS_DEVICE } = require(${JSON.stringify(path.join(ROOT, 'lib', 'constants.js'))});
const store = createNewStore('${PHONE}');
store.device = Object.assign({}, IOS_DEVICE, { business: false });
saveStore(store, require('node:path').join(process.env.WA_SESSION_DIR, '${PHONE}.json'));
R.fetchWaVersion = async (d) => { console.log('LOOKUP ' + d.os + ' business=' + !!d.business); return '2.99.1.1'; };
R.assertRegistrationKeys = async () => true;
R.requestSmsCode = async () => ({ status: 'sent' });
`;

function runCli(args, input) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wa-version-')));
  try {
    const preload = path.join(home, 'preload.js');
    const sessions = path.join(home, 'sessions');
    fs.mkdirSync(sessions);
    fs.writeFileSync(preload, PRELOAD);
    return spawnSync(process.execPath, ['-r', preload, CLI, ...args, '--session', sessions], {
      cwd: home, input, encoding: 'utf8', timeout: 20000,
      env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home,
        WA_SESSION_DIR: sessions, WA_OS: 'android', WA_BUSINESS: '1' }
    });
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
}

for (const [name, args, input] of [
  ['wa registration --request-code', ['registration', '--request-code', PHONE, '--method', 'sms'], ''],
  ['/reg code in the shell', [], '/reg code ' + PHONE + ' sms\n/quit\n']
]) {
  test(name + ' looks the version up for the stored handset', () => {
    const r = runCli(args, input);
    const dump = 'stdout: ' + r.stdout + '\nstderr: ' + r.stderr;
    assert.match(r.stdout, /LOOKUP ios business=false/, dump);
    assert.doesNotMatch(r.stdout, /LOOKUP android/, dump);
  });
}

async function iosLookup(version) {
  const original = https.get;
  https.get = (_url, _opts, cb) => {
    const req = new EventEmitter();
    req.setTimeout = () => {};
    req.destroy = () => {};
    setImmediate(() => {
      const res = new EventEmitter();
      cb(res);
      res.emit('data', Buffer.from(JSON.stringify({ results: [{ version }] })));
      res.emit('end');
    });
    return req;
  };
  clearVersionCache();
  try { return await fetchIosVersion(false); }
  finally { https.get = original; clearVersionCache(); }
}

async function androidLookup(html) {
  const axios = require('axios');
  const original = axios.get;
  axios.get = async () => ({ data: html });
  clearVersionCache();
  try { return await fetchAndroidVersion(true); }
  finally { axios.get = original; clearVersionCache(); }
}

test('a stale App Store answer never goes below the pinned iOS version', async () => {
  assert.equal(await iosLookup('26.28.75'), IOS_VERSION_FALLBACK);
  assert.equal(await iosLookup('99.1.2'), '2.99.1.2', 'a newer release is still used');
});

test('a stale Play page never goes below the pinned Android version', async () => {
  assert.equal(await androidLookup('["2.26.28.75"]'), ANDROID_VERSION_FALLBACK);
  assert.equal(await androidLookup('["2.99.1.2"]'), '2.99.1.2', 'a newer release is still used');
});

test('no two iPhone profiles share a model id', () => {
  const ids = Object.values(IOS_DEVICE_PROFILES).map(p => p.modelId);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(IOS_DEVICE_PROFILES['iphone14'].modelId, 'iPhone14,7');
});
