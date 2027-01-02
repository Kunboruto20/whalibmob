# Sending & Receiving Messages

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)

---

## Receiving Media

When a media message arrives, `msg.decoded` carries the CDN location and the
`mediaKey` the file is encrypted under. `client.downloadMedia()` fetches it and
hands back the plaintext bytes:

```js
const fs = require('fs')

const EXT = { image: '.jpg', video: '.mp4', audio: '.ogg', voice: '.ogg',
              sticker: '.webp', document: '' }

client.on('message', async (msg) => {
  const d = msg.decoded
  if (!d || !d.mediaKey) return

  try {
    const bytes = await client.downloadMedia(d)
    const name  = d.fileName || (msg.id + (EXT[d.type] || ''))
    fs.writeFileSync(name, bytes)
    console.log('saved', d.type, 'to', name)
  } catch (e) {
    console.error('media download failed:', e.message)
  }
})
```

It works the same in both modes, and that is the point: the CDN applies a
browser check on the way **down** as well as on the way up, so a companion has to
identify itself as one here too. Doing this by hand means knowing that, and
knowing which HKDF key name each media type derives from — a voice note derives
from the audio keys, a GIF from the video ones and a sticker from the image ones,
not from their own. Get either
wrong and the download is refused or the decryption yields garbage.

The whole message object is accepted as well as its `decoded` half, so
`client.downloadMedia(msg)` does the same thing.

**Verifying the file**

Three things are checked, and all three by default — the message says what the
file should be, so there is no reason to take the CDN's word for it:

| check | what it covers |
|---|---|
| `fileEncSha256` | the blob as it arrived, before any work is spent decrypting it |
| the MAC | the ciphertext, under a key derived from `mediaKey` — this is the one that authenticates |
| `fileSha256` | the decrypted file |

```js
const bytes = await client.downloadMedia(d)                    // all three
const raw   = await client.downloadMedia(d, { verify: false }) // MAC only
```

`verify: false` skips the two digests for a caller that wants the bytes whatever
they are. The MAC is checked either way and is never optional.

**Link preview thumbnails**

A text message that quoted a link carries the preview the sender's client built.
The small inline image is already on the message as `jpegThumbnail` and needs no
download. The full-size one is a media file of its own — its own `directPath`,
its own `mediaKey`, encrypted under a key name of its own — so `downloadMedia`
cannot reach it:

```js
if (d.thumbnail) {
  const preview = await client.downloadThumbnail(d)
  // d.title, d.description and d.matchedText are the rest of the preview
}
```

**What happens underneath**

1. The encrypted blob is fetched from `url`, or from `directPath` when the
   message carries no absolute URL.
2. HKDF-SHA256 expands `mediaKey` into an IV, a cipher key and a MAC key, using
   the info string for that media type.
3. The trailing 10-byte HMAC-SHA256 is verified, then AES-256-CBC decrypts the
   rest.

`downloadMedia` throws with the reason rather than returning empty: a message
with no media, no CDN location, an unsupported type, or a file that does not
match the message all say so.

### View-once and disappearing messages

Some messages arrive inside an envelope. A photo sent as **view-once** is an
ordinary `ImageMessage` wrapped in a `ViewOnceMessage`; the same photo in a
chat with **disappearing messages** turned on is one wrapped in an
`EphemeralMessage`. Nothing about the photo changes — the envelope only records
how it was sent.

The decoder opens them, so nothing special is needed on your side. `msg.decoded`
is the photo, and `downloadMedia()` works on it exactly as it does on any other:

```js
client.on('message', async (msg) => {
  const d = msg.decoded
  if (!d || !d.mediaKey) return

  if (d.viewOnce)  console.log('sent as view-once')
  if (d.ephemeral) console.log('from a disappearing chat')

  const bytes = await client.downloadMedia(d)   // same call, wrapped or not
})
```

Three flags say how the message was sent, and are absent otherwise:

| flag | meaning |
|---|---|
| `d.viewOnce` | sent as view-once — `ViewOnceMessage`, `ViewOnceMessageV2`, the V2 extension a voice note uses, or a mark on the message itself |
| `d.ephemeral` | from a chat with disappearing messages on |
| `d.edited` | the new text of an edited message — the payload is the `protocol` message carrying it |

They stack. A view-once photo in a disappearing chat carries both:

```js
if (d.viewOnce && d.ephemeral) { /* … */ }
```

Documents sent with a caption (`DocumentWithCaptionMessage`) are unwrapped the
same way and decode as a plain `document`, with no flag of their own.

