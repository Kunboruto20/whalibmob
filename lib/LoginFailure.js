'use strict';

// What a <failure> means when a login is refused. The same number can say one
// thing to a companion and another to the phone that owns the account.
// `spent`: the session is of no further use, so the client stops retrying.
const COMMON = {
  '400': { spent: false, text: 'generic failure.' },
  '401': { spent: true,  text: 'logged out. The session was unpaired ' +
           'server-side — nothing in the session file can revive it. ' +
           'For a linked device this means it was removed under ' +
           'Linked Devices; for a registered number it means the ' +
           'registration was taken over, usually by verifying the ' +
           'same number on the official app.' },
  '402': { spent: false, text: 'temporarily banned.' },
  // Not a spent session, however much it looks like one.
  '405': { spent: false, text: 'client outdated.' },
  '409': { spent: true,  text: 'bad user agent — the client identified ' +
           'itself in a way the server rejects.' },
  '413': { spent: false, text: 'auth token expired.' },
  '414': { spent: false, text: 'auth token invalid.' },
  '415': { spent: false, text: 'not found.' },
  '500': { spent: false, text: 'server error — worth retrying.' },
  '503': { spent: false, text: 'service unavailable — worth retrying.' }
};

const COMPANION = {
  // The session is fine; it is how it introduced itself that was refused.
  '409': { spent: false, text: COMMON['409'].text },
  '403': { spent: true,  text: "the account's primary device is gone " +
           '— it is no longer a multi-device account.' },
  '406': { spent: true,  text: 'banned.' }
};

const PHONE = {
  '403': { spent: true,  text: 'WhatsApp blocked this account for a policy violation.' },
  '406': { spent: true,  text: 'the server wants a new login — register the number again.' },
  '416': { spent: true,  text: 'refused over a violation tied to another account.' }
};

// The refusals a companion comes back from on its own: the server having a bad
// minute, or a login token to be issued again. Any other would be the same the
// next time.
const COMPANION_RETRIES = ['413', '414', '500', '503'];

/** Whether the client should connect again by itself after this refusal. */
function reconnectsAfter(reason, companion) {
  if (companion) return COMPANION_RETRIES.includes(String(reason));
  const known = describeFailure(reason, false);
  return !(known && known.spent);
}

function describeFailure(reason, companion) {
  const own = companion ? COMPANION : PHONE;
  return own[reason] || COMMON[reason] || null;
}

// What the server said beside the number. Only what it sent is there.
const DETAILS = {
  message:         ['message'],
  violationType:   ['violation_type', 'vt'],
  violationReason: ['violation_reason'],
  appealToken:     ['appeal_token'],
  url:             ['url']
};

function failureDetails(attrs) {
  const out = {};
  for (const [key, names] of Object.entries(DETAILS)) {
    const name = names.find(n => attrs && attrs[n] != null && String(attrs[n]) !== '');
    if (name) out[key] = String(attrs[name]);
  }
  return out;
}

module.exports = { describeFailure, reconnectsAfter, failureDetails };
