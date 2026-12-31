// Does the typed half of the namespaces hold up when it is actually used?
//
// `tsc --noEmit index.d.ts` proves the declarations parse. It does not prove
// they are usable: a signature can be well formed and still wrong about what it
// takes or hands back. This file is compiled under the same --strict as the
// declarations, so anything below that does not typecheck is a declaration that
// would have failed a caller.
//
// It is never run. Nothing here should have a side effect.

import * as wa from '../index';
import type { DecodedMessage, MediaRetryResult } from '../index';

// ─── MediaService ────────────────────────────────────────────────────────────

async function media(mediaKey: Buffer, plaintext: Buffer): Promise<void> {
  const keyName: string | null = wa.MediaService.getMediaKeyName('image');
  if (!keyName) return;

  const enc = wa.MediaService.encryptMedia(plaintext, mediaKey, keyName);
  const back: Buffer = wa.MediaService.decryptMedia(enc.encrypted, mediaKey, keyName);
  void back.length;

  // sha256Enc is what a message carries as fileEncSha256, so the download
  // should take it without a cast.
  const url: string | null = wa.MediaService.resolveMediaUrl(null, '/d/f/x.enc');
  if (url) {
    await wa.MediaService.downloadMedia(url, mediaKey, keyName, {
      web: true,
      fileEncSha256: enc.sha256Enc
    });
    await wa.MediaService.httpGetBuffer(url);
  }

  const expanded: Buffer = wa.MediaService.deriveMediaKeyData(mediaKey, keyName);
  void expanded;
  void wa.MediaService.MEDIA_PATH.image.keyName;
}

// ─── MessageProto, and the envelopes ─────────────────────────────────────────

function decode(buf: Buffer): string {
  const d: DecodedMessage = wa.MessageProto.decodeMessageContainer(buf);

  // The three flags the envelopes leave behind.
  if (d.viewOnce && d.ephemeral) return 'view-once, in a disappearing chat';
  if (d.edited) return 'an edit';
  return d.type;
}

function poll(): Buffer {
  const p = wa.MessageProto.encodePollCreationMessage({
    question: 'lunch?', options: ['yes', 'no']
  });
  void p.messageSecret.length;
  return p.payload;
}

// ─── Media retry ─────────────────────────────────────────────────────────────

function retry(mediaKey: Buffer, msgId: string): MediaRetryResult | null {
  const key: Buffer = wa.Messages.MediaRetry.mediaRetryKey(mediaKey);
  void key;

  const receipt = wa.Messages.MediaRetry.encryptRetryReceipt(msgId, mediaKey);
  void receipt.ciphertext;
  void receipt.iv;

  const parsed = wa.Messages.MediaRetry.parseRetryNotification(null, {
    findChild:  (_node: any, _tag: string) => null,
    getContent: (_node: any) => null
  });
  if (!parsed) return null;
  return wa.Messages.MediaRetry.decryptRetryNotification(parsed, mediaKey);
}

// directPath comes back null, not undefined, when the phone declines. The
// declaration said `directPath?: string`, so this narrowing — the one a caller
// under --strict would reach for — compiled while being wrong at run time.
// It only typechecks now because the declaration admits null.
function freshLocation(r: MediaRetryResult): string | null {
  if (r.directPath === null) return null;
  const path: string = r.directPath;      // fails if directPath can be undefined
  return path;
}

function retryOutcome(r: MediaRetryResult): string {
  if (r.ok) return 're-uploaded at ' + (r.directPath ?? '?');
  // result is nullable too: null when the phone answered with an error.
  return r.result === null ? 'the phone errored' : 'declined with ' + r.result;
}

// ─── The untyped half is still reachable ─────────────────────────────────────

function internals(): void {
  // These are `any` by design — the declarations have never described the
  // internals. What matters is that reaching them is not an error.
  void wa.Signal.libsignal.encrypt;
  void wa.AppState.SyncdProto;
  void wa.AppState.COLLECTIONS.length;
  void wa.Image.Jpeg;
  void wa.Image.canDecode(Buffer.alloc(0));
  void wa.Devices.makeDeviceJid;
  void wa.Constants;
  void wa.Argo;
  void wa.Proto;
  void wa.HistorySyncHandler;
}

