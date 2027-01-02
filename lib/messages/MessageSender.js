'use strict';

const { Boom } = require('@hapi/boom');
const { statusFrom } = require('../errors');
const { dbg: _whaDbg } = require('../logger');
//fetch all imports
const crypto         = require('crypto');
const { Mutex }      = require('async-mutex');
const path     = require('path');
const fs       = require('fs');
const { BinaryNode }  = require('../BinaryNode');
const { normalizeAdditionalNodes } = require('./AdditionalNodes');
const { DeviceManager, jidStrToObj } = require('../DeviceManager');
const {
  encodeMessage,
  encodeInteractiveMessage, encodeButtonsMessage, encodeTemplateMessage,
  encodeListMessage, encodeInteractiveResponseMessage,
  encodeText, encodeImageMessage, encodeVideoMessage,
  encodeAudioMessage, encodeDocumentMessage,
  encodeStickerMessage, encodeReactionMessage,
  encodeStickerPackMessage, encodeEventMessage, encodeViewOnce,
  encodePollCreationMessage,
  encodeLocationMessage, encodeContactMessage,
  encodeGroupInviteMessage,
  GROUP_INVITE_TYPE_DEFAULT, GROUP_INVITE_TYPE_PARENT,
  encodeDeviceSentMessage, encodeProtocolMessage,
  encodeExtendedText,
  encodeSenderKeyDistributionMessage,
  encodeMessageContextInfo, decodeMessageContainer, encodeEditedMessage,
  PROTOCOL_MSG_REVOKE, PROTOCOL_MSG_EPHEMERAL, PROTOCOL_MSG_MEMBER_LABEL
} = require('../proto/MessageProto');
const { uploadMedia, deleteMedia, mediaDevice } = require('../MediaService');
const { imageThumbnail, videoThumbnail, probeImageSize, prepareProfilePicture } = require('../MediaThumbnail');
const { buildStickerPack } = require('./StickerPack');
const { isBroadcastList } = require('../primary/BroadcastLists');
const { tcTokenExpired, shouldSendNewTcToken, normalizeJidForTcToken,
        isRegularTcTokenUser } = require('./TcTokenStore');
const { buildReportingNode, ensureMessageSecret, inspectMessage } = require('./ReportingToken');

// The server's switch for view-once messages marked on the message alone.
const AB_VIEW_ONCE_INLINE = 8784;
// Whether a message to a broadcast list says if this client keeps to the quota.
const AB_LIST_CAP = 16656, AB_LIST_CAP_READY = 13537;

// ─── Helpers ──────────────────────────────────────────────────────────────────

// A linked device's ids carry the mark of a web client: 3EB0 and 18 hex digits.
function generateMessageId(web) {
  return web ? '3EB0' + crypto.randomBytes(9).toString('hex').toUpperCase()
    : crypto.randomBytes(8).toString('hex').toUpperCase();
}

function msNow() { return Math.floor(Date.now() / 1000); }

// Turn a friendly button spec into a native-flow button {name,
// buttonParamsJson}.
// One native-flow button. Takes the typed form ({ type: 'quick_reply' | 'cta_url'
// | 'cta_call' | 'cta_copy' | 'single_select' | 'send_location', ... }), the
// short form ({ text, url } / { text, phone } / { text, copy } / { text, id }),
// or a raw flow ({ name, buttonParamsJson } or { name, params }).
function toNativeFlowButton(b) {
  b = b || {};
  if (b.name && !b.type) {
    return { name: String(b.name),
      buttonParamsJson: b.buttonParamsJson != null ? String(b.buttonParamsJson) : JSON.stringify(b.params || {}) };
  }
  const text = b.text || b.displayText || b.display_text || '';
  switch (b.type) {
    case 'quick_reply':
      return { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: text, id: String(b.id != null ? b.id : text) }) };
    case 'cta_url': case 'url': {
      const p = { display_text: text, url: b.url };
      if (b.merchantUrl || b.merchant_url) p.merchant_url = b.merchantUrl || b.merchant_url;
      return { name: 'cta_url', buttonParamsJson: JSON.stringify(p) };
    }
    case 'cta_call': case 'call':
      return { name: 'cta_call', buttonParamsJson: JSON.stringify({
        display_text: text, phone_number: b.phoneNumber || b.phone || b.phone_number }) };
    case 'cta_copy': case 'copy':
      return { name: 'cta_copy', buttonParamsJson: JSON.stringify({
        display_text: text, copy_code: b.code || b.copy || b.copyCode || b.copy_code }) };
    case 'single_select': case 'list':
      return { name: 'single_select', buttonParamsJson: JSON.stringify(listParams(b)) };
    case 'send_location': case 'location':
      return { name: 'send_location', buttonParamsJson: JSON.stringify(text ? { display_text: text } : {}) };
    case undefined: case null: case '':
      break;
    default:
      throw new Boom('unknown button type: ' + b.type, { statusCode: 400 });
  }
  if (b.url) return toNativeFlowButton(Object.assign({}, b, { type: 'cta_url' }));
  if (b.phone || b.phoneNumber || b.phone_number) return toNativeFlowButton(Object.assign({}, b, { type: 'cta_call' }));
  if (b.copy || b.copyCode || b.copy_code) return toNativeFlowButton(Object.assign({}, b, { type: 'cta_copy' }));
  if (b.sections) return toNativeFlowButton(Object.assign({}, b, { type: 'single_select' }));
  return toNativeFlowButton(Object.assign({}, b, { type: 'quick_reply', id: b.id || text || 'btn' }));
}

// The params of a single_select button: a titled menu of sections and rows.
function listParams(b) {
  const sections = normalizeSections(b.sections);
  return {
    title: b.title || b.buttonText || b.text || 'Select',
    sections: sections.map(sec => {
      const out = { title: sec.title || '' };
      if (sec.highlightLabel) out.highlight_label = sec.highlightLabel;
      out.rows = sec.rows.map(r => ({ header: r.header || '', title: r.title,
        description: r.description || '', id: r.id }));
      return out;
    })
  };
}

// Sections with at least one row between them; each row needs an id and a title.
function normalizeSections(sections) {
  const list = Array.isArray(sections) ? sections : [];
  const out = list.map(sec => ({
    title: sec && sec.title, highlightLabel: sec && sec.highlightLabel,
    rows: (sec && Array.isArray(sec.rows) ? sec.rows : []).map(r => {
      const id = r && (r.id != null ? r.id : r.rowId);
      if (!r || id == null || !r.title) throw new Boom('every list row needs an id and a title', { statusCode: 400 });
      return { id: String(id), title: String(r.title), description: r.description, header: r.header };
    })
  }));
  if (!out.some(sec => sec.rows.length)) throw new Boom('a list needs at least one row', { statusCode: 400 });
  return out;
}

// WhatsApp draws quick replies alone (up to 10) or call-to-action buttons
// alone (up to 3: link, call, copy, list, location). Over the limit is
// refused; a mix is sent, but some clients will not draw it.
const MAX_QUICK_REPLIES = 10;
const MAX_CTA_BUTTONS   = 3;
function checkButtons(buttons, where) {
  if (!buttons.length) throw new Boom((where || 'the message') + ' needs at least one button', { statusCode: 400 });
  const replies = buttons.filter(b => b.name === 'quick_reply').length;
  const max = replies === buttons.length ? MAX_QUICK_REPLIES : MAX_CTA_BUTTONS;
  if (buttons.length > max) {
    throw new Boom(replies === buttons.length
      ? 'WhatsApp allows at most ' + MAX_QUICK_REPLIES + ' quick-reply buttons'
      : 'WhatsApp allows at most ' + MAX_CTA_BUTTONS + ' interactive buttons', { statusCode: 400 });
  }
  if (replies && replies !== buttons.length) {
    _whaDbg('[DBG] INTERACTIVE mixed quick replies with other buttons — some clients will not draw them');
  }
}

// The <biz> node every interactive message carries; without it the server
// takes the message but clients do not draw the buttons. 'mixed' is accepted
// for every button set.
function nativeFlowBizNode() {
  return new BinaryNode('biz', {}, [
    new BinaryNode('interactive', { type: 'native_flow', v: '1' }, [
      new BinaryNode('native_flow', { v: '9', name: 'mixed' }, null)
    ])
  ]);
}

// The <biz> node for the older buttons and list messages: the phone apps draw
// these only as coming from a hosted business, so the node says so. The
// recipient sees a "this business uses a secure service from Meta" notice.
function hostedBizNode(child) {
  return new BinaryNode('biz', { actual_actors: '2', host_storage: '2',
    privacy_mode_ts: String(Math.floor(Date.now() / 1000)) }, [
    child, new BinaryNode('quality_control', { source_type: 'third_party' }, null)
  ]);
}

function isGroupJid(jid) {
  return jid.endsWith('@g.us') || jid.endsWith('@community');
}

// A Status/Story is posted as a message to status@broadcast, and it travels the
// SenderKey path a group message does — one skmsg plus a distribution to every
// recipient — not the 1:1 path. A Status and a group are the same case here.
const STATUS_BROADCAST_JID = 'status@broadcast';

function isStatusBroadcast(jid) {
  return String(jid) === STATUS_BROADCAST_JID;
}

function phoneFromJid(jid) {
  const at    = jid.indexOf('@');
  const user  = at >= 0 ? jid.slice(0, at) : jid;
  const colon = user.indexOf(':');
  return colon >= 0 ? user.slice(0, colon) : user;
}

// ADVSignedDeviceIdentity
// Received from the server in the pair-success IQ when a companion device is
// linked.

const WA_ADV_ACCOUNT_SIG_PREFIX = Buffer.from([6, 0]);
const WA_ADV_DEVICE_SIG_PREFIX  = Buffer.from([6, 1]);

function _pbVarint(n) {
  const out = [];
  n = (typeof n === 'bigint') ? Number(n) : n;
  while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n >>>= 7; }
  out.push(n & 0x7f);
  return Buffer.from(out);
}
function _pbField(fieldNum, wireType, data) {
  const tag = _pbVarint((fieldNum << 3) | wireType);
  if (wireType === 0) return Buffer.concat([tag, _pbVarint(data)]);
  const len = _pbVarint(data.length);
  return Buffer.concat([tag, len, data]);
}
function _encodeADVDetails(regId, ts, keyIndex) {
  return Buffer.concat([
    _pbField(1, 0, regId),
    _pbField(2, 0, ts),
    _pbField(3, 0, keyIndex),
    _pbField(4, 0, 0),
    _pbField(5, 0, 0)
  ]);
}
function _encodeADVSignedIdentity(details, sigKey, acctSig, devSig) {
  return Buffer.concat([
    _pbField(1, 2, details),
    _pbField(2, 2, sigKey),
    _pbField(3, 2, acctSig),
    _pbField(4, 2, devSig)
  ]);
}

let _curve25519js = null;
function _getCurve() {
  if (!_curve25519js) _curve25519js = require('../curve');
  return _curve25519js;
}

// Build ADVSignedDeviceIdentity for our primary iOS device.
function resolveDecryptFail(mediaType, options) {
  if (mediaType === 'reaction') return 'hide';
  // Any edit bit: 1 is an edit, 7 and 8 are the two revoke forms. The reference
  // client keys off the presence of the attribute rather than its value, and so
  // does this.
  if (options && options.edit) return 'hide';
  // A vote on a poll, or anything the caller says has nothing to show.
  if (options && (options._pollType === 'vote' || options._hide)) return 'hide';
  return null;
}

// What the server and the receiver are told in the clear: a poll or a vote on
// one, an event, an answer to it or a change of it, or that it opens only once.
function metaNode(mediaType, options) {
  const attrs = mediaType === 'poll' ? { polltype: options._pollType || 'creation' }
    : mediaType === 'event' ? { event_type: options._eventType || 'creation' }
    : options._viewOnce ? { view_once: 'true' } : null;
  return attrs && new BinaryNode('meta', attrs, null);
}

function _buildOrGetAdvIdentity(store) {
  // Only ever return an identity the server actually issued.
  if (store && store.advIdentity && store.advIdentity.length > 0) {
    return store.advIdentity;
  }
  return null;
}

function makeJid(input, server) {
  server = server || 's.whatsapp.net';
  if (typeof input === 'string' && input.includes('@')) return input;
  const user = String(input).replace(/\D/g, '');
  return `${user}@${server}`;
}

// The chat a caller names. A message from a linked device arrives as
// <user>:<device>@…, and answering it is still writing to the person: the server
// takes no device in `to`, and a key that carries one matches no message.
function chatJid(input) {
  return makeJid(input).replace(/^([^:@]+):\d+@(s\.whatsapp\.net|lid)$/, '$1@$2');
}

// The contextInfo a send was given, with the people it mentions.
function contextOf(options) {
  const mentions = options.mentions;
  return mentions && mentions.length
    ? Object.assign({}, options.contextInfo, { mentionedJid: mentions.map(chatJid) }) : options.contextInfo;
}

function toSignalKey(raw) {
  if (!raw) return null;
  if (raw.length === 33 && raw[0] === 0x05) return Buffer.from(raw);
  if (raw.length === 32) return Buffer.concat([Buffer.from([0x05]), raw]);
  return Buffer.from(raw);
}

function intFromBuf(buf) {
  if (!buf) return 0;
  let v = 0;
  for (const b of buf) v = (v << 8) | b;
  return v;
}

function findChild(node, desc) {
  if (!node || !Array.isArray(node.content)) return null;
  return node.content.find(c => c && c.description === desc) || null;
}

function getContent(node) {
  if (!node) return null;
  if (Buffer.isBuffer(node.content)) return node.content;
  if (typeof node.content === 'string') return Buffer.from(node.content);
  return null;
}

// The "AD string" form of a JID — user.<agent>:<device>@server — which is what
// the participant hash is computed over.
function adString(jid) {
  const str    = String(jid);
  const at     = str.indexOf('@');
  const raw    = at >= 0 ? str.slice(0, at) : str;
  const server = at >= 0 ? str.slice(at + 1) : 's.whatsapp.net';
  const colon  = raw.indexOf(':');
  const user   = colon >= 0 ? raw.slice(0, colon) : raw;
  const device = colon >= 0 ? (parseInt(raw.slice(colon + 1), 10) || 0) : 0;
  return `${user}.0:${device}@${server}`;
}

// Participant-list hash v2: sort the AD strings, sha256 the concatenation, then
// base64 the FIRST SIX BYTES of the digest — eight characters, prefixed "2:".
function computePhash(jids) {
  const sorted = [...new Set(jids.map(adString))].sort();
  const hash   = crypto.createHash('sha256').update(sorted.join('')).digest();
  return '2:' + hash.subarray(0, 6).toString('base64').replace(/=+$/, '');
}

// ─── MessageSender ────────────────────────────────────────────────────────────

