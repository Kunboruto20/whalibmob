# Handling Events & History Sync

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)

---

## Handling Events

whalibmob uses the EventEmitter syntax for events.

### Example to Start

```js
const { WhalibmobClient } = require('whalibmob')
const os   = require('os')
const path = require('path')

async function main() {
  const client = new WhalibmobClient({
    sessionDir: path.join(os.homedir(), '.waSession')
  })

  client.on('connected', () => console.log('connected'))

  // The client reconnects on its own after a dropped connection. Only log here:
  // building a second client in this handler would put two connections on the
  // same account, and one more after every drop.
  client.on('disconnected', () => console.log('disconnected'))
  client.on('reconnecting', ({ attempt, delay }) =>
    console.log('reconnecting in', delay, 'ms, attempt', attempt))
  client.on('reconnected', () => console.log('reconnected'))

  client.on('message', msg => {
    const d = msg.decoded
    if (d && d.type === 'text') console.log('message from', msg.from, d.text)
  })

  // loggedOut: the session itself is gone. willReconnect: the refusal will pass
  // (a 503) and the client comes back on its own.
  client.on('auth_failure', ({ reason, loggedOut, willReconnect }) => {
    if (!loggedOut) return console.error('login refused:', reason, willReconnect ? '(retrying)' : '')
    console.error('session refused:', reason)
    process.exit(1)   // re-register the number, or link it again
  })

  // Keep this one: with no 'error' listener Node throws, and a dropped
  // connection would end the process.
  client.on('error', err => console.error('error:', err.message))

  await client.init('919634847671')            // resolves once logged in
  await client.sendText('919876543210', 'Hello!')
}

main().catch(err => { console.error(err.message || err); process.exit(1) })
```

### All Events

