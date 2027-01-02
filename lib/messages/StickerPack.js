'use strict';
// A sticker pack is one file: a ZIP with the stickers and the pack's own icon,
// uploaded like any other media and named by stickerPackMessage.

const crypto = require('crypto');
const { Boom } = require('@hapi/boom');

const MAX_STICKERS       = 60;
const MAX_EMOJIS         = 3;              // for one sticker
const MAX_ENTRY_BYTES    = 1024 * 1024;    // one file of the ZIP
const MAX_UNPACKED_BYTES = 61 * 1024 * 1024;
const PACK_ID            = /^[A-Za-z0-9_-]{1,120}$/;

const fail = message => { throw new Boom('sendStickerPack: ' + message, { statusCode: 400 }); };

const isWebp = b => b.length >= 16 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
const isPng  = b => b.length >= 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a;
// The extended header has a bit for animation.
const isAnimatedWebp = b => isWebp(b) && b.length > 20 && b.toString('latin1', 12, 16) === 'VP8X' && (b[20] & 0x02) !== 0;

const CRC = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(buf) {
  let crc = 0xffffffff;
  for (const byte of buf) crc = CRC[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A ZIP of files kept as they are: WebP and PNG are compressed already. */
function storedZip(files) {
  const body = [], directory = [];
  let offset = 0;
  for (const { name, data } of files) {
    const path = Buffer.from(name, 'utf8');
    // Shared by both headers: version, flags, method, time, 1 January 1980, crc, sizes, name.
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);
    head.writeUInt16LE(0x21, 8);
    head.writeUInt32LE(crc32(data), 10);
    head.writeUInt32LE(data.length, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(path.length, 22);
    body.push(Buffer.from('504b0304', 'hex'), head, path, data);
    const at = Buffer.alloc(14);
    at.writeUInt32LE(offset, 10);
    directory.push(Buffer.from('504b01021400', 'hex'), head, at, path);
    offset += 30 + path.length + data.length;
  }
  const list = Buffer.concat(directory), end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(list.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...body, list, Buffer.from('504b0506', 'hex'), end]);
}

/**
 * Check a pack and put it together.
 *
 * @param {object} pack   { name, publisher, stickers: [{ data, emojis, label } | data],
 *                          cover, description, id }
 * @param {(data: Buffer|string) => Buffer} read  turns a path or a Buffer into bytes
 * @returns {{id: string, zip: Buffer, cover: Buffer, trayIconFileName: string, stickers: object[]}}
 */
function buildStickerPack(pack, read) {
  pack = pack || {};
  for (const key of ['name', 'publisher']) {
    if (typeof pack[key] !== 'string' || !pack[key].trim()) fail('the pack needs a ' + key);
  }
  const id = pack.id == null ? crypto.randomUUID() : String(pack.id);
  if (!PACK_ID.test(id)) fail('a pack id is made of letters, digits, "-" and "_"');
  const list = Array.isArray(pack.stickers) ? pack.stickers : [];
  if (!list.length || list.length > MAX_STICKERS) fail('a pack holds 1 to ' + MAX_STICKERS + ' stickers, got ' + list.length);

  const files = [], stickers = [];
  let total = 0;
  const add = (name, data, what) => {
    if (data.length > MAX_ENTRY_BYTES) fail(what + ' is larger than 1 MB');
    if ((total += data.length) > MAX_UNPACKED_BYTES) fail('the pack is larger than 61 MB');
    files.push({ name, data });
  };
  list.forEach((entry, i) => {
    const s = Buffer.isBuffer(entry) || typeof entry === 'string' ? { data: entry } : entry || {};
    const what = 'sticker ' + (i + 1);
    if (!s.data) fail(what + ' has no file');
    const data = read(s.data);
    if (!isWebp(data)) fail(what + ' is not a WebP file');
    const emojis = (Array.isArray(s.emojis) ? s.emojis : s.emojis ? [s.emojis] : []).map(String);
    if (emojis.length > MAX_EMOJIS) fail(what + ' has more than ' + MAX_EMOJIS + ' emojis');
    const fileName = crypto.createHash('sha256').update(data).digest('base64').replace(/\//g, '-') + '.webp';
    const twin = stickers.findIndex(x => x.fileName === fileName);
    if (twin >= 0) fail(what + ' is the same file as sticker ' + (twin + 1));
    add(fileName, data, what);
    stickers.push({ fileName, isAnimated: isAnimatedWebp(data), emojis, label: s.label, mimetype: 'image/webp' });
  });

  // Without a cover the pack goes by its first sticker.
  const cover = pack.cover ? read(pack.cover) : files[0].data;
  if (!isWebp(cover) && !isPng(cover)) fail('the cover has to be a PNG or a WebP file');
  const trayIconFileName = id + (isPng(cover) ? '.png' : '.webp');
  add(trayIconFileName, cover, 'the cover');
  return { id, zip: storedZip(files), cover, trayIconFileName, stickers };
}

module.exports = { buildStickerPack, storedZip, isAnimatedWebp, MAX_STICKERS };