// A namespace is the module a deep require returns, so the two are the same
// type as far as a caller is concerned.
function sameThing(): void {
  const viaNamespace = wa.MediaService.downloadMedia;
  void viaNamespace;
}

export { media, decode, poll, retry, internals, sameThing, freshLocation, retryOutcome };

async function checkPrimaryLinkedApi(client: wa.WhalibmobClient, code: string, proof: wa.PrimaryCompanionProof) {
  const invitations = client.getPrimaryLinkInvitations();
  if (!invitations.length) return;
  const companion: string | null = invitations[0].companion;
  client.on('primary_link_invitation', (event: wa.PrimaryLinkInvitation) => { const same: string | null = event.companion; void same; });
  client.on('primary_link_progress', (event) => {
    const op: string = event.operationId;
    if (event.phase === 'history_uploading') { const bytes: number = event.bytes; void bytes; }
    // @ts-expect-error Only an upload says how many bytes.
    else { const none = event.bytes; void none; }
    void op;
  });
  void companion;
  const result: wa.PrimaryLinkResult = await client.approveCompanionCode(code, {
    invitationId: invitations[0].id,
    getCompanionProof: async () => proof
  });
  if (result.status === 'awaiting_confirmation') await client.reconcilePrimaryLink(proof);
  const devices: Array<{ deviceId: number; keyIndex: number }> = await client.listLinkedDevices();
  void devices;
}
void checkPrimaryLinkedApi;

async function checkPrimaryQrApi(client: wa.WhalibmobClient, qr: string, code: string, proof: wa.PrimaryCompanionProof) {
  const options: wa.PrimaryLinkCommonOptions = { getCompanionProof: async () => proof };
  const result: wa.PrimaryLinkResult = await client.linkCompanionWithQr(qr, options);
  if (result.status === 'awaiting_confirmation') await client.reconcilePrimaryLink(proof);
  await client.approveCompanionQr(qr);
  await client.linkCompanionWithCode(code, { ...options, waitMs: 45000, timeoutMs: 90000 });
  await client.linkCompanionWithCode(code);
  // @ts-expect-error The strict API still requires an explicit invitation.
  await client.approveCompanionCode(code, {});
  // @ts-expect-error QR input is text, never an unchecked object.
  await client.approveCompanionQr({ qr });
}
void checkPrimaryQrApi;

async function checkPrimaryReadinessApi(client: wa.WhalibmobClient, signal: AbortSignal) {
  const verdict: wa.PrimaryLinkReadiness = await client.getPrimaryLinkReadiness({ timeoutMs: 30000, signal });
  await client.getPrimaryLinkReadiness();
  const mode: 'first' | 'relink' | null = verdict.mode;
  void mode;
  // @ts-expect-error A blocker's detail depends on its code; narrow on the code first.
  void verdict.blockers[0].detail.retirable;
  for (const blocker of verdict.blockers) {
    // A blocker's detail is typed by its code.
    if (blocker.code === 'PRIMARY_LINK_RECONCILIATION_REQUIRED') {
      const retirable: boolean = blocker.detail.retirable;
      if (retirable) await client.retireAbsentPrimaryLink();
    } else if (blocker.code === 'PRIMARY_BOOTSTRAP_FOREIGN_STATE') {
      const reasons: string[] = blocker.detail.reasons;
      void reasons;
    } else if (blocker.code === 'PRIMARY_MESSAGE_STORE_DISABLED') {
      const reason: 'disabled' | 'unreadable' = blocker.detail.reason;
      void reason;
    }
  }
  if (verdict.ready && verdict.needsConfirmation && verdict.history) {
    const coverage: wa.PrimaryHistoryCoverage = verdict.history;
    const origin: string | null = coverage.capture.origin;
    const since: number | null = coverage.capture.since;
    const records: number | null = coverage.records;
    const range: { evicted: number | null; from: number | null; to: number | null } = coverage.retained;
    const lostIds: string[] | undefined = coverage.losses[0]?.ids;
    void origin; void since; void records; void range; void lostIds;
  }
  const evaluated: wa.PrimaryLinkReadiness = wa.Primary.Readiness.evaluateReadiness({});
  void evaluated;
}
void checkPrimaryReadinessApi;

