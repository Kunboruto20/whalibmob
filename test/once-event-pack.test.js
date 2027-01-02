'use strict';
// Media that opens once, round videos, events with their answers, and sticker
// packs: what goes out, and what the other side makes of it.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), zlib = require('node:zlib');

const { WhalibmobClient } = require('../lib/Client');
const { MessageSender } = require('../lib/messages/MessageSender');
const { SignalProtocol } = require('../lib/signal/SignalProtocol');
const { createNewStore } = require('../lib/Store');
const { BinaryNode } = require('../lib/BinaryNode');
const { decodeMessageContainer, decodeFields } = require('../lib/proto/MessageProto');
const { readZipDirectory, readZipEntry } = require('../lib/AndroidApk');
const { MessageSecretStore } = require('../lib/messages/MessageSecretStore');
const { buildStickerPack } = require('../lib/messages/StickerPack');

const GROUP = '120363000000000077@g.us', OWN = '40700000001@s.whatsapp.net', OWN_LID = '111000111@lid', ANA = '222@lid';

// A client whose uploads and frames are kept, with the plaintext of each message.
function client(t, mode = 'mobile', props = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'once-'));
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false });
  c._mode = mode;
  c._store = Object.assign(createNewStore('40700000001'), { registered: true });
  Object.assign(c, { _myLid: OWN_LID, _connected: true, _scheduleReconnect() {}, sent: [], plain: [], uploads: [], _abProps: { props, sampling: {} } });
  c._signal = SignalProtocol.fromStore(c._store, null, null);
  c._socket = { close() {}, sendNode(n) {
    c.sent.push(n);
    if (n.description === 'message') queueMicrotask(() => c._handleAck(new BinaryNode('ack', { id: n.attrs.id, class: 'message', from: n.attrs.to }, null)));
  } };
  const none = async () => [];
  c._devMgr = { bulkEnsureSessions: none, bulkEnsureSessionsForLid: none, ensureOwnLidDeviceSessions: none, ensureOwnDeviceSessions: none, clearCache() {} };
  c._groupAddressingMode.set(GROUP, 'lid');
  c._getGroupMembers = () => [OWN_LID];
  c._msgSecretStore = new MessageSecretStore(path.join(dir, 'secrets.json'));
  c._sender = new MessageSender(c);
  c._sender._uploadMedia = async (kind, data, opts) => {
    c.uploads.push({ kind, data, opts });
    return { url: 'https://mmg.whatsapp.net/x', directPath: '/v/' + kind, mediaKey: (opts && opts.mediaKey) || crypto.randomBytes(32), fileLength: data.length,
      fileSha256: crypto.createHash('sha256').update(data).digest(), fileEncSha256: crypto.randomBytes(32), mediaKeyTimestamp: 1 };
  };
  const cache = c._cacheSentMessage.bind(c);
  c._cacheSentMessage = e => { c.plain.push(e.plaintext); return cache(e); };
  t.after(() => { c.disconnect(); c._signal.store.detach(); c._signal.senderKeyStore.detach(); fs.rmSync(dir, { recursive: true, force: true }); });
  c.last = () => {
    const node = c.sent.filter(n => n.description === 'message').pop(), raw = c.plain[c.plain.length - 1];
    const enc = node.content.find(n => n.description === 'enc'), meta = node.content.find(n => n.description === 'meta');
    return { node, raw, d: decodeMessageContainer(raw), fields: Object.keys(decodeFields(raw)).map(Number).filter(n => n !== 35), enc: enc.attrs, meta: meta && meta.attrs };
  };
  return c;
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEElEQVR4nGP4z8AARAwQCgAf7gP9i18U1AAAAABJRU5ErkJggg==', 'base64');
// A lossless WebP of 1×1; the colour makes each a file of its own.
const webp = (n = 0) => {
  const body = Buffer.concat([Buffer.from('VP8L'), Buffer.from([13, 0, 0, 0, 0x2f, 0, 0, 0, 0x10, 7, 0x10, 0x11, 0x11, 0x88, 0x88, 0xfe, n, 0])]);
  const size = Buffer.alloc(4); size.writeUInt32LE(body.length + 4);
  return Buffer.concat([Buffer.from('RIFF'), size, Buffer.from('WEBP'), body]);
};

// ─── opens once ──────────────────────────────────────────────────────────────

test('view once from a phone: marked, in the envelope of its kind, said in the clear, and without a preview', async t => {
  const c = client(t);
  for (const [send, field, type, mediatype] of [
    [() => c.sendImage(GROUP, PNG, { viewOnce: true, caption: 'x' }), 55, 'image', 'image'],
    [() => c.sendVideo(GROUP, Buffer.alloc(40), { viewOnce: true, thumbnail: PNG }), 55, 'video', 'video'],
    [() => c.sendAudio(GROUP, Buffer.alloc(40), { viewOnce: true, ptt: true }), 59, 'voice', 'ptt'],
    [() => c.sendText(GROUP, 'secret', { viewOnce: true }), 59, 'text', undefined]
  ]) {
    await send();
    const m = c.last();
    assert.deepEqual(m.fields, [field], type);
    assert.equal(m.d.type, type);
    assert.equal(m.d.viewOnce, true);
    assert.equal(decodeMessageContainer(decodeFields(decodeFields(m.raw)[field])[1]).viewOnce, true, 'marked inside too');
    assert.ok(!m.d.jpegThumbnail);
    assert.deepEqual(m.meta, { view_once: 'true' });
    assert.equal(m.enc.mediatype, mediatype);
  }
});

