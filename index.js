'use strict';
//
const { WhalibmobClient, checkNumberStatus, fetchIosVersion, fetchWaVersion, assertRegistrationKeys, getInteractiveResponse } = require('./lib/Client');
const { getDeviceConfig } = require('./lib/DeviceConfig');
const { fetchAndroidVersion, currentVersionFor, refreshSessionVersion } = require('./lib/Registration');
const SessionPaths = require('./lib/SessionPaths');
const PrimaryLinking = require('./lib/PrimaryLinking');
const PrimaryLinkCrypto = require('./lib/PrimaryLinkCrypto');
const PrimaryLinkQr = require('./lib/PrimaryLinkQr');
const PrimaryLinkStore = require('./lib/PrimaryLinkStore');
const PrimaryBootstrap = require('./lib/PrimaryBootstrap');
const { parseWhatsAppWebPublicProof } = require('./lib/WhatsAppWebProof');
const { createNewStore, saveStore, loadStore, toSixParts, fromSixParts, storeToJson, storeFromJson } = require('./lib/Store');
const { checkIfRegistered, requestSmsCode, verifyCode, resetTwoFactorPin } = require('./lib/Registration');
const { SignalProtocol } = require('./lib/signal/SignalProtocol');
const WAM = require('./lib/WAM');
const { SignalStore } = require('./lib/signal/SignalStore');
const { SenderKeyStore, SenderKeyCrypto } = require('./lib/signal/SenderKey');
const { DeviceManager } = require('./lib/DeviceManager');
const { encryptMedia, decryptMedia, uploadMedia, downloadMedia } = require('./lib/MediaService');
const { MessageSender, makeJid, generateMessageId } = require('./lib/messages/MessageSender');
const { GroupParticipantResult, GroupJoinRequest } = require('./lib/GroupParticipant');
const { AppStateStore, COLLECTIONS: APP_STATE_COLLECTIONS } = require('./lib/appstate/AppStateStore');
const ReachoutTimelock = require('./lib/ReachoutTimelock');
const LoginFailure = require('./lib/LoginFailure');
const { decodeArgo, tryDecodeArgo } = require('./lib/argo/ArgoDecoder');
const AppStateSync = require('./lib/appstate/AppStateSync');
const { PATCH_INTEGRITY: LT_HASH } = require('./lib/appstate/LTHash');
const {
  makeCacheableSignalKeyStore,
  addTransactionCapability,
  assertMeId,
  initAuthCreds
} = require('./lib/auth-utils');
const {
  createNewWebStore, saveWebStore, loadWebStore, webSessionPath
} = require('./lib/WebStore');
const {
  generatePairingCode,
  derivePairingCodeKey,
  buildWrappedEphemeralPub,
  decipherLinkPublicKey,
  buildCompanionFinishBundle
} = require('./lib/PairingCode');
const { configureSuccessfulPairing } = require('./lib/CompanionPairing');
const { fetchWaWebVersion } = require('./lib/WebVersion');
const {
  encodeCompanionRegisterPayload,
  encodeCompanionLoginPayload
} = require('./lib/webproto');
const {
  processHistorySyncNotification,
  decodeHistorySyncNotification,
  decodeHistorySync,
  decodeAppStateSyncKeyShare,
  saveAppStateSyncKeys,
  loadAppStateSyncKeys,
  mergeHistoryToStore,
  decryptHistoryBlob,
  deriveHistoryKeys,
  HistorySyncType,
  HistorySyncTypeName
} = require('./lib/HistorySyncHandler');

// Everything below is bound to a name before it is exported
// Not for tidiness.

// Receive the verification code as a silent push, without an SMS — opens the
// listener the native client of that platform keeps open.
const receivePushCode = (store, device, opts) => {
  const dev = device || (store && store.device);
  return require('./lib/PushClient')
    .pushClientFor(dev)
    .receivePushCode(store, dev, opts);
};

// Whether the device profile can do push verification at all.
const supportsPush = (device) => require('./lib/PushClient').supportsPush(device);

// Where a session's files live: one folder per number inside the
// authentication folder. The same resolver the CLI uses.
const {
  defaultBaseDir, sessionDirFor, storeFileFor, webStoreFileFor,
  listSessions, migrateSession
} = SessionPaths;

const { encodeWAM, BinaryInfo, WEB_EVENTS, WEB_GLOBALS } = WAM;

