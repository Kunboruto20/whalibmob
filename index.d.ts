// Type definitions for whalibmob
// Project: https://github.com/Kunboruto20/whalibmob
//
// These declarations are derived from the implementation in lib/, not from the
// documentation. Where a shape was verified against the code it is described
// precisely; the Signal, WAM and protobuf internals are exported as `any`
// rather than guessed at, because a wrong type is worse than no type.

/// <reference types="node" />

import { EventEmitter } from 'events';
import { Boom as HapiBoom } from '@hapi/boom';

// ────────────────────────────────────────────────────────────────────────────
// Core aliases
// ────────────────────────────────────────────────────────────────────────────

/**
 * A WhatsApp address. Accepted anywhere a recipient is expected:
 *  - bare digits, country code first, no `+`  — `'919634847671'`
 *  - a contact JID   — `'919634847671@s.whatsapp.net'`
 *  - a group JID     — `'120363000000000000@g.us'`
 *  - a LID           — `'112713111982325@lid'`
 *  - a newsletter    — `'120363000000000004@newsletter'`
 *  - status          — `'status@broadcast'`
 */
export type Jid = string;

/** Anything the media senders accept: a file path, or the bytes themselves. */
export type MediaSource = string | Buffer | Uint8Array;

/** Delivery method for a verification code. */
export type CodeMethod = 'sms' | 'voice' | 'wa_old' | 'flash' | 'email_otp';

/** Result of a number-status lookup. */
export type NumberStatus =
  | 'registered'
  | 'registered_blocked'
  | 'not_registered'
  | 'cooldown'
  | 'unknown';

// ────────────────────────────────────────────────────────────────────────────
// Store / device
// ────────────────────────────────────────────────────────────────────────────

export interface KeyPair {
  private: Buffer;
  public: Buffer;
}

export interface SignedPreKey extends KeyPair {
  id: number;
  signature: Buffer;
}

/** The device profile a session announces. Built by `getDeviceConfig()`. */
export interface DeviceConfig {
  os: 'ios' | 'android';
  platform: number;
  model: string;
  manufacturer: string;
  osVersion?: string;
  build?: string;
  modelId?: string;
  /** The Android SDK the handset shipped with, sent as `first_api_level`. */
  firstApiLevel?: number | string;
  /** Android's `Build.DEVICE`, e.g. `a56x`: the name the login announces. */
  codename?: string;
  business?: boolean;
  [key: string]: any;
}

/** A phone written out in full, for the `device` option of `createNewStore()`. */
export type DeviceProfile = {
  model: string;
  /** `iPhone19,2` on iOS, `SM-S936B` on Android. */
  modelId: string;
  osVersion: string;
  osBuildNumber: string;
  /** Defaults to `WA_BUSINESS`. */
  business?: boolean;
  [key: string]: any;
} & (
  | { os: 'ios'; manufacturer?: string }
  | {
      os: 'android';
      manufacturer: string;
      /** Usable memory in GiB, as Android reports it: `'11.36'`. */
      ram: string | number;
      /** The SDK the phone shipped with. Derived from `osVersion` when left out. */
      firstApiLevel?: number | string;
    }
);

/**
 * A registered (SMS / mobile) session, **in memory** — what `createNewStore`,
 * `initAuthCreds`, `loadStore` and `storeFromJson` hand back.
 *
 * The binary fields are `Buffer`s here. The JSON `saveStore` writes holds the
 * same fields base64-encoded, so a value read straight out of the session file
 * with `JSON.parse` is a string where this says `Buffer`. Go through
 * `loadStore` / `storeFromJson` and the Buffers are restored for you.
 */
export interface WhalibmobStore {
  phoneNumber: string;
  noiseKeyPair: KeyPair;
  identityKeyPair: KeyPair;
  signedPreKey: SignedPreKey;
  registrationId: number;
  /** A UUID string, not bytes. */
  fdid: string;
  deviceId: Buffer;
  /** 16 bytes on iOS, 20 on Android. */
  identityId: Buffer;
  /** A UUID string, not bytes. */
  advertisingId: string;
  backupToken: Buffer;
  /** Set it to `true` yourself once `verifyCode` has succeeded; a companion link sets it. */
  registered: boolean;
  /** For the caller to keep: `true` between requesting a code and confirming it. */
  codePending: boolean;
  /** How many codes this session has asked for. */
  codeAttempts?: number;
  /** How many times it has asked whether its number exists. */
  existAttempts?: number;
  /** `true` once a flash call was asked for, which takes the phone permission. */
  phonePermission?: boolean;
  /** Display name announced on connect; `'User'` is the placeholder when none was given. */
  name: string;
  /** Local rename intent, reconciled by login or authenticated App State. */
  pendingPushName?: string | null;
  /** Last observed login display_name, distinct from the requested name. */
  serverPushName?: string | null;
  version: string;
  device: DeviceConfig;
  /** Signed device identity bytes, `null` until the server sends them in `<success>`. */
  advIdentity: Buffer | null;
  [key: string]: any;
}

/** A companion (pairing-code / QR) session. */
export interface WhalibmobWebStore {
  phoneNumber: string;
  registered: boolean;
  me?: { id: string; lid?: string; name?: string } | null;
  advSecretKey?: string;
  deviceIndex?: number;
  platform?: string;
  [key: string]: any;
}

// ────────────────────────────────────────────────────────────────────────────
// Client options
// ────────────────────────────────────────────────────────────────────────────

export interface WhalibmobClientOptions {
  /** Authentication folder. Each number gets its own subfolder. Default `~/.waSession`. */
  sessionDir?: string;
  /** Re-file the session when the server reports the account under a different number. Default `true`. */
  autoFixNumber?: boolean;
  /** Send read receipts for incoming messages. Default `true`. */
  autoRead?: boolean;
  /**
   * Refuse every incoming call. Default `true`.
   *
   * Turning it off does not answer calls — nothing here can — it leaves the
   * refusal to you, which is the only way to let some calls ring and reject the
   * rest with `rejectCall()`.
   */
  autoRejectCalls?: boolean;
  /**
   * Sync the account's AB props on every connect. Default `true`, because the
   * app does it on every login and a client that never asks runs on guessed
   * defaults wherever the server has an opinion.
   *
   * Turning it off saves one IQ per connect and costs nothing else: every
   * reader of these has a fallback.
   */
  syncAbPropsOnConnect?: boolean;
  /** Refresh the announced build from the platform's store before every handshake. Default `true`. */
  refreshVersion?: boolean;
  /** `true` enables debug logging; an object is handed to `pino` as-is. */
  pino?: boolean | object;
  /** How many sent messages keep their plaintext for retry receipts. Default `2000`. */
  sentCacheSize?: number;
  /** How many times one message may be re-sent for retry receipts. Default `5`. */
  maxRetryResends?: number;
  /** How long `ensureTcTokenBeforeSend()` waits for the server, in ms. Default `5000`. Sends never wait on it. */
  tcTokenPresendTimeoutMs?: number;
  /**
   * Primary (mobile) sessions: keep a record of every message sent and
   * received, so a companion this account links can be handed the chat
   * history. Default off. `true` keeps the defaults (100 messages a chat,
   * 20 000 in all); an object bounds them. Never used on a companion session.
   * One process at a time holds a number's store (`<phone>.primary-messages.lock`);
   * another gets `PRIMARY_MESSAGE_STORE_BUSY`, with `err.holder` naming it. A lock
   * whose holder is gone but cannot be proven so is broken on purpose
   * (`Primary.MessageStore.PrimaryMessageStore.breakLock`); a store whose lock was
   * broken reports `PRIMARY_MESSAGE_STORE_LOST` once and is let go until the next
   * login. `setAsideCorrupt: true` renames a
   * store that cannot be read (`PRIMARY_MESSAGE_STORE_LOG_CORRUPT`,
   * `PRIMARY_MESSAGE_STORE_SNAPSHOT_CORRUPT`) to `<file>.corrupt-<time>` and starts
   * a new one, which captures from then on. Default `false`: the store stays off.
   * See `getPrimaryMessageStore()` and the `primary_message_store_error` event.
   */
  messageStore?: boolean | { perChat?: number; maxMessages?: number; setAsideCorrupt?: boolean };
}

export interface ConnectWebOptions {
  /** Ask the phone for the full archive. Default `true`. */
  syncFullHistory?: boolean;
  /** `[os, client, version]` — shown to the owner under Linked Devices. */
  browser?: [string, string, string];
  /** Web client revision to announce, e.g. `[2, 3000, 1035194821]`. */
  version?: [number, number, number];
  /** Set `false` to skip the live revision lookup. Default `true`. */
  fetchVersion?: boolean;
  /** Emit the QR as a `wa.me/settings/linked_devices#…` link instead of the bare fields. */
  qrWrapUrl?: boolean;
  /**
   * Called once the phone has authorised this device and before the link is
   * confirmed. Return `false` to turn the link down; `null` removes a callback
   * set earlier.
   */
  prePair?: ((info: PrePairInfo) => boolean | void | Promise<boolean | void>) | null;
  /**
   * Passkey linking: send the confirmation without waiting for the caller when
   * the phone needs no code comparison (`skipHandoffUx`). Default `true`.
   */
  passkeyAutoConfirm?: boolean;
  /**
   * Announce at login that chats are stored by LID. Default `true`; set `false`
   * if your own storage is still keyed by phone number.
   */
  lidDbMigrated?: boolean;
}

/** A message another message acts on. */
export interface MessageTarget {
  id: string;
  fromMe?: boolean;
  /** In a group, who sent it when it is not ours. */
  participant?: Jid;
}

export interface PollVoteTarget {
  id: string;
  /** Who sent the poll; not needed when `fromMe`. */
  sender?: Jid;
  fromMe?: boolean;
  /** The poll's 32-byte message secret. */
  encKey: Buffer;
}

export interface RawMessageOptions {
  id?: string;
  /** What the stanza says the message is. Default `text`. */
  type?: 'text' | 'media' | 'poll' | 'event' | 'reaction';
  /** For `media`: image, video, audio, ptt, document, sticker, gif, vcard… */
  mediaType?: string;
  pollType?: 'creation' | 'vote';
  eventType?: 'creation' | 'response' | 'edit';
  /** `'1'` edit, `'2'` pin, `'7'` revoke, `'8'` admin revoke. */
  edit?: string;
  /** Tell recipients to show nothing if it cannot be decrypted. */
  hide?: boolean;
  /** Extra children for the <message> stanza; see SendOptions.additionalNodes. */
  additionalNodes?: AdditionalNodeInput | AdditionalNodeInput[];
}

export interface SecretMessageOptions {
  /** The target message's 32-byte secret (`decoded.messageSecret` on it). Looked up
   *  among the secrets the client keeps when omitted. */
  messageSecret?: Buffer;
  targetSender?: Jid;
  sender?: Jid;
}

export interface SecretMessageResult {
  type: 'encReaction' | 'encComment' | 'encEventResponse' | 'secretEncrypted';
  /** The label the key was derived under, e.g. `Enc Reaction`. */
  secretType: string;
  targetKey: { remoteJid: string | null; fromMe: boolean; id: string | null; participant: string | null };
  /** The protobuf that was inside. */
  plaintext: Buffer;
  /** Read as a Message where that is what it is: an edit, a comment. */
  decoded: any | null;
  /** A reaction's emoji; empty when it was removed. */
  text?: string;
  response?: 'going' | 'not_going' | 'maybe' | 'unknown';
  senderTimestampMs?: number;
  timestampMs?: number;
  extraGuestCount?: number;
  messageRaw?: Buffer;
}

/** One post of a channel. */
export interface NewsletterMessage {
  serverId: number | null;
  id: string | null;
  type: string | null;
  ts: number;
  viewsCount: number;
  forwardsCount: number;
  reactionCounts: Record<string, number> | null;
  /** The encoded Message. */
  raw: Buffer | null;
  decoded: any | null;
}

/** Who a pair-success would link this device to. */
export interface PrePairInfo {
  jid: Jid;
  lid: Jid | null;
  /** What the primary runs, e.g. `android`. */
  platform: string | null;
  businessName: string | null;
}

/** WebAuthn request options in their JSON form; binary members are base64url. */
export interface PasskeyRequestOptions {
  challenge: string;
  timeout?: number;
  rpId?: string;
  allowCredentials?: Array<{ id: string; type: string; transports?: string[] }>;
  userVerification?: string;
  extensions?: Record<string, unknown>;
  [key: string]: unknown;
}

/** Bytes, or the same as base64url or base64 text. */
export type PasskeyBytes = string | Buffer | Uint8Array | ArrayBuffer;

/** A WebAuthn assertion — what `credential.toJSON()` returns in a browser. */
export interface PasskeyAssertion {
  id?: string;
  rawId: PasskeyBytes;
  type?: string;
  response: {
    clientDataJSON: PasskeyBytes;
    authenticatorData: PasskeyBytes;
    signature: PasskeyBytes;
    userHandle?: PasskeyBytes | null;
  };
}

export interface DisconnectOptions {
  /** Allow the reconnect loop to run afterwards. */
  reconnect?: boolean;
}

/** One message in the primary message store. `raw` is the encoded `Message`. */
export interface PrimaryMessageRecord {
  id: string;
  seq: number;
  fromMe: boolean;
  /** Seconds. */
  ts: number;
  /** 0 error, 1 pending, 2 server ack, 3 delivered, 4 read, 5 played. */
  status: number;
  participant?: string;
  pushName?: string;
  /** Absent once the message is a tombstone. */
  raw?: Buffer;
  tombstone?: 'revoked' | 'expired' | 'view-once';
  /** When it was last edited, in seconds. */
  edited?: number;
  /** The disappearing-messages timer that applied to it, in seconds. */
  expiration?: number;
}

export interface PrimaryMessageChat {
  id: string;
  name?: string;
  pnJid?: string;
  lidJid?: string;
  conversationTimestamp: number;
  unreadCount: number;
  ephemeral?: { seconds: number; setAt?: number };
}

/** What a primary has kept of its messages, and what it knows it missed. */
export interface PrimaryMessageSnapshot {
  seq: number;
  capture: { since: number; origin: string; lc: number };
  chats: PrimaryMessageChat[];
  /** Keyed by chat id, oldest first. */
  records: Record<string, PrimaryMessageRecord[]>;
  /**
   * Messages seen but not kept (`ids`), or a time window nothing was kept for
   * (`from`/`to`, ms): `'store-disabled'` (logins the store was not open for, or
   * a login counter that started over), `'write-failed'` (the disk refused writes).
   */
  losses: Array<{ reason: string; ids?: string[]; from?: number; to?: number }>;
  retained: { evicted: number };
  pushNames: Array<{ id: string; pushname: string }>;
  counts: { chats: number; records: number };
}

// ────────────────────────────────────────────────────────────────────────────
// Messages
// ────────────────────────────────────────────────────────────────────────────

export interface ContextInfo {
  quotedMessageId?: string;
  participant?: Jid;
  remoteJid?: Jid;
  mentionedJid?: Jid[];
  [key: string]: any;
}

/**
 * An extra child for the <message> stanza: a BinaryNode, or a plain object in
 * the { tag, attrs, content } shape. Attribute values are strings.
 */
export interface AdditionalNode {
  tag: string;
  attrs?: { [key: string]: string | number | boolean };
  content?: string | Buffer | Uint8Array | AdditionalNode | AdditionalNode[] | null;
}
export type AdditionalNodeInput = AdditionalNode | { description: string; attrs?: any; content?: any };

export interface SendOptions {
  /** Use a message id you generated yourself instead of a fresh one. */
  id?: string;
  /**
   * Extra children put on the <message> stanza after the encrypted content,
   * e.g. a <biz> or <meta> node. Checked before sending; a malformed node
   * throws TypeError and nothing is sent.
   */
  additionalNodes?: AdditionalNodeInput | AdditionalNodeInput[];
  contextInfo?: ContextInfo;
  /** JIDs to mention; also written into `contextInfo.mentionedJid`. */
  mentions?: Jid[];
  /** Opens once: a photo, a video, a voice note or a text. */
  viewOnce?: boolean;
  [key: string]: any;
}

export interface MediaSendOptions extends SendOptions {
  caption?: string;
  mimetype?: string;
  width?: number;
  height?: number;
  seconds?: number;
  /** JPEG bytes for the inline preview. */
  thumbnail?: Buffer;
}

/** One row of a list menu. */
export interface InteractiveListRow {
  /** Sent back when the row is picked. */
  id: string;
  title: string;
  description?: string;
  header?: string;
}

/** A titled group of rows in a list menu. */
export interface InteractiveListSection {
  title?: string;
  /** A small highlighted tag next to the section title. */
  highlightLabel?: string;
  rows: InteractiveListRow[];
}

/**
 * One tappable button on an interactive message. Typed form
 * (`{ type: 'quick_reply', id, text }`, `{ type: 'cta_url', text, url }`, ...),
 * short form (`{ text, url }`, `{ text, phone }`, `{ text, copy }`, `{ text, id }`),
 * or a raw flow (`{ name, buttonParamsJson }` / `{ name, params }`).
 */
export interface InteractiveButton {
  /** quick_reply, cta_url, cta_call, cta_copy, single_select or send_location. */
  type?: 'quick_reply' | 'cta_url' | 'cta_call' | 'cta_copy' | 'single_select' | 'send_location'
    | 'url' | 'call' | 'copy' | 'list' | 'location';
  /** Button label shown to the user. */
  text?: string;
  /** A link button (cta_url): opens this URL when tapped. */
  url?: string;
  /** Optional merchant URL that pairs with `url`. */
  merchantUrl?: string;
  /** A call button (cta_call): dials this number. */
  phone?: string;
  /** Same as `phone`. */
  phoneNumber?: string;
  /** A copy button (cta_copy): copies this code to the clipboard. */
  copy?: string;
  /** Same as `copy`. */
  code?: string;
  /** Quick-reply id sent back when the button is tapped. */
  id?: string;
  /** single_select: the label of the button that opens the menu. */
  title?: string;
  /** single_select: the menu. */
  sections?: InteractiveListSection[];
  /** Raw native-flow button name, for any other flow (overrides the above). */
  name?: string;
  /** Raw native-flow button params JSON, used together with `name`. */
  buttonParamsJson?: string;
  /** Raw params object, serialised when `buttonParamsJson` is not set. */
  params?: Record<string, unknown>;
}

/** A location shown in a header. */
export interface InteractiveLocation {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
  url?: string;
  thumbnail?: Buffer;
}

/** A header: a title, a subtitle and at most one image, video, document or location. */
export interface InteractiveHeader {
  title?: string;
  subtitle?: string;
  image?: MediaSource;
  video?: MediaSource;
  /** Needs `mimetype`; `fileName` names it. */
  document?: MediaSource;
  mimetype?: string;
  fileName?: string;
  location?: InteractiveLocation;
  /** JPEG shown when the header has no media. */
  thumbnail?: Buffer;
}

export interface InteractiveSendOptions extends SendOptions {
  /** Main body text of the card. */
  body?: string;
  /** Alias for `body`. */
  text?: string;
  /** Small grey text under the buttons. */
  footer?: string;
  /** Header: title, subtitle and one image, video, document or location. */
  header?: InteractiveHeader;
  /** Bold title shown above the body (same as `header.title`). */
  title?: string;
  /** Subtitle shown under the title (same as `header.subtitle`). */
  subtitle?: string;
  /** Header image (same as `header.image`). */
  image?: MediaSource;
  /** Up to 10 quick replies, or up to 3 link / call / copy / list / location buttons. */
  buttons: InteractiveButton[];
  /** Raw messageParamsJson of the native flow. */
  messageParamsJson?: string;
}

