# Two-Step Verification (2FA PIN)

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)

---

Two-step verification puts a six-digit PIN on the account. WhatsApp asks for it
whenever the number is registered again on a new device, on top of the SMS or
voice code.

That makes it the strongest protection the account has against takeover. The
common scam is to trick the owner into forwarding the six-digit registration
code ("I sent you a code by mistake, can you send it back?"). With a PIN set,
the code alone is not enough: whoever has it still cannot register the number
without the PIN, and the PIN is never sent by SMS.

whalibmob can read, set, change and remove the PIN on a **primary** account
(one registered with `sms`, `voice`, `wa_old`, `flash` or `email_otp`) — from
Node.js or from the `wa` CLI.

> [!NOTE]
> This is the account's own PIN, set on a live, connected session. It is not the
> same as the `twoFactorPin` handler used while registering: that one *answers*
> the server when a number that already has a PIN is registered again (see
> [Registration](registration.md)). This page is about *setting* the PIN in the
> first place, typically right after a fresh registration.

> [!IMPORTANT]
> Primary (mobile) sessions only. A companion link (QR or pairing code) cannot
> read or change the PIN — the call is refused with `405` before anything is sent,
> the same as the account email.

---

## From the `wa` CLI

Register the number, connect, then use `/2fa`:

```sh
wa> /2fa status
  two-step   disabled

wa> /2fa set 123456
  two-step PIN set (enabled)

wa> /2fa status
  two-step   enabled

wa> /2fa remove
  two-step PIN removed

wa> /2fa status
  two-step   disabled
```

| Command | What it does |
|---|---|
| `/2fa status` | Shows whether a PIN is set (and the recovery email, when one comes back) |
| `/2fa set <pin>` | Sets or changes the PIN. Exactly six digits; spaces are ignored |
| `/2fa set <pin> <email>` | Same, and sends a recovery email alongside the PIN |
| `/2fa remove` | Turns two-step verification off |

`/2fa` on its own is the same as `/2fa status`.

> [!TIP]
> After any change, run `/2fa status` once. It asks the server again, so it shows
> what the account really has, not what was just typed.

---

## From Node.js

```js
// what the account has now
const st = await client.getTwoStepStatus()
// st → { enabled: false, email: null }

// set (or change) the PIN
await client.setTwoStepPin('123456')
// → { enabled: true, email: null }

// set the PIN and a recovery email in one call
await client.setTwoStepPin('123456', { email: 'name@example.com' })
// → { enabled: true, email: 'name@example.com' }

// turn it off
await client.removeTwoStepPin()
// → { enabled: false, email: null }
```

| Method | Returns |
|---|---|
| `getTwoStepStatus()` | `Promise<{ enabled: boolean, email: string \| null }>` |
| `setTwoStepPin(pin, opts?)` | Same shape. `pin` is six digits; `opts.email` is an optional recovery address (max 320 characters) |
| `removeTwoStepPin()` | Same shape, `enabled: false` |

A PIN that is not exactly six digits is rejected locally with `400` and nothing
is sent. Leading zeroes are kept: `'012345'` is sent as `012345`.

The server never sends the PIN back. `getTwoStepStatus()` only tells you whether
one is set.

---

## Example: secure a freshly registered number

Register the number first (see [Registration](registration.md) or the CLI's
`wa registration`), then run this once to put a PIN on it:

```js
'use strict'

const path = require('path')
const os   = require('os')
const { once } = require('events')
const { WhalibmobClient } = require('whalibmob')

const PHONE = '919634847671'          // the number you registered, digits only
const PIN   = process.env.WA_2FA_PIN  // six digits, kept out of the source
const EMAIL = process.env.WA_2FA_EMAIL || null  // optional recovery address

async function main() {
  if (!/^\d{6}$/.test(String(PIN || ''))) {
    throw new Error('Set WA_2FA_PIN to six digits')
  }

  const client = new WhalibmobClient({
    sessionDir: path.join(os.homedir(), 'whalibmob_auth')
  })

  // listen before connecting, so the event cannot be missed
  const connected = once(client, 'connected')
  await client.init(PHONE)
  await connected

  const before = await client.getTwoStepStatus()
  console.log('two-step before:', before.enabled ? 'enabled' : 'disabled')

  await client.setTwoStepPin(PIN, EMAIL ? { email: EMAIL } : undefined)

  // ask the server again instead of trusting the call's own answer
  const after = await client.getTwoStepStatus()
  console.log('two-step after: ', after.enabled ? 'enabled' : 'disabled')
  if (!after.enabled) throw new Error('The server did not keep the PIN')

  await client.disconnect()
}

main().catch(err => {
  console.error(err.message)
  process.exit(1)
})
```

Run it with the PIN in the environment, not on the command line history of a
shared machine:

```sh
WA_2FA_PIN=123456 node secure-account.js
```

Keep the PIN somewhere safe. If it is lost, the account can only be recovered
with the email bound to it (see
[Account Email](profile-privacy.md#account-email-recovery-address)), or by waiting
out WhatsApp's reset period.

---

## Errors

The PIN calls share the account channel with the email flow, so they fail the
same way:

| Error | Meaning |
|---|---|
| `400` | The PIN is not six digits (checked locally, nothing sent) |
| `405` | The session is a companion link, not a primary account |
| `428` | Not connected |
| `403` | The server does not allow the change for this account |
| `EMAIL_IQ_TIMEOUT` | No reply within 32 seconds — **outcome unknown** |
| `EMAIL_IQ_DISCONNECTED` | The connection closed before the reply — **outcome unknown** |
| `EMAIL_IQ_UNCERTAIN` | A reply came back that could not be matched — **outcome unknown** |

When the outcome is unknown, call `getTwoStepStatus()` before trying again.

---

## On the wire

For reference, these are the stanzas exchanged on a live primary session. All
three use the account namespace, the same one the email methods use.

Read the status:

```xml
<iq type="get" xmlns="urn:xmpp:whatsapp:account" to="s.whatsapp.net">
  <2fa/>
</iq>

<!-- no PIN set -->
<iq type="result"><2fa/></iq>

<!-- PIN set: an empty <code/> echo, the PIN itself is never returned -->
<iq type="result"><2fa><code/></2fa></iq>
```

Set the PIN (optionally with `<email>` next to `<code>`):

```xml
<iq type="set" xmlns="urn:xmpp:whatsapp:account" to="s.whatsapp.net">
  <2fa>
    <code>123456</code>
  </2fa>
</iq>

<!-- success -->
<iq type="result"/>
```

Remove it — the same request with an empty code:

```xml
<iq type="set" xmlns="urn:xmpp:whatsapp:account" to="s.whatsapp.net">
  <2fa>
    <code></code>
  </2fa>
</iq>

<!-- success -->
<iq type="result"/>
```
