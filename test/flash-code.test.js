'use strict';

// Reading a flash-call code out of the number that rang.

const test   = require('node:test');
const assert = require('node:assert/strict');

const { applyFlashFilter, flashCodeFromCallerId, codeForSubmission } =
  require('../lib/Registration')._verify;

// The real values captured from a live flash /code reply, before the reply was
// known to say how many digits follow the prefix.
const LIVE = {
  caller: '+39 373 9799312',
  filter: '(.*)373(.*)',
  length: 6,
  code:   '799312'
};

// ─── applyFlashFilter ────────────────────────────────────────────────────────

test('the filter isolates the digits after the prefix', () => {
  assert.equal(applyFlashFilter('393739799312', '(.*)373(.*)'), '9799312');
});

test('no filter, a bad regex, or no match all give null so the caller can fall back', () => {
  assert.equal(applyFlashFilter('393739799312', null), null);
  assert.equal(applyFlashFilter('393739799312', '('),  null, 'uncompilable');
  assert.equal(applyFlashFilter('123456', '(.*)999(.*)'), null, 'prefix not present');
});

test('the code is taken from the last capture group, not an earlier one', () => {
  // group 1 holds the country code, group 2 the tail after the prefix.
  assert.equal(applyFlashFilter('393739799312', '(39)(.*)373(.*)'), '9799312');
});

// ─── flashCodeFromCallerId with the server filter ────────────────────────────

test('the live case lands on the code the server expects, not a blind last six', () => {
  assert.equal(
    flashCodeFromCallerId(LIVE.caller, { length: LIVE.length, filter: LIVE.filter }),
    LIVE.code
  );
});

test('typing the whole number or just the code both reach the same code', () => {
  const opts = { length: LIVE.length, filter: LIVE.filter };
  assert.equal(flashCodeFromCallerId('+393739799312', opts), '799312');
  // Already trimmed: no prefix to match, so it falls back and is kept as-is.
  assert.equal(flashCodeFromCallerId('799312', opts), '799312');
});

test('without a filter it is the plain last-length behaviour', () => {
  assert.equal(flashCodeFromCallerId('393739799312', { length: 6 }), '799312');
  assert.equal(flashCodeFromCallerId('393739799312', 6), '799312', 'bare length still works');
});

test('a tail shorter than the length is kept rather than guessed at', () => {
  assert.equal(flashCodeFromCallerId('3731234', { length: 6, filter: '(.*)373(.*)' }), '1234');
});

// ─── codeForSubmission, reading the session the /code reply wrote ─────────────

test('a flash confirm uses the filter and length captured on the session', () => {
  const store = {
    codeMethod:      'flash',
    flashCliFilter:  LIVE.filter,
    flashCodeLength: LIVE.length
  };
  assert.equal(codeForSubmission(store, LIVE.caller, {}), LIVE.code);
});

test('opts can state the filter and length outright for a session that lacks them', () => {
  const store = { codeMethod: 'flash' };
  assert.equal(
    codeForSubmission(store, LIVE.caller, { flashFilter: LIVE.filter, flashCodeLen: LIVE.length }),
    LIVE.code
  );
});

test('WA_FLASH_CODE_LEN overrides the server length', () => {
  const prev = process.env.WA_FLASH_CODE_LEN;
  try {
    process.env.WA_FLASH_CODE_LEN = '4';
    const store = { codeMethod: 'flash', flashCliFilter: LIVE.filter, flashCodeLength: 6 };
    // the tail after the prefix is "9799312"; last four of it.
    assert.equal(codeForSubmission(store, LIVE.caller, {}), '9312');
  } finally {
    if (prev === undefined) delete process.env.WA_FLASH_CODE_LEN;
    else process.env.WA_FLASH_CODE_LEN = prev;
  }
});

test('a non-flash confirm just strips separators, no filtering', () => {
  const store = { codeMethod: 'sms' };
  assert.equal(codeForSubmission(store, '123-456', {}), '123456');
});

test('method from opts overrides the session', () => {
  const store = { codeMethod: 'sms' };
  assert.equal(
    codeForSubmission(store, LIVE.caller, { method: 'flash', flashFilter: LIVE.filter, flashCodeLen: 6 }),
    LIVE.code
  );
});

// ─── the number the reply announces ──────────────────────────────────────────

const crypto = require('node:crypto');
const https  = require('node:https');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');
const { spawn } = require('node:child_process');
const { EventEmitter } = require('node:events');