> [!NOTE]
> Opening the envelope is what makes this media reachable at all. Before it, a
> view-once photo decoded as `{ type: 'unknown' }` — no `mediaKey`, no
> `directPath` — and there was nothing for `downloadMedia()` to fetch.
>
> A linked device is not given view-once messages at all: there you get
> `message_unavailable` with `viewOnce: true`, and only the phone can open it.

Nothing here changes when the message came through history sync, or when it is
one of your own echoed back to this device from another: those envelopes nest,
and are unwrapped down to the message inside.

### When the file is gone from the CDN

Media is not carried inside the message — the message carries a URL, a hash and
the key, and the bytes sit on WhatsApp's CDN for a limited time. A download that
answers **404** or **410** has nothing left to fetch. This is most common for
messages that arrive through history sync long after they were sent.

The sender's phone still has the original, and can be asked to upload it again:

```js
const waiting = new Map()   // message id -> decoded message

client.on('media_retry', async (notification) => {
  const d = waiting.get(notification.messageId)
  if (!d) return
  waiting.delete(notification.messageId)

  const result = client.decryptMediaRetry(notification, d.mediaKey)
  if (result.ok) {
    // fresh location — download it the usual way, without the old url
    const bytes = await client.downloadMedia({ ...d, url: null, directPath: result.directPath })
  } else {
    // the phone no longer has it either; nothing further to try
  }
})

client.on('message', async (msg) => {
  const d = msg.decoded
  if (!d || !d.mediaKey) return
  try {
    await client.downloadMedia(d)
  } catch (err) {
    if (!/404|410/.test(err.message)) return
    waiting.set(msg.id, d)
    await client.requestMediaRetry({
      id:          msg.id,
      chatJid:     msg.chat,
      fromMe:      msg.fromMe,
      // groups only — the member who sent it
      participant: msg.isGroup ? msg.participant : undefined
    }, d.mediaKey)
  }
})
```

`requestMediaRetry` resolves as soon as the request is on the wire; the answer
arrives later on the `media_retry` event, which is why the two halves are
written separately. Keep the `mediaKey` — the reply is encrypted under a key
derived from it, and without it the fresh location cannot be read.

That derivation is also what makes the request safe to send: it proves the
asker was a recipient of the message rather than someone who merely knows a
message id, so no phone can be made to re-upload a file on request.

## Sending Messages

### Text Message

```js
await client.sendText('919634847671', 'Hello!')
```

### Quote Message