test('with the switch of the server on, the mark alone', async t => {
  const c = client(t, 'mobile', { 8784: '1' });
  await c.sendImage(GROUP, PNG, { viewOnce: true });
  assert.deepEqual(c.last().fields, [3]);
  assert.equal(c.last().d.viewOnce, true);
  await c.sendText(GROUP, 'secret', { viewOnce: true });
  assert.deepEqual(c.last().fields, [6]);
  assert.equal(c.last().d.viewOnce, true);
});

test('from a linked device: the envelope the web client uses', async t => {
  const c = client(t, 'web', { 8784: '1' });
  await c.sendImage(GROUP, PNG, { viewOnce: true });
  assert.deepEqual(c.last().fields, [37]);
  assert.deepEqual(c.last().meta, { view_once: 'true' });
  await c.sendAudio(GROUP, Buffer.alloc(9), { viewOnce: true, ptt: true });
  assert.deepEqual(c.last().fields, [59]);
});

test('ordinary media stays as it was', async t => {
  const c = client(t);
  await c.sendImage(GROUP, PNG, {});
  assert.deepEqual([c.last().fields, c.last().meta, c.last().d.viewOnce], [[3], undefined, undefined]);
  await c.sendText(GROUP, 'salut');
  assert.deepEqual([c.last().fields, c.last().meta], [[1], undefined]);
  await assert.rejects(c.sendAudio(GROUP, Buffer.alloc(9), { viewOnce: true }), /voice note/);
  await assert.rejects(c.sendVideo(GROUP, Buffer.alloc(9), { viewOnce: true, ptv: true }), /round video/);
});

// ─── round video ─────────────────────────────────────────────────────────────

test('a round video goes as one, under its own type', async t => {
  const c = client(t);
  await c.sendVideo(GROUP, Buffer.alloc(40), { ptv: true, caption: 'not shown', seconds: 5 });
  const m = c.last();
  assert.deepEqual(m.fields, [66]);
  assert.deepEqual([m.d.type, m.d.ptv, m.d.caption, m.d.seconds], ['video', true, '', 5]);
  assert.equal(m.enc.mediatype, 'ptv');
  assert.equal(m.node.attrs.type, 'media');
  assert.equal(c.uploads[0].kind, 'ptv');
});

test('where each kind is uploaded, and under which key', () => {
  const { getMediaKeyName } = require('../lib/MediaService');
  assert.equal(getMediaKeyName('ptv'), 'WhatsApp Video Keys');
  assert.equal(getMediaKeyName('sticker-pack'), 'WhatsApp Sticker Pack Keys');
  assert.equal(getMediaKeyName('thumbnail-sticker-pack'), 'WhatsApp Sticker Pack Thumbnail Keys');
});

// ─── events ──────────────────────────────────────────────────────────────────

test('an event: everything about it, its secret, and a call link made for it', async t => {
  const c = client(t);
  c.createCallLink = async (type, o) => ({ link: 'https://call.whatsapp.com/' + type + '/T' + o.startTime });
  const start = new Date(1790000000000);
  const r = await c.sendEvent(GROUP, { name: ' Masa ', description: 'la noi', startTime: start, endTime: 1790003600,
    location: { name: 'Acasă', latitude: 44.4, longitude: 26.1 }, call: 'video', reminder: 900, extraGuestsAllowed: true });
  const m = c.last();
  assert.deepEqual([m.node.attrs.type, m.meta, m.fields], ['event', { event_type: 'creation' }, [75]]);
  assert.deepEqual({ ...m.d, messageSecret: undefined }, { ...m.d, messageSecret: undefined, type: 'event', name: 'Masa', description: 'la noi', startTime: 1790000000, endTime: 1790003600,
    joinLink: 'https://call.whatsapp.com/video/T1790000000', reminder: 900, extraGuestsAllowed: true, isCanceled: false, isScheduleCall: false,
    location: { latitude: 44.4, longitude: 26.1, name: 'Acasă', address: '' } });
  assert.deepEqual(m.d.messageSecret, r.messageSecret);
  assert.deepEqual(c.getMessageSecret(GROUP, OWN, r.id), r.messageSecret, 'kept, so the answers can be read');
  for (const bad of [{}, { name: 'x' }, { name: 'x', startTime: 'maine' }, { name: 'x', startTime: 1790000000, endTime: 1 }, { name: 'x', startTime: 1790000000, reminder: -1 }]) {
    await assert.rejects(c.sendEvent(GROUP, bad), /sendEvent/);
  }
});