const MEMBER_LABEL_MAX = 30;

// How long the server's ack of a message is waited for, and how long a send that
// lost its connection waits for the next one.
const WEB_ACK_TIMEOUT_MS    = 75 * 1000;
const MOBILE_ACK_TIMEOUT_MS = 20 * 1000;
const RECONNECT_WAIT_MS     = 15 * 1000;

class MessageSender {
  constructor(client) {
    this._client       = client;
    this._socket       = client._socket;
    this._store        = client._store;
    this._signal       = client._signal;
    this._devMgr       = client._devMgr;
    this._mediaHosts   = [];
    this._mediaAuth    = '';
    // Mutex that serialises Signal encryption across concurrent sends.
    this._encryptMutex = new Mutex();
  }

  _newId() {
    return generateMessageId(!!this._client && this._client._mode === 'web');
  }

  // Called by Client when media connection is established
  setMediaConnection(hosts, auth, ttl, fetchDate) {
    this._mediaHosts     = hosts      || [];
    this._mediaAuth      = auth       || '';
    this._mediaConnTtl   = ttl        || 300;
    this._mediaConnFetch = fetchDate  || Date.now();
  }

  _isMediaConnExpired() {
    if (!this._mediaHosts.length || !this._mediaAuth) return true;
    const elapsed = (Date.now() - (this._mediaConnFetch || 0)) / 1000;
    return elapsed >= (this._mediaConnTtl || 300) - 10;
  }

  // ─── Text ──────────────────────────────────────────────────────────────────

  async sendText(to, text, options) {
    options = options || {};
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);

