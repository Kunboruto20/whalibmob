'use strict';

// Reading a flash-call code out of the number that rang.

const test   = require('node:test');
const assert = require('node:assert/strict');

const { applyFlashFilter, flashCodeFromCallerId, codeForSubmission } =
  require('../lib/Registration')._verify;

// From a live flash /code reply, without its cli_match_length: six digits are
// all that is left to go by. The server refused them for this number.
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

test('with a filter and a length alone it is the last six of what follows the prefix', () => {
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

// ─── cli_match_length: how many digits of the number count ───────────────────

const crypto = require('node:crypto');
const https  = require('node:https');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');
const { EventEmitter } = require('node:events');

const Registration = require('../lib/Registration');
const { createNewStore, saveStore, loadStore } = require('../lib/Store');
const { flashCodeCandidates } = Registration._verify;

// A live reply, as it came. The call was from +1 229 755 0405.
const REPLY = { cli_cc: '1', cli_filter: '(.*)229(.*)', cli_match_length: '7', cli_prefix: '229',
  flash_timeout: 36, flash_type: 1, flash_wait: 604, length: 6, method: 'flash', status: 'sent' };
const CALLER = '12297550405';
const PHONE  = '40711111111';
const flash  = (over) => ({ codeMethod: 'flash', flashCliFilter: '(.*)229(.*)', flashCodeLength: 6, flashMatchLength: 7, ...over });

test('the server says seven digits count, so seven are sent and not the last six', () => {
  for (const typed of [CALLER, '+1 229 755 0405', '(229) 755-0405', '0012297550405', '7550405']) {
    assert.equal(codeForSubmission(flash(), typed), '7550405', typed);
  }
});

test('the second reading is the first six of the same seven, and there is no third', () => {
  assert.deepEqual(flashCodeCandidates(flash(), CALLER), ['7550405', '755040']);
});

test('one reading when both lengths agree, or when too little was typed', () => {
  assert.deepEqual(flashCodeCandidates(flash({ flashMatchLength: 6 }), CALLER), ['550405']);
  assert.deepEqual(flashCodeCandidates(flash(), '550405'), ['550405']);
});

test('a prefix that comes back inside the seven digits does not cut them', () => {
  assert.equal(codeForSubmission(flash({ flashCliFilter: '(.*)254(.*)' }), '+1 254 254 1234'), '2541234');
  assert.equal(codeForSubmission(flash({ flashCliFilter: '(.*)254(.*)' }), '+1 254 312 5478'), '3125478');
});

test('a length set by hand is the only one used', () => {
  assert.deepEqual(flashCodeCandidates(flash(), CALLER, { flashCodeLen: 4 }), ['0405']);
  assert.deepEqual(flashCodeCandidates(flash({ flashMatchLength: undefined }), CALLER), ['550405'], 'and without either, six');
});

// The whole way: /code, the session file, another process' confirmation, /register.
async function register(answers, { method = 'flash', typed = CALLER } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flash-')), file = path.join(dir, 'material.json');
  const b64 = (n) => crypto.randomBytes(n).toString('base64');
  fs.writeFileSync(file, JSON.stringify({ packageName: 'com.whatsapp', secretKey: b64(64), classesDexMd5: b64(16),
    classesDexSha256: b64(32), apkSize: 1, apkSha256Full: b64(32), apkSha256First10M: b64(32), certificates: [b64(800)] }));
  const env = { WA_ANDROID_APK_MATERIAL: file, WA_ALLOW_FOREIGN_APK: '1', WA_FCM_PUSH: '0', WA_REG_PACING: '0',
    WA_VERSION: '2.26.49.78' };
  for (const k of ['WA_FRIDA_HOST', 'SOCKS_PROXY', 'TOR_PROXY', 'WA_FLASH_CODE_LEN']) env[k] = undefined;
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  const put = (all) => { for (const [k, v] of Object.entries(all)) if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  const real = https.request, sent = [], said = [], left = answers.slice();
  https.request = (o, cb) => {
    const req = new EventEmitter();
    req.setTimeout = () => req; req.destroy = () => {}; req.write = () => {};
    req.end = () => setImmediate(() => {
      const res = new EventEmitter(); res.statusCode = 200; res.headers = {}; cb(res);
      let body = { status: 'ok', login: PHONE };
      if (o.path.startsWith('/v2/code')) body = { ...REPLY, method, login: PHONE };
      if (o.path.startsWith('/v2/register')) {
        sent.push({ at: Date.now(), code: new URLSearchParams(o.path.split('?')[1]).get('code') });
        body = { login: PHONE, ...left.shift() };
      }
      res.emit('data', Buffer.from(JSON.stringify(body))); res.emit('end');
    });
    return req;
  };
  put(env);
  try {
    const store = createNewStore(PHONE, { device: 'samsung-a56' }), session = path.join(dir, 'session.json');
    await Registration.requestSmsCode(store, method);
    saveStore(store, session);
    let result, error;
    try { result = await Registration.verifyCode(loadStore(session), typed, { onProgress: (m) => said.push(m) }); }
    catch (e) { error = e; }
    return { codes: sent.map((s) => s.code), sent, said, result, error };
  } finally { https.request = real; put(saved); }
}
const NO = (retry_after) => ({ status: 'fail', reason: 'mismatch', retry_after });

test('confirming from the session file sends the seven digits the reply asked for', async () => {
  const r = await register([{ status: 'ok' }]);
  assert.deepEqual(r.codes, ['7550405']);
  assert.equal(r.result.status, 'ok');
  assert.doesNotMatch(r.said.join('\n'), /warning|did not take/);
});

test('a mismatch is followed by the other reading, after the wait the server gives', async () => {
  const r = await register([NO(1), { status: 'ok' }]);
  assert.deepEqual(r.codes, ['7550405', '755040']);
  assert.ok(r.sent[1].at - r.sent[0].at >= 990, 'waited');
  assert.equal(r.result.status, 'ok');
  assert.match(r.said.join(), /did not take 7550405/);
});

test('two refusals end it, and the error names what was tried', async () => {
  const r = await register([NO(0), NO(0), { status: 'ok' }]);
  assert.deepEqual(r.codes, ['7550405', '755040']);
  assert.match(r.error.message, /mismatch[\s\S]*7550405, then 755040[\s\S]*new call/);
});

test('no second try when told to wait long, or when the answer is not a mismatch', async () => {
  const long = await register([NO(600), { status: 'ok' }]);
  assert.deepEqual(long.codes, ['7550405']);
  assert.match(long.error.message, /\(7550405\)/);
  const other = await register([{ status: 'fail', reason: 'too_many_guesses' }, { status: 'ok' }]);
  assert.deepEqual(other.codes, ['7550405']);
});

test('an SMS code goes out as typed, once', async () => {
  const r = await register([NO(0), { status: 'ok' }], { method: 'sms', typed: '123-456' });
  assert.deepEqual(r.codes, ['123456']);
  assert.match(r.error.message, /^Verification failed: mismatch$/);
});