export interface ListSendOptions extends SendOptions {
  /** Main text. */
  body?: string;
  text?: string;
  /** Label of the button that opens the menu. Default `Select`. */
  buttonText?: string;
  sections: InteractiveListSection[];
  /** Bold title above the text. */
  title?: string;
  footer?: string;
  /** Send the older listMessage instead of a single_select flow. */
  legacy?: boolean;
}

export interface CarouselCard {
  /** Needs an image or a video. */
  header?: InteractiveHeader;
  /** Same as `header.image`. */
  image?: MediaSource;
  /** Same as `header.video`. */
  video?: MediaSource;
  /** Same as `header.title`. */
  title?: string;
  body?: string;
  footer?: string;
  buttons: InteractiveButton[];
}

export interface CarouselSendOptions extends SendOptions {
  /** Text above the cards. */
  body?: string;
  text?: string;
  footer?: string;
  /** 1 to 10 cards. */
  cards: CarouselCard[];
  /** 1 = horizontal cards (HSCROLL_CARDS), 2 = album images (ALBUM_IMAGE). */
  cardType?: 1 | 2;
}

export interface ButtonsSendOptions extends SendOptions {
  body?: string;
  text?: string;
  footer?: string;
  /** A title, or one image, video, document or location. */
  header?: InteractiveHeader;
  /** 1 to 3 reply buttons. */
  buttons: Array<{ id: string; text: string }>;
}

export interface TemplateButton {
  type?: 'quick_reply' | 'url' | 'call';
  text: string;
  id?: string;
  url?: string;
  phoneNumber?: string;
  phone?: string;
}

export interface TemplateSendOptions extends SendOptions {
  body?: string;
  text?: string;
  footer?: string;
  header?: InteractiveHeader;
  /** 1 to 3 buttons. */
  buttons: TemplateButton[];
  templateId?: string;
}

export interface InteractiveResponseSendOptions extends SendOptions {
  /** The flow name, e.g. `galaxy_message`. */
  name: string;
  /** Serialised as JSON when `paramsJson` is not set. */
  params?: Record<string, unknown>;
  paramsJson?: string;
  /** Defaults to 1. */
  version?: number;
  /** Text shown in the reply bubble. */
  body?: string;
}

/** The choice someone made on buttons, a list, a template, a carousel or a flow. */
export interface InteractiveResponse {
  /** buttons, template (also carousel and quick replies), list or native_flow. */
  kind: 'buttons' | 'template' | 'list' | 'native_flow';
  /** The id of the button or row (params.id for a flow). */
  id: string;
  /** The label shown, or the row title. */
  text: string;
  /** template: position of the button. */
  index?: number;
  /** template: the carousel card it came from. */
  carouselCardIndex?: number;
  /** list: the row description. */
  description?: string;
  /** native_flow: the flow name. */
  name?: string;
  version?: number;
  paramsJson?: string;
  params?: unknown;
  /** The message that was answered. */
  quotedId?: string;
  quotedParticipant?: string;
}

export interface DocumentSendOptions extends SendOptions {
  fileName?: string;
  title?: string;
  mimetype?: string;
}

export interface AudioSendOptions extends SendOptions {
  /** Send as a push-to-talk voice note. No waveform is included. */
  ptt?: boolean;
  mimetype?: string;
  seconds?: number;
}

export interface VideoSendOptions extends MediaSendOptions {
  /** Send as a GIF — labelled mediatype `gif` rather than `video`. */
  gifPlayback?: boolean;
  /** Send as a round video. */
  ptv?: boolean;
}

export interface EventDetails {
  name: string;
  /** A Date, or seconds since 1970. */
  startTime: Date | number;
  endTime?: Date | number;
  description?: string;
  location?: string | { name?: string; address?: string; latitude?: number; longitude?: number };
  /** Make a call link for the event. */
  call?: 'audio' | 'video';
  /** A link of one's own instead. */
  joinLink?: string;
  /** Remind the guests this many seconds before it starts. */
  reminder?: number;
  extraGuestsAllowed?: boolean;
  isScheduleCall?: boolean;
}

/** An event message: one received, or one of ours with `fromMe`. */
export interface EventTarget {
  id: string;
  /** Who sent it; not needed when `fromMe`. */
  sender?: Jid;
  fromMe?: boolean;
  /** Looked up among the secrets the client keeps when omitted. */
  messageSecret?: Buffer;
}

export interface BroadcastList {
  jid: Jid;
  name: string;
  /** LIDs. */
  recipients: Jid[];
  createdAt: number;
}

export interface StickerPack {
  name: string;
  publisher: string;
  description?: string;
  /** PNG or WebP; the first sticker when left out. */
  cover?: MediaSource;
  /** 1 to 60 WebP files of at most 1 MB, each with up to 3 emojis. */
  stickers: Array<MediaSource | { data: MediaSource; emojis?: string[]; label?: string }>;
  /** Letters, digits, `-` and `_`; made up when left out. */
  id?: string;
}

export interface LocationSendOptions extends SendOptions {
  name?: string;
  address?: string;
  url?: string;
  isLive?: boolean;
  accuracyInMeters?: number;
  /** Map image for the bubble; WhatsApp draws a blank card without one. */
  thumbnail?: Buffer;
  jpegThumbnail?: Buffer;
}

/** What every `send*` call resolves to once the server has acked the stanza. */
/**
 * What a send resolves with once the server has acknowledged it. A companion's
 * send rejects when no acknowledgement comes within 75 seconds (status 408,
 * with the id on `err.messageId`): it may or may not have been delivered.
 */
export interface SendResult {
  id: string;
  /** `'sent'` on a normal send; `'deleted_locally'` from a local-only delete. */
  status: string;
}

export interface PollSendResult extends SendResult {
  /** 32-byte secret needed to decrypt incoming votes. */
  encKey: Buffer;
  /** The same value under the name the protocol uses. */
  messageSecret: Buffer;
}

/** What a message was a reply to, and who it mentioned. */
export interface DecodedContextInfo {
  /** Id of the quoted message. */
  stanzaId?: string;
  /** Who wrote the quoted message. */
  participant?: Jid;
  remoteJid?: Jid;
  mentionedJid?: Jid[];
  /** The message was forwarded, and how many times over. */
  isForwarded?: boolean;
  forwardingScore?: number;
  /** The quoted message, decoded the same way as any other. */
  quotedMessage?: DecodedMessage;
  /** The quoted message's raw protobuf bytes, for re-encoding it verbatim. */
  quotedMessageRaw?: Buffer;
  /**
   * The chat's disappearing-messages timer in force when this was sent, in seconds.
   * Absent when the message had none: zero is left out rather than reported.
   */
  expiration?: number;
}

export interface DecodedBase {
  type: string;
  /** Present when the message quoted another or carried mentions. */
  contextInfo?: DecodedContextInfo;
  /**
   * The message arrived inside a view-once envelope. The content is decoded
   * normally — media included — this only records how it was sent.
   */
  viewOnce?: boolean;
  /** The message belongs to a chat with disappearing messages turned on. */
  ephemeral?: boolean;
  /** The message is the new text of an edit. */
  edited?: boolean;
  /** Posted as a group's status. */
  groupStatus?: boolean;
  /** Sent covered, to be tapped open. */
  spoiler?: boolean;
  /** Addressed to a bot in the chat. */
  botInvoke?: boolean;
  /**
   * On a text message that quoted a link, the downloadable preview image.
   * Fetch it with `downloadThumbnail()`.
   */
  thumbnail?: LinkThumbnail;
  /**
   * Present only on a message this account sent from one of its other devices.
   * The stanza names us as the sender, so the chat it belongs to is written
   * here and nowhere else.
   */
  deviceSentMeta?: DeviceSentMeta;
  [key: string]: any;
}

/** The downloadable preview image on a message that quoted a link. */
export interface LinkThumbnail {
  directPath: string;
  mediaKey: Buffer;
  thumbnailSha256: Buffer | null;
  thumbnailEncSha256: Buffer | null;
}

export interface PollVoteOptions {
  /** The poll's 32-byte message secret — what `sendPoll` returned. Looked up among
   *  the secrets the client keeps when omitted. */
  encKey?: Buffer;
  /** Who cast the vote. Defaults to the message's `participant`, then `from`. */
  voter?: Jid;
  /** Who sent the poll. Defaults to what the vote's message key names. */
  pollSender?: Jid;
  /** The poll's options, so the choices come back as text rather than hashes. */
  options?: string[];
}

export interface PollVoteResult {
  /** The chosen options as text. Empty unless `options` was passed. */
  selected: string[];
  /** SHA-256 of each chosen option, always present. */
  selectedHashes: Buffer[];
  /** When the vote was cast, in ms, when the sender said. */
  votedAt: number | null;
}

/** What a `DeviceSentMessage` envelope said about the message inside it. */
export interface DeviceSentMeta {
  /** The chat the message was originally addressed to. */
  destinationJid?: Jid;
  /** Hash of the participant list the sending device used, when it set one. */
  phash?: string;
  /**
   * The message the envelope wrapped, as the bytes it came in. Whatever the
   * decoder understood of it, a store that records what this account sent from
   * another device can keep it verbatim.
   */
  messageRaw?: Buffer;
}

export interface DecodedText extends DecodedBase {
  type: 'text';
  text: string;
}

export interface DecodedMedia extends DecodedBase {
  type: 'image' | 'video' | 'audio' | 'voice' | 'document' | 'sticker';
  url: string;
  mimetype: string;
  mediaKey: Buffer;
  directPath: string;
  caption?: string;
  fileName?: string;
  /** On a video recorded as a round video note. */
  ptv?: boolean;
}

/** What the server said beside the number when it refused a login. Only what it sent is there. */
export interface LoginRefusalDetails {
  message?: string;
  violationType?: string;
  violationReason?: string;
  appealToken?: string;
  url?: string;
}

export interface DecodedReaction extends DecodedBase {
  type: 'reaction';
  /** Empty when the reaction was taken back. */
  emoji: string;
  /** The message reacted to. */
  key?: { remoteJid: Jid; fromMe: boolean; id: string; participant?: Jid };
  senderTimestampMs?: number;
}

export interface DecodedLocation extends DecodedBase {
  type: 'location';
  latitude: number;
  longitude: number;
  name: string;
  address: string;
  url: string;
}

export interface DecodedContact extends DecodedBase {
  type: 'contact';
  displayName: string;
  vcard: string;
}

/** Several contacts sent as one message. */
export interface DecodedContacts extends DecodedBase {
  type: 'contacts';
  displayName: string;
  contacts: Array<{ displayName: string; vcard: string }>;
}

export interface DecodedLiveLocation extends DecodedBase {
  type: 'liveLocation';
  latitude: number;
  longitude: number;
  accuracyInMeters?: number;
  caption?: string;
  sequenceNumber?: number;
  jpegThumbnail?: Buffer | null;
}

export interface DecodedEvent extends DecodedBase {
  type: 'event';
  name: string;
  description?: string;
  location?: { latitude: number; longitude: number; name: string; address: string } | null;
  joinLink?: string;
  /** Unix timestamps, seconds; `0` when not set. */
  startTime?: number;
  endTime?: number;
  isCanceled?: boolean;
  extraGuestsAllowed?: boolean;
  isScheduleCall?: boolean;
  /** Seconds before the start at which guests are reminded; null without a reminder. */
  reminder?: number | null;
}

/** Announces how many photos and videos follow, each as a message of its own. */
export interface DecodedAlbum extends DecodedBase {
  type: 'album';
  expectedImageCount: number;
  expectedVideoCount: number;
}

export interface DecodedGroupInvite extends DecodedBase {
  type: 'groupInvite';
  groupJid: Jid;
  inviteCode: string;
  inviteExpiration: number;
  groupName: string;
  jpegThumbnail: Buffer | null;
  caption: string;
  isCommunity: boolean;
}

export interface DecodedProtocol extends DecodedBase {
  type: 'protocol';
  subtype: string;
  /**
   * The protocol message's type as the number it arrived as (`0` revoke, `3`
   * ephemeral setting, `14` edit, …); `subtype` is only its name, and a type the
   * decoder has no name for becomes a bare string of the number.
   */
  protocolType?: number;
  /** The message a revoke or an edit acts on. Absent when the protocol message names none. */
  key?: { remoteJid: Jid; fromMe: boolean; id: string; participant?: Jid };
  /** For an ephemeral setting: how long messages now live, in seconds. `0` means they no longer disappear. */
  ephemeralExpiration?: number;
  /** For an edit: the new content, a `Message`, as the bytes it came in. */
  editedMessageRaw?: Buffer;
  /** For an edit: the new content, decoded like any message (`editedMessage.text`). */
  editedMessage?: DecodedMessage;
}

/** A message the decoder has no shape for: its name and the whole `Message` as it came. */
export interface DecodedUnknown extends DecodedBase {
  type: 'unknown';
  name?: string;
  raw?: Buffer;
}

export type DecodedMessage =
  | DecodedText
  | DecodedMedia
  | DecodedReaction
  | DecodedLocation
  | DecodedContact
  | DecodedContacts
  | DecodedLiveLocation
  | DecodedEvent
  | DecodedAlbum
  | DecodedGroupInvite
  | DecodedProtocol
  | DecodedBase;

/** The stage a call is at, from the child tag inside the `<call>` stanza. */
export type CallStatus =
  | 'offer' | 'offer_notice' | 'ringing' | 'accept'
  | 'preaccept' | 'transport' | 'terminate' | 'reject' | 'unknown';

/** The payload of the `call` event. */
export interface CallEvent {
  /** Who the stanza came from. Equals `creator` on a one-to-one call. */
  from: Jid;
  /** The call id — what `rejectCall` needs. `null` on a stanza that names none. */
  id: string | null;
  /** `'ringing'` is the `relaylatency` stanza, under the name it has always had. */
  status: CallStatus;
  /** The child tag verbatim, so a stage not in `CallStatus` is still readable. */
  tag: string;
  /** The account that placed the call. Differs from `from` in a group. */
  creator: Jid;
  /** The creator's other name — phone JID for a LID creator, and the reverse. */
  creatorAlt: Jid | null;
  /** The group the call is in, when it is a group call. */
  groupJid: Jid | null;
  /** The caller's platform, on the stanzas that carry it. */
  platform: string | null;
  /** The caller's client version, on the stanzas that carry it. */
  version: string | null;
  /** Why the call ended, on a `terminate`. */
  reason: string | null;
  /** Unix timestamp, seconds. */
  ts: number;
  /** Raw binary node. */
  node: any;
}

/**
 * The payload of the `message` event.
 *
 * It arrives in one of three shapes, so `decoded` and `text` are each optional
 * and you should check before reading either:
 *
 *  - a plaintext body that was never Signal-encoded — carries `text`, no `decoded`
 *  - a decoded direct message                       — carries `decoded`
 *  - a decoded group message                        — carries `decoded` and `isGroup`
 */
export interface IncomingMessage {
  id: string;
  /** Sender JID — may be a LID. Read `node.attrs.sender_pn` for the phone JID. */
  from: Jid;
  /** Group member JID; equals `from` in DMs. */
  participant: Jid;
  /** Unix timestamp, seconds. */
  ts: number;
  /** Raw binary node. `node.attrs.sender_pn` holds the real phone JID. */
  node: any;
  /** The structured payload. Absent on the plaintext-body variant. */
  decoded?: DecodedMessage | null;
  /** Raw body text. Present only on the plaintext-body variant. */
  text?: string | null;
  /** `true` on a group message. */
  isGroup?: boolean;
  /**
   * `true` when this account sent the message from another of its devices and
   * the server echoed it back here.
   */
  fromMe?: boolean;
  /**
   * The conversation the message belongs to, whichever direction it went, and
   * without a device number, which `from` keeps. For one of our own messages it
   * is who we sent it to, which `from` cannot say.
   */
  chat?: Jid;
  /** The name the sender goes by. */
  pushName?: string | null;
  /** The phone's copy of a message this device could not open. */
  resentByPhone?: boolean;
  /** The encoded Message as it was sent; not listed when the event is printed. */
  readonly raw?: Buffer;
  /** `true` on a channel post; the four fields below come only with it. */
  newsletter?: boolean;
  /** The post's number in the channel, which the newsletter methods take. */
  serverId?: number | null;
  viewsCount?: number;
  reactionCounts?: Record<string, number> | null;
}

// ────────────────────────────────────────────────────────────────────────────
// Groups
// ────────────────────────────────────────────────────────────────────────────

export interface GroupAddRequest {
  code: string;
  expiration: number;
}

/** One participant's outcome. Stringifies to its JID. */
export declare class GroupParticipantResult {
  jid: Jid;
  /** `'200'` when the action went through. */
  status: string;
  /** `null` on success. */
  error: number | null;
  admin: 'admin' | 'superadmin' | null;
  phoneNumber: Jid | null;
  lid: Jid | null;
  displayName: string | null;
  /** Present only on an add refused for privacy: the code an invitation is built from. */
  addRequest: GroupAddRequest | null;
  /** `true` when this add was refused but a personal invitation could be sent. */
  invited?: boolean;
  inviteError?: string;
  readonly ok: boolean;
  readonly needsInvite: boolean;
  toString(): string;
}

/** A pending join request. Stringifies to its JID. */
export declare class GroupJoinRequest {
  jid: Jid;
  /** Unix seconds, or `0` when the server did not say. */
  requestedAt: number;
  toString(): string;
}

export interface GroupParticipant {
  jid: Jid;
  role: 'admin' | 'superadmin' | 'member';
  isAdmin: boolean;
  isSuperAdmin: boolean;
  phoneNumber: Jid | null;
  lid: Jid | null;
  displayName: string | null;
  username: string | null;
}

export interface GroupMetadata {
  jid: Jid;
  subject: string;
  size: number;
  creation: number;
  creator: Jid | null;
  subjectTime: number;
  subjectBy: Jid | null;
  description: string | null;
  descriptionId: string | null;
  descriptionBy: Jid | null;
  descriptionByPn: Jid | null;
  descriptionTime: number;
  /** Disappearing-message timer in seconds; `0` when off. */
  ephemeral: number;
  onlyAdminsSend: boolean;
  onlyAdminsEdit: boolean;
  joinApprovalMode: boolean;
  memberAddMode: 'admin_add' | 'all_member_add' | null;
  isCommunity: boolean;
  isCommunityAnnounce: boolean;
  linkedParent: Jid | null;
  /** Members' phone numbers hidden from each other. */
  isIncognito: boolean;
  /** The group has been taken down; every send is refused. */
  isSuspended: boolean;
  addressingMode: 'lid' | 'pn';
  participants: GroupParticipant[];
  [key: string]: any;
}

/** The same object `getGroupMetadata` gives. */
export interface GroupInviteInfo extends GroupMetadata {}

export type GroupSetting =
  | 'edit_group_info'
  | 'send_messages'
  | 'add_participants'
  | 'approve_participants'
  | 'report_to_admins';

export type GroupPolicy = 'admins' | 'all';

// ────────────────────────────────────────────────────────────────────────────
// Privacy / profile / account
// ────────────────────────────────────────────────────────────────────────────

export type PrivacyType =
  | 'last_seen'
  | 'profile_picture'
  | 'status'
  | 'online'
  | 'read_receipts'
  | 'groups_add'
  | 'call_add'
  | 'messages'
  | 'defense'
  | 'stickers';

export type PrivacyValue =
  | 'all'
  | 'contacts'
  | 'contact_blacklist'
  | 'contact_allowlist'
  | 'none'
  | 'match_last_seen'
  | 'known'
  | 'on_standard'
  | 'off'
  // Friendlier words, translated before sending.
  | 'on'
  | 'everyone'
  | 'nobody'
  | 'my_contacts'
  | 'contacts_except'
  | 'contact_whitelist'
  | 'same_as_last_seen'
  | 'last_seen'
  | 'standard';

