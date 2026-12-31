'use strict';

// Reads the flash call out of the phone's call log, as the app does, when wa
// runs in Termux on the phone that rings (Termux:API and its call log permission).
const { execFile } = require('node:child_process');

const READ_TIMEOUT_MS = 4000;
const POLL_MS = 1000;

// The latest calls, or null when this machine has no call log to read.
function readCalls() {
  return new Promise((resolve) => {
    execFile('termux-call-log', ['-l', '5'], { timeout: READ_TIMEOUT_MS }, (err, stdout) => {
      if (err) return resolve(null);
      try {
        const list = JSON.parse(stdout);
        resolve(Array.isArray(list) ? list.map((c) => ({ number: String(c.phone_number || ''), date: String(c.date || '') })) : null);
      } catch (_) { resolve(null); }
    });
  });
}

const keyOf = (call) => call.date + '|' + call.number;

// Polls until `until` (ms) for a call that is not among `before` and that
// `matches` accepts; its number, or null.
async function waitForCall({ before, matches, until, stopped = () => false, read = readCalls, pollMs = POLL_MS }) {
  const seen = new Set(before.map(keyOf));
  while (!stopped() && Date.now() < until) {
    const call = (await read() || []).find((c) => !seen.has(keyOf(c)) && matches(c.number));
    if (call) return call.number.replace(/\D/g, '');
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  return null;
}

// A line that is only a phone number, as pasted from a call log.
function bareNumber(line) {
  const digits = line.replace(/\D/g, '');
  return /^\+?[\d ().-]+$/.test(line) && digits.length >= 6 ? digits : null;
}

module.exports = { readCalls, waitForCall, bareNumber };
