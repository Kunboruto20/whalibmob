'use strict';

// What a registration answer asks for before the number is ours: a code by
// another way, a yes on the phone that has the number, the two-step PIN or its
// reset, a date of birth. Registration.js sends the requests; this file reads
// the answers and decides.

const { Boom } = require('@hapi/boom');

const MAX_STEPS = 12;

// Ways a code can come that can be confirmed here. The server also names
// others (send_sms, passkey, password…), which need the app or the SIM.
const CODE_METHODS = ['sms', 'voice', 'flash', 'wa_old', 'email_otp'];

// How long the old phone is waited for, and how often it is asked about when
// the server names no time itself.
const CONFIRM_TIMEOUT_MS = 10 * 60 * 1000;
const CONFIRM_POLL_S     = 10;
const CONFIRM_MAX_POLL_S = 60;

const isOk = (r) => !!r && /^(ok|sent|verified)$/.test(String(r.status || ''));

const reasonOf = (r) => String((r && r.reason) || '').toLowerCase();

// The server writes a list as an array, or as one string with commas.
function listOf(value) {
  const list = Array.isArray(value) ? value : String(value == null ? '' : value).split(',');
  return list.map((v) => String(v).trim().toLowerCase()).filter(Boolean);
}

/**
 * The way the next code should come: the one the server names first, then its
 * recommended and fallback lists, then a plain SMS or voice call. Null when
 * nothing is left to try.
 */
function nextCodeMethod(response, tried, device) {
  const done  = new Set(listOf(tried));
  const android = !!device && device.os === 'android';
  const can   = (m) => CODE_METHODS.includes(m) && !done.has(m) && (m !== 'flash' || android);
  const r     = response || {};
  const reason = reasonOf(r);
  if (reason === 'sms_required') return 'sms';
  const named = [...listOf(r.next_method), ...listOf(r.recommended_method), ...listOf(r.fallback_methods)];
  return named.find(can) || ['sms', 'voice'].find(can) || null;
}

/** What an answer wants: done | captcha | pin | confirm | code | consent | fail. */
function stepOf(response) {
  const r = response || {};
  const reason  = reasonOf(r);
  const pending = typeof r.pending === 'string' ? r.pending.toLowerCase() : '';
  if (isOk(r)) return 'done';
  if ((r.image_blob && String(r.image_blob).length) || (r.audio_blob && String(r.audio_blob).length)) return 'captcha';
  if (reason === '2fa_required' || reason === 'security_code' || reason === 'two_factor_required') return 'pin';
  if (reason === 'device_confirm_or_second_code') return 'confirm';
  if (reason === 'second_code' || reason === 'sms_required' ||
      reason === 'next_method' || reason === 'next_method_required') return 'code';
  if (reason === 'consent' || reason === 'app_store_age' ||
      /^(dob|app_store_age)$/.test(pending)) return 'consent';
  return 'fail';
}

// ── The forgotten PIN ───────────────────────────────────────────────────────

/** Keep what an answer says about resetting the PIN; later commands need it. */
function rememberPinReset(store, response) {
  const r = response || {};
  if (!store || (!r.wipe_token && !r.wipe_type && !r.reset_method)) return null;
  const seconds = (v) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) ? n : null; };
  const wait   = seconds(r.wipe_wait);
  const server = seconds(r.server_time);
  const expiry = seconds(r.wipe_expiry_time);
  store.pinReset = {
    method: r.reset_method ? String(r.reset_method) : null,
    type:   r.wipe_type    ? String(r.wipe_type)    : null,
    token:  r.wipe_token   ? String(r.wipe_token)   : null,
    at:      Date.now(),
    readyAt: wait !== null && wait >= 0 ? Date.now() + wait * 1000 : null,
    // Counted from the server's clock, which may not be ours.
    expiresAt: expiry ? (server ? Date.now() + (expiry - server) * 1000 : expiry * 1000) : null
  };
  return store.pinReset;
}

