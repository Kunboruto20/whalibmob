'use strict';
// What WhatsApp can still ask for after a code: the PIN and its reset, a yes on
// the old phone, a code by another way, a date of birth. The server is a stub
// that reads the sealed body and answers as the real one does.

process.env.WA_REG_PACING = '0';
process.env.WA_FUNNEL_LOG = '0';
process.env.WA_FCM_PUSH = '0';
process.env.WA_APNS_PUSH = '0';
process.env.WA_VERSION = '2.26.49.78';

const test   = require('node:test');
const assert = require('node:assert/strict');
const https  = require('https');
const crypto = require('crypto');
const fs = require('fs'), os = require('os'), path = require('path');
const { EventEmitter } = require('events');
const curve = require('../lib/curve');
const Steps = require('../lib/RegistrationSteps');
const Registration = require('../lib/Registration');
const { createNewStore, saveStore, loadStore } = require('../lib/Store');
const { WhalibmobClient } = require('..');

const PHONE = '40700000001';

// What the app's own token is made from; any values do here.
const b64 = (n) => crypto.randomBytes(n).toString('base64');
const material = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mat-')), 'material.json');
fs.writeFileSync(material, JSON.stringify({
  packageName: 'com.whatsapp', secretKey: b64(64), classesDexMd5: b64(16), classesDexSha256: b64(32),
  apkSize: 1, apkSha256Full: b64(32), apkSha256First10M: b64(32), certificates: [b64(800)]
}));
process.env.WA_ANDROID_APK_MATERIAL = material;
process.env.WA_ALLOW_FOREIGN_APK = '1';

// Some fields are bytes, not text.
const plain = (v) => { try { return decodeURIComponent(v); } catch (_) { return v; } };
const KEY = Buffer.alloc(32, 7);

// Runs `go` against `answer(path, fields, n)`, and returns the requests made.
async function against(answer, go) {
  const real = { request: https.request, shared: curve.sharedKey };
  const seen = [];
  curve.sharedKey = () => KEY;
  https.request = (opts, cb) => {
    const req = new EventEmitter();
    let body = '';
    req.setTimeout = () => req; req.destroy = () => {};
    req.write = (b) => { body += b.toString(); };
    req.end = () => setImmediate(() => {
      const sealed = Buffer.from(decodeURIComponent(body.replace(/^ENC=/, '').split('&')[0]), 'base64url').subarray(32);
      const open = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.alloc(12));
      open.setAuthTag(sealed.subarray(-16));
      const text = Buffer.concat([open.update(sealed.subarray(0, -16)), open.final()]).toString();
      const fields = Object.fromEntries(text.split('&').map((p) => [p.slice(0, p.indexOf('=')), plain(p.slice(p.indexOf('=') + 1))]));
      const where = opts.path.split('?')[0].replace('/v2', '');
      seen.push({ path: where, fields, inUrl: opts.path.includes('?') });
      const res = new EventEmitter();
      res.statusCode = 200; res.headers = {};
      cb(res);
      res.emit('data', Buffer.from(JSON.stringify(answer(where, fields, seen.filter((x) => x.path === where).length))));
      res.emit('end');
    });
    return req;
  };
  let result, error;
  try { result = await go(); } catch (e) { error = e; }
  finally { https.request = real.request; curve.sharedKey = real.shared; }
  return { seen, result, error, paths: seen.map((x) => x.path) };
}

function session(platform) {
  const was = process.env.WA_OS;
  process.env.WA_OS = platform;
  const store = createNewStore(PHONE);
  if (was === undefined) delete process.env.WA_OS; else process.env.WA_OS = was;
  store.codeMethod = 'sms';
  return store;
}
const OK = { status: 'ok', login: PHONE };