    const content = encodeText(text, contextOf(options) || null, !!options.viewOnce);
    const msgBuf  = this._once('text', encodeMessage('text', content), options);
    return this._sendMessage(toJid, msgId, msgBuf, 'text', { ...options, _viewOnce: !!options.viewOnce });
  }

  // A message that opens once. The app marks the message itself; until the
  // server turns on its switch for that alone, it is also put in the envelope
  // every client knows. The web client always uses an envelope.
  _once(kind, message, options) {
    if (!options.viewOnce) return message;
    const voice = kind === 'audio' || kind === 'text';
    if (this._client._mode !== 'mobile') return encodeViewOnce(voice ? 59 : 37, message);
    return this._client.abPropBool(AB_VIEW_ONCE_INLINE, false) ? message : encodeViewOnce(voice ? 59 : 55, message);
  }

  // ─── Image ────────────────────────────────────────────────────────────────

  async sendImage(to, imageData, options) {
    options = options || {};
    const msgId  = options.id || this._newId();
    const toJid  = chatJid(to);
    const cdn    = options._cdnForward;
    // The inline preview and the dimensions come from the same pass over the
    // source bytes. Without them WhatsApp has nothing to draw and shows the
    // grey download placeholder instead of the photo.
    let upload, meta = {};
    if (cdn) {
      upload = cdn;
    } else {
      const buf = this._toMediaBuffer(imageData);
      [upload, meta] = await Promise.all([
        this._uploadMedia('image', buf),
        imageThumbnail(buf).catch(() => ({}))
      ]);
    }
    const imgBuf = this._once('image', encodeMessage('image', encodeImageMessage({
      url:               upload.url,
      mimetype:          options.mimetype || upload.mimetype || guessMime(imageData, 'image/jpeg'),
      caption:           options.caption  || upload.caption || '',
      fileSha256:        upload.fileSha256,
      fileLength:        upload.fileLength || 0,
      height:            options.height   || upload.height || meta.height || 0,
      width:             options.width    || upload.width  || meta.width  || 0,
      mediaKey:          upload.mediaKey,
      fileEncSha256:     upload.fileEncSha256,
      directPath:        upload.directPath,
      mediaKeyTimestamp: upload.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
      // A preview would show what may be opened only once.
      jpegThumbnail:     options.viewOnce ? null : options.thumbnail || upload.jpegThumbnail || meta.thumbnail || null,
      contextInfo:       contextOf(options),
      viewOnce:          !!options.viewOnce
    })), options);
    return this._sendMessage(toJid, msgId, imgBuf, 'media',
      { ...options, _mediaSubtype: 'image', _viewOnce: !!options.viewOnce });
  }

  // ─── Interactive messages ─────────────────────────────────────────────────

  // The header of an interactive, buttons or template message: a title (and
  // subtitle) and at most one of image, video, document or location. Media is
  // uploaded like any photo, video or file. Returns the encoded parts.
  async _interactiveHeader(h, opts) {
    h = h || {};
    const media = ['image', 'video', 'document', 'location'].filter(k => h[k] != null);
    if (media.length > 1) {
      throw new Boom('a header carries only one of image, video, document or location', { statusCode: 400 });
    }
    const out = { title: h.title, subtitle: h.subtitle, jpegThumbnail: h.thumbnail || h.jpegThumbnail };
    if (h.image != null)    out.image = await this._mediaMessage('image', h.image, h);
    if (h.video != null)    out.video = await this._mediaMessage('video', h.video, h);
    if (h.document != null) out.document = await this._mediaMessage('document', h.document, h);
    if (h.location != null) {
      const l = h.location;
      out.location = encodeLocationMessage({ latitude: l.latitude, longitude: l.longitude,
        name: l.name || '', address: l.address || '', url: l.url || '',
        jpegThumbnail: l.thumbnail || l.jpegThumbnail || null });
    }
    if (opts && opts.requireMedia && !out.image && !out.video) {
      throw new Boom(opts.requireMedia, { statusCode: 400 });
    }
    return out;
  }

  // An uploaded image, video or document, encoded as the message of its kind,
  // to sit inside another message (a header).
  async _mediaMessage(kind, data, o) {
    o = o || {};
    const buf = this._toMediaBuffer(data);
    const now = Math.floor(Date.now() / 1000);
    if (kind === 'image') {
      const [up, meta] = await Promise.all([this._uploadMedia('image', buf), imageThumbnail(buf).catch(() => ({}))]);
      return encodeImageMessage({ url: up.url, mimetype: o.mimetype || up.mimetype || guessMime(data, 'image/jpeg'),
        caption: '', fileSha256: up.fileSha256, fileLength: up.fileLength || 0,
        height: up.height || meta.height || 0, width: up.width || meta.width || 0, mediaKey: up.mediaKey,
        fileEncSha256: up.fileEncSha256, directPath: up.directPath, mediaKeyTimestamp: up.mediaKeyTimestamp || now,
        jpegThumbnail: up.jpegThumbnail || meta.thumbnail || null });
    }
    if (kind === 'video') {
      const [up, meta] = await Promise.all([this._uploadMedia('video', buf),
        videoThumbnail(typeof data === 'string' ? data : buf).catch(() => ({}))]);
      return encodeVideoMessage({ url: up.url, mimetype: o.mimetype || up.mimetype || guessMime(data, 'video/mp4'),
        fileSha256: up.fileSha256, fileLength: up.fileLength || 0, seconds: up.seconds || meta.seconds || 0,
        mediaKey: up.mediaKey, caption: '', height: up.height || meta.height || 0, width: up.width || meta.width || 0,
        fileEncSha256: up.fileEncSha256, directPath: up.directPath, mediaKeyTimestamp: up.mediaKeyTimestamp || now,
        jpegThumbnail: up.jpegThumbnail || meta.thumbnail || null, streamingSidecar: up.streamingSidecar, gifPlayback: false });
    }
    if (!o.mimetype) throw new Boom('a document header needs a mimetype', { statusCode: 400 });
    const up = await this._uploadMedia('document', buf);
    const name = o.fileName || 'document';
    return encodeDocumentMessage({ url: up.url, mimetype: o.mimetype, title: name, fileSha256: up.fileSha256,
      fileLength: up.fileLength || 0, mediaKey: up.mediaKey, fileName: name, fileEncSha256: up.fileEncSha256,
      directPath: up.directPath, mediaKeyTimestamp: up.mediaKeyTimestamp || now, jpegThumbnail: up.jpegThumbnail || null });
  }

  // Send an interactive message: body text, an optional header (title,
  // subtitle and one image, video, document or location) and buttons —
  // up to 10 quick replies, or up to 3 of link / call / copy / list / location.
  // The older options (image, title, subtitle) still work.
  async sendInteractive(to, options) {
    options = options || {};
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);

    const buttons = (Array.isArray(options.buttons) ? options.buttons : []).map(toNativeFlowButton);
    checkButtons(buttons, 'sendInteractive');

    const h = Object.assign({}, options.header || {});
    if (options.image != null && h.image == null) h.image = options.image;
    if (options.title && !h.title) h.title = options.title;
    if (options.subtitle && !h.subtitle) h.subtitle = options.subtitle;
    const hasHeader = Object.keys(h).some(k => h[k] != null && h[k] !== '');

    const content = encodeInteractiveMessage({
      header:      hasHeader ? await this._interactiveHeader(h) : null,
      body:        options.body != null ? options.body : (options.text || ''),
      footer:      options.footer,
      nativeFlow:  { buttons, messageParamsJson: options.messageParamsJson },
      contextInfo: options.contextInfo
    });
    return this._sendInteractiveContent(toJid, msgId, encodeMessage('interactive', content), nativeFlowBizNode(), options);
  }

  // A list menu: a button that opens sections of rows to pick from. Sent as a
  // single_select flow by default; { legacy: true } sends the older
  // listMessage instead.
  async sendList(to, options) {
    options = options || {};
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);
    const sections = normalizeSections(options.sections);
    if (options.legacy) {
      const content = encodeListMessage({ title: options.title, body: options.body || options.text || '',
        buttonText: options.buttonText || 'Select', sections, footer: options.footer,
        contextInfo: options.contextInfo });
      return this._sendInteractiveContent(toJid, msgId, encodeMessage('list', content),
        hostedBizNode(new BinaryNode('list', { type: 'product_list', v: '2' }, null)),
        Object.assign({}, options, { _mediaSubtype: 'list' }));
    }
    const button = toNativeFlowButton({ type: 'single_select', title: options.buttonText || 'Select', sections });
    const content = encodeInteractiveMessage({
      header: options.title ? { title: options.title } : null,
      body: options.body != null ? options.body : (options.text || ''),
      footer: options.footer,
      nativeFlow: { buttons: [button] },
      contextInfo: options.contextInfo
    });
    return this._sendInteractiveContent(toJid, msgId, encodeMessage('interactive', content), nativeFlowBizNode(), options);
  }

  // A carousel: cards side by side, each with an image or video on top, its
  // own text and its own buttons.
  async sendCarousel(to, options) {
    options = options || {};
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);
    const cards = Array.isArray(options.cards) ? options.cards : [];
    if (!cards.length) throw new Boom('a carousel needs at least one card', { statusCode: 400 });
    if (cards.length > 10) throw new Boom('a carousel holds at most 10 cards', { statusCode: 400 });
    const encoded = [];
    for (const [i, card] of cards.entries()) {
      const buttons = (card.buttons || []).map(toNativeFlowButton);
      checkButtons(buttons, 'carousel card ' + (i + 1));
      const header = await this._interactiveHeader(
        Object.assign({}, card.header || {}, card.image != null ? { image: card.image } : {},
          card.video != null ? { video: card.video } : {}, card.title ? { title: card.title } : {}),
        { requireMedia: 'carousel card ' + (i + 1) + ' needs an image or a video' });
      encoded.push({ header, body: card.body, footer: card.footer, nativeFlow: { buttons } });
    }
    const content = encodeInteractiveMessage({
      body: options.body != null ? options.body : (options.text || undefined),
      footer: options.footer,
      carousel: { cards: encoded, cardType: options.cardType },
      contextInfo: options.contextInfo
    });
    return this._sendInteractiveContent(toJid, msgId, encodeMessage('interactive', content), nativeFlowBizNode(), options);
  }

  // The older buttons message: up to 3 reply buttons ({ id, text }) under a
  // text, image, video, document or location header.
  async sendButtons(to, options) {
    options = options || {};
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);
    const buttons = (Array.isArray(options.buttons) ? options.buttons : []).map(b => ({
      id: String(b.id != null ? b.id : b.text), text: String(b.text || b.id || '') }));
    if (!buttons.length) throw new Boom('sendButtons needs at least one button', { statusCode: 400 });
    if (buttons.length > 3) throw new Boom('a buttons message holds at most 3 buttons', { statusCode: 400 });
    const content = encodeButtonsMessage({
      header: options.header ? await this._interactiveHeader(options.header) : null,
      body: options.body || options.text || '', footer: options.footer, buttons,
      contextInfo: options.contextInfo
    });
    return this._sendInteractiveContent(toJid, msgId, encodeMessage('buttons', content),
      hostedBizNode(new BinaryNode('interactive', { type: 'native_flow', v: '1' }, [
        new BinaryNode('native_flow', { v: '9', name: 'mixed' }, null)])), options);
  }

  // A template message: up to 3 buttons — quick reply ({ type: 'quick_reply',
  // id, text }), link ({ type: 'url', text, url }) or call ({ type: 'call',
  // text, phoneNumber }) — under a text or media header.
  async sendTemplate(to, options) {
    options = options || {};
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);
    const buttons = (Array.isArray(options.buttons) ? options.buttons : []).map(b => {
      const type = b.type || (b.url ? 'url' : (b.phoneNumber || b.phone) ? 'call' : 'quick_reply');
      return { type, text: String(b.text || ''), url: b.url, phoneNumber: b.phoneNumber || b.phone,
        id: String(b.id != null ? b.id : (b.text || '')) };
    });
    if (!buttons.length) throw new Boom('sendTemplate needs at least one button', { statusCode: 400 });
    if (buttons.length > 3) throw new Boom('a template holds at most 3 buttons', { statusCode: 400 });
    const content = encodeTemplateMessage({
      header: options.header ? await this._interactiveHeader(options.header) : null,
      body: options.body || options.text || '', footer: options.footer, buttons,
      templateId: options.templateId, contextInfo: options.contextInfo
    });
    return this._sendInteractiveContent(toJid, msgId, encodeMessage('template', content), null, options);
  }

  // Answer a native flow (a form, a booking...) the way the app does when
  // the user submits it: { name, params | paramsJson, version, body }.
  async sendInteractiveResponse(to, options) {
    options = options || {};
    if (!options.name) throw new Boom('sendInteractiveResponse needs the flow name', { statusCode: 400 });
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);
    const content = encodeInteractiveResponseMessage({ name: options.name, params: options.params,
      paramsJson: options.paramsJson, version: options.version, body: options.body,
      contextInfo: options.contextInfo });
    return this._sendMessage(toJid, msgId, encodeMessage('interactiveResponse', content), 'text',
      Object.assign({}, options, { _mediaSubtype: 'native_flow_response',
        _encAttrs: { native_flow_name: String(options.name) } }));
  }

  // Routed as a 'text' stanza — an interactive message is a text-type message —
  // with the <biz> node (if any) ahead of the caller's own additional nodes.
  _sendInteractiveContent(toJid, msgId, msgBuf, bizNode, options) {
    const extra = normalizeAdditionalNodes(options.additionalNodes);
    const sendOpts = Object.assign({}, options, { additionalNodes: bizNode ? [bizNode].concat(extra) : extra });
    return this._sendMessage(toJid, msgId, msgBuf, 'text', sendOpts);
  }

  // ─── Video ────────────────────────────────────────────────────────────────

  async sendVideo(to, videoData, options) {
    options = options || {};
    const msgId  = options.id || this._newId();
    const toJid  = chatJid(to);
    const cdn    = options._cdnForward;
    const kind   = options.ptv ? 'ptv' : 'video';
    if (options.ptv && options.viewOnce) throw new Boom('sendVideo: a round video cannot be view once', { statusCode: 400 });
    // Same as an image, except the preview frame has to be cut by ffmpeg. When
    // ffmpeg is not installed the video still sends — it just arrives without
    // an inline preview.
    let upload, meta = {};
    if (cdn) {
      upload = cdn;
    } else {
      const buf = this._toMediaBuffer(videoData);
      [upload, meta] = await Promise.all([
        this._uploadMedia(kind, buf),
        // ffmpeg needs to seek, so hand it the path when we have one rather
        // than making it re-read a copy of the bytes.
        videoThumbnail(typeof videoData === 'string' ? videoData : buf).catch(() => ({}))
      ]);
    }
    const vidBuf = this._once('video', encodeMessage(kind, encodeVideoMessage({
      url:               upload.url,
      mimetype:          options.mimetype || upload.mimetype || guessMime(videoData, 'video/mp4'),
      fileSha256:        upload.fileSha256,
      fileLength:        upload.fileLength || 0,
      seconds:           options.seconds   || upload.seconds || meta.seconds || 0,
      mediaKey:          upload.mediaKey,
      caption:           options.ptv ? '' : options.caption || upload.caption || '',
      height:            options.height    || upload.height  || meta.height || 0,
      width:             options.width     || upload.width   || meta.width  || 0,
      fileEncSha256:     upload.fileEncSha256,
      directPath:        upload.directPath,
      mediaKeyTimestamp: upload.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
      jpegThumbnail:     options.viewOnce ? null : options.thumbnail || upload.jpegThumbnail || meta.thumbnail || null,
      streamingSidecar:  upload.streamingSidecar,
      gifPlayback:       options.gifPlayback || false,
      contextInfo:       contextOf(options),
      viewOnce:          !!options.viewOnce
    })), options);
    // A video with gifPlayback is labelled mediatype "gif", not "video".
    return this._sendMessage(toJid, msgId, vidBuf, 'media',
      { ...options, _mediaSubtype: options.ptv ? 'ptv' : options.gifPlayback ? 'gif' : 'video', _viewOnce: !!options.viewOnce });
  }

  // ─── Audio / PTT ──────────────────────────────────────────────────────────

  async sendAudio(to, audioData, options) {
    options = options || {};
    const msgId  = options.id || this._newId();
    const toJid  = chatJid(to);
    const isPtt  = !!options.ptt;
    const cdn    = options._cdnForward;
    if (options.viewOnce && !isPtt) throw new Boom('sendAudio: only a voice note (ptt) can be view once', { statusCode: 400 });
    const upload = cdn ? cdn : await this._uploadMedia(isPtt ? 'ptt' : 'audio', audioData);
    const audBuf = this._once('audio', encodeMessage('audio', encodeAudioMessage({
      url:               upload.url,
      mimetype:          options.mimetype || upload.mimetype ||
        (isPtt ? 'audio/ogg; codecs=opus' : audioMime(audioData)),
      fileSha256:        upload.fileSha256,
      fileLength:        upload.fileLength || 0,
      seconds:           options.seconds   || upload.seconds || 0,
      ptt:               isPtt,
      mediaKey:          upload.mediaKey,
      fileEncSha256:     upload.fileEncSha256,
      directPath:        upload.directPath,
      mediaKeyTimestamp: upload.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
      contextInfo:       contextOf(options),
      viewOnce:          !!options.viewOnce
    })), options);
    return this._sendMessage(toJid, msgId, audBuf, 'media',
      { ...options, _mediaSubtype: isPtt ? 'ptt' : 'audio', _viewOnce: !!options.viewOnce });
  }

  // ─── Document ─────────────────────────────────────────────────────────────

  async sendDocument(to, docData, options) {
    options = options || {};
    const msgId  = options.id || this._newId();
    const toJid  = chatJid(to);
    const cdn    = options._cdnForward;
    const upload = cdn ? cdn : await this._uploadMedia('document', docData);
    const docBuf = encodeMessage('document', encodeDocumentMessage({
      url:               upload.url,
      mimetype:          options.mimetype  || upload.mimetype ||
        guessMime(docData, guessMime(options.fileName, 'application/octet-stream')),
      title:             options.title     || upload.title    || options.fileName || upload.fileName || 'document',
      fileSha256:        upload.fileSha256,
      fileLength:        upload.fileLength || 0,
      mediaKey:          upload.mediaKey,
      fileName:          options.fileName  || upload.fileName || 'document',
      fileEncSha256:     upload.fileEncSha256,
      directPath:        upload.directPath,
      mediaKeyTimestamp: upload.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
      jpegThumbnail:     options.thumbnail || upload.jpegThumbnail || null,
      contextInfo:       contextOf(options)
    }));
    return this._sendMessage(toJid, msgId, docBuf, 'media', { ...options, _mediaSubtype: 'document' });
  }

  // ─── Sticker ──────────────────────────────────────────────────────────────

  async sendSticker(to, stickerData, options) {
    options = options || {};
    const msgId  = options.id || this._newId();
    const toJid  = chatJid(to);
    const cdn    = options._cdnForward;
    const upload = cdn ? cdn : await this._uploadMedia('sticker', stickerData);
    // A sticker that is not actually 512x512 was being described as if it were,
    // which stretches it in the bubble. The WebP header says what it really is.
    let stkSize = null;
    if (!cdn && (!options.width || !options.height)) {
      try { stkSize = probeImageSize(this._toMediaBuffer(stickerData)); } catch (_) {}
    }
    const stkBuf = encodeMessage('sticker', encodeStickerMessage({
      url:               upload.url,
      fileSha256:        upload.fileSha256,
      fileEncSha256:     upload.fileEncSha256,
      mediaKey:          upload.mediaKey,
      mimetype:          options.mimetype  || upload.mimetype || 'image/webp',
      height:            options.height    || upload.height   || (stkSize && stkSize.height) || 512,
      width:             options.width     || upload.width    || (stkSize && stkSize.width)  || 512,
      directPath:        upload.directPath,
      fileLength:        upload.fileLength || 0,
      mediaKeyTimestamp: upload.mediaKeyTimestamp || Math.floor(Date.now() / 1000),
      isAnimated:        options.isAnimated || false,
      contextInfo:       contextOf(options)
    }));
    return this._sendMessage(toJid, msgId, stkBuf, 'media', { ...options, _mediaSubtype: 'sticker' });
  }

  // ─── Sticker pack ─────────────────────────────────────────────────────────

  async sendStickerPack(to, pack, options) {
    options = options || {};
    const msgId  = options.id || this._newId();
    const toJid  = chatJid(to);
    const built  = buildStickerPack(pack, data => this._toMediaBuffer(data));
    const upload = await this._uploadMedia('sticker-pack', built.zip);
    // The picture shown in the chat. Without one the pack is sent all the same.
    const preview = await prepareProfilePicture(built.cover, { size: 252, quality: 80 }).catch(() => null);
    const thumbnail = preview && preview[0] === 0xff && preview[1] === 0xd8
      ? await this._uploadMedia('thumbnail-sticker-pack', preview, { mediaKey: upload.mediaKey }) : null;
    const message = encodeMessage('stickerPack', encodeStickerPackMessage({
      ...upload, ...built, thumbnail,
      name: pack.name.trim(), publisher: pack.publisher.trim(), description: pack.description,
      caption: options.caption, contextInfo: contextOf(options)
    }));
    return this._sendMessage(toJid, msgId, message, 'media', { ...options, _mediaSubtype: 'sticker_pack' });
  }

  // ─── Event ────────────────────────────────────────────────────────────────

  async sendEvent(to, event, options) {
    options = options || {};
    const msgId  = options.id || this._newId();
    // Answers to the event are sealed under this.
    const secret = options.messageSecret || crypto.randomBytes(32);
    const message = Buffer.concat([
      encodeMessage('event', encodeEventMessage({ ...event, contextInfo: contextOf(options) })),
      encodeMessageContextInfo({ messageSecret: secret })
    ]);
    const result = await this._sendMessage(chatJid(to), msgId, message, 'event', options);
    return Object.assign({}, result, { messageSecret: secret });
  }

  // ─── Reaction ─────────────────────────────────────────────────────────────

  async sendReaction(to, messageId, emoji, options) {
    options = options || {};
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);
    const rxBuf = encodeMessage('reaction', encodeReactionMessage({
      key:               { remoteJid: toJid, fromMe: options.fromMe || false, id: messageId,
        // In a group, whose message it is; without it nobody else's is found.
        participant: keyParticipant(toJid, options, this._client) },
      // An empty string takes our reaction back.
      text:              emoji || '',
      senderTimestampMs: Date.now()
    }));
    // Taking one back is marked the way a deletion is.
    return this._sendMessage(toJid, msgId, rxBuf, 'reaction', emoji ? options : { ...options, edit: '7' });
  }

  // Raw
  // A Message the caller encoded.

  async sendRaw(to, message, options) {
    options = options || {};
    if (!Buffer.isBuffer(message) || !message.length) {
      throw new Boom('sendRawMessage: message must be a non-empty Buffer holding an encoded Message', { statusCode: 400 });
    }
    const type = options.type || 'text';
    if (!['text', 'media', 'poll', 'reaction', 'event'].includes(type)) {
      throw new Boom('sendRawMessage: type must be text, media, poll, event or reaction', { statusCode: 400 });
    }
    if (type === 'media' && !options.mediaType) {
      throw new Boom('sendRawMessage: a media message needs opts.mediaType (image, video, audio, …)', { statusCode: 400 });
    }
    const msgId = options.id || this._newId();
    const toJid = chatJid(to);
    const send  = Object.assign({}, options);
    delete send.type; delete send.mediaType; delete send.pollType; delete send.eventType; delete send.hide;
    if (type === 'media') send._mediaSubtype = options.mediaType;
    if (type === 'poll')  send._pollType = options.pollType === 'vote' ? 'vote' : 'creation';
    if (type === 'event') send._eventType = ['response', 'edit'].includes(options.eventType) ? options.eventType : 'creation';
    if (options.hide)     send._hide = true;
    return this._sendMessage(toJid, msgId, message, type, send);
  }

  // Poll
  // Sends a PollCreationMessage (WhatsApp field 85).

  async sendPoll(to, question, options, selectableCount, opts) {
    opts = opts || {};
    const msgId  = opts.id || this._newId();
    const toJid  = chatJid(to);
    const result = encodePollCreationMessage({
      question,
      options: options || [],
      selectableOptionsCount: selectableCount != null ? selectableCount : 0,
      messageSecret: opts.messageSecret || opts.encKey || null
    });
    // The poll has to be paired with a messageContextInfo holding the secret.
    const pollBuf = Buffer.concat([
      encodeMessage('poll', result.payload),
      encodeMessageContextInfo({ messageSecret: result.messageSecret })
    ]);
    const sendResult = await this._sendMessage(toJid, msgId, pollBuf, 'poll',
      Object.assign({}, opts, { _encKey: result.messageSecret }));
    return Object.assign({}, sendResult, {
      encKey: result.messageSecret,
      messageSecret: result.messageSecret
    });
  }

  // ─── Location ─────────────────────────────────────────────────────────────
  // sendLocation(to, latitude, longitude, opts)
  // opts: { name, address, url, id, contextInfo }

  async sendLocation(to, latitude, longitude, opts) {
    opts = opts || {};
    const msgId  = opts.id || this._newId();
    const toJid  = chatJid(to);
    const locBuf = encodeMessage('location', encodeLocationMessage({
      latitude,
      longitude,
      name:    opts.name    || '',
      address: opts.address || '',
      url:     opts.url     || '',
      isLive:  opts.isLive  || false,
      accuracyInMeters: opts.accuracyInMeters,
      // A map image for the bubble. WhatsApp draws a blank grey card without
      // one, exactly as it does for a photo with no preview.
      jpegThumbnail: opts.thumbnail || opts.jpegThumbnail || null,
      contextInfo:   opts.contextInfo
    }));
    // A location is a plain message as far as the envelope is concerned.
    return this._sendMessage(toJid, msgId, locBuf, 'text', opts);
  }

  // ─── Quoted Reply ─────────────────────────────────────────────────────────
  // sendReply(to, quotedMsgId, senderJid, text, opts)
  // quotedMsgId — ID of the message being quoted
  // senderJid   — JID of who sent the quoted message (= to for DMs, member JID for groups)

  // opts.quoted — what it said: the received message, its decoded form, its text
  //               or an encoded Message; one of ours is found by its id

  async sendReply(to, quotedMsgId, senderJid, text, opts) {
    opts = opts || {};
    const chat   = chatJid(to);
    const sent   = this._client._sentMsgCache && this._client._sentMsgCache.get(String(quotedMsgId));
    const quoted = encodeQuoted(opts.quoted || (sent && sent.plaintext));
    const contextInfo = Object.assign({
      quotedMessageId: quotedMsgId,
      participant:     memberAddress(chat, chatJid(senderJid || to), this._client),
      remoteJid:       chat
    }, quoted ? { quotedMessage: quoted } : {}, opts.contextInfo || {});
    return this.sendText(to, text, Object.assign({}, opts, { contextInfo }));
  }

  // ─── Contact (vCard) ──────────────────────────────────────────────────────
  // sendContact(to, displayName, vcard, opts)
  // vcard — full vCard v3 string

  async sendContact(to, displayName, vcard, opts) {
    opts = opts || {};
    const msgId  = opts.id || this._newId();
    const toJid  = chatJid(to);
    const conBuf = encodeMessage('contact', encodeContactMessage({
      displayName, vcard, contextInfo: opts.contextInfo
    }));
    // getMediaTypeFromMessage answers "vcard" for a ContactMessage, which makes
    // getTypeFromMessage answer "media" — so the envelope is a media stanza and
    // the enc nodes carry mediatype="vcard".
    return this._sendMessage(toJid, msgId, conBuf, 'media',
      Object.assign({}, opts, { _mediaSubtype: 'vcard' }));
  }

  // ─── Group invite ─────────────────────────────────────────────────────────
  // sendGroupInvite(to, groupJid, inviteCode, inviteExpiration, opts)

  async sendGroupInvite(to, groupJid, inviteCode, inviteExpiration, opts) {
    opts = opts || {};
    const msgId  = opts.id || this._newId();
    const toJid  = chatJid(to);
    const invBuf = encodeMessage('groupInvite', encodeGroupInviteMessage({
      groupJid:         makeJid(groupJid),
      inviteCode,
      inviteExpiration: inviteExpiration || 0,
      groupName:        opts.groupName || '',
      caption:          opts.caption   || '',
      jpegThumbnail:    opts.jpegThumbnail || opts.thumbnail || null,
      groupType:        opts.isCommunity ? GROUP_INVITE_TYPE_PARENT
                                         : GROUP_INVITE_TYPE_DEFAULT,
      contextInfo:      opts.contextInfo
    }));
    // No media travels with it and it is not a reaction or a poll, so as far as
    // the envelope is concerned this is an ordinary message.
    return this._sendMessage(toJid, msgId, invBuf, 'text', opts);
  }

  // Forward decoded message
  // Forwards a received message to a new recipient without re-uploading media.

  async forwardDecodedMessage(to, msg, opts) {
    opts = opts || {};
    const d    = (msg && msg.decoded) ? msg.decoded : msg;
    if (!d || !d.type) throw new Boom('forwardDecodedMessage: msg.decoded is required', { statusCode: 400 });
    const ctx  = Object.assign({ forwardingScore: 1, isForwarded: true }, opts.contextInfo || {});
    const o    = Object.assign({}, opts, { contextInfo: ctx });
    switch (d.type) {
      case 'text':
        return this.sendText(to, d.text || '', o);

      case 'image':
        if (!d.url && !d.directPath) throw new Boom('forwardDecodedMessage: image has no CDN data', { statusCode: 400 });
        return this.sendImage(to, null, Object.assign({}, o, {
          _cdnForward: {
            url: d.url, directPath: d.directPath, mediaKey: d.mediaKey,
            fileSha256: d.fileSha256, fileEncSha256: d.fileEncSha256,
            fileLength: d.fileLength || 0, height: d.height || 0, width: d.width || 0,
            mimetype: d.mimetype || 'image/jpeg', caption: d.caption || '',
            // Carry the sender's preview across: a forward re-uses their upload,
            // so there are no bytes here to build a new one from.
            jpegThumbnail: d.jpegThumbnail || null
          }
        }));

      case 'video':
        if (!d.url && !d.directPath) throw new Boom('forwardDecodedMessage: video has no CDN data', { statusCode: 400 });
        return this.sendVideo(to, null, Object.assign({}, o, {
          _cdnForward: {
            url: d.url, directPath: d.directPath, mediaKey: d.mediaKey,
            fileSha256: d.fileSha256, fileEncSha256: d.fileEncSha256,
            fileLength: d.fileLength || 0, mimetype: d.mimetype || 'video/mp4',
            caption: d.caption || '', seconds: d.seconds || 0,
            height: d.height || 0, width: d.width || 0,
            jpegThumbnail: d.jpegThumbnail || null
          }
        }));

      case 'audio':
      case 'voice':
        if (!d.url && !d.directPath) throw new Boom('forwardDecodedMessage: audio has no CDN data', { statusCode: 400 });
        return this.sendAudio(to, null, Object.assign({}, o, {
          ptt: d.type === 'voice',
          _cdnForward: {
            url: d.url, directPath: d.directPath, mediaKey: d.mediaKey,
            fileSha256: d.fileSha256, fileEncSha256: d.fileEncSha256,
            fileLength: d.fileLength || 0, mimetype: d.mimetype || 'audio/ogg; codecs=opus',
            seconds: d.seconds || 0
          }
        }));

      case 'document':
        if (!d.url && !d.directPath) throw new Boom('forwardDecodedMessage: document has no CDN data', { statusCode: 400 });
        return this.sendDocument(to, null, Object.assign({}, o, {
          fileName: d.fileName || 'file',
          _cdnForward: {
            url: d.url, directPath: d.directPath, mediaKey: d.mediaKey,
            fileSha256: d.fileSha256, fileEncSha256: d.fileEncSha256,
            fileLength: d.fileLength || 0, mimetype: d.mimetype || 'application/octet-stream',
            title: d.title || d.fileName || 'file', fileName: d.fileName || 'file',
            jpegThumbnail: d.jpegThumbnail || null
          }
        }));

      case 'sticker':
        if (!d.url && !d.directPath) throw new Boom('forwardDecodedMessage: sticker has no CDN data', { statusCode: 400 });
        return this.sendSticker(to, null, Object.assign({}, o, {
          _cdnForward: {
            url: d.url, directPath: d.directPath, mediaKey: d.mediaKey,
            fileSha256: d.fileSha256, fileEncSha256: d.fileEncSha256,
            fileLength: d.fileLength || 0, mimetype: d.mimetype || 'image/webp',
            height: d.height || 512, width: d.width || 512
          }
        }));

      default:
        return this.sendText(to, '[forwarded ' + d.type + ' message]', o);
    }
  }

  // ─── Core dispatch ────────────────────────────────────────────────────────

  // Every message send comes through here once.
  async _sendMessage(toJid, msgId, plaintext, mediaType, options) {
    options = options || {};
    // Checked before anything goes out, so a bad node fails the call cleanly.
    if (options.additionalNodes !== undefined && options.additionalNodes !== null) {
      options = Object.assign({}, options,
        { additionalNodes: normalizeAdditionalNodes(options.additionalNodes) });
    }
    const capture = !options._noRecord && this._client._messageStore ? {} : null;
    if (capture) options = Object.assign({}, options, { _capture: capture });
    let result;
    try {
      result = await this._routeMessage(toJid, msgId, plaintext, mediaType, options);
    } catch (err) {
      if (capture) this._client._captureRejected(capture);
      throw err;
    }
    if (capture) this._client._captureSent(capture, result);
    return result;
  }

  // The secret our own message carries: a vote, a comment, an edit or a Meta AI
  // reply to it is sealed under that.
  _keepSentSecret(toJid, msgId, plaintext, options) {
    const client = this._client;
    if (options.category === 'peer' || typeof client._rememberMessageSecret !== 'function') return;
    const { messageSecret } = Buffer.isBuffer(plaintext) ? inspectMessage(plaintext) : {};
    if (messageSecret && messageSecret.length) {
      client._rememberMessageSecret(toJid, client._ownBareJid(), msgId, messageSecret);
    }
  }

  // The capture a direct _sendDMMessage / _sendGroupMessage call records into,
  // after it has put the message secret on: the one _sendMessage made, unless
  // this send is not to be recorded.
  _captureOutgoing(toJid, msgId, plaintext, options) {
    const capture = options._capture;
    if (!capture || options._noRecord) return null;
    this._client._captureOutgoing(capture, toJid, msgId, plaintext, options.edit);
    return capture;
  }

  async _routeMessage(toJid, msgId, plaintext, mediaType, options) {
    // status@broadcast is neither a group JID nor a user JID; nor is a list.
    if (isGroupJid(toJid) || isStatusBroadcast(toJid) || isBroadcastList(toJid)) {
      try {
        return await this._sendGroupMessage(toJid, msgId, plaintext, mediaType, options);
      } catch (err) {
        // Error 421 = phash mismatch — server's participant list differs from ours.
        // Refresh group metadata from server, flush device cache, retry once.
        if (err && /\b421\b/.test(err.message)) {
          if (typeof this._client.refreshGroupMembers === 'function') {
            try { await this._client.refreshGroupMembers(toJid); } catch (_) {}
          }
          const members = this._client._getGroupMembers
            ? this._client._getGroupMembers(toJid)
            : [];
          this._devMgr.clearCache(members.map(phoneFromJid));
          return this._sendGroupMessage(toJid, msgId, plaintext, mediaType, options);
        }
        // Error 479 = stale/dead Signal session — clear all sessions for every
        // group member, flush device cache, rebuild from fresh bundles, retry once.
        if (err && /\b479\b/.test(err.message) && !options._479retry) {
          _whaDbg('[DBG] 479_GROUP clearing sessions for group ' + toJid);
          const members = this._client._getGroupMembers
            ? this._client._getGroupMembers(toJid) : [];
          for (const memberJid of members) {
            await this._clearSignalSessionsForJid(memberJid).catch(() => {});
          }
          // The sessions the SenderKey distribution rode in on are gone, so the
          // record of who already holds our key is meaningless — every member
          // needs a fresh distribution on the retry.
          if (this._signal && this._signal.senderKeyStore) {
            this._signal.senderKeyStore.invalidateSKDM(toJid);
          }
          // A new id for the same reason the DM path uses one: the server has
          // already acked the original, and re-using it makes it drop the
          // connection.
          return this._sendGroupMessage(toJid, this._newId(), plaintext, mediaType,
            Object.assign({}, options, { _479retry: true }));
        }
        // No session could be built for a single member — usually a prekey IQ
        // that timed out, leaving the device list cached with nothing behind
        // it.
        if (err && /NO_OPEN_SESSION/.test(err.message) && !options._noSessionRetry) {
          _whaDbg('[DBG] NO_OPEN_SESSION group ' + toJid + ' — forcing fresh pkmsg\n');
          await this._forceSessionRebuild(
            (this._client._getGroupMembers ? this._client._getGroupMembers(toJid) : [])
          );
          if (this._signal && this._signal.senderKeyStore) {
            this._signal.senderKeyStore.invalidateSKDM(toJid);
          }
          return this._sendGroupMessage(toJid, msgId, plaintext, mediaType,
            Object.assign({}, options, { _noSessionRetry: true }));
        }
        throw err;
      }
    }
    ({ toJid, options } = await this._resolveDmTarget(toJid, options));
    try {
      return await this._sendDMMessage(toJid, msgId, plaintext, mediaType, options);
    } catch (err) {
      // Same phash-mismatch retry for 1-to-1 messages. A LID recipient's device
      // list is cached under the "lid:" key, not the bare user.
      if (err && /\b421\b/.test(err.message)) {
        this._devMgr.clearCache([
          toJid.endsWith('@lid') ? 'lid:' + phoneFromJid(toJid) : phoneFromJid(toJid)
        ]);
        return this._sendDMMessage(toJid, msgId, plaintext, mediaType, options);
      }
      // ── Error 479: stale / dead Signal session
      // ──────────────────────────────── The server rejected the ciphertext
      // because it was encrypted with a Signal session key the server no longer
      // recognises (recipient re-installed WA, changed device, or their prekey
      // was exhausted / revoked).
      if (err && /\b479\b/.test(err.message) && !options._479retry) {
        await this._clearSignalSessionsForJid(toJid);
        // CRITICAL: generate a NEW msgId — the server already ACK'd (with error=479)
        // the original ID and will close the connection if we re-send the same ID.
        const retryMsgId = this._newId();
        _whaDbg('[DBG] 479_RETRY new msgId=' + retryMsgId);
        const again  = Object.assign({}, options, { _479retry: true });
        const client = this._client;
        try {
          return await this._sendDMMessage(toJid, retryMsgId, plaintext, mediaType, again);
        } catch (err2) {
          // Refused over a fresh session too: a phone tries once more without its
          // cstoken, and if that gets it through, sends no more of them.
          if (client._mode !== 'mobile' || !/\b479\b/.test(err2 && err2.message) ||
              client._tcTokenFor(toJid) || !client._csTokenFor(toJid)) throw err2;
          client._csTokenRefused = true;
          try {
            return await this._sendDMMessage(toJid, this._newId(), plaintext, mediaType, again);
          } catch (err3) {
            client._csTokenRefused = false;
            throw err3;
          }
        }
      }
      // ── No session at all
      // ──────────────────────────────────────────────────── Nothing could be
      // encrypted for any device, so there is no ciphertext to send.
      if (err && /NO_OPEN_SESSION/.test(err.message) && !options._noSessionRetry) {
        _whaDbg('[DBG] NO_OPEN_SESSION dm ' + toJid + ' — forcing fresh pkmsg\n');
        await this._forceSessionRebuild([toJid]);
        return this._sendDMMessage(toJid, this._newId(), plaintext, mediaType,
          Object.assign({}, options, { _noSessionRetry: true }));
      }
      // ─────────────────────────────────────────────────────────────────────────
      throw err;
    }
  }

  // A direct message goes out on the recipient's LID, never on the phone
  // number, on a primary and a companion alike: a phone-addressed
  // destination is swapped for its LID (from the mapping we hold, or from
  // usync when we hold none) and the phone number rides along as
  // peer_recipient_pn. Devices, prekeys and sessions are then all
  // LID-addressed. A LID destination carries its phone number the same way
  // when we know it. Peer messages to our own devices stay as addressed.
  async _resolveDmTarget(toJid, options) {
    const client = this._client;
    if (options.category === 'peer' || options._peerRecipientPn) {
      return { toJid, options };
    }

    if (toJid.endsWith('@lid')) {
      const lidUser = phoneFromJid(toJid);
      const pn = client._lidToPn && client._lidToPn.get(lidUser);
      return pn
        ? { toJid, options: Object.assign({}, options, { _peerRecipientPn: `${pn}@s.whatsapp.net` }) }
        : { toJid, options };
    }
    if (!toJid.endsWith('@s.whatsapp.net') || !client._myLid) return { toJid, options };

    const pn  = phoneFromJid(toJid);
    let lid   = this._lidForPhone(pn);
    if (!lid) {
      _whaDbg('[DBG] DM_LID_LOOKUP ' + pn + ' — no mapping held, asking usync');
      try { await this._devMgr._doUsyncIq([pn]); } catch (err) {
        _whaDbg('[DBG] DM_LID_LOOKUP usync failed: ' + (err && err.message));
      }
      lid = this._lidForPhone(pn);
    }
    if (!lid) {
      _whaDbg('[DBG] DM_LID_LOOKUP no LID for ' + pn + ' — sending on the phone number');
      return { toJid, options };
    }

    const lidJid = `${lid}@lid`;
    _whaDbg('[DBG] DM_TO_LID ' + toJid + ' → ' + lidJid);
    return {
      toJid:   lidJid,
      options: Object.assign({}, options, { _peerRecipientPn: `${pn}@s.whatsapp.net` })
    };
  }

  // The LID user for a phone number, from memory or from the mapping kept on disk.
  _lidForPhone(pn) {
    const client = this._client;
    const held = client._pnToLid && client._pnToLid.get(pn);
    if (held) return String(held);
    const store  = this._signal && this._signal.store;
    const mapped = store && typeof store.getLidMappings === 'function'
      ? (store.getLidMappings() || {})[pn] : null;
    if (!mapped) return null;
    const lid = String(mapped);
    if (typeof client._pairLidPn === 'function') client._pairLidPn(lid, pn);
    return lid;
  }

  // Encrypt for a device list, closing any gap before it reaches the wire
  // Every JID handed in becomes a <to><enc> entry, and a stanza whose
  // participants do not cover the device list the server holds for those users
  // is nacked with ack 479.
  async _encryptForDevices(jids, plaintext) {
    if (!jids || jids.length === 0) return [];

    const first = await this._signal.bulkEncryptForDevicesDetailed(jids, plaintext);
    if (first.failed.length === 0) return first.encrypted;

    _whaDbg('[DBG] ENCRYPT_GAP ' +
      first.failed.map(f => f.jid + ' (' + f.reason + ')').join(', ') +
      ' — rebuilding sessions');

    const repaired = await this._devMgr
      .rebuildSessionsForJids(first.failed.map(f => f.jid), this._signal)
      .catch(err => {
        _whaDbg('[DBG] ENCRYPT_GAP_REBUILD_ERR ' + (err && err.message));
        return [];
      });
    if (repaired.length === 0) return first.encrypted;

    const second = await this._signal.bulkEncryptForDevicesDetailed(repaired, plaintext);
    if (second.failed.length > 0) {
      _whaDbg('[DBG] ENCRYPT_GAP_UNRESOLVED ' +
        second.failed.map(f => f.jid).join(', '));
    }
    return [...first.encrypted, ...second.encrypted];
  }

  // Drop every cached device list and Signal session for these JIDs so the next
  // send is forced to re-query devices, re-fetch prekey bundles and open new
  // pkmsg sessions from scratch.
  async _forceSessionRebuild(jids) {
    const phones = [...new Set((jids || []).map(phoneFromJid).filter(Boolean))];
    for (const phone of phones) {
      await this._clearSignalSessionsForRecipient(phone).catch(() => {});
    }
    if (this._devMgr && phones.length) {
      this._devMgr.clearCache(phones);
      // LID device lists are cached under a separate key.
      if (typeof this._devMgr._dcDel === 'function') {
        this._devMgr._dcDel(phones.map(p => 'lid:' + p));
      }
    }
    _whaDbg('[DBG] FORCE_SESSION_REBUILD purged ' + phones.join(', ') + '\n');
  }

  // Clear all Signal sessions for a phone-number recipient
  // Called on error 479 (stale session).
  async _clearSignalSessionsForRecipient(phone) {
    _whaDbg('[DBG] 479_RECOVERY phone=' + phone + ' — clearing sessions + device cache');
    const signal  = this._signal;
    const devMgr  = this._devMgr;
    const client  = this._client;

    // ── 1. Get all known device JIDs for this phone (from cache) ──────────────
    const devJids = devMgr._jidsFromCache([phone]);
    for (const jid of devJids) {
      try {
        await signal.deleteSession(jid);
        _whaDbg('[DBG] 479_DEL_SESSION jid=' + jid);
      } catch (_) {}
    }

    // ── 2. Clear LID session if we have a LID mapping for this phone ──────────
    // NOTE: LID JIDs use @lid server, NOT @s.whatsapp.net. Cannot use
    // _jidsFromCache() (it hard-codes @s.whatsapp.net) — build JIDs manually.
    const lidUser = client._pnToLid && client._pnToLid.get(phone);
    if (lidUser) {
      // Get all device IDs for this LID from cache (or assume device 0 primary)
      const lidDeviceIds = (devMgr._dcGet && devMgr._dcGet('lid:' + lidUser)) || [0];
      for (const devId of lidDeviceIds) {
        const jid = (devId === 0) ? `${lidUser}@lid` : `${lidUser}:${devId}@lid`;
        try {
          await signal.deleteSession(jid);
          _whaDbg('[DBG] 479_DEL_LID_SESSION jid=' + jid);
        } catch (_) {}
      }
      // Always delete the bare primary JID too (in case it was stored without device suffix)
      try { await signal.deleteSession(`${lidUser}@lid`); } catch (_) {}
      // Flush LID device-ID cache so next send re-runs usync for LID
      devMgr.clearCache(['lid:' + lidUser]);
    }

    // ── 3. Flush phone device cache → usync re-runs on next send ──────────────
    devMgr.clearCache([phone]);
    _whaDbg('[DBG] 479_CACHE_FLUSHED phone=' + phone);
  }

  // Clear Signal sessions for a JID in whichever family it is written in
  // _clearSignalSessionsForRecipient takes a phone number.
  async _clearSignalSessionsForJid(jid) {
    const str = String(jid);
    if (!str.endsWith('@lid')) {
      return this._clearSignalSessionsForRecipient(phoneFromJid(str));
    }

    const lidUser = phoneFromJid(str);
    const devIds  = (this._devMgr._dcGet && this._devMgr._dcGet('lid:' + lidUser)) || [0];
    for (const devId of devIds) {
      const devJid = (devId === 0) ? `${lidUser}@lid` : `${lidUser}:${devId}@lid`;
      try {
        await this._signal.deleteSession(devJid);
        _whaDbg('[DBG] 479_DEL_LID_SESSION jid=' + devJid);
      } catch (_) {}
    }
    try { await this._signal.deleteSession(`${lidUser}@lid`); } catch (_) {}
    this._devMgr.clearCache(['lid:' + lidUser]);

    // A LID member we also know by phone has phone-addressed sessions cached
    // under that number too; clear both so the retry cannot pick up a stale one.
    const pn = this._client._lidToPn && this._client._lidToPn.get(lidUser);
    if (pn) await this._clearSignalSessionsForRecipient(pn);
  }

  // ─── 1-to-1 multi-device fanout ───────────────────────────────────────────

  async _sendDMMessage(toJid, msgId, plaintext, mediaType, options) {
    options = options || {};
    const recipientPhone = phoneFromJid(toJid);
    const ownPhone       = String(this._store.phoneNumber);
    const ownMainJid     = `${ownPhone}@s.whatsapp.net`;

    // Stamp the message secret the native client puts on every reportable
    // message, before the plaintext is wrapped in a DeviceSentMessage, cached
    // for retries, or encrypted.
    plaintext = ensureMessageSecret(plaintext);
    this._keepSentSecret(toJid, msgId, plaintext, options);
    // Recorded as it will be sent, before anything can go out.
    const capture        = this._captureOutgoing(toJid, msgId, plaintext, options);
    const mediaSubtype   = options._mediaSubtype || null;
    const decryptFail    = resolveDecryptFail(mediaType, options);

    // For primary iOS devices (registered via SMS), advIdentity is never set
    // because the server only sends device-identity for linked secondary
    // devices.
    const allowPkmsg = true;

    // ── Addressing family
    // ───────────────────────────────────────────────────── The whole address
    // family comes from the JID the caller passed, and the two are never
    // converted between:
    const isLidTarget  = toJid.endsWith('@lid');
    const routingToJid = toJid;
    const ownLidUser   = this._client._myLid ? phoneFromJid(this._client._myLid) : null;

    if (isLidTarget && !ownLidUser) {
      throw new Boom(
        'Cannot send to ' + toJid + ': the recipient is LID-addressed but our own LID ' +
        'is unknown (the server did not supply lid= on <success>). Reconnect so the ' +
        'LID is re-issued.', { statusCode: 428 }
      );
    }

    // Enumerate the recipient's devices and our own in parallel, both in the
    // address family the destination JID dictates.
    let otherJids, ownLinkedJids, ownPrimaryJid;
    if (isLidTarget) {
      const lidUser = phoneFromJid(toJid);
      const [lidDevices, ownLidDevices] = await Promise.all([
        this._devMgr.bulkEnsureSessionsForLid(lidUser, this._signal, allowPkmsg, /* skipUsync */ true),
        this._devMgr.ensureOwnLidDeviceSessions(ownLidUser, ownPhone, this._signal, allowPkmsg)
      ]);
      otherJids     = lidDevices.length > 0 ? lidDevices : [toJid];
      ownLinkedJids = ownLidDevices;
      ownPrimaryJid = this._client._ownDeviceLidJid() || `${ownLidUser}@lid`;
    } else {
      const [pnDevices, ownDevices] = await Promise.all([
        this._devMgr.bulkEnsureSessions([recipientPhone], this._signal, allowPkmsg),
        this._devMgr.ensureOwnDeviceSessions(ownPhone, this._signal, allowPkmsg)
      ]);
      otherJids     = pnDevices.length > 0 ? pnDevices : [toJid];
      // Every own device except the one doing the sending.
      ownLinkedJids = ownDevices;
      ownPrimaryJid = this._client._ownDeviceJid();
    }

    // The device doing the sending is never one of its own recipients.
    const ownPrimaryAddr = adString(ownPrimaryJid);
    otherJids     = otherJids.filter(j => adString(j) !== ownPrimaryAddr);
    ownLinkedJids = ownLinkedJids.filter(j => adString(j) !== ownPrimaryAddr);

    // A device appears in <participants> exactly once. Writing to our own chat
    // makes both lists resolve to the same devices; they belong to the own-device
    // list, which sends them the DeviceSentMessage rather than the bare message.
    const ownLinkedAddrs = new Set(ownLinkedJids.map(adString));
    otherJids = otherJids.filter(j => !ownLinkedAddrs.has(adString(j)));

    _whaDbg('[DBG] DM_ROUTE to=' + toJid + ' family=' + (isLidTarget ? 'LID' : 'PN') +
      ' devices=[' + otherJids.join(',') + ']' +
      ' ownLinked=[' + ownLinkedJids.join(',') + ']');
    // ─────────────────────────────────────────────────────────────────────────

    // The hash covers every device the server enumerates for this pair of
    // users, our own primary included — the sending device is skipped only when
    // it comes to encrypting.
    const phash = computePhash([...otherJids, ownPrimaryJid, ...ownLinkedJids,
      ...(isLidTarget ? this._listedDevices([phoneFromJid(toJid), ownLidUser], [])
        : this._listedDevices([], [recipientPhone, ownPhone]))]);

    const dsmBuf = ownLinkedJids.length > 0
      ? encodeDeviceSentMessage(toJid, plaintext)
      : null;

    // Acquire mutex before touching Signal sessions — concurrent sends on the
    // same session corrupt the ratchet chain and produce undecryptable messages.
    const [otherEncrypted, ownEncrypted] = await this._encryptMutex.runExclusive(async () => {
      const other = await this._encryptForDevices(otherJids, plaintext);
      const own   = ownLinkedJids.length > 0
        ? await this._encryptForDevices(ownLinkedJids, dsmBuf)
        : [];
      return [other, own];
    });

    const encryptedList = [...otherEncrypted, ...ownEncrypted];

    // Encode the routing JID as a binary JID object (JID_PAIR for @lid / @s.whatsapp.net).
    // Raw UTF-8 strings are not recognised by the server for LID recipients, causing
    // the message to be accepted (server ACK) but never delivered to the device.
    const stanzaAttrs = { to: jidStrToObj(routingToJid), id: msgId, type: mediaType, t: String(msNow()) };
    if (options.edit) stanzaAttrs.edit = String(options.edit);
    if (options._peerRecipientPn) stanzaAttrs.peer_recipient_pn = jidStrToObj(options._peerRecipientPn);
    // A peer message — one this account sends to its own other devices, like a
    // peer-data-operation request. Without category="peer" the server treats it
    // as an ordinary chat message to yourself and it never reaches the phone.
    if (options.category)     stanzaAttrs.category      = String(options.category);
    if (options.pushPriority) stanzaAttrs.push_priority = String(options.pushPriority);

    const hasPkmsg   = encryptedList.some(e => e.type === 'pkmsg');
    const store      = this._client._store;
    const advBytes   = hasPkmsg ? _buildOrGetAdvIdentity(store) : null;
    const devIdNodes = advBytes ? [new BinaryNode('device-identity', {}, advBytes)] : [];

    let msgContent;
    if (encryptedList.length === 0) {
      throw new Boom('NO_OPEN_SESSION: no encrypted recipients — need a fresh pkmsg to establish session', { statusCode: 404 });
    } else {
      // Always use <participants><to jid=...><enc> structure — required by MD protocol.
      // Old iOS non-MD used direct <enc> in <message>, but the WhatsApp server now
      // enforces the MD participants wrapper even for single-device sends.
      const participantsNode = DeviceManager.buildParticipantsNode(
        encryptedList, mediaSubtype, decryptFail, options._encAttrs);
      msgContent = [...devIdNodes, participantsNode];
    }

    // ─── Reporting token ─────────────────────────────────────────────────────
    // Rides on any message carrying a message secret, so a recipient can report
    // it and have the server verify the reported text is what was actually
    // sent.
    const ownReportingJid = isLidTarget ? `${ownLidUser}@lid` : ownMainJid;
    const reportingNode = buildReportingNode({
      plaintext, msgId, remoteJid: routingToJid, senderJid: ownReportingJid, BinaryNode
    });
    if (reportingNode) {
      msgContent.push(reportingNode);
      _whaDbg('[DBG] REPORTING_TOKEN attached to=' + routingToJid + ' id=' + msgId);
    }

    // ─── tcToken (error 463 / reachout timelock defense) ─────────────────────
    // WhatsApp counts every DM without a <tctoken> node as a "reaching out"
    // event.
    const tcStore = this._client._tcTokenStore;
    // Keyed by the contact's LID, which is where a token they issued us was
    // filed when it arrived. Looking it up by the phone JID — which is what
    // this did — never found one, so nothing was ever attached.
    const tcJid   = this._client._resolveTcTokenJid(routingToJid);

    // A peer message to our own devices is not a chat action: no token rides
    // on it and nothing is issued for it. Every other direct message —
    // protocol messages (revoke, edit, timer) included — carries the token
    // the contact issued us when we hold a live one, a cstoken otherwise,
    // and renews ours after it is sent.
    const isPeerMsg = !!(options && options.category === 'peer');

    // The token the contact issued us. Nothing is fetched or waited for here:
    // without one the message carries a cstoken, and ours is issued to them
    // in the background once it has gone out.
    let tcTokenAttached = false;
    if (tcStore && !isPeerMsg) {
      const tcEntry = tcStore.get(tcJid);
      if (tcEntry && tcEntry.token && tcEntry.token.length && !tcTokenExpired(tcEntry.timestamp)) {
        msgContent.push(new BinaryNode('tctoken', {}, tcEntry.token));
        tcTokenAttached = true;
        _whaDbg('[DBG] TCTOKEN_ATTACH jid=' + tcJid);
      }
    }

    // cstoken — the fallback the genuine client attaches when it has no
    // trusted-contact token.
    if (!tcTokenAttached && !isPeerMsg) {
      const cs = this._client._csTokenFor(routingToJid);
      if (cs && cs.length) {
        msgContent.push(new BinaryNode('cstoken', {}, cs));
        _whaDbg('[DBG] CSTOKEN_ATTACH jid=' + tcJid);
      }
    }
    // ─────────────────────────────────────────────────────────────────────────

    // Extra children a caller needs on the stanza — the <meta appdata> a
    // peer-data-operation request carries, for instance.
    for (const extra of normalizeAdditionalNodes(options.additionalNodes)) {
      msgContent.push(extra);
    }

    const meta = metaNode(mediaType, options);
    if (meta) msgContent.push(meta);
    const msgNode = new BinaryNode('message', stanzaAttrs, msgContent);

    // Debug: log outgoing stanza details
    _whaDbg('[DBG] DM_SEND to=' + toJid +
      ' otherJids=[' + otherJids.join(',') + ']' +
      ' ownLinked=[' + ownLinkedJids.join(',') + ']' +
      ' encrypted=' + encryptedList.length +
      ' hasPkmsg=' + hasPkmsg +
      ' hasAdv=' + !!(advBytes));
    if (encryptedList.length > 0) {
      _whaDbg('[DBG] DM_PARTICIPANTS ' +
        encryptedList.map(e => e.jid + '(' + e.type + ')').join(', '));
    }

    // Cache plaintext so Client can re-send with fresh session on recipient retry
    this._client._cacheSentMessage({
      plaintext, toJid, msgId, mediaType, options, recipientPhone,
      retryDepth: options._retryDepth || 0
    });

    const dispatchResult = await this._dispatchAndAck(msgNode, msgId, false, capture);

    // The server echoes its own participant hash on the ack. A difference means
    // its device list for this chat is not the one we just fanned out to, so the
    // cached list is stale — drop it and let the next send re-run usync.
    if (dispatchResult && dispatchResult.phash && dispatchResult.phash !== phash) {
      _whaDbg('[DBG] PHASH_MISMATCH ours=' + phash + ' server=' + dispatchResult.phash +
        ' to=' + toJid + ' — flushing device cache');
      if (isLidTarget) {
        this._devMgr.clearCache(['lid:' + phoneFromJid(toJid)]);
      } else {
        this._devMgr.clearCache([recipientPhone]);
      }
    }

    // ─── Fire-and-forget: issue our privacy token ────────────────────────────
    // Once the message is out, our token goes to the contact when none has
    // been issued yet or the 7-day bucket has rolled over since the last one.
    // The answer carries no token for us; only the issuance is recorded.
    if (tcStore && isRegularTcTokenUser(tcJid) && !isPeerMsg &&
        tcStore.shouldIssue(tcJid) &&
        !this._client._inFlightTcTokenIssuance.has(tcJid)) {
      this._client._inFlightTcTokenIssuance.add(tcJid);
      const issueTs  = Math.floor(Date.now() / 1000);
      const issueJid = this._client._resolveTcTokenIssuanceJid(routingToJid);
      this._client._issuePrivacyTokens(issueJid, issueTs)
        .then(result => {
          if (result && !(result.attrs && result.attrs.type === 'error')) {
            tcStore.setSenderTimestamp(tcJid, issueTs);
            _whaDbg('[DBG] TCTOKEN_ISSUED jid=' + tcJid + ' ts=' + issueTs);
          }
        })
        .catch(() => {})
        .finally(() => this._client._inFlightTcTokenIssuance.delete(tcJid));
    }
    // ─────────────────────────────────────────────────────────────────────────

    return dispatchResult;
  }

  // A device with no session is not written to, but the server counts it in its
  // hash all the same. A companion counts it too.
  _listedDevices(lidUsers, phones) {
    return this._client._mode === 'web' && typeof this._devMgr.listedDevices === 'function'
      ? this._devMgr.listedDevices(lidUsers, phones) : [];
  }

  // The devices of a group's LID members. A companion asks about all of them in
  // one query.
  async _ensureLidMembers(lidUsers) {
    if (lidUsers.length === 0) return [];
    if (this._client._mode === 'web' && typeof this._devMgr.bulkEnsureSessionsForLids === 'function') {
      return this._devMgr.bulkEnsureSessionsForLids(lidUsers, this._signal);
    }
    const lists = await Promise.all(lidUsers.map(u =>
      this._devMgr.bulkEnsureSessionsForLid(u, this._signal).catch(() => [])));
    return lists.flat();
  }

  // ─── Group SenderKey fanout ────────────────────────────────────────────────

  async _sendGroupMessage(groupJid, msgId, plaintext, mediaType, options) {
    options = options || {};
    const ownPhone     = String(this._store.phoneNumber);
    const ownJid       = `${ownPhone}@s.whatsapp.net`;
    const mediaSubtype = options._mediaSubtype || null;
    const decryptFail  = resolveDecryptFail(mediaType, options);

    // Same message secret the native client stamps on reportable group
    // messages, before the plaintext is cached or encrypted.
    plaintext = ensureMessageSecret(plaintext);
    this._keepSentSecret(groupJid, msgId, plaintext, options);
    // Recorded as it will be sent, before anything can go out. A Status is
    // not a chat and is left out.
    const capture = this._captureOutgoing(groupJid, msgId, plaintext, options);

    const isStatus = isStatusBroadcast(groupJid);
    const isList   = isBroadcastList(groupJid);

    // A Status has no group metadata; its recipients come from the account's
    // status privacy settings, or from a list the caller supplied.
    let members;
    if (isStatus) {
      members = options._statusRecipients ||
        (typeof this._client._getStatusRecipients === 'function'
          ? await this._client._getStatusRecipients()
          : []);
      // Our own JID is always in the list so the post reaches our own devices,
      // so a list of length one means there is nobody else on it.
      const others = members.filter(jid => !this._client._isOwnUser(jid));
      if (others.length === 0) {
        throw new Boom(
          'Cannot post a Status: it would reach nobody. The contact list is ' +
          'empty — sync history first, or pass { recipients: [...] }.', { statusCode: 400 }
        );
      }
    }

    // Auto-fetch group metadata if member cache is empty (first send to this group)
    if (isList) members = await this._client._broadcasts('a message to a broadcast list').recipients(groupJid);
    else if (!isStatus) members = this._client._getGroupMembers(groupJid);
    if (!isStatus && members.length === 0 && typeof this._client.getGroupMetadata === 'function') {
      _whaDbg('[DBG] GROUP_SEND auto-fetch metadata for ' + groupJid);
      let metaErr = null;
      try {
        await this._client.getGroupMetadata(groupJid);
        members = this._client._getGroupMembers(groupJid);
      } catch (err) {
        metaErr = err;
        _whaDbg('[DBG] GROUP_SEND metadata fetch failed: ' + (err && err.message));
      }
      // Without the participant list we cannot establish Signal sessions with
      // the members, so the SenderKey distribution would reach nobody and the
      // stanza would carry an <enc type='skmsg'> that no one can decrypt.
      if (members.length === 0) {
        throw new Boom(
          'Cannot send to ' + groupJid + ': group metadata unavailable' +
          (metaErr ? ' (' + metaErr.message + ')' : '') +
          ' — no Signal session can be established with the members. ' +
          'Check that the account is still a participant of this group.', { statusCode: 502 }
        );
      }
    }

    // Determine addressing mode for this group (lid = modern groups, pn =
    // legacy).
    const groupAddressingMode = isStatus
      ? null
      : (this._client._groupAddressingMode.get(groupJid) || 'lid');
    // A stanza addressed with addressing_mode='lid' must carry participants in
    // LID space only. Mixing @s.whatsapp.net targets into it is exactly what
    // DeviceManager warns about, and the server answers it with ack 479.
    const useLid = groupAddressingMode === 'lid';
    if (useLid && !this._client._myLid) {
      throw new Boom(
        'Cannot send to ' + groupJid + ': group is LID-addressed but our own LID ' +
        'is unknown (the server did not supply lid= on <success>). ' +
        'Reconnect so the LID is re-issued.', { statusCode: 428 }
      );
    }
    // Derived whenever the server has given us a LID, not only in LID mode: it
    // is also what recognises our own entry in a member list that names us by
    // LID while the group itself is still pn-addressed.
    const myLidUser = this._client._myLid ? phoneFromJid(this._client._myLid) : null;
    // For LID-mode groups, sender identity is own LID JID; otherwise own PN JID.
    // Normalised to the bare user so it matches the participant targets below.
    const selfJid = useLid ? `${myLidUser}@lid` : ownJid;
    // The SenderKey is this device's, so the identity it is filed under carries
    // our device index.
    const senderIdentity = (useLid
      ? this._client._ownDeviceLidJid()
      : this._client._ownDeviceJid()) || selfJid;

    // We are a participant of our own group, so our own entry has to be taken
    // out of the member walk and put back through the own-device path below.
    const isSelfMember = (jid) => {
      const raw = phoneFromJid(jid);
      return raw === ownPhone || (myLidUser && raw === myLidUser);
    };

    // Resolve member phones for session/device queries.
    // For LID members without a PN mapping, keep the raw LID user part so
    // bulkEnsureSessionsForLid can still acquire sessions for them.
    const lidMembersWithoutPn = [];
    const memberPhones = [...new Set(
      members.map(jid => {
        if (isSelfMember(jid)) return null;
        const isLid = jid.endsWith('@lid');
        const raw   = phoneFromJid(jid);
        if (isLid) {
          // In a LID-addressed group, resolve LID members through the LID path
          // even when we know their phone number — swapping in the PN would put
          // an @s.whatsapp.net target into a @lid stanza.
          if (!useLid) {
            const pn = this._client._lidToPn && this._client._lidToPn.get(raw);
            if (pn) return pn;
          }
          lidMembersWithoutPn.push(jid);
          return null;
        }
        return raw;
      }).filter(p => p !== null && p !== ownPhone)
    )];

    const [memberDevices, lidDevices, ownTargets] = await Promise.all([
      memberPhones.length > 0
        ? this._devMgr.bulkEnsureSessions(memberPhones, this._signal)
        : Promise.resolve([]),
      this._ensureLidMembers([...new Set(lidMembersWithoutPn.map(phoneFromJid))]),
      // Our own linked devices, in the address family the stanza is routed
      // with.
      useLid
        ? this._devMgr.ensureOwnLidDeviceSessions(myLidUser, ownPhone, this._signal)
        : this._devMgr.ensureOwnDeviceSessions(ownPhone, this._signal)
    ]);

    // Every device this group resolves to, our own primary included, deduped so
    // a device reached through more than one path is counted once.
    const isHostedJid = (jid) => {
      const s = String(jid);
      return s.endsWith('@hosted') || s.endsWith('@hosted.lid');
    };
    // The sending device counts in the enumeration even though it is not a
    // recipient — and that is *this* device, not device 0.
    const ownSelfJid = (useLid
      ? this._client._ownDeviceLidJid()
      : this._client._ownDeviceJid()) || selfJid;

    const reachable = [...new Set([...memberDevices, ...lidDevices, ...ownTargets])].filter(jid => !isHostedJid(jid));
    const lidUsers  = lidMembersWithoutPn.map(phoneFromJid);
    const enumeratedDevices = [...new Set([...reachable, ownSelfJid, ...(useLid
      ? this._listedDevices([...lidUsers, myLidUser], memberPhones)
      : this._listedDevices(lidUsers, [...memberPhones, ownPhone]))])];

    // The participant hash the server checks the fan-out against.
    const phash = computePhash(enumeratedDevices);

    // Targets to actually encrypt for: everything but the sending device, and
    // it is skipped at this point rather than earlier.
    const selfAddrs = new Set([adString(this._client._ownDeviceJid())]);
    const ownLidSelf = this._client._ownDeviceLidJid();
    if (ownLidSelf)     selfAddrs.add(adString(ownLidSelf));
    else if (myLidUser) selfAddrs.add(adString(`${myLidUser}@lid`));
    const allTargets = reachable.filter(jid => !selfAddrs.has(adString(jid)));

    // Whatever the member list said, if nothing came back with a session there
    // is no one to hand the SenderKey to and the skmsg below is undeliverable.
    // Better to say so than to emit it and read the 479 back.
    if (isStatus && allTargets.length === 0) {
      throw new Boom(
        'Cannot post a Status: no Signal session could be opened with any ' +
        'recipient, so the post would reach nobody.'
      );
    }

    const skStore        = this._signal.senderKeyStore;
    const existingSkdmMap = skStore.getSKDMMap(groupJid);
    // Exclusions when choosing SenderKey recipients: hosted (bot-side) users
    // and device 99, which is a server placeholder
    // rather than a real endpoint, must never receive a distribution.
    const isSkdmEligible = (jid) => {
      const s = String(jid);
      if (s.endsWith('@hosted') || s.endsWith('@hosted.lid')) return false;
      const base  = s.replace(/@.*$/, '');
      const colon = base.indexOf(':');
      return !(colon >= 0 && parseInt(base.slice(colon + 1), 10) === 99);
    };
    const skdmRecipients = allTargets.filter(
      jid => !existingSkdmMap[jid] && isSkdmEligible(jid)
    );

    // Acquire mutex for all group encryption — SKDM fanout and senderKey encrypt
    // share the same Signal session state and must not run concurrently.
    let skdmEncrypted = [];
    let skmsgCiphertext;
    await this._encryptMutex.runExclusive(async () => {
      const roundNow = () => (skStore.skdmRound ? skStore.skdmRound(groupJid) : 0);
      const round    = roundNow();
      const rawSKDM  = await this._signal.buildSKDM(groupJid, senderIdentity);
      skmsgCiphertext = await this._signal.senderKeyEncrypt(groupJid, senderIdentity, plaintext);
      if (skdmRecipients.length > 0) {
        skdmEncrypted = await this._encryptForDevices(
          skdmRecipients, encodeSenderKeyDistributionMessage(groupJid, rawSKDM));
        // Record only the devices whose SenderKey distribution actually made it
        // into the stanza, and only while this is still the group's key.
        if (roundNow() === round) {
          skStore.markSKDMSent(groupJid, skdmEncrypted.map(e => e.jid));
        }
      }
    });

    const skdmHasPkmsg = skdmEncrypted.some(e => e.type === 'pkmsg');
    const advBytes     = skdmHasPkmsg ? _buildOrGetAdvIdentity(this._client._store) : null;
    // No device-identity is expected here.

    const msgContent = [];
    if (advBytes) {
      msgContent.push(new BinaryNode('device-identity', {}, advBytes));
    }
    if (skdmEncrypted.length > 0) {
      // The same extra attrs — mediatype included — belong on the SenderKey
      // participant nodes as on the skmsg, so an image sent to a group carries
      // mediatype on both.
      msgContent.push(DeviceManager.buildParticipantsNode(
        skdmEncrypted, mediaSubtype, decryptFail, options._encAttrs));
    }
    const skmsgAttrs = { type: 'skmsg', v: '2' };
    if (mediaSubtype) skmsgAttrs.mediatype = mediaSubtype;
    if (options._encAttrs) Object.assign(skmsgAttrs, options._encAttrs);
    // On the skmsg too, and that is where it matters most in a group: the
    // participant nodes carry the sender-key distribution, but the reaction
    // itself travels in here.
    if (decryptFail) skmsgAttrs['decrypt-fail'] = decryptFail;
    msgContent.push(new BinaryNode('enc', skmsgAttrs, Buffer.isBuffer(skmsgCiphertext) ? skmsgCiphertext : Buffer.from(skmsgCiphertext)));

    // Same reporting token a direct message carries. A poll posted to a group
    // is the common case: it has a message secret, so it needs the token that
    // lets a report on it be verified.
    const groupReportingNode = buildReportingNode({
      plaintext, msgId, remoteJid: groupJid, senderJid: selfJid, BinaryNode
    });
    if (groupReportingNode) {
      msgContent.push(groupReportingNode);
      _whaDbg('[DBG] REPORTING_TOKEN attached to=' + groupJid + ' id=' + msgId);
    }

    // phash belongs on a group stanza and only on a group stanza. It tells the
    // server which device set we fanned out to; the server compares it against
    // its own and echoes its hash back on the ack when they differ.
    const stanzaAttrs = {
      to: jidStrToObj(groupJid),
      id: msgId,
      type: mediaType,
      phash,
      t:   String(msNow())
    };
    if (groupAddressingMode) stanzaAttrs.addressing_mode = groupAddressingMode;
    if (options.edit) stanzaAttrs.edit = String(options.edit);

    // Cache the plaintext here too, not just on the DM path.
    this._client._cacheSentMessage({
      plaintext, toJid: groupJid, msgId, mediaType, options, isGroup: true,
      retryDepth: options._retryDepth || 0
    });

    // Extra children a caller needs on the stanza — e.g. the <biz> native-flow
    // addon an interactive message carries.
    for (const extra of normalizeAdditionalNodes(options.additionalNodes)) {
      msgContent.push(extra);
    }

    const meta = metaNode(mediaType, options);
    if (meta) msgContent.push(meta);
    if (isList && this._client.abPropBool(AB_LIST_CAP, false)) {
      msgContent.push(new BinaryNode('cap', { client_capping_ready: String(this._client.abPropBool(AB_LIST_CAP_READY, false)) }, null));
    }
    const msgNode = new BinaryNode('message', stanzaAttrs, msgContent);
    const dispatchResult = await this._dispatchAndAck(msgNode, msgId, false, capture);

    // A hash on the ack that differs from ours means the server's participant
    // list for this group is not the one we just fanned out to, so some members
    // did not get the message.
    if (dispatchResult && dispatchResult.phash && dispatchResult.phash !== phash) {
      _whaDbg('[DBG] GROUP_PHASH_MISMATCH ours=' + phash +
        ' server=' + dispatchResult.phash + ' group=' + groupJid +
        ' — invalidating group metadata and device caches');
      if (typeof this._client.invalidateGroupMetadata === 'function') {
        this._client.invalidateGroupMetadata(groupJid);
      }
      // The members too: the next send reads them from the server again.
      if (!isStatus && this._client._groupMembers) this._client._groupMembers.delete(groupJid);
      const staleKeys = [...new Set(enumeratedDevices.map(jid =>
        String(jid).endsWith('@lid') ? 'lid:' + phoneFromJid(jid) : phoneFromJid(jid)
      ))];
      if (staleKeys.length) this._devMgr.clearCache(staleKeys);
    }

    return dispatchResult;
  }

  // Dispatch and wait for ack
  // Error 463 recovery: 1.

  /** Answer one device's retry receipt for a group message. */
  async _resendGroupToDevice({ groupJid, msgId, plaintext, mediaType, options, deviceJid, bundle, retryCount, t }) {
    options = options || {};
    const devJid = String(deviceJid);

    if (bundle) {
      await this._signal.deleteSession(devJid).catch(() => {});
      await this._signal.buildSessionFromBundle(devJid, bundle);
    } else if (!(await this._signal.hasSession(devJid))) {
      const user = phoneFromJid(devJid);
      if (devJid.endsWith('@lid')) await this._devMgr.bulkEnsureSessionsForLid(user, this._signal);
      else                         await this._devMgr.bulkEnsureSessions([user], this._signal);
      if (!(await this._signal.hasSession(devJid))) {
        throw new Boom('No Signal session with ' + devJid + ' to answer its retry', { statusCode: 404 });
      }
    }

    // The same SenderKey the group send used: same addressing family, same
    // device identity, so the distribution is for the key the skmsg is under.
    const ownPhone  = String(this._store.phoneNumber);
    const ownJid    = `${ownPhone}@s.whatsapp.net`;
    const useLid    = (this._client._groupAddressingMode.get(groupJid) || 'lid') === 'lid';
    const myLidUser = this._client._myLid ? phoneFromJid(this._client._myLid) : null;
    const selfJid   = useLid && myLidUser ? `${myLidUser}@lid` : ownJid;
    const senderIdentity = (useLid
      ? this._client._ownDeviceLidJid()
      : this._client._ownDeviceJid()) || selfJid;

    const rawSKDM = await this._signal.buildSKDM(groupJid, senderIdentity);
    // Two serialized Message protos concatenated are one Message with the
    // fields of both — the distribution (field 2) next to the content.
    const payload = Buffer.concat([
      encodeSenderKeyDistributionMessage(groupJid, rawSKDM),
      Buffer.from(plaintext)
    ]);
    const enc = await this._encryptMutex.runExclusive(() => this._signal.encrypt(devJid, payload));
    this._signal.senderKeyStore.markSKDMSent(groupJid, [devJid]);

    const encAttrs = { type: enc.type, v: '2', count: String(retryCount || 1) };
    const mediaSubtype = options._mediaSubtype || null;
    if (mediaSubtype) encAttrs.mediatype = mediaSubtype;
    if (options._encAttrs) Object.assign(encAttrs, options._encAttrs);
    const decryptFail = resolveDecryptFail(mediaType, options);
    if (decryptFail) encAttrs['decrypt-fail'] = decryptFail;

    const content = [];
    if (enc.type === 'pkmsg') {
      const advBytes = _buildOrGetAdvIdentity(this._client._store);
      if (advBytes) content.push(new BinaryNode('device-identity', {}, advBytes));
    }
    content.push(new BinaryNode('enc', encAttrs,
      Buffer.isBuffer(enc.ciphertext) ? enc.ciphertext : Buffer.from(enc.ciphertext)));
    const reportingNode = buildReportingNode({
      plaintext, msgId, remoteJid: groupJid, senderJid: selfJid, BinaryNode
    });
    if (reportingNode) content.push(reportingNode);
    for (const extra of normalizeAdditionalNodes(options.additionalNodes)) {
      content.push(extra);
    }
    const meta = metaNode(mediaType, options);
    if (meta) content.push(meta);

    const attrs = {
      to:          jidStrToObj(groupJid),
      type:        mediaType,
      id:          msgId,
      t:           String(t || msNow()),
      participant: jidStrToObj(devJid)
    };
    if (options.edit) attrs.edit = String(options.edit);

    _whaDbg('[DBG] RETRY_RESEND group id=' + msgId + ' to=' + devJid +
      ' enc=' + enc.type + ' count=' + encAttrs.count + ' bundle=' + (bundle ? 'receipt' : 'session'));
    return this._dispatchAndAck(new BinaryNode('message', attrs, content), msgId, true, null);
  }

  // Answer a direct-message retry for the one device that asked, under the
  // same message id: the message goes back to that device only
  // (device_fanout="false"), encrypted from the keys in its receipt when it
  // sent some. A device of our own gets the DeviceSentMessage copy.
  async _resendDMToDevice({ toJid, msgId, plaintext, mediaType, options, deviceJid, bundle, retryCount, t, receiptAttrs }) {
    options = options || {};
    const devJid = String(deviceJid);

    if (bundle) {
      await this._signal.deleteSession(devJid).catch(() => {});
      await this._signal.buildSessionFromBundle(devJid, bundle);
    } else if (!(await this._signal.hasSession(devJid))) {
      const user = phoneFromJid(devJid);
      if (devJid.endsWith('@lid')) await this._devMgr.bulkEnsureSessionsForLid(user, this._signal);
      else                         await this._devMgr.bulkEnsureSessions([user], this._signal);
      if (!(await this._signal.hasSession(devJid))) {
        throw new Boom('No Signal session with ' + devJid + ' to answer its retry', { statusCode: 404 });
      }
    }

    const ownPhone = String(this._store.phoneNumber);
    const ownLid   = this._client._myLid ? phoneFromJid(this._client._myLid) : null;
    const devUser  = phoneFromJid(devJid);
    const isOwn    = devUser === ownPhone || (ownLid && devUser === ownLid);
    const payload  = isOwn ? encodeDeviceSentMessage(toJid, plaintext) : plaintext;

    const enc = await this._encryptMutex.runExclusive(() => this._signal.encrypt(devJid, payload));

    const encAttrs = { type: enc.type, v: '2', count: String(retryCount || 1) };
    const mediaSubtype = options._mediaSubtype || null;
    if (mediaSubtype) encAttrs.mediatype = mediaSubtype;
    if (options._encAttrs) Object.assign(encAttrs, options._encAttrs);
    const decryptFail = resolveDecryptFail(mediaType, options);
    if (decryptFail) encAttrs['decrypt-fail'] = decryptFail;

    const content = [new BinaryNode('enc', encAttrs,
      Buffer.isBuffer(enc.ciphertext) ? enc.ciphertext : Buffer.from(enc.ciphertext))];
    if (enc.type === 'pkmsg') {
      const advBytes = _buildOrGetAdvIdentity(this._client._store);
      if (advBytes) content.push(new BinaryNode('device-identity', {}, advBytes));
    }
    // A phone's resend carries the privacy token too, as the first copy did, or
    // the server may refuse it with 463. A companion's goes without.
    if (this._client._mode === 'mobile' && !isOwn) {
      const tc = this._client._tcTokenFor(toJid);
      const cs = tc ? null : this._client._csTokenFor(toJid);
      if (tc || cs) {
        content.push(new BinaryNode(tc ? 'tctoken' : 'cstoken', {}, tc || cs));
        _whaDbg('[DBG] ' + (tc ? 'TCTOKEN' : 'CSTOKEN') + '_ATTACH resend to=' + devJid);
      }
    }
    for (const extra of normalizeAdditionalNodes(options.additionalNodes)) {
      content.push(extra);
    }
    const meta = metaNode(mediaType, options);
    if (meta) content.push(meta);

    const ra    = receiptAttrs || {};
    const attrs = {
      to:            jidStrToObj(devJid),
      type:          mediaType,
      id:            msgId,
      t:             String(t || msNow()),
      device_fanout: 'false'
    };
    if (ra.participant) attrs.participant = ra.participant;
    if (ra.recipient)   attrs.recipient   = ra.recipient;
    if (options.edit)   attrs.edit        = String(options.edit);

    _whaDbg('[DBG] RETRY_RESEND dm id=' + msgId + ' to=' + devJid + (isOwn ? ' (own, DSM)' : '') +
      ' enc=' + enc.type + ' count=' + encAttrs.count + ' bundle=' + (bundle ? 'receipt' : 'session'));
    return this._dispatchAndAck(new BinaryNode('message', attrs, content), msgId, true, null);
  }

  _dispatchAndAck(node, msgId, _isRetry, capture) {
    const self   = this;
    const client = this._client;
    const web    = client._mode === 'web';
    let   socket = this._socket;
    let   resent = false;

    return new Promise((resolve, reject) => {
      let _timer = null;

      const armTimer = (id) => {
        _timer = setTimeout(() => {
          client._pendingAcks.delete(id);
          if (!web) return resolve({ id, status: 'sent' });
          const err = new Boom('The server did not acknowledge ' + id + ' within ' +
            (WEB_ACK_TIMEOUT_MS / 1000) + ' s; it may or may not have been delivered', { statusCode: 408 });
          err.messageId = id;
          reject(err);
        }, web ? WEB_ACK_TIMEOUT_MS : MOBILE_ACK_TIMEOUT_MS);
      };

      const sendNode = (n, id) => {
        armTimer(id);
        client._pendingAcks.set(id, (ackAttrs) => {
          clearTimeout(_timer);
          _timer = null;
          const error = ackAttrs && ackAttrs.error ? String(ackAttrs.error) : '';

          // The connection went before the answer came. The same stanza goes out
          // again on the next one, once; the server knows its id.
          if (error === 'disconnected' && web && !resent) {
            resent = true;
            client._waitForReconnect(RECONNECT_WAIT_MS).then(back => {
              if (!back) {
                return reject(new Boom('Disconnected before the server acknowledged ' + id, { statusCode: 428 }));
              }
              socket = client._socket;
              sendNode(n, id);
            }).catch(reject);
            return;
          }

          // ─── Error 463: missing tcToken / reachout timelock ───────────
          // Issue privacy token then automatically re-send once with the token
          // attached.
          if (error === '463' && !_isRetry) {
            // A 463 is either a missing privacy token for this one contact,
            // which the resend below fixes, or an account-wide restriction,
            // which it cannot.
            if (typeof client._refreshReachoutTimelockAfter463 === 'function') {
              client._refreshReachoutTimelockAfter463();
            }
            const ackFrom = ackAttrs.from ? String(ackAttrs.from) : '';
            const tcJid   = client._resolveTcTokenJid(
              ackFrom || String(node.attrs && node.attrs.to || '')
            );
            _whaDbg('[DBG] ACK_463 from=' + ackFrom + ' id=' + id +
              ' tcJid=' + tcJid + ' — issuing tctoken then retrying\n');

            if (client._inFlight463Recoveries.has(tcJid)) {
              // Another concurrent recovery in progress for this JID —
              // wait ~3 s for it to finish then retry with whatever token
              // is now stored (may or may not succeed).
              _whaDbg('[DBG] ACK_463 already in-flight for ' + tcJid + ' — retrying after delay\n');
              setTimeout(() => {
                const retryId   = self._newId();
                const retryNode = withTcToken(node, retryId, client._tcTokenStore, tcJid);
                if (capture) client._captureOutgoingAs(capture, retryId);
                self._dispatchAndAck(retryNode, retryId, /* _isRetry */ true)
                  .then(r => resolve(r))
                  .catch(e => reject(e));
              }, 3000);
              return;
            }

            client._inFlight463Recoveries.add(tcJid);
            const issueTs = Math.floor(Date.now() / 1000);

            // Same address family as every other issuance path — see
            // Client._resolveTcTokenIssuanceJid. This used to hand the server
            // whatever the ack happened to carry.
            const issueJid = client._resolveTcTokenIssuanceJid(
              ackFrom || String(node.attrs && node.attrs.to || '')
            );
            client._issuePrivacyTokens(issueJid, issueTs)
              .then(result => client._storeTcTokenFromIqResult(result, tcJid, issueTs))
              .then(() => {
                // Verify that real token bytes were received from the server.
                const tcStore = client._tcTokenStore;
                const entry   = tcStore && tcStore.get(tcJid);
                const hasToken = entry && entry.token && entry.token.length > 0;
                if (!hasToken) {
                  _whaDbg('[DBG] ACK_463 IQ timeout or server refused — no token bytes stored for ' +
                    tcJid + ', giving up (account may be restricted)\n');
                  throw new Boom(
                    'Send error 463: server did not issue a tctoken for ' + tcJid +
                    ' (IQ timeout or account restricted)', { statusCode: 463 }
                  );
                }
                _whaDbg('[DBG] ACK_463 token stored for ' + tcJid + ' — retrying send\n');
                const retryId   = self._newId();
                const retryNode = withTcToken(node, retryId, client._tcTokenStore, tcJid);
                if (capture) client._captureOutgoingAs(capture, retryId);
                return self._dispatchAndAck(retryNode, retryId, /* _isRetry */ true);
              })
              .then(r => resolve(r))
              .catch(err => {
                _whaDbg('[DBG] ACK_463 recovery failed: ' + (err && err.message));
                reject(new Boom('Send error 463: tctoken recovery failed — ' + (err && err.message), { statusCode: 463 }));
              })
              .finally(() => client._inFlight463Recoveries.delete(tcJid));
            return;
          }
          // ─────────────────────────────────────────────────────────────

          if (error) {
            reject(new Boom('Send error ' + error + ' for ' + id, { statusCode: statusFrom(error, 500) }));
          } else {
            resolve({
              id,
              t:      ackAttrs && ackAttrs.t,
              // The server's own participant hash, when it sends one back. The
              // caller compares it against the list it fanned out to and drops
              // its device cache when they disagree.
              phash:  ackAttrs && ackAttrs.phash ? String(ackAttrs.phash) : undefined,
              status: 'sent'
            });
          }
        });

        try {
          socket.sendNode(n);
        } catch (err) {
          clearTimeout(_timer);
          _timer = null;
          client._pendingAcks.delete(id);
          reject(err);
        }
      };

      sendNode(node, msgId);
    });
  }

  // ─── Edit message ─────────────────────────────────────────────────────────
  // A message of its own (edit=1) that names the one it changes and carries the
  // new content.

  async editMessage(origMsgId, chatAddr, newText, opts) {
    opts = opts || {};
    const toJid = chatJid(chatAddr);
    const content = encodeMessage('text', encodeText(newText, contextOf(opts)));
    const msgBuf  = encodeEditedMessage({ key: { remoteJid: toJid, fromMe: true, id: origMsgId }, content });
    // The primary store shows the new text at once, as the phone does; the
    // edit stanza is not a message of its own.
    if (this._client._messageStore) this._client._captureEdit(toJid, origMsgId, content);
    return this._sendMessage(toJid, opts.id || this._newId(), msgBuf, 'text', { ...opts, edit: '1', _noRecord: true });
  }

  // ─── Delete message ───────────────────────────────────────────────────────
  // forEveryone=true: sends REVOKE ProtocolMessage with edit=7 (DM fromMe) or
  // edit=8 (admin deleting someone else's group message).

  async deleteMessage(origMsgId, chatAddr, fromMe, forEveryone, opts) {
    opts = opts || {};
    const toJid   = chatJid(chatAddr);
    const msgId   = this._newId();
    const isGroup = isGroupJid(toJid);
    const editBit = (isGroup && !fromMe) ? '8' : '7';

    // Gone from the primary store before the revoke goes out, so its content
    // is never handed to a companion: for everyone it leaves the stub the
    // phone shows, for me it leaves nothing.
    if (this._client._messageStore) this._client._captureDelete(toJid, origMsgId, !!forEveryone);

    if (!forEveryone) {
      return { id: origMsgId, status: 'deleted_locally' };
    }

    const revokePayload = encodeProtocolMessage({
      type: PROTOCOL_MSG_REVOKE,
      key:  { remoteJid: toJid, fromMe: !!fromMe, id: origMsgId,
              // An admin deleting somebody else's message names its sender.
              participant: fromMe ? undefined : keyParticipant(toJid, opts, this._client) }
    });
    const msgBuf = encodeMessage('protocol', revokePayload);
    // A ProtocolMessage travels as stanza type "text"; there is no "protocol"
    // stanza type.
    // _protocol marks it for the tcToken issuance gate — see _sendDMMessage.
    return this._sendMessage(toJid, msgId, msgBuf, 'text',
      { ...opts, edit: editBit, _protocol: true, _noRecord: true });
  }

  // ─── Ephemeral timer DM ───────────────────────────────────────────────────
  // Sends EPHEMERAL_SETTING ProtocolMessage for 1-to-1 chats.

  async sendEphemeralTimerDM(chatAddr, seconds, opts) {
    opts = opts || {};
    const toJid  = chatJid(chatAddr);
    const msgId  = this._newId();
    const payload = encodeProtocolMessage({
      type:                 PROTOCOL_MSG_EPHEMERAL,
      ephemeralExpiration:  seconds,
      ephemeralSettingTimestamp: Math.floor(Date.now() / 1000)
    });
    const msgBuf = encodeMessage('protocol', payload);
    return this._sendMessage(toJid, msgId, msgBuf, 'text', { ...opts, _protocol: true });
  }

  // Set our own member label in a group: the short tag shown beside our name
  // there. An empty label clears it. WhatsApp caps it at 30 characters.
  async setMemberLabel(groupJid, label, opts) {
    opts = opts || {};
    const toJid = makeJid(groupJid);
    if (!isGroupJid(toJid)) {
      throw new Boom('a member label is set in a group, not in ' + toJid, { statusCode: 400 });
    }
    const text = Array.from(String(label == null ? '' : label)).slice(0, MEMBER_LABEL_MAX).join('');
    const payload = encodeProtocolMessage({
      type:        PROTOCOL_MSG_MEMBER_LABEL,
      memberLabel: { label: text, labelTimestamp: msNow() }
    });
    const msgBuf = encodeMessage('protocol', payload);
    const meta = new BinaryNode('meta', { tag_reason: 'user_update', appdata: 'member_tag' }, null);
    const extra = [meta].concat(normalizeAdditionalNodes(opts.additionalNodes));
    const res = await this._sendMessage(toJid, this._newId(), msgBuf, 'text',
      { ...opts, _protocol: true, additionalNodes: extra });
    return Object.assign({ label: text }, res || {});
  }

  // ─── Utility: mark read, presence, receipt, ping ─────────────────────────

  // Both of these live on Client now — it is the side that knows our LID, the
  // privacy tokens and the online flag the receipt shape depends on. Kept here
  // so anything holding a MessageSender keeps working.
  markRead(jid, messageIds, opts) {
    return this._client.markRead(jid, messageIds, opts);
  }

  sendPresence(available) {
    return this._client.setOnline(available);
  }

  sendReceipt(msgId, from, type) {
    this._socket.sendNode(new BinaryNode('receipt', {
      id:   msgId,
      type: type || 'read',
      to:   from
    }, null));
  }

  ping() {
    this._socket.sendNode(new BinaryNode('iq', {
      id:    generateMessageId(),
      to:    's.whatsapp.net',
      type:  'get',
      xmlns: 'urn:xmpp:ping'
    }, [new BinaryNode('ping', {}, null)]));
  }

  // ─── Media upload ─────────────────────────────────────────────────────────

  // Resolve a caller's media argument to bytes. Shared by the upload and the
  // thumbnail pass so a file on disk is read once, not twice.
  _toMediaBuffer(data) {
    if (Buffer.isBuffer(data))         return data;
    if (typeof data === 'string')      return fs.readFileSync(data);
    throw new Boom('Media must be a Buffer or file path', { statusCode: 400 });
  }

  async _uploadMedia(mediaType, data, opts) {
    if (this._isMediaConnExpired()) {
      await this._fetchMediaConn();
    }
    const buf = this._toMediaBuffer(data);
    // Force-refresh callback: invoked by uploadMedia when a CDN host rejects the
    // auth token mid-upload, so the retry runs with fresh credentials instead of
    // failing with "connection expired".
    const refreshAuth = async () => {
      await this._fetchMediaConn();
      return { hosts: this._mediaHosts, auth: this._mediaAuth };
    };
    // A companion talks to the CDN as a browser: different endpoint for the
    // types the web client folds together, and an Origin header.
    return uploadMedia(mediaType, buf, this._mediaHosts, this._mediaAuth, refreshAuth,
      {
        web:    this._client && this._client._mode === 'web',
        device: mediaDevice(this._store),
        ...opts
      });
  }

  /** Take a file we have read off the media server (a history chunk). */
  async deleteMedia(mediaType, file) {
    if (this._isMediaConnExpired()) await this._fetchMediaConn();
    return deleteMedia(mediaType, file, { host: this._mediaHosts[0], auth: this._mediaAuth,
      secret: this._store && this._store.companionMetaNonce });
  }

  async _fetchMediaConn() {
    if (!this._client || !this._client._connected) {
      throw new Boom('Cannot fetch media connection: not connected', { statusCode: 428 });
    }
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timeout);
        this._client.removeListener('media_conn', onConn);
        this._client.removeListener('media_conn_error', onErr);
      };
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Boom('Timeout waiting for media connection', { statusCode: 408 }));
      }, this._client._mode === 'web' ? WEB_ACK_TIMEOUT_MS : 15000);
      const onConn = ({ hosts, auth, ttl }) => {
        cleanup();
        if (!hosts || !hosts.length) {
          return reject(new Boom('Media connection returned no upload hosts', { statusCode: 502 }));
        }
        this.setMediaConnection(hosts, auth, ttl, Date.now());
        resolve();
      };
      const onErr = (err) => {
        cleanup();
        reject(err instanceof Error ? err : new Boom(String(err)));
      };
      this._client.once('media_conn', onConn);
      this._client.once('media_conn_error', onErr);
      try {
        this._client._requestMediaConnection();
      } catch (err) {
        cleanup();
        reject(err);
      }
    });
  }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// The refused stanza again, under a new id and carrying the token that has come