// The link commands take a real client, and answer in the shapes they declare.
async function checkLinkCommands(client: wa.WhalibmobClient, readiness: wa.PrimaryLinkReadiness) {
  const L = wa.Cli.LinkCommands;
  const groups: wa.LinkInvitationGroup[] = L.groupInvitations(client.getPrimaryLinkInvitations());
  const choice: wa.LinkInvitationChoice = L.chooseInvitation(client.getPrimaryLinkInvitations(), '1');
  if ('id' in choice) { const id: string = choice.id; void id; }
  const explained: wa.LinkExplanation = L.explainError('PRIMARY_LINK_STORE_BUSY');
  const lines: string[] = L.formatReadiness(readiness).concat(L.formatLinkStatus(await client.getPrimaryLinkStatus()), explained.title, explained.next);
  const result: wa.LinkCodeResult = await L.runLinkCode({ client, code: 'ABCD1234', selector: '2', confirm: async () => true, print: line => void line.length });
  if (result.status === 'sent') { const op: string = result.approval.operationId; const chats: number = result.bootstrap.history.chats; void op; void chats; }
  if (result.status === 'choose') { const n: number = result.groups.length; void n; }
  const qr: wa.LinkQrResult = await L.runLinkQr({ client, payload: 'https://wa.me/settings/linked_devices#x' });
  // The question names the browser the request was chosen for.
  await L.runLinkCode({ client, code: 'ABCD1234', confirm: async (ready: wa.PrimaryLinkReadiness, ask: wa.LinkConfirmPrompt) => ready.ready && ask.question.length > 0 && ask.companion !== undefined });
  try { await L.runLinkQr({ client, payload: 'x' }); } catch (error) { L.describeError(error); }
  try { await client.bootstrapPrimaryCompanion({ history: 'store', resume: true }); } catch (error) { L.describeError(error, 'bootstrap'); }
  const status: wa.PrimaryLinkStatus = await client.getPrimaryLinkStatus();
  const how: 'code' | 'qr' | null = status.method;
  const when: number | null = status.linkedAt;
  const device: number | null = status.deviceId;
  const delivered: number | undefined = status.delivered?.records;
  void how; void when; void device; void delivered;
  L.formatLinkedDevices({ phone: '447949738354', devices: status.devices, journal: status });
  const limit = L.createEventLimiter({ windowMs: 60000 });
  const shown = limit('PRIMARY_MESSAGE_STORE_WRITE_FAILED');
  if (shown && shown.held) void L.formatHeldBack(shown.held);
  void L.explainError('PRIMARY_MESSAGE_STORE_WRITE_FAILED', null, 'listen').next;
  const unlocked: wa.LinkUnlockResult = await L.runLinkUnlock({ client, confirm: async question => question.length > 0, print: line => void line });
  if (unlocked.status === 'broken') { const pid: number | null = unlocked.holder.pid; void pid; }
  const resumable: boolean | undefined = status.bootstrap?.resumable;
  const onStatus: wa.LinkExplanation = L.explainError(status.bootstrap?.errorCode, { resumable, bootstrapPhase: status.bootstrapPhase }, 'status');
  void onStatus;
  L.formatLinkedDevices({ phone: '447949738354', devices: await client.listLinkedDevices(), journal: await client.getPrimaryLinkStatus(), history: { chats: 1, records: 2 } });
  const notice: string = L.formatInvitationNotice(client.getPrimaryLinkInvitations()[0], Date.now());
  const later: wa.LinkInvitationChoice = L.chooseInvitation(client.getPrimaryLinkInvitations(), 1, () => Date.now());
  const busy: wa.LinkExplanation = L.explainError('PRIMARY_LINK_STORE_BUSY', { holder: null }, 'unlock');
  void notice; void later; void busy;
  void groups; void lines; void qr;
  // @ts-expect-error A pairing code is text.
  await L.runLinkCode({ client, code: 12345678 });
}
void checkLinkCommands;

// ─── The primary message store, and the history handed to a companion ────────