/** Whether the PIN can be reset now: { state, waitMs, type, method }. */
function pinResetState(store, now) {
  const p = store && store.pinReset;
  const at = now == null ? Date.now() : now;
  if (!p) return { state: 'unknown', waitMs: null, type: null, method: null };
  const out = { type: p.type || null, method: p.method || null, waitMs: null };
  if (p.expiresAt && at > p.expiresAt) return { state: 'expired', ...out };
  if (!p.token && !p.method)           return { state: 'not_allowed', ...out };
  if (p.readyAt && at < p.readyAt)     return { state: 'wait', ...out, waitMs: p.readyAt - at };
  return { state: 'ready', ...out };
}

function inWords(ms) {
  const min = Math.ceil(ms / 60000);
  if (min < 60)        return min + ' min';
  if (min < 48 * 60)   return Math.ceil(min / 60) + ' h';
  return Math.ceil(min / 1440) + ' days';
}

// ── Age and consent ─────────────────────────────────────────────────────────

/** A date of birth as the form carries it: YYYY-MM-DD, or the year alone. */
function birthDate(input, now) {
  const today = now || new Date();
  const text = input instanceof Date
    ? (isNaN(input) ? '' : input.toISOString().slice(0, 10)) : String(input == null ? '' : input).trim();
  const m = /^(\d{4})(?:-(\d{2})-(\d{2}))?$/.exec(text);
  const bad = () => new Boom('date of birth: write it as YYYY-MM-DD, for example 1990-12-31', { statusCode: 400 });
  if (!m) throw bad();
  const year = Number(m[1]);
  if (year < 1900 || year > today.getUTCFullYear()) throw bad();
  if (!m[2]) return m[1];
  const d = new Date(Date.UTC(year, Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3]) || d > today) throw bad();
  return text;
}

// The answers that end it: nothing typed here changes them.
const CONSENT_ENDS = {
  consent_underage_block: 'WhatsApp does not accept this age.',
  consent_impossible_age: 'WhatsApp says the date of birth given is not possible.',
  consent_parent_block:   'a parent or guardian blocked this account.',
  consent_minor:          'the account belongs to a minor and needs a parent or guardian, which only the app can set up.',
  consent_parent_linking_ineligible: 'this number cannot be linked to a parent account.',
  consent_parent_linking_already_registered: 'this number is already linked to a parent account.'
};

// What the failures with no step of their own mean.
const REASONS = {
  stale:                   'the code is too old. Ask for a new one.',
  missing:                 'the code expired or was already used. Ask for a new one.',
  mismatch:                'wrong code.',
  incorrect:               'wrong code.',
  not_allowed:             'WhatsApp does not allow it for this number.',
  reset_too_soon:          'it is too early to reset the PIN.',
  too_many_guesses:        'too many wrong attempts.',
  guessed_too_fast:        'the attempts came too fast.',
  temporarily_unavailable: 'WhatsApp cannot do it right now. Try again later.'
};

function explain(reason) {
  return CONSENT_ENDS[reason] || REASONS[reason] || null;
}

function waitOf(response) {
  const n = Number((response && (response.guess_wait || response.retry_after)) || 0);
  return n > 0 ? n : 0;
}

function refusal(what, response, statusCode) {
  const reason = reasonOf(response);
  const wait   = waitOf(response);
  const err = new Boom(what + ': ' + (explain(reason) || reason || (response && response.status) || JSON.stringify(response)) +
    (reason && explain(reason) ? ' (' + reason + ')' : '') +
    (wait ? ' Wait ' + inWords(wait * 1000) + ' before the next try.' : ''), { statusCode });
  err.reason     = reason || null;
  err.retryAfter = wait || null;
  err.raw        = response;
  return err;
}

module.exports = {
  MAX_STEPS, CODE_METHODS, CONFIRM_TIMEOUT_MS, CONFIRM_POLL_S, CONFIRM_MAX_POLL_S,
  isOk, reasonOf, listOf, nextCodeMethod, stepOf, rememberPinReset, pinResetState, inWords,
  birthDate, explain, refusal, CONSENT_ENDS
};