export interface AbProps {
  /** Hash of the returned set. Sent back on the next sync to ask for a delta. */
  hash: string | null;
  abKey: string | null;
  /** Seconds the server suggests waiting before syncing again. */
  refresh: number | null;
  refreshId: string | null;
  /** Whether this reply named only what changed, rather than the whole table. */
  delta: boolean;
  /** Experiment values, keyed by their numeric config code. */
  props: { [configCode: string]: string };
  /** Telemetry sampling weights, keyed by their numeric event code. */
  sampling: { [eventCode: string]: number };
}

export interface ContactSyncResult {
  /** Numbers on WhatsApp, in the spelling they were passed in. */
  registered: string[];
  /** Numbers the server said are not on WhatsApp. */
  unregistered: string[];
  /** Each registered number mapped to the JID the server gave it. */
  jids: { [phone: string]: string };
}

export interface TosNoticesResult {
  /** Seconds the server suggests waiting before asking again. */
  refresh: number | null;
  notices: Array<{ id: string; accepted: boolean }>;
}

export interface EmailStatus {
  /** The bound address, or null when none is set. */
  email: string | null;
  /** Whether the address has been verified with a code. */
  verified: boolean;
  /** Whether ownership has been confirmed. */
  confirmed: boolean;
}

export interface TwoStepStatus {
  /** Whether a two-step (2FA) PIN is currently set on the account. */
  enabled: boolean;
  /** The recovery email bound alongside the PIN, or null. */
  email: string | null;
}

export interface TwoStepSetResult extends TwoStepStatus {
  /** True when an email was given: it was bound and a code was emailed to it. */
  emailCodeSent: boolean;
}

export interface TwoStepEmailVerifyResult {
  /** Whether the emailed code matched. */
  verified: boolean;
  /** Whether ownership was confirmed after the code matched. */
  confirmed: boolean;
  /** The bound address, read back after confirming; null when not verified. */
  email: string | null;
  /** Seconds the server asks to wait before another try, when it says. */
  waitTimeSeconds?: number;
}

export interface EmailVerifyResult {
  /** Whether the submitted code was accepted. */
  verified: boolean;
  /** Compatibility field; auto_verify belongs to binding, not the OTP verdict. */
  autoVerifyFailed: boolean;
  /** Compatibility field, always `null`; read the address with `getEmailStatus()`. */
  email: string | null;
  /** Server-provided retry delay when included in the verification response. */
  waitTimeSeconds?: number;
}

export interface PrivacySettings {
  lastSeen: string | null;
  profile: string | null;
  status: string | null;
  online: string | null;
  readReceipts: string | null;
  groupAdd: string | null;
  callAdd: string | null;
  messages: string | null;
  defense: string | null;
  stickers: string | null;
}

export interface StatusPrivacyEntry {
  type: 'contacts' | 'blacklist' | 'whitelist';
  isDefault: boolean;
  list: Jid[];
}

export interface BusinessProfile {
  jid: Jid;
  description: string | null;
  email: string | null;
  /** The first of `websites`. */
  website: string | null;
  websites: string[];
  address: string | null;
  /** The name of the first of `categories`. */
  category: string | null;
  categories: Array<{ id: string; name: string }>;
  businessHours: {
    timezone: string | null;
    config: Array<{ dayOfWeek: string | null; mode: string | null; openTime: string | null; closeTime: string | null }>;
  } | null;
}

/** A channel, as `createNewsletter` and `queryNewsletterMetadata` give it. */
export interface NewsletterInfo {
  jid: Jid | null;
  name: string | null;
  description: string | null;
  subscriberCount: number;
  /** Unix timestamp, seconds. */
  creationTime: number;
  inviteCode: string | null;
  verified: boolean;
  /** Ours in the channel: 'owner', 'admin', 'subscriber' or 'guest'. */
  role: string | null;
  muted: boolean | null;
}

export interface SessionAliveProbe {
  alive: boolean;
  status: string | null;
  /** The number this session is filed under locally. */
  current?: string;
  /** The number WhatsApp files the account under. */
  canonical?: string | null;
  /** `true` when the two differ — see `adoptCanonicalNumber`. */
  mismatch?: boolean;
  raw: any;
  error?: string;
}

/**
 * Whether linking a companion is known to be refused — see `getLinkingRestriction`.
 * Learned from a pair-device the server answered with 463 (account_reachout_restricted);
 * that refusal carries no end time, so `endsAt` is set only when the server pushed the
 * reach-out restriction with an end. In memory only.
 */
export interface LinkingRestrictionState {
  active: boolean;
  /** Milliseconds since the epoch; null when the server did not say. */
  endsAt: number | null;
  /** The refusal's error code (463) and text, from the last refusal. */
  code: number | null;
  text: string | null;
  /** When the last refusal was seen (ms); null before any. */
  observedAt: number | null;
}

/** The `<error code text>` a server refusal carried, on `PRIMARY_LINK_IQ_REJECTED` as `err.serverError`. */
export interface PrimaryLinkServerError {
  code: number | null;
  text: string | null;
}

/** Account restriction state — see `fetchReachoutTimelock`. */
export interface ReachoutTimelockState {
  active: boolean;
  endsAt: number | null;
  endsAtDate: Date | null;
  remainingMs: number;
  /** `HH:MM:SS`; hours are not wrapped at 24. */
  remaining: string;
  enforcementType: string;
  reason: string;
  /** `true` when the server said there is a restriction but withheld the end time. */
  expiryUnknown: boolean;
  checkedAt: number | null;
}

export interface CallLink {
  token: string;
  link: string;
  type: 'audio' | 'video';
}

export interface AppStateSyncResult {
  applied: number;
  collections: Record<string, {
    version?: number;
    applied?: number;
    skipped?: number;
    snapshot?: boolean;
    macOk?: boolean;
    /** The phone's own copy, asked for with `requestAppStateRecovery`. */
    recovery?: boolean;
    /** The server's error code, when it refused this collection. */
    error?: string;
    /** `0` when the server had nothing new; only `applied` comes with it. */
    patches?: number;
    /** The key this collection could not be read without; nothing else is set then. */
    waitingForKey?: string;
  }>;
  /** Present when the phone has not shared an app-state key yet. */
  waitingForKeys?: boolean;
}

export interface StatusContent {
  image?: MediaSource;
  video?: MediaSource;
  audio?: MediaSource;
  /** With `audio`: post it as a voice note. */
  ptt?: boolean;
  caption?: string;
  /** Text of a text status given as an object. */
  text?: string;
}

export interface StatusOptions extends SendOptions {
  /** ARGB background for a styled text status. */
  backgroundArgb?: number;
  font?: number;
  /** Post to an explicit list instead of the privacy-derived one. */
  recipients?: Jid[];
}

// ────────────────────────────────────────────────────────────────────────────
// History sync
// ────────────────────────────────────────────────────────────────────────────

export interface HistoryChat {
  id: Jid;
  name?: string;
  unreadCount: number;
  lastMsgTimestamp: number;
  messageCount: number;
}

export interface HistoryContact {
  id: Jid;
  name?: string;
  username?: string;
  pnJid?: Jid;
  lidJid?: Jid;
}

/** A call from the phone's own call log. Times are in seconds. */
export interface HistoryCall {
  callId: string | null;
  result: 'connected' | 'rejected' | 'cancelled' | 'accepted_elsewhere' | 'missed' | 'invalid'
    | 'unavailable' | 'upcoming' | 'failed' | 'abandoned' | 'ongoing' | string;
  callType: 'regular' | 'scheduled' | 'voice_chat' | string;
  startTime: number;
  duration: number;
  isIncoming: boolean;
  isVideo: boolean;
  isCallLink: boolean;
  creatorJid: Jid | null;
  groupJid: Jid | null;
  participants: Array<{ jid: Jid; result: string }>;
}

export interface HistorySyncResult {
  syncType: number;
  syncTypeName:
    | 'INITIAL_BOOTSTRAP'
    | 'RECENT'
    | 'FULL'
    | 'PUSH_NAME'
    | 'NON_BLOCKING_DATA'
    | 'ON_DEMAND'
    | string;
  progress: number;
  chunkOrder: number;
  chats: HistoryChat[];
  contacts: HistoryContact[];
  pushNames: Array<{ id: Jid; pushname: string }>;
  lidPnMappings: Array<{ lidJid: Jid; pnJid: Jid }>;
  /** Every conversation as decoded, its messages with their content. */
  conversations: any[];
  /** The statuses the phone still had, in the shape of a conversation's messages. */
  statuses: any[];
  calls: HistoryCall[];
  pastParticipants: Array<{ groupJid: Jid; participants: Array<{ jid: Jid; reason: 'left' | 'removed' | string; leftAt: number }> }>;
  inlineContacts: Array<{ pnJid: Jid | null; lidJid: Jid | null; fullName: string | null; firstName: string | null; username: string | null }>;
  nctSalt: Buffer | null;
  companionMetaNonce: string | null;
  globalSettings: {
    disappearingModeDuration?: number; disappearingModeTimestamp?: number;
    autoUnarchiveChats?: boolean; chatDbLidMigrationTimestamp?: number;
  } | null;
  /** The merged store; null for a sync type that carries no data. */
  merged: any;
}

export interface MediaRetryNotification {
  messageId: string;
  timestamp?: number | null;
  chatJid: Jid;
  fromMe: boolean;
  participant?: Jid | null;
  ciphertext?: Buffer | null;
  iv?: Buffer | null;
  /** Set instead of a payload when the phone no longer has the file either. */
  error?: { code: number } | null;
}

export interface MediaRetryResult {
  /** `true` only when the phone actually re-uploaded the file. */
  ok: boolean;
  /**
   * `MediaRetryNotification.result` — `1` is SUCCESS. `null` when the phone
   * answered with an error rather than a payload.
   */
  result: number | null;
  /**
   * Where the file was put back. **`null`, not absent**, whenever `ok` is
   * false — check it against `null`, or just read `ok`.
   */
  directPath: string | null;
  /** The message the retry was for. Absent when the phone answered an error. */
  stanzaId?: string;
  /** Set instead of a location when the phone no longer has the file either. */
  error?: any;
  [key: string]: any;
}

// ────────────────────────────────────────────────────────────────────────────
// Events
// ────────────────────────────────────────────────────────────────────────────

export interface WhalibmobEvents {
  primary_link_invitation: (event: PrimaryLinkInvitation) => void;
  /**
   * `awaiting_confirmation`: the approval went out. `history_uploading`: a
   * history too large to send inline starts going up as a blob of `bytes`,
   * which can take minutes; the bootstrap says nothing else until it is done.
   */
  primary_link_progress: (event:
    | { phase: 'awaiting_confirmation'; operationId: string }
    | { phase: 'history_uploading'; operationId: string; bytes: number }) => void;
  primary_linked: (event: { operationId: string; deviceId: number; keyIndex: number }) => void;
  primary_link_error: (event: { code: string; scope: string; operationId: string | null }) => void;
  connected: () => void;
  disconnected: () => void;
  reconnecting: (info: { attempt: number; delay: number }) => void;
  reconnected: () => void;
  close: () => void;
  error: (err: Error) => void;
  /**
   * `loggedOut` true: the session is gone. `willReconnect` false: the client has
   * stopped, because the refusal would be the same the next time.
   */
  auth_failure: (info: { reason: string; loggedOut: boolean; willReconnect: boolean; location: string | null; node?: any } & LoginRefusalDetails) => void;
  stream_error: (info: { reason: string; code: string | null; conflictType: string | null; childTag: string | null; node: any }) => void;
  /** Another client took the session over; this one has stopped. */
  connection_replaced: (info: { message: string }) => void;

  message: (msg: IncomingMessage) => void;
  /** `ids` holds every message the receipt covers; `id` is the first of them. */
  receipt: (r: { type: string; id: string; ids: string[]; from: Jid; participant: Jid | null; ts: number }) => void;
  /** `lastSeen` is in seconds, `null` when not told. */
  presence: (p: { from: Jid; available: boolean; lastSeen: number | null }) => void;
  /** Somebody is typing or recording, or stopped. */
  chat_presence: (p: { chat: Jid; participant: Jid; isGroup: boolean; state: 'composing' | 'paused' | string; media: string | null }) => void;
  /** Companion mode: the server holds this message back from linked devices. */
  message_unavailable: (m: {
    id: string; from: Jid; participant: Jid; chat: Jid; ts: number; fromMe: boolean; isGroup: boolean;
    /** `view_once`, or another reason the server gave; `null` when it gave none. */
    type: string | null; viewOnce: boolean; pushName: string | null; node: any;
  }) => void;
  /** Companion mode: the session file could not be read and was set aside; link again. */
  session_damaged: (s: { file: string; setAside: string[] }) => void;
  call: (c: CallEvent) => void;
  notification: (n: { type: string; attrs: any; node: any }) => void;
  /** `hide`: nothing a user would miss, such as a reaction or an edit. */
  decrypt_error: (e: { id: string; from: Jid; participant?: Jid; err: Error; hide?: boolean; node?: any }) => void;
  /** A contact's identity key changed; their sessions were dropped and will be rebuilt. */
  identity_change: (e: { jid: Jid; user: string; ts: number }) => void;
  session_refresh: (e: { node: any }) => void;

  group_update: (u: {
    type: string;
    groupJid: Jid;
    actor?: Jid;
    participants?: Jid[];
    subject?: string | null;
    description?: string | null;
    /** For `announce`, `restrict`, `membership_approval_mode` and `suspended`. */
    enabled?: boolean;
    /** For `invite`: the new invite code and link. */
    code?: string | null;
    link?: string | null;
    /** For `link` and `unlink`: `parent_group`, `sub_group` or `sibling_group`. */
    linkType?: string | null;
    linkedGroup?: { jid: Jid; subject: string | null; isCommunityAnnounce: boolean } | null;
    /** For `create`, `unlink` and `delete`. */
    reason?: string | null;
    /** For `create`: the group, as `getGroupMetadata` describes it. */
    metadata?: any;
    /** Seconds, for `ephemeral`; 0 when turned off. */
    expiration?: number;
    /** `all_member_add` or `admin_add`, for `member_add_mode`. */
    mode?: string | null;
    timestamp?: number;
  }) => void;

  chat_read: (u: { jid: Jid; read: boolean; remote?: boolean; synced?: boolean }) => void;
  chat_muted: (u: { jid: Jid; muted: boolean; until?: number; remote?: boolean; synced?: boolean }) => void;
  chat_pinned: (u: { jid: Jid; pinned: boolean; remote?: boolean; synced?: boolean }) => void;
  chat_archived: (u: { jid: Jid; archived: boolean; remote?: boolean; synced?: boolean }) => void;
  chat_removed: (u: { jid: Jid; kind: string; remote: boolean }) => void;
  message_starred: (u: {
    msgId: string; chatJid: Jid; starred: boolean;
    fromMe?: boolean; remote?: boolean; synced?: boolean;
  }) => void;
  contact_update: (u: {
    jid: Jid; name: string | null; firstName: string | null; lid: Jid | null;
    username: string | null; removed: boolean; remote: boolean;
  }) => void;
  push_name_update: (u: { name: string | null; remote?: boolean }) => void;

  blocklist: (b: { action: string | null; dhash: string | null; prevDhash: string | null; changes: Array<{ jid: Jid; action: string | null }> }) => void;
  /** A terms notice was accepted or cleared elsewhere. */
  tos_notices: (t: { notices: Array<{ id: string; accepted: boolean }> }) => void;
  privacy_settings: (p: { changes: any; settings: PrivacySettings }) => void;

  app_state_sync: (r: AppStateSyncResult) => void;
  app_state_mutation: (m: { collection: string; index: any; action: any; removed: boolean; version?: number }) => void;
  app_state_key_missing: (m: { collection: string; keyId: string }) => void;
  app_state_keys: (m: { keys: any[] }) => void;

  account_restriction: (r: ReachoutTimelockState & { source: 'notification' | 'query' }) => void;
  /** A pair-device was refused with 463, an end time became known, or the restriction ended. */
  linking_restriction: (r: LinkingRestrictionState) => void;

  history_sync: (r: HistorySyncResult) => void;
  /** `msgId` names the message that announced the chunk, for `sendHistorySyncServerErrorReceipt`. */
  history_sync_error: (e: { err: Error; notification: any; msgId: string }) => void;
  /**
   * The primary message store could not open, or could not take a record.
   * Messaging carries on; a store that did not open stays off until the next
   * login. `code` is `PRIMARY_MESSAGE_STORE_*`.
   */
  primary_message_store_error: (e: { code: string; op: string; err: Error }) => void;
  media_retry: (n: MediaRetryNotification) => void;

  /** Companion mode: a pairing code was requested. */
  pairing_code: (p: { code: string; phoneNumber: string }) => void;
  /** Companion mode: a QR is ready to render; fires again on each rotation. */
  qr: (q: { qr: string; ref: string; ttlMs: number; remaining: number }) => void;
  qr_timeout: () => void;
  pair_device: (p: { refs: string[] }) => void;
  paired: (p: { jid: Jid; lid: Jid; deviceIndex: number; platform: string }) => void;
  /** Companion mode: a pair-success was turned down, here or by `prePair`. `error` fires too. */
  pair_error: (p: { jid: Jid | null; lid: Jid | null; platform: string | null; err: Error }) => void;

  /** A keepalive ping went unanswered. A companion dials again after three silent minutes. */
  keepalive_timeout: (k: { errorCount: number; lastSuccess: number | null }) => void;
  /** The first keepalive answered after one or more were missed. */
  keepalive_restored: (k: { missed: number }) => void;
  /** What the server is about to replay from while this client was away. */
  offline_sync_preview: (o: { total: number; appDataChanges: number; messages: number; notifications: number; receipts: number }) => void;
  /** The replay is done; what arrives from here on is live. */
  offline_sync_completed: (o: { count: number }) => void;
  /** The account is temporarily banned; the session survives. */
  temporary_ban: (b: { code: string | null; expireSecs: number | null; expiresAt: number | null } & LoginRefusalDetails) => void;
  /** The QR was scanned by a phone with multi-device turned off. */
  qr_scanned_without_multidevice: (e: Record<string, never>) => void;
  /** Our own picture, changed elsewhere, comes with no author and no `pictureId`. */
  picture_update: (p: { jid: Jid; author: Jid | null; removed: boolean; pictureId: string | null; ts: number }) => void;
  about_update: (a: { jid: Jid; about: string; ts: number }) => void;
  newsletter_live_update: (u: { jid: Jid; ts: number; messages: NewsletterMessage[] }) => void;
  label_edit: (l: { labelId: string; name: string; color: number; deleted: boolean; remote?: boolean; synced?: boolean }) => void;
  label_association: (l: { labelId: string; jid: Jid; msgId: string | null; labeled: boolean; remote?: boolean; synced?: boolean }) => void;
  message_deleted_for_me: (m: { jid: Jid; msgId: string; fromMe: boolean; deleteMedia: boolean; remote?: boolean; synced?: boolean }) => void;
  status_muted: (s: { jid: Jid; muted: boolean; remote?: boolean }) => void;
  unarchive_chats_setting: (s: { unarchiveChats: boolean; remote?: boolean }) => void;
  /** Companion mode: the account can be linked with a passkey. Answer with `sendPasskeyResponse`. */
  passkey_request: (p: { publicKey: PasskeyRequestOptions }) => void;
  /**
   * Companion mode: the code to compare with the phone. Unless `autoConfirmed`,
   * call `sendPasskeyConfirmation` once the owner says it matches.
   */
  passkey_confirmation: (p: { code: string; skipHandoffUx: boolean; autoConfirmed: boolean }) => void;
  /** Companion mode: a passkey step failed. `continuation` is false for the request itself. */
  passkey_error: (p: { err: Error & { code?: string }; continuation: boolean }) => void;
  restart_required: (r: { reason?: string }) => void;
  web_ready_for_pairing: () => void;