// in since it was built.
function withTcToken(node, id, tcStore, tcJid) {
  const entry = tcStore && tcStore.get(tcJid);
  let content = node.content;
  if (Array.isArray(content) && entry && entry.token && entry.token.length && !tcTokenExpired(entry.timestamp)) {
    content = content.filter(n => !n || (n.description !== 'tctoken' && n.description !== 'cstoken'))
      .concat(new BinaryNode('tctoken', {}, entry.token));
  }
  return new BinaryNode(node.description, Object.assign({}, node.attrs, { id }), content);
}

// The sender of the message a key names, for a group. Only the account counts,
// not the device it was sent from.
function keyParticipant(chatJid, options, client) {
  if (!isGroupJid(chatJid) || !options || options.fromMe || !options.participant) return undefined;
  return memberAddress(chatJid, makeJid(options.participant), client).replace(/:\d+@/, '@');
}

// A group names its members by phone number or by LID, and a message is found
// only under the one its group uses. The other form is turned into it when the
// pairing is known.
function memberAddress(chatJid, jid, client) {
  if (!isGroupJid(chatJid) || !client || !client._groupAddressingMode) return jid;
  const mode = client._groupAddressingMode.get(chatJid);
  const user = jid.split('@')[0].split(':')[0];
  if (mode === 'lid' && jid.endsWith('@s.whatsapp.net')) {
    const lid = client._pnToLid && client._pnToLid.get(user);
    return lid ? lid + '@lid' : jid;
  }
  if (mode === 'pn' && jid.endsWith('@lid')) {
    const pn = client._lidToPn && client._lidToPn.get(user);
    return pn ? pn + '@s.whatsapp.net' : jid;
  }
  return jid;
}

