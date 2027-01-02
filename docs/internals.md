# IDs, Transport, Media Encryption & Device Emulation

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)

---

## Transport

whalibmob uses **Noise_XX_25519_AESGCM_SHA256** over TCP to `g.whatsapp.net:443` (a linked companion runs the same handshake over a WebSocket, `wss://web.whatsapp.com/ws/chat`):

When that address does not open, a phone session tries the next one: port 5222, then `g-fallback.whatsapp.net` on 443 and 5222, then one of `e1` to `e16.whatsapp.net`. The next is started as soon as one fails, or after 4 seconds beside one that is only slow; the first to open is used, and tried first the next time; one that opens but closes before the login is through is tried last. Behind a SOCKS proxy it is the same. The whole attempt still ends after 20 seconds.

A phone session keeps two things the server gave it for the next connection, in the number's session file. `routingInfo` is the route, shown before anything else so that the connection ends up where the account is. `serverStatic` is the server's own key: with it the login goes in the first message (Noise IK) and the handshake is one trip shorter. If the server has a new key it says so and the handshake goes on in full; if the short one leads nowhere, both are forgotten and the same `connect()` starts again in full. `WA_SHORT_HANDSHAKE=0` always uses the full one.

1. Client sends `ClientHello` with an ephemeral X25519 public key.
2. Server replies `ServerHello` (ephemeral + encrypted static + payload).
3. Three DH steps (EE, ES, SE) derive the final session keys.
4. Client sends `ClientFinish` (encrypted static + encrypted payload).
5. The library waits for a `<success>` stanza before emitting `connected`, or a `<failure>`, which emits `auth_failure` when the session is spent, `client_rejected` on a 405 and `temporary_ban` on a 402.

Automatic reconnection uses exponential backoff:

| Attempt | Delay |
|---|---|
| 1 | 1 s |
| 2 | 2 s |
| 3 | 4 s |
| 4 | 8 s |
| 5 | 15 s |
| 6+ | 30 s |

## Media Encryption

### Sending (upload flow)

1. A random 32-byte **media key** is generated.
2. HKDF-SHA256 expands it into IV (16 bytes), cipher key (32 bytes), and MAC key (32 bytes).
3. The file is encrypted with **AES-256-CBC**.
4. A 10-byte **HMAC-SHA256** MAC is appended to the ciphertext.
5. The encrypted blob is uploaded to the WhatsApp CDN.
6. The media key and CDN URL are embedded in the Signal-encrypted message envelope sent to the recipient.

### Receiving (download + decrypt flow)

When you receive a media message, `msg.decoded` contains:
- `url` — the HTTPS CDN link to download the encrypted blob
- `mediaKey` — the 32-byte key (as a `Buffer`) needed to decrypt it
- `directPath` — CDN path (fallback if full URL is unavailable)

The decryption process mirrors the upload:

| Step | Operation |
|---|---|
| 1 | Download encrypted blob from CDN URL |
| 2 | HKDF-SHA256(`mediaKey`, `""`, `"WhatsApp <Type> Keys"`, 112) → expanded key material |
| 3 | Split: `[0:16]` = IV · `[16:48]` = AES cipher key · `[48:80]` = HMAC key |
| 4 | Verify: `HMAC-SHA256(macKey, IV ∥ ciphertext)[:10]` must equal last 10 bytes of blob |
| 5 | Decrypt: `AES-256-CBC(cipherKey, IV, ciphertext)` — strip last 10 bytes first |

HKDF info strings:

| Media type | Info string |
|---|---|
| `image` / `sticker` | `WhatsApp Image Keys` |
| `video` | `WhatsApp Video Keys` |
| `audio` / `voice` | `WhatsApp Audio Keys` |
| `document` | `WhatsApp Document Keys` |