For the simplest quoted reply use [`sendReply`](#quoted-reply). If you need low-level control (e.g. quoting a non-text message), pass a `contextInfo` object directly into `sendText`:

```js
// low-level: pass contextInfo manually inside sendText options
await client.sendText(
  '919634847671@s.whatsapp.net',
  'This is a reply',
  {
    contextInfo: {
      quotedMessageId: 'ABCDEF123456',          // ID of the quoted message
      participant:     '919634847671@s.whatsapp.net',  // sender of the quoted message
      remoteJid:       '919634847671@s.whatsapp.net',  // chat JID
    }
  }
)
```

### Mention User

```js
await client.sendText(
  '120363000000000000@g.us',
  '@919634847671 hello!',
  { mentions: ['919634847671@s.whatsapp.net'] }
)
```

### Reaction Message

```js
// react to a message
await client.sendReaction('919634847671', 'MSGID123', '👍')

// remove a reaction — pass empty string
await client.sendReaction('919634847671', 'MSGID123', '')

// react to a message you sent yourself
await client.sendReaction('919634847671', 'MSGID123', '👍', { fromMe: true })

// in a group, name who sent the message
await client.sendReaction('120363000000000000@g.us', 'MSGID123', '👍', { participant: msg.participant })
```

### Edit Message

> [!NOTE]
> Editing is only possible within 15 minutes of the original send.

```js
await client.editMessage(
  'MSGID123',                           // original message ID
  '919634847671@s.whatsapp.net',
  'Corrected text here'
)
```

An edit is a message of its own that names the original, so the `id` it returns is the edit's. To edit again, or to delete the message, pass the original id. `opts.mentions` works as in `sendText`.

An edit somebody else makes arrives as `{ type: 'protocol', subtype: 'message_edit' }`, with the original in `decoded.key.id` and the new text in `decoded.editedMessage.text`.

### Delete Message

```js
// this session's own record only: nothing is sent, and your phone keeps the
// message; use deleteMessageForMe() to delete it on your devices
await client.deleteMessage('MSGID123', '919634847671', true, false)

// delete for everyone (revoke)
await client.deleteMessage('MSGID123', '919634847671', true, true)

// as a group admin, somebody else's message: name who sent it
await client.deleteMessage('MSGID123', '120363000000000000@g.us', false, true, { participant: msg.participant })
```

### Forward Message

Forward text or a full media message (image, video, audio, document, sticker) without
re-uploading.  Pass a decoded message object from the `message` event to forward any media type.
Any other type (a location, a contact, a poll…) is not forwarded: the text
`[forwarded <type> message]` is sent instead.

```js
// Forward text
await client.forwardMessage('919634847671', 'text to forward')

// Forward any received media message (full media, no re-upload)
client.on('message', async (msg) => {
  if (msg.decoded && msg.decoded.mediaKey) {
    await client.forwardMessage('919634847671', msg)
  }
})
```

### Poll

Send a WhatsApp poll.  `selectableCount` is how many options a voter may choose (0 = any).

```js
const { id, encKey } = await client.sendPoll(
  '919634847671@s.whatsapp.net',
  'Best language?',
  ['JavaScript', 'Python', 'Rust'],
  1            // voters may pick 1 option (0 = unlimited)
)
// encKey (32-byte Buffer) is what reads the votes — keep it
// (also returned as `messageSecret`, which is the name the protocol uses)
```

**Reading the votes**

A vote arrives as its own message and the ballot inside it is encrypted, so
nothing about who chose what is visible in the stanza. `decryptPollVote()` opens
it with the poll's `encKey`:

```js
const options = ['JavaScript', 'Python', 'Rust']

client.on('message', (msg) => {
  if (msg.decoded?.type !== 'pollVote') return
  if (msg.decoded.pollKey.id !== id) return      // a vote on some other poll

  const { selected, votedAt } = client.decryptPollVote(msg, { encKey, options })
  console.log(msg.participant, 'voted for', selected)   // [ 'Rust' ]
})
```

Pass `options` and the choices come back as text. Without them you get
`selectedHashes` — the SHA-256 of each chosen option, which is how the ballot
names them on the wire — and match them yourself.

The key is derived from the poll id, the poll's sender and the voter, so a vote
on someone else's poll needs their `encKey`, which only arrives if they sent the
poll to you: read it off `msg.decoded.encKey` on the poll message itself.

`encKey` can be left out. The client keeps the secret of every poll it sends,
receives or gets in a history sync, and looks it up by the vote's poll key, so
`client.decryptPollVote(msg, { options })` is enough. `decryptSecretMessage()`,
`decryptReaction()` and the rest do the same, and `client.getMessageSecret(chat,
sender, id)` returns a stored secret.

### Vote on a Poll

```js
// poll: a poll message you received (or one you sent with sendPoll)
client.on('message', async (msg) => {
  if (msg.decoded?.type !== 'poll') return
  await client.sendPollVote(msg.chat, {
    id:     msg.id,
    sender: msg.participant || msg.from,   // who sent the poll
    encKey: msg.decoded.encKey             // the poll's message secret
  }, ['Rust'])                             // option texts; [] clears your vote
})

// a poll you sent yourself
const poll = await client.sendPoll(jid, 'Language?', ['Rust', 'Go'], 1)
await client.sendPollVote(jid, { id: poll.id, fromMe: true, encKey: poll.encKey }, ['Go'])
```

The vote is encrypted under the poll's secret, so `encKey` is required: there is no way to vote on a poll whose message you never received. In a group the vote names the poll's author, which is why `sender` is needed for somebody else's poll.

### Event

```js
const { id, messageSecret } = await client.sendEvent('120363000000000000@g.us', {
  name:        'Dinner',
  startTime:   new Date('2027-05-01T18:00'),   // or seconds since 1970
  endTime:     new Date('2027-05-01T21:00'),
  description: 'Bring something sweet',
  location:    { name: 'Our place', latitude: 44.43, longitude: 26.10 },
  call:        'video',                        // makes a call link; or joinLink: 'https://…'
  reminder:    900,                            // seconds before it starts
  extraGuestsAllowed: true
})

// answer somebody else's event: 'going', 'not_going' or 'maybe'
client.on('message', async (msg) => {
  if (msg.decoded?.type !== 'event') return
  await client.sendEventResponse(msg.chat, { id: msg.id, sender: msg.participant || msg.from }, 'going', { extraGuests: 1 })
})

// change an event of yours: give every detail again; canceled: true calls it off
await client.editEvent('120363000000000000@g.us', { id }, {
  name: 'Dinner', startTime: new Date('2027-05-01T19:00'), canceled: false
})
```

The answers are sealed under the event's secret. The client keeps the secret of
every event it sends or receives, so `client.decryptEventResponse(msg)` opens
them without it; `messageSecret` is there for whoever keeps their own.

### Broadcast Lists

For a number registered here. One message is sent to the list, and each person on
it gets it in their own chat with this number.

```js
const list = await client.createBroadcastList(['919634847671', '40712345678'], { name: 'Family' })
console.log(list.jid, list.recipients, list.left)   // left: those who are not on WhatsApp

// any send method takes the list's jid
await client.sendText(list.jid, 'Happy New Year!')
await client.sendImage(list.jid, './photo.jpg', { caption: 'Look at this' })

await client.getBroadcastLists()                                       // { fromServer: true } asks the server too
await client.updateBroadcastList(list.jid, { add: ['40700000000'], remove: ['919634847671'], name: 'Friends' })
await client.deleteBroadcastList(list.jid)

const { messagesLeft, totalLimit, resetAt } = await client.getBroadcastQuota()
```

A list holds up to 256 people. WhatsApp delivers it only to those who have this
number saved, and counts the messages: once the server has the month's quota at
zero, sending to a list throws with status 429. Somebody else's list message
comes from `<id>@broadcast`; answer `msg.participant`, not `msg.chat`.

### Pin a Message

```js
// pin for everyone, for 7 days (the default); 86400 and 2592000 are the other choices
await client.pinMessage(jid, { id: 'MSGID123', fromMe: true }, { durationSecs: 604800 })

// in a group, somebody else's message needs its sender
await client.pinMessage(groupJid, { id: 'MSGID456', fromMe: false, participant: '919634847671@s.whatsapp.net' })

await client.unpinMessage(jid, { id: 'MSGID123', fromMe: true })
```

An incoming pin decodes as `{ type: 'pinInChat', pinned, targetKey }`, and a "keep in chat" on a disappearing message as `{ type: 'keepInChat', kept, targetKey }`.

### Encrypted Reactions, Comments, Event Responses and Edits

Some messages act on another message and are encrypted under *that* message's secret rather than sent in the clear: a reaction or a comment in a community announcement group, a response to an event, an encrypted edit. They decode as `encReaction`, `encComment`, `encEventResponse` and `secretEncrypted`, each with a `targetKey` naming the message it belongs to.

To read one you need the target message's secret. The client keeps the secret of every message it receives, so `{ messageSecret }` can be left out and it is looked up. To hold them yourself, it is on the target when it arrives, as `decoded.messageSecret`; keep it by message id:

```js
const secrets = new Map()   // message id -> 32-byte secret

client.on('message', (msg) => {
  const d = msg.decoded
  if (!d) return
  if (d.messageSecret) secrets.set(msg.id, d.messageSecret)

  const secret = d.targetKey && secrets.get(d.targetKey.id)
  if (!secret) return

  if (d.type === 'encReaction') {
    const r = client.decryptReaction(msg, { messageSecret: secret })
    console.log(msg.participant, 'reacted', r.text)             // '' means the reaction was removed
  } else if (d.type === 'encComment') {
    const c = client.decryptComment(msg, { messageSecret: secret })
    console.log('comment:', c.decoded?.text)
  } else if (d.type === 'encEventResponse') {
    const e = client.decryptEventResponse(msg, { messageSecret: secret })
    console.log(e.response)                                     // 'going' | 'not_going' | 'maybe'
  } else if (d.type === 'secretEncrypted') {
    const e = client.decryptSecretMessage(msg, { messageSecret: secret })
    console.log(e.secretType, e.decoded?.text)                  // 'Message Edit', the new text
  }
})
```

Every result also carries `plaintext`, the protobuf that was inside, for anything the built-in decoder does not name. The key depends on who sent the target and who sent the add-on; both are read off the message, and `opts.targetSender` / `opts.sender` override them when you know better. A wrong secret or a wrong sender throws rather than returning garbage.

### Send a Message You Encoded

For a message type this library has no method for, encode the `Message` protobuf yourself and hand over the bytes. It is encrypted and delivered exactly like the built-in sends.

```js
// messageBytes: an encoded WhatsApp `Message`, from your own protobuf tooling
await client.sendRawMessage(jid, messageBytes)                                   // a text-like message
await client.sendRawMessage(jid, messageBytes, { type: 'media', mediaType: 'image' })
await client.sendRawMessage(jid, messageBytes, { type: 'poll', pollType: 'creation' })
```

The options describe what the stanza says in the clear, which the server reads without decrypting anything: `type` (`text`, `media`, `poll`, `event`, `reaction`), `mediaType` for media (`image`, `video`, `audio`, `ptt`, `document`, `sticker`, `gif`, `vcard`…), `pollType`, `eventType`, `edit` (`'1'` edit, `'2'` pin, `'7'` revoke, `'8'` admin revoke) and `hide` (show nothing if it cannot be decrypted). A message that says one thing in the stanza and another inside may be dropped by the recipient, so set them to match.

### Extra Stanza Nodes (`additionalNodes`)

The send methods take `additionalNodes` in their options (`forwardMessage()`, `pinMessage()` and the channel methods do not): extra children put on the `<message>` stanza after the encrypted content. They travel in the clear, next to the ciphertext, so the server and the recipient's app read them without decrypting anything. Use them for a node WhatsApp needs that this library does not add itself.

```js
// The package exports the BinaryNode module; the class is inside it.
const { BinaryNode } = require('whalibmob').BinaryNode

// A BinaryNode…
await client.sendText(jid, 'salut', {
  additionalNodes: [new BinaryNode('meta', { appdata: 'default' }, null)]
})

// …or a plain { tag, attrs, content } object, nested as deep as needed
await client.sendRawMessage(jid, messageBytes, {
  additionalNodes: [{
    tag: 'biz', attrs: {},
    content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' },
      content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }]
  }]
})
```

- Works for direct chats, groups and status, and on every retry of the same message.
- Attribute values are strings; numbers and booleans are turned into strings, and `null`/`undefined` attributes are left out.
- `content` is a string, bytes, one node or a list of nodes.
- A malformed node (no tag, an object as an attribute value, …) throws a `TypeError` before anything is sent.
- `sendInteractive` already adds the `<biz>` node its buttons need; your nodes go after it.

A node the server does not expect can get the message rejected, or delivered but not shown, with no error on your side. Add only nodes you know the official app sends.

### Quoted Reply

Send a text message that quotes (replies to) a specific earlier message. The recipient sees the original message highlighted above your reply.

```js
// DM: senderJid is the same as the chat JID
await client.sendReply(
  '919634847671@s.whatsapp.net',  // chat JID
  '3EB0XXXXXXXX',                 // ID of the quoted message
  '919634847671@s.whatsapp.net',  // sender of the quoted message (same as chat for DMs)
  'Got it, thanks!',              // your reply text
  { quoted: msg }                 // the message event: what the quote shows
)

// Group: senderJid is the group member who sent the quoted message
await client.sendReply(
  '120363000000000000@g.us',      // group JID
  '3EB0XXXXXXXX',                 // ID of the quoted message
  '919634847671@s.whatsapp.net',  // who sent the original message
  'Agreed!'
)
```

You can get the `id` of a received message from `msg.id` inside the `message` event.
`quoted` takes the event, its `decoded`, a plain text or an encoded `Message`. A
recent message of yours is found by its id; for anything else, leaving `quoted` out
sends the quote with no content. A view-once is always quoted without its content.

### Location Message

Send a GPS location pin. `name` and `address` are optional labels shown below the map preview.

```js
// minimal — lat/lon only
await client.sendLocation('919634847671', 48.8566, 2.3522)

// with name and address
await client.sendLocation('919634847671', 48.8566, 2.3522, {
  name:    'Eiffel Tower',
  address: 'Champ de Mars, 5 Av. Anatole France, Paris'
})

// to a group
await client.sendLocation('120363000000000000@g.us', 51.5074, -0.1278, {
  name: 'London'
})

// with a map image for the bubble — WhatsApp draws a blank card without one
await client.sendLocation('919634847671', 48.8566, 2.3522, {
  name: 'Eiffel Tower',
  thumbnail: jpegBuffer
})
```

### Contact Message (vCard)

Send a contact card using the standard vCard v3 format. The recipient can save the contact directly from WhatsApp.

```js
const vcard = [
  'BEGIN:VCARD',
  'VERSION:3.0',
  'FN:Alice Smith',
  'TEL;TYPE=CELL:+919634847671',
  'EMAIL:alice@example.com',
  'END:VCARD'
].join('\n')

await client.sendContact('919634847671', 'Alice Smith', vcard)
```

### Call Link

Ask WhatsApp for a link that lets someone join a call by tapping it, instead of
being rung. Returns the token, the shareable link and the media type.

```js
const { link } = await client.createCallLink('video')
// https://call.whatsapp.com/video/XXXXXXXX

// audio is the default
const audio = await client.createCallLink()

// schedule it — startTime is seconds since the epoch
await client.createCallLink('video', { startTime: 1800000000 })

// create it and send it in one step
await client.sendCallLink('919634847671', 'video', {
  text: 'Join me here:'
})
```

## Media Messages

Photos and videos are sent with an inline preview so they show up in the chat
directly, rather than as a placeholder the recipient has to tap. The dimensions
are read out of the file header with no dependency at all. The preview itself
uses `jimp` (installed automatically as an optional dependency) or `sharp` if
you have it; failing both, a photo that carries an EXIF thumbnail gets one for
free, and anything else is scaled in process — JPEG, PNG, GIF and BMP all work
with nothing installed. Video previews need `ffmpeg` on PATH — on Termux,
`pkg install ffmpeg`. Without any of these the media still sends, just without
the preview.

### Image Message

```js
// from file path
await client.sendImage('919634847671', './photo.jpg', { caption: 'Look at this' })

// from Buffer
await client.sendImage('919634847671', buffer, {
  caption: 'Photo',
  mimetype: 'image/jpeg'
})
```

### Video Message

```js
await client.sendVideo('919634847671', './clip.mp4', { caption: 'Watch this' })

// play it like a GIF
await client.sendVideo('919634847671', './clip.mp4', { gifPlayback: true })
```

### Round Video

```js
await client.sendVideo(jid, './note.mp4', { ptv: true })
```

The file is sent as it is: make it square and at most a minute long. It has no
caption and cannot be view once.

### Audio Message

```js
// the mimetype comes from the file's extension; audio/mp4 when it says nothing
await client.sendAudio('919634847671', './song.mp3')
await client.sendAudio('919634847671', buffer, { mimetype: 'audio/mpeg' })
```

### Voice Note

```js
// ptt: true sends the audio as a push-to-talk voice note (Ogg/Opus); no waveform is included
await client.sendAudio('919634847671', './voice.ogg', { ptt: true })
```

### Document Message

```js
await client.sendDocument('919634847671', './report.pdf', {
  fileName: 'Q1 Report.pdf',
  mimetype: 'application/pdf'   // left out: taken from the file's extension
})
```

### Sticker Message

```js
await client.sendSticker('919634847671', './sticker.webp')
```

### Sticker Pack

```js
await client.sendStickerPack(jid, {
  name:      'Cats',
  publisher: 'Me',
  cover:     './cover.png',        // PNG or WebP; the first sticker when left out
  stickers: [
    { data: './one.webp', emojis: ['😺'], label: 'a cat waving' },
    './two.webp'
  ]
})
```

A pack holds 1 to 60 WebP files of at most 1 MB each, with up to 3 emojis. The
picture shown in the chat is made from the cover: a PNG always works, a WebP
needs `ffmpeg` or `sharp`. Without it the pack is sent without a picture.

### View Once

```js
await client.sendImage(jid, './photo.jpg', { viewOnce: true })
await client.sendVideo(jid, './clip.mp4',  { viewOnce: true })
await client.sendAudio(jid, './voice.ogg', { viewOnce: true, ptt: true })   // voice notes only
await client.sendText(jid, 'read me once', { viewOnce: true })
```

No preview is put in the message, since it would show what may be opened only
once. The server is told too, and holds the content back from linked devices:
the recipient opens it on the phone. Text is shown this way only by newer apps.

## Status / Stories

A Status is posted to `status@broadcast` and travels the SenderKey path a group
message does — one encrypted body plus a key distribution to every recipient.
Who those recipients are comes from your status privacy settings, resolved
against the contacts in the synced history store.

```js
// text
await client.sendStatus('Good morning!')

// photo, video, voice — same arguments as the matching send* methods
await client.sendStatus({ image: './photo.jpg', caption: 'Look at this' })
await client.sendStatus({ video: './clip.mp4' })
await client.sendStatus({ audio: './voice.ogg', ptt: true })

// styled text status
await client.sendStatus('Colorful', { backgroundArgb: 0xFF25D366, font: 3 })

// post to an explicit list instead of the privacy-derived one
await client.sendStatus('Hi', { recipients: ['919634847671'] })
```

### Status Privacy

```js
const [def, ...rest] = await client.queryStatusPrivacy()
// def = { type: 'contacts' | 'blacklist' | 'whitelist', isDefault, list }
```

`contacts` sends to everyone in your address book, `blacklist` to everyone
except `list`, `whitelist` to `list` only. Your own JID is always included so
the post reaches your other devices.

Recipients are taken from the named contacts history sync brought; when there
are none, the people you have chats with stand in. If neither is known,
`sendStatus` says so rather than posting a message no one holds the key for —
pass `recipients` in that case.

## Send States in Chat

### Reading Messages

```js
// clear the chat's unread badge (sends no blue ticks)
await client.markChatRead('919634847671')
```

### Read Receipts for Many Messages

By default the client already sends a read receipt for each message as it
arrives. Create it with `new WhalibmobClient({ autoRead: false })` to decide
yourself.

`readMessages()` sends blue ticks for many messages at once, across any number
of chats. Messages from the same chat (and, in a group, the same sender) go out
together in one receipt. Your own messages (`fromMe: true`) are skipped.

```js
const { receipts, messages } = client.readMessages([
  { chatJid: '919634847671', id: '3EB0AAAA0001' },
  { chatJid: '919634847671', id: '3EB0AAAA0002' },
  { chatJid: '120363000000000000@g.us', id: '3EB0BBBB0001', participant: '447700900123' }
])
// receipts: 2 (one per chat and sender), messages: 3
```

Each key takes `chatJid` (or `remoteJid`), `id` and, in a group, the
`participant` who sent it. Pass `{ type: 'played' }` as the second argument to
mark voice notes as played instead. For one chat, `markRead(jid, ids)` still
works as before.

### Mark Voice Message Played

Send a `played` receipt for a received voice note (push-to-talk audio). This tells the sender that you have listened to the message.

```js
// msgId: ID of the audio message, from: full JID of the sender (msg.from)
client.markMessagePlayed('3EB0ABCDEF123456', '919634847671@s.whatsapp.net')

// in a group: the group, then who sent it
client.markMessagePlayed(msg.id, msg.from, msg.participant)
```

### Update Presence

```js
// set yourself as online / offline globally
// (returns false and sends nothing while no display name is set)
client.setOnline(true)
client.setOnline(false)

// show typing or recording in a specific chat
client.setChatPresence('919634847671', 'composing')   // typing
client.setChatPresence('919634847671', 'recording')   // recording audio
client.setChatPresence('919634847671', 'paused')      // stopped
```

## Modifying Chats

Pinning, archiving, muting, marking read and starring are **app state**. That is
WhatsApp's own synchronised settings store — the same one your phone writes to —
so a change made here shows up on the phone and on every other linked device,
and survives reinstalling.

Each of these is `async`, sends a patch, and waits for the server to accept it.
The local view only moves once the change is actually stored, and they throw if
the server refuses.

They return a boolean: **whether the change reached app state**, and so whether
other devices will see it.

```js
const synced = await client.pinChat('919634847671')
if (!synced) console.log('pinned here, but your phone will not know')
```

> [!IMPORTANT]
> **App state needs a key, and where that key comes from depends on how you
> connected.**
>
> A **linked session** (QR, pairing code or passkey) is a companion. Your phone shares an app
> state key with it automatically, shortly after linking — so everything on this
> page works, in both directions.
>
> An **SMS session** *is* the primary device. Nobody shares a key with it,
> because it is the device that would create one. Unless you have linked a
> companion to it, there is no app state to read or write.
>
> Check with `client.canSyncAppState()`.
>
> When there is no key, these calls **do not throw**. `muteChat`, `unmuteChat`
> and `markChatRead` fall back to the request a primary device sends for itself,
> which is what this library did before app state existed. `pinChat`,
> `archiveChat` and `starMessage` have no such request, so they update this
> session only. Either way the return value is `false`, which is how you tell.

### Archive / Unarchive a Chat

```js
await client.archiveChat('919634847671')     // unpins it too, as the phone does
await client.unarchiveChat('919634847671')
```

### Mute / Unmute a Chat

```js
await client.muteChat('919634847671', 8 * 60 * 60 * 1000)  // 8 hours
await client.muteChat('919634847671', 0)                   // until unmuted
await client.unmuteChat('919634847671')
```

### Mark a Chat Read / Unread

This is the chat's own unread badge. To send read receipts (blue ticks) for
particular messages, use `markRead()` instead.

```js
await client.markChatRead('919634847671')
await client.markChatUnread('919634847671')
```

### Pin / Unpin a Chat

```js
await client.pinChat('919634847671')
await client.unpinChat('919634847671')
```

### Star / Unstar a Message

The third argument says whether the message being starred is one you sent. It is
part of how the star is filed, so getting it wrong stars a different message.

```js
await client.starMessage('MSGID123', '919634847671', true)   // yours
await client.unstarMessage('MSGID123', '919634847671', false) // theirs
await client.starMessage('MSGID123', '120363000000000000@g.us', false, msg.participant) // in a group, whose it is
```

### Labels

Labels are the coloured tags a WhatsApp Business account files chats under. A label is identified by an id you choose; create or change it, then put it on a chat or on one message.

```js
await client.editLabel('5', { name: 'VIP', color: 3 })          // create, rename or recolour
await client.labelChat('919634847671', '5')                     // tag a chat
await client.labelMessage('919634847671', '5', 'MSGID123')      // tag one message
await client.labelChat('919634847671', '5', false)              // remove the tag
await client.editLabel('5', { deleted: true })                  // delete the label
```

### Delete a Message for Me

Removes one message from this account's devices only; nobody else's copy changes. This is not `deleteMessage(..., true)`, which revokes it for everyone.

```js
await client.deleteMessageForMe('919634847671', 'MSGID123', true, {
  timestamp: 1700000000,   // the message's time, unix seconds
  deleteMedia: true
})
```

Both of these are app-state changes, so they need a session that can sync app state (`client.canSyncAppState()`), and they throw when it cannot. Changes made on the phone arrive as `label_edit`, `label_association`, `message_deleted_for_me`, `status_muted` and `unarchive_chats_setting` — see [All Events](events-history.md#connection-health-sync-and-account-events).

<a id="app-state-sync"></a>

### Reading Changes Made Elsewhere

The traffic runs both ways. When you pin a chat on your phone, mute a group from
another linked device, or rename a contact, that change is waiting in app state
for this session to pick up.

`syncAppState()` fetches it. It is called for you whenever the server says
something has moved — so with a listener attached you generally never need to
call it by hand. On an SMS session with no companions linked there is nothing to
fetch, and it reports `waitingForKeys` instead.

```js
client.on('chat_pinned',     (u) => u.remote && console.log('pinned elsewhere:', u.jid))
client.on('chat_archived',   (u) => u.remote && console.log('archived elsewhere:', u.jid))
client.on('chat_muted',      (u) => u.remote && console.log('muted elsewhere:', u.jid, u.until))
client.on('chat_read',       (u) => u.remote && console.log('read elsewhere:', u.jid))
client.on('message_starred', (u) => u.remote && console.log('starred elsewhere:', u.msgId))
client.on('contact_update',  (u) => console.log('contact renamed:', u.jid, u.name))
client.on('push_name_update',(u) => console.log('your display name is now', u.name))
```

`remote: true` marks a change as somebody else's doing. Your own calls emit the
same events without it — they carry `synced` instead — so a listener can tell the
two apart and avoid echoing a change back where it came from.

To pull on demand:

```js
// everything
const r = await client.syncAppState()
console.log(r.applied, 'change(s)')

// or just one part of it
await client.syncAppState(['regular_low'])

// re-read everything from scratch, discarding what we hold
await client.syncAppState(null, { snapshot: true })
```

The result reports each collection separately:

```js
{
  applied: 3,
  collections: {
    regular_low: { version: 41, applied: 3, skipped: 0, snapshot: false, macOk: true }
  }
}
```

The five collections are `critical_block`, `critical_unblock_low`,
`regular_high`, `regular_low` and `regular`. Which one a setting lives in is
WhatsApp's choice, not yours — the methods above already file each change where
it belongs.

**When it repairs itself.** Each collection carries a running hash that has to
keep agreeing with the server's. If it stops — a patch went missing, or one
could not be decrypted — the incremental history is no longer trustworthy, so
that collection is thrown away and re-read whole. This happens on its own, once
per sync, and shows up as `snapshot: true` in the result.

If even the whole collection cannot be verified (`macOk: false` beside
`snapshot: true`), a linked device asks the phone for its own copy, once a day
for each collection. The copy arrives as an `app_state_sync` with
`recovery: true`. To ask for one yourself:

```js
await client.requestAppStateRecovery('regular_low')   // null when already asked today
```

**Events for anything not modelled here.** WhatsApp tracks more in app state than
this library turns into methods. Rather than dropping those, they are emitted
raw, so it is at least visible that something happened:

```js
client.on('app_state_mutation', ({ collection, index, action, removed }) => {
  console.log('unhandled app state change', index)
})
```

### Disappearing Messages

| Duration | Seconds |
|---|---|
| Off | 0 |
| 24 hours | 86 400 |
| 7 days | 604 800 |
| 90 days | 7 776 000 |

```js
// set disappearing timer for a specific chat (DM or group)
await client.changeEphemeralTimer('919634847671', 86400)
await client.changeEphemeralTimer('120363000000000000@g.us', 604800)

// remove disappearing messages
await client.changeEphemeralTimer('919634847671', 0)
```


---

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)