const Registration = require('../lib/Registration');
const FlashCall    = require('../lib/cli/flashCall');
const { createNewStore, saveStore, loadStore } = require('../lib/Store');
const { isFlashCaller } = Registration;

// Two live replies, as they came, with the number that called.
const SPAIN = { cli_cc: '34', cli_filter: '(.*)465(.*)', cli_match_length: '6', cli_prefix: '657',
  flash_timeout: 36, flash_type: 1, flash_wait: 3605, length: 6, method: 'flash', status: 'sent' };
const USA = { ...SPAIN, cli_cc: '1', cli_filter: '(.*)229(.*)', cli_match_length: '7', cli_prefix: '229', flash_wait: 604 };
const PHONE = '40711111111';
const kept = (reply) => ({ codeMethod: 'flash', flashCliFilter: reply.cli_filter, flashCliPrefix: reply.cli_prefix,
  flashMatchLength: Number(reply.cli_match_length), flashCodeLength: reply.length });

test('the code is as many last digits as cli_match_length says', () => {
  assert.equal(codeForSubmission(kept(SPAIN), '+34 657 767 740'), '767740');
  for (const typed of ['+1 229 755 0405', '12297550405', '2297550405', '7550405']) {
    assert.equal(codeForSubmission(kept(USA), typed), '7550405', typed);
  }
  assert.equal(codeForSubmission(kept(USA), '+12297550405', { flashCodeLen: 6 }), '550405', 'unless a length is set by hand');
});

test('the prefix coming back in the last digits does not cut them, typed whole or not', () => {
  for (const [n, code] of [['12292297550', '2297550'], ['12297522940', '7522940'], ['7229401', '7229401']]) {
    assert.equal(codeForSubmission(kept(USA), n), code, n);
  }
});

test('the calling number is known by its prefix and the digits after it', () => {
  for (const n of ['+34657767740', '0034657767740', '657 767 740']) assert.ok(isFlashCaller(kept(SPAIN), n), n);
  for (const n of ['12297550405', '(229) 755-0405']) assert.ok(isFlashCaller(kept(USA), n), n);
  for (const n of ['+34658767740', '+346577677401', '767740', '', '+40722657123']) assert.ok(!isFlashCaller(kept(SPAIN), n), n);
  assert.ok(isFlashCaller({ flashCliFilter: '(.*)373(.*)' }, '+393739799312'), 'by the filter when no length was given');
  assert.ok(!isFlashCaller({}, '+393739799312'));
});

// ─── the call log ────────────────────────────────────────────────────────────

test('only a call that is new and has the announced number is taken from the log', async () => {
  const old  = { number: '+34657767740', date: '2026-12-31 05:00:00' };
  const logs = [[old], null, [old, { number: '+40722000000', date: '2026-12-31 05:54:30' }],
    [old, { number: '+34657111222', date: '2026-12-31 05:54:40' }]];
  let reads = 0;
  const wait = (over) => FlashCall.waitForCall({ before: [old], matches: (n) => isFlashCaller(kept(SPAIN), n),
    until: Date.now() + 2000, read: async () => logs[Math.min(reads++, logs.length - 1)], pollMs: 1, ...over });
  assert.equal(await wait(), '34657111222');
  assert.equal(reads, 4);
  assert.equal(await wait({ until: Date.now() - 1 }), null, 'not after the time is up');
  assert.equal(await wait({ stopped: () => true }), null, 'not once it was confirmed by hand');
});

test('a machine without a call log gives none', async () => {
  const was = process.env.PATH;
  process.env.PATH = '/nonexistent';
  try { assert.equal(await FlashCall.readCalls(), null); } finally { process.env.PATH = was; }
});

test('a bare number is told from everything else at the prompt', () => {
  for (const n of ['34657767740', '+34 657 767 740', '(229) 755-0405', '767740']) assert.equal(FlashCall.bareNumber(n), n.replace(/\D/g, ''));
  for (const n of ['/reg confirm 40711111111 1', 'salut', '12', '34657767740 ok', '']) assert.equal(FlashCall.bareNumber(n), null, n);
});

// ─── from /code through the session file to /register ───────────────────────

