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
(one registered with `sms`, `voice`, `wa_old`, `flash` or `email_otp`), and bind
a verified recovery email next to it — from Node.js or from the `wa` CLI.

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

Register the number and connect. Then:

> [!NOTE]
> **How to read the examples below.** A line that starts with `wa>` is what you
> type. The indented lines under it are what whalibmob prints back — you do not
> type those. The `# ←` comments in the first example explain each line; they are
> not part of the output.

**PIN only**

```sh
wa> /2fa set 123456              # ← you type this: set the PIN to 123456
  two-step PIN set (enabled)     # ← whalibmob answers: the PIN is now active

wa> /2fa status                  # ← you type this: check the account
  two-step   enabled             # ← a PIN is set on the account
  email      none                # ← no recovery email is bound yet
```

**PIN and a recovery email** — the PIN is set, the address is bound and a
six-digit code is sent to it. Read the code from the inbox and submit it:

```sh
wa> /2fa set 123456 name@example.com
  two-step PIN set (enabled)
  recovery email bound: name@example.com
  code sent — check the inbox, then:  /2fa verify <code>

wa> /2fa verify 298409
  recovery email verified: name@example.com
  confirmed  yes

wa> /2fa status
  two-step   enabled
  email      name@example.com
  verified   yes
  confirmed  yes
```

**Turn it off**

```sh
wa> /2fa remove
  two-step PIN removed

wa> /2fa status
  two-step   disabled
  email      name@example.com
  verified   yes
  confirmed  yes
```

Removing the PIN leaves the recovery email in place.

**What the answers mean**

| whalibmob prints | Meaning |
|---|---|
| `two-step PIN set (enabled)` | The server accepted the PIN; two-step verification is on |
| `two-step PIN removed` | The server accepted the removal; two-step verification is off |
| `two-step   enabled` | A PIN is set on the account |
| `two-step   disabled` | No PIN is set |
| `email      none` | No recovery email is bound |
| `email      name@example.com` | This address is bound as the recovery email |
| `verified   yes` / `no` | Whether the emailed code was accepted for that address |
| `confirmed  yes` / `no` | Whether ownership of the address was confirmed after the code |
| `recovery email bound: …` | The address was bound and a code is on its way to its inbox |
| `code sent — check the inbox, then: /2fa verify <code>` | Your next step: type `/2fa verify` and the code from the email |
| `recovery email verified: …` | The code matched; the email is verified |
| `code not accepted` | Wrong or expired code — check it, or ask for a new one with `/email request` |

A fully protected account shows `two-step enabled`, an `email` address,
`verified yes` and `confirmed yes`.

**All commands**

| Command | What it does |
|---|---|
| `/2fa status` | Shows whether a PIN is set, and the recovery email with its verified/confirmed state |
| `/2fa set <pin>` | Sets or changes the PIN. Exactly six digits; spaces are ignored |
| `/2fa set <pin> <email>` | Sets the PIN, binds the email and sends a code to it |
| `/2fa verify <code>` | Submits the emailed code and confirms the email. `298-409` and `298409` both work |
| `/2fa remove` | Turns two-step verification off |

`/2fa` on its own is the same as `/2fa status`.

> [!TIP]
> The emailed code expires after a few minutes. If `/2fa verify` says the code
> was not accepted, ask for a fresh one with `/email request` and verify that one.

> [!TIP]
> After any change, run `/2fa status` once. It asks the server again, so it shows
> what the account really has, not what was just typed.

---

## From Node.js

```js
// what the account has now
const st = await client.getTwoStepStatus()
// st → { enabled: false, email: null }

// PIN only
await client.setTwoStepPin('123456')
// → { enabled: true, email: null, emailCodeSent: false }

// PIN and a recovery email: the PIN is set, the address is bound and a code
// is emailed to it
await client.setTwoStepPin('123456', { email: 'name@example.com' })
// → { enabled: true, email: 'name@example.com', emailCodeSent: true }

// once the code arrives in the inbox
const r = await client.verifyTwoStepEmail('298409')
// r → { verified: true, confirmed: true, email: 'name@example.com' }

// the recovery email on its own, at any time
await client.getEmailStatus()
// → { email: 'name@example.com', verified: true, confirmed: true }

// turn the PIN off (the email stays)
await client.removeTwoStepPin()
// → { enabled: false, email: null }
```

| Method | Returns |
|---|---|
| `getTwoStepStatus()` | `{ enabled, email }` — whether a PIN is set. For the recovery email use `getEmailStatus()` |
| `setTwoStepPin(pin, opts?)` | `{ enabled, email, emailCodeSent }`. `pin` is six digits. `opts.email` binds a recovery address (max 320 characters) and emails it a code; `opts.lg` / `opts.lc` pick the language of that email (default `en` / `US`) |
| `verifyTwoStepEmail(code)` | `{ verified, confirmed, email }`, plus `waitTimeSeconds` when the server asks you to wait. A wrong code stops there, nothing is confirmed |
| `removeTwoStepPin()` | `{ enabled: false, email: null }` |

