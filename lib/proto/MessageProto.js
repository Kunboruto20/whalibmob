'use strict';

const { Boom } = require('@hapi/boom');
const { decodeKind, otherKind } = require('./MessageKinds');

const WIRE_VARINT = 0;
const WIRE_64     = 1;
const WIRE_LEN    = 2;

function tag(fieldNumber, wireType) {
  return encodeVarint((fieldNumber << 3) | wireType);
}

function encodeVarint(n) {
  // Use Math.floor/% instead of bitwise ops to handle values > 2^31 safely
  // (JavaScript bitwise ops coerce to Int32, breaking timestamps in ms, large file sizes etc.)
  const bytes = [];
  let val = Math.floor(n);
  while (val > 127) {
    bytes.push((val % 128) | 0x80);
    val = Math.floor(val / 128);
  }
  bytes.push(val);
  return Buffer.from(bytes);
}

function encodeVarintSigned(n) {
  if (n < 0) {
    const big = BigInt(n);
    const unsigned = big & 0xffffffffffffffffn;
    const bytes = [];
    let val = unsigned;
    while (val > 127n) {
      bytes.push(Number(val & 0x7fn) | 0x80);
      val = val >> 7n;
    }
    bytes.push(Number(val));
    return Buffer.from(bytes);
  }
  return encodeVarint(n);
}

function field(fieldNum, wireType, data) {
  if (data === null || data === undefined) return Buffer.alloc(0);
  const t = tag(fieldNum, wireType);
  if (wireType === WIRE_VARINT) {
    return Buffer.concat([t, data]);
  }
  const lenBuf = encodeVarint(data.length);
  return Buffer.concat([t, lenBuf, data]);
}

function varint(n)   { return encodeVarint(n); }
function varintS(n)  { return encodeVarintSigned(n); }
function bytes(b)    { return b ? Buffer.from(b) : Buffer.alloc(0); }
function str(s)      { return s ? Buffer.from(s, 'utf8') : Buffer.alloc(0); }
function bool(b)     { return encodeVarint(b ? 1 : 0); }

const WIRE_32 = 5;

// fixed32 — four little-endian bytes, wire type 5. ARGB colours use this.
function fixed32(fieldNum, value) {
  const buf = Buffer.allocUnsafe(4);
  buf.writeUInt32LE((value >>> 0), 0);
  return Buffer.concat([tag(fieldNum, WIRE_32), buf]);
}

function encodeDouble(fieldNum, value) {
  const t   = tag(fieldNum, WIRE_64);
  const buf = Buffer.allocUnsafe(8);
  buf.writeDoubleLE(value, 0);
  return Buffer.concat([t, buf]);
}

// Plain text goes in conversation (field 1).
function encodeText(text, contextInfo, viewOnce) {
  if (contextInfo || viewOnce) {
    const inner = Buffer.concat([
      field(1,  WIRE_LEN, str(text)),
      contextInfo ? field(17, WIRE_LEN, encodeContextInfo(contextInfo)) : Buffer.alloc(0),
      viewOnce ? field(30, WIRE_VARINT, bool(true)) : Buffer.alloc(0)
    ]);
    return field(6, WIRE_LEN, inner);
  }
  return field(1, WIRE_LEN, str(text));
}

 function encodeContextInfo(ctx) {
  const parts = [];
  if (ctx.quotedMessageId)  parts.push(field(1, WIRE_LEN, str(ctx.quotedMessageId)));
  if (ctx.participant)      parts.push(field(2, WIRE_LEN, str(ctx.participant)));
  if (ctx.quotedMessage)    parts.push(field(3, WIRE_LEN, ctx.quotedMessage));
  if (ctx.remoteJid)        parts.push(field(4, WIRE_LEN, str(ctx.remoteJid)));
  if (Array.isArray(ctx.mentionedJid)) {
    for (const jid of ctx.mentionedJid) parts.push(field(15, WIRE_LEN, str(jid)));
  }
  if (ctx.forwardingScore)  parts.push(field(21, WIRE_VARINT, varint(ctx.forwardingScore)));
  if (ctx.isForwarded)      parts.push(field(22, WIRE_VARINT, bool(true)));
  return Buffer.concat(parts);
}