for (const platform of ['android', 'ios']) {
  test(platform + ': the PIN goes out in /security', async () => {
    const store = session(platform);
    const { result, seen } = await against(
      (p) => (p === '/register' ? { status: 'fail', reason: 'security_code' } : OK),
      () => Registration.verifyCode(store, '123456', { twoFactorPin: async () => '654 321' }));
    assert.equal(result.login, PHONE);
    const pin = seen.find((x) => x.path === '/security');
    assert.equal(pin.fields.code, '654321');
    assert.equal(pin.inUrl, false);
    if (platform === 'android') assert.equal(pin.fields.reset, '');
  });

  test(platform + ': the old phone is asked, and waited for until it says yes', async () => {
    const store = session(platform), said = [];
    const { result, seen, paths } = await against((p, f, n) => {
      if (p === '/register')           return { status: 'fail', reason: 'device_confirm_or_second_code' };
      if (p === '/device_logout_send') return { status: 'sent', retry_after: 0.01 };
      return n < 3 ? { status: 'fail', reason: 'incorrect', retry_after: 0.01 } : OK;
    }, () => Registration.verifyCode(store, '123456', { onProgress: (l) => said.push(l) }));
    assert.equal(result.login, PHONE);
    assert.deepEqual(paths, ['/register', '/device_logout_send', '/device_logout_fetch', '/device_logout_fetch', '/device_logout_fetch']);
    for (const x of seen.slice(1)) assert.ok(x.fields.token, 'token on ' + x.path);
    assert.match(said.join('\n'), /old|another phone/);
  });

  test(platform + ': a date of birth goes to /consent, without the code', async () => {
    const store = session(platform);
    const { result, seen } = await against(
      (p) => (p === '/register' ? { status: 'fail', reason: 'consent', pending: 'dob' } : OK),
      () => Registration.verifyCode(store, '123456', { dateOfBirth: '1990-12-31' }));
    assert.equal(result.login, PHONE);
    const { fields, inUrl } = seen.find((x) => x.path === '/consent');
    assert.equal(fields.context, 'dob');
    assert.equal(fields.dob, '1990-12-31');
    assert.equal(fields.code, undefined);
    assert.equal(fields.token, undefined);
    assert.equal(inUrl, false);
  });
}

test('the old phone says no, or nobody answers', async () => {
  const no = await against((p) => (p === '/register' ? { status: 'fail', reason: 'device_confirm_or_second_code' }
    : p === '/device_logout_send' ? { status: 'sent', retry_after: 0.01 } : { status: 'fail', reason: 'not_allowed' }),
  () => Registration.verifyCode(session('android'), '123456', {}));
  assert.match(no.error.message, /not confirmed on the old phone/);

  const late = await against((p) => (p === '/register' ? { status: 'fail', reason: 'device_confirm_or_second_code' }
    : { status: p === '/device_logout_send' ? 'sent' : 'fail', retry_after: 0.01 }),
  () => Registration.verifyCode(session('android'), '123456', { confirmTimeoutMs: 60 }));
  assert.equal(late.error.output.statusCode, 408);
  assert.match(late.error.message, /accountDefence/);
});

test('a second code is asked for by another way, and confirmed', async () => {
  const store = session('android');
  const asked = [];
  const { result, seen, paths } = await against((p, f, n) => {
    if (p === '/register') return n === 1 ? { status: 'fail', reason: 'device_confirm_or_second_code', fallback_methods: ['sms', 'send_sms', 'voice'] } : OK;
    return { status: 'sent' };
  }, () => Registration.verifyCode(store, '111111', { accountDefence: 'code', nextCode: async (q) => { asked.push(q); return '222222'; } }));
  assert.equal(result.login, PHONE);
  assert.deepEqual(paths, ['/register', '/code', '/register']);
  assert.equal(seen[1].fields.method, 'voice');
  assert.equal(seen[2].fields.code, '222222');
  assert.equal(asked[0].method, 'voice');
});

test('sms_required and next_method_required: without a handler the code is asked for and the next try finishes', async () => {
  for (const [reply, method] of [[{ reason: 'sms_required' }, 'sms'], [{ reason: 'next_method_required', next_method: 'voice' }, 'voice'],
    [{ reason: 'next_method_required', fallback_methods: 'passkey,wa_old' }, 'wa_old']]) {
    const store = session('android');
    const { error, seen } = await against((p) => (p === '/register' ? { status: 'fail', ...reply } : { status: 'sent' }),
      () => Registration.verifyCode(store, '111111', {}));
    assert.equal(error.codeRequested, true);
    assert.equal(error.method, method);
    assert.equal(seen[1].fields.method, method);
    assert.equal(store.codeMethod, method);
  }
});