const material = () => {
  const b64 = (n) => crypto.randomBytes(n).toString('base64');
  return JSON.stringify({ packageName: 'com.whatsapp', secretKey: b64(64), classesDexMd5: b64(16), classesDexSha256: b64(32),
    apkSize: 1, apkSha256Full: b64(32), apkSha256First10M: b64(32), certificates: [b64(800)] });
};
const ENV = { WA_ALLOW_FOREIGN_APK: '1', WA_FCM_PUSH: '0', WA_REG_PACING: '0', WA_VERSION: '2.26.49.78' };
const UNSET = ['WA_FRIDA_HOST', 'SOCKS_PROXY', 'TOR_PROXY', 'WA_FLASH_CODE_LEN'];

async function register(answer, { age = 0, typed = '+34657767740', method = 'flash', slowLog = 0 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-')), file = path.join(dir, 'material.json'), session = path.join(dir, 's.json');
  fs.writeFileSync(file, material());
  const env = { ...ENV, WA_ANDROID_APK_MATERIAL: file, ...Object.fromEntries(UNSET.map((k) => [k, undefined])) };
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const put = (all) => { for (const [k, v] of Object.entries(all)) if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  const real = https.request, codes = [], said = [];
  https.request = (o, cb) => {
    const req = new EventEmitter();
    req.setTimeout = () => req; req.destroy = () => {}; req.write = () => {};
    req.end = () => setImmediate(() => {
      const res = new EventEmitter(); res.statusCode = 200; res.headers = {}; cb(res);
      let body = { status: 'ok', login: PHONE };
      if (o.path.startsWith('/v2/code')) body = { ...SPAIN, method, login: PHONE };
      if (o.path.startsWith('/v2/register')) { codes.push(new URLSearchParams(o.path.split('?')[1]).get('code')); body = { login: PHONE, ...answer }; }
      setTimeout(() => { res.emit('data', Buffer.from(JSON.stringify(body))); res.emit('end'); },
        asked && o.path.startsWith('/v2/client_log') ? slowLog : 0);
    });
    return req;
  };
  let asked = false;
  put(env);
  try {
    const store = createNewStore(PHONE, { device: 'samsung-a56' });
    await Registration.requestSmsCode(store, method);
    asked = true;
    if (store.flashSentAt) store.flashSentAt -= age * 1000;
    saveStore(store, session);
    const again = loadStore(session);
    let result, error;
    try { result = await Registration.verifyCode(again, typed, { onProgress: (m) => said.push(m) }); } catch (e) { error = e; }
    return { codes, said: said.join('\n'), result, error, again };
  } finally { https.request = real; put(saved); }
}
const NO = { status: 'fail', reason: 'mismatch', retry_after: 65 };

test('what the reply says is in the session file for the command that confirms', async () => {
  const r = await register({ status: 'ok' });
  assert.deepEqual(r.codes, ['767740']);
  assert.equal(r.result.status, 'ok');
  assert.doesNotMatch(r.said, /warning/);
  const { flashCliCc, flashCliPrefix, flashCliFilter, flashMatchLength, flashCodeLength, flashTimeout, flashSentAt } = r.again;
  assert.deepEqual([flashCliCc, flashCliPrefix, flashCliFilter, flashMatchLength, flashCodeLength, flashTimeout],
    ['34', '657', '(.*)465(.*)', 6, 6, 36]);
  assert.ok(Date.now() - flashSentAt < 30000);
});

test('a refusal says that the code was late, and only when it was', async () => {
  const late = await register(NO, { age: 37 });
  assert.deepEqual(late.codes, ['767740'], 'tried once');
  assert.match(late.error.message, /mismatch[\s\S]*767740[\s\S]*37s after[\s\S]*36s[\s\S]*new call/);
  assert.doesNotMatch((await register(NO, { age: 8 })).error.message, /after the call was asked for/);
});

test('a slow report does not hold a flash code back', async () => {
  const from = Date.now();
  const r = await register(NO, { slowLog: 3000 });
  assert.deepEqual(r.codes, ['767740']);
  assert.ok(Date.now() - from < 2500, 'took ' + (Date.now() - from) + ' ms');
});

test('a number that is not the announced one is warned about', async () => {
  assert.match((await register(NO, { typed: '+34658767740' })).said, /holding 657/);
});

test('an SMS code goes out as typed and its refusal reads as before', async () => {
  const r = await register(NO, { method: 'sms', typed: '123-456' });
  assert.deepEqual(r.codes, ['123456']);
  assert.match(r.error.message, /^Verification failed: mismatch$/);
  assert.ok(!('flashSentAt' in r.again));
});

// ─── the wa command ──────────────────────────────────────────────────────────

// Runs the real CLI against a server giving the Spanish reply; `calls` is what
// termux-call-log prints once the call has come, `type` what the person types.
function cli({ calls, type, reply = SPAIN }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-cli-')), at = (f) => path.join(dir, f);
  fs.writeFileSync(at('material.json'), material());
  fs.writeFileSync(at('mock.js'), `
    const https = require('https'), fs = require('fs'), { EventEmitter } = require('events');
    https.request = (o, cb) => { const q = new EventEmitter(); q.setTimeout = () => q; q.destroy = () => {}; q.write = () => {};
      q.end = () => setImmediate(() => { const r = new EventEmitter(); r.statusCode = 200; r.headers = {}; cb(r);
        let b = { status: 'ok', login: '${PHONE}' };
        if (o.path.startsWith('/v2/code')) { b = ${JSON.stringify(reply)}; setTimeout(() => fs.writeFileSync(${JSON.stringify(at('rang'))}, ''), 300); }
        if (o.path.startsWith('/v2/register')) fs.appendFileSync(${JSON.stringify(at('codes'))}, new URLSearchParams(o.path.split('?')[1]).get('code') + '\\n');
        r.emit('data', Buffer.from(JSON.stringify(b))); r.emit('end'); }); return q; };`);
  const env = { ...process.env, ...ENV, HOME: dir, WA_OS: 'android', WA_DEVICE: 'samsung-a56', WA_ANDROID_APK_MATERIAL: at('material.json'),
    NODE_OPTIONS: '--require ' + at('mock.js') };
  for (const k of UNSET) delete env[k];
  if (calls) {
    fs.mkdirSync(at('bin'));
    const before = [{ name: 'UNKNOWN_CALLER', phone_number: '+34657000000', type: 'MISSED', date: '2026-12-31 05:00:00', duration: '00:00', sim_id: '1' }];
    fs.writeFileSync(at('bin/termux-call-log'), `#!/bin/sh\nif [ -f '${at('rang')}' ]; then echo '${JSON.stringify([...before, ...calls])}'; else echo '${JSON.stringify(before)}'; fi\n`, { mode: 0o755 });
    env.PATH = at('bin') + path.delimiter + env.PATH;
  }
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'cli.js'), 'registration', '--request-code', PHONE,
      '--method', 'flash', '--session', at('w'), '--no-debug'], { env });
    let text = '', typed = false;
    const end = setTimeout(() => child.kill('SIGKILL'), 15000);
    const see = (d) => {
      text += d;
      if (type && !typed && text.includes('staying in shell')) { typed = true; child.stdin.write(type + '\n'); }
      if (/registered {2}session saved|error:/.test(text)) child.stdin.end();
    };
    child.stdout.on('data', see); child.stderr.on('data', see);
    child.on('close', () => { clearTimeout(end); resolve({ text, codes: fs.existsSync(at('codes')) ? fs.readFileSync(at('codes'), 'utf8').trim().split('\n') : [] }); });
  });
}