// The quoted half of a reply as an encoded Message, or null. What the quoted
// message itself quoted is left out, or a run of replies would carry the whole
// thread; and a view-once goes without its content, which was to be seen once.
function encodeQuoted(quoted) {
  if (!quoted) return null;
  if (typeof quoted === 'string') return encodeText(quoted);
  const raw = Buffer.isBuffer(quoted) ? quoted : null;
  const d   = raw ? decodeMessageContainer(raw) : (quoted.decoded || quoted);
  if (d.viewOnce) return null;
  if (raw && !d.contextInfo) return raw;
  switch (d.type) {
    case 'text':     return encodeText(d.text || '');
    case 'image':    return encodeMessage('image', encodeImageMessage({ ...d, contextInfo: undefined }));
    case 'video':    return encodeMessage('video', encodeVideoMessage({ ...d, contextInfo: undefined }));
    case 'audio':
    case 'voice':    return encodeMessage('audio', encodeAudioMessage({ ...d, ptt: d.type === 'voice', contextInfo: undefined }));
    case 'document': return encodeMessage('document', encodeDocumentMessage({ ...d, contextInfo: undefined }));
    case 'sticker':  return encodeMessage('sticker', encodeStickerMessage({ ...d, contextInfo: undefined }));
    default:         return d.text || d.caption ? encodeText(d.text || d.caption) : null;
  }
}