test('/code goes over to the method the server names, and never round in circles', async () => {
  const store = session('android');
  const a = await against((p, f) => (f.method === 'sms' ? { status: 'fail', reason: 'next_method', fallback_methods: ['flash', 'voice'] } : { status: 'sent' }),
    () => Registration.requestSmsCode(store, 'sms', {}));
  assert.equal(a.result.status, 'sent');
  assert.deepEqual(a.seen.map((x) => x.fields.method), ['sms', 'flash']);
  assert.equal(store.codeMethod, 'flash');

  // An iPhone has no flash call.
  const b = await against((p, f) => (f.method === 'sms' ? { status: 'fail', reason: 'next_method', fallback_methods: ['flash', 'voice'] } : { status: 'sent' }),
    () => Registration.requestSmsCode(session('ios'), 'sms', {}));
  assert.deepEqual(b.seen.map((x) => x.fields.method), ['sms', 'voice']);

  const c = await against(() => ({ status: 'fail', reason: 'next_method' }), () => Registration.requestSmsCode(session('ios'), 'sms', {}));
  assert.deepEqual(c.seen.map((x) => x.fields.method), ['sms', 'voice']);
  assert.match(c.error.message, /Registration error/);
});

test('/code can end at the PIN or the old phone, and says the number is registered', async () => {
  const { result } = await against((p) => (p === '/code' ? { status: 'fail', reason: 'security_code' } : OK),
    () => Registration.requestSmsCode(session('android'), 'sms', { twoFactorPin: async () => '123456' }));
  assert.equal(result.verified, true);
  assert.equal(result.login, PHONE);
});

test('a forgotten PIN: kept with the session, refused before its time, reset after', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-')), file = path.join(dir, 's.json');
  const store = session('android');
  const first = await against(() => ({ status: 'fail', reason: 'security_code', wipe_type: 'offline', wipe_token: 'tok+/=',
    wipe_wait: 3600, server_time: 1000, wipe_expiry_time: 1000 + 86400 }),
  () => Registration.verifyCode(store, '123456', {}));
  assert.equal(first.error.reset.state, 'wait');
  assert.match(first.error.message, /allows a reset in 1 h/);
  saveStore(store, file);

  const later = loadStore(file);
  assert.equal(later.pinReset.token, 'tok+/=');
  await assert.rejects(Registration.resetTwoFactorPin(later, {}), /allows it in/);

  later.pinReset.readyAt = Date.now() - 1;
  const done = await against(() => OK, () => Registration.resetTwoFactorPin(later, {}));
  assert.equal(done.result.login, PHONE);
  assert.deepEqual(done.paths, ['/security']);
  assert.equal(done.seen[0].fields.wipe_token, 'tok+/=');
  assert.equal(done.seen[0].fields.reset, 'wipe');
  assert.equal(done.seen[0].fields.code, undefined);
  assert.equal(later.pinReset, null);
});

test('the reset uses the word the server gave, and never starts on its own', async () => {
  const store = session('android');
  const reply = { status: 'fail', reason: 'security_code', reset_method: 'email', wipe_token: 't', wipe_wait: 0 };
  const plain = await against(() => reply, () => Registration.verifyCode(store, '123456', { twoFactorPin: async () => null }));
  assert.deepEqual(plain.paths, ['/register']);
  assert.match(plain.error.message, /can be reset now/);

  const states = [];
  const asked = await against((p) => (p === '/register' ? reply : OK),
    () => Registration.verifyCode(store, '123456', { twoFactorPin: async (i) => { states.push(i.reset.state); return { reset: true }; } }));
  assert.deepEqual(states, ['ready']);
  assert.equal(asked.seen[1].fields.reset, 'email');
});

test('nothing known, expired or not allowed: no request is made', async () => {
  for (const pinReset of [null, { token: null, method: null }, { token: 't', expiresAt: 5 }]) {
    const store = session('android'); store.pinReset = pinReset;
    const r = await against(() => OK, () => Registration.resetTwoFactorPin(store, { force: true }));
    assert.match(r.error.message, /cannot be reset/);
    assert.equal(r.seen.length, 0);
  }
});