| Event | Payload | Description |
|---|---|---|
| `connected` | — | Session authenticated and ready |
| `disconnected` | — | Connection closed |
| `reconnecting` | `{ attempt, delay }` | Lost connection, will retry |
| `reconnected` | — | Connection restored |
| `auth_failure` | `{ reason, loggedOut, willReconnect, location, message }` | The server refused the login. `message` says what the code means; `violationType`, `violationReason`, `appealToken` and `url` are there when the server sent them. `loggedOut: true` means the session is gone. `willReconnect` says whether the client comes back on its own: a companion does after a server error (500, 503) or an expired login token (413, 414), and stops on any other refusal, a temporary ban included |
| `message` | message object | Incoming message received |
| `receipt` | `{ type, id, ids, from, participant, ts }` | Delivery / read / played receipt. One receipt can cover several messages: `ids` holds them all, `id` is the first. `participant` is who sent it in a group, else `null`. `type` is `''` for a delivery, else `read`, `played`, `retry`, … as the server sent it |
| `message_unavailable` | `{ id, from, participant, chat, ts, type, viewOnce, fromMe, isGroup, pushName, node }` | Companion mode: the server holds a message back from linked devices. With `viewOnce: true` only the phone can open it; anything else is asked of the phone, and arrives as a `message` with `resentByPhone: true` if it answers |
| `presence` | `{ from, available, lastSeen }` | Contact came online or went offline. `lastSeen` is in seconds, `null` when they hide it |
| `chat_presence` | `{ chat, participant, isGroup, state, media }` | Somebody is typing (`state: 'composing'`), recording (`media: 'audio'`) or stopped (`'paused'`) |
| `group_update` | `{ type, groupJid, actor, timestamp, … }` | Something changed in a group. `add`, `remove`, `promote` and `demote` carry `participants`; `subject` carries `subject`; `description` carries `description`; `announce`, `restrict` and `membership_approval_mode` carry `enabled`; `ephemeral` carries `expiration` in seconds, 0 for off; `member_add_mode` carries `mode`; `invite` carries the new `code` and `link`; `link` and `unlink` carry `linkType` and `linkedGroup` (a community's groups); `suspended` carries `enabled`; `create` — you are in a new group — carries `metadata` |
| `notification` | `{ type, attrs, node }` | Every notification the server pushes, raw; `node` is the stanza |
| `call` | `{ from, id, status, tag, creator, creatorAlt, groupJid, platform, version, reason, ts, node }` | A call stanza. `id` is what `rejectCall()` needs, `creator` is who placed the call (it differs from `from` in a group), and `status` is the stage: `offer`, `offer_notice`, `ringing`, `accept`, `preaccept`, `transport`, `terminate`, `reject` or `unknown` |
| `chat_read` | `{ jid, read, remote?, synced? }` | Chat marked read (`read: true`) or unread (`read: false`) |
| `chat_muted` | `{ jid, muted, until?, remote?, synced? }` | Chat muted or unmuted; `until` is epoch ms (−1 = indefinite). On an unmute it is `0`, or absent when this client did it |
| `chat_pinned` | `{ jid, pinned, remote?, synced? }` | Chat pinned or unpinned |
| `blocklist` | `{ action, dhash, prevDhash, changes }` | Block list changed on another device; `changes` is `[{ jid, action }]` |
| `privacy_settings` | `{ changes, settings }` | Privacy settings changed on another device |
| `chat_archived` | `{ jid, archived, remote?, synced? }` | Chat archived or unarchived |
| `message_starred` | `{ msgId, chatJid, starred, fromMe?, remote?, synced? }` | Message starred or unstarred |
| `chat_removed` | `{ jid, kind, remote }` | A chat was cleared (`kind: 'clear'`) or deleted (`kind: 'delete'`) on another device |
| `contact_update` | `{ jid, name, firstName, lid, username, removed, remote }` | A contact was renamed or removed elsewhere |
| `push_name_update` | `{ name, remote }` | Your own display name changed on another device |
| `app_state_sync` | `{ collections, applied }` | An app-state sync finished; see [Reading Changes Made Elsewhere](messaging.md#reading-changes-made-elsewhere) |
| `app_state_mutation` | `{ collection, index, action, removed, version }` | An app-state change this library does not model |
| `app_state_key_missing` | `{ collection, keyId }` | App state cannot be read until your phone shares this key |
| `app_state_keys` | `{ keys }` | Your phone shared app-state sync keys; a sync starts automatically |
| `account_restriction` | `{ active, remaining, remainingMs, endsAtDate, enforcementType, reason, source }` | The account was restricted or the restriction was lifted — see [When 463 Means the Account Is Restricted](#when-463-means-the-account-is-restricted) |
| `username_update` | `{ jid, username, own }` | Somebody's username, or this account's (`own`), was set, changed or removed (`null`) |
| `mex_notification` | `{ opName, data }` | A server push over `w:mex` this library does not model |
| `linking_restriction` | `{ active, endsAt, code, text, observedAt }` | Linking a companion was refused with 463, or is allowed again — see [Linking a companion while restricted](#linking-a-companion-while-restricted) |
| `stream_error` | `{ reason, code, conflictType, childTag, node }` | Server sent a stream error; the client reconnects once the connection closes |
| `connection_replaced` | `{ message }` | Another client connected with this session and took it over. The client stops and does not reconnect |
| `decrypt_error` | `{ id, from, participant, err, hide, node }` | Failed to decrypt an incoming message; the sender is asked for it again. `hide: true` is one nobody would miss, such as a reaction |
| `session_damaged` | `{ file, setAside }` | Companion mode: the session file could not be read. It was renamed, with the keys that go with it, and the device has to be linked again |
| `skdm_error` | `{ group, sender, err }` | A group sender key could not be read, so messages from that sender may not decrypt |
| `identity_change` | `{ jid, user, ts }` | A contact's identity key changed; every session and identity kept for them was dropped and the next message builds a fresh session. |
| `session_refresh` | `{ node }` | The server sent another `<success>` on a connection that was already open |
| `media_conn_error` | Error | The server refused the media connection, so uploads have nowhere to go |
| `node_error` | `{ tag, node?, err }` | Handling one incoming stanza threw, or your own `message` listener did; the connection carries on |
| `node`, `iq`, `ib` | the node, `{ id, type, xmlns, node }`, `{ node }` | Raw stanzas: a tag the library does not handle, an IQ nobody was waiting for, and every `<ib>` |
| `close` | — | `disconnect()` ran, called by you or by the library. A connection that drops gives `disconnected` |
| `error` | Error | A transport, login or pairing error. Always listen for it: with no listener Node throws the error and the process ends |

The events of linking (`qr`, `paired`, `history_sync`, …) are listed in
[Companion Mode](linking.md#events), and `tos_notices` is under
[Terms-of-Service Notices](profile-privacy.md#terms-of-service-notices).

`remote: true` on a chat event means the change was made on your phone or another
linked device rather than by this session. Your own calls carry `synced` instead,
saying whether the change reached app state — see
[Modifying Chats](messaging.md#modifying-chats).

The message object contains:

```js
{
  id:          string,   // unique message ID
  from:        string,   // sender JID, or the group's JID in a group — may be a LID (e.g. '112345678901234@lid')
  participant: string,   // who sent it: the member in a group, the same as from in a DM
  ts:          number,   // Unix timestamp (seconds)
  node:        object,   // raw XML node — node.attrs.sender_pn holds the real phone JID
  decoded:     object,   // structured payload — shape depends on message type (see below); absent on a message with no encrypted part, which has `text` instead
  isGroup:     boolean,  // true on a group message, absent otherwise
  fromMe:      boolean,  // you sent this from another of your own devices
  chat:        string,   // the conversation, without a device number — answer here
  pushName:    string,   // the name the sender goes by, or null
}
```

> [!NOTE]
> When you send a message from your phone, WhatsApp echoes a copy of it to every
> other device on the account, wrapped in a `DeviceSentMessage`. On that copy
> `from` is **your own JID** — it names the sender, not the chat. Use `chat`,
> which is the conversation whichever direction the message went, and `fromMe`
> to tell the two apart. The envelope's own fields are on
> `decoded.deviceSentMeta` (`destinationJid`, `phash`) if you need them raw.
> These messages are not answered with a read receipt: nothing was read by
> receiving your own message back.

> [!NOTE]
> WhatsApp Multi-Device uses **LID JIDs** internally. The `from` field may be a LID like
> `112345678901234@lid` rather than the real phone number. The phone number JID is in
> `msg.node.attrs.sender_pn` when the server sent it, and otherwise in the pairs the client has learned:
> ```js
> const spn = msg.node.attrs.sender_pn         // { user: '919634847671', server: 's.whatsapp.net' }, or undefined
> const phoneJid = spn ? spn.user + '@s.whatsapp.net' : (client.getPNForLID(msg.participant) || msg.participant)
> ```

The `decoded` object shape per message type:

```js
// Text
{ type: 'text', text: string }

// Image
{ type: 'image', caption: string, url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Video
{ type: 'video', caption: string, url: string, mimetype: string, mediaKey: Buffer, directPath: string }   // ptv: true on a round video note

// Audio (music file)
{ type: 'audio', url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Voice note (push-to-talk)
{ type: 'voice', url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Document
{ type: 'document', fileName: string, caption: string, url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Sticker
{ type: 'sticker', url: string, mimetype: string, mediaKey: Buffer, directPath: string }

// Reaction
{ type: 'reaction', emoji: string, key: { remoteJid, fromMe, id, participant }, senderTimestampMs: number }

// Location
{ type: 'location', latitude: number, longitude: number, name: string, address: string, url: string }

// Contact (vCard)
{ type: 'contact', displayName: string, vcard: string }

// Several contacts in one message
{ type: 'contacts', displayName: string, contacts: [{ displayName, vcard }] }

// Live location
{ type: 'liveLocation', latitude: number, longitude: number, accuracyInMeters: number, caption: string, sequenceNumber: number }

// Event
{ type: 'event', name: string, description: string, location: { latitude, longitude, name, address } | null,
  joinLink: string, startTime: number, endTime: number, isCanceled: boolean, extraGuestsAllowed: boolean,
  isScheduleCall: boolean, reminder: number | null /* seconds before */ }

// Album: how many photos and videos follow, each as a message of its own
{ type: 'album', expectedImageCount: number, expectedVideoCount: number }

// Personal invitation into a group — see Personal Invitations
{ type: 'groupInvite', groupJid: string, inviteCode: string, inviteExpiration: number,
  groupName: string, jpegThumbnail: Buffer|null, caption: string, isCommunity: boolean }

// Protocol: subtype 'revoke', 'message_edit', 'ephemeral', ... ; key names the message acted on
{ type: 'protocol', subtype: string, protocolType: number, key: { remoteJid, fromMe, id, participant },
  ephemeralExpiration: number, editedMessage: object }   // the last two only on a timer change / an edit

// Poll, and a vote on one
{ type: 'poll', question: string, options: string[], selectableOptionsCount: number, encKey: Buffer|null }
{ type: 'pollVote', pollKey: { remoteJid, fromMe, id }, encPayload: Buffer, encIv: Buffer, senderTimestampMs: number }

// Somebody's choice on buttons, a list or a flow
{ type: 'interactiveResponse', kind: 'buttons'|'template'|'list'|'native_flow', id: string, text: string }

// Pin / keep in chat
{ type: 'pinInChat', pinned: boolean, targetKey: object }
{ type: 'keepInChat', kept: boolean, targetKey: object }

// Sealed under another message's secret: 'encReaction', 'encComment', 'encEventResponse', 'secretEncrypted'
{ type: 'encReaction', targetKey: object, encPayload: Buffer, encIv: Buffer }

// Business messages
{ type: 'buttons', title: string, text: string, footer: string, media: object, buttons: [{ id, text }] }
{ type: 'list', title: string, text: string, buttonText: string, footer: string, sections: [{ title, rows: [{ id, title, description }] }] }
{ type: 'template', title: string, text: string, footer: string, media: object, buttons: [{ type, index, text, id, url, phoneNumber }] }
{ type: 'interactive', title: string, text: string, footer: string, media: object, buttons: [{ name, params, paramsJson }], cards: object[] }
{ type: 'product', productId: string, title: string, priceAmount1000: number, currency: string, businessOwnerJid: string, media: object }
{ type: 'order', orderId: string, itemCount: number, title: string, totalAmount1000: number, currency: string }

// Also: 'stickerPack', 'pollResult', 'comment', 'callLog', 'newsletterInvite', 'eventInvite',
// 'scheduledCall', 'scheduledCallEdit', 'requestPhoneNumber'

// Anything else: what it is called, and the whole Message as it came
{ type: 'unknown', name: string, raw: Buffer }
```

### Connection Health, Sync and Account Events

| Event | Payload | Description |
|---|---|---|
| `keepalive_timeout` | `{ errorCount, lastSuccess }` | A keepalive ping went unanswered for 10 seconds. `errorCount` is how many in a row, `lastSuccess` when the last answer came (ms). A companion's connection is dropped and dialled again after three minutes of silence; on an SMS session that is up to you, with `disconnect({ reconnect: true })` |
| `keepalive_restored` | `{ missed }` | The first ping answered after one or more were missed |
| `offline_sync_preview` | `{ total, appDataChanges, messages, notifications, receipts }` | What the server is about to replay from while you were away |
| `offline_sync_completed` | `{ count }` | The replay is done; what arrives from here on is live |
| `temporary_ban` | `{ code, expireSecs, expiresAt }` | The account is temporarily banned. The session survives; the server refuses it until the ban runs out, and a companion does not try again by itself. `message`, `url` and `appealToken` are there when the server sent them |
| `qr_scanned_without_multidevice` | `{}` | The QR was scanned by a phone with multi-device off. The same QR still works once it is on |
| `picture_update` | `{ jid, author, removed, pictureId, ts }` | A contact or group changed or removed its picture. Your own, changed on another device, comes with `pictureId: null` |
| `about_update` | `{ jid, about, ts }` | A contact changed its "about" text |
| `newsletter_live_update` | `{ jid, ts, messages }` | Count changes on a channel you subscribed to with `subscribeNewsletterLiveUpdates` |
| `label_edit` | `{ labelId, name, color, deleted }` | A label was created, changed or deleted |
| `label_association` | `{ labelId, jid, msgId, labeled }` | A label was put on, or taken off, a chat (`msgId` null) or a message |
| `message_deleted_for_me` | `{ jid, msgId, fromMe, deleteMedia }` | A message was deleted on this account's devices only |
| `status_muted` | `{ jid, muted }` | A contact's status updates were muted or unmuted |
| `unarchive_chats_setting` | `{ unarchiveChats }` | Whether archived chats come back when a message arrives |

The app-state events carry `remote: true` when the change was made on another device and `synced: true` when this client made it.

A keepalive example — drop a connection that has gone silent:

```js
client.on('keepalive_timeout', ({ errorCount }) => {
  if (errorCount >= 3) client.disconnect({ reconnect: true })
})
```

---

## Handling Errors

Every error the library raises itself is a [Boom](https://hapi.dev/module/boom/), apart from a few argument checks that throw a plain `TypeError` (`changeName(42)`, a malformed `additionalNodes`) and the Signal errors below. A Boom is still an `Error`: `err.message`, `err.stack` and `instanceof Error` work as they always did, and the string `err.code` some errors carry (`PAIRING_CODE_REFUSED`, `IQ_TIMEOUT`, …) is untouched. What it adds is an HTTP-style status, so you can branch on the kind of failure instead of matching message text:

```js
const { Boom } = require('whalibmob')   // or require('@hapi/boom')

try {
  await client.createGroup('Team', members)
} catch (err) {
  if (!(err instanceof Boom)) throw err          // not ours: a Node or dependency error

  switch (err.output.statusCode) {
    case 428: await reconnect(); break           // not connected
    case 408: await retryLater(); break          // the server did not answer in time
    case 403: console.log('not allowed'); break  // the server's own refusal, passed through
    default:  console.error(err.message)
  }
}
```

| Status | Meaning |
|---|---|
| `400` | You passed something unusable, or data would not parse |
| `401` | Not authenticated — logged out, wrong code or PIN |
| `403` | The server refuses this client or account outright |
| `404` | Something that had to exist does not — a session, a key, a file |
| `405` | The call does not apply to this kind of session (e.g. a primary-only call on a companion) |
| `408` | No answer in time |
| `409` | It is already there, or already done |
| `413` | Something is larger than it is allowed to be |
| `428` | Not connected, or no session loaded yet |
| `429` | Too many attempts — wait |
| `500` | Unexpected: a bug, or a failure that fits nothing above |
| `501` | An optional piece (a package, a driver) is not available |
| `502` | A server answered, but not with what was asked for |

When the WhatsApp server or an HTTP endpoint names its own error status, that status is passed through as it came: a group action refused with `403` is a Boom with `statusCode` 403, an invite that expired is a `410`, a picture the server would not take is a `406`.

Three things to know:

- **`err.isBoom` is the cheap test.** Errors that come from Node (`ECONNRESET`, `ENOENT`) or from a dependency reach you as they are, so check `err.isBoom` (or `err instanceof Boom`) before reading `err.output`.
- **The same goes for the `error` event** and for every event that hands you an error (`decrypt_error`, `pair_error`, `history_sync_error`, …).
- **The Signal protocol layer keeps its own classes.** `SignalError` and its subclass `UntrustedIdentityError` (both under `Signal.libsignal`) carry a stable string on `err.code`: `NO_SESSION`, `UNTRUSTED_IDENTITY`, `INVALID_MESSAGE`, … The usual ones (no session, a missing pre-key, a duplicate message) reach you as a Boom with that same `err.code` and the original on `err.cause`.

### Requests, Acknowledgements and Lost Connections

A linked device waits up to 75 seconds for the server, for a request as for a sent message. When the connection drops in between, the same request or message goes out once more on the next connection, if it is back in time (5 seconds for a request, 15 for a message). An SMS session waits 15 seconds for a request and sends nothing twice.

A send that a linked device gets no acknowledgement for rejects, so catch it: left uncaught, a rejected promise ends the Node process.

```js
try {
  await client.sendText(jid, 'Hello!')
} catch (err) {
  // 408: no acknowledgement in time, 428: the connection did not come back
  console.log('not confirmed:', err.message)
}
```

After either of the two the message may still have been delivered, so sending it again can make it arrive twice. An SMS session resolves with `status: 'sent'` after 20 seconds without an acknowledgement.

The ids of the messages a linked device sends start with `3EB0`, the mark of a web client. Do not read anything else into an id.

---

## History Sync

### How History Sync Works

When whalibmob is linked as a companion (`connectWeb()`), the phone automatically sends it the account's chat history.
A number registered over SMS is itself the phone: nobody sends it history, and `history_sync` does not fire there.
The library handles the entire pipeline **without any code from you** — you only need to listen
to the events if you want to use the data.

The full internal flow:

1. WhatsApp server sends an encrypted `ProtocolMessage` (type 5) containing a `HistorySyncNotification`.
2. The library decrypts it via Signal Protocol.
3. `HistorySyncHandler` downloads the encrypted blob from WhatsApp's CDN (`mmg.whatsapp.net`), or reads the inline payload if the server embedded it directly. A download that fails for the network's sake is tried up to five times on each media host, through the proxy if one is set. Chunks are read one at a time, in the order they came.
4. The blob is decrypted with **AES-256-CBC** using an HKDF key derived from `"WhatsApp History Keys"`.
5. The result is decompressed with **zlib** and decoded from **protobuf** (WAProto v2.3000.x — field numbers verified against the official proto definition).
6. Chats, contacts, push names, LID↔PN mappings, **tcTokens** and every message **with its content** are merged into the disk store, along with the statuses, the call log and the past members of groups.
7. tcTokens from history are seeded into `TcTokenStore` so the first outbound DM after reconnect already carries a valid `<tctoken>` node (prevents error 463 on cold start). The newer of two tokens wins.
8. The secret each message carries (`messageSecret`) is kept, so votes, encrypted reactions and edits on messages from before the link can still be opened. The NCT salt, the companion meta nonce and the chat DB LID migration time are kept on the session.
9. A `hist_sync` receipt is sent to your own account, and the `history_sync` event fires with what was received.
10. The chunk, read and stored, is deleted from the media server.

A history sync, or an app state key share, is only acted on when it comes from your own account.

History arrives in **multiple chunks**. Each chunk fires one `history_sync` event. The first chunk (sync type `INITIAL_BOOTSTRAP`) is usually the largest and carries the most recent conversations.

### Listening to History Sync Events

```js
const { WhalibmobClient } = require('whalibmob')
const os   = require('os')
const path = require('path')

const client = new WhalibmobClient({
  sessionDir: path.join(os.homedir(), '.waSession')
})
client.on('error', err => console.error('error:', err.message))

// history_sync fires once per history chunk — may fire multiple times on first connect
client.on('history_sync', result => {
  console.log('History sync chunk received:')
  console.log('  type    :', result.syncTypeName)   // e.g. 'INITIAL_BOOTSTRAP', 'RECENT', 'FULL'
  console.log('  progress:', result.progress)        // 0-100 server-reported
  console.log('  chunk   :', result.chunkOrder)
  console.log('  chats   :', result.chats.length)
  console.log('  contacts:', result.contacts.length)
  console.log('  pushNames:', (result.pushNames || []).length)
})

// history_sync_error fires if a chunk fails to download or decrypt
client.on('history_sync_error', ({ err, notification, msgId }) => {
  console.error('History sync failed:', err.message)
  console.error('  syncType:', notification.syncType)
})

// a session that is already linked — history only goes to companions
client.connectWeb('919634847671').catch(err => console.error(err.message))
```

The `result` object shape emitted by `history_sync`:

```js
{
  syncType:      number,   // HistorySyncType enum value
  syncTypeName:  string,   // 'INITIAL_BOOTSTRAP' | 'RECENT' | 'FULL' | 'PUSH_NAME' | 'NON_BLOCKING_DATA' | 'ON_DEMAND'
  progress:      number,   // 0-100, server-reported progress
  chunkOrder:    number,   // chunk sequence number
  chats: [                 // one entry per conversation in this chunk
    {
      id:               string,   // chat JID e.g. '919634847671@s.whatsapp.net' or '120363...@g.us'
      name:             string,   // display name (may be undefined for unknown contacts)
      unreadCount:      number,
      lastMsgTimestamp: number,   // Unix seconds
      messageCount:     number    // number of messages in this chunk for this chat
    }
  ],
  contacts: [              // one entry per contact discovered in this chunk
    {
      id:       string,
      name:     string,
      username: string,    // WhatsApp username if set
      pnJid:    string,    // phone-number JID e.g. '919634847671@s.whatsapp.net'
      lidJid:   string     // LID JID e.g. '112345678901234@lid'
    }
  ],
  pushNames:     Array,    // push-name entries { id, pushname }
  lidPnMappings: Array,    // LID<->PN mapping entries { lidJid, pnJid }
  // Every conversation as decoded. Each message has `key`, `messageTimestamp`,
  // `participant`, `pushName`, `status`, and `message` — its content, decoded the
  // same way as `decoded` on a live `message` event ({ type: 'text', text }, ...).
  // A conversation also carries archived, pinned, muteEndTime (-1: no end),
  // markedAsUnread, participants [{ jid, rank }] and more. A message can also carry
  // `reactions` [{ key, text, senderTimestampMs }], and a poll its `pollVotes`
  // [{ key, selected, selectedHashes, votedAt }]; `key` says whose each one is.
  conversations: Array,
  nctSalt:            Buffer|null,
  companionMetaNonce: string|null,
  // The statuses the phone still had, in the shape of the messages above.
  statuses:         Array,
  calls:            Array,   // { callId, result: 'missed'|'connected'|..., callType, startTime, duration, isIncoming, isVideo, isCallLink, creatorJid, groupJid, participants }
  pastParticipants: Array,   // { groupJid, participants: [{ jid, reason: 'left'|'removed', leftAt }] }
  inlineContacts:   Array,   // { pnJid, lidJid, fullName, firstName, username }
  globalSettings:     object|null,  // { disappearingModeDuration, autoUnarchiveChats, chatDbLidMigrationTimestamp, ... }
  merged:        object|null  // raw merged history store (see Reading the History Store below)
}
```

Sync type values:

| `syncTypeName` | When it fires |
|---|---|
| `INITIAL_BOOTSTRAP` | First connect — most recent conversations |
| `RECENT` | Reconnect after a short offline period |
| `FULL` | Full historical sync (older messages) |
| `PUSH_NAME` | Contact name updates only |
| `NON_BLOCKING_DATA` | Background low-priority data |
| `ON_DEMAND` | Explicitly requested by the client |
| `INITIAL_STATUS_V3` | Status updates |
| `NO_HISTORY`, `MESSAGE_ACCESS_STATUS` | A statement, not a chunk: every list is empty and `merged` is `null` |

### When a History Blob Cannot Be Fetched

A large history chunk is not sent inline: the phone uploads it and sends a notice with where it is and the key to open it. If that file is gone by the time you fetch it, tell the phone, and it uploads the chunk again:

```js
client.on('history_sync_error', ({ err, notification, msgId }) => {
  if (!notification.mediaKey) return
  client.sendHistorySyncServerErrorReceipt(msgId, notification.mediaKey).catch(console.error)
})
```

The receipt goes to your own account as a peer message, the same way a media re-upload request does.

### Persistent Files Written to Disk

The library automatically writes these files to `sessionDir` per account. You do not need to create or manage them. A companion session writes them with `.web` after the number (`<phone>.web.history.json`).

| File | Contents |
|---|---|
| `<phone>.history.json` | Chats, contacts, push names, LID↔PN mappings, tcTokens; once the phone has sent them, `calls` by call id, `pastParticipants` by group and `inlineContacts` by LID |
| `<phone>.messages.json` | Flat map of `msgId → message` (the same id in a second chat is filed as `msgId\|chat`; statuses have the `chatId` `status@broadcast`): who, when, status, and `message`, the content (Buffers as base64). Thumbnails and other byte strings over 1 KiB are left out — the `history_sync` event still has them — while a photo's `mediaKey`, digests and `directPath` are kept, so it can be downloaded |
| `<phone>.msgsecret.json` | The secrets of messages received, sent and synced, keyed by chat, sender and id |
| `<phone>.appStateKeys.json` | App-state sync keys, shared by your primary device |
| `<phone>.appState.json` | Per-collection app-state version, hash and index map |
| `<phone>.tctoken.json` | Trusted-contact token store (tcToken per contact JID) |
| `<phone>.abProps.json` | The server's settings for the account (AB props); a phone session only |

### Reading the History Store

After history sync completes, the client hands both files back parsed. On a
companion they are the `.web.` files; either call returns `null` until the first
history sync has written one:

```js
// ── Read chats ────────────────────────────────────────────────────────────────
const hist = client.getHistoryStore()     // <phone>.history.json, parsed
const msgs = client.getMessagesStore()    // <phone>.messages.json, parsed
if (!hist || !msgs) throw new Error('no history synced yet')

// List all chats sorted by last message time
const chats = Object.values(hist.chats)
  .sort((a, b) => (b.lastMsgTimestamp || 0) - (a.lastMsgTimestamp || 0))

for (const chat of chats.slice(0, 10)) {
  console.log(chat.id, '|', chat.name || '(unknown)', '|', chat.unreadCount, 'unread')
}

// ── LID ↔ PN lookup ───────────────────────────────────────────────────────────
// Look up LID JID from phone number JID
const myLid = hist.pnLidMap['919634847671@s.whatsapp.net']
console.log('LID:', myLid)   // e.g. '112345678901234@lid'

// Reverse: phone number JID from LID
const myPn = hist.lidPnMap[myLid]
console.log('PN:', myPn)

// ── Read message metadata ─────────────────────────────────────────────────────
const msgList = Object.values(msgs).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
console.log('Total messages indexed:', msgList.length)
console.log('Latest:', msgList[0])
```

Without a client, read the files themselves. They sit in the number's own
folder, which `sessionDirFor()` resolves (it also finds a session kept in the
older layout, loose in the base folder):

```js
const fs   = require('fs')
const os   = require('os')
const path = require('path')
const { sessionDirFor } = require('whalibmob')

const phone = '919634847671'
const dir   = sessionDirFor(path.join(os.homedir(), '.waSession'), phone)
// '.web.history.json' is a companion's file, the kind of session that receives history
const hist  = JSON.parse(fs.readFileSync(path.join(dir, phone + '.web.history.json'), 'utf8'))
```

### LID ↔ Phone Number on a Live Client

Messages more and more often arrive from a LID (`…@lid`) rather than a phone
number. The client keeps the pairs it has learned — from history sync, from
message senders and from earlier sessions — and answers from memory, without a
request to the server:

```js
client.getLIDForPN('919634847671@s.whatsapp.net')   // '112345678901234@lid', or null
client.getPNForLID('112345678901234@lid')           // '919634847671@s.whatsapp.net', or null
```

Both accept a bare number or a full JID, device suffix included, and return
`null` for a pair the client has not seen yet.

### Asking for Older Messages

On a companion, `fetchMessageHistory()` asks the phone for messages older than
one you already have. The answer arrives later, as an ordinary `history_sync`:

```js
// key and timestamp of the oldest message you hold in that chat
const oldest = { remoteJid: '919634847671@s.whatsapp.net', id: '3EB0A1B2C3D4E5F6', fromMe: false }
await client.fetchMessageHistory(50, oldest, 1730000000000)   // count, key, timestamp in ms
```

The phone decides how much it sends, and sends nothing for a chat it no longer
holds.

`hist.chats` schema per chat entry:

```js
{
  id:                     string,   // JID
  name:                   string,
  displayName:            string,
  unreadCount:            number,
  lastMsgTimestamp:       number,   // Unix seconds
  messageCount:           number,   // total messages indexed from history
  ephemeralExpiry:        number,   // disappearing messages timer in seconds, if set
  archived:               boolean,
  pinned:                 number,   // pin sort order (0 = not pinned)
  tcToken:                string,   // base64 — trusted-contact token (used internally by the library)
  tcTokenTimestamp:       number,   // Unix seconds — when the token was issued by the server
  tcTokenSenderTimestamp: number,   // Unix seconds — sender-side issuance timestamp for 7-day bucket dedup
  // also, when the phone sent them: muteEndTime, markedAsUnread, readOnly, conversationTimestamp,
  // participants, description, createdAt, createdBy. A field that was empty or false is left out.
}
```

`msgs` schema per message entry:

```js
{
  id:        string,   // WhatsApp message ID
  chatId:    string,   // JID of the conversation
  fromMe:    boolean,
  fromJid:   string,   // sender JID
  timestamp: number,   // Unix seconds
  pushName:  string,   // display name of sender at send time
  status:    number,   // 0=error 1=pending 2=server 3=delivered 4=read 5=played
  message:   object,   // the content, shaped like `decoded`; Buffers as base64
  starred:   boolean,  // only when starred
  messageStubType:       number,   // group notices ("X joined"), when it is one
  messageStubParameters: string[]
}
```

### tcToken — Error 463 Defense

> [!IMPORTANT]
> This section is informational. The entire tcToken lifecycle is **fully automatic**.
> You do not need to write any code for it.

WhatsApp counts every outbound DM sent **without** a `<tctoken>` node as an anonymous "reach-out" event. Once enough such events accumulate the server enforces a time-based **Reach-out Time-lock** and returns error `463` (`NackCallerReachoutTimelocked`), blocking all outbound messages and calls for a period.

whalibmob implements the full lifecycle to prevent this:

| Step | What the library does automatically |
|---|---|
| **History seed** | On every history sync chunk, `tcToken` bytes are extracted from each conversation in the protobuf and loaded into `TcTokenStore` in memory. The first send after reconnect already has a valid token ready — no 463 risk on cold start. |
| **Two tokens** | The token a DM **carries** is the one the contact issued **us** (it arrives in a `privacy_token` notification). The token the library **issues** goes to the contact, so that they can message us; issuing never hands us a token to attach. |
| **Attach on send** | Every direct message (protocol messages such as a revoke or an edit included) carries one `<tctoken>` for the whole stanza — every device of the recipient — when a live token from the contact is on file (28-day rolling window), keyed by the contact's LID. Without one it carries a `<cstoken>`. Nothing is fetched or waited for before sending. |
| **Attach on a resend** | A device that could not read a message asks for it again. On an SMS session the resend carries a `<tctoken>` or a `<cstoken>` by the same rule as the first copy: without one the server can refuse it with `463`, and the message stays unread on that device. A linked device's resend carries none. |
| **Issuing ours** | After a DM has gone out, the library sends `<iq type='set' xmlns='privacy'>` issuing our token to the contact, on their LID — the first time, then once per 7-day bucket, deduplicated in-flight and fire-and-forget. Only the issuance time is recorded; the answer carries no token. |
| **Incoming notification** | When a contact issues us a token, WhatsApp pushes a `<notification type='privacy_token'>`. The library stores it under the contact's LID (`sender_lid`, else the LID of `from`), never replacing a newer one. On an SMS session a token that names no time of its own is as old as its notification. |
| **Identity change re-issue** | When the server reports that a contact's identity key changed (an `encrypt` notification with `<identity>`), the library drops every session and identity kept for that contact, re-issues our token with the timestamp of the last issuance, and emits `identity_change`. |
| **Error 463 recovery** | If a send fails with error 463, the library issues our token, waits for the server's answer and, if a token from that contact is on file, sends the same stanza once more under a new id, with that token attached. With none on file, or if it is refused again, the send rejects with status `463`. |
| **Expiry** | Tokens use a 4-bucket rolling window (4 × 7 days = 28-day TTL). An expired token is no longer attached; the daily prune removes the entry once our own issuance to that contact has expired too. |

Token storage uses the **LID JID** of the contact (e.g. `112345678901234@lid`) as the key — never the phone-number JID — matching WhatsApp's internal convention.

**cstoken — the fallback.** When there is no `<tctoken>` for a recipient, the genuine client attaches a `<cstoken>` instead. Unlike a tctoken it is not granted per contact; it is computed locally:

```
cstoken = HMAC-SHA256(nctSalt, recipient-LID)
```

The `nctSalt` is an account-wide secret of 32 bytes that belongs to the phone. The recipient's LID has to be known; a recipient we have no LID for gets no `<cstoken>`.

| Session | Where the salt comes from |
|---|---|
| **SMS (the phone)** | Made by the library at the first login and kept in the session file, so a cstoken goes out from the first message. It never changes, and a session created by an older version gets one at its next login. Linked devices receive it with the history of a new link, and once over app state. That history also carries the tctokens held for its chats. |
| **QR / pairing code (a linked device)** | Received from the phone, over app state or in a history sync. Never made here: until it arrives, no cstoken is sent. `nct_salt` (`{ bytes }`) fires when it arrives over app state. |

On an SMS session the server has a say through the account's AB props: `24941` set to `0` stops cstokens, `24915` set to `0` stops giving the salt over app state, and `26897` is how often, in seconds, it is given again. If a message is refused with error 479 only as long as it carries a cstoken, it is sent once more without, and no more cstokens go out until the program restarts.

Like the rest of this section it is fully automatic — there is nothing to call.

<a id="account-restriction"></a>

### When 463 Means the Account Is Restricted

A `463` has two causes that look identical on the wire, and telling them apart matters because only one of them is worth retrying.

- **No privacy token for that one contact.** The library issues ours and re-sends once if it holds one from them; otherwise the send rejects.
- **The account is restricted.** WhatsApp has decided you are starting too many chats with people who never reply, and refuses *all* new conversations until the restriction expires. Existing chats keep working, which is why the account otherwise looks healthy. No retry helps — and sending more counts as further reach-outs, which makes it longer.

The expiry is never pushed to a client that has not asked. `fetchReachoutTimelock()` is the only way to learn it:

```js
const r = await client.fetchReachoutTimelock()

if (r.active) {
  console.log('restricted:', r.reason)
  console.log('ends at:   ', r.endsAtDate.toISOString())
  console.log('remaining: ', r.remaining)      // '04:59:20'
} else {
  console.log('not restricted')
}
```

```js
{
  active:          true,
  remaining:       '04:59:20',   // HH:MM:SS, hours not wrapped at 24
  remainingMs:     17960000,
  endsAt:          1800018000000,
  endsAtDate:      Date,
  enforcementType: 'BIZ_QUALITY',
  reason:          'too many people you messaged blocked or reported you',
  expiryUnknown:   false,        // true when the server withheld the end time; endsAt is then a guess, one minute ahead, and
                                 // active stays true until the server says otherwise
  checkedAt:       1800000040000
}
```

`getReachoutTimelock()` returns the same shape from what was last learned, without asking again — the countdown is recomputed on every call, so it is what a once-a-second display reads.

**You rarely need to call either.** A send refused with 463 triggers a check on its own (rate-limited to once a minute), and the server pushes an update both when a restriction starts and when it is lifted:

```js
client.on('account_restriction', (r) => {
  if (r.active) console.log('restricted for', r.remaining, '—', r.reason)
  else          console.log('restriction lifted')
})
```

`r.source` is `'notification'` when the server announced it and `'query'` when we asked.

A query that answers "not active" does not overwrite a restriction the server pushed with an end that has not passed yet: right after a fresh registration the two were seen to disagree within 40 ms, notification first. A notification that lifts it, or the end itself, still clears it.

### Linking a companion while restricted

The same restriction also refuses linking a companion: the pair-device IQ comes back as `<error code="463" text="account_reachout_restricted"/>`, sometimes while `fetchReachoutTimelock()` says not active. The approval still rejects with `PRIMARY_LINK_IQ_REJECTED`, now with the server's error on `err.serverError` (`{ code: 463, text: 'account_reachout_restricted' }`), and the client remembers it:

```js
client.on('linking_restriction', (r) => {
  if (r.active) console.log('linking refused (463)', r.endsAt ? 'until ' + new Date(r.endsAt).toISOString() : 'end unknown')
  else          console.log('linking allowed again')
})

const r = client.getLinkingRestriction()
// { active: true, endsAt: null, code: 463, text: 'account_reachout_restricted', observedAt: 1800000040000 }
```

The refusal carries no end time, so `endsAt` is set only when the server pushes the reach-out restriction with one. The state lives in memory and ends with an accepted pair-device or a notification that lifts the restriction.

> [!NOTE]
> A first restriction is usually around five hours. Repeats get longer. Nothing
> client-side shortens it; the only thing that helps is not sending more
> unanswered first messages while it is on.

> [!NOTE]
> **This transport answers in one of two encodings**, and the reply says which:
> JSON, or Argo — Meta's compact binary encoding for GraphQL. Both are read.
> WhatsApp sends Argo with its self-describing flag set, so it carries its own
> field names and decodes without the GraphQL schema the query was written
> against.
>
> Do not add a `format` attribute to the query in the hope of steering this — it
> was tried against a live server, which responded by dropping the stanza
> entirely and answering nothing.
>
> Some servers answer tersely — a bare `false` or `true` rather than the object
> with the expiry in it. `false` is taken as "no restriction", because it is a
> definite answer rather than a missing one. `true` sets `active` with
> `expiryUnknown: true`, since it says there is a restriction but not when it
> ends; the countdown then comes from the announcement.
>
> An answer that is neither — `null`, or anything that says nothing either way —
> throws with the decoded value on `err.mexDecoded`, rather than being reported
> as "not restricted". An all-clear invented from an answer that never gave one
> would have you send more messages and lengthen the very restriction you were
> asking about.
>
> The `account_restriction` event does not depend on any of this. The server
> *announces* a restriction starting and lifting, and those announcements carry
> the countdown. Keep a listener attached and you are told either way.

### What Is Automatic vs What You Need to Do

**Everything in the "Automatic" column requires zero code from you.**

| Feature | Automatic | Notes |
|---|---|---|
| Download history blob from CDN | ✅ | |
| Decrypt history blob (AES-256-CBC + HKDF) | ✅ | |
| Decompress zlib | ✅ | |
| Decode protobuf (WAProto v2.3000.x) | ✅ | Field numbers verified against official proto |
| Persist chats / contacts / push names | ✅ | Written to `<phone>.history.json` |
| Persist message metadata | ✅ | Written to `<phone>.messages.json` |
| Persist app-state sync keys | ✅ | Written to `<phone>.appStateKeys.json` |
| Sync app state when the server says it changed | ✅ | Pins, archives, mutes, stars, contact names |
| Verify app-state MACs and LT hash | ✅ | A collection that drifts is re-read from a snapshot |
| Persist app-state versions across restarts | ✅ | Written to `<phone>.appState.json` |
| Seed tcTokens into memory on connect | ✅ | Prevents error 463 on first send after reconnect |
| Attach tcToken to every outbound DM | ✅ | |
| Issue fresh tcTokens after each send | ✅ | Once per 7-day bucket per contact |
| Handle incoming `privacy_token` notifications | ✅ | |
| Re-issue tcToken after peer identity change | ✅ | |
| Recover from error 463 with automatic retry | ✅ | |
| Check for an account restriction after a 463 | ✅ | Rate-limited to once a minute |
| Track restriction start / lift pushed by the server | ✅ | Raised as `account_restriction` |
| Populate in-memory LID↔PN maps | ✅ | |
| Listen to `history_sync` event | 🔵 Optional | Only if your app needs to react to history data |
| Read `<phone>.history.json` | 🔵 Optional | Only if your app needs chat/contact data at rest |
| Read `<phone>.messages.json` | 🔵 Optional | Only if your app indexes messages |

**Minimum working integration — history sync, tcTokens, and error-463 defense all active with zero extra code:**

```js
const { WhalibmobClient } = require('whalibmob')
const os   = require('os')
const path = require('path')

const client = new WhalibmobClient({
  sessionDir: path.join(os.homedir(), '.waSession')
})
client.on('error', err => console.error('error:', err.message))

// History sync, tcToken seeding, error-463 defense, and all disk persistence
// happen automatically. Add the listeners below only if your app needs the data.

client.on('history_sync', result => {
  // Optional — fires once per chunk (multiple times on first connect)
  console.log('[', result.syncTypeName, ']',
    result.chats.length, 'chats,',
    result.contacts.length, 'contacts')
})

client.on('history_sync_error', ({ err }) => {
  // Optional — log failures (library continues working even if a chunk fails)
  console.error('History chunk failed:', err.message)
})

// init() for a registered number; connectWeb() for a linked one, which is
// the only kind that receives history
client.connectWeb('919634847671').catch(err => console.error(err.message))
```



---

[← Back to the README](../README.md) · [Documentation index](../README.md#documentation)