See the [Receiving Media](messaging.md#receiving-media) section for a complete working code example.

## Device Emulation

whalibmob can emulate any iOS or Android device when communicating with WhatsApp servers.
The device profile controls the User-Agent header, the Noise Protocol `platform` field, and the static token used in registration token computation.

Choose it with environment variables, from the shell or a `.env` file, or [in your own script](#setting-the-device-from-nodejs) with the `device` option of `createNewStore()`.
Copy `.env.example` to `.env` in your project root and set the variables you need.

With nothing set, a new number registers as an **iPhone 18 Pro Max** on iOS 27.3.
Sessions created earlier keep the phone they were created with.

When `WA_OS=android` and no `WA_DEVICE` is set, whalibmob registers as the
**Samsung Galaxy A16 5G** — the best-selling Android handset worldwide and the
phone most WhatsApp registrations actually run on — so the default blends into
real traffic rather than announcing a flagship. The former default, the S25
Ultra, and every other profile stay available by key, and `WA_DEVICE=auto` lets
whalibmob pick a handset for the run from a curated pool of common mid-range
phones and strong flagships. Every key is in the [iOS](#ios-profiles) and
[Android](#android-profiles) tables below. Capitals, dashes and underscores do not
matter: `iphone_18_pro_max` and `iphone18promax` are the same key.

### Device Quick Start

For an iPhone, set `WA_OS=ios` and a key from the iOS table:

```sh
export WA_OS=ios
export WA_DEVICE=iphone_18_pro_max
wa                      # or: node your-app.js
```

Emulate an Android Pixel 8 Pro. **The syntax for setting a variable differs per
shell**, and getting it wrong is the most common reason a device profile appears
to be ignored:

**Linux, macOS, Termux** — set them for the one command:

```sh
WA_OS=android WA_DEVICE=pixel_8_pro node your-app.js
WA_OS=android WA_DEVICE=pixel_8_pro wa registration --request-code 919634847671
```

**Windows, Command Prompt** — `set` first, one per line. `VAR=value` in front of
a command is Unix syntax and Windows answers it with
`'WA_OS' is not recognized as an internal or external command`:

```bat
set WA_OS=android
set WA_DEVICE=pixel_8_pro
wa registration --request-code 919634847671
```

Keep them on separate lines. Chaining with `&&` puts the space before the `&&`
inside the value.

**Windows, PowerShell**:

```powershell
$env:WA_OS = "android"
$env:WA_DEVICE = "pixel_8_pro"
wa registration --request-code 919634847671
```

**Anywhere, and the one worth preferring** — a `.env` file in the directory you
run from, which behaves identically on every platform:

```dotenv
WA_OS=android
WA_DEVICE=pixel_8_pro
```

```sh
wa registration --request-code 919634847671
```

The CLI reads `.env` from the **current directory**, not from where whalibmob is
installed, so `cd` to the directory holding it before running. Whichever way you
choose, the `DEVICE_IDENTITY` line of the `--debug` output tells you whether it took:
`ua="WhatsApp/… Android/17 Device/Google-Pixel_8_Pro"`. An `iOS/…` there
means the variables never arrived, or that the number already has a session.

Or put the variables in a `.env` file. When using the **CLI** (`wa` command) the file is loaded automatically. When using the **library directly**, load it before `require('whalibmob')`:

```js
require('dotenv').config()          // must be first
const { WhalibmobClient } = require('whalibmob')
```

```dotenv
WA_OS=android
WA_DEVICE=pixel_8_pro
```

Emulate a Samsung that is not in the tables. `WA_DEVICE=custom` is needed: without
it the default phone is used, and of the other fields only `WA_DEVICE_RAM` and
`WA_DEVICE_FIRST_API_LEVEL` are read.

```dotenv
WA_OS=android
WA_DEVICE=custom
WA_DEVICE_MODEL="Samsung Galaxy S25+"
WA_DEVICE_MANUFACTURER=samsung
WA_DEVICE_OS_VERSION=15
WA_DEVICE_BUILD=AP3A.240905.015.A2
WA_DEVICE_MODEL_ID=SM-S936B
WA_DEVICE_RAM=11.55
```

**That block is the content of a `.env` file, not something to paste into a
terminal.** Typed at a shell prompt, those lines never reach `wa`: without
`export` the variables stay inside the shell, and a name with spaces has to be in
quotes, or the shell takes the second word for a command
(`No command Galaxy found`). For the terminal, use the block of your shell.

Linux, macOS, Termux:

```sh
export WA_OS=android
export WA_DEVICE=custom
export WA_DEVICE_MODEL="Samsung Galaxy S25+"
export WA_DEVICE_MANUFACTURER=samsung
export WA_DEVICE_OS_VERSION=15
export WA_DEVICE_BUILD=AP3A.240905.015.A2
export WA_DEVICE_MODEL_ID=SM-S936B
export WA_DEVICE_RAM=11.55
wa registration --request-code 919634847671 --debug
```

Windows, Command Prompt — no quotes here, they would become part of the name:

```bat
set WA_OS=android
set WA_DEVICE=custom
set WA_DEVICE_MODEL=Samsung Galaxy S25+
set WA_DEVICE_MANUFACTURER=samsung
set WA_DEVICE_OS_VERSION=15
set WA_DEVICE_BUILD=AP3A.240905.015.A2
set WA_DEVICE_MODEL_ID=SM-S936B
set WA_DEVICE_RAM=11.55
wa registration --request-code 919634847671 --debug
```

Windows, PowerShell:

```powershell
$env:WA_OS = "android"
$env:WA_DEVICE = "custom"
$env:WA_DEVICE_MODEL = "Samsung Galaxy S25+"
$env:WA_DEVICE_MANUFACTURER = "samsung"
$env:WA_DEVICE_OS_VERSION = "15"
$env:WA_DEVICE_BUILD = "AP3A.240905.015.A2"
$env:WA_DEVICE_MODEL_ID = "SM-S936B"
$env:WA_DEVICE_RAM = "11.55"
wa registration --request-code 919634847671 --debug
```

The variables last until that terminal is closed. On Linux, macOS and Termux,
`env | grep WA_` shows what is set, and `unset` with the names clears them. A
variable already set in the terminal wins over the same one in `.env`.

### Setting the Device from Node.js

A script that imports whalibmob names the phone when it creates the session, with
the `device` option:

```js
const { createNewStore, requestSmsCode } = require('whalibmob')

async function main() {
  const store = createNewStore('919634847671', { device: 'iphone_18_pro' })
  console.log(store.device.model)            // iPhone 18 Pro
  await requestSmsCode(store, 'sms')
}

main().catch(err => { console.error(err.message || err); process.exit(1) })
```

`device` takes any key from the [iOS](#ios-profiles) and [Android](#android-profiles)
tables below; the key says which platform it is, so `WA_OS` is not needed. `'auto'`
picks an Android from the pool. Several numbers in one script can each have a phone
of their own:

```js
import { createNewStore } from 'whalibmob'

const a = createNewStore('919634847671', { device: 'iphone_17_pro' })
const b = createNewStore('919634847672', { device: 'samsung_s26_ultra' })
```

A key that does not exist **throws**, and the error lists the ones that do. The
option wins over `WA_OS`, `WA_DEVICE` and the other `WA_DEVICE_*` variables. Without
it those variables decide, and with nothing set it is the iPhone 18 Pro Max.
`initAuthCreds()` takes the same option.

**A phone that is not in the tables** is written out in full. A missing field throws
too, rather than being borrowed from another phone:

```js
const { createNewStore } = require('whalibmob')

const store = createNewStore('919634847671', {
  device: {
    os:            'android',
    model:         'Samsung Galaxy S25+',
    manufacturer:  'samsung',
    modelId:       'SM-S936B',
    osVersion:     '15',
    osBuildNumber: 'AP3A.240905.015.A2',
    ram:           '11.55',            // usable GiB, as Android reports it
    firstApiLevel: 35                  // optional: derived from osVersion
  }
})
```

An iPhone needs `os`, `model`, `modelId`, `osVersion` and `osBuildNumber`. Add
`business: true` to register as WhatsApp Business; left out, `WA_BUSINESS` decides.

**With environment variables instead**, from the script itself, set them before
`createNewStore()`, which is what reads them:

```js
process.env.WA_OS     = 'android'
process.env.WA_DEVICE = 'pixel_11_pro'

const { createNewStore } = require('whalibmob')
const store = createNewStore('919634847671')   // Pixel 11 Pro
```

or from the shell, with no change in the code:

```sh
export WA_OS=ios
export WA_DEVICE=iphone_18_pro_max
node your-app.js
```

Unlike the option, a misspelt `WA_DEVICE` is not an error: it falls back to the
default phone. Check `store.device.model`, or the `DEVICE_IDENTITY` line in the
`--debug` output, the first time.

**The phone is fixed when the session is created.** Neither the option nor the
variables change a number that already has a session: `loadStore()` brings back the
phone it was created with, for the confirmation and every later connect. To register
the number as another phone, start it over with a new session.

### iOS Profiles

Available values for `WA_DEVICE` when `WA_OS=ios` (default):

| Profile key | Device | iOS version |
|---|---|---|
| `iphone_duo` | iPhone Duo | 27.3 |
| `iphone_18_pro_max` | iPhone 18 Pro Max | 27.3 |
| `iphone_18_pro` | iPhone 18 Pro | 27.3 |
| `iphone_17_pro_max` | iPhone 17 Pro Max | 27.3 |
| `iphone_17_pro` | iPhone 17 Pro | 27.3 |
| `iphone_17` | iPhone 17 | 27.3 |
| `iphone_17e` | iPhone 17e | 27.3 |
| `iphone_air` | iPhone Air | 27.3 |
| `iphone_16_pro_max` | iPhone 16 Pro Max | 27.3 |
| `iphone_16_pro` | iPhone 16 Pro | 27.3 |
| `iphone_15_pro` | iPhone 15 Pro | 27.3 |
| `iphone_15` | iPhone 15 | 27.3 |
| `iphone_14_pro` | iPhone 14 Pro | 27.3 |
| `iphone_14` | iPhone 14 | 27.3 |
| `iphone_13` | iPhone 13 | 27.3 |
| `iphone_12` | iPhone 12 | 27.3 |

iOS User-Agent format: `WhatsApp/<version> iOS/<osVersion> Device/<model>`, with the spaces of the model as underscores (`iPhone_18_Pro_Max`)

### Android Profiles

Available values for `WA_DEVICE` when `WA_OS=android`:

| Profile key | Device | Android version |
|---|---|---|
| `samsung_s26_ultra` | Samsung Galaxy S26 Ultra | 17 |
| `samsung_s26` | Samsung Galaxy S26 | 17 |
| `samsung_a57` | Samsung Galaxy A57 5G | 17 |
| `samsung_a56` | Samsung Galaxy A56 5G | 17 |
| `samsung_a36` | Samsung Galaxy A36 5G | 17 |
| `samsung_a17_5g` | Samsung Galaxy A17 5G | 17 |
| `pixel_11_pro` | Pixel 11 Pro | 17 |
| `pixel_10_pro` | Pixel 10 Pro | 17 |
| `pixel_9_pro` | Pixel 9 Pro | 17 |
| `pixel_8_pro` | Pixel 8 Pro | 17 |
| `pixel_8` | Pixel 8 | 17 |
| `pixel_7` | Pixel 7 | 17 |
| `pixel_7a` | Pixel 7a | 17 |
| `samsung_s25_ultra` | Samsung Galaxy S25 Ultra | 17 |
| `samsung_s25` | Samsung Galaxy S25 | 17 |
| `samsung_s24` | Samsung Galaxy S24 | 17 |
| `samsung_s23_ultra` | Samsung Galaxy S23 Ultra | 17 |
| `samsung_s23` | Samsung Galaxy S23 | 17 |
| `samsung_a55` | Samsung Galaxy A55 | 17 |
| `samsung_a35_5g` | Samsung Galaxy A35 5G | 17 |
| `samsung_a16_5g` | Samsung Galaxy A16 5G | 17 |
| `samsung_a15_5g` | Samsung Galaxy A15 5G | 16 |
| `samsung_a14` | Samsung Galaxy A14 | 15 |
| `samsung_a05s` | Samsung Galaxy A05s | 15 |
| `redmi_note_13` | Redmi Note 13 5G | 15 |
| `oneplus_12` | OnePlus 12 | 17 |
| `oneplus_11` | OnePlus 11 | 16 |
| `xiaomi_14` | Xiaomi 14 | 16 |
| `xiaomi_13` | Xiaomi 13 | 16 |
| `oppo_find_x7` | OPPO Find X7 | 16 |
| `realme_gt5` | realme GT 5 Pro | 16 |

Android User-Agent format: `WhatsApp/<version> Android/<osVersion> Device/<manufacturer>-<modelId>`, with spaces as underscores (`Google-Pixel_8_Pro`). WhatsApp Business says `SMBA/` instead of `Android/`, and `SMB iOS/` instead of `iOS/`

The WhatsApp version for Android comes from the APK the token material was read from. Without that material it is looked up on the Google Play Store and cached in memory, and if the lookup fails `ANDROID_VERSION_FALLBACK` is used.

### Custom Device Fields

These variables describe a phone that has no profile. They apply when `WA_DEVICE`
is set to something that is not a key above, such as `WA_DEVICE=custom`; a field
left out comes from the default phone of that `WA_OS`. With a named Android profile
only `WA_DEVICE_RAM` and `WA_DEVICE_FIRST_API_LEVEL` are read:

| Variable | Description |
|---|---|
| `WA_DEVICE_MODEL` | Device name (e.g. `Samsung Galaxy S25+`) |
| `WA_DEVICE_MANUFACTURER` | Manufacturer name, spelled as the phone's `Build.MANUFACTURER` does (e.g. `samsung`) |
| `WA_DEVICE_OS_VERSION` | OS version string (e.g. `15`) |
| `WA_DEVICE_BUILD` | Build number (e.g. `AP3A.240905.015.A2`) |
| `WA_DEVICE_MODEL_ID` | Model identifier (e.g. `SM-S936B`, or `iPhone19,7` on iOS) |
| `WA_DEVICE_RAM` | Usable RAM in GiB, as Android reports it (e.g. `7.53`). Each named profile carries its own; set this only for a different memory variant of the same model. |
| `WA_DEVICE_FIRST_API_LEVEL` | Android only: the SDK the phone shipped with (e.g. `35`). Derived from the OS version when unset. |
| `WA_DEVICE_BOARD` | Android only: the board name, as the phone reports it in `Build.BOARD`, announced in the user agent. Unset by default, and then left out, as the app does when the board is empty. Set it only to the real board of the model you announce. |
| `WA_DEVICE_CODENAME` | Android only: the internal name in `Build.DEVICE` (e.g. `a56x`), or `codename` on a profile. A new session logs in with it. Without it the login announces the model name. |

### Declaring your SIM

Registration sends `sim_mcc` / `sim_mnc` to say which network the SIM belongs
to. The built-in table can only name **one operator per country** — Romania is
always Orange, Brazil always Claro — and it cannot do better, because number
portability broke the prefix→operator link years ago. Guessing from the number
would be wrong more often than the table is.

So say which SIM is in the phone:

```js
const store = createNewStore('40712345678', { simMcc: '226', simMnc: '01' })
```

| Variable | Description |
|---|---|
| `WA_SIM_MCC` | Mobile country code of the SIM (e.g. `226`) |
| `WA_SIM_MNC` | Mobile network code. **Width matters** — `10` and `010` are different networks to the server, so write it exactly as your operator does. (An Android `/code` or `/register` writes it in three digits, as the app does.) |
| `WA_SIM_OPERATOR` | The operator name the phone shows (e.g. `Vodafone RO`, in quotes when a shell sets it), or `simOperator` on `createNewStore`. Android sends it on `/register`. Without it the name comes from a table, or stays empty for a network the table does not know. |
| `WA_LG` | The phone's language, two letters (e.g. `ro`). Defaults to the language of the number's country. |
| `WA_LC` | The phone's country setting, two letters (e.g. `RO`). Defaults to the number's country. |
| `WA_DEVICE_COUNTRY` | The country the registration telemetry reports (the one `WA_FUNNEL_LOG=0` turns off). Defaults to `WA_LC`, else the number's country. |

Either half of the network code can be given on its own; the other keeps the
table's value, and neither changes the language or the country setting. Leave
them all unset and the table decides.

### Version & Token Overrides

| Variable | Description |
|---|---|
| `WA_VERSION` | Pin the WhatsApp version (e.g. `2.24.13.80`). Skips the live store fetch, and is announced on connect **in place of the version stored in the session**. The CLI also reads it from a `.env` file in the working directory, so one left there is announced by every connect from that directory — which is how a working session starts being refused with [405](#when-the-server-answers-405-on-connect). Pin it deliberately, unset it when done. |
| `WA_STATIC_TOKEN` | Override the static token used in registration token computation. iOS only — Android has no static token. Overrides both the consumer and the Business constant. |
| `WA_GP_HASH` | Android only: the `_gp` value (base64) registration sends, the hash of the app's declared permissions. Used only when no APK material supplies it (see [Device Attestation](attestation.md#device-attestation--play-integrity-and-app-attest)); otherwise a value observed from a current client is sent. Set it when a new WhatsApp version changes the permission list. |
| `WA_BUSINESS` | Register and connect as WhatsApp Business (`1`/`true`/`yes`/`on`). Decides the announced platform, the User-Agent, which APK the token material comes from, and the `vname` certificate. See [Registering a WhatsApp Business account](registration.md#registering-a-whatsapp-business-account). |

### When the server answers 405 on connect

```
WhatsApp auth failure 405 — client outdated. The server refused the version
this connect announced, which was 2.24.10.75. That value came from WA_VERSION
in the environment — the CLI also reads it out of a .env file in the directory
it runs from — while the session itself holds 2.26.29.73. Unset WA_VERSION to
announce the session's own version again. Nothing about the session is wrong and
there is nothing to re-register.
```

**The session is fine and the number is still registered.** 405 is the server
declining the *client*, not the account: the version being announced is not one
it accepts. Registering the number again is the one move that cannot help — the
same version would go out and be refused identically, at the cost of a real
phone number and a code request.

Connecting announces exactly one version, and there are only two places it can
come from:

| order | where the announced version comes from |
|---|---|
| 1 | `WA_VERSION`, from the shell **or from a `.env` file in the directory the command runs in** |
| 2 | the version stored in the session file — refreshed from the platform's store before every handshake, unless `{ refreshVersion: false }` |

Almost every 405 is the first line winning when nobody meant it to.

#### Check `WA_VERSION` before anything else

The CLI loads `.env` from the working directory before it does anything else, so
a `WA_VERSION` left in that file is announced by *every* connect started from
that directory — in place of the version the session registered with, which the
server would have accepted. Nothing about the session changes, so the failure
looks like a dead account and is not one.

```sh
grep -i wa_version .env ~/.env
env | grep WA_VERSION
```

Remove or comment the line, then connect again. Since 5.12.17 you do not have to
go looking: the CLI says so before it connects,

```
warning: WA_VERSION=2.24.10.75 is pinned (shell or .env in /home/you) —
connecting announces it instead of the version stored in the session. Unset it
to use the session's own.
```

and a 405 names the version that went out and which of the two places it came
from, because that decides the remedy — unset the override, or pin a newer one.

Pin `WA_VERSION` deliberately and temporarily, to force one specific build:

```sh
WA_VERSION=2.26.30.3 wa connect 919634847671
```

Leaving it in `.env` means every session on that machine announces it until the
day it goes stale, wherever those sessions came from.

#### Keeping the session's own version current

With no override, a new session announces the version it was registered with, and
each platform learns that differently:

| | how the version is found | what happens when that fails |
|---|---|---|
| iOS | looked up on the App Store | falls back to a version compiled into the library, which goes stale |
| Android | read from the APK the registration token material came from | `wa apk-material --download` fetches the current one |

**After that the client keeps it current by itself.** Before every handshake it
asks the platform's store for the current build and writes a newer one into the
session ([how](sessions.md#keeping-the-announced-version-current)). With
`{ refreshVersion: false }` it does not: a number registered today announces
today's version next year too, and one day the server stops accepting it — a 405
with nothing wrong with the account. Refreshing the APK material does not reach
the sessions already on disk.

`wa refresh-version` does the same by hand, without connecting:

```sh
wa apk-material --download        # Android: pick up the current APK first
wa refresh-version 5568936182750  # then write its version into the session
```

```
+5568936182750  android       2.24.10.75  →  2.26.30.5

  1 session(s) updated
  read from the APK the token material came from.
  reconnect for it to be announced.
```

It touches `version` and nothing else — the keys, the device profile and the
registration are left exactly as they were — and it never moves a session
backwards. The store it reads from can be behind what a session already holds,
since Play serves the build matching the device profile it was asked with rather
than the newest on the listing, and announcing an older version is the one
outcome that makes a 405 more likely:

```
+40756218532  android       2.26.30.3  (kept — newer than the 2.26.29.73 available)
```

`--all` does every session in the
session directory, which is what belongs in a monthly cron for a bot that is
meant to stay up:

```sh
wa apk-material --download && wa refresh-version --all
```

`--version 2.26.30.5` writes one you name instead of looking one up. And if
`WA_VERSION` is set, the command says so — the override would mask whatever it
writes.

From Node, the same thing:

```js
const { refreshSessionVersion, currentVersionFor, storeFileFor } = require('whalibmob')

const path = require('path')
const base = path.join(require('os').homedir(), '.waSession')
await refreshSessionVersion(storeFileFor(base, '5568936182750'))
await currentVersionFor({ os: 'android' })   // { version, source }
```

#### If every Android session is refused, whatever the version

Then it is the library, not the version — update it. Until 5.12.15 the Android
device profiles announced platform `3`, which is BlackBerry, a client WhatsApp
stopped building in 2017. The server validates the announced app version
*against the platform it was announced with*, so a current Android build arrived
looking like an impossible BlackBerry one, and nothing in the failure named the
platform. iOS announced `1` and was never affected.

Sessions written before the fix repair themselves the next time they are loaded
— the platform is derived from the profile's `os` rather than trusted from the
file — so nothing has to be registered again.

One other field in the same payload was wrong rather than merely unusual:
`connectType` sent `3` on every reconnect, and the enum has no `3` — the legal
values are `0` (cellular, unknown radio), `1` (wifi) and `100`–`112` for the
named cellular radios. It now sends `1`.

Nothing else in the payload changed. Other clients announce no carrier
(`mcc`/`mnc` as `000`) and `en`/`US` regardless of the number; this library
announces the carrier and locale the number actually belongs to, and a live
session was tried against the server both ways — neither is refused. `000/000`
is what a handset with no SIM reports, so a number with a carrier behind it
saying so is the more ordinary thing to be.

### Finding out what a 405 objects to

When the version is right and the connect is still refused, stop guessing:
`tools/diagnose-405.js` runs the login once per payload variation and prints
what the server answered each time.

```sh
node tools/diagnose-405.js 5568936182750 --session ~/.waSession/5568936182750

# installed globally:
node $(npm root -g)/whalibmob/tools/diagnose-405.js 5568936182750 --session ~/.waSession/5568936182750
```

```
what this library sends           ok — LOGIN ACCEPTED
  without the carrier (000/000)   ok — LOGIN ACCEPTED
  without the locale (en/US)      ok — LOGIN ACCEPTED
```

Five more rows follow: without `osBuildNumber`, the model id as the device, the
`phoneId` in the other case, all three `without` changes together, and announced
as the other platform. `--session` is the session folder or the number's own
inside it; left out, it is the one the CLI uses.

`405` means that row was refused, `401` means the client was accepted and only
the credentials failed, `ok` means the login went through. The first row is what
a real connect puts on the wire, and each row after it, apart from
`none of the above`, changes exactly one field, so a row that behaves differently from the first names the field the
server objected to. Every row uses the session already on disk: nothing is
registered, no code is requested, and the session is never written to.
`--dry-run` prints the payload sizes without opening a socket.

**If the first row is accepted while `wa connect` is refused, the payload is not
the problem.** The difference is then in what the CLI reads and this tool does
not — `WA_VERSION`, when it comes from `.env`. Go back to the top of this section.


---

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)