function encodeImageMessage(opts) {
  const parts = [
    field(1,  WIRE_LEN,    str(opts.url)),
    field(2,  WIRE_LEN,    str(opts.mimetype || 'image/jpeg')),
    field(3,  WIRE_LEN,    str(opts.caption  || '')),
    field(4,  WIRE_LEN,    bytes(opts.fileSha256)),
    field(5,  WIRE_VARINT, varint(opts.fileLength)),
    field(6,  WIRE_VARINT, varint(opts.height  || 0)),
    field(7,  WIRE_VARINT, varint(opts.width   || 0)),
    field(8,  WIRE_LEN,    bytes(opts.mediaKey)),
    field(9,  WIRE_LEN,    bytes(opts.fileEncSha256)),
    field(11, WIRE_LEN,    str(opts.directPath)),
    field(12, WIRE_VARINT, varintS(opts.mediaKeyTimestamp || Math.floor(Date.now() / 1000)))
  ];
  if (opts.jpegThumbnail) parts.push(field(16, WIRE_LEN, bytes(opts.jpegThumbnail)));
  if (opts.contextInfo)   parts.push(field(17, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  if (opts.viewOnce)      parts.push(field(25, WIRE_VARINT, bool(true)));
  return Buffer.concat(parts);
}

function encodeVideoMessage(opts) {
  const parts = [
    field(1,  WIRE_LEN,    str(opts.url)),
    field(2,  WIRE_LEN,    str(opts.mimetype || 'video/mp4')),
    field(3,  WIRE_LEN,    bytes(opts.fileSha256)),
    field(4,  WIRE_VARINT, varint(opts.fileLength)),
    field(5,  WIRE_VARINT, varint(opts.seconds || 0)),
    field(6,  WIRE_LEN,    bytes(opts.mediaKey)),
    field(7,  WIRE_LEN,    str(opts.caption || '')),
    field(9,  WIRE_VARINT, varint(opts.height || 0)),
    field(10, WIRE_VARINT, varint(opts.width  || 0)),
    field(11, WIRE_LEN,    bytes(opts.fileEncSha256)),
    field(13, WIRE_LEN,    str(opts.directPath)),
    field(14, WIRE_VARINT, varintS(opts.mediaKeyTimestamp || Math.floor(Date.now() / 1000)))
  ];
  if (opts.gifPlayback)   parts.push(field(8,  WIRE_VARINT, bool(true)));
  if (opts.jpegThumbnail) parts.push(field(16, WIRE_LEN, bytes(opts.jpegThumbnail)));
  if (opts.contextInfo)   parts.push(field(17, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  if (opts.streamingSidecar) parts.push(field(18, WIRE_LEN, bytes(opts.streamingSidecar)));
  if (opts.viewOnce)      parts.push(field(20, WIRE_VARINT, bool(true)));
  return Buffer.concat(parts);
}

function encodeAudioMessage(opts) {
  // ptt (field 6) goes between seconds (5) and mediaKey (7) — must be in field-number order
  const pttField = opts.ptt ? field(6, WIRE_VARINT, bool(true)) : Buffer.alloc(0);
  const parts = [
    field(1,  WIRE_LEN,    str(opts.url)),
    field(2,  WIRE_LEN,    str(opts.mimetype || 'audio/ogg; codecs=opus')),
    field(3,  WIRE_LEN,    bytes(opts.fileSha256)),
    field(4,  WIRE_VARINT, varint(opts.fileLength)),
    field(5,  WIRE_VARINT, varint(opts.seconds || 0)),
    pttField,
    field(7,  WIRE_LEN,    bytes(opts.mediaKey)),
    field(8,  WIRE_LEN,    bytes(opts.fileEncSha256)),
    field(9,  WIRE_LEN,    str(opts.directPath)),
    field(10, WIRE_VARINT, varintS(opts.mediaKeyTimestamp || Math.floor(Date.now() / 1000)))
  ];
  if (opts.contextInfo) parts.push(field(17, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  if (opts.viewOnce)    parts.push(field(21, WIRE_VARINT, bool(true)));
  return Buffer.concat(parts);
}

function encodeDocumentMessage(opts) {
  const parts = [
    field(1,  WIRE_LEN,    str(opts.url)),
    field(2,  WIRE_LEN,    str(opts.mimetype || 'application/octet-stream')),
    field(3,  WIRE_LEN,    str(opts.title    || opts.fileName || 'file')),
    field(4,  WIRE_LEN,    bytes(opts.fileSha256)),
    field(5,  WIRE_VARINT, varint(opts.fileLength)),
    field(7,  WIRE_LEN,    bytes(opts.mediaKey)),
    field(8,  WIRE_LEN,    str(opts.fileName || 'file')),
    field(9,  WIRE_LEN,    bytes(opts.fileEncSha256)),
    field(10, WIRE_LEN,    str(opts.directPath)),
    field(11, WIRE_VARINT, varintS(opts.mediaKeyTimestamp || Math.floor(Date.now() / 1000)))
  ];
  if (opts.jpegThumbnail) parts.push(field(16, WIRE_LEN, bytes(opts.jpegThumbnail)));
  if (opts.contextInfo)   parts.push(field(17, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  return Buffer.concat(parts);
}

function encodeStickerMessage(opts) {
  const parts = [
    field(1,  WIRE_LEN,    str(opts.url)),
    field(2,  WIRE_LEN,    bytes(opts.fileSha256)),
    field(3,  WIRE_LEN,    bytes(opts.fileEncSha256)),
    field(4,  WIRE_LEN,    bytes(opts.mediaKey)),
    field(5,  WIRE_LEN,    str(opts.mimetype || 'image/webp')),
    field(6,  WIRE_VARINT, varint(opts.height || 512)),
    field(7,  WIRE_VARINT, varint(opts.width  || 512)),
    field(8,  WIRE_LEN,    str(opts.directPath)),
    field(9,  WIRE_VARINT, varint(opts.fileLength)),
    field(10, WIRE_VARINT, varintS(opts.mediaKeyTimestamp || Math.floor(Date.now() / 1000)))
  ];
  if (opts.isAnimated)  parts.push(field(13, WIRE_VARINT, bool(true)));
  if (opts.contextInfo) parts.push(field(17, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  return Buffer.concat(parts);
}

// StickerPackMessage (86) { stickerPackId = 1, name = 2, publisher = 3, stickers = 4,
// fileLength = 5, fileSha256 = 6, fileEncSha256 = 7, mediaKey = 8, directPath = 9,
// caption = 10, contextInfo = 11, packDescription = 12, mediaKeyTimestamp = 13,
// trayIconFileName = 14, thumbnailDirectPath = 15, thumbnailSha256 = 16,
// thumbnailEncSha256 = 17, stickerPackSize = 21 }
function encodeStickerPackMessage(opts) {
  const thumb = opts.thumbnail;
  return Buffer.concat([
    field(1, WIRE_LEN, str(opts.id)),
    field(2, WIRE_LEN, str(opts.name)),
    field(3, WIRE_LEN, str(opts.publisher)),
    ...opts.stickers.map(s => field(4, WIRE_LEN, Buffer.concat([
      field(1, WIRE_LEN, str(s.fileName)),
      field(2, WIRE_VARINT, bool(s.isAnimated)),
      ...(s.emojis || []).map(e => field(3, WIRE_LEN, str(e))),
      s.label ? field(4, WIRE_LEN, str(s.label)) : Buffer.alloc(0),
      field(5, WIRE_VARINT, bool(false)),
      field(6, WIRE_LEN, str(s.mimetype || 'image/webp'))
    ]))),
    field(5, WIRE_VARINT, varint(opts.fileLength)),
    field(6, WIRE_LEN, bytes(opts.fileSha256)),
    field(7, WIRE_LEN, bytes(opts.fileEncSha256)),
    field(8, WIRE_LEN, bytes(opts.mediaKey)),
    field(9, WIRE_LEN, str(opts.directPath)),
    opts.caption ? field(10, WIRE_LEN, str(opts.caption)) : Buffer.alloc(0),
    opts.contextInfo ? field(11, WIRE_LEN, encodeContextInfo(opts.contextInfo)) : Buffer.alloc(0),
    opts.description ? field(12, WIRE_LEN, str(opts.description)) : Buffer.alloc(0),
    field(13, WIRE_VARINT, varintS(opts.mediaKeyTimestamp || Math.floor(Date.now() / 1000))),
    field(14, WIRE_LEN, str(opts.trayIconFileName)),
    ...(thumb ? [field(15, WIRE_LEN, str(thumb.directPath)), field(16, WIRE_LEN, bytes(thumb.fileSha256)),
      field(17, WIRE_LEN, bytes(thumb.fileEncSha256))] : []),
    field(21, WIRE_VARINT, varint(opts.fileLength))
  ]);
}

// EventMessage (75) { contextInfo = 1, isCanceled = 2, name = 3, description = 4,
// location = 5, joinLink = 6, startTime = 7, endTime = 8, extraGuestsAllowed = 9,
// isScheduleCall = 10, hasReminder = 11, reminderOffsetSec = 12 }; times in seconds
function encodeEventMessage(e) {
  const none = Buffer.alloc(0);
  return Buffer.concat([
    e.contextInfo ? field(1, WIRE_LEN, encodeContextInfo(e.contextInfo)) : none,
    field(2, WIRE_VARINT, bool(e.canceled)),
    field(3, WIRE_LEN, str(e.name)),
    e.description ? field(4, WIRE_LEN, str(e.description)) : none,
    e.location ? field(5, WIRE_LEN, encodeLocationMessage(e.location)) : none,
    e.joinLink ? field(6, WIRE_LEN, str(e.joinLink)) : none,
    field(7, WIRE_VARINT, varintS(e.startTime)),
    e.endTime ? field(8, WIRE_VARINT, varintS(e.endTime)) : none,
    field(9, WIRE_VARINT, bool(e.extraGuestsAllowed)),
    field(10, WIRE_VARINT, bool(e.isScheduleCall)),
    ...(e.reminder == null ? [] : [field(11, WIRE_VARINT, bool(true)), field(12, WIRE_VARINT, varintS(e.reminder))])
  ]);
}

// EventResponseMessage { response = 1, timestampMs = 2, extraGuestCount = 3 }, sealed
// under the event's secret before it goes out.
const EVENT_RESPONSE = { going: 1, not_going: 2, maybe: 3 };
function encodeEventResponse({ response, timestampMs, extraGuests }) {
  return Buffer.concat([
    field(1, WIRE_VARINT, varint(EVENT_RESPONSE[response])),
    field(2, WIRE_VARINT, varintS(timestampMs || Date.now())),
    extraGuests ? field(3, WIRE_VARINT, varint(extraGuests)) : Buffer.alloc(0)
  ]);
}

// Poll messages (field 85 / 89 of Message)
// PollCreationMessage: field 1 = encKey (bytes, 32 random bytes — used to
// encrypt votes) field 2 = name (string, the question text) field 3 = options
// (repeated PollOption: field 1 = option name string) field 4 =
// selectableOptionsCount (uint32 — 0 means any number)

// ─── MessageContextInfo (field 35 of Message) ────────────────────────────────
// MessageContextInfo { deviceListMetadata=1, deviceListMetadataVersion=2,
// messageSecret=3, ... }
function encodeMessageContextInfo(opts) {
  const parts = [];
  if (opts.messageSecret) parts.push(field(3, WIRE_LEN, bytes(opts.messageSecret)));
  if (parts.length === 0) return Buffer.alloc(0);
  return field(35, WIRE_LEN, Buffer.concat(parts));
}

function encodePollOption(name) {
  return field(1, WIRE_LEN, str(name));
}

// PollCreationMessage { encKey=1, name=2, options=3, selectableOptionsCount=4 }
function encodePollCreationMessage(opts) {
  const messageSecret = opts.messageSecret || opts.encKey ||
    require('crypto').randomBytes(32);
  const parts = [
    field(2, WIRE_LEN,    str(opts.name || opts.question || '')),
  ];
  for (const opt of (opts.options || [])) {
    parts.push(field(3, WIRE_LEN, encodePollOption(String(opt))));
  }
  if (opts.selectableOptionsCount != null) {
    parts.push(field(4, WIRE_VARINT, varint(opts.selectableOptionsCount)));
  }
  // encKey is the historical name this returned it under; kept so callers that
  // stored it keep working.
  return { payload: Buffer.concat(parts), messageSecret, encKey: messageSecret };
}

// ─── LocationMessage (field 5 of Message) ────────────────────────────────────
// LocationMessage { degreesLatitude=1(double), degreesLongitude=2(double),
// name=3, address=4, url=5, isLive=6, accuracyInMeters=7, jpegThumbnail=16,
// contextInfo=17 }
function encodeLocationMessage(opts) {
  const parts = [];
  if (opts.latitude  != null) parts.push(encodeDouble(1, opts.latitude));
  if (opts.longitude != null) parts.push(encodeDouble(2, opts.longitude));
  if (opts.name)     parts.push(field(3, WIRE_LEN, str(opts.name)));
  if (opts.address)  parts.push(field(4, WIRE_LEN, str(opts.address)));
  if (opts.url)      parts.push(field(5, WIRE_LEN, str(opts.url)));
  if (opts.isLive)   parts.push(field(6, WIRE_VARINT, bool(true)));
  if (opts.accuracyInMeters != null) {
    parts.push(field(7, WIRE_VARINT, varint(opts.accuracyInMeters)));
  }
  if (opts.jpegThumbnail) parts.push(field(16, WIRE_LEN, bytes(opts.jpegThumbnail)));
  if (opts.contextInfo)   parts.push(field(17, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  return Buffer.concat(parts);
}

// ─── ContactMessage (field 4 of Message) ─────────────────────────────────────
// ContactMessage { displayName=1, vcard=16, contextInfo=17 }
function encodeContactMessage(opts) {
  const parts = [
    field(1,  WIRE_LEN, str(opts.displayName || opts.name || '')),
    field(16, WIRE_LEN, str(opts.vcard || ''))
  ];
  if (opts.contextInfo) parts.push(field(17, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  return Buffer.concat(parts);
}

// GroupInviteMessage (field 28 of Message)
// The bubble you send someone directly when they cannot simply be added to a
// group: it carries the group's JID plus a one-off invite code and the moment
// that code stops working.
const GROUP_INVITE_TYPE_DEFAULT = 0;
const GROUP_INVITE_TYPE_PARENT  = 1;

function encodeGroupInviteMessage(opts) {
  const parts = [
    field(1, WIRE_LEN,    str(opts.groupJid || '')),
    field(2, WIRE_LEN,    str(opts.inviteCode || '')),
    field(3, WIRE_VARINT, varint(Number(opts.inviteExpiration) || 0))
  ];
  if (opts.groupName)     parts.push(field(4, WIRE_LEN, str(opts.groupName)));
  if (opts.jpegThumbnail) parts.push(field(5, WIRE_LEN, bytes(opts.jpegThumbnail)));
  if (opts.caption)       parts.push(field(6, WIRE_LEN, str(opts.caption)));
  if (opts.contextInfo)   parts.push(field(7, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  if (opts.groupType)     parts.push(field(8, WIRE_VARINT, varint(Number(opts.groupType) || 0)));
  return Buffer.concat(parts);
}

function encodeReactionMessage(opts) {
  const parts = [
    field(1, WIRE_LEN,    encodeMessageKey(opts.key)),
    field(2, WIRE_LEN,    str(opts.text || '')),
    field(4, WIRE_VARINT, varintS(opts.senderTimestampMs || Date.now()))
  ];
  return Buffer.concat(parts);
}

function encodeMessageKey(key) {
  const parts = [
    field(1, WIRE_LEN, str(key.remoteJid)),
    field(2, WIRE_VARINT, bool(key.fromMe || false)),
    field(3, WIRE_LEN, str(key.id))
  ];
  // Who sent it, when the key names somebody else's message in a group.
  if (key.participant) parts.push(field(4, WIRE_LEN, str(key.participant)));
  return Buffer.concat(parts);
}

// Message.pollUpdateMessage (50):
//   { pollCreationMessageKey = 1, vote = 2 { encPayload = 1, encIV = 2 },
//     senderTimestampMS = 4 }
function encodePollUpdateMessage(opts) {
  return field(50, WIRE_LEN, Buffer.concat([
    field(1, WIRE_LEN, encodeMessageKey(opts.key)),
    field(2, WIRE_LEN, Buffer.concat([
      field(1, WIRE_LEN, bytes(opts.encPayload)),
      field(2, WIRE_LEN, bytes(opts.encIv))
    ])),
    field(4, WIRE_VARINT, varintS(opts.senderTimestampMs || Date.now()))
  ]));
}

// PollVoteMessage { repeated bytes selectedOptions = 1 }
function encodePollVoteMessage(hashes) {
  return Buffer.concat((hashes || []).map(h => field(1, WIRE_LEN, bytes(h))));
}

// Message.pinInChatMessage (63) { key = 1, type = 2, senderTimestampMS = 3 },
// beside a messageContextInfo (35) that says how long the pin lasts.
function encodePinInChatMessage(opts) {
  const pin = field(63, WIRE_LEN, Buffer.concat([
    field(1, WIRE_LEN, encodeMessageKey(opts.key)),
    field(2, WIRE_VARINT, varintS(opts.pin === false ? 2 : 1)),
    field(3, WIRE_VARINT, varintS(opts.senderTimestampMs || Date.now()))
  ]));
  if (opts.pin === false || !opts.durationSecs) return pin;
  return Buffer.concat([pin,
    field(35, WIRE_LEN, field(5, WIRE_VARINT, varintS(opts.durationSecs)))]);
}

// One of the add-ons sealed under a message secret, as a whole Message:
//   { targetMessageKey = 1, encPayload = 2, encIV = 3 }
// secretEncryptedMessage has its kind too: secretEncType = 4 (1 event edit, 2 message
// edit, 4 poll edit, 5 added poll option).
const ENC_ADDON_FIELD = { encReaction: 56, encComment: 71, encEventResponse: 76, secretEncrypted: 82 };
function encodeEncAddOnMessage(type, opts) {
  const num = ENC_ADDON_FIELD[type];
  if (!num) throw new Boom('unknown encrypted add-on ' + type, { statusCode: 400 });
  return field(num, WIRE_LEN, Buffer.concat([
    field(1, WIRE_LEN, encodeMessageKey(opts.key)),
    field(2, WIRE_LEN, bytes(opts.encPayload)),
    field(3, WIRE_LEN, bytes(opts.encIv)),
    opts.secretEncType ? field(4, WIRE_VARINT, varint(opts.secretEncType)) : Buffer.alloc(0)
  ]));
}

// ─── InteractiveMessage (Message field 45) — native-flow buttons ─────────────
//
// A "card" message: an optional header, body text, an optional footer and
// native-flow buttons (up to 10 quick replies, or up to 3 of cta_url, cta_call,
// cta_copy, single_select, send_location), or a carousel of such cards.
//
// The matching <biz><interactive><native_flow/></biz> stanza node is attached
// by the sender (sendInteractive, sendList, sendCarousel); without it the
// server accepts the message but clients do not render the buttons.
//
// InteractiveMessage { header=1, body=2, footer=3, nativeFlowMessage=6,
//                      contextInfo=15 }
//   Body / Footer     { text=1 }
//   Header            { title=1, subtitle=2, imageMessage=4, hasMediaAttachment=5 }
//   NativeFlowMessage { buttons=1 (repeated), messageVersion=3 }
//     NativeFlowButton { name=1, buttonParamsJson=2 }

function encodeNativeFlowButton(btn) {
  return Buffer.concat([
    field(1, WIRE_LEN, str(btn.name)),
    field(2, WIRE_LEN, str(btn.buttonParamsJson))
  ]);
}

// InteractiveMessage.Header { title=1, subtitle=2, documentMessage=3,
// imageMessage=4, hasMediaAttachment=5, jpegThumbnail=6, videoMessage=7,
// locationMessage=8 }. At most one media item; each is the full message of
// its kind, already encoded (opts.image / video / document / location).
function encodeInteractiveHeader(h) {
  h = h || {};
  const parts = [];
  if (h.title)    parts.push(field(1, WIRE_LEN, str(h.title)));
  if (h.subtitle) parts.push(field(2, WIRE_LEN, str(h.subtitle)));
  const media = h.document ? [3, h.document] : h.image ? [4, h.image]
    : h.video ? [7, h.video] : h.location ? [8, h.location] : null;
  if (media) {
    parts.push(field(media[0], WIRE_LEN, media[1]));
    parts.push(field(5, WIRE_VARINT, bool(true)));
  }
  if (!media && h.jpegThumbnail) parts.push(field(6, WIRE_LEN, bytes(h.jpegThumbnail)));
  return Buffer.concat(parts);
}

// NativeFlowMessage { buttons=1 (repeated), messageParamsJson=2, messageVersion=3 }.
// WhatsApp only draws messageVersion 1.
function encodeNativeFlowMessage(nf) {
  nf = nf || {};
  const parts = [];
  for (const b of (nf.buttons || [])) parts.push(field(1, WIRE_LEN, encodeNativeFlowButton(b)));
  if (nf.messageParamsJson) parts.push(field(2, WIRE_LEN, str(nf.messageParamsJson)));
  parts.push(field(3, WIRE_VARINT, varint(nf.messageVersion || 1)));
  return Buffer.concat(parts);
}

// InteractiveMessage { header=1, body=2 {text=1}, footer=3 {text=1},
// nativeFlowMessage=6, carouselMessage=7, contextInfo=15 }.
// CarouselMessage { cards=1 (repeated InteractiveMessage), messageVersion=2,
// carouselCardType=3 }.
//
// opts.header is an encoded-header description (see encodeInteractiveHeader).
// The older flat shape — title, subtitle, headerImage, buttons — still works.
function encodeInteractiveMessage(opts) {
  opts = opts || {};
  const parts = [];

  let header = opts.header;
  if (!header && (opts.title || opts.subtitle || opts.headerImage)) {
    header = { title: opts.title, subtitle: opts.subtitle,
      image: opts.headerImage ? encodeImageMessage(opts.headerImage) : null };
  }
  if (header) parts.push(field(1, WIRE_LEN, encodeInteractiveHeader(header)));

  if (opts.body != null) {
    parts.push(field(2, WIRE_LEN, field(1, WIRE_LEN, str(opts.body))));
  }
  if (opts.footer != null) {
    parts.push(field(3, WIRE_LEN, field(1, WIRE_LEN, str(opts.footer))));
  }

  if (opts.carousel) {
    const c = [];
    for (const card of (opts.carousel.cards || [])) {
      c.push(field(1, WIRE_LEN, encodeInteractiveMessage(card)));
    }
    c.push(field(2, WIRE_VARINT, varint(opts.carousel.messageVersion || 1)));
    if (opts.carousel.cardType) c.push(field(3, WIRE_VARINT, varint(opts.carousel.cardType)));
    parts.push(field(7, WIRE_LEN, Buffer.concat(c)));
  } else {
    const nf = opts.nativeFlow || { buttons: opts.buttons, messageVersion: opts.messageVersion };
    parts.push(field(6, WIRE_LEN, encodeNativeFlowMessage(nf)));
  }

  if (opts.contextInfo) {
    parts.push(field(15, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  }
  return Buffer.concat(parts);
}

// ButtonsMessage { text=1, documentMessage=2, imageMessage=3, videoMessage=4,
// locationMessage=5, contentText=6, footerText=7, contextInfo=8,
// buttons=9 (repeated Button), headerType=10 }.
// Button { buttonId=1, buttonText=2 {displayText=1}, type=3 (RESPONSE=1) }.
// HeaderType: EMPTY=1, TEXT=2, DOCUMENT=3, IMAGE=4, VIDEO=5, LOCATION=6.
const BUTTONS_HEADER = { empty: 1, text: 2, document: 3, image: 4, video: 5, location: 6 };
function encodeButtonsMessage(opts) {
  opts = opts || {};
  const parts = [];
  const h = opts.header || {};
  let headerType = BUTTONS_HEADER.empty;
  if (h.document)      { parts.push(field(2, WIRE_LEN, h.document)); headerType = BUTTONS_HEADER.document; }
  else if (h.image)    { parts.push(field(3, WIRE_LEN, h.image));    headerType = BUTTONS_HEADER.image; }
  else if (h.video)    { parts.push(field(4, WIRE_LEN, h.video));    headerType = BUTTONS_HEADER.video; }
  else if (h.location) { parts.push(field(5, WIRE_LEN, h.location)); headerType = BUTTONS_HEADER.location; }
  else if (h.title)    { parts.push(field(1, WIRE_LEN, str(h.title))); headerType = BUTTONS_HEADER.text; }
  if (opts.body != null)   parts.push(field(6, WIRE_LEN, str(opts.body)));
  if (opts.footer != null) parts.push(field(7, WIRE_LEN, str(opts.footer)));
  if (opts.contextInfo)    parts.push(field(8, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  for (const b of (opts.buttons || [])) {
    parts.push(field(9, WIRE_LEN, Buffer.concat([
      field(1, WIRE_LEN, str(b.id)),
      field(2, WIRE_LEN, field(1, WIRE_LEN, str(b.text))),
      field(3, WIRE_VARINT, varint(1))
    ])));
  }
  parts.push(field(10, WIRE_VARINT, varint(headerType)));
  return Buffer.concat(parts);
}

// TemplateMessage { contextInfo=3, hydratedTemplate=4, templateId=9,
// hydratedFourRowTemplate=2 }. Both template fields carry the same
// HydratedFourRowTemplate { documentMessage=1, hydratedTitleText=2,
// imageMessage=3, videoMessage=4, locationMessage=5, hydratedContentText=6,
// hydratedFooterText=7, hydratedButtons=8, templateId=9 }.
// HydratedTemplateButton { quickReplyButton=1 {displayText=1, id=2},
// urlButton=2 {displayText=1, url=2}, callButton=3 {displayText=1,
// phoneNumber=2}, index=4 }.
function encodeTemplateMessage(opts) {
  opts = opts || {};
  const t = [];
  const h = opts.header || {};
  if (h.document)      t.push(field(1, WIRE_LEN, h.document));
  else if (h.image)    t.push(field(3, WIRE_LEN, h.image));
  else if (h.video)    t.push(field(4, WIRE_LEN, h.video));
  else if (h.location) t.push(field(5, WIRE_LEN, h.location));
  else if (h.title)    t.push(field(2, WIRE_LEN, str(h.title)));
  if (opts.body != null)   t.push(field(6, WIRE_LEN, str(opts.body)));
  if (opts.footer != null) t.push(field(7, WIRE_LEN, str(opts.footer)));
  (opts.buttons || []).forEach((b, index) => {
    let inner;
    if (b.type === 'url') {
      inner = field(2, WIRE_LEN, Buffer.concat([field(1, WIRE_LEN, str(b.text)), field(2, WIRE_LEN, str(b.url))]));
    } else if (b.type === 'call') {
      inner = field(3, WIRE_LEN, Buffer.concat([field(1, WIRE_LEN, str(b.text)), field(2, WIRE_LEN, str(b.phoneNumber))]));
    } else {
      inner = field(1, WIRE_LEN, Buffer.concat([field(1, WIRE_LEN, str(b.text)), field(2, WIRE_LEN, str(b.id))]));
    }
    t.push(field(8, WIRE_LEN, Buffer.concat([inner, field(4, WIRE_VARINT, varint(index))])));
  });
  if (opts.templateId) t.push(field(9, WIRE_LEN, str(opts.templateId)));
  const tpl = Buffer.concat(t);
  const parts = [field(2, WIRE_LEN, tpl)];
  if (opts.contextInfo) parts.push(field(3, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  parts.push(field(4, WIRE_LEN, tpl));
  if (opts.templateId) parts.push(field(9, WIRE_LEN, str(opts.templateId)));
  return Buffer.concat(parts);
}

// ListMessage { title=1, description=2, buttonText=3, listType=4
// (SINGLE_SELECT=1), sections=5, footerText=7, contextInfo=8 }.
// Section { title=1, rows=2 }, Row { title=1, description=2, rowId=3 }.
function encodeListMessage(opts) {
  opts = opts || {};
  const parts = [];
  if (opts.title)       parts.push(field(1, WIRE_LEN, str(opts.title)));
  if (opts.body != null) parts.push(field(2, WIRE_LEN, str(opts.body)));
  parts.push(field(3, WIRE_LEN, str(opts.buttonText || '')));
  parts.push(field(4, WIRE_VARINT, varint(1)));
  for (const sec of (opts.sections || [])) {
    const s = [];
    if (sec.title) s.push(field(1, WIRE_LEN, str(sec.title)));
    for (const row of (sec.rows || [])) {
      const r = [field(1, WIRE_LEN, str(row.title))];
      if (row.description) r.push(field(2, WIRE_LEN, str(row.description)));
      r.push(field(3, WIRE_LEN, str(row.id)));
      s.push(field(2, WIRE_LEN, Buffer.concat(r)));
    }
    parts.push(field(5, WIRE_LEN, Buffer.concat(s)));
  }
  if (opts.footer != null) parts.push(field(7, WIRE_LEN, str(opts.footer)));
  if (opts.contextInfo)    parts.push(field(8, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  return Buffer.concat(parts);
}

// InteractiveResponseMessage { body=1 {text=1}, nativeFlowResponseMessage=2
// {name=1, paramsJson=2, version=3}, contextInfo=15 }: the answer to a flow.
function encodeInteractiveResponseMessage(opts) {
  opts = opts || {};
  const flow = Buffer.concat([
    field(1, WIRE_LEN, str(opts.name || '')),
    field(2, WIRE_LEN, str(opts.paramsJson != null ? opts.paramsJson : JSON.stringify(opts.params || {}))),
    field(3, WIRE_VARINT, varint(opts.version || 1))
  ]);
  const parts = [field(1, WIRE_LEN, field(1, WIRE_LEN, str(opts.body || ''))), field(2, WIRE_LEN, flow)];
  if (opts.contextInfo) parts.push(field(15, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  return Buffer.concat(parts);
}

function encodeMessage(type, payload) {
  switch (type) {
    case 'text':         return payload;
    case 'interactive':  return field(45, WIRE_LEN, payload);
    case 'buttons':      return field(42, WIRE_LEN, payload);
    case 'template':     return field(25, WIRE_LEN, payload);
    case 'list':         return field(36, WIRE_LEN, payload);
    case 'interactiveResponse': return field(48, WIRE_LEN, payload);
    case 'image':        return field(3,  WIRE_LEN, payload);
    case 'document':     return field(7,  WIRE_LEN, payload);
    case 'audio':        return field(8,  WIRE_LEN, payload);
    case 'video':        return field(9,  WIRE_LEN, payload);
    case 'ptv':          return field(66, WIRE_LEN, payload);
    case 'sticker':      return field(26, WIRE_LEN, payload);
    case 'stickerPack':  return field(86, WIRE_LEN, payload);
    case 'event':        return field(75, WIRE_LEN, payload);
    case 'groupInvite':  return field(28, WIRE_LEN, payload);
    case 'reaction':     return field(46, WIRE_LEN, payload);
    case 'protocol':     return field(12, WIRE_LEN, payload);
    // extendedTextMessage is field 6. It used to be written to field 2, which is
    // senderKeyDistributionMessage — so an edited message went out claiming to be
    // a SenderKey distribution, and field 2 was not free for the real one.
    case 'extendedText': return field(6,  WIRE_LEN, payload);
    // pollCreationMessage is field 49; field 85 is eventCoverImage.
    case 'poll':         return field(49, WIRE_LEN, payload);
    case 'location':     return field(5,  WIRE_LEN, payload);
    case 'contact':      return field(4,  WIRE_LEN, payload);
    default:             return payload;
  }
}

// A message inside one of the view-once envelopes: viewOnceMessage (37),
// viewOnceMessageV2 (55), viewOnceMessageV2Extension (59); each { message = 1 }.
function encodeViewOnce(envelope, message) {
  return field(envelope, WIRE_LEN, field(1, WIRE_LEN, message));
}

// ─── DeviceSentMessage wrapper (field 31 of Message) ─────────────────────────
// Used when sending to own linked devices — wraps the original message so other
// devices know where the message was originally addressed (destinationJid).
function encodeDeviceSentMessage(destinationJid, messageBuf) {
  const inner = Buffer.concat([
    field(1, WIRE_LEN, str(destinationJid)),
    field(2, WIRE_LEN, messageBuf)
  ]);

  let contextInfo = Buffer.alloc(0);
  try {
    const mci = _decodeFields(messageBuf)[35];
    if (Buffer.isBuffer(mci) && mci.length) contextInfo = field(35, WIRE_LEN, mci);
  } catch (_) { /* nothing to lift */ }

  return Buffer.concat([field(31, WIRE_LEN, inner), contextInfo]);
}

// ─── ProtocolMessage (field 12 of Message) ───────────────────────────────────
// ProtocolMessage { key=1, type=2, ephemeralExpiration=4,
//                   appStateSyncKeyShare=6, appStateSyncKeyRequest=8, ... }
// Type enum: REVOKE=0, EPHEMERAL_SETTING=3, APP_STATE_SYNC_KEY_REQUEST=7
const PROTOCOL_MSG_REVOKE    = 0;
const PROTOCOL_MSG_EPHEMERAL = 3;
const PROTOCOL_MSG_MEMBER_LABEL = 30;

/** ProtocolMessage.Type.APP_STATE_SYNC_KEY_REQUEST */
const PROTOCOL_TYPE_APP_STATE_SYNC_KEY_REQUEST = 7;

function encodeProtocolMessage(opts) {
  // opts: { type, key: { remoteJid, fromMe, id }, ephemeralExpiration,
  //         appStateSyncKeyRequest, peerDataOperationRequestMessage }
  const parts = [];
  if (opts.key) parts.push(field(1, WIRE_LEN, encodeMessageKey(opts.key)));
  if (opts.type !== undefined) parts.push(field(2, WIRE_VARINT, varint(opts.type)));
  if (opts.ephemeralExpiration !== undefined) parts.push(field(4, WIRE_VARINT, varint(opts.ephemeralExpiration)));
  if (opts.ephemeralSettingTimestamp) parts.push(field(5, WIRE_VARINT, varintS(opts.ephemeralSettingTimestamp)));
  if (opts.appStateSyncKeyRequest) {
    parts.push(field(8, WIRE_LEN, opts.appStateSyncKeyRequest));
  }
  // Field 16, and the Type enum value that goes with it is also 16 — a
  // coincidence in the schema, not a mistake here.
  if (opts.peerDataOperationRequestMessage) {
    parts.push(field(16, WIRE_LEN, opts.peerDataOperationRequestMessage));
  }
  if (opts.memberLabel) parts.push(field(27, WIRE_LEN, encodeMemberLabel(opts.memberLabel)));
  return Buffer.concat(parts);
}

// Message.editedMessage (58) { message = 1 { protocolMessage (12) {
//   key = 1, type = 2 (MESSAGE_EDIT = 14), editedMessage = 14, timestampMS = 15 } } }
function encodeEditedMessage(edit) {
  return field(58, WIRE_LEN, field(1, WIRE_LEN, encodeEditProtocol(edit)));
}

// The protocolMessage of an edit on its own, as it is sealed in a secret edit.
function encodeEditProtocol({ key, content, timestampMs }) {
  return field(12, WIRE_LEN, Buffer.concat([
    field(1,  WIRE_LEN,    encodeMessageKey(key)),
    field(2,  WIRE_VARINT, varint(14)),
    field(14, WIRE_LEN,    content),
    field(15, WIRE_VARINT, varintS(timestampMs || Date.now()))
  ]));
}

// MemberLabel { label = 1, labelTimestamp = 2 }: the short tag a member shows
// next to their name in one group.
function encodeMemberLabel(opts) {
  const parts = [field(1, WIRE_LEN, Buffer.from(String(opts.label || ''), 'utf8'))];
  if (opts.labelTimestamp !== undefined) {
    parts.push(field(2, WIRE_VARINT, varint(opts.labelTimestamp)));
  }
  return Buffer.concat(parts);
}

// AppStateSyncKeyRequest
// Asking the primary device for an app-state key it never shared.
function encodeAppStateSyncKeyRequest(keyIds) {
  return Buffer.concat((keyIds || []).map(
    id => field(1, WIRE_LEN, field(1, WIRE_LEN, bytes(id)))));
}

// ─── PeerDataOperationRequestMessage ─────────────────────────────────────────
//
// The channel a companion asks its own phone for something over. It travels as
// a ProtocolMessage addressed to yourself, with the stanza marked
// category="peer" so the server routes it to your other devices rather than
// treating it as a chat message.
//
//   PeerDataOperationRequestMessage {
//     peerDataOperationRequestType     = 1   (enum)
//     historySyncOnDemandRequest       = 4
//     placeholderMessageResendRequest  = 5   (repeated)
//   }
//   PlaceholderMessageResendRequest { messageKey = 1 }
//   HistorySyncOnDemandRequest {
//     chatJid = 1, oldestMsgId = 2, oldestMsgFromMe = 3,
//     onDemandMsgCount = 4, oldestMsgTimestampMs = 5
//   }
//
// Field numbers are the schema's, unchanged.

const PeerDataOperationRequestType = {
  UPLOAD_STICKER:                 0,
  SEND_RECENT_STICKER_BOOTSTRAP:  1,
  GENERATE_LINK_PREVIEW:          2,
  HISTORY_SYNC_ON_DEMAND:         3,
  PLACEHOLDER_MESSAGE_RESEND:     4,
  WAFFLE_LINKING_NONCE_FETCH:     5,
  FULL_HISTORY_SYNC_ON_DEMAND:    6,
  COMPANION_META_NONCE_FETCH:     7,
  COMPANION_SYNCD_SNAPSHOT_FATAL_RECOVERY: 8
};

/** ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_MESSAGE */
const PROTOCOL_TYPE_PEER_DATA_OPERATION_REQUEST = 16;

function encodePeerDataOperationRequestMessage(opts) {
  const parts = [];

  if (opts.peerDataOperationRequestType !== undefined) {
    parts.push(field(1, WIRE_VARINT, varint(opts.peerDataOperationRequestType)));
  }

  if (opts.historySyncOnDemandRequest) {
    const h = opts.historySyncOnDemandRequest;
    const inner = [];
    if (h.chatJid)              inner.push(field(1, WIRE_LEN,    str(h.chatJid)));
    if (h.oldestMsgId)          inner.push(field(2, WIRE_LEN,    str(h.oldestMsgId)));
    if (h.oldestMsgFromMe !== undefined) inner.push(field(3, WIRE_VARINT, bool(h.oldestMsgFromMe)));
    if (h.onDemandMsgCount)     inner.push(field(4, WIRE_VARINT, varint(h.onDemandMsgCount)));
    if (h.oldestMsgTimestampMs) inner.push(field(5, WIRE_VARINT, varint(h.oldestMsgTimestampMs)));
    parts.push(field(4, WIRE_LEN, Buffer.concat(inner)));
  }

  // Repeated: one entry per message being asked for.
  for (const req of opts.placeholderMessageResendRequest || []) {
    if (!req || !req.messageKey) continue;
    parts.push(field(5, WIRE_LEN,
      field(1, WIRE_LEN, encodeMessageKey(req.messageKey))));
  }

  // { collectionName = 1, timestamp = 2 }
  if (opts.syncdCollectionFatalRecoveryRequest) {
    const r = opts.syncdCollectionFatalRecoveryRequest;
    parts.push(field(7, WIRE_LEN, Buffer.concat([
      field(1, WIRE_LEN, str(r.collectionName)), field(2, WIRE_VARINT, varint(r.timestamp))])));
  }

  return Buffer.concat(parts);
}

// ─── Extended text message for editing ───────────────────────────────────────
// ExtendedTextMessage { text=1 } — used when editing a text message
// ExtendedTextMessage { text=1, textArgb=7, backgroundArgb=8, font=9,
// jpegThumbnail=16, contextInfo=17 }
function encodeExtendedText(text, opts) {
  opts = opts || {};
  const parts = [field(1, WIRE_LEN, str(text))];
  if (opts.textArgb != null)       parts.push(fixed32(7, opts.textArgb));
  if (opts.backgroundArgb != null) parts.push(fixed32(8, opts.backgroundArgb));
  if (opts.font != null)           parts.push(field(9, WIRE_VARINT, varint(opts.font)));
  if (opts.contextInfo)            parts.push(field(17, WIRE_LEN, encodeContextInfo(opts.contextInfo)));
  return Buffer.concat(parts);
}

// ─── Protobuf decoder ─────────────────────────────────────────────────────────
// Decodes the raw bytes that come out of Signal decryption into a structured
// message object from MessageContainerSpec.decode()
// + .unbox().

function _readVarint(buf, offset) {
  let result = 0, shift = 0;
  while (offset < buf.length) {
    const b = buf[offset++];
    result += (b & 0x7f) * Math.pow(2, shift);
    shift += 7;
    if (!(b & 0x80)) break;
  }
  return { value: result, offset };
}

// A negative int64 or int32 goes on the wire as its 64-bit two's complement,
// which always takes ten bytes. Read as a float it becomes ~1.8e19 and loses
// the sign, so a ten-byte varint is read again exactly and as a signed value:
// -1 (a mute with no end) comes back as -1.
function _int64Varint(buf, start, end) {
  let v = 0n;
  for (let i = end - 1; i >= start; i--) v = (v << 7n) | BigInt(buf[i] & 0x7f);
  return Number(BigInt.asIntN(64, v));
}

function _decodeFields(buf) {
  const fields = {};
  let offset = 0;
  while (offset < buf.length) {
    if (offset >= buf.length) break;
    const tr = _readVarint(buf, offset);
    offset = tr.offset;
    const fieldNum  = tr.value >> 3;
    const wireType  = tr.value & 0x7;
    if (wireType === 0) {
      const vr = _readVarint(buf, offset);
      const value = vr.offset - offset === 10 ? _int64Varint(buf, offset, vr.offset) : vr.value;
      fields[fieldNum] = (fields[fieldNum] !== undefined)
        ? [].concat(fields[fieldNum], value)
        : value;
      offset = vr.offset;
    } else if (wireType === 2) {
      const lr = _readVarint(buf, offset);
      offset = lr.offset;
      const data = buf.slice(offset, offset + lr.value);
      offset += lr.value;
      if (fields[fieldNum] !== undefined) {
        if (!Array.isArray(fields[fieldNum])) fields[fieldNum] = [fields[fieldNum]];
        fields[fieldNum].push(data);
      } else {
        fields[fieldNum] = data;
      }
    } else if (wireType === 1) {
      const data = buf.slice(offset, offset + 8);
      fields[fieldNum] = data;
      offset += 8;
    } else if (wireType === 5) {
      offset += 4;
    } else if (wireType === 3) {
      // A group: nothing in the schema is one, so it is stepped over whole, as
      // standard readers do.
      offset = _skipGroup(buf, offset, fieldNum, 0);
      if (offset < 0) break;
    } else {
      break;
    }
  }
  return fields;
}

// Where the group opened as `num` ends, or -1 when it is malformed.
function _skipGroup(buf, offset, num, depth) {
  if (depth > 100) return -1;
  while (offset < buf.length) {
    const tag = _readVarint(buf, offset);
    const wire = tag.value & 7, field = Math.floor(tag.value / 8);
    offset = tag.offset;
    if (wire === 4) return field === num ? offset : -1;
    if (wire === 0) offset = _readVarint(buf, offset).offset;
    else if (wire === 1) offset += 8;
    else if (wire === 5) offset += 4;
    else if (wire === 2) { const l = _readVarint(buf, offset); offset = l.offset + l.value; }
    else if (wire === 3) { offset = _skipGroup(buf, offset, field, depth + 1); if (offset < 0) return -1; }
    else return -1;
  }
  return -1;
}

function _str(buf) {
  if (!buf) return '';
  try { return buf.toString('utf8'); } catch (_) { return ''; }
}

// Varint fields come back from _decodeFields already as numbers; anything else
// (a missing field, or bytes where a number was expected) counts as zero.
function _num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function _dbl(buf) {
  if (!buf || buf.length < 8) return 0;
  return buf.readDoubleLE(0);
}

// Envelopes
// Several entries in Message carry no content of their own.
const MESSAGE_WRAPPERS = [
  { field: 31, inner: 2, flag: null },
  { field: 37, inner: 1, flag: 'viewOnce' },
  { field: 55, inner: 1, flag: 'viewOnce' },
  { field: 59, inner: 1, flag: 'viewOnce' },
  { field: 40, inner: 1, flag: 'ephemeral' },
  { field: 53, inner: 1, flag: null },
  { field: 58, inner: 1, flag: 'edited' },
  { field: 62, inner: 1, flag: null },            // groupMentionedMessage
  { field: 67, inner: 1, flag: 'botInvoke' },
  { field: 74, inner: 1, flag: null },            // lottieStickerMessage
  { field: 85, inner: 1, flag: null },            // eventCoverImage
  { field: 87, inner: 1, flag: 'statusMention' },
  { field: 90, inner: 1, flag: null },            // pollCreationOptionImageMessage
  { field: 91, inner: 1, flag: null },            // associatedChildMessage
  { field: 92, inner: 1, flag: 'statusMention' }, // groupStatusMentionMessage
  { field: 93, inner: 1, flag: null },            // pollCreationMessageV4
  { field: 95, inner: 1, flag: null },            // statusAddYours
  { field: 96, inner: 1, flag: 'groupStatus' },
  { field: 99, inner: 1, flag: null },            // limitSharingMessage
  { field: 100, inner: 1, flag: null },           // botTaskMessage
  { field: 101, inner: 1, flag: null },           // questionMessage
  { field: 103, inner: 1, flag: 'groupStatus' },
  { field: 104, inner: 1, flag: null },           // botForwardedMessage
  { field: 106, inner: 1, flag: null },           // questionReplyMessage
  { field: 116, inner: 1, flag: null },           // newsletterAdminProfileMessage
  { field: 118, inner: 1, flag: 'spoiler' },
  { field: 126, inner: 1, flag: null },           // newsletterAdminProfileStatusMessage
  { field: 131, inner: 1, flag: null },           // botPlatformRegistrationSuccessMessage
  { field: 132, inner: 1, flag: null },           // newsletterScheduledMessage
  { field: 133, inner: 1, flag: null },           // acp2SettingMessage
  { field: 134, inner: 1, flag: null },           // audioStickerMessage
  { field: 137, inner: 1, flag: null },           // botGroupParticipantMessage
  { field: 142, inner: 1, flag: null }            // audioStickerPackMessage
];

// A poll is one message under five numbers: a phone picks by what the poll does
// (single choice goes out as 64).
const POLL_FIELDS = [49, 60, 64, 111, 119];

// Real messages nest two or three deep at the most — a view-once photo inside a
// disappearing chat, echoed to our own devices.
const MAX_WRAPPER_DEPTH = 8;

// The Message inside an envelope, or null when the field is absent, is not an
// envelope after all, or holds nothing.
function _unwrap(envelope, innerField) {
  if (!envelope || !Buffer.isBuffer(envelope)) return null;
  try {
    const inner = _decodeFields(envelope)[innerField];
    return (Buffer.isBuffer(inner) && inner.length) ? inner : null;
  } catch (_) { return null; }
}

// ContextInfo, on the way in
// Every message that can be a reply carries one, always at field 17 of its own
// content field — and field 7 for a group invite, which numbers its own fields.
const CONTEXT_BEARING_FIELDS = [
  [6, 17],   // extendedTextMessage
  [3, 17],   // imageMessage
  [4, 17],   // contactMessage
  [5, 17],   // locationMessage
  [7, 17],   // documentMessage
  [8, 17],   // audioMessage
  [9, 17],   // videoMessage
  [26, 17],  // stickerMessage
  [66, 17],  // ptvMessage
  [13, 17],  // contactsArrayMessage
  [18, 17],  // liveLocationMessage
  [83, 17],  // albumMessage
  [75, 1],   // eventMessage
  ...POLL_FIELDS.map(n => [n, 5]),
  [28, 7],   // groupInviteMessage — its contextInfo is field 7
  [43, 3],   // buttonsResponseMessage
  [29, 3],   // templateButtonReplyMessage
  [39, 4],   // listResponseMessage
  [48, 15],  // interactiveResponseMessage
  [42, 8],   // buttonsMessage
  [36, 8],   // listMessage
  [25, 3],   // templateMessage
  [45, 15],  // interactiveMessage
  [30, 17],  // productMessage
  [38, 17],  // orderMessage
  [86, 11],  // stickerPackMessage
  [88, 3], [115, 3],   // pollResultSnapshotMessage
  [78, 6], [113, 5],   // newsletter admin and follower invites
  [122, 1],  // eventInviteMessage
  [54, 1],   // requestPhoneNumberMessage
  [135, 17], [140, 17] // instant image and video
];

function decodeContextInfo(buf, depth) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const c   = _decodeFields(buf);
    const out = {};

    const stanzaId = _str(c[1]);
    if (stanzaId) out.stanzaId = stanzaId;
    const participant = _str(c[2]);
    if (participant) out.participant = participant;
    const remoteJid = _str(c[4]);
    if (remoteJid) out.remoteJid = remoteJid;

    // Mentions are a repeated string, so one mention decodes to a bare value
    // rather than to a list of one.
    if (c[15] != null) {
      const raw = Array.isArray(c[15]) ? c[15] : [c[15]];
      const jids = raw.map(_str).filter(Boolean);
      if (jids.length) out.mentionedJid = jids;
    }

    if (c[22]) out.isForwarded = true;
    if (typeof c[21] === 'number' && c[21] > 0) out.forwardingScore = c[21];

    // How long the chat's disappearing-messages timer was, in seconds, when
    // this was sent.
    if (typeof c[25] === 'number' && c[25] > 0) out.expiration = c[25];

    // The quoted message is a Message of its own, decoded the same way as any
    // other. The depth bound is shared with the envelope unwrapping so a chain
    // of replies quoting replies cannot recurse without end.
    if (Buffer.isBuffer(c[3]) && c[3].length && (depth || 0) < MAX_WRAPPER_DEPTH) {
      out.quotedMessageRaw = c[3];
      const quoted = decodeMessageContainer(c[3], (depth || 0) + 1);
      if (quoted && quoted.type !== 'unknown') out.quotedMessage = quoted;
    }

    return Object.keys(out).length ? out : null;
  } catch (_) { return null; }
}

// Whichever content field the message turned out to be, its contextInfo.
function _contextInfoOf(f, depth) {
  for (const [contentField, ctxField] of CONTEXT_BEARING_FIELDS) {
    const content = f[contentField];
    if (!Buffer.isBuffer(content)) continue;
    try {
      const inner = _decodeFields(content)[ctxField];
      if (!Buffer.isBuffer(inner) || !inner.length) continue;
      const ctx = decodeContextInfo(inner, depth);
      if (ctx) return ctx;
    } catch (_) { /* try the next one */ }
  }
  return null;
}

// A MessageKey { remoteJid=1, fromMe=2, id=3, participant=4 }, in the shape the
// history decoder gives the key of a WebMessageInfo (decodeMessageKey in
// HistorySyncHandler.js), so a revoke's target and a stored message's key are
// compared field for field.
function _decodeMessageKey(buf) {
  if (!buf || !Buffer.isBuffer(buf)) return null;
  try {
    const k = _decodeFields(buf);
    return {
      remoteJid:   _str(k[1]),
      fromMe:      !!k[2],
      id:          _str(k[3]),
      participant: _str(k[4]) || undefined
    };
  } catch (_) { return null; }
}

function decodeMessageContainer(buf, depth) {
  if (!buf || buf.length === 0) return { type: 'unknown' };
  try {
    const f = _decodeFields(buf);
    const level = depth || 0;

    // Field 2: senderKeyDistributionMessage — used to set up sender keys.
    let skdmInfo = null;
    if (f[2]) {
      const skdm = _decodeFields(f[2]);
      // field 1 = groupId (string), field 2 = axolotlSenderKeyDistributionMessage (bytes)
      skdmInfo = {
        groupId: _str(skdm[1]),
        axolotlBytes: skdm[2] || null   // raw libsignal SKDM bytes starting with 0x33
      };
    }

    // Field 35: messageContextInfo — carries the message secret a poll's votes
    // are encrypted against. Attached to whatever message is decoded below.
    let messageSecret = null;
    if (f[35] && Buffer.isBuffer(f[35])) {
      try {
        const mci = _decodeFields(f[35]);
        if (mci[3] && Buffer.isBuffer(mci[3])) messageSecret = mci[3];
      } catch (_) {}
    }

    // Decode the actual message payload (independent of SKDM).
    // We use a helper so we can attach skdmInfo to every result.
    let msgResult = null;
    // What the envelopes said about it, raised on the result below.
    let envelopeFlags = null;

    // An envelope is opened before anything else is looked at: whatever is
    // inside it is the message, and the fields beside it here are the
    // envelope's own.
    let deviceSentMeta = null;
    // The name of what an envelope held, when it is one we have no shape for.
    let otherName = null;

    if (level < MAX_WRAPPER_DEPTH) {
      for (const w of MESSAGE_WRAPPERS) {
        const inner = _unwrap(f[w.field], w.inner);
        if (!inner) continue;
        const decoded = decodeMessageContainer(inner, level + 1);
        // Nothing this decoder knows was in there. Leave msgResult unset so the
        // branches below still get their turn, rather than reporting an empty
        // envelope as the whole message.
        if (!decoded || decoded.type === 'unknown') {
          otherName = (decoded && decoded.name) || otherName;
          continue;
        }
        msgResult = decoded;
        if (w.flag) envelopeFlags = Object.assign({}, envelopeFlags, { [w.flag]: true });
        // A DeviceSentMessage is a message this account sent from one of its
        // other devices, echoed back to us.
        if (w.field === 31) {
          try {
            const env  = _decodeFields(f[31]);
            const dest = _str(env[1]);
            const ph   = _str(env[3]);
            if (dest || ph) {
              deviceSentMeta = {};
              if (dest) deviceSentMeta.destinationJid = dest;
              if (ph)   deviceSentMeta.phash          = ph;
              deviceSentMeta.messageRaw = inner;
            }
          } catch (_) { /* the envelope named nothing */ }
        }
        break;
      }
    }

    // Field 1: conversation — plain text
    if (!msgResult && f[1] && Buffer.isBuffer(f[1])) {
      const text = _str(f[1]);
      if (text) msgResult = { type: 'text', text };
    }

    // Field 6: extendedTextMessage — field 1 = text
    if (!msgResult && f[6] && Buffer.isBuffer(f[6])) {
      try {
        const ext  = _decodeFields(f[6]);
        const text = _str(ext[1]);
        if (text) {
          msgResult = { type: 'text', text };
          if (ext[30]) msgResult.viewOnce = true;

          const matchedText = _str(ext[2]);
          const description = _str(ext[5]);
          const title       = _str(ext[6]);
          if (matchedText) msgResult.matchedText = matchedText;
          if (description) msgResult.description = description;
          if (title)       msgResult.title       = title;
          if (Buffer.isBuffer(ext[16]) && ext[16].length) {
            msgResult.jpegThumbnail = ext[16];
          }

          // The downloadable preview image, when the sender attached one. All
          // four are needed together: without the key it cannot be decrypted,
          // and without the digests it cannot be checked.
          const thumbPath = _str(ext[19]);
          if (thumbPath && Buffer.isBuffer(ext[22]) && ext[22].length) {
            msgResult.thumbnail = {
              directPath:        thumbPath,
              mediaKey:          ext[22],
              thumbnailSha256:    Buffer.isBuffer(ext[20]) ? ext[20] : null,
              thumbnailEncSha256: Buffer.isBuffer(ext[21]) ? ext[21] : null
            };
          }
        }
      } catch (_) {}
    }

    // Field 3: imageMessage url=1 mimetype=2 caption=3 fileSha256=4
    // fileLength=5 height=6 width=7 mediaKey=8 fileEncSha256=9 directPath=11
    // jpegThumbnail=16
    if (!msgResult && f[3] && Buffer.isBuffer(f[3])) {
      try {
        const img = _decodeFields(f[3]);
        msgResult = {
          type: 'image',
          caption: _str(img[3]),
          url: _str(img[1]),
          mimetype: _str(img[2]) || 'image/jpeg',
          fileSha256: img[4] || null,
          fileLength: _num(img[5]),
          height: _num(img[6]),
          width: _num(img[7]),
          mediaKey: img[8] || null,
          fileEncSha256: img[9] || null,
          directPath: _str(img[11]),
          jpegThumbnail: img[16] || null,
        };
        if (img[25]) msgResult.viewOnce = true;
      } catch (_) { msgResult = { type: 'image', caption: '' }; }
    }

    // Field 4: contactMessage — displayName=1, vcard=16
    if (!msgResult && f[4] && Buffer.isBuffer(f[4])) {
      try {
        const c = _decodeFields(f[4]);
        msgResult = { type: 'contact', displayName: _str(c[1]), vcard: _str(c[16]) };
      } catch (_) { msgResult = { type: 'contact', displayName: '', vcard: '' }; }
    }

    // Field 5: locationMessage — lat=1(double), lon=2(double), name=3, address=4, url=5
    if (!msgResult && f[5] && Buffer.isBuffer(f[5])) {
      try {
        const loc = _decodeFields(f[5]);
        msgResult = {
          type:      'location',
          latitude:  _dbl(loc[1]),
          longitude: _dbl(loc[2]),
          name:      _str(loc[3]),
          address:   _str(loc[4]),
          url:       _str(loc[5])
        };
      } catch (_) { msgResult = { type: 'location', latitude: 0, longitude: 0 }; }
    }

    // Field 28: groupInviteMessage — groupJid=1, inviteCode=2,
    // inviteExpiration=3, groupName=4, jpegThumbnail=5, caption=6, groupType=8
    if (!msgResult && f[28] && Buffer.isBuffer(f[28])) {
      try {
        const inv = _decodeFields(f[28]);
        msgResult = {
          type:             'groupInvite',
          groupJid:         _str(inv[1]),
          inviteCode:       _str(inv[2]),
          inviteExpiration: _num(inv[3]),
          groupName:        _str(inv[4]),
          jpegThumbnail:    inv[5] || null,
          caption:          _str(inv[6]),
          isCommunity:      _num(inv[8]) === 1
        };
      } catch (_) { msgResult = { type: 'groupInvite', groupJid: '', inviteCode: '' }; }
    }

    // Field 7: documentMessage
    if (!msgResult && f[7] && Buffer.isBuffer(f[7])) {
      try {
        // url=1 mimetype=2 title=3 fileSha256=4 fileLength=5 mediaKey=7
        // fileName=8 fileEncSha256=9 directPath=10 jpegThumbnail=16
        const doc = _decodeFields(f[7]);
        msgResult = {
          type: 'document',
          fileName: _str(doc[8]) || _str(doc[3]) || 'document',
          title: _str(doc[3]),
          caption: _str(doc[20]),
          url: _str(doc[1]),
          mimetype: _str(doc[2]) || 'application/octet-stream',
          fileSha256: doc[4] || null,
          fileLength: _num(doc[5]),
          mediaKey: doc[7] || null,
          fileEncSha256: doc[9] || null,
          directPath: _str(doc[10]),
          jpegThumbnail: doc[16] || null,
        };
      } catch (_) { msgResult = { type: 'document', fileName: 'document' }; }
    }

    // Field 8: audioMessage
    if (!msgResult && f[8] && Buffer.isBuffer(f[8])) {
      try {
        // url=1 mimetype=2 fileSha256=3 fileLength=4 seconds=5 ptt=6
        // mediaKey=7 fileEncSha256=8 directPath=9
        const aud = _decodeFields(f[8]);
        msgResult = {
          type: aud[6] ? 'voice' : 'audio',
          url: _str(aud[1]),
          mimetype: _str(aud[2]) || 'audio/ogg; codecs=opus',
          fileSha256: aud[3] || null,
          fileLength: _num(aud[4]),
          seconds: _num(aud[5]),
          ptt: !!aud[6],
          mediaKey: aud[7] || null,
          fileEncSha256: aud[8] || null,
          directPath: _str(aud[9]),
        };
        if (Buffer.isBuffer(aud[19]) && aud[19].length) msgResult.waveform = aud[19];
        if (aud[21]) msgResult.viewOnce = true;
      } catch (_) { msgResult = { type: 'audio' }; }
    }

    // Field 9: videoMessage. Field 66, ptvMessage, is the same thing recorded as a
    // round video note.
    const videoField = f[9] || f[66];
    if (!msgResult && videoField && Buffer.isBuffer(videoField)) {
      try {
        // url=1 mimetype=2 fileSha256=3 fileLength=4 seconds=5 mediaKey=6
        // caption=7 gifPlayback=8 height=9 width=10 fileEncSha256=11
        // directPath=13 jpegThumbnail=16
        const vid = _decodeFields(videoField);
        msgResult = {
          type: 'video',
          caption: _str(vid[7]),
          url: _str(vid[1]),
          mimetype: _str(vid[2]) || 'video/mp4',
          fileSha256: vid[3] || null,
          fileLength: _num(vid[4]),
          seconds: _num(vid[5]),
          mediaKey: vid[6] || null,
          gifPlayback: !!vid[8],
          height: _num(vid[9]),
          width: _num(vid[10]),
          fileEncSha256: vid[11] || null,
          directPath: _str(vid[13]),
          jpegThumbnail: vid[16] || null,
        };
        if (!f[9]) msgResult.ptv = true;
        if (vid[20]) msgResult.viewOnce = true;
      } catch (_) { msgResult = { type: 'video', caption: '' }; }
    }

    // Field 12: protocolMessage
    if (!msgResult && f[12] && Buffer.isBuffer(f[12])) {
      try {
        const pm = _decodeFields(f[12]);
        const pmType = pm[2];
        // ProtocolMessage.Type.
        const typeNames = {
          0:  'revoke',
          3:  'ephemeral',
          4:  'ephemeral_sync_response',
          5:  'history_sync',
          6:  'app_state_sync_key_share',
          7:  'app_state_sync_key_request',
          9:  'initial_security_notification_setting_sync',
          10: 'app_state_fatal_exception',
          11: 'share_phone_number',
          14: 'message_edit',
          16: 'peer_data_operation_request',
          17: 'peer_data_operation_response',
          22: 'lid_migration_mapping_sync'
        };
        const subtype = typeNames[pmType] || String(pmType);
        msgResult = { type: 'protocol', subtype };

        // ProtocolMessage { key=1, type=2, ephemeralExpiration=4,
        // editedMessage=14 }.
        if (typeof pmType === 'number') msgResult.protocolType = pmType;
        const pmKey = _decodeMessageKey(pm[1]);
        if (pmKey) msgResult.key = pmKey;
        if (typeof pm[4] === 'number') msgResult.ephemeralExpiration = pm[4];
        if (Buffer.isBuffer(pm[14]) && pm[14].length) {
          msgResult.editedMessageRaw = pm[14];
          // The new content, read like any message: `editedMessage.text`.
          if (level < MAX_WRAPPER_DEPTH) msgResult.editedMessage = decodeMessageContainer(pm[14], level + 1);
        }

        // The payloads are read by the field they occupy rather than by the
        // type that announced them, so a type number this list does not know
        // about still delivers what it carried.
        if (pm[6] && Buffer.isBuffer(pm[6])) {
          try {
            const { decodeHistorySyncNotification } = require('../HistorySyncHandler');
            msgResult.historySyncNotification = decodeHistorySyncNotification(pm[6]);
          } catch (_hse) {}
        }
        if (pm[7] && Buffer.isBuffer(pm[7])) {
          try {
            const { decodeAppStateSyncKeyShare } = require('../HistorySyncHandler');
            msgResult.appStateSyncKeyShare = decodeAppStateSyncKeyShare(pm[7]);
          } catch (_ase) {}
        }
        // What a companion asks its phone for: settings keys by id, or a peer data
        // operation { type = 1, history = 4, messages = 5 { key = 1 }, settings = 7 }.
        if (pm[8] && Buffer.isBuffer(pm[8])) {
          msgResult.appStateSyncKeyRequest = [].concat(_decodeFields(pm[8])[1] || []).filter(Buffer.isBuffer)
            .map(b => _decodeFields(b)[1]).filter(Buffer.isBuffer);
        }
        if (pm[16] && Buffer.isBuffer(pm[16])) {
          const req = _decodeFields(pm[16]);
          const old = Buffer.isBuffer(req[4]) ? _decodeFields(req[4]) : {};
          const set = Buffer.isBuffer(req[7]) ? _decodeFields(req[7]) : {};
          msgResult.peerDataOperationRequest = {
            type: _num(req[1]),
            olderMessages: { chatJid: _str(old[1]), oldestId: _str(old[2]), oldestFromMe: !!old[3], count: _num(old[4]), oldestTsMs: _num(old[5]) },
            messageKeys: [].concat(req[5] || []).filter(Buffer.isBuffer)
              .map(b => _decodeMessageKey(_decodeFields(b)[1])).filter(k => k && k.id && k.remoteJid),
            collection: _str(set[1])
          };
        }
        // What the phone answers to a request: the messages it was asked for, or
        // its own copy of an app-state collection.
        if (pm[17] && Buffer.isBuffer(pm[17])) {
          const resp = _decodeFields(pm[17]);
          const webMessages = [], snapshots = [];
          for (const r of [].concat(resp[3] || []).filter(Buffer.isBuffer)) {
            const one  = _decodeFields(r);
            const info = Buffer.isBuffer(one[4]) ? _decodeFields(one[4])[1] : null;
            if (Buffer.isBuffer(info)) webMessages.push(info);
            const snap = Buffer.isBuffer(one[8]) ? _decodeFields(one[8]) : {};
            if (Buffer.isBuffer(snap[1])) snapshots.push({ data: snap[1], compressed: !!snap[2] });
          }
          msgResult.peerDataOperationResponse = { type: _num(resp[1]), requestId: _str(resp[2]), webMessages, snapshots };
        }
        // LIDMigrationMappingSyncMessage { encodedMappingPayload = 1 }, holding
        // { pnToLidMappings = 1 { pn = 1, assignedLid = 2 }, chatDbMigrationTimestamp = 2 }
        if (pm[23] && Buffer.isBuffer(pm[23])) {
          const payload = _decodeFields(pm[23])[1];
          const map = Buffer.isBuffer(payload) ? _decodeFields(payload) : {};
          msgResult.lidMigrationMapping = {
            mappings: [].concat(map[1] || []).filter(Buffer.isBuffer).map(b => {
              const m = _decodeFields(b);
              return { pn: String(_num(m[1])), lid: String(_num(m[2])) };
            }),
            chatDbMigrationTimestamp: _num(map[2])
          };
        }

      } catch (_) { msgResult = { type: 'protocol', subtype: 'unknown' }; }
    }

    // Field 26: stickerMessage
    if (!msgResult && f[26] && Buffer.isBuffer(f[26])) {
      try {
        // url=1 fileSha256=2 fileEncSha256=3 mediaKey=4 mimetype=5 height=6
        // width=7 directPath=8 fileLength=9 isAnimated=13
        const stk = _decodeFields(f[26]);
        msgResult = {
          type: 'sticker',
          url: _str(stk[1]),
          fileSha256: stk[2] || null,
          fileEncSha256: stk[3] || null,
          mediaKey: stk[4] || null,
          mimetype: _str(stk[5]) || 'image/webp',
          height: _num(stk[6]),
          width: _num(stk[7]),
          directPath: _str(stk[8]),
          fileLength: _num(stk[9]),
          isAnimated: !!stk[13],
        };
        if (stk[21]) msgResult.isLottie = true;
        if (Buffer.isBuffer(stk[25]) && stk[25].length) msgResult.emojis = _str(stk[25]);
      } catch (_) { msgResult = { type: 'sticker' }; }
    }

    // Field 46: reactionMessage
    if (!msgResult && f[46] && Buffer.isBuffer(f[46])) {
      try {
        const react = _decodeFields(f[46]);
        msgResult = { type: 'reaction', emoji: _str(react[2]) };
        // The message reacted to. An empty emoji takes the reaction back.
        const rxKey = _decodeMessageKey(react[1]);
        if (rxKey) msgResult.key = rxKey;
        if (typeof react[4] === 'number') msgResult.senderTimestampMs = react[4];
      } catch (_) { msgResult = { type: 'reaction', emoji: '' }; }
    }

    // Field 13: contactsArrayMessage { displayName = 1, contacts = 2 (ContactMessage) }
    if (!msgResult && f[13] && Buffer.isBuffer(f[13])) {
      try {
        const list = _decodeFields(f[13]);
        msgResult = {
          type: 'contacts',
          displayName: _str(list[1]),
          contacts: [].concat(list[2] || []).filter(Buffer.isBuffer).map(b => {
            const c = _decodeFields(b);
            return { displayName: _str(c[1]), vcard: _str(c[16]) };
          })
        };
      } catch (_) { msgResult = { type: 'contacts', displayName: '', contacts: [] }; }
    }

    // Field 18: liveLocationMessage { latitude = 1, longitude = 2, accuracy = 3,
    // caption = 6, sequenceNumber = 7, jpegThumbnail = 16 }
    if (!msgResult && f[18] && Buffer.isBuffer(f[18])) {
      try {
        const loc = _decodeFields(f[18]);
        msgResult = {
          type: 'liveLocation', latitude: _dbl(loc[1]), longitude: _dbl(loc[2]),
          accuracyInMeters: _num(loc[3]), caption: _str(loc[6]),
          sequenceNumber: _num(loc[7]), jpegThumbnail: loc[16] || null
        };
      } catch (_) { msgResult = { type: 'liveLocation', latitude: 0, longitude: 0 }; }
    }

    // Field 75: eventMessage { isCanceled = 2, name = 3, description = 4,
    // location = 5, joinLink = 6, startTime = 7, endTime = 8, extraGuestsAllowed = 9,
    // isScheduleCall = 10, hasReminder = 11, reminderOffsetSec = 12 }
    if (!msgResult && f[75] && Buffer.isBuffer(f[75])) {
      try {
        const ev  = _decodeFields(f[75]);
        const loc = Buffer.isBuffer(ev[5]) ? _decodeFields(ev[5]) : null;
        msgResult = {
          type: 'event', name: _str(ev[3]), description: _str(ev[4]),
          location: loc ? { latitude: _dbl(loc[1]), longitude: _dbl(loc[2]), name: _str(loc[3]), address: _str(loc[4]) } : null,
          joinLink: _str(ev[6]), startTime: _num(ev[7]), endTime: _num(ev[8]),
          isCanceled: !!ev[2], extraGuestsAllowed: !!ev[9], isScheduleCall: !!ev[10],
          reminder: ev[11] ? _num(ev[12]) : null
        };
      } catch (_) { msgResult = { type: 'event', name: '' }; }
    }

    // Field 83: albumMessage — announces how many photos and videos follow, each
    // as a message of its own.
    if (!msgResult && f[83] && Buffer.isBuffer(f[83])) {
      try {
        const al = _decodeFields(f[83]);
        msgResult = { type: 'album', expectedImageCount: _num(al[2]), expectedVideoCount: _num(al[3]) };
      } catch (_) { msgResult = { type: 'album', expectedImageCount: 0, expectedVideoCount: 0 }; }
    }

    // Field 49 and its later numbers: pollCreationMessage
    // encKey=1, name=2 (question), options=3 (repeated PollOption{name=1}), selectableOptionsCount=4
    const pollField = POLL_FIELDS.map(n => f[n]).find(Buffer.isBuffer);
    if (!msgResult && pollField) {
      try {
        const poll = _decodeFields(pollField);
        const question = _str(poll[2]);
        const rawOpts  = poll[3];
        const options  = [];
        if (rawOpts) {
          const optBufs = Array.isArray(rawOpts) ? rawOpts : [rawOpts];
          for (const ob of optBufs) {
            if (Buffer.isBuffer(ob)) {
              const o = _decodeFields(ob);
              options.push(_str(o[1]));
            }
          }
        }
        const selectableOptionsCount = typeof poll[4] === 'number' ? poll[4] : 0;
        msgResult = { type: 'poll', question, options, selectableOptionsCount, encKey: poll[1] || null };
        // Real clients leave encKey unset — the secret lives in
        // messageContextInfo, picked up above and attached below.
        if (!msgResult.encKey && messageSecret) msgResult.encKey = messageSecret;
      } catch (_) { msgResult = { type: 'poll', question: '', options: [] }; }
    }

    // Field 50: pollUpdateMessage — somebody voted on a poll.
    //
    //   PollUpdateMessage { pollCreationMessageKey=1, vote=2,
    //                       senderTimestampMs=3 }
    //   MessageKey        { remoteJid=1, fromMe=2, id=3 }
    //   PollEncValue      { encPayload=1, encIV=2 }
    //
    // The vote itself is encrypted under a key derived from the poll's message
    // secret, so the ballot cannot be read from the stanza alone — see
    // decryptPollVote. Every one of these decoded to the bare word 'pollVote'
    // and nothing else, which left no way to tell which poll had been voted on,
    // let alone what the vote was.
    if (!msgResult && f[50] && Buffer.isBuffer(f[50])) {
      msgResult = { type: 'pollVote' };
      try {
        const upd = _decodeFields(f[50]);

        if (Buffer.isBuffer(upd[1])) {
          const key = _decodeFields(upd[1]);
          msgResult.pollKey = {
            remoteJid: _str(key[1]) || null,
            fromMe:    !!key[2],
            id:        _str(key[3]) || null
          };
          // Present in a group, where it names the poll's author.
          if (_str(key[4])) msgResult.pollKey.participant = _str(key[4]);
        }

        if (Buffer.isBuffer(upd[2])) {
          const vote = _decodeFields(upd[2]);
          if (Buffer.isBuffer(vote[1]) && Buffer.isBuffer(vote[2])) {
            msgResult.encPayload = vote[1];
            msgResult.encIv      = vote[2];
          }
        }

        // senderTimestampMS is field 4; field 3 is the vote's metadata.
        if (typeof upd[4] === 'number') msgResult.senderTimestampMs = upd[4];
      } catch (_) { /* the bare type is still worth reporting */ }
    }

    // Add-ons sealed under another message's secret.
    for (const [num, type] of [[56, 'encReaction'], [71, 'encComment'],
                               [76, 'encEventResponse'], [82, 'secretEncrypted']]) {
      if (msgResult || !f[num] || !Buffer.isBuffer(f[num])) continue;
      msgResult = { type };
      try {
        const enc = _decodeFields(f[num]);
        if (Buffer.isBuffer(enc[1])) {
          const key = _decodeFields(enc[1]);
          msgResult.targetKey = {
            remoteJid:   _str(key[1]) || null,
            fromMe:      !!key[2],
            id:          _str(key[3]) || null,
            participant: _str(key[4]) || null
          };
        }
        if (Buffer.isBuffer(enc[2]) && Buffer.isBuffer(enc[3])) {
          msgResult.encPayload = enc[2];
          msgResult.encIv      = enc[3];
        }
        if (num === 82 && typeof enc[4] === 'number') msgResult.secretEncType = enc[4];
      } catch (_) { /* the bare type is still worth reporting */ }
    }

    // The choice someone made on our buttons, list or flow, as one shape:
    //   { type: 'interactiveResponse', kind, id, text, ... }
    // buttonsResponseMessage (43) { selectedButtonId=1, selectedDisplayText=2 }
    // templateButtonReplyMessage (29) { selectedId=1, selectedDisplayText=2,
    //   selectedIndex=4, selectedCarouselCardIndex=5 }
    // listResponseMessage (39) { title=1, singleSelectReply=3 {selectedRowId=1},
    //   description=5 }
    // interactiveResponseMessage (48) { body=1 {text=1},
    //   nativeFlowResponseMessage=2 {name=1, paramsJson=2, version=3} }
    if (!msgResult && Buffer.isBuffer(f[43])) {
      try {
        const r = _decodeFields(f[43]);
        msgResult = { type: 'interactiveResponse', kind: 'buttons', id: _str(r[1]), text: _str(r[2]) };
      } catch (_) { msgResult = { type: 'interactiveResponse', kind: 'buttons', id: '', text: '' }; }
    }
    if (!msgResult && Buffer.isBuffer(f[29])) {
      try {
        const r = _decodeFields(f[29]);
        msgResult = { type: 'interactiveResponse', kind: 'template', id: _str(r[1]), text: _str(r[2]),
          index: typeof r[4] === 'number' ? r[4] : 0 };
        if (typeof r[5] === 'number') msgResult.carouselCardIndex = r[5];
      } catch (_) { msgResult = { type: 'interactiveResponse', kind: 'template', id: '', text: '', index: 0 }; }
    }
    if (!msgResult && Buffer.isBuffer(f[39])) {
      try {
        const r = _decodeFields(f[39]);
        const reply = Buffer.isBuffer(r[3]) ? _decodeFields(r[3]) : {};
        msgResult = { type: 'interactiveResponse', kind: 'list', id: _str(reply[1]), text: _str(r[1]) };
        if (_str(r[5])) msgResult.description = _str(r[5]);
      } catch (_) { msgResult = { type: 'interactiveResponse', kind: 'list', id: '', text: '' }; }
    }
    if (!msgResult && Buffer.isBuffer(f[48])) {
      msgResult = { type: 'interactiveResponse', kind: 'native_flow', id: '', text: '', name: '' };
      try {
        const r = _decodeFields(f[48]);
        if (Buffer.isBuffer(r[1])) msgResult.text = _str(_decodeFields(r[1])[1]);
        if (Buffer.isBuffer(r[2])) {
          const flow = _decodeFields(r[2]);
          msgResult.name = _str(flow[1]);
          if (typeof flow[3] === 'number') msgResult.version = flow[3];
          const json = _str(flow[2]);
          if (json) {
            msgResult.paramsJson = json;
            try {
              const params = JSON.parse(json);
              msgResult.params = params;
              if (params && typeof params.id === 'string') msgResult.id = params.id;
            } catch (_) { /* not JSON: paramsJson is still there */ }
          }
        }
      } catch (_) { /* the bare type is still worth reporting */ }
    }

    // 63 pinInChatMessage { key = 1, type = 2 (1 pin, 2 unpin), senderTimestampMS = 3 }
    // 51 keepInChatMessage { key = 1, keepType = 2 (1 keep, 2 undo), timestampMS = 3 }
    for (const [num, type] of [[63, 'pinInChat'], [51, 'keepInChat']]) {
      if (msgResult || !f[num] || !Buffer.isBuffer(f[num])) continue;
      msgResult = { type };
      try {
        const m = _decodeFields(f[num]);
        if (Buffer.isBuffer(m[1])) {
          const key = _decodeFields(m[1]);
          msgResult.targetKey = {
            remoteJid:   _str(key[1]) || null,
            fromMe:      !!key[2],
            id:          _str(key[3]) || null,
            participant: _str(key[4]) || null
          };
        }
        const action = typeof m[2] === 'number' ? m[2] : 0;
        if (num === 63) msgResult.pinned = action === 1;
        else            msgResult.kept   = action === 1;
        if (typeof m[3] === 'number') msgResult.senderTimestampMs = m[3];
      } catch (_) { /* the bare type is still worth reporting */ }
    }

    if (!msgResult && level < MAX_WRAPPER_DEPTH) {
      try {
        msgResult = decodeKind(f, {
          fields: _decodeFields, str: b => (Buffer.isBuffer(b) ? _str(b) : ''), num: _num, key: _decodeMessageKey,
          message: (num, b) => decodeMessageContainer(num ? field(num, WIRE_LEN, b) : b, level + 1)
        });
      } catch (_) { /* reported below with its bytes */ }
    }

    // If we found a real message, attach skdmInfo / messageSecret and return.
    if (msgResult) {
      if (envelopeFlags) msgResult = Object.assign({}, msgResult, envelopeFlags);
      if (deviceSentMeta && !msgResult.deviceSentMeta) {
        msgResult = Object.assign({}, msgResult, { deviceSentMeta });
      }
      if (messageSecret && !msgResult.messageSecret) {
        msgResult = Object.assign({}, msgResult, { messageSecret });
      }
      // A poll inside an envelope keeps its messageContextInfo out here, beside
      // the envelope rather than beside the poll. Its votes cannot be decrypted
      // without that secret, so it is taken from whichever level carried it.
      if (msgResult.type === 'poll' && !msgResult.encKey && messageSecret) {
        msgResult = Object.assign({}, msgResult, { encKey: messageSecret });
      }
      if (skdmInfo && !msgResult.skdm) msgResult = Object.assign({}, msgResult, { skdm: skdmInfo });
      // What this message was a reply to, if anything. Read at the level that
      // actually carried the content, so an envelope does not overwrite the
      // context the message inside it already found.
      if (!msgResult.contextInfo) {
        const ctx = _contextInfoOf(f, level);
        if (ctx) msgResult = Object.assign({}, msgResult, { contextInfo: ctx });
      }
      return msgResult;
    }

    // Something this decoder has no shape for: what it is called, and the whole
    // Message as it came, for whoever can read it.
    const name = otherKind(f) || otherName;
    if (name) {
      return Object.assign({ type: 'unknown', name, raw: buf },
        messageSecret ? { messageSecret } : {}, skdmInfo ? { skdm: skdmInfo } : {});
    }

    // If we only have an SKDM (no other message content), return senderKeyDistribution
    if (skdmInfo) {
      return { type: 'senderKeyDistribution', groupId: skdmInfo.groupId, axolotlBytes: skdmInfo.axolotlBytes };
    }

    return { type: 'unknown' };
  } catch (_) {
    return { type: 'unknown' };
  }
}

// ─── SenderKeyDistributionMessage (field 2 of Message) ───────────────────────
// SenderKeyDistributionMessage { groupId=1,
// axolotlSenderKeyDistributionMessage=2 }
function encodeSenderKeyDistributionMessage(groupId, axolotlBytes) {
  const inner = Buffer.concat([
    field(1, WIRE_LEN, str(groupId)),
    field(2, WIRE_LEN, bytes(axolotlBytes))
  ]);
  return field(2, WIRE_LEN, inner);
}

module.exports = {
  encodeText,
  encodeInteractiveMessage,
  encodeInteractiveHeader,
  encodeNativeFlowMessage,
  encodeButtonsMessage,
  encodeTemplateMessage,
  encodeListMessage,
  encodeInteractiveResponseMessage,
  encodeImageMessage,
  encodeVideoMessage,
  encodeAudioMessage,
  encodeDocumentMessage,
  encodeStickerMessage,
  encodeStickerPackMessage,
  encodeEventMessage,
  encodeEventResponse,
  EVENT_RESPONSE,
  encodeViewOnce,
  encodeReactionMessage,
  encodePollUpdateMessage,
  encodePollVoteMessage,
  encodePinInChatMessage,
  encodeEncAddOnMessage,
  encodePollCreationMessage,
  encodeLocationMessage,
  encodeContactMessage,
  encodeGroupInviteMessage,
  encodeMessageKey,
  encodeMessage,
  encodeDeviceSentMessage,
  encodeProtocolMessage, encodeEditedMessage, encodeEditProtocol,
  encodePeerDataOperationRequestMessage,
  PeerDataOperationRequestType,
  PROTOCOL_TYPE_PEER_DATA_OPERATION_REQUEST,
  PROTOCOL_TYPE_APP_STATE_SYNC_KEY_REQUEST,
  encodeAppStateSyncKeyRequest,
  encodeExtendedText,
  encodeContextInfo,
  encodeSenderKeyDistributionMessage,
  encodeMessageContextInfo,
  encodeVarint,
  // The generic field walker, for the protobufs that live outside this file.
  decodeFields: _decodeFields,
  varintS,
  // Exported so a test can check the bound at its edge rather than guess where
  // the edge is: a test that hardcodes the number goes on passing after the
  // constant moves, which is the same as not testing it.
  MAX_WRAPPER_DEPTH,
  // The envelopes decodeMessageContainer opens, for whatever has to look
  // through the same ones at a message it could not name.
  MESSAGE_WRAPPERS,
  field,
  varint,
  str,
  bytes,
  WIRE_VARINT,
  WIRE_LEN,
  PROTOCOL_MSG_REVOKE,
  PROTOCOL_MSG_EPHEMERAL,
  PROTOCOL_MSG_MEMBER_LABEL,
  encodeMemberLabel,
  GROUP_INVITE_TYPE_DEFAULT,
  GROUP_INVITE_TYPE_PARENT,
  decodeMessageContainer,
  decodeContextInfo
};
