'use strict';

// The phone a new number gets with nothing set, the sessions that must not move
// with it, and the ways the docs say to choose another.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');
const https  = require('node:https');
const { EventEmitter } = require('node:events');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const { getDeviceConfig } = require('../lib/DeviceConfig');
const { createNewStore, storeToJson, storeFromJson } = require('../lib/Store');
const { IOS_DEVICE, IOS_DEVICE_PROFILES, DEFAULT_IOS_KEY } = require('../lib/constants');
const { uploadMedia } = require('../lib/MediaService');
const { WhalibmobClient } = require('..');

function withEnv(vars, fn) {
  const saved = {};
  for (const k of Object.keys(process.env)) {
    if (k === 'WA_OS' || k === 'WA_BUSINESS' || k.startsWith('WA_DEVICE')) { saved[k] = process.env[k]; delete process.env[k]; }
  }
  Object.assign(process.env, vars);
  const restore = () => {
    for (const k of Object.keys(vars)) delete process.env[k];
    Object.assign(process.env, saved);
  };
  let out;
  try { out = fn(); } catch (e) { restore(); throw e; }
  if (out && typeof out.then === 'function') return out.finally(restore);
  restore();
  return out;
}

test('with nothing set a new number is an iPhone 18 Pro Max', () => {
  const { business, ...device } = withEnv({}, () => createNewStore('40711111111').device);
  assert.equal(business, false);
  assert.equal(device.model, 'iPhone 18 Pro Max');
  assert.equal(device.modelId, 'iPhone19,7');
  // The three places that name the default agree.
  assert.deepEqual(device, IOS_DEVICE_PROFILES[DEFAULT_IOS_KEY]);
  assert.deepEqual(device, IOS_DEVICE);
});

test('a session already on another phone stays on it', () => {
  const json = withEnv({ WA_DEVICE: 'iphone16promax' },
    () => JSON.parse(JSON.stringify(storeToJson(createNewStore('40711111111')))));
  const back = withEnv({}, () => storeFromJson(json));
  assert.equal(back.device.model, 'iPhone 16 Pro Max');
  assert.equal(back.device.modelId, 'iPhone17,2');
});

test('a session file with no device is still the iPhone 16 Pro Max it was', () => {
  const json = withEnv({}, () => JSON.parse(JSON.stringify(storeToJson(createNewStore('40711111111')))));
  delete json.device;
  const back = withEnv({}, () => storeFromJson(json));
  assert.equal(back.device.modelId, 'iPhone17,2');
});

// Every request made while fn runs, answered with an upload result.
async function capture(fn) {
  const saved = { request: https.request, get: https.get };
  const seen = [];
  const answer = (cb) => setImmediate(() => {
    const res = new EventEmitter();
    res.statusCode = 200; res.headers = {};
    cb(res);
    res.emit('data', Buffer.from('{"url":"https://cdn/x","direct_path":"/x"}'));
    res.emit('end');
  });
  https.request = (opts, cb) => {
    seen.push(opts.headers['User-Agent']);
    const req = new EventEmitter(); req.write = () => {}; req.end = () => answer(cb);
    return req;
  };
  https.get = (url, opts, cb) => { seen.push(opts.headers['User-Agent']); answer(cb); return new EventEmitter(); };
  try { await fn(); } finally { Object.assign(https, saved); }
  return seen;
}

test('media requests name the phone of the session, not the default', async () => {
  const device = Object.assign({ business: false }, IOS_DEVICE_PROFILES.iphone16promax);
  const seen = await withEnv({}, () => capture(async () => {
    const MessageSender = require('../lib/messages/MessageSender').MessageSender;
    const client = { _store: { device }, _mode: 'mobile' };
    const sender = new MessageSender(client);
    sender.setMediaConnection(['media.example'], 'AUTH', 300);
    await sender._uploadMedia('image', Buffer.from('x'));

    const c = Object.create(WhalibmobClient.prototype);
    c._store = { device }; c._mode = 'mobile';
    c.queryPictureInfo = async () => ({ url: 'https://cdn.example/p' });
    await c.downloadProfilePicture('1@s.whatsapp.net');
    // No session at hand: the environment's phone, as before.
    await uploadMedia('image', Buffer.from('x'), ['media.example'], 'AUTH');
  }));
  assert.equal(seen.length, 3);
  assert.match(seen[0], /Device\/iPhone 16 Pro Max$/);
  assert.match(seen[1], /Device\/iPhone 16 Pro Max$/);
  assert.match(seen[2], /Device\/iPhone 18 Pro Max$/);
});