// A container that can hold either is audio here: an .mp4 sent as audio must not
// be announced as a video.
function audioMime(data) {
  const guess = guessMime(data, 'audio/mp4');
  return guess.startsWith('audio/') ? guess : 'audio/mp4';
}

function guessMime(data, fallback) {
  if (typeof data !== 'string') return fallback;
  const ext = path.extname(data).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
    '.gif': 'image/gif',  '.webp': 'image/webp',  '.mp4': 'video/mp4',
    '.mov': 'video/quicktime', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
    '.aac': 'audio/aac',  '.m4a': 'audio/mp4',    '.pdf': 'application/pdf',
    '.webm': 'video/webm', '.opus': 'audio/ogg; codecs=opus', '.wav': 'audio/wav',
    '.amr': 'audio/amr',  '.txt': 'text/plain',   '.csv': 'text/csv',
    '.json': 'application/json', '.zip': 'application/zip', '.apk': 'application/vnd.android.package-archive',
    '.doc': 'application/msword', '.xls': 'application/vnd.ms-excel', '.ppt': 'application/vnd.ms-powerpoint',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  };
  return map[ext] || fallback;
}

module.exports = {
  MessageSender, makeJid, chatJid, isGroupJid, generateMessageId,
  buildOrGetAdvIdentity: _buildOrGetAdvIdentity,
  computePhash, adString
};
