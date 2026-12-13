'use strict';

// Saving freshly fetched Android token material where it cannot be written
// must say what to change, not surface a bare ENOENT.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { ensureAndroidMaterial } = require('../lib/Registration')._token;
const PlayStore  = require('../lib/PlayStore');
const AndroidApk = require('../lib/AndroidApk');

test('an unwritable material path fails with APK_MATERIAL_UNWRITABLE and names the variables', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-material-write-'));
  // A regular file where a folder is expected: mkdir fails on every platform.
  const blocker = path.join(dir, 'not-a-folder');
  fs.writeFileSync(blocker, '');
  const saved = {
    env: process.env.WA_ANDROID_APK_MATERIAL,
    download: PlayStore.downloadApk,
    extract: AndroidApk.extractMaterial,
    toJson: AndroidApk.materialToJson
  };
  t.after(() => {
    if (saved.env === undefined) delete process.env.WA_ANDROID_APK_MATERIAL;
    else process.env.WA_ANDROID_APK_MATERIAL = saved.env;
    PlayStore.downloadApk = saved.download;
    AndroidApk.extractMaterial = saved.extract;
    AndroidApk.materialToJson = saved.toJson;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  process.env.WA_ANDROID_APK_MATERIAL = path.join(blocker, 'sub', 'android-apk-material.json');
  PlayStore.downloadApk = async () => ({ base: Buffer.alloc(0), splits: [], versionName: '2.0.0', versionCode: 1 });
  AndroidApk.extractMaterial = () => ({});
  AndroidApk.materialToJson = () => ({});

  await assert.rejects(ensureAndroidMaterial({ onProgress() {} }, { os: 'android', business: false }), (err) => {
    assert.equal(err.code, 'APK_MATERIAL_UNWRITABLE');
    assert.match(err.message, /WA_SESSION_DIR/);
    assert.match(err.message, /WA_ANDROID_APK_MATERIAL/);
    assert.ok(err.cause, 'keeps the original error');
    return true;
  });
});
