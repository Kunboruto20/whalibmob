'use strict';
// The key a phone seals its settings with, renewed as the app does: when it is a
// month old, and when a device it was given to is no longer linked.
const crypto = require('node:crypto');
const fs = require('node:fs');
const { dbg } = require('../logger');

const DAY = 24 * 60 * 60 * 1000;
const AGE_PROP = 14488, AGE_DAYS = 30;

const epochOf = hex => parseInt(hex.slice(4), 16);

// The newest account of the linked devices this phone holds.
function advState(saved) {
    const all = [saved.transaction && saved.transaction.state, saved.reservationFloor, saved.adv].filter(s => s && Number.isSafeInteger(s.rawId));
    return all.reduce((best, s) => (!best || s.currentIndex > best.currentIndex ? s : best), null);
}

// Whether a device the key was made for is gone. Those linked since have an
// index above the one it was made under, and were given the key at linking.
function lostDevice(fingerprint, state, indexes) {
    if (!fingerprint || !Array.isArray(fingerprint.deviceIndexes)) return false;
    if (fingerprint.rawId !== state.rawId) return true;
    const expected = new Set(fingerprint.deviceIndexes);
    for (let i = fingerprint.currentIndex + 1; i <= state.currentIndex; i++) expected.add(i);
    return expected.size !== indexes.size || [...expected].some(i => !indexes.has(i));
}

/**
 * Before a settings change goes out: make a new key when the one in use has run
 * its time, and give it to every linked device. Resolves to why it was renewed,
 * or null.
 */
async function ensure(client, now = Date.now()) {
    const { loadKeys, writeKeys } = require('../PrimaryBootstrap');
    const { journalFile } = require('../PrimaryLinking');
    if (client._mode !== 'mobile' || !client._store || !fs.existsSync(journalFile(client))) return null;
    const ring = loadKeys(client), entries = Object.entries(ring.keys);
    if (!entries.length) return null;
    const [newest, key] = entries.reduce((a, b) => (b[1].timestamp > a[1].timestamp ? b : a));
    const old = now - key.timestamp > (client.abPropInt(AGE_PROP, AGE_DAYS) || AGE_DAYS) * DAY;
    // Who is linked is asked once, and again when it may have changed.
    if (!old && client._ownDevicesSeen) return null;
    const linking = client._primaryLinkingForSession();
    if (linking.active) return null;
    const state = advState(linking.journal.snapshot());
    if (!state) return null;
    const own = (await linking.queryOwn()).devices, companions = own.filter(d => d.id !== 0);
    client._ownDevicesSeen = true;
    const indexes = new Set([0, ...companions.map(d => d.keyIndex)]);
    const why = old ? 'age' : lostDevice(key.fingerprint, state, indexes) ? 'removed' : null;
    if (!why) return null;

    const { trusted, send, keyShareMessage } = require('./CompanionRequests');
    const jids = companions.map(d => `${client._store.phoneNumber}:${d.id}@s.whatsapp.net`);
    for (let i = 0; i < jids.length; i++) {
        if (!await trusted(client, jids[i], companions[i].id)) {
            dbg('[DBG] SETTINGS_KEY not renewed: device ' + companions[i].id + ' was not linked by this phone');
            return null;
        }
    }
    const epoch = Math.max(...entries.map(([hex]) => epochOf(hex))) + 1;
    if (epoch > 0xffffffff) return null;
    const hex = '0000' + epoch.toString(16).padStart(8, '0');
    const made = { keyData: crypto.randomBytes(32).toString('base64'), timestamp: Math.max(now, key.timestamp + 1),
        fingerprint: { rawId: state.rawId, currentIndex: state.currentIndex, deviceIndexes: [...indexes].sort((a, b) => a - b) }, source: 'primary_bootstrap' };
    // Kept first: a device that misses it can then ask for it.
    writeKeys(ring, { ...ring.keys, [hex]: made });
    for (const jid of jids) await send(client, jid, keyShareMessage([[hex, made]]));
    dbg('[DBG] SETTINGS_KEY renewed (' + why + '), ' + newest + ' → ' + hex + ', given to ' + jids.length + ' device(s)');
    return why;
}

module.exports = { ensure, lostDevice, advState };