test('wa takes the bare number at its prompt', { skip: process.platform === 'win32' }, async () => {
  const r = await cli({ type: '+34 657 767 740' });
  assert.deepEqual(r.codes, ['767740'], r.text);
  assert.match(r.text, /registered {2}session saved/);
  assert.match(r.text, /allows about 3\ds more/);
  assert.match(r.text, /LAST 6 DIGITS/);
});

test('wa asks again when too few digits were typed, and sends nothing', { skip: process.platform === 'win32' }, async () => {
  const r = await cli({ reply: USA, type: '550405\n7550405' });
  assert.deepEqual(r.codes, ['7550405'], r.text);
  assert.match(r.text, /LAST 7 DIGITS[\s\S]*that is 6 digits, WhatsApp wants the last 7/);
});

test('wa confirms by itself when the phone\'s call log shows the call', { skip: process.platform === 'win32' }, async () => {
  const r = await cli({ calls: [{ name: 'UNKNOWN_CALLER', phone_number: '+34657767740', type: 'MISSED', date: '2026-12-31 05:54:40', duration: '00:00', sim_id: '1' }] });
  assert.deepEqual(r.codes, ['767740'], r.text);
  assert.match(r.text, /call from \+34657767740 found[\s\S]*registered {2}session saved/);
});