async function checkPrimaryMessageStore(sessionDir: string, phone: string) {
  // Off unless asked for. `true` keeps 100 messages a chat and 20 000 in all;
  // an object bounds them.
  const defaults = new wa.WhalibmobClient({ sessionDir, messageStore: true });
  const bounded = new wa.WhalibmobClient({ sessionDir, messageStore: { perChat: 200, maxMessages: 50000 } });
  const perChatOnly = new wa.WhalibmobClient({ sessionDir, messageStore: { perChat: 50 } });
  const reset = new wa.WhalibmobClient({ sessionDir, messageStore: { setAsideCorrupt: true } });
  void bounded; void perChatOnly; void reset;
  // @ts-expect-error A bound is a number.
  void new wa.WhalibmobClient({ messageStore: { perChat: '100' } });
  // @ts-expect-error setAsideCorrupt is a yes or a no.
  void new wa.WhalibmobClient({ messageStore: { setAsideCorrupt: 'yes' } });

  defaults.on('primary_message_store_error', e => { const code: string = e.code; const op: string = e.op; void code; void op; });
  await defaults.init(phone);

  const kept: wa.PrimaryMessageSnapshot | null = defaults.getPrimaryMessageStore();
  if (!kept) return;
  const origin: string = kept.capture.origin;
  const since: number = kept.capture.since;
  const evicted: number = kept.retained.evicted;
  const chats: number = kept.counts.chats;
  void origin; void since; void evicted; void chats;
  for (const chat of kept.chats) {
    const name: string | undefined = chat.name;
    const lid: string | undefined = chat.lidJid;
    for (const record of kept.records[chat.id]) {
      const gone: 'revoked' | 'expired' | 'view-once' | undefined = record.tombstone;
      const raw: Buffer | undefined = record.raw;
      const timer: number | undefined = record.expiration;
      void gone; void raw; void timer;
    }
    void name; void lid;
  }
  const reason: string | undefined = kept.losses[0]?.reason;
  void reason;
  // @ts-expect-error The snapshot is null when the store is off, not undefined.
  const nope: wa.PrimaryMessageSnapshot = defaults.getPrimaryMessageStore();
  void nope;
}
void checkPrimaryMessageStore;

async function checkPrimaryBootstrap(client: wa.WhalibmobClient) {
  const sent: wa.PrimaryBootstrapResult = await client.bootstrapPrimaryCompanion({ history: 'store' });
  const mode: 'first' | 'relink' = sent.mode;
  const chats: number = sent.history.chats;
  const records: number = sent.history.records;
  const losses: number | null = sent.history.losses;
  const origin: string | null = sent.history.captureOrigin;
  void mode; void chats; void records; void losses; void origin;

  // Recovery: continue the recorded attempt; send again only a step whose reply never came.
  await client.bootstrapPrimaryCompanion({ history: 'store', resume: true });
  await client.bootstrapPrimaryCompanion({ history: 'store', resume: true, resendUncertain: true });
  // Its own time, and a large history's upload on a clock of its own.
  await client.bootstrapPrimaryCompanion({ history: 'store', timeoutMs: 90000, uploadTimeoutMs: 600000 });
  // @ts-expect-error A time is a number of milliseconds.
  await client.bootstrapPrimaryCompanion({ history: 'store', uploadTimeoutMs: '10m' });
  // Experimental, and not verified on real WhatsApp Web.
  const withDelta = await client.bootstrapPrimaryCompanion({ history: 'store', delta: true });
  const newer: number | undefined = withDelta.delta?.records;
  void newer;

  // A history of your own, in the store's snapshot shape.
  await client.bootstrapPrimaryCompanion({
    history: async () => ({ seq: 0, chats: [], records: {}, pushNames: [] }),
    upload: async () => { throw new Error('not needed below 64 KiB'); }
  });
  // @ts-expect-error The history is required: there is nothing to default to.
  await client.bootstrapPrimaryCompanion({});
  // @ts-expect-error 'store' is the one name; anything else is a function.
  await client.bootstrapPrimaryCompanion({ history: 'file' });
}
void checkPrimaryBootstrap;

