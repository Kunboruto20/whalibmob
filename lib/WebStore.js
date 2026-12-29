'use strict';

// Session state for a WhatsApp Web (companion) link.

const fs      = require('fs');
const path    = require('path');
const crypto  = require('crypto');

const { createNewStore, storeToJson, storeFromJson } = require('./Store');
const { WEB_VERSION_FALLBACK, WEB_BROWSER } = require('./constants');
const { generateEphemeralKeyPair } = require('./PairingCode');
const { writeFileAtomic } = require('./atomicWrite');

function webSessionPath(sessionDir, phoneNumber) {
  return path.join(sessionDir, `${String(phoneNumber).replace(/\D/g, '')}.web.json`);
}

function createNewWebStore(phoneNumber) {
  const store = createNewStore(phoneNumber);

  store.mode                    = 'web';
  store.registered              = false;
  store.advSecretKey            = null;
  store.pairingCode             = null;
  store.pairingRef              = null;
  store.lidDbMigrated           = true;
  store.pairingEphemeralKeyPair = generateEphemeralKeyPair();
  store.me                      = null;
  store.deviceIndex             = 0;
  store.platform                = null;
  store.webVersion              = WEB_VERSION_FALLBACK.slice();
  store.browser                 = WEB_BROWSER.slice();
  store.syncFullHistory         = true;

  return store;
}

function webStoreToJson(store) {
  const base = storeToJson(store);
  return Object.assign(base, {
    mode:        'web',
    advSecretKey: store.advSecretKey || null,
    pairingCode:  store.pairingCode  || null,
    // The ref the server issued for the pending code; the notification that
    // completes the exchange has to name the same one.
    pairingRef:   store.pairingRef   || null,
    lidDbMigrated: store.lidDbMigrated !== false,
    pairingEphemeralKeyPair: store.pairingEphemeralKeyPair ? {
      private: store.pairingEphemeralKeyPair.private.toString('base64'),
      public:  store.pairingEphemeralKeyPair.public.toString('base64')
    } : null,
    me:          store.me          || null,
    deviceIndex: store.deviceIndex || 0,
    platform:    store.platform    || null,
    webVersion:  store.webVersion  || WEB_VERSION_FALLBACK.slice(),
    browser:     store.browser     || WEB_BROWSER.slice(),
    syncFullHistory: store.syncFullHistory !== false,
    // The NCT salt (base64) a cstoken is derived from, received over app state
    // or in a history sync.
    nctSalt:     store.nctSalt     || null,
    // Kept from a history sync.
    companionMetaNonce:    store.companionMetaNonce    || null,
    lidMigrationTimestamp: store.lidMigrationTimestamp || 0
  });
}

function webStoreFromJson(obj) {
  const store = storeFromJson(obj);

  store.mode         = 'web';
  store.advSecretKey = obj.advSecretKey || null;
  store.pairingCode  = obj.pairingCode  || null;
  store.pairingRef   = obj.pairingRef   || null;
  store.lidDbMigrated = obj.lidDbMigrated !== false;
  store.pairingEphemeralKeyPair = obj.pairingEphemeralKeyPair
    ? {
        private: Buffer.from(obj.pairingEphemeralKeyPair.private, 'base64'),
        public:  Buffer.from(obj.pairingEphemeralKeyPair.public, 'base64')
      }
    // A store written before this field existed still needs a usable key pair;
    // it is only ever consumed inside a single pairing attempt.
    : generateEphemeralKeyPair();
  store.me          = obj.me          || null;
  store.deviceIndex = obj.deviceIndex || 0;
  store.platform    = obj.platform    || null;
  store.webVersion  = obj.webVersion  || WEB_VERSION_FALLBACK.slice();
  store.browser     = obj.browser     || WEB_BROWSER.slice();
  store.syncFullHistory = obj.syncFullHistory !== false;
  store.nctSalt     = obj.nctSalt     || null;
  store.companionMetaNonce    = obj.companionMetaNonce    || null;
  store.lidMigrationTimestamp = obj.lidMigrationTimestamp || 0;

  return store;
}

function saveWebStore(store, filePath) {
  if (!store) return;
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  writeFileAtomic(filePath, JSON.stringify(webStoreToJson(store), null, 2));
}

function loadWebStore(filePath) {
  if (!fs.existsSync(filePath)) return null;
  // A file that cannot be read right now is not a session that is gone.
  const raw = fs.readFileSync(filePath, 'utf8');
  try {
    return webStoreFromJson(JSON.parse(raw));
  } catch (_) {
    return null;
  }
}

module.exports = {
  createNewWebStore,
  saveWebStore,
  loadWebStore,
  webStoreToJson,
  webStoreFromJson,
  webSessionPath
};