// Where a session's state goes. FileBackend is what the library has always
// done — JSON files, same names — and is the default; anything implementing
// the same four methods can take its place. See lib/store/Backend.js.
const StoreBackend    = require('./lib/store/Backend');
const { FileBackend }   = require('./lib/store/FileBackend');
const { MemoryBackend } = require('./lib/store/MemoryBackend');
const { SqliteBackend } = require('./lib/store/SqliteBackend');
const StoreMigrate      = require('./lib/store/migrate');
const { copySession, compareSessions } = StoreMigrate;

// ─── The namespaces ──────────────────────────────────────────────────────────
//
// Every module of lib/, whole, under a name of its own — see the note at the
// foot of module.exports for what the names mean and why they are these.

const Client           = require('./lib/Client');
const Registration     = require('./lib/Registration');
const RegistrationSteps = require('./lib/RegistrationSteps');
const EdgeRouting      = require('./lib/EdgeRouting');
const AbPropsStore     = require('./lib/AbPropsStore');
const Username         = require('./lib/Username');
const Report           = require('./lib/Report');
const Store            = require('./lib/Store');
const WebStore         = require('./lib/WebStore');
const DeviceConfig     = require('./lib/DeviceConfig');
const Devices          = require('./lib/DeviceManager');
const PlayStore        = require('./lib/PlayStore');
const PlayStoreDevice  = require('./lib/playstore-device');
const AndroidApk       = require('./lib/AndroidApk');
const Attestation      = require('./lib/Attestation');
const Tokens           = require('./lib/tokens');
const PushClient       = require('./lib/PushClient');
const Fcm              = require('./lib/fcm');
const FcmMcs           = require('./lib/fcm-mcs');
const Apns             = require('./lib/apns');
const ApnsCourier      = require('./lib/apns-courier');
const Plist            = require('./lib/plist');

const PairingCode      = require('./lib/PairingCode');
const CompanionPairing = require('./lib/CompanionPairing');
const QrPairing        = require('./lib/QrPairing');
const PasskeyPairing   = require('./lib/PasskeyPairing');
const WebVersion       = require('./lib/WebVersion');
const WebProto         = require('./lib/webproto');

const BinaryNode           = require('./lib/BinaryNode');
const Curve                = require('./lib/curve');
const Hkdf                 = require('./lib/hkdf');
const Noise                = require('./lib/noise');
const WebSocketStream      = require('./lib/WebSocketStream');
const Socks                = require('./lib/socks');
const OfflineNodeProcessor = require('./lib/OfflineNodeProcessor');
const AtomicWrite          = require('./lib/atomicWrite');
const MessageKinds         = require('./lib/proto/MessageKinds');
const Constants            = require('./lib/constants');
const Logger               = require('./lib/logger');
// lib/errors.js — what every error this library raises is made of. Boom is
// @hapi/boom's class, the same one a caller would get from requiring it.
const Errors               = require('./lib/errors');
const Boom                 = Errors.Boom;
// lib/proto.js — the handshake payloads. The message protobufs are the
// directory of the same name, and are MessageProto.
const Proto                = require('./lib/proto.js');

const MessageProto     = require('./lib/proto/MessageProto');
const MediaService     = require('./lib/MediaService');
const MediaThumbnail   = require('./lib/MediaThumbnail');
const GroupParticipant = require('./lib/GroupParticipant');

const Messages = {
  MessageSender:  require('./lib/messages/MessageSender'),
  AdditionalNodes: require('./lib/messages/AdditionalNodes'),
  StickerPack:    require('./lib/messages/StickerPack'),
  MediaRetry:     require('./lib/messages/MediaRetry'),
  MessageSecret:  require('./lib/messages/MessageSecret'),
  MessageSecretStore: require('./lib/messages/MessageSecretStore'),
  ReportingToken: require('./lib/messages/ReportingToken'),
  TcTokenStore:   require('./lib/messages/TcTokenStore')
};

// The decoders behind the inline thumbnails, and the encoder that makes them.
// lib/image/index.js is the whole story for most callers; the per-format
// modules are here for the rest.
const Image = Object.assign({}, require('./lib/image'), {
  Jpeg:        require('./lib/image/Jpeg'),
  JpegEncoder: require('./lib/image/JpegEncoder'),
  Png:         require('./lib/image/Png'),
  Gif:         require('./lib/image/Gif'),
  Bmp:         require('./lib/image/Bmp')
});

const HistorySyncHandler = require('./lib/HistorySyncHandler');
const AuthUtils          = require('./lib/auth-utils');
const Argo               = require('./lib/argo/ArgoDecoder');
const WAUSync            = require('./lib/WAUSync');