function checkPrimaryUnlock(client: wa.WhalibmobClient) {
  // Breaks a lock only when the caller says so. Null when none was held.
  const { holder } = client.unlockPrimaryLink();
  if (!holder) return;
  const pid: number | null = holder.pid;
  const host: string | null = holder.host;
  const since: number | null = holder.at;
  const legacy: boolean = holder.legacy;
  const mutex: true | undefined = holder.mutex;
  void pid; void host; void since; void legacy; void mutex;
  // Shown first, then broken only if it is still the one that was shown.
  const shown = client.getPrimaryLinkLockHolder().holder;
  client.unlockPrimaryLink({ holder: shown });
  client.unlockPrimaryLink({ holder: null });
  // @ts-expect-error The holder is the object getPrimaryLinkLockHolder() returned, not a pid.
  client.unlockPrimaryLink({ holder: 4242 });
}
void checkPrimaryUnlock;

function checkPrimaryInvitationFingerprint(client: wa.WhalibmobClient) {
  for (const invitation of client.getPrimaryLinkInvitations()) {
    // A short fingerprint of the browser's key; null when the request has none.
    const label: string | null = invitation.companion;
    // @ts-expect-error The fingerprint can be null, so it is not a string as it stands.
    const asText: string = invitation.companion;
    void label; void asText;
  }
  const groups = wa.Cli.LinkCommands.groupInvitations(client.getPrimaryLinkInvitations());
  const browser: string | null = groups[0].companion;
  void browser;
}
void checkPrimaryInvitationFingerprint;

// The modules behind the store, the encoder and the readiness check.
function checkPrimaryNamespace() {
  void wa.Primary.MessageStore.PrimaryMessageStore;
  void wa.Primary.HistoryExport.buildHistorySync;
  void wa.Primary.HistoryExport.exportedCounts;
  void wa.Primary.Readiness.evaluateReadiness;
  void wa.Primary.Readiness.gatherFacts;
}
void checkPrimaryNamespace;

// ─── What the decoder keeps for a store that holds a message verbatim ────────

function checkDecodedForCapture(buf: Buffer) {
  const decoded: DecodedMessage = wa.MessageProto.decodeMessageContainer(buf);

  // The disappearing-messages timer in force when a message was sent, in seconds.
  const timer: number | undefined = decoded.contextInfo?.expiration;
  void timer;

  // The message a device-sent envelope wrapped, as the bytes it came in.
  if (decoded.deviceSentMeta) {
    const inner: Buffer | undefined = decoded.deviceSentMeta.messageRaw;
    const chat: string | undefined = decoded.deviceSentMeta.destinationJid;
    void inner; void chat;
  }
}
void checkDecodedForCapture;

function checkDecodedProtocol(protocol: wa.DecodedProtocol) {
  // The type as the number it arrived as; `subtype` is only its name.
  const type: number | undefined = protocol.protocolType;
  // The message a revoke or an edit acts on.
  const target = protocol.key;
  if (target) {
    const id: string = target.id;
    const fromMe: boolean = target.fromMe;
    const remote: string = target.remoteJid;
    const sender: string | undefined = target.participant;
    void id; void fromMe; void remote; void sender;
  }
  // Seconds, and zero means messages no longer disappear.
  const seconds: number | undefined = protocol.ephemeralExpiration;
  // An edit's new content, as the bytes it came in.
  const edited: Buffer | undefined = protocol.editedMessageRaw;
  void type; void seconds; void edited;
  // @ts-expect-error The protocol type is a number, never its name.
  const asName: string = protocol.protocolType;
  // @ts-expect-error An edit's content is bytes.
  const asText: string = protocol.editedMessageRaw;
  void asName; void asText;
}
void checkDecodedProtocol;

function checkMediaPaths() {
  // Message media, and the one upload type that is not a message.
  const paths = wa.MediaService.MEDIA_PATH;
  const history: { path: string; keyName: string } = paths['md-msg-hist'];
  void history;
}
void checkMediaPaths;