test('the custom phone of the docs is the phone that goes out', () => {
  for (const file of ['docs/internals.md', 'Brasil.md']) {
    const text  = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const block = text.match(/```dotenv\n(WA_OS=android\nWA_DEVICE=custom\n[\s\S]*?)```/)[1];
    const vars  = require('dotenv').parse(block);
    const d = withEnv(vars, getDeviceConfig);
    assert.equal(d.model, vars.WA_DEVICE_MODEL, file);
    assert.equal(d.modelId, vars.WA_DEVICE_MODEL_ID, file);
    assert.equal(d.osBuildNumber, vars.WA_DEVICE_BUILD, file);
  }
});

test('the terminal versions of that custom phone say the same as the .env one', () => {
  for (const file of ['docs/internals.md', 'Brasil.md']) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    const vars = require('dotenv').parse(text.match(/```dotenv\n(WA_OS=android\nWA_DEVICE=custom\n[\s\S]*?)```/)[1]);
    assert.equal(vars.WA_DEVICE_MODEL, 'Samsung Galaxy S25+', file);

    const bat = text.match(/```bat\n(set WA_OS=android\nset WA_DEVICE=custom\n[\s\S]*?)```/)[1];
    assert.deepEqual(Object.fromEntries([...bat.matchAll(/^set (\w+)=(.*)$/gm)].map(m => [m[1], m[2]])), vars, file);

    const ps = text.match(/```powershell\n(\$env:WA_OS = "android"\n\$env:WA_DEVICE = "custom"\n[\s\S]*?)```/)[1];
    assert.deepEqual(Object.fromEntries([...ps.matchAll(/^\$env:(\w+) = "(.*)"$/gm)].map(m => [m[1], m[2]])), vars, file);

    // Run by a real shell, up to the wa command itself.
    if (process.platform === 'win32') continue;
    const sh  = text.match(/```sh\n(export WA_OS=android\nexport WA_DEVICE=custom\n[\s\S]*?)```/)[1];
    const out = execFileSync('sh', ['-ec', sh.replace(/^wa .*$/m, 'env')], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
    assert.deepEqual(require('dotenv').parse(out.split('\n').filter(l => l.startsWith('WA_')).join('\n')), vars, file);
  }
});

test('no code fence in the docs is left open by text after it', () => {
  for (const file of ['README.md', 'Brasil.md', ...fs.readdirSync(path.join(ROOT, 'docs')).map(f => 'docs/' + f)]) {
    if (!file.endsWith('.md')) continue;
    let open = 0;
    fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').forEach((line, i) => {
      const fence = line.match(/^\s*(?:>\s*)?```(.*)$/);
      if (!fence) return;
      if (!open) { open = i + 1; return; }
      assert.equal(fence[1].trim(), '', `${file}:${i + 1}`);
      open = 0;
    });
    assert.equal(open, 0, `${file}:${open}`);
  }
});

test('the Node.js snippets of the docs pick the phones they say', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('WA_')));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-docs-'));
  try {
    for (const file of ['docs/internals.md', 'Brasil.md']) {
      const text    = fs.readFileSync(path.join(ROOT, file), 'utf8');
      const section = text.split(/^### (?:Setting the Device from Node\.js|Definindo o Dispositivo pelo Node\.js)$/m)[1].split(/^### /m)[0];
      const [cjs, esm, custom, viaEnv] = [...section.matchAll(/```js\n([\s\S]*?)```/g)].map(m => m[1]);
      const entry = JSON.stringify(path.join(ROOT, 'index.js'));
      const run = (name, code) => {
        const f = path.join(dir, name);
        fs.writeFileSync(f, code);
        return execFileSync(process.execPath, [f], { env, encoding: 'utf8' }).trim().split('\n').pop();
      };
      const local = (code) => code.replace("require('whalibmob')", `require(${entry})`);
      // Everything but the network call.
      assert.equal(run('a.cjs', local(cjs).replace(/ {2}await requestSmsCode.*\n/, '')), 'iPhone 18 Pro', file);
      assert.equal(run('b.mjs', esm.replace("from 'whalibmob'", `from ${JSON.stringify(require('node:url').pathToFileURL(path.join(ROOT, 'index.js')).href)}`) +
        "\nconsole.log(a.device.model + ', ' + b.device.model)\n"), 'iPhone 17 Pro, Samsung Galaxy S26 Ultra', file);
      assert.equal(run('c.cjs', local(custom) + "\nconsole.log(store.device.modelId + ' ' + store.device.platform)\n"), 'SM-S936B 0', file);
      assert.equal(run('d.cjs', local(viaEnv) + '\nconsole.log(store.device.model)\n'), 'Pixel 11 Pro', file);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
