'use strict';

// The outer form of an iOS registration request, checked against a real-device
// capture (WA 2.26.48.76): the ENC padding is percent-escaped, and &H= is the
// App Attest assertion JSON as unpadded base64url. Android keeps its raw form.

const test   = require('node:test');
const assert = require('node:assert/strict');
const https  = require('node:https');
const { EventEmitter } = require('node:events');

const Registration = require('../lib/Registration');
const { iosAssertionParam } = require('../lib/Attestation');
const { createNewStore }    = require('../lib/Store');
const { IOS_DEVICE, ANDROID_DEVICE_PROFILES } = require('../lib/constants');
const { buildEncBody } = Registration._verify;

const IOS     = { os: 'ios' };
const ANDROID = { os: 'android' };

test('the iOS ENC padding is escaped, whatever its length', () => {
  assert.equal(buildEncBody('ab-_', IOS), 'ENC=ab-_');
  assert.equal(buildEncBody('ab_=', IOS), 'ENC=ab_%3D');
  assert.equal(buildEncBody('a-==', IOS), 'ENC=a-%3D%3D');
  assert.equal(buildEncBody('a-==', IOS, 'eyJ9'), 'ENC=a-%3D%3D&H=eyJ9');
});

test('the Android ENC form is left as it was', () => {
  assert.equal(buildEncBody('a-==', ANDROID), 'ENC=a-==');
  assert.equal(buildEncBody('a-==', ANDROID, 'sig'), 'ENC=a-==&H=sig');
});

// Plaintext size -> Content-Length pairs of the capture. The attested ones
// exclude "&H=" and its value.
test('the iOS body length matches the captured Content-Length', () => {
  const captured = [[2170, 2968], [670, 968], [642, 924], [422, 634], [489, 720],
    [634, 920], [577, 844], [1541, 2126], [772, 1104], [771, 1096], [2022, 2764]];
  for (const [plain, length] of captured) {
    // 32-byte ephemeral key + ciphertext + 16-byte tag
    const enc = Buffer.alloc(plain + 48).toString('base64');
    assert.equal(buildEncBody(enc, IOS).length, length, plain + ' plaintext bytes');
  }
});

test('the iOS assertion is unpadded base64url JSON with escaped slashes', () => {
  const value = iosAssertionParam('ab+c/d==');
  assert.match(value, /^[A-Za-z0-9_-]+$/);
  assert.equal(Buffer.from(value, 'base64url').toString(), '{"assertion":"ab+c\\/d=="}');
});

async function postedBody(device) {
  const original = https.request;
  let sent = null;
  https.request = (opts, cb) => {
    const req = new EventEmitter();
    req.write = (buf) => { sent = { body: buf.toString(), length: opts.headers['Content-Length'] }; };
    req.end = () => setImmediate(() => {
      const res = new EventEmitter();
      res.statusCode = 200;
      res.headers = {};
      cb(res);
      res.emit('data', Buffer.from('{"status":"ok"}'));
      res.emit('end');
    });
    return req;
  };
  const saved = {};
  for (const k of ['WA_VERSION', 'WA_FRIDA_HOST', 'SOCKS_PROXY']) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.WA_VERSION = '2.26.49.75';
  try {
    const store = createNewStore('40711111111');
    store.device = Object.assign({ business: false }, device);
    await Registration.checkIfRegistered(store);
    return sent;
  } finally {
    https.request = original;
    for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
}

test('what is posted carries no raw "=" on iOS and a matching Content-Length', async () => {
  const ios = await postedBody(IOS_DEVICE);
  assert.match(ios.body, /^ENC=[A-Za-z0-9_-]+(%3D){0,2}$/);
  assert.equal(ios.length, Buffer.byteLength(ios.body));

  const android = await postedBody(ANDROID_DEVICE_PROFILES['samsung-a16-5g']);
  assert.match(android.body, /^ENC=[A-Za-z0-9_-]+={0,2}$/);
});