A PIN that is not exactly six digits, or an email longer than 320 characters, is
rejected locally with `400` before anything is sent. Leading zeroes are kept:
`'012345'` is sent as `012345`.

With an email, the PIN is set first. If binding the email or sending its code
then fails, the PIN stays set and the error carries `err.pinSet = true`; retry
the email alone with `setEmail()` and `requestEmailCode()` (see
[Account Email](profile-privacy.md#account-email-recovery-address)).

The server never sends the PIN back. `getTwoStepStatus()` only tells you whether
one is set.

---

## Example: secure a freshly registered number

Register the number first (see [Registration](registration.md) or the CLI's
`wa registration`), then run this once. It sets the PIN and, when an email is
given, waits for you to type the code from the inbox:

```js
'use strict'

const path = require('path')
const os   = require('os')
const readline = require('readline/promises')
const { once } = require('events')
const { WhalibmobClient } = require('whalibmob')

const PHONE = '919634847671'                   // the number you registered, digits only
const PIN   = process.env.WA_2FA_PIN           // six digits, kept out of the source
const EMAIL = process.env.WA_2FA_EMAIL || null // optional recovery address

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

  const set = await client.setTwoStepPin(PIN, EMAIL ? { email: EMAIL } : undefined)
  console.log('two-step PIN set')

  if (set.emailCodeSent) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
    const code = await rl.question(`code sent to ${EMAIL} — type it here: `)
    rl.close()

    const r = await client.verifyTwoStepEmail(code)
    if (!r.verified) throw new Error('The email code was not accepted')
    console.log('recovery email verified and confirmed:', r.email)
  }

  // ask the server again instead of trusting the calls' own answers
  const pin   = await client.getTwoStepStatus()
  const email = await client.getEmailStatus()
  console.log('two-step:', pin.enabled ? 'enabled' : 'disabled')
  console.log('email:   ', email.email || 'none', email.verified ? '(verified)' : '')
  if (!pin.enabled) throw new Error('The server did not keep the PIN')

  client.disconnect()
}

main().catch(err => {
  console.error(err.message)
  process.exit(1)
})
```

Run it with the PIN in the environment, not on the command line history of a
shared machine:

```sh
WA_2FA_PIN=123456 WA_2FA_EMAIL=name@example.com node secure-account.js
```

Keep the PIN somewhere safe. If it is lost, the account can be recovered with
the verified email, or by waiting out WhatsApp's reset period.

---

## Errors

The PIN and email calls share the account channel, so they fail the same way:

| Error | Meaning |
|---|---|
| `400` | The PIN is not six digits, or the email is over 320 characters (checked locally, nothing sent) |
| `405` | The session is a companion link, not a primary account |
| `428` | Not connected |
| `403` | The server does not allow the change for this account |
| `534` | Email code: locked out, too many attempts — try again later |
| `535` | Email code: expired — ask for a new one |
| `536` | Email code: incorrect |
| `537` | Email code: too many wrong codes — ask for a new one |
| `EMAIL_IQ_TIMEOUT` | No reply within 32 seconds — **outcome unknown** |
| `EMAIL_IQ_DISCONNECTED` | The connection closed before the reply — **outcome unknown** |
| `EMAIL_IQ_UNCERTAIN` | A reply came back that could not be matched — **outcome unknown** |

When the outcome is unknown, call `getTwoStepStatus()` and `getEmailStatus()`
before trying again.

---

## On the wire

For reference, these are the stanzas exchanged on a live primary session. All of
them use the account namespace `urn:xmpp:whatsapp:account`.

Read the PIN status:

```xml
<iq type="get" xmlns="urn:xmpp:whatsapp:account" to="s.whatsapp.net">
  <2fa/>
</iq>

<!-- no PIN set -->
<iq type="result"><2fa/></iq>

<!-- PIN set: an empty <code/> echo, the PIN itself is never returned -->
<iq type="result"><2fa><code/></2fa></iq>
```

Set the PIN:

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

> [!NOTE]
> An `<email>` placed next to `<code>` inside `<2fa>` is accepted with an empty
> result and then ignored — the account email stays empty. That is why the
> recovery address is bound through the email stanzas below instead.

Bind the recovery email, then ask for its code (both `set`):

```xml
<iq type="set" xmlns="urn:xmpp:whatsapp:account" to="s.whatsapp.net">
  <email>
    <email_address>name@example.com</email_address>
  </email>
</iq>

<iq type="set" xmlns="urn:xmpp:whatsapp:account" to="s.whatsapp.net">
  <verify_email>
    <lg>en</lg>
    <lc>US</lc>
  </verify_email>
</iq>
```

Check the code (`get`), then confirm (`set`):

```xml
<iq type="get" xmlns="urn:xmpp:whatsapp:account" to="s.whatsapp.net">
  <verify_email>
    <code>298409</code>
  </verify_email>
</iq>

<!-- answer -->
<iq type="result">
  <verify_email>
    <code_match>true</code_match>
    <wait_time>0</wait_time>
  </verify_email>
</iq>

<iq type="set" xmlns="urn:xmpp:whatsapp:account" to="s.whatsapp.net">
  <confirm_email>
    <context>settings</context>
  </confirm_email>
</iq>
```