async function checkCompanionLinking(client: wa.WhalibmobClient) {
  // The three ways in, and the last word on which account gets linked.
  await client.connectWeb('40712345678', {
    prePair: async (info: wa.PrePairInfo) => info.jid.length > 0 && info.platform !== 'unknown',
    passkeyAutoConfirm: false,
    lidDbMigrated: true
  });
  client.on('passkey_request', async ({ publicKey }) => {
    const challenge: string = publicKey.challenge;
    const assertion: wa.PasskeyAssertion = {
      rawId: Buffer.from(challenge),
      response: { clientDataJSON: 'e30', authenticatorData: new Uint8Array(37), signature: Buffer.alloc(64), userHandle: null }
    };
    await client.sendPasskeyResponse(assertion);
  });
  client.on('passkey_confirmation', async ({ code, skipHandoffUx, autoConfirmed }) => {
    const shown: string = code;
    if (!autoConfirmed && !skipHandoffUx) await client.sendPasskeyConfirmation();
    void shown;
  });
  client.on('passkey_error', ({ err, continuation }) => { const where: boolean = continuation; void err.code; void where; });
  client.on('pair_error', ({ jid, err }) => { const who: string | null = jid; void who; void err.message; });
  const code: string = await client.requestPairingCode();
  void code;
}
void checkCompanionLinking;

async function checkWebParity(client: wa.WhalibmobClient, msg: wa.IncomingMessage, secret: Buffer) {
  await client.sendPollVote('1@s.whatsapp.net', { id: 'P', sender: '2@s.whatsapp.net', encKey: secret }, ['A']);
  await client.sendRawMessage('1@s.whatsapp.net', Buffer.from([10, 0]), { type: 'media', mediaType: 'image' });
  await client.pinMessage('1@g.us', { id: 'M', fromMe: false, participant: '2@s.whatsapp.net' }, { durationSecs: 86400 });
  const reaction: wa.SecretMessageResult = client.decryptReaction(msg, { messageSecret: secret });
  const emoji: string | undefined = reaction.text;
  const posts: wa.NewsletterMessage[] = await client.getNewsletterMessages('1@newsletter', { count: 5 });
  const firstId: number | null = posts[0].serverId;
  if (firstId != null) await client.sendNewsletterReaction('1@newsletter', firstId, '🔥');
  const live: number = (await client.subscribeNewsletterLiveUpdates('1@newsletter')).durationSecs;
  await client.editLabel('5', { name: 'VIP', color: 3 });
  await client.deleteMessageForMe('1@s.whatsapp.net', 'M', true, { timestamp: 1700000000 });
  const groups = await client.getSubGroups('1@g.us');
  const isDefault: boolean = groups[0].isDefaultSubGroup;
  const link: string = (await client.getContactQrLink()).link;
  client.on('keepalive_timeout', ({ errorCount }) => { if (errorCount >= 3) client.disconnect({ reconnect: true }); });
  client.on('temporary_ban', ({ expiresAt }) => { const when: number | null = expiresAt; void when; });
  client.on('picture_update', ({ jid, removed }) => { void jid; void removed; });
  client.on('newsletter_live_update', ({ messages }) => { const n: number = messages.length; void n; });
  void emoji; void live; void isDefault; void link;
}
void checkWebParity;

function checkBoomErrors(err: unknown) {
  // The library's own errors are Booms: an Error with a status on top.
  if (err instanceof wa.Boom) {
    const status: number = err.output.statusCode;
    const message: string = err.message;
    const server: boolean = err.isServer;
    void status; void message; void server;
  }
  const typed: wa.Boom = new wa.Boom('not connected', { statusCode: 428 });
  const viaNamespace: wa.Boom = new wa.Errors.Boom('timed out', { statusCode: 408 });
  const passed: number = wa.Errors.statusFrom('403');
  const fallback: number = wa.Errors.statusFrom(undefined, 500);
  void typed; void viaNamespace; void passed; void fallback;
}
void checkBoomErrors;

// ─── Linking restriction ─────────────────────────────────────────────────────

function linking(client: wa.WhalibmobClient): void {
  const state: wa.LinkingRestrictionState = client.getLinkingRestriction();
  const end: number | null = state.endsAt;
  const code: number | null = state.code;
  void end; void code;
  client.on('linking_restriction', (s) => { const active: boolean = s.active; void active; });
  client.approveCompanionQr('2@x').catch((err: { code?: string; serverError?: wa.PrimaryLinkServerError }) => {
    const text: string | null | undefined = err.serverError?.text;
    void text;
  });
}
void linking;