test('the PIN goes along with a consent asked for after it', async () => {
  const { seen } = await against((p) => (p === '/register' ? { status: 'fail', reason: 'security_code' }
    : p === '/security' ? { status: 'fail', reason: 'consent', pending: 'dob' } : OK),
  () => Registration.verifyCode(session('android'), '123456', { twoFactorPin: async () => '111222', dateOfBirth: async () => '1985' }));
  const c = seen.find((x) => x.path === '/consent').fields;
  assert.equal(c.security_code, '111222');
  assert.equal(c.dob, '1985');
});

test('the store has no word on the age, and says so once', async () => {
  const { seen, error } = await against((p) => ({ status: 'fail', reason: 'consent', pending: 'app_store_age' }),
    () => Registration.verifyCode(session('android'), '123456', {}));
  const c = seen.filter((x) => x.path === '/consent');
  assert.equal(c.length, 1);
  assert.equal(c[0].fields.android_age_status, 'unknown');
  assert.match(error.message, /age-consent signal/);

  // On an iPhone there is nothing to say: no request.
  const ios = await against(() => ({ status: 'fail', reason: 'consent', pending: 'app_store_age' }),
    () => Registration.verifyCode(session('ios'), '123456', {}));
  assert.deepEqual(ios.paths, ['/register']);
});

test('another consent goes to the caller, with its id and version', async () => {
  const got = [];
  const { seen } = await against((p) => (p === '/register' ? { status: 'fail', reason: 'consent', pending: 'terms', consent_id: 9, consent_version: 3 } : OK),
    () => Registration.verifyCode(session('android'), '123456', { consent: async (q) => { got.push(q); return { context: 'terms', consent_decision: 'yes' }; } }));
  assert.equal(got[0].consentId, 9);
  const c = seen.find((x) => x.path === '/consent').fields;
  assert.deepEqual([c.consent_id, c.consent_version, c.consent_decision, c.context], ['9', '3', 'yes', 'terms']);
});

test('an age WhatsApp does not accept ends it, with the same date only once', async () => {
  const end = await against((p) => (p === '/register' ? { status: 'fail', reason: 'consent', pending: 'dob' } : { status: 'fail', reason: 'consent_underage_block' }),
    () => Registration.verifyCode(session('android'), '123456', { dateOfBirth: '2000-01-01' }));
  assert.match(end.error.message, /does not accept this age/);

  const again = await against(() => ({ status: 'fail', reason: 'consent', pending: 'dob' }),
    () => Registration.verifyCode(session('android'), '123456', { dateOfBirth: '2000-01-01' }));
  assert.equal(again.paths.filter((p) => p === '/consent').length, 1);
});

test('dates of birth', () => {
  const now = new Date('2027-01-02T00:00:00Z');
  for (const good of ['1990-12-31', '2000-02-29', '1985']) assert.equal(Steps.birthDate(good, now), good);
  for (const bad of ['31.12.1990', '2001-02-29', '1990-13-01', '2030-01-01', '1800', '', null, '1990-1-1'])
    assert.throws(() => Steps.birthDate(bad, now), /YYYY-MM-DD/);
});

test('a server that never stops asking is not followed for ever', async () => {
  const r = await against((p) => (p === '/code' ? { status: 'sent' } : { status: 'fail', reason: 'sms_required' }),
    () => Registration.verifyCode(session('android'), '1', { nextCode: async () => '2' }));
  assert.match(r.error.message, /keeps asking/);
  assert.ok(r.seen.length < 40);
});

test('client statics: a refusal is saved for the next command', async () => {
  const sessionDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reg-'));
  const reply = { status: 'fail', reason: 'security_code', wipe_token: 't', wipe_wait: 0 };
  const a = await against((p) => (p === '/code' ? { status: 'sent' } : reply), async () => {
    await WhalibmobClient.requestCode(PHONE, 'sms', { sessionDir });
    await WhalibmobClient.confirmCode(PHONE, '123456', { sessionDir });
  });
  assert.equal(a.error.reset.state, 'ready');
  const b = await against(() => OK, () => WhalibmobClient.resetPin(PHONE, { sessionDir }));
  assert.equal(b.result.login, PHONE);
  const files = fs.readdirSync(path.join(sessionDir, PHONE));
  const saved = JSON.parse(fs.readFileSync(path.join(sessionDir, PHONE, files.find((f) => f === PHONE + '.json'))));
  assert.equal(saved.registered, true);
  assert.equal(saved.codePending, false);
});