  /** The server refused the client itself — `405` means the announced version is not accepted. */
  client_rejected: (r: { reason: string; location: string | null; message: string; node: any }) => void;
  version_update: (v: { from: string | null; to: string; source: string }) => void;
  /** A companion session received the NCT salt (over app state) that cstoken is derived from. */
  nct_salt: (s: { bytes: number }) => void;
  apk_material_stale: (m: { materialVersion: string; liveVersion: string; hint?: string }) => void;
  number_corrected: (n: { from: string; to: string; reason: string }) => void;

  username_update: (u: { jid: Jid; username: string | null; own: boolean }) => void;
  mex_notification: (m: { opName: string; data: any }) => void;
  media_conn: (m: any) => void;
  media_conn_error: (e: any) => void;
  node: (n: any) => void;
  node_error: (e: any) => void;
  iq: (n: any) => void;
  ib: (n: any) => void;
  md_msg_hist: (n: any) => void;
  skdm_error: (e: any) => void;
}

// ────────────────────────────────────────────────────────────────────────────
// Client
// ────────────────────────────────────────────────────────────────────────────

/** Public SDK binding only; never pass a companion private key. */
export interface PrimaryCompanionProof {
  jid: string; lid: string; details: Buffer;
  accountSignatureKey: Buffer; accountSignature: Buffer; deviceSignature: Buffer;
}
export interface PrimaryADVState {
  rawId: number; currentIndex: number; timestamp: number; validIndexes: number[];
}
/** Decode only public browser binding fields; reconcilePrimaryLink still verifies them. */
export declare function parseWhatsAppWebPublicProof(input: string | unknown): PrimaryCompanionProof;
export interface PrimaryLinkInvitation {
  id: string; expiresAt: number;
  /**
   * First 8 hex characters of sha256 over the companion's raw 32-byte noise key.
   * Requests from one browser share it; a different companion has a different one.
   * A fingerprint only, never authorization. null if the stored invitation has no usable noise key.
   */
  companion: string | null;
}
export interface PrimaryLinkResult {
  status: 'linked' | 'awaiting_confirmation'; operationId: string;
  deviceId?: number; keyIndex?: number;
}
export interface PrimaryLinkCommonOptions {
  expectedNoiseKey?: Buffer; expectedIdentityKey?: Buffer;
  timeoutMs?: number; signal?: AbortSignal;
  getCompanionProof?: (context: { operationId: string }) => Promise<PrimaryCompanionProof>;
}
/**
 * Who holds a primary link journal, as its lock file says. `legacy` is a lock in
 * the older bare-pid format, or one that cannot be read: only `pid` (if any) and
 * `at` (the file's mtime) are known. `err.holder` on PRIMARY_LINK_STORE_BUSY,
 * which is always set: null only when no holder could be read at all.
 */
export interface PrimaryLinkHolder {
  v: number; pid: number | null; host: string | null; bootId: string | null;
  /** Linux only: the holder's start time, field 22 of /proc/<pid>/stat. */
  procStart: string | null;
  token: string | null; gen: number | null; at: number | null;
  /** Linux only: the holder's pid namespace. */
  pidNs: string | null;
  legacy: boolean;
  /**
   * Only on `err.holder`, when what stood in the way was the takeover mutex
   * (`<lock>.takeover`) rather than the lock: the record is then the mutex's
   * writer, a recovery in progress or one that died mid-way (`legacy` if the
   * mutex is empty or unreadable).
   */
  mutex?: true;
}
export interface PrimaryLinkOptions extends PrimaryLinkCommonOptions { invitationId: string; }
export interface PrimaryCodeLinkOptions extends PrimaryLinkCommonOptions {
  /** Optional only when exactly one unexpired invitation is available. */
  invitationId?: string;
  /** 0 disables waiting; default 45000 ms, within the overall timeoutMs. */
  waitMs?: number;
}
/** The history a primary hands a new companion, in the shape of the primary message store's snapshot(). */
export interface PrimaryHistorySnapshot {
  /** The store's event sequence number this snapshot is as of; a delta sends what came after it. */
  seq: number;
  chats: Array<{ id: string; name?: string; pnJid?: string; lidJid?: string; conversationTimestamp?: number; unreadCount?: number; ephemeral?: { seconds: number; setAt?: number } }>;
  records: Record<string, Array<{ id: string; seq: number; fromMe: boolean; ts: number; status?: number; participant?: string; pushName?: string; raw?: Buffer; tombstone?: string; edited?: number; expiration?: number }>>;
  pushNames: Array<{ id: string; pushname: string }>;
  capture?: object; losses?: object[]; retained?: object; counts?: { chats: number; records: number };
}
/** What an md-msg-hist upload stored: the encrypted blob the notification points to. */
export interface PrimaryHistoryUpload {
  directPath: string; mediaKey: Buffer; fileSha256: Buffer; fileEncSha256: Buffer; fileLength: number;
}
export interface PrimaryBootstrapOptions {
  /** 'store' reads this client's primary message store (PRIMARY_MESSAGE_STORE_DISABLED without one). */
  history: 'store' | (() => PrimaryHistorySnapshot | Promise<PrimaryHistorySnapshot>);
  /** Used for a history above 64 KiB deflated and for the RECENT chunk that follows every history. Defaults to the md-msg-hist media upload. */
  upload?: (bytes: Buffer) => Promise<PrimaryHistoryUpload>;
  /** Continue a recorded attempt after its last accepted step, with the bytes it pinned. */
  resume?: boolean;
  /** With resume: send again, under the recorded message id, a step whose ACK never came. A refused step is never sent again. */
  resendUncertain?: boolean;
  /**
   * Put what reached the store since the history was pinned into the RECENT chunk that follows it: only the chats with
   * something new and the push names of those chats and senders. Experimental: Web reads a RECENT chunk as older
   * messages, so it does not show newer ones from it; leave it off unless you are testing it.
   */
  delta?: boolean;
  /** Retry a key share the server refused with 479, once, with the same key. */
  recoverRejected?: boolean;
  signal?: AbortSignal;
  /** Time for the bootstrap, the history upload aside: 1000 to 90000 ms, default 90000 (PRIMARY_LINK_TIMEOUT). */
  timeoutMs?: number;
  /**
   * Time for the history upload, which runs on a clock of its own: 1000 to 3600000 ms. Default: a minute, and a
   * second more for each 16 KiB of the history, at most 20 minutes (PRIMARY_BOOTSTRAP_UPLOAD_TIMEOUT).
   */
  uploadTimeoutMs?: number;
}
export interface PrimaryBootstrapResult {
  status: 'sent';
  /** first: a new key and the push-name patch. relink: our existing key, its patch already on the server. */
  mode: 'first' | 'relink';
  operationId: string;
  /**
   * What went over, counted as exported (records the export leaves out are not counted). losses: how many loss
   * records the snapshot held (a run of messages seen but not stored, or a time the store was not capturing);
   * evicted: messages its limits dropped; captureOrigin: how the store's capture began. null where the history
   * provider does not say. Non-zero losses or evictions mean the history is partial.
   */
  history: { chats: number; records: number; bytes: number; inline: boolean; losses: number | null; evicted: number | null; captureOrigin: string | null };
  /** records counted as exported; null without a delta. */
  delta: null | { records: number };
}

/**
 * What would be sent from the primary store, and how it falls short. Counts, a range of timestamps and the store's
 * own loss list: never message content, chat ids or names.
 */
export interface PrimaryHistoryCoverage {
  /** The store is on. Always true here: with no store there is no history, and `history` is null. */
  enabled: boolean;
  capture: {
    /** Milliseconds since the epoch the store began capturing. */
    since: number | null;
    /** `'registration'` for a store that has kept everything since the account was registered; `'enabled'` for one switched on later. */
    origin: string | null;
    /** The login count the store last saw. */
    lc: number | null;
  };
  /** Chats the store holds. */
  chats: number | null;
  /** Records the store holds, tombstones included. */
  records: number | null;
  retained: {
    /** Messages the store let go of to stay within its limits; null if it did not say. */
    evicted: number | null;
    /** The oldest and newest timestamp, in seconds, among the stored records; null when it holds none. */
    from: number | null;
    to: number | null;
  };
  /** As the store reports them: message ids seen and not kept (`ids`), or a window, in milliseconds, nothing was kept for (`from`/`to`). */
  losses: Array<{ reason: string | null; ids?: string[]; from?: number; to?: number }>;
}
/** One reason a link would not complete, found before it is approved. The codes are stable. */
export type PrimaryLinkBlocker =
  | { code: 'PRIMARY_LINK_ACCOUNT_REQUIRED'; detail: { registered: boolean; phoneOk: boolean } }
  | { code: 'PRIMARY_LINK_RECONCILIATION_REQUIRED'; detail: {
      phase: string; startedAt: number | null; ageMs: number | null;
      /** `retireAbsentPrimaryLink()` will retire this hold: an unfinished approval at least five minutes old. */
      retirable: boolean } }
  | { code: 'PRIMARY_BOOTSTRAP_EXISTING_COMPANIONS_UNSUPPORTED'; detail: { companions: number | null } }
  | { code: 'PRIMARY_BOOTSTRAP_FOREIGN_STATE'; detail: {
      reasons: Array<'local_keys' | 'server_unknown' | 'server_foreign' | 'server_unverified' | 'local_state' | 'local_history' | 'local_unknown'>;
      serverVersion: number | null } }
  | { code: 'PRIMARY_BOOTSTRAP_NAME_REQUIRED'; detail: { maxLength: number } }
  | { code: 'PRIMARY_MESSAGE_STORE_DISABLED'; detail: { reason: 'disabled' | 'unreadable'; code?: string } };
/** `getPrimaryLinkStatus()`: the link journal's non-secret state, with a fresh device list. */
export interface PrimaryLinkStatus {
  hasADV: boolean;
  /** A companion proof was reconciled (`committed`) and the device list still agrees. */
  confirmed: boolean;
  phase: string;
  startedAt: number | null;
  /** How the companion was approved; null before an approval, or for a journal that did not record it. */
  method: 'code' | 'qr' | null;
  /** When the approval went through (milliseconds since the epoch); null before that, or for an older journal. */
  linkedAt: number | null;
  expectedDeviceId: number | null;
  /** The companion this link made, once a reconciled proof or the bootstrap (device list and identity key) has tied it down. */
  deviceId: number | null;
  bootstrapPhase: string | null;
  bootstrap?: { phase: string; errorCode: string | null; iq: object | null; /** Whether a resume can go on from here: false once sent, or once a step was refused. */ resumable: boolean; remote?: object };
  /** What the history handed over held, recorded when it was sent; null until then. */
  delivered: { chats: number; records: number } | null;
  devices: Array<{ deviceId: number; keyIndex: number }>;
}
/** What `getPrimaryLinkReadiness()` finds out before a link is approved. */
export interface PrimaryLinkReadiness {
  /** No blocker. Whether `needsConfirmation` is set is a separate question. */
  ready: boolean;
  /** What the bootstrap would run as: `first`, or `relink` over our own earlier state. Null when it cannot be told. */
  mode: 'first' | 'relink' | null;
  blockers: PrimaryLinkBlocker[];
  /**
   * The history that would be sent. Null when there is no store to send it from, and also null when an account
   * blocker (`PRIMARY_LINK_ACCOUNT_REQUIRED`) stops evaluation before anything else is read.
   */
  history: PrimaryHistoryCoverage | null;
  /**
   * Ask before sending: true unless the store has captured since registration (`capture.origin === 'registration'`)
   * with nothing it saw and could not keep and nothing it let go of. A store switched on later, an unknown origin or a
   * snapshot that does not say all ask. False when there is no history to confirm (see `history`).
   */
  needsConfirmation: boolean;
}

export declare class WhalibmobClient extends EventEmitter {
  constructor(opts?: WhalibmobClientOptions);

  on<E extends keyof WhalibmobEvents>(event: E, listener: WhalibmobEvents[E]): this;
  once<E extends keyof WhalibmobEvents>(event: E, listener: WhalibmobEvents[E]): this;
  off<E extends keyof WhalibmobEvents>(event: E, listener: WhalibmobEvents[E]): this;
  addListener<E extends keyof WhalibmobEvents>(event: E, listener: WhalibmobEvents[E]): this;
  removeListener<E extends keyof WhalibmobEvents>(event: E, listener: WhalibmobEvents[E]): this;
  emit<E extends keyof WhalibmobEvents>(event: E, ...args: Parameters<WhalibmobEvents[E]>): boolean;

  /** `'mobile'` for an SMS-registered primary, `'web'` for a linked companion. */
  readonly _mode: 'mobile' | 'web';
  readonly store: WhalibmobStore | WhalibmobWebStore;
  /** The message sender behind the `send*` methods; `null` before the first connect. */
  readonly sender: any;
  readonly connected: boolean;
  /** The WAM buffer to fill in before `encodeWAM()` and `sendWAMBuffer()`. */
  readonly wamBuffer: any;
  /** Whether incoming messages get a read receipt by themselves. Can be changed at any time. */
  autoRead: boolean;

  /** `checkIfRegistered(store)`. Takes a session, not a phone number. */
  static register(storeOrPhone: WhalibmobStore | string, opts?: { sessionDir?: string }): Promise<RegistrationResult>;
  /** `requestSmsCode(store, method, opts)`. Takes a session, not a phone number. */
  static requestCode(storeOrPhone: WhalibmobStore | string, method?: CodeMethod, opts?: RegistrationOptions & { sessionDir?: string }): Promise<RegistrationResult>;
  /** `verifyCode(store, code, opts)`. Takes a session, not a phone number. */
  static confirmCode(storeOrPhone: WhalibmobStore | string, code: string, opts?: RegistrationOptions & { sessionDir?: string }): Promise<RegistrationResult>;
  /** `resetTwoFactorPin(store, opts)`: take a forgotten two-step PIN off the account. */
  static resetPin(storeOrPhone: WhalibmobStore | string, opts?: PinResetOptions & { sessionDir?: string }): Promise<RegistrationResult>;
  /** The terms notice checked, and accepted if outstanding, on the first connect. */
  static readonly FIRST_LOGIN_TOS_NOTICE: string;