// Signal — lib/signal/. SignalProtocol.js, SignalStore.js and SenderKey.js have
// no name in common, so the three are one namespace. The vendored libsignal
// (lib/signal/libsignal, MIT, WebAssembly core) keeps its own names.
const Signal = Object.assign({},
  require('./lib/signal/SignalProtocol'),
  require('./lib/signal/SignalStore'),
  require('./lib/signal/SenderKey'),
  {
    // The barrel, plus the modules it builds on, under `internals`. Added to a
    // copy so require('whalibmob/lib/signal/libsignal') stays what it is.
    libsignal: Object.assign({}, require('./lib/signal/libsignal'), {
      internals: {
        bytes:              require('./lib/signal/libsignal/bytes'),
        crypto:             require('./lib/signal/libsignal/crypto'),
        curve:              require('./lib/signal/libsignal/curve'),
        errors:             require('./lib/signal/libsignal/errors'),
        legacySessionCodec: require('./lib/signal/libsignal/legacy-session-codec'),
        legacySession:      require('./lib/signal/libsignal/legacy-session'),
        lock:               require('./lib/signal/libsignal/lock'),
        prekeyHeader:       require('./lib/signal/libsignal/prekey-header'),
        sessionFormat:      require('./lib/signal/libsignal/session-format'),
        store:              require('./lib/signal/libsignal/store')
      }
    })
  });

// lib/primary/ — what this account keeps while it is the primary device, so
// it has a history to hand the companions it links, and the encoder that
// hands it over.
const Primary = {
  MessageStore:  require('./lib/primary/MessageStore'),
  HistoryExport: require('./lib/primary/HistoryExport'),
  Readiness:     require('./lib/primary/Readiness'),
  CompanionRequests: require('./lib/primary/CompanionRequests'),
  SettingsKey:   require('./lib/primary/SettingsKey'),
  BroadcastLists: require('./lib/primary/BroadcastLists')
};

// lib/cli/ — the logic behind the command line's link commands (choosing
// among pairing requests, the readiness and coverage notices, the order of
// approve then bootstrap, a message and a next step for every error code),
// with no terminal in it so a front end other than cli.js can use it too.
const Cli = {
  LinkCommands: require('./lib/cli/linkCommands'),
  // /button, /list, /carousel, /legacybuttons, /template, /flowreply: a command
  // line to the client method and options it asks for.
  InteractiveCommands: require('./lib/cli/interactiveCommands'),
  // The flash call, read from the call log of the phone wa runs on (Termux:API).
  FlashCall: require('./lib/cli/flashCall'),
  MoreCommands: require('./lib/cli/moreCommands')
};

// App state — lib/appstate/. AppStateStore.js is spread because the flat
// AppStateStore is its class; the other three are whole.
const AppState = Object.assign({}, require('./lib/appstate/AppStateStore'), {
  AppStateSync: require('./lib/appstate/AppStateSync'),
  LTHash:       require('./lib/appstate/LTHash'),
  Mutations:    require('./lib/appstate/Mutations'),
  SyncdProto:   require('./lib/appstate/SyncdProto')
});

