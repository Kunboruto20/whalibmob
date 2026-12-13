# Android middleware

[![This is NOT the registration engine → lib/Registration.js](https://img.shields.io/badge/This_is_NOT_the_registration_engine-open_lib%2FRegistration.js-C0392B?style=for-the-badge)](../../lib/Registration.js)

> **IMPORTANT**: This code is not maintained. It's only here for reference if someone is curious how I go about reverse engineering.

> [!NOTE]
> Everything in this folder is **reverse-engineering reference material**, not the
> library. whalibmob never loads or runs it, and it is not shipped in the npm
> package. The real registration engine whalibmob uses is
> **[`lib/Registration.js`](../../lib/Registration.js)**.

### Requirements

1. Rooted android phone with Play Services
2. Magisk with Zygisk enabled and [PlayIntegrityFix module](https://github.com/chiteroman/PlayIntegrityFix) installed
3. [Frida server installed](https://frida.re/docs/android/)
4. Whatsapp and/or Whatsapp business installed on the phone **from the Play Store** (APKs don't work)

### How to run

1. Run `npm install` in the android directory
2. Open Whatsapp/Whatsapp Business and try to register a number (needed to load gpia components, won't work if you don't do it)
3. Run:
    - `frida -U "WhatsApp" -l server_with_dependencies.js` (WhatsApp)
    - `frida -U "WhatsApp Business" -l server_with_dependencies.js` (WhatsApp Business)