  // ─── Connection ──────────────────────────────────────────────────────────
  /** Connect an SMS-registered session over TCP. Resolves with the client. */
  init(phoneNumber: string): Promise<this>;
  /** Alias of `init`. */
  connect(phoneNumber: string): Promise<this>;
  /** Connect as a companion over WebSocket. */
  connectWeb(phoneNumber: string, opts?: ConnectWebOptions): Promise<this>;
  /** Alias of `connectWeb`. */
  initWeb(phoneNumber: string, opts?: ConnectWebOptions): Promise<this>;
  /**
   * Ask for an 8-character pairing code. Resolves once the server has accepted
   * the request; throws if it refuses (`err.code` is `PAIRING_CODE_*`) or if the
   * session is already linked.
   */
  requestPairingCode(phoneNumber?: string, customCode?: string): Promise<string>;
  /** Companion mode: answer a `passkey_request` with the authenticator's assertion. */
  sendPasskeyResponse(response: PasskeyAssertion): Promise<void>;
  /** Companion mode: finish a passkey link once the code has been confirmed. */
  sendPasskeyConfirmation(): Promise<void>;
  /** Mobile primary only: cached, bounded pending alerts, no authorization. */
  getPrimaryLinkInvitations(): PrimaryLinkInvitation[];
  /** Approve a separate companion on the current primary socket; never requests SMS. */
  approveCompanionCode(code: string, options: PrimaryLinkOptions): Promise<PrimaryLinkResult>;
  /** Approve the fresh QR payload of a separate companion; same proof/commit checks as phone codes. */
  approveCompanionQr(qrOrUrl: string, options?: PrimaryLinkCommonOptions): Promise<PrimaryLinkResult>;
  /** Wait for one unambiguous invitation on this socket, then use the existing strict code approval. */
  linkCompanionWithCode(code: string, options?: PrimaryCodeLinkOptions): Promise<PrimaryLinkResult>;
  /** Convenience alias of approveCompanionQr. Returns our verified PrimaryLinkResult contract. */
  linkCompanionWithQr(qrOrUrl: string, options?: PrimaryLinkCommonOptions): Promise<PrimaryLinkResult>;
  /** Verify an already-sent reservation, two SDK signatures and a fresh server list; no replay. */
  reconcilePrimaryLink(proof: PrimaryCompanionProof, options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<PrimaryLinkResult>;
  listLinkedDevices(): Promise<Array<{ deviceId: number; keyIndex: number }>>;
  /** Read-only: fresh own-device list and non-secret durable linking progress. */
  getPrimaryLinkStatus(): Promise<PrimaryLinkStatus>;
  /** Retire a >=5 minute pending transaction only after two exact baseline server lists. Never removes a device or reuses its reserved index. */
  retireAbsentPrimaryLink(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<{ status: 'abandoned'; operationId: string }>;
  /**
   * Unlink one companion of this phone, or every one (`remove-companion-device`), and wait until WhatsApp's device
   * list no longer names it. Its session and an approval still open for it go too, so it can be linked again at once.
   */
  removeLinkedDevice(which: ({ deviceId: number } | { all: true }) & { timeoutMs?: number; signal?: AbortSignal }): Promise<{ removed: number[] }>;
  /**
   * Whether this primary can finish a link, found out before one is approved. It sends two read-only IQs, the account's
   * device list and a critical_block read with no patch, and reads the local key, app-state and history files and the
   * message store's snapshot (which sweeps expired disappearing messages out of the store, as taking one always does).
   * On first use it may create the link journal and its lock file, as any primary-link call does. It never approves,
   * never sends a message or a patch, never makes a key and never updates link state. Throws when it cannot look (not a
   * primary, not connected, another link operation running, the server not answering); a link it would refuse comes
   * back as `blockers`.
   */
  getPrimaryLinkReadiness(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<PrimaryLinkReadiness>;
  /** Explicit first bootstrap only: requires a real empty application store and no existing sync keys/collections. Does not report Web ready. */
  bootstrapEmptyPrimaryCompanion(options: { getInitialHistory: () => Promise<{ source: 'owned_primary_store'; messageCount: 0; conversationCount: 0 }>; recoverRejected?: boolean; signal?: AbortSignal }): Promise<{ status: 'sent'; browserReady: false; operationId: string }>;
  /**
   * Key share, critical_block patch and INITIAL_BOOTSTRAP history for the companion just linked: inline up to
   * 64 KiB deflated, an md-msg-hist blob above; then a RECENT chunk at 100% (chunk 1, always a blob), without which
   * Web never counts the sync as complete. The history is pinned on disk before it is sent. Without resume an
   * attempt is single (PRIMARY_BOOTSTRAP_ALREADY_ATTEMPTED); a step with no ACK stops with
   * PRIMARY_BOOTSTRAP_KEY_SHARE_UNCERTAIN or PRIMARY_BOOTSTRAP_HISTORY_UNCERTAIN until resendUncertain. A resume also
   * continues after a dropped connection left the link uncertain. Server state neither empty nor written by our own
   * key at our version is PRIMARY_BOOTSTRAP_FOREIGN_STATE; a history the encoder refuses is
   * PRIMARY_BOOTSTRAP_HISTORY_INVALID (the encoder's error as `cause`). Does not report Web ready.
   */
  bootstrapPrimaryCompanion(options: PrimaryBootstrapOptions): Promise<PrimaryBootstrapResult>;
  /** Initial import only; must match a fresh server list, cannot overwrite existing ADV. */
  seedPrimaryLinkState(state: PrimaryADVState): Promise<void>;
  /**
   * Break the primary link lock when PRIMARY_LINK_STORE_BUSY names a holder that
   * cannot be proven dead from here (another host or container, a bare-pid lock).
   * Breaking it is the caller's decision; a holder still running stops at its next
   * write with PRIMARY_LINK_STORE_LOST.
   *
   * The takeover mutex (`<lock>.takeover`) is cleared too when it is left over:
   * empty or unreadable, written by a process that is gone, by the process that
   * now holds the lock, or more than a minute ago. So is one written on another
   * host, in another container or pid namespace, since nothing here can check it:
   * if that recovery is in fact still running, it may end with
   * PRIMARY_LINK_STORE_BUSY, or LOST at its first write. Only a recovery running
   * on this machine within the last minute keeps it, and then this throws
   * PRIMARY_LINK_STORE_BUSY with `err.holder.mutex`.
   *
   * Concurrent recoveries can still race: in rare interleavings two of them each
   * believe they hold the mutex. The worst case is that one owner fails with
   * PRIMARY_LINK_STORE_LOST at its next write: at most one in-flight write of
   * the displaced owner lands, and the file is never torn.
   *
   * `options.holder`, as `getPrimaryLinkLockHolder()` returned it: break that
   * holder only. A lock that names another holder by then (or any lock, for
   * `null`) is left alone, with PRIMARY_LINK_STORE_BUSY and `err.holder`.
   *
   * Throws PRIMARY_LINK_BUSY while this process holds the store. Returns the
   * holder broken, or null if none.
   */
  unlockPrimaryLink(options?: { holder?: PrimaryLinkHolder | null }): { holder: PrimaryLinkHolder | null };
  /**
   * Who holds the link journal's lock, read without breaking anything: what
   * `unlockPrimaryLink()` would break, to show before asking. `holder` is null
   * when none is held. Throws PRIMARY_LINK_BUSY while this process holds the store.
   */
  getPrimaryLinkLockHolder(): { holder: PrimaryLinkHolder | null };
  disconnect(opts?: DisconnectOptions): void;
  /**
   * Unlink this device from the account, the way the Linked Devices screen on
   * the phone does, then close the connection.
   *
   * Web only. Once accepted, the keys and sessions of the link are deleted and
   * the next `connectWeb()` pairs as a new device; history and messages stay.
   * Resolves to whether the server accepted the removal; the connection drops
   * either way.
   */
  logout(): Promise<boolean>;

  /** Ask the server whether this session still logs in, and under which number. */
  checkSessionAlive(): Promise<SessionAliveProbe>;
  /** Re-file the session under the number WhatsApp uses. Keeps keys and registration. */
  adoptCanonicalNumber(canonical: string): Promise<any>;

  // ─── Sending ─────────────────────────────────────────────────────────────
  sendText(to: Jid, text: string, opts?: SendOptions): Promise<SendResult>;
  sendImage(to: Jid, data: MediaSource, opts?: MediaSendOptions): Promise<SendResult>;
  /**
   * Send an interactive "card" message: body text, an optional header (title,
   * subtitle and one image, video, document or location) and buttons: up to 10
   * quick replies, or up to 3 link / call / copy / list / send-location buttons.
   * Works the same on a mobile-registered number and a linked web/companion session.
   */
  sendInteractive(to: Jid, opts: InteractiveSendOptions): Promise<SendResult>;
  /** A list menu: one button that opens sections of rows. */
  sendList(to: Jid, opts: ListSendOptions): Promise<SendResult>;
  /** Cards side by side, each with an image or video, text and buttons. */
  sendCarousel(to: Jid, opts: CarouselSendOptions): Promise<SendResult>;
  /** The older buttons message: up to 3 reply buttons. */
  sendButtons(to: Jid, opts: ButtonsSendOptions): Promise<SendResult>;
  /** A template: quick-reply, link and call buttons. */
  sendTemplate(to: Jid, opts: TemplateSendOptions): Promise<SendResult>;
  /** Answer a native flow. */
  sendInteractiveResponse(to: Jid, opts: InteractiveResponseSendOptions): Promise<SendResult>;
  /** The choice inside a 'message' event, or null. */
  getInteractiveResponse(msg: unknown): InteractiveResponse | null;
  sendVideo(to: Jid, data: MediaSource, opts?: VideoSendOptions): Promise<SendResult>;
  sendAudio(to: Jid, data: MediaSource, opts?: AudioSendOptions): Promise<SendResult>;
  sendDocument(to: Jid, data: MediaSource, opts?: DocumentSendOptions): Promise<SendResult>;
  sendSticker(to: Jid, data: MediaSource, opts?: SendOptions): Promise<SendResult>;
  sendStickerPack(to: Jid, pack: StickerPack, opts?: SendOptions & { caption?: string }): Promise<SendResult>;
  /** The result's `messageSecret` opens the answers; the client keeps it too. */
  sendEvent(to: Jid, event: EventDetails, opts?: SendOptions): Promise<SendResult & { messageSecret: Buffer }>;
  sendEventResponse(chatJid: Jid, event: EventTarget, response: 'going' | 'not_going' | 'maybe', opts?: SendOptions & { extraGuests?: number }): Promise<SendResult>;
  /** Replace the details of an event of ours; `canceled` calls it off. */
  editEvent(chatJid: Jid, event: Pick<EventTarget, 'id' | 'messageSecret'>, details: EventDetails & { canceled?: boolean }, opts?: SendOptions): Promise<SendResult>;
  /** An empty `emoji` takes the reaction back. In a group, name the sender in `participant` unless `fromMe`. */
  sendReaction(to: Jid, messageId: string, emoji: string, opts?: SendOptions & { fromMe?: boolean; participant?: Jid }): Promise<SendResult>;
  sendPoll(to: Jid, question: string, options: string[], selectableCount?: number, opts?: SendOptions): Promise<PollSendResult>;
  sendLocation(to: Jid, latitude: number, longitude: number, opts?: LocationSendOptions): Promise<SendResult>;
  sendContact(to: Jid, displayName: string, vcard: string, opts?: SendOptions): Promise<SendResult>;
  sendReply(to: Jid, quotedMsgId: string, senderJid: Jid, text: string,
    /** What was quoted: the message received, its text, or an encoded Message. Found by id for a message of ours. */
    opts?: SendOptions & { quoted?: { decoded?: any } | DecodedMessage | string | Buffer }): Promise<SendResult>;
  forwardMessage(to: Jid, msg: IncomingMessage | string, contextInfo?: ContextInfo): Promise<SendResult>;
  /** The result's id is the edit's own; the message keeps its original one. */
  editMessage(origMsgId: string, chatJid: Jid, newText: string, opts?: SendOptions): Promise<SendResult>;
  /** `participant`: who sent it, when a group admin deletes somebody else's message. */
  deleteMessage(origMsgId: string, chatJid: Jid, fromMe: boolean, forEveryone: boolean, opts?: SendOptions & { participant?: Jid }): Promise<SendResult>;
  sendStatus(content: string | StatusContent, opts?: StatusOptions): Promise<SendResult>;
  /** Make a broadcast list (a phone only). Its `jid` goes to any send method. */
  createBroadcastList(people: Jid | Jid[], opts?: { name?: string }): Promise<BroadcastList & { left: Jid[] }>;
  getBroadcastLists(opts?: { fromServer?: boolean }): Promise<BroadcastList[]>;
  updateBroadcastList(jid: Jid, change: { name?: string; add?: Jid | Jid[]; remove?: Jid | Jid[] }): Promise<BroadcastList & { left: Jid[] }>;
  deleteBroadcastList(jid: Jid): Promise<void>;
  /** Times in seconds since 1970. */
  getBroadcastQuota(): Promise<{ messagesLeft: number; totalLimit: number; heavySender: boolean; startsAt: number; endsAt: number; resetAt: number }>;
  sendCallLink(to: Jid, type?: 'audio' | 'video', opts?: SendOptions & { text?: string }): Promise<SendResult & { link: string }>;
  createCallLink(type?: 'audio' | 'video', opts?: { startTime?: number }): Promise<CallLink>;

  // ─── Receiving ───────────────────────────────────────────────────────────
  /**
   * Download and decrypt a media message. Accepts `msg` or `msg.decoded`.
   *
   * Both digests the message carried are checked by default, on top of the MAC
   * that always is. `verify: false` skips the digests only.
   */
  downloadMedia(decoded: DecodedMessage | IncomingMessage, opts?: { verify?: boolean }): Promise<Buffer>;
  /**
   * Download the full-size preview image of a message that quoted a link.
   *
   * A link preview's thumbnail is a media file of its own, encrypted under its
   * own key name, so `downloadMedia` cannot reach it. The small inline preview
   * needs no download — it is already on the message as `jpegThumbnail`.
   */
  downloadThumbnail(decoded: DecodedMessage | IncomingMessage, opts?: { verify?: boolean }): Promise<Buffer>;
  /**
   * Read a vote on a poll.
   *
   * The ballot is encrypted under a key derived from the poll's message secret:
   * the `encKey` `sendPoll` returned, or `decoded.encKey` on a poll somebody
   * else sent. Pass the poll's `options` to get the choices back as text —
   * without them only the SHA-256 of each choice is available.
   */
  decryptPollVote(vote: DecodedMessage | IncomingMessage, opts?: PollVoteOptions): PollVoteResult;
  /**
   * The secret of a message, kept from messages received and sent and from
   * history sync, or null.
   */
  getMessageSecret(chat: Jid, sender: Jid, id: string): Buffer | null;
  /** Vote on a poll. `selected` are option texts; an empty list clears the vote. */
  sendPollVote(chatJid: Jid, poll: PollVoteTarget, selected: string[], opts?: SendOptions & { sender?: Jid }): Promise<SendResult>;
  /** Send an encoded `Message` this library has no method for. */
  sendRawMessage(to: Jid, message: Buffer, opts?: RawMessageOptions): Promise<SendResult>;
  /** Pin a message for everyone in a chat. */
  pinMessage(chatJid: Jid, target: MessageTarget, opts?: { pin?: boolean; durationSecs?: number; id?: string }): Promise<SendResult>;
  unpinMessage(chatJid: Jid, target: MessageTarget, opts?: { id?: string }): Promise<SendResult>;
  /** Open an add-on sealed under another message's secret. Throws when it will not open. */
  decryptSecretMessage(msg: DecodedMessage | IncomingMessage, opts?: SecretMessageOptions): SecretMessageResult;
  decryptReaction(msg: DecodedMessage | IncomingMessage, opts?: SecretMessageOptions): SecretMessageResult;
  decryptComment(msg: DecodedMessage | IncomingMessage, opts?: SecretMessageOptions): SecretMessageResult;
  decryptEventResponse(msg: DecodedMessage | IncomingMessage, opts?: SecretMessageOptions): SecretMessageResult;
  /** Ask the sender's phone to re-upload a file the CDN no longer has. */
  requestMediaRetry(info: { id: string; chatJid: Jid; fromMe: boolean; participant?: Jid }, mediaKey: Buffer): Promise<void>;
  decryptMediaRetry(notification: MediaRetryNotification, mediaKey: Buffer): MediaRetryResult;

  // ─── Presence / receipts ─────────────────────────────────────────────────
  markRead(jid: Jid, messageIds: string | string[], opts?: object): void;
  readMessages(
    keys: Array<{ chatJid?: Jid; remoteJid?: Jid; id: string; participant?: Jid; fromMe?: boolean }>,
    opts?: { type?: 'read' | 'played' }
  ): { receipts: number; messages: number };
  setGroupMemberLabel(groupJid: Jid, label: string, opts?: object): Promise<{ label: string } & Record<string, unknown>>;
  /** `participant`: who sent it, in a group. */
  markMessagePlayed(msgId: string, from: Jid, participant?: Jid): void;
  setOnline(available: boolean): boolean;
  setPresence(available: boolean): boolean;
  setChatPresence(chatJid: Jid, presence: 'composing' | 'recording' | 'paused' | 'available' | 'unavailable'): void;
  subscribeToPresence(jids: Jid | Jid[]): void;

  // ─── Queries ─────────────────────────────────────────────────────────────
  /** Returns the JIDs, out of those given, that are on WhatsApp. */
  hasWhatsapp(jids: Jid[]): Promise<Jid[]>;
  queryAbout(jid: Jid): Promise<string | null>;
  queryOwnAbout(): Promise<string | null>;
  queryPicture(jid: Jid, opts?: object): Promise<string | null>;
  queryPictureInfo(jid: Jid, opts?: object): Promise<any>;
  downloadProfilePicture(jid: Jid, opts?: object): Promise<Buffer | null>;
  queryBusinessProfile(jid: Jid): Promise<BusinessProfile | null>;
  resolveBusinessMessageLink(linkOrCode: string): Promise<{ jid: Jid | null; pushName: string | null; message: string | null;
    isSigned: boolean; verifiedName: string | null; verifiedLevel: string | null }>;
  /** Our own contact link; `revoke` replaces it. */
  getContactQrLink(revoke?: boolean): Promise<{ code: string; link: string }>;
  resolveContactQrLink(linkOrCode: string): Promise<{ jid: Jid | null; pushName: string | null; type: string | null }>;
  getBotList(): Promise<Array<{ jid: Jid; personaId: string | null }>>;
  fetchStickerPack(packId: string): Promise<any>;
  registerWebPush(subscription: { endpoint: string; auth: Buffer | string; p256dh: Buffer | string }): Promise<void>;
  getPushConfig(): Promise<Record<string, string>>;
  /**
   * Give the server the FCM token this Android session registered with. Done at
   * login whenever it is new; `false` when the session has none.
   */
  sendPushToken(opts?: { token?: string }): Promise<boolean>;
  /** Give the server a new signed pre-key. A phone does it by itself every 27 days. */
  rotateSignedPreKey(): Promise<number>;
  sendHistorySyncServerErrorReceipt(msgId: string, mediaKey: Buffer): Promise<void>;

  // ─── Profile ─────────────────────────────────────────────────────────────
  /** Publishes and saves rename intent. True confirms an App State write only;
   * false means that write was unavailable or failed, not that a retry is queued. */
  changeName(name: string): Promise<boolean>;
  changeAbout(text: string): Promise<any>;
  /**
   * Pass `null` to remove. Resolves to the new picture id, `'remove'` when the
   * picture was taken down, or `null` when the server's reply carried no id.
   */
  changeProfilePicture(buf: Buffer | null, opts?: { raw?: boolean; size?: number; quality?: number }): Promise<string | null>;

  // ─── Privacy ─────────────────────────────────────────────────────────────
  queryPrivacySettings(opts?: { force?: boolean }): Promise<PrivacySettings>;

  // ─── AB props ────────────────────────────────────────────────────────────
  //
  // The per-account feature flags the server hands out. Synced on connect
  // unless `syncAbPropsOnConnect: false` was passed to the constructor, and
  // held for the session — a fresh process asks for the full set again, which
  // is what a fresh install does.
  //
  // Values are strings because that is what the wire carries; abPropInt and
  // abPropBool are the two readings worth having, and both fall back rather
  // than coerce.
  queryAbProps(opts?: { force?: boolean; refreshId?: string }): Promise<AbProps>;
  abProp(code: number | string, fallback?: string | null): string | null;
  abPropInt(code: number | string, fallback?: number | null): number | null;
  abPropBool(code: number | string, fallback?: boolean | null): boolean | null;

  // ─── Contact sync ────────────────────────────────────────────────────────
  //
  // The address-book upload a phone does on first launch, and the delta syncs
  // after it. Numbers the server did not answer about appear in neither list:
  // silence is not a verdict, and reporting a timeout as "not on WhatsApp"
  // is the one wrong answer available here.
  syncContacts(
    phones: string[],
    opts?: {
      mode?: 'full' | 'delta' | 'query';
      context?: string;
      chunkSize?: number;
    }
  ): Promise<ContactSyncResult>;

  // ─── Account email — a recovery address bound on the connected account ─────
  //
  // Not a registration-code channel: the address is bound on a number that is
  // already registered and connected, then verified with a code the server
  // emails. Primary (mobile) sessions only — a companion link is refused.
  /** The email currently bound to the account, with its verify/confirm state. */
  getEmailStatus(): Promise<EmailStatus>;
  /** Bind an email. Legacy context is accepted; only confirmEmail transmits it. */
  setEmail(email: string, opts?: { context?: 'settings' | 'onboarding' }): Promise<EmailStatus>;

  /** Whether a two-step (2FA) PIN is set on the account. Primary sessions only. */
  getTwoStepStatus(): Promise<TwoStepStatus>;
  /** Enable or change the account's six-digit two-step PIN. Primary sessions only. */
  setTwoStepPin(pin: string, opts?: { email?: string; lg?: string; lc?: string }): Promise<TwoStepSetResult>;
  /** Submit the code emailed by setTwoStepPin(pin, { email }) and confirm the address. */
  verifyTwoStepEmail(code: string): Promise<TwoStepEmailVerifyResult>;
  /** Disable the account's two-step PIN. Primary sessions only. */
  removeTwoStepPin(): Promise<TwoStepStatus>;
  /** Ask the server to email a verification code. lg/lc only pick the language. */
  requestEmailCode(opts?: { lg?: string; lc?: string; language?: string; locale?: string }): Promise<boolean>;
  /** Submit the six-digit code from the email. */
  verifyEmailCode(code: string): Promise<EmailVerifyResult>;
  /** Confirm ownership after a successful verifyEmailCode(). Defaults to settings. */
  confirmEmail(opts?: { context?: 'settings' | 'onboarding' }): Promise<boolean>;

  // ─── Terms-of-Service notices ────────────────────────────────────────────
  //
  // `isTosAccepted` answers `null` for a notice this session has not asked
  // about, which is not the same as "not accepted".
  queryTosNotices(noticeIds: string[]): Promise<TosNoticesResult>;
  acceptTosNotices(noticeIds: string[]): Promise<{ ok: true; raw: any }>;
  clearTosNotice(noticeId: string): Promise<{ ok: true; raw: any }>;
  isTosAccepted(noticeId: string): boolean | null;

  changePrivacySetting(type: PrivacyType, value: PrivacyValue, excluded?: Jid[]): Promise<PrivacySettings>;
  queryStatusPrivacy(): Promise<StatusPrivacyEntry[]>;
  blockContact(jid: Jid): Promise<Jid[]>;
  unblockContact(jid: Jid): Promise<Jid[]>;
  queryBlockList(): Promise<Jid[]>;
  /** Report a person, a group or a channel to WhatsApp, with the messages it is about. */
  report(jid: Jid, opts?: { messages?: IncomingMessage | IncomingMessage[]; block?: boolean; leave?: boolean }): Promise<{ reportId: string | null; messages: number }>;
  /** Report a message to the admins of its group. */
  reportToAdmins(groupJid: Jid, messageId: string): Promise<void>;
  getReportedMessages(groupJid: Jid): Promise<Array<{ messageId: string; reporters: Array<{ jid: Jid; ts: number }> }>>;

  // ─── Usernames ───────────────────────────────────────────────────────────
  getUsername(): Promise<{ username: string | null; state: 'active' | 'reserved' | string | null; key: string | null }>;
  checkUsername(name: string, opts?: { suggestions?: boolean }): Promise<{ available: boolean; suggestions: string[]; reasons: string[] }>;
  /** `key`: four digits, or six capital letters and digits, needed to write here first. */
  setUsername(name: string, opts?: { key?: string }): Promise<{ username: string; reserved: boolean }>;
  deleteUsername(): Promise<void>;
  setUsernameKey(key: string | null): Promise<void>;
  /** null when nobody has it; `keyRequired` when its key is missing or wrong. */
  findUsername(name: string, opts?: { key?: string }): Promise<{ jid: Jid | null; username: string; keyRequired?: boolean } | null>;
  getUsernames(jids: Jid | Jid[]): Promise<Record<Jid, string | null>>;

  // ─── Chat state (app state) ──────────────────────────────────────────────
  /** Each returns whether the change reached app state, and so whether other devices will see it. */
  markChatRead(jid: Jid): Promise<boolean>;
  markChatUnread(jid: Jid): Promise<boolean>;
  muteChat(jid: Jid, durationMs?: number): Promise<boolean>;
  unmuteChat(jid: Jid): Promise<boolean>;
  pinChat(jid: Jid): Promise<boolean>;
  unpinChat(jid: Jid): Promise<boolean>;
  /** Unpins the chat too. */
  archiveChat(jid: Jid): Promise<boolean>;
  unarchiveChat(jid: Jid): Promise<boolean>;
  /** `participant`: who sent it, for somebody else's message in a group. */
  starMessage(msgId: string, chatJid: Jid, fromMe: boolean, participant?: Jid): Promise<boolean>;
  /** Create, rename or recolour a label, or delete it with `{ deleted: true }`. Needs app-state sync. */
  editLabel(labelId: string | number, opts?: { name?: string; color?: number; deleted?: boolean }): Promise<void>;
  labelChat(jid: Jid, labelId: string | number, labeled?: boolean): Promise<void>;
  labelMessage(jid: Jid, labelId: string | number, msgId: string, labeled?: boolean): Promise<void>;
  /** Delete one message on this account's devices only. Needs app-state sync. */
  deleteMessageForMe(jid: Jid, msgId: string, fromMe: boolean, opts?: { timestamp?: number; deleteMedia?: boolean; participant?: Jid }): Promise<void>;
  unstarMessage(msgId: string, chatJid: Jid, fromMe: boolean, participant?: Jid): Promise<boolean>;
  changeEphemeralTimer(jid: Jid, seconds: number): Promise<any>;
  changeNewChatsEphemeralTimer(seconds: number): Promise<any>;

  /** Pull pins/archives/mutes/stars/contact names changed elsewhere. */
  syncAppState(names?: string[] | null, opts?: { snapshot?: boolean }): Promise<AppStateSyncResult>;
  /**
   * Linked devices only: ask the phone for its own copy of an app-state collection. Done by
   * itself when the server's cannot be verified, once a day for each. Resolves with the
   * request's id, or `null` when already asked today; the copy comes as an `app_state_sync`
   * with `recovery: true`.
   */
  requestAppStateRecovery(name: string, opts?: { force?: boolean }): Promise<string | null>;
  /**
   * Acknowledge a dirty bit so the server stops announcing it.
   *
   * Done for you on every `<ib><dirty>` the server sends; this is here for a
   * bit you want to clear yourself. Pass the `timestamp` the announcement
   * carried — without it nothing in particular is acknowledged and the server
   * re-announces on the next connection.
   */
  markNotDirty(type: string, timestamp?: number | string): boolean;
  /** Whether an app-state key is available — `false` on an SMS session with no companion. */
  canSyncAppState(): boolean;
  /**
   * Ask the primary device for app-state keys it never shared.
   *
   * Sent automatically when a sync runs into a key it does not have, so calling
   * it is rarely necessary. Ids may be base64 or hex. The same id is not asked
   * for twice within 24 hours; resolves to `null` when everything passed was
   * held down, or when there is no connection to send it over.
   */
  requestAppStateKeys(keyIds: string[]): Promise<string | null>;

  /**
   * Refuse one incoming call. Only reachable when the client was built with
   * `autoRejectCalls: false`; pass the `id` and `creator` off the `call` event.
   */
  rejectCall(callId: string, from: Jid): boolean;

  // ─── Account restriction ─────────────────────────────────────────────────
  fetchReachoutTimelock(): Promise<ReachoutTimelockState>;
  /**
   * The last known state, recomputed; does not ask the server again. A query answering
   * "not active" does not overwrite a restriction the server pushed with an end that has not passed.
   */
  getReachoutTimelock(): ReachoutTimelockState;
  /** Whether linking a companion is known to be refused (463 on pair-device); no server call. */
  getLinkingRestriction(): LinkingRestrictionState;

  // ─── Groups ──────────────────────────────────────────────────────────────
  createGroup(subject: string, participants: Jid[], opts?: {
    announce?: boolean; locked?: boolean; ephemeralSeconds?: number;
    joinApprovalRequired?: boolean; memberAddMode?: 'admin_add' | 'all_member_add';
    /** Create a community instead of a group. */
    parent?: boolean; defaultMembershipApprovalMode?: string;
    /** Create the group inside this community. Ignored with `parent`. */
    linkedParentJid?: Jid;
  }): Promise<GroupMetadata>;
  leaveGroup(groupJid: Jid): Promise<any>;
  /** `null` when the server did not answer the query. */
  getGroupMetadata(groupJid: Jid, opts?: object): Promise<GroupMetadata | null>;
  invalidateGroupMetadata(groupJid: Jid): void;
  fetchAllGroups(): Promise<GroupMetadata[]>;
  /** The participants, from the cached metadata when there is one. */
  refreshGroupMembers(groupJid: Jid): Promise<GroupParticipant[]>;

  addGroupParticipants(groupJid: Jid, jids: Jid[]): Promise<GroupParticipantResult[]>;
  removeGroupParticipants(groupJid: Jid, jids: Jid[]): Promise<GroupParticipantResult[]>;
  promoteGroupParticipants(groupJid: Jid, jids: Jid[]): Promise<GroupParticipantResult[]>;
  demoteGroupParticipants(groupJid: Jid, jids: Jid[]): Promise<GroupParticipantResult[]>;
  addGroupParticipantsOrInvite(groupJid: Jid, jids: Jid[], opts?: object): Promise<GroupParticipantResult[]>;

  changeGroupSubject(groupJid: Jid, subject: string): Promise<any>;
  /** `null` or `''` removes the description. */
  changeGroupDescription(groupJid: Jid, description: string | null, opts?: { prevId?: string | null; newId?: string }): Promise<any>;
  /** Resolves to the new picture id, `'remove'`, or `null` when the reply carried no id. */
  changeGroupPicture(groupJid: Jid, buf: Buffer | null, opts?: object): Promise<string | null>;
  changeGroupSetting(groupJid: Jid, setting: GroupSetting, policy: GroupPolicy): Promise<any>;
  setGroupAnnounce(groupJid: Jid, announce: boolean): Promise<any>;
  setGroupLocked(groupJid: Jid, locked: boolean): Promise<any>;
  setGroupJoinApprovalMode(groupJid: Jid, mode: boolean): Promise<any>;
  setGroupMemberAddMode(groupJid: Jid, mode: string): Promise<any>;

  /** Returns the full `https://chat.whatsapp.com/…` link, or `null`. */
  queryGroupInviteLink(groupJid: Jid, reset?: boolean): Promise<string | null>;
  revokeGroupInviteLink(groupJid: Jid): Promise<string | null>;
  revokeGroupInvite(groupJid: Jid): Promise<string | null>;
  /** Accepts a bare code or a full URL. */
  joinGroupWithLink(inviteCodeOrUrl: string): Promise<{ jid: Jid; pendingApproval: boolean }>;
  acceptGroupInvite(inviteCodeOrUrl: string): Promise<Jid | null>;
  /** `null` when the invite could not be resolved. */
  queryGroupInviteInfo(inviteCodeOrUrl: string): Promise<GroupInviteInfo | null>;

  queryGroupPendingParticipants(groupJid: Jid): Promise<GroupJoinRequest[]>;
  approveGroupParticipants(groupJid: Jid, approve: boolean, jids: Jid[]): Promise<GroupParticipantResult[]>;

  sendGroupInvite(to: Jid, groupJid: Jid, inviteCode: string, inviteExpiration: number, opts?: {
    groupName?: string; caption?: string; jpegThumbnail?: Buffer;
    isCommunity?: boolean; id?: string; contextInfo?: ContextInfo;
  }): Promise<SendResult>;
  queryGroupInviteMessageInfo(groupJid: Jid, inviterJid: Jid, code: string, expiration: number): Promise<GroupMetadata>;
  acceptGroupInviteMessage(groupJid: Jid, inviterJid: Jid, code: string, expiration: number): Promise<Jid>;
  revokeGroupInviteForParticipant(groupJid: Jid, invitedJid: Jid): Promise<true>;

  // ─── Communities ─────────────────────────────────────────────────────────
  /** `null` when the server refused or did not answer. */
  createCommunity(subject: string, description?: string, opts?: object): Promise<GroupMetadata | null>;
  deactivateCommunity(communityJid: Jid): Promise<any>;
  linkGroupsToCommunity(communityJid: Jid, groupJids: Jid[]): Promise<Jid[]>;
  getSubGroups(communityJid: Jid): Promise<Array<{ jid: Jid; subject: string | null; subjectTime: number; size: number | null; isDefaultSubGroup: boolean }>>;
  /** Everyone in any group of a community. Community admins only. */
  getLinkedGroupsParticipants(communityJid: Jid): Promise<Array<{ jid: Jid; phoneNumber: Jid | null; lid: Jid | null }>>;
  unlinkGroupFromCommunity(communityJid: Jid, groupJid: Jid): Promise<boolean>;

  // ─── Newsletters ─────────────────────────────────────────────────────────
  /** The channel calls throw with the server's reason when it refuses. */
  createNewsletter(name: string, description?: string): Promise<NewsletterInfo | null>;
  joinNewsletter(newsletterJid: Jid): Promise<any>;
  leaveNewsletter(newsletterJid: Jid): Promise<any>;
  queryNewsletterMetadata(newsletterJid: Jid): Promise<NewsletterInfo | null>;
  changeNewsletterDescription(newsletterJid: Jid, description: string): Promise<any>;
  sendNewsletterText(newsletterJid: Jid, text: string): Promise<any>;
  /** Post an encoded `Message` to a channel you administer. */
  sendNewsletterMessage(newsletterJid: Jid, message: Buffer,
    opts?: { id?: string; type?: string; mediaType?: string; mediaId?: string; edit?: string }): Promise<{ id: string; to: Jid }>;
  getNewsletterMessages(newsletterJid: Jid, opts?: { count?: number; before?: number }): Promise<NewsletterMessage[]>;
  getNewsletterMessageUpdates(newsletterJid: Jid, opts?: { count?: number; since?: number; after?: number }): Promise<NewsletterMessage[]>;
  /** Ask for count changes to be pushed as `newsletter_live_update`, for `durationSecs`. */
  subscribeNewsletterLiveUpdates(newsletterJid: Jid): Promise<{ durationSecs: number }>;
  markNewsletterViewed(newsletterJid: Jid, serverIds: number | number[]): Promise<void>;
  /** React to a channel post; an empty reaction takes ours back. */
  sendNewsletterReaction(newsletterJid: Jid, serverId: number, reaction: string, opts?: { id?: string }): Promise<{ id: string; to: Jid }>;
  muteNewsletter(newsletterJid: Jid, mute?: boolean): Promise<{ jid: Jid; muted: boolean }>;
  unmuteNewsletter(newsletterJid: Jid): Promise<{ jid: Jid; muted: boolean }>;
  getSubscribedNewsletters(): Promise<any[]>;
  getNewsletterInfoWithInvite(linkOrCode: string): Promise<any>;

  // ─── Stores on disk ──────────────────────────────────────────────────────
  getHistoryStore(): any;
  getMessagesStore(): any;
  /**
   * What this primary has kept of the messages it sent and received. `null`
   * when the `messageStore` option is off, on a companion session, before the
   * first login or after `disconnect()`, or when the store could not be opened
   * or read. Never throws: a failure is said on `primary_message_store_error`.
   */
  getPrimaryMessageStore(): PrimaryMessageSnapshot | null;
  getPNForLID(lid: Jid): Jid | null;
  getLIDForPN(pn: Jid): Jid | null;

  // ─── Lower level ─────────────────────────────────────────────────────────
  /**
   * Issue our trusted-contact token to a contact, unless a live one from them
   * is already on file, and wait up to `tcTokenPresendTimeoutMs` for the server.
   *
   * No send calls this: a send issues ours after the message has gone out. The
   * token a message carries is the one the contact issued us, which arrives on
   * its own, so this does not give the next message one.
   *
   * Returns whether a usable token from the contact is on file now.
   */
  ensureTcTokenBeforeSend(tcJid: Jid, routingToJid: Jid): Promise<boolean>;
  sendPeerDataOperationMessage(pdo: any): Promise<any>;
  requestPlaceholderResend(messageKey: any, msgData?: any, waitMs?: number): Promise<any>;
  fetchMessageHistory(count: number, oldestMsgKey: any, oldestMsgTimestampMs: number): Promise<any>;
  sendWAMBuffer(wamBuffer: Buffer): Promise<any>;
}

// ────────────────────────────────────────────────────────────────────────────
// Registration
// ────────────────────────────────────────────────────────────────────────────

/** The raw server reply. Extra keys vary by outcome, so it is left open. */
export interface RegistrationResult {
  status?: string;
  reason?: string;
  /** The number WhatsApp filed the account under; may differ from the one typed. */
  login?: string;
  pending?: string;
  /**
   * Set only when the server's number differs from the one typed. Callers
   * should use `result.store || store` — the CLI does — because a plain
   * success carries no store of its own.
   */
  store?: WhalibmobStore;
  canonicalPhoneNumber?: string;
  typedPhoneNumber?: string;
  /** From `requestSmsCode`: no code is needed any more, the number is registered. */
  verified?: boolean;
  [key: string]: any;
}

export interface RegistrationOptions {
  /** Display name the account announces. Trimmed and capped at 25 characters. */
  name?: string;
  /** Called when the server answers with a CAPTCHA. Return the answer, or `null` to give up. */
  solveCaptcha?: (challenge: { image: Buffer | null; audio: Buffer | null }) => Promise<string | null>;
  /**
   * Called when the account has two-step verification on. Return the six-digit
   * PIN, or `{ reset: true }` to take a forgotten one off once `info.reset` is `ready`.
   */
  twoFactorPin?: (info?: { reset: PinResetState }) => Promise<string | { reset: true } | null>;
  /** The owner's date of birth, `YYYY-MM-DD`, when WhatsApp asks for it. */
  dateOfBirth?: string | Date | ((info: { response: RegistrationResult }) => Promise<string | Date | null>);
  /** Any other consent: return the fields to answer with, or `null` to stop. */
  consent?: (ask: { pending: string | null; reason: string; consentId?: any; consentVersion?: any; jurisdiction: string | null; ageSource: string | null; response: RegistrationResult }) => Promise<Record<string, string | number> | null>;
  /**
   * Called after WhatsApp wanted a code by another way and it was asked for.
   * Without it `verifyCode` throws with `err.codeRequested` and `err.method`.
   */
  nextCode?: (ask: { method: CodeMethod; reason: string; response: RegistrationResult }) => Promise<string | null>;
  /** A number in use on another phone: wait for a yes there (`device`, default) or ask for a second code. */
  accountDefence?: 'device' | 'code';
  /** How long the old phone is waited for. Default 10 minutes. */
  confirmTimeoutMs?: number;
  onProgress?: (line: string) => void;
  [key: string]: any;
}

/** What is known about resetting a forgotten two-step PIN. */
export interface PinResetState {
  state: 'unknown' | 'not_allowed' | 'wait' | 'ready' | 'expired';
  waitMs: number | null;
  /** What the reset costs, in the server's word: `offline` or `full`. */
  type: string | null;
  method: string | null;
}

export interface PinResetOptions extends RegistrationOptions {
  /** The word sent as `reset`; the server's own `reset_method` by default, else `wipe`. */
  mode?: string;
  /** Ask even before the wait WhatsApp gave is over. */
  force?: boolean;
}

export declare function requestSmsCode(store: WhalibmobStore, method?: CodeMethod, opts?: RegistrationOptions): Promise<RegistrationResult>;
export declare function verifyCode(store: WhalibmobStore, code: string, opts?: RegistrationOptions): Promise<RegistrationResult>;
/**
 * Take a forgotten two-step PIN off the account, after the wait WhatsApp gave
 * with the answer that asked for it. `result.login` says the number is registered.
 * Messages still waiting for the account can be lost.
 */
export declare function resetTwoFactorPin(store: WhalibmobStore, opts?: PinResetOptions): Promise<RegistrationResult>;
export declare function checkIfRegistered(store: WhalibmobStore): Promise<RegistrationResult>;

export interface NumberStatusResult {
  active: boolean | null;
  usable: boolean | null;
  status: NumberStatus;
  note: string;
}
export declare function checkNumberStatus(phoneNumber: string): Promise<NumberStatusResult>;
/** The choice inside a 'message' event, its decoded content or a raw Message buffer; null otherwise. */
export declare function getInteractiveResponse(msg: unknown): InteractiveResponse | null;

/** Push listener: Firebase on Android, APNs on iOS. Resolves `null` on timeout or any failure. */
export declare function receivePushCode(store: WhalibmobStore, device?: DeviceConfig, opts?: { timeoutMs?: number; onReady?: () => void; signal?: AbortSignal }): Promise<string | null>;
/** Whether this device profile can do push verification at all. */
export declare function supportsPush(device: DeviceConfig): boolean;

/** `false` when the server already knows these keys, `true` when they are fresh. */
export declare function assertRegistrationKeys(store: WhalibmobStore, waVersion: string): Promise<boolean>;

// ─── Version ────────────────────────────────────────────────────────────────
export declare function fetchWaVersion(device?: DeviceConfig): Promise<string>;
export declare function fetchIosVersion(business?: boolean): Promise<string>;
export declare function fetchAndroidVersion(business?: boolean): Promise<string>;
export declare function currentVersionFor(device: Partial<DeviceConfig>): Promise<{ version: string; source: string }>;
export declare function refreshSessionVersion(sessionFile: string, opts?: { version?: string }): Promise<any>;
/** The live WhatsApp Web revision, read from the service worker. */
export declare function fetchWaWebVersion(): Promise<{ version: [number, number, number]; isLatest: boolean }>;

// ────────────────────────────────────────────────────────────────────────────
// Stores
// ────────────────────────────────────────────────────────────────────────────

export declare function createNewStore(phoneNumber: string, opts?: {
  name?: string;
  /**
   * The MCC of the SIM actually in the phone. Without it the country table's
   * one-operator-per-country guess stands — number portability means the
   * number's prefix cannot tell you. Also settable as `WA_SIM_MCC`.
   */
  simMcc?: string;
  /** The matching MNC. Width matters: `10` and `010` are different networks. */
  simMnc?: string;
  /** The operator name the phone shows. Also settable as `WA_SIM_OPERATOR`. */
  simOperator?: string;
  /**
   * The phone to register as: a profile key such as `'iphone_18_pro'`, `'auto'`
   * for an Android picked from a pool, or a complete profile. Without it `WA_OS`
   * and `WA_DEVICE` decide. Throws on an unknown key or an incomplete profile.
   */
  device?: string | DeviceProfile;
}): WhalibmobStore;
/** What the CLI uses for every new SMS session; prefer it over `createNewStore`. */
export declare function initAuthCreds(phoneNumber: string, opts?: { name?: string; device?: string | DeviceProfile; registered?: boolean;
  simMcc?: string; simMnc?: string; simOperator?: string }): WhalibmobStore;
export declare function saveStore(store: WhalibmobStore, filePath: string): void;
export declare function loadStore(filePath: string): WhalibmobStore | null;
/** A plain object, ready for `JSON.stringify`. */
export declare function storeToJson(store: WhalibmobStore): Record<string, any>;
/** Takes the object, not its text: `storeFromJson(JSON.parse(text))`. */
export declare function storeFromJson(json: Record<string, any>): WhalibmobStore;
export declare function toSixParts(store: WhalibmobStore): any;
export declare function fromSixParts(parts: any): WhalibmobStore;

export declare function createNewWebStore(phoneNumber: string, opts?: object): WhalibmobWebStore;
export declare function saveWebStore(store: WhalibmobWebStore, filePath: string): void;
export declare function loadWebStore(filePath: string): WhalibmobWebStore | null;
export declare function webSessionPath(baseDir: string, phone: string): string;

// ────────────────────────────────────────────────────────────────────────────
// Session paths
// ────────────────────────────────────────────────────────────────────────────

export interface SessionEntry {
  phone: string;
  dir: string;
  storeFile: string;
  webStoreFile: string;
  /** `true` for a session whose files sit loose in the base directory. */
  legacy: boolean;
  hasMobile: boolean;
  hasWeb: boolean;
}

export interface MigrateResult {
  phone: string;
  from: string;
  to: string;
  moved: string[];
  skipped: string[];
}

export declare function defaultBaseDir(): string;
export declare function sessionDirFor(baseDir: string, phone: string, opts?: { create?: boolean }): string;
export declare function storeFileFor(baseDir: string, phone: string): string;
export declare function webStoreFileFor(baseDir: string, phone: string): string;
export declare function listSessions(baseDir: string): SessionEntry[];
export declare function migrateSession(baseDir: string, phone: string): MigrateResult;

export declare const SessionPaths: {
  defaultBaseDir: typeof defaultBaseDir;
  isLegacyLayout: (baseDir: string, phone: string) => boolean;
  sessionDirFor: typeof sessionDirFor;
  storeFileFor: typeof storeFileFor;
  webStoreFileFor: typeof webStoreFileFor;
  listSessions: typeof listSessions;
  migrateSession: typeof migrateSession;
  preKeyFilesFor: (baseDir: string, phone: string) => string[];
  /**
   * Every per-number file the library writes, for the mobile half and the
   * `.web.` companion half, including the primary-side message store and the
   * link journal (`.primary-linking.json`). A link attempt's `.lock` is not
   * listed: a session move never carries it.
   */
  SESSION_SUFFIXES: string[];
  /**
   * The subset of `SESSION_SUFFIXES` bound to the number itself (the link
   * journal, whose binding embeds the phone). A move to a new directory carries
   * them; re-filing a session under another number
   * (`adoptCanonicalNumber`) leaves them under the old name.
   */
  PHONE_BOUND_SUFFIXES: readonly string[];
  SHARED_FILES: string[];
};

// ────────────────────────────────────────────────────────────────────────────
// Session storage
// ────────────────────────────────────────────────────────────────────────────

/**
 * A key under which a piece of session state is kept — one of the fixed names
 * (`'auth'`, `'signal'`, `'primary-messages'`, …) or `` `pre-key/${id}` `` for
 * one one-time pre-key. `StoreBackend.KEYS` lists the fixed names.
 */
export type StorageKey = string;

/**
 * Where a session's state is kept.
 *
 * Four synchronous operations over a flat key space. `FileBackend` is the
 * implementation the library has always used and remains the default; anything
 * satisfying this interface can take its place.
 *
 * Synchronous on purpose: the Signal store flushes from `exit` and `SIGTERM`
 * handlers, where an awaited write does not land.
 */
export interface StorageBackend {
  /** The stored text, or `null` when the key has never been written. */
  read(key: StorageKey): string | null;
  /** Store `value` under `key`, replacing whatever was there. */
  write(key: StorageKey, value: string): void;
  /** Remove `key`. A key that is not there is not an error. */
  remove(key: StorageKey): void;
  /** Every key present that starts with `prefix` (all of them when omitted). */
  list(prefix?: string): StorageKey[];
}

/** Options for {@link FileBackend}. */
export interface FileBackendOptions {
  /** The directory this session's files live in. */
  dir: string;
  /** The number. Non-digits are stripped. */
  phone: string;
  /** The companion (Web API) half rather than the mobile one. Default `false`. */
  web?: boolean;
}

/**
 * The session on disk as JSON files — what whalibmob has always written, under
 * the same names, in the same place.
 */
export declare class FileBackend implements StorageBackend {
  constructor(opts: FileBackendOptions);
  readonly dir: string;
  readonly phone: string;
  readonly web: boolean;
  /** The absolute path a key is kept at, whether or not it exists yet. */
  fileFor(key: StorageKey): string;
  read(key: StorageKey): string | null;
  write(key: StorageKey, value: string): void;
  remove(key: StorageKey): void;
  list(prefix?: string): StorageKey[];
  /** key → the part of the file name that follows the number. */
  static KEY_SUFFIX: Record<string, string>;
  /** What sits between the stem and a pre-key's id. */
  static PRE_KEY_INFIX: string;
}

/** Options for {@link SqliteBackend}. */
export interface SqliteBackendOptions {
  /** The database file. Created, with its directory, if missing. */
  path: string;
  /** The number. Non-digits are stripped. */
  phone: string;
  /** The companion (Web API) half rather than the mobile one. Default `false`. */
  web?: boolean;
  /** Demand one driver rather than taking whichever is available. */
  driver?: 'node' | 'better-sqlite3';
}

/** One number and half of it, as held in a database file. */
export interface SqliteSessionRow {
  phone: string;
  half: 'mobile' | 'web';
  web: boolean;
}

/**
 * The session in one database instead of 844 files.
 *
 * Uses Node's built-in `node:sqlite` (22.5.0 and later) when it is there, and
 * `better-sqlite3` when it is not. Neither is a dependency of this package —
 * on a runtime with neither, the constructor throws saying what to install,
 * and {@link FileBackend} goes on needing nothing.
 *
 * One file holds any number of sessions; a backend addresses one number's one
 * half of it. The file handle is shared between the backends opened on it and
 * released when the last of them calls `close()`.
 */
export declare class SqliteBackend implements StorageBackend {
  constructor(opts: SqliteBackendOptions);
  readonly path: string;
  readonly phone: string;
  readonly web: boolean;
  /** Which driver this backend actually opened the file with. */
  readonly driver: 'node:sqlite' | 'better-sqlite3';
  read(key: StorageKey): string | null;
  write(key: StorageKey, value: string): void;
  remove(key: StorageKey): void;
  list(prefix?: string): StorageKey[];
  /** Let go of the database; the file closes once nobody else holds it. */
  close(): void;
  /** Every number and half the database file holds. */
  static sessionsIn(file: string, opts?: { driver?: 'node' | 'better-sqlite3' }): SqliteSessionRow[];
  /** The schema version this release writes and understands. */
  static SCHEMA_VERSION: number;
  /** The table the state lives in. */
  static TABLE: string;
}

/** What {@link copySession} did. */
export interface CopySessionResult {
  /** Keys written to the destination. */
  copied: StorageKey[];
  /** Keys left alone — already present, or gone from the source mid-copy. */
  skipped: StorageKey[];
  /** How much was copied, in UTF-8 bytes. */
  bytes: number;
}

/** What {@link compareSessions} found. */
export interface CompareSessionsResult {
  /** True when both hold the same keys with the same values. */
  ok: boolean;
  /** Keys the first has and the second does not. */
  missing: StorageKey[];
  /** Keys both have, holding different values. */
  differing: StorageKey[];
  /** Keys the second has and the first does not. */
  extra: StorageKey[];
}

/**
 * Copy every key from one backend to another. The source is not modified, and
 * a key the destination already holds is left alone unless `overwrite` is set —
 * so an interrupted copy is safe to run again.
 */
export declare function copySession(
  from: StorageBackend,
  to: StorageBackend,
  opts?: { overwrite?: boolean }
): CopySessionResult;

/**
 * Check that two backends hold the same state, reading both sides rather than
 * trusting that a copy said so. Worth running before deleting the original.
 */
export declare function compareSessions(
  a: StorageBackend,
  b: StorageBackend
): CompareSessionsResult;

/**
 * A session held only for the life of the process.
 *
 * Nothing survives the run: a number registered against this backend cannot be
 * recovered, because the keys that proved the registration are gone with it.
 */
export declare class MemoryBackend implements StorageBackend {
  constructor();
  read(key: StorageKey): string | null;
  write(key: StorageKey, value: string): void;
  remove(key: StorageKey): void;
  list(prefix?: string): StorageKey[];
  /** How many keys are held. Not part of the contract. */
  readonly size: number;
  /** Drop everything. Not part of the contract. */
  clear(): void;
}

// ────────────────────────────────────────────────────────────────────────────
// Device
// ────────────────────────────────────────────────────────────────────────────

/**
 * The device a new session registers as, from `WA_OS`, `WA_DEVICE` and the
 * `WA_DEVICE_*` fields in `process.env`. Read on every call, so setting them
 * before `createNewStore()` is enough. With none set: iPhone 18 Pro Max.
 */
export declare function getDeviceConfig(): DeviceConfig;

// ────────────────────────────────────────────────────────────────────────────
// Media
// ────────────────────────────────────────────────────────────────────────────

/** What `encryptMedia` hands back. */
export interface EncryptedMedia {
  /** Ciphertext with the 10-byte MAC appended — the bytes that go to the CDN. */
  encrypted: Buffer;
  /** SHA-256 over the plaintext; the message's `fileSha256`. */
  sha256Plain: Buffer;
  /** SHA-256 over `encrypted`; the message's `fileEncSha256`. */
  sha256Enc: Buffer;
  /** The key it was encrypted under, echoed back. */
  mediaKey: Buffer;
}

/**
 * `keyName` is the HKDF info string, not the media type — `'WhatsApp Image
 * Keys'`, `'WhatsApp Video Keys'`, and so on. A sticker is keyed as an image
 * and a voice note as audio; `getMediaKeyName()` in `whalibmob/lib/MediaService`
 * maps a media type to the right one.
 */
export declare function encryptMedia(plaintext: Buffer, mediaKey: Buffer, keyName: string): EncryptedMedia;
/** Verifies the trailing MAC and throws if it does not match. */
export declare function decryptMedia(encryptedWithMac: Buffer, mediaKey: Buffer, keyName: string): Buffer;
export declare function uploadMedia(...args: any[]): Promise<any>;
export declare function downloadMedia(url: string, mediaKey: Buffer, keyName: string, opts?: object): Promise<Buffer>;

// ────────────────────────────────────────────────────────────────────────────
// Message helpers
// ────────────────────────────────────────────────────────────────────────────

/** Normalises bare digits or a partial JID into a full one. */
export declare function makeJid(input: string): Jid;
export declare function generateMessageId(): string;
export declare const MessageSender: any;

// ────────────────────────────────────────────────────────────────────────────
// Signal key store utilities
// ────────────────────────────────────────────────────────────────────────────

/** Wraps a `SignalStore` with a 5-minute in-memory cache. */
export declare function makeCacheableSignalKeyStore<T>(store: T): T & { flushCache(): Promise<void> };
/** Wraps a `SignalStore` with batched-write (transaction) semantics. */
export declare function addTransactionCapability<T>(store: T): T & {
  transaction<R>(fn: () => Promise<R>, key?: string): Promise<R>;
  isInTransaction(): boolean;
};
/** The account's JID, or throws describing what is missing. */
export declare function assertMeId(store: WhalibmobStore | WhalibmobWebStore): Jid;

// ────────────────────────────────────────────────────────────────────────────
// History sync
// ────────────────────────────────────────────────────────────────────────────

export declare const HistorySyncType: Record<string, number>;
export declare const HistorySyncTypeName: Record<number, string>;
export declare function processHistorySyncNotification(...args: any[]): Promise<any>;
export declare function decodeHistorySyncNotification(buf: Buffer): any;
export declare function decodeHistorySync(buf: Buffer): any;
export declare function decodeAppStateSyncKeyShare(buf: Buffer): any;
export declare function saveAppStateSyncKeys(...args: any[]): any;
export declare function loadAppStateSyncKeys(...args: any[]): any;
export declare function mergeHistoryToStore(...args: any[]): any;
export declare function decryptHistoryBlob(blob: Buffer, key: Buffer): Buffer;
export declare function deriveHistoryKeys(key: Buffer): any;

// ────────────────────────────────────────────────────────────────────────────
// Companion pairing internals
// ────────────────────────────────────────────────────────────────────────────

export declare function generatePairingCode(): string;
export declare function derivePairingCodeKey(...args: any[]): any;
export declare function buildWrappedEphemeralPub(...args: any[]): any;
export declare function decipherLinkPublicKey(...args: any[]): any;
export declare function buildCompanionFinishBundle(...args: any[]): any;
export declare function configureSuccessfulPairing(...args: any[]): any;
export declare function encodeCompanionRegisterPayload(...args: any[]): Buffer;
export declare function encodeCompanionLoginPayload(...args: any[]): Buffer;

// ────────────────────────────────────────────────────────────────────────────
// Internals exported for advanced use.
//
// These are typed loosely on purpose: their surfaces are large and mostly
// internal, and a plausible-looking wrong signature would be worse than `any`.
// ────────────────────────────────────────────────────────────────────────────

export declare const SignalProtocol: any;
export declare const SignalStore: any;
export declare const SenderKeyStore: any;
export declare const SenderKeyCrypto: any;
export declare const DeviceManager: any;
export declare const AppStateStore: any;
export declare const AppStateSync: any;
export declare const APP_STATE_COLLECTIONS: string[];
export declare const LT_HASH: any;
export declare const ReachoutTimelock: any;
export declare const WAM: any;
export declare const encodeWAM: any;
export declare const BinaryInfo: any;
export declare const WEB_EVENTS: any;
export declare const WEB_GLOBALS: any;
export declare function decodeArgo(buf: Buffer): any;
export declare function tryDecodeArgo(buf: Buffer): any;

// ────────────────────────────────────────────────────────────────────────────
// Namespaces
// ────────────────────────────────────────────────────────────────────────────

/**
 * Everything above this line is a name picked out of a module by hand.
 * Everything below is the rest of the library: each module of `lib/`, whole,
 * under a name of its own. Nothing above is renamed or removed by any of it.
 *
 * `wa.MediaService` is the object `require('whalibmob/lib/MediaService')`
 * returns — deep requires work too, and always have. Four namespaces are
 * gathered from the several modules of a directory rather than being one
 * module: `Signal`, `Signal.libsignal`, `AppState` and `Image`.
 *
 * The members declared on each namespace below are typed. The rest of a module
 * is reachable and untyped, the same way `MessageSender` and `SignalProtocol`
 * are above — this file has never claimed to describe the internals, and a
 * namespace does not change that.
 */
export interface LibModule {
  [name: string]: any;
}

/**
 * `whalibmob/lib/store/Backend` — the storage contract itself: the key names a
 * backend has to honour, and the checks that go with them. The implementations
 * are {@link FileBackend} and {@link MemoryBackend}, declared above.
 */
export declare const LoginFailure: any;
export declare const StoreBackend: {
  /** Every key that is a fixed name rather than one generated per record. */
  KEYS: readonly string[];
  /** The prefix the per-record pre-key keys are built on: `'pre-key/'`. */
  PRE_KEY_PREFIX: string;
  /** The key one pre-key id is stored under. Throws on a non-integer id. */
  preKeyKey(id: number): StorageKey;
  /** The id back out of a pre-key key, or `null` when the key is not one. */
  preKeyId(key: StorageKey): number | null;
  /** Whether a string is a key every backend must accept. */
  isValidKey(key: unknown): boolean;
  /** Throw unless `backend` implements the contract. Returns it when it does. */
  assertBackend<T>(backend: T, what?: string): T;
};

/**
 * `whalibmob/lib/store/migrate` — moving a session from one backend to another
 * and checking that it landed. Both members are also exported flat, above.
 */
export declare const StoreMigrate: {
  copySession: typeof copySession;
  compareSessions: typeof compareSessions;
};

/**
 * `whalibmob/lib/MediaService` — the encryption, upload and download beneath
 * `client.downloadMedia()`. Everything it exports is typed.
 */
export declare const MediaService: {
  /**
   * Upload path and HKDF info string per media type. Besides the message media
   * types it holds one that is not a message: `'md-msg-hist'`, the encrypted
   * chat-history blob a primary uploads when it links a companion and the history
   * is too large to send inline (over 64 KiB deflated).
   */
  MEDIA_PATH: Record<string, { path: string; keyName: string }>;
  encryptMedia(plaintext: Buffer, mediaKey: Buffer, keyName: string): EncryptedMedia;
  decryptMedia(encryptedWithMac: Buffer, mediaKey: Buffer, keyName: string): Buffer;
  uploadMedia(...args: any[]): Promise<any>;
  /** `opts.fileEncSha256` checks the blob as it arrived, before decrypting. */
  downloadMedia(
    url: string,
    mediaKey: Buffer,
    keyName: string,
    opts?: { web?: boolean; fileEncSha256?: Buffer; device?: DeviceConfig }
  ): Promise<Buffer>;
  /** Plain GET, no decryption — profile pictures are served in the clear. */
  httpGetBuffer(url: string, opts?: { web?: boolean; device?: DeviceConfig }): Promise<Buffer>;
  /** HKDF-SHA256 over the media key: 112 bytes of IV, cipher key and MAC key. */
  deriveMediaKeyData(mediaKey: Buffer, keyName: string): Buffer;
  /** `'image'` → `'WhatsApp Image Keys'`. `null` for a type it does not know. */
  getMediaKeyName(mediaType: string): string | null;
  /** The absolute URL, built from `directPath` when there is no `url`. */
  resolveMediaUrl(url: string | null, directPath: string | null): string | null;
};

/** `whalibmob/lib/proto/MessageProto` — the message protobufs. */
export declare const MessageProto: LibModule & {
  /**
   * Raw decrypted bytes into a `DecodedMessage`. Envelopes — view-once,
   * ephemeral, deviceSent, documentWithCaption, edited — are opened, so what
   * comes back is the message inside with `viewOnce` / `ephemeral` / `edited`
   * recorded on it. `depth` is internal; leave it unset.
   */
  decodeMessageContainer(buf: Buffer, depth?: number): DecodedMessage;
  /** The generic protobuf field walker, keyed by field number. */
  decodeFields(buf: Buffer): Record<number, any>;
  encodeMessage(...args: any[]): Buffer;
  encodeImageMessage(opts: Record<string, any>): Buffer;
  encodeVideoMessage(opts: Record<string, any>): Buffer;
  encodeAudioMessage(opts: Record<string, any>): Buffer;
  encodeDocumentMessage(opts: Record<string, any>): Buffer;
  encodeStickerMessage(opts: Record<string, any>): Buffer;
  encodePollCreationMessage(opts: Record<string, any>):
    { payload: Buffer; messageSecret: Buffer; encKey: Buffer };
};

/** `whalibmob/lib/messages/` — sending, and the receipts that go with it. */
export declare const Messages: {
  MessageSender: LibModule;
  /**
   * Asking the sender's phone to upload a file again. `client
   * .requestMediaRetry()` and `client.decryptMediaRetry()` are these, wired up.
   */
  MediaRetry: {
    /** HKDF-SHA256(mediaKey, "WhatsApp Media Retry Notification"), 32 bytes. */
    mediaRetryKey(mediaKey: Buffer): Buffer;
    encryptRetryReceipt(msgId: string, mediaKey: Buffer):
      { ciphertext: Buffer; iv: Buffer };
    decryptRetryNotification(
      notif: MediaRetryNotification, mediaKey: Buffer): MediaRetryResult;
    buildRetryReceiptNode(
      info: { id: string; chatJid: Jid; fromMe: boolean; participant?: Jid },
      mediaKey: Buffer, ownJid: Jid, BinaryNode: any): any;
    /** `null` when the node is not a media-retry notification. */
    parseRetryNotification(node: any, helpers: {
      findChild: (node: any, tag: string) => any;
      getContent: (node: any) => Buffer | null;
    }): MediaRetryNotification | null;
    RETRY_KEY_INFO: string;
  };
  ReportingToken: LibModule;
  MessageSecret: LibModule;
  MessageSecretStore: LibModule;
  AdditionalNodes: LibModule;
  StickerPack: LibModule;
  TcTokenStore: LibModule;
};

/**
 * `whalibmob/lib/signal/` — SignalProtocol.js, SignalStore.js and SenderKey.js
 * gathered into one namespace, with the vendored libsignal under its own.
 */
export declare const Signal: LibModule & {
  SignalProtocol: any;
  SignalStore: any;
  SenderKeyStore: any;
  SenderKeyCrypto: any;
  /**
   * The vendored libsignal (MIT, WebAssembly core): `encrypt`, `decrypt`,
   * `processPreKeyBundle`, `groupEncrypt`, `groupDecrypt`,
   * `createSenderKeyDistribution`, `processSenderKeyDistribution`, ...
   */
  libsignal: LibModule;
};

/** `whalibmob/lib/appstate/` — the synced state a companion keeps in step. */
export declare const AppState: LibModule & {
  AppStateStore: any;
  COLLECTIONS: string[];
  AppStateSync: LibModule;
  LTHash: LibModule;
  Mutations: LibModule;
  SyncdProto: LibModule;
};

/**
 * `whalibmob/lib/image/` — the decoders behind the inline thumbnails, and the
 * JPEG encoder that writes them. No native dependency; sharp or jimp are used
 * when installed and this is what runs when they are not.
 */
export declare const Image: LibModule & {
  /** Width and height from the file header, for every format below. */
  decodeImage(buf: Buffer): any;
  canDecode(buf: Buffer): boolean;
  toSquareJpeg(...args: any[]): Buffer | null;
  toScaledJpeg(...args: any[]): Buffer | null;
  encodeJpeg(...args: any[]): Buffer;
  Jpeg: LibModule;
  JpegEncoder: LibModule;
  Png: LibModule;
  Gif: LibModule;
  Bmp: LibModule;
};

/** Registration, sessions, and the device a session presents itself as. */
export declare const Client: LibModule;
export declare const Registration: LibModule;
export declare const RegistrationSteps: LibModule;
export declare const EdgeRouting: LibModule;
export declare const AbPropsStore: LibModule;
export declare const Username: LibModule;
export declare const Report: LibModule;
export declare const Store: LibModule;
export declare const WebStore: LibModule;
export declare const DeviceConfig: LibModule;
/**
 * `whalibmob/lib/DeviceManager` — the module, not the class. The flat
 * `DeviceManager` export is the class; this is what it comes from, so
 * `makeDeviceJid`, `phoneFromJid` and `jidStrToObj` can be reached too.
 */
export declare const Devices: LibModule;
export declare const PlayStore: LibModule;
export declare const PlayStoreDevice: LibModule;
export declare const AndroidApk: LibModule;
export declare const Attestation: LibModule;
export declare const Tokens: LibModule;
export declare const PushClient: LibModule;
export declare const Fcm: LibModule;
export declare const FcmMcs: LibModule;
/** `whalibmob/lib/apns` — the iOS push line: activation, token, push code. */
export declare const Apns: LibModule;
/** `whalibmob/lib/apns-courier` — the APNs stream the push code arrives on. */
export declare const ApnsCourier: LibModule;
/** `whalibmob/lib/plist` — Apple property lists, as APNs speaks them. */
export declare const Plist: LibModule;

/**
 * X25519 through Node's own OpenSSL — a drop-in for `curve25519-js`, roughly
 * 19x faster on `sharedKey` and byte-identical to it.
 *
 * `sign` and `verify` are XEdDSA and stay on the JavaScript implementation:
 * Node's Ed25519 is a different scheme and would produce different bytes.
 */
export declare const Curve: LibModule & {
  generateKeyPair(seed: Buffer | Uint8Array): { private: Buffer; public: Buffer };
  sharedKey(priv: Buffer | Uint8Array, pub: Buffer | Uint8Array): Buffer;
  sign(priv: Buffer | Uint8Array, message: Buffer | Uint8Array): Buffer;
  verify(pub: Buffer | Uint8Array, message: Buffer | Uint8Array, signature: Buffer | Uint8Array): boolean;
  /** Whether Node's X25519 is in use; `false` means the JavaScript fallback is. */
  NATIVE: boolean;
};

/**
 * HKDF-SHA256 through Node's own OpenSSL — roughly 2.2x faster than the
 * JavaScript implementation and byte-identical to it. Returns a `Buffer`,
 * not the `ArrayBuffer` Node's own `hkdfSync` hands back.
 */
export declare const Hkdf: LibModule & {
  hkdfSha256(
    ikm: Buffer | Uint8Array,
    salt: Buffer | Uint8Array | string,
    info: Buffer | Uint8Array | string,
    length: number
  ): Buffer;
  /** Whether Node's HKDF is in use; `false` means the JavaScript fallback is. */
  NATIVE: boolean;
};

/** Linking to an account that already exists. */
export declare const PairingCode: LibModule;
export declare const CompanionPairing: LibModule;
export declare const QrPairing: LibModule;
export declare const PasskeyPairing: LibModule;
export declare const WebVersion: LibModule;
export declare const WebProto: LibModule;

/** The wire. */
export declare const BinaryNode: LibModule;
export declare const Noise: LibModule;
export declare const WebSocketStream: LibModule;
export declare const Socks: LibModule;
export declare const OfflineNodeProcessor: LibModule;
export declare const MessageKinds: LibModule;
export declare const AtomicWrite: LibModule & {
  writeFileAtomic(file: string, data: string | Buffer, opts?: { sync?: boolean }): void;
};
export declare const Constants: LibModule;
export declare const Logger: LibModule;
/**
 * `whalibmob/lib/errors.js` — what the library's own errors are made of.
 *
 * Every error whalibmob raises itself is a Boom: still an `Error`, with an
 * HTTP-style status on `err.output.statusCode` (400 bad input, 401 not
 * authenticated, 404 missing, 408 timed out, 428 not connected, 500 unexpected,
 * 502 a server answered wrongly, or the server's own status passed through).
 * Errors that come from Node or a dependency reach the caller as they are, so
 * test `err.isBoom` before reading `err.output`.
 */
export declare const Errors: {
  Boom: typeof HapiBoom;
  /** `code` when it is an integer status from 400 to 599, else `fallback` (502). */
  statusFrom(code: unknown, fallback?: number): number;
};
/** `@hapi/boom`'s `Boom`, re-exported: the class the library's errors are instances of. */
export declare const Boom: typeof HapiBoom;
export type Boom<Data = any> = HapiBoom<Data>;
/**
 * `whalibmob/lib/proto.js` — the handshake payloads. The message protobufs are
 * the directory of the same name, and are `MessageProto`.
 */
export declare const Proto: LibModule;

export declare const MediaThumbnail: LibModule;
export declare const GroupParticipant: LibModule;
export declare const HistorySyncHandler: LibModule;
export declare const AuthUtils: LibModule;
export declare const Argo: LibModule;
export declare const WAUSync: LibModule;

/** Primary-role linking implementation and pure protocol helpers. */
export declare const PrimaryLinking: LibModule;
export declare const PrimaryLinkCrypto: LibModule;
export declare const PrimaryLinkQr: LibModule;
export declare const PrimaryLinkStore: LibModule;
export declare const PrimaryBootstrap: LibModule;
/** `whalibmob/lib/primary/` — what a primary keeps for the companions it links. */
export declare const Primary: {
  MessageStore: LibModule;
  HistoryExport: LibModule;
  Readiness: LibModule;
  CompanionRequests: LibModule;
  SettingsKey: LibModule;
  BroadcastLists: LibModule;
};

/** One browser asking to link: its pairing requests collapsed to the newest. */
export interface LinkInvitationGroup {
  /** The browser's fingerprint (`PrimaryLinkInvitation.companion`); null when the request carries none. A label, not proof. */
  companion: string | null;
  newest: { id: string; expiresAt: number };
  /** How many requests this browser sent. A request without a fingerprint is always a group of one. */
  count: number;
}
/** `{ id }` is one request; `{ ambiguous }` is a choice the person has to make; `{ none }` is nothing to pick. */
export type LinkInvitationChoice = { id: string } | { ambiguous: LinkInvitationGroup[] } | { none: true };
/** What went wrong in one line, and the step to take in another. Plain English; the error code is unchanged. */
export interface LinkExplanation { title: string; next: string; }
/** The slice of a primary client the link commands use. `WhalibmobClient` satisfies it. */
export interface LinkCommandsClient {
  getPrimaryLinkReadiness(): Promise<PrimaryLinkReadiness>;
  getPrimaryLinkInvitations(): PrimaryLinkInvitation[] | Promise<PrimaryLinkInvitation[]>;
  approveCompanionCode(code: string, options: { invitationId: string }): Promise<PrimaryLinkResult>;
  approveCompanionQr(payload: string, options?: PrimaryLinkCommonOptions): Promise<PrimaryLinkResult>;
  bootstrapPrimaryCompanion(options: PrimaryBootstrapOptions): Promise<PrimaryBootstrapResult>;
}
/**
 * `getPrimaryLinkStatus()` (a `PrimaryLinkStatus`), or as much of it as a caller has: how the companion was linked and
 * when, which device the latest link made, and what history it was handed.
 */
export interface LinkJournalView {
  phase?: string;
  confirmed?: boolean;
  startedAt?: number | null;
  linkedAt?: number | null;
  expectedDeviceId?: number | null;
  bootstrapPhase?: string | null;
  bootstrap?: { phase?: string; errorCode?: string | null; resumable?: boolean };
  delivered?: { chats: number; records: number } | null;
  devices?: Array<{ deviceId: number; keyIndex: number }>;
  method?: string | null;
  deviceId?: number | null;
  keyIndex?: number;
}
/** What the link commands throw: the library's error, with the link's own context attached. */
export interface LinkCommandError extends Error {
  code?: string;
  /** Every reason readiness refused, first one being `code`. */
  blockers?: PrimaryLinkBlocker[];
  readiness?: PrimaryLinkReadiness;
  /** The approval went through and the bootstrap then failed: approving again is the wrong answer. */
  afterApproval?: boolean;
  invitationId?: string;
  operationId?: string;
  /** From a bootstrap that had started: whether a resume can go on from where it stopped. */
  resumable?: boolean;
}
/** What `confirm` is asked about: the browser the request was chosen for (a QR names its own). */
export interface LinkConfirmPrompt {
  /** The question in words, naming the browser; how to answer it is the front end's to add. */
  question: string;
  invitationId?: string;
  /** The browser's fingerprint; null when the request carries none. */
  companion?: string | null;
}
export interface LinkRunOptions {
  client: LinkCommandsClient;
  /** Asked once, after the request is chosen, only when the history is known to be partial; no function is a no. */
  confirm?: (readiness: PrimaryLinkReadiness, ask: LinkConfirmPrompt) => boolean | Promise<boolean>;
  /** One line at a time. */
  print?: (line: string) => void;
}
export type LinkCodeResult =
  | { status: 'sent'; invitationId: string; approval: PrimaryLinkResult; bootstrap: PrimaryBootstrapResult }
  | { status: 'choose'; groups: LinkInvitationGroup[] }
  | { status: 'aborted' };
export type LinkQrResult =
  | { status: 'sent'; approval: PrimaryLinkResult; bootstrap: PrimaryBootstrapResult }
  | { status: 'aborted' };
/** The slice of a primary client `/link-unlock` uses. `WhalibmobClient` satisfies it. */
export interface LinkUnlockClient {
  getPrimaryLinkLockHolder(): { holder: PrimaryLinkHolder | null };
  unlockPrimaryLink(options?: { holder?: PrimaryLinkHolder | null }): { holder: PrimaryLinkHolder | null };
}
export type LinkUnlockResult =
  | { status: 'none' }
  | { status: 'kept'; holder: PrimaryLinkHolder }
  | { status: 'broken'; holder: PrimaryLinkHolder };
/**
 * `whalibmob/lib/cli/linkCommands` — the logic behind the CLI's link commands, with no terminal in it:
 * readiness, the choice between pairing requests, an optional coverage confirmation, the approval, then the
 * bootstrap with the stored history; the `/linked-devices` and `/link-status` views; a message and a next step
 * for every error code.
 */
export interface LinkCommandsModule {
  /**
   * The commands the messages point to: `/link-code`, `/link-qr`, `/link-invitations`, `/link-status`,
   * `/linked-devices`, `/link-retire`, `/link-remove ID|all`, `/link-confirm FILE|JSON`, `/link-bootstrap --resume` (also under `resend`, with
   * `--resend-uncertain`) and `/link-unlock`, with the CLI's own `/connect`, `/disconnect`, `/reconnect`, `/reg` and `/name`.
   */
  COMMANDS: Readonly<Record<string, string>>;
  /**
   * Collapse duplicate requests from one browser to its newest, newest browser first. A request without a fingerprint is its
   * own group. A request that has expired by `now` (default: the present, as a number or a function) is not counted.
   */
  groupInvitations(invitations: PrimaryLinkInvitation[], now?: number | (() => number)): LinkInvitationGroup[];
  /**
   * Never guesses between browsers. `selector` is a group number (`'1'`) or an id prefix of 6 or more hex characters.
   * Requests that have expired by `now` (default: the present) are not offered.
   */
  chooseInvitation(invitations: PrimaryLinkInvitation[], selector?: string | number, now?: number | (() => number)): LinkInvitationChoice;
  /** The groups still live at `now`, numbered from 1 as `chooseInvitation` numbers them, with the id to choose by. */
  formatInvitations(groups: LinkInvitationGroup[], now?: number | (() => number)): string[];
  /** One line for a request as it arrives (the `primary_link_invitation` event): `  link request   companion <c>   code window 3:00   id <first 8>`. */
  formatInvitationNotice(invitation: PrimaryLinkInvitation, now?: number | (() => number)): string;
  /**
   * `error` is optional: a busy journal's `holder` makes the message say who has it; a bootstrap's `resumable` false
   * says its attempt can never continue, and `bootstrapPhase` where it stopped. `context` is `'unlock'` when the error
   * came from the unlock command itself (a takeover in progress is then told to wait and run it again), `'bootstrap'`
   * when it came from a bootstrap (a timeout, a cancel or a dropped connection is then answered with the resume), and
   * `'status'` for the error a bootstrap recorded, as `/link-status` shows it, and `'listen'` for an event in
   * `wa listen`, which has no shell (it is told to restart wa, never a shell command).
   */
  explainError(code: unknown, error?: { holder?: PrimaryLinkHolder | null; resumable?: boolean; bootstrapPhase?: string | null } | null, context?: 'unlock' | 'bootstrap' | 'status' | 'listen'): LinkExplanation;
  explainBlocker(blocker: PrimaryLinkBlocker | { code?: string; detail?: object }): LinkExplanation;
  /**
   * An error caught from the link commands, as lines: what happened, what to do, the code. `context` as for
   * `explainError`; an error marked `afterApproval` is read as a bootstrap's.
   */
  describeError(error: unknown, context?: 'unlock' | 'bootstrap'): string[];
  formatReadiness(readiness: PrimaryLinkReadiness): string[];
  formatBootstrapResult(result: PrimaryBootstrapResult | undefined): string[];
  formatLinkedDevices(options: {
    phone?: string; devices?: Array<{ deviceId: number; keyIndex: number }>;
    journal?: LinkJournalView | null; history?: { chats?: number; records?: number } | null;
  }): string[];
  formatLinkStatus(status: LinkJournalView | undefined): string[];
  runLinkCode(options: LinkRunOptions & { code: string; selector?: string | number; now?: number | (() => number) }): Promise<LinkCodeResult>;
  runLinkQr(options: LinkRunOptions & { payload: string; options?: PrimaryLinkCommonOptions }): Promise<LinkQrResult>;
  /**
   * `/link-unlock`: prints who holds the link journal's lock and what breaking it means, asks `confirm` (only `true`
   * is a yes; no function is a no), and breaks that holder's lock and no other. A lock another program took in the
   * meantime makes `unlockPrimaryLink` throw PRIMARY_LINK_STORE_BUSY, which goes to the caller.
   */
  runLinkUnlock(options: { client: LinkUnlockClient; confirm?: (question: string) => boolean | Promise<boolean>; print?: (line: string) => void }): Promise<LinkUnlockResult>;
  /**
   * For events that can come once per message (`primary_message_store_error` on a full disk): the function returned
   * answers whether a report of `code` is shown now, once per code each `windowMs` (default a minute). Shown, it
   * gives how many were held back since the last one shown; held back, null.
   */
  createEventLimiter(options?: { windowMs?: number; now?: number | (() => number) }): (code: string) => { held: number } | null;
  /** The line that says how many reports were held back: `  (2 more like this since the last one were not shown)`. */
  formatHeldBack(held: number): string;
}
/** `whalibmob/lib/cli/` — the command line's logic, for a front end other than `cli.js` too. */
/** The CLI's interactive-message commands, with no terminal in them. */
export interface InteractiveCommandsModule {
  /** /button, /card, /list, /carousel, /legacybuttons, /template, /flowreply. */
  COMMANDS: readonly string[];
  /** The usage lines of each command, its example last. */
  USAGE: Readonly<Record<string, string[]>>;
  /**
   * The client method and options a command line asks for. `rest` is what
   * follows `<cmd> <jid>`. Throws a 400 error whose `usage` holds the usage lines.
   */
  parseInteractiveCommand(cmd: string, rest: string): {
    method: 'sendInteractive' | 'sendList' | 'sendCarousel' | 'sendButtons' | 'sendTemplate' | 'sendInteractiveResponse';
    opts: Record<string, unknown>;
  };
  usageOf(cmd: string): string[];
  /** What follows `<cmd> <jid>` on a line, as typed. */
  restOfLine(line: string): string;
  /** The [label, value] lines the shell prints for a reply. */
  formatInteractiveReply(reply: unknown): Array<[string, string]>;
  /** `Label=target` as one native-flow button. */
  flowButton(part: string): InteractiveButton;
}
/** The flash call, read from the call log of the phone `wa` runs on (Termux:API). */
export interface FlashCallModule {
  /** The latest calls, or `null` on a machine without a call log to read. */
  readCalls(): Promise<Array<{ number: string; date: string }> | null>;
  /**
   * Waits until `until` (ms) for a call that is not among `before` and that
   * `matches` accepts. Resolves to its digits, or `null`.
   */
  waitForCall(opts: {
    before: Array<{ number: string; date: string }>;
    matches: (number: string) => boolean;
    until: number;
    stopped?: () => boolean;
    read?: () => Promise<Array<{ number: string; date: string }> | null>;
    pollMs?: number;
  }): Promise<string | null>;
  /** The digits of a line that is only a phone number, or `null`. */
  bareNumber(line: string): string | null;
}
export declare const Cli: {
  LinkCommands: LinkCommandsModule;
  InteractiveCommands: InteractiveCommandsModule;
  FlashCall: FlashCallModule;
  MoreCommands: LibModule;
};