test('an answer to an event opens at the one who made it', async t => {
  const guest = client(t), secret = crypto.randomBytes(32);
  await guest.sendEventResponse(GROUP, { id: 'EV1', sender: ANA, messageSecret: secret }, 'maybe', { extraGuests: 2 });
  const m = guest.last();
  assert.deepEqual([m.node.attrs.type, m.meta, m.fields, m.enc['decrypt-fail']], ['event', { event_type: 'response' }, [76], 'hide']);
  const host = client(t);
  const read = host.decryptEventResponse({ chat: GROUP, from: GROUP, participant: OWN_LID, decoded: m.d }, { messageSecret: secret });
  assert.deepEqual([read.response, read.extraGuestCount, read.targetKey.id, read.targetKey.participant], ['maybe', 2, 'EV1', ANA]);

  await assert.rejects(guest.sendEventResponse(GROUP, { id: 'EV1', sender: ANA }, 'going'), /secret/);
  await assert.rejects(guest.sendEventResponse(GROUP, { id: 'EV1', sender: ANA }, 'poate'), /going/);
});

test('our own event is changed and called off, sealed, for everyone who has it', async t => {
  const c = client(t);
  const sent = await c.sendEvent(GROUP, { name: 'Masa', startTime: 1790000000 });
  await c.editEvent(GROUP, { id: sent.id }, { name: 'Masa', startTime: 1790007200, canceled: true });
  const m = c.last();
  assert.deepEqual([m.node.attrs.type, m.node.attrs.edit, m.meta, m.fields], ['event', '1', { event_type: 'edit' }, [82]]);
  assert.equal(m.d.secretEncType, 1);
  const read = client(t).decryptSecretMessage({ chat: GROUP, from: GROUP, participant: OWN_LID, decoded: m.d }, { messageSecret: sent.messageSecret });
  const edit = decodeFields(decodeFields(read.plaintext)[12]);
  assert.equal(edit[2], 14);
  const now = decodeMessageContainer(edit[14]);
  assert.deepEqual([now.type, now.startTime, now.isCanceled], ['event', 1790007200, true]);
});

// ─── sticker packs ───────────────────────────────────────────────────────────

test('a sticker pack: one ZIP with every sticker and the icon, and a preview under the same key', async t => {
  const c = client(t);
  await c.sendStickerPack(GROUP, { id: 'pack_1', name: 'Pisici', publisher: 'Eu', description: 'multe', cover: PNG,
    stickers: [{ data: webp(1), emojis: ['😺'], label: 'o pisică' }, webp(2)] });
  const m = c.last();
  assert.deepEqual([m.node.attrs.type, m.enc.mediatype, m.fields], ['media', 'sticker_pack', [86]]);
  assert.deepEqual([m.d.type, m.d.stickerPackId, m.d.name, m.d.publisher, m.d.description, m.d.trayIconFileName], ['stickerPack', 'pack_1', 'Pisici', 'Eu', 'multe', 'pack_1.png']);
  assert.deepEqual(m.d.stickers.map(s => [s.emojis, s.isAnimated, s.mimetype]), [[['😺'], false, 'image/webp'], [[], false, 'image/webp']]);

  const [pack, preview] = c.uploads;
  assert.deepEqual([pack.kind, preview.kind], ['sticker-pack', 'thumbnail-sticker-pack']);
  assert.deepEqual(preview.opts.mediaKey, m.d.mediaKey);
  assert.equal(preview.data.readUInt16BE(0), 0xffd8);
  const dir = readZipDirectory(pack.data);
  assert.equal(readZipEntry(pack.data, dir, 'pack_1.png').equals(PNG), true);
  assert.equal(readZipEntry(pack.data, dir, m.d.stickers[1].fileName).equals(webp(2)), true);
});

test('what cannot be a pack is refused before anything is uploaded', async t => {
  const c = client(t), ok = { name: 'a', publisher: 'b' };
  for (const [pack, why] of [[{ publisher: 'b', stickers: [webp()] }, /name/], [{ name: 'a', stickers: [webp()] }, /publisher/], [{ ...ok, stickers: [] }, /1 to 60/],
    [{ ...ok, stickers: [PNG] }, /sticker 1 is not a WebP/], [{ ...ok, stickers: [webp(), webp()] }, /same file as sticker 1/],
    [{ ...ok, stickers: [{ data: webp(), emojis: ['1', '2', '3', '4'] }] }, /emojis/], [{ ...ok, id: '../x', stickers: [webp()] }, /pack id/],
    [{ ...ok, stickers: [Buffer.concat([webp(), Buffer.alloc(1024 * 1024)])] }, /1 MB/], [{ ...ok, cover: Buffer.alloc(20), stickers: [webp()] }, /cover/]]) {
    await assert.rejects(c.sendStickerPack(GROUP, pack), why);
  }
  assert.equal(c.uploads.length, 0);
  const alone = buildStickerPack({ ...ok, stickers: [webp(3)] }, x => x);
  assert.match(alone.trayIconFileName, /^[0-9a-f-]{36}\.webp$/, 'without a cover, the first sticker');
});

test('the checksums of the ZIP are right', () => {
  const { zip } = buildStickerPack({ name: 'a', publisher: 'b', stickers: [webp(1)] }, x => x);
  if (zlib.crc32) assert.equal(zip.readUInt32LE(14), zlib.crc32(webp(1)));
  assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
});