// ─── Two-step verification (2FA PIN) ─────────────────────────────────────────

async function twoStep(client: wa.WhalibmobClient): Promise<void> {
  const st: wa.TwoStepStatus = await client.getTwoStepStatus();
  const enabled: boolean = st.enabled;
  const email: string | null = st.email;
  const set: wa.TwoStepSetResult = await client.setTwoStepPin('123456');
  const withEmail: wa.TwoStepSetResult = await client.setTwoStepPin('123456', { email: 'name@example.com', lg: 'ro', lc: 'RO' });
  const sent: boolean = withEmail.emailCodeSent;
  const verify: wa.TwoStepEmailVerifyResult = await client.verifyTwoStepEmail('123456');
  const confirmed: boolean = verify.confirmed;
  const off: wa.TwoStepStatus = await client.removeTwoStepPin();
  void enabled; void email; void set; void sent; void confirmed; void off;
}
void twoStep;

// Bulk read receipts and the group member label.
async function bulkReceipts(client: wa.WhalibmobClient) {
  const r: { receipts: number; messages: number } = client.readMessages(
    [{ chatJid: '15550000999', id: 'A1' }, { remoteJid: '120363000000000001@g.us', id: 'G1', participant: '15550000888' }],
    { type: 'played' });
  const l = await client.setGroupMemberLabel('120363000000000001@g.us', 'Organizer');
  return [r.receipts, l.label];
}
void bulkReceipts;

// Interactive messages: list, carousel, buttons, template, flow answer, replies.
async function interactiveAll(client: wa.WhalibmobClient) {
  await client.sendInteractive('15550000999', {
    body: 'Pick', header: { title: 'Menu', video: './a.mp4' },
    buttons: [{ type: 'quick_reply', id: 'a', text: 'A' }, { type: 'quick_reply', id: 'b', text: 'B' }]
  });
  await client.sendList('15550000999', { body: 'Choose', buttonText: 'Open',
    sections: [{ title: 'S', rows: [{ id: 'r1', title: 'Row 1', description: 'd' }] }] });
  await client.sendCarousel('15550000999', { body: 'Cards',
    cards: [{ image: './1.jpg', body: 'One', buttons: [{ type: 'cta_url', text: 'Open', url: 'https://example.com' }] }] });
  await client.sendButtons('15550000999', { body: 'Yes?', buttons: [{ id: 'y', text: 'Yes' }] });
  await client.sendTemplate('15550000999', { body: 'T', buttons: [{ type: 'call', text: 'Call', phoneNumber: '15550000999' }] });
  await client.sendInteractiveResponse('15550000999', { name: 'galaxy_message', params: { ok: true } });
  client.on('message', (m: unknown) => {
    const r = client.getInteractiveResponse(m) ?? wa.getInteractiveResponse(m);
    if (r) { const k: string = r.kind; void k; }
  });
}
void interactiveAll;

// The CLI's interactive commands, usable from another front end.
const parsedCommand = wa.Cli.InteractiveCommands.parseInteractiveCommand('/list', 'Pick | a=A');
const typedCaller: string | null = wa.Cli.FlashCall.bareNumber('+34 657 555 123');
void typedCaller;
const parsedMethod: string = parsedCommand.method;
void parsedMethod;

// The phone a new session registers as: a key, or one written out in full.
wa.createNewStore('15550000999', { device: 'iphone_18_pro' });
wa.initAuthCreds('15550000999', { name: 'Bot', device: 'samsung_s26_ultra' });
wa.createNewStore('15550000999', { device: { os: 'ios', model: 'iPhone 18 Pro', modelId: 'iPhone19,2',
  osVersion: '27.3', osBuildNumber: '24C69' } });
// @ts-expect-error an Android without its memory is refused at run time too
wa.createNewStore('15550000999', { device: { os: 'android', model: 'X', manufacturer: 'X', modelId: 'X', osVersion: '17', osBuildNumber: 'X' } });