module.exports = {
  PrimaryLinking,
  PrimaryLinkCrypto,
  PrimaryLinkQr,
  PrimaryLinkStore,
  PrimaryBootstrap,
  parseWhatsAppWebPublicProof,
  WhalibmobClient,
  // The choice someone made on buttons, a list, a carousel or a flow.
  getInteractiveResponse,
  checkNumberStatus,
  checkIfRegistered,
  requestSmsCode,
  verifyCode,
  resetTwoFactorPin,
  receivePushCode,
  supportsPush,
  assertRegistrationKeys,
  // Version fetch — use fetchWaVersion for device-aware (iOS or Android) fetching.
  // fetchIosVersion is kept for backward compatibility.
  fetchWaVersion,
  fetchIosVersion,
  fetchAndroidVersion,
  // What a device profile should be announcing now, and writing it into a
  // session that registered long enough ago to have gone stale.
  currentVersionFor,
  refreshSessionVersion,
  // Where a session's files live: one folder per number inside the
  // authentication folder. The same resolver the CLI uses.
  SessionPaths,
  defaultBaseDir,
  sessionDirFor,
  storeFileFor,
  webStoreFileFor,
  listSessions,
  migrateSession,
  // Where a session's state is kept. FileBackend is the default and writes the
  // JSON files whalibmob has always written; MemoryBackend keeps a session only
  // for the life of the process. Both satisfy the contract in StoreBackend.
  StoreBackend,
  FileBackend,
  MemoryBackend,
  // One database instead of 844 files. Needs Node 22.5+ for its built-in
  // node:sqlite, or better-sqlite3 installed; neither is a dependency, and
  // FileBackend stays the default that needs nothing.
  SqliteBackend,
  // Moving a session from one backend to another, and checking that it landed.
  StoreMigrate,
  copySession,
  compareSessions,
  // Device config — reads WA_OS / WA_DEVICE / WA_DEVICE_* from process.env
  getDeviceConfig,
  // Store helpers
  createNewStore,
  saveStore,
  loadStore,
  storeToJson,
  storeFromJson,
  toSixParts,
  fromSixParts,
  // WhatsApp Web (companion) mode — pairing-code linking to an existing account
  createNewWebStore,
  saveWebStore,
  loadWebStore,
  webSessionPath,
  generatePairingCode,
  derivePairingCodeKey,
  buildWrappedEphemeralPub,
  decipherLinkPublicKey,
  buildCompanionFinishBundle,
  configureSuccessfulPairing,
  encodeCompanionRegisterPayload,
  encodeCompanionLoginPayload,
  fetchWaWebVersion,
  // WAM — the web client's stats channel: the event/global tables, the binary
  // encoder and the BinaryInfo holder, all as the reference client defines
  // them. See client.wamBuffer / client.sendWAMBuffer().
  WAM,
  encodeWAM,
  BinaryInfo,
  WEB_EVENTS,
  WEB_GLOBALS,
  // Signal / encryption internals
  SignalProtocol,
  SignalStore,
  SenderKeyStore,
  SenderKeyCrypto,
  DeviceManager,
  // Media
  encryptMedia,
  decryptMedia,
  uploadMedia,
  downloadMedia,
  // Message helpers
  MessageSender,
  makeJid,
  generateMessageId,
  // Group results
  GroupParticipantResult,
  GroupJoinRequest,
  // App state
  AppStateStore,
  AppStateSync,
  APP_STATE_COLLECTIONS,
  LT_HASH,
  // Account restriction
  ReachoutTimelock,
  // What a refused login means
  LoginFailure,
  // Argo (the binary encoding the GraphQL transport may answer in)
  decodeArgo,
  tryDecodeArgo,
  // Auth utilities
  makeCacheableSignalKeyStore,
  addTransactionCapability,
  assertMeId,
  initAuthCreds,
  // History sync
  processHistorySyncNotification,
  decodeHistorySyncNotification,
  decodeHistorySync,
  decodeAppStateSyncKeyShare,
  saveAppStateSyncKeys,
  loadAppStateSyncKeys,
  mergeHistoryToStore,
  decryptHistoryBlob,
  deriveHistoryKeys,
  HistorySyncType,
  HistorySyncTypeName,

  // Namespaces
  // Everything above is a name picked out of a module by hand — eighty-two of
  // the four hundred and ninety-five the library actually has.

  // Registration, sessions and the device a session presents itself as
  Client,
  Registration,
  RegistrationSteps,
  EdgeRouting,
  AbPropsStore,
  Username,
  Report,
  Store,
  WebStore,
  DeviceConfig,
  Devices,
  PlayStore,
  PlayStoreDevice,
  AndroidApk,
  Attestation,
  Tokens,
  PushClient,
  Fcm,
  FcmMcs,
  Apns,
  ApnsCourier,
  Plist,

  // Linking to an account that already exists
  // X25519, through Node's own OpenSSL. Drop-in for curve25519-js.
  Curve,
  // HKDF-SHA256, through Node's own OpenSSL.
  Hkdf,

  PairingCode,
  CompanionPairing,
  QrPairing,
  PasskeyPairing,
  WebVersion,
  WebProto,

  // The wire
  BinaryNode,
  Noise,
  WebSocketStream,
  Socks,
  OfflineNodeProcessor,
  AtomicWrite,
  MessageKinds,
  Constants,
  Logger,
  Errors,
  Boom,
  Proto,

  // Messages and media
  MessageProto,
  Messages,
  MediaService,
  MediaThumbnail,
  GroupParticipant,
  Image,

  HistorySyncHandler,
  AuthUtils,
  Argo,
  WAUSync,
  Signal,
  AppState,
  Primary,
  Cli
};
