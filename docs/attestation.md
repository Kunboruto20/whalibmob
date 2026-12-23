# Device Attestation — Play Integrity & App Attest

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)

---

## Device Attestation — Play Integrity and App Attest

This is the part most projects stop at, so it is worth saying up front what is
here and what it does.

When the real WhatsApp app registers a number, it does not just send the number
and the code. It also proves to the server that it is running on a genuine
handset, by minting a hardware-backed attestation token — **Play Integrity plus
a Keystore certificate chain** on Android, **DeviceCheck App Attest** on iOS.
Those tokens cannot be forged off-device: they are signed by a key that lives in
the phone's secure hardware.

whalibmob ships the on-device scripts that obtain them. They run under
[Frida](https://frida.re) on a **rooted Android phone** or a **jailbroken
iPhone**, start a small HTTP server on the device, and whalibmob calls it while
registering:

| Platform | Endpoint | What it provides |
|----------|-------------|----------------------------------------------|
| Android | `/info` | APK hashes, signature and secret key — the device fingerprint |
| Android | `/integrity` | the registration Play Integrity token (Standard API, `requestHash`) behind `gpia` and `_gg` |
| Android | `/cert` | the `&H=` body signature and the `Authorization` certificate chain |
| Android | `/jws` | the **post-login** Play Integrity token (Classic API, `setNonce`) for `<ib><gpia><jws>` |
| iOS | `/integrity` | the App Attest assertion and its `Authorization` header |

The two Android token endpoints use two different Google APIs, exactly as the
native client does: `/integrity` is the **Standard** Integrity API bound by a
`requestHash` (the raw public authkey), used during registration; `/jws` is the
**Classic** Integrity API bound by `setNonce` (the server's post-login nonce),
used to answer `<ib><gpia><request nonce='…'/>` after the first login.

```sh
# on your computer — build the bundle
cd frida/android                                  # or: cd frida/ios
npm install && npm run build                      # → server_with_dependencies.js

# attach it to WhatsApp on the device, with the Frida server running there
frida -U "WhatsApp" -l server_with_dependencies.js

# on the machine running whalibmob — it listens on 1119 (WhatsApp) / 1120 (Business)
export WA_FRIDA_HOST=192.168.1.50
wa registration --request-code 919634847671
```

The code, and the per-platform setup:

- **[`frida/android/server.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/server.js)** — Play Integrity + Keystore attestation · [setup](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/README.md)
- **[`frida/android/classic-integrity.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/classic-integrity.js)** — the `/jws` endpoint: the post-login Classic Play Integrity token (`setNonce`, cloud project `62949436`)
- **[`frida/android/registration/registration.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/registration/registration.js)** — hooks `mbedtls_gcm_crypt_and_tag` in `libwhatsapp.so` to print the `/code` and `/register` parameters in plaintext, before they are sealed in the `ENC` envelope · [how to use](https://github.com/Kunboruto20/whalibmob/blob/main/frida/android/registration/README.md)
- **[`frida/ios/server.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/ios/server.js)** — DeviceCheck App Attest · [setup](https://github.com/Kunboruto20/whalibmob/blob/main/frida/ios/README.md)
- **[`frida/ios/registration/registration.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/ios/registration/registration.js)** — prints the registration public key
- **[`frida/ios/exchange/index.js`](https://github.com/Kunboruto20/whalibmob/blob/main/frida/ios/exchange/index.js)** — hooks `mbedtls_gcm_update` to read the payload
- **[`lib/Attestation.js`](https://github.com/Kunboruto20/whalibmob/blob/main/lib/Attestation.js)** — the client that talks to the device

> [!NOTE]
> **None of this is required.** Leave `WA_FRIDA_HOST` unset and an Android
> registration says that no integrity token was available, the way the native
> client does when its own minting fails; an iOS one carries no attestation. Registration works
> without a rooted phone anywhere in sight. Attaching a device raises the trust
> score, which is what helps when a number keeps hitting `no_routes` or a block
> screen.

> [!IMPORTANT]
> **The Frida scripts themselves are reference material, not a maintained
> feature.** They are published so that anyone with a rooted or jailbroken
> device can reproduce what the native app does, and so that the method is on
> the record. They also need the official app installed **from the Play Store /
> App Store** — a sideloaded APK will not attest, because the token is bound to
> the store-signed build. `lib/Attestation.js`, the client side inside
> whalibmob, is maintained as part of the library.

## After login: the server's attestation probes

Registration is not the only moment WhatsApp checks a client. Right after the
first `<success>`, the server opens three attestation exchanges, and a genuine
Android client answers all of them. whalibmob answers them too:

| Probe (server → client) | Answer (client → server) | Needs a device? |
|---|---|---|
| `<ib><safetynet><integrity nonce='…'/>` | `<ib><integrity_payload>` — a 768-byte AES envelope of the install fingerprint | **No** — built in software, on by default |
| client-initiated, no probe | `<iq xmlns='privatestats'><sign_credential>` v1, then v2 `WA_StatusMusic` — ACS blind-signature requests | **No** — built in software, on by default |
| `<ib><gpia><request nonce='…'/>` | `<ib><gpia><jws>` — a Classic Play Integrity token envelope `{retries,code,packageName,sha256,token,nonce}` | **Yes** — the token is Google-signed, so this only runs with the Frida bridge (`/jws`) |

- The `integrity_payload` and the ACS `privatestats` exchanges are reproduced
  **without any device** — they carry no Google-signed token — and run by
  default. Set `WA_NO_INTEGRITY_PAYLOAD=1` or `WA_NO_ACS_PRIVATESTATS=1` to
  suppress them.
- The post-login `<gpia><jws>` token is a real Play Integrity token: like the
  registration token, only a real device (via the Frida bridge) can produce it.
  With `WA_FRIDA_HOST` set, whalibmob fetches it from the device's `/jws`
  endpoint, wraps it in the shared AES envelope and sends `<ib><gpia><jws>`;
  without Frida it stays silent, exactly as a phone with no provider would. Set
  `WA_NO_GPIA_JWS=1` to suppress it even with Frida.

Full walkthrough, with the device prerequisites: [Device Attestation with Frida](registration.md#device-attestation-with-frida-optional).


---

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)
