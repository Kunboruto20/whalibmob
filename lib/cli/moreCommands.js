'use strict';
// Shell commands for messages that open once, round videos, events and sticker
// packs. Each takes what it needs from the line and returns what to print.

const fs = require('node:fs');
const path = require('node:path');
const { Boom } = require('@hapi/boom');

class UsageError extends Boom {}

const KIND_BY_EXTENSION = {
  jpg: 'image', jpeg: 'image', png: 'image', webp: 'image',
  mp4: 'video', mov: 'video', '3gp': 'video', mkv: 'video',
  ogg: 'voice', opus: 'voice', m4a: 'voice', mp3: 'voice', aac: 'voice'
};

// The rest of the line after the first `n` words, spaces as typed.
function restAfter(line, n) {
  const m = String(line).match(new RegExp('^\\s*(?:\\S+\\s+){' + (n - 1) + '}\\S+\\s*([\\s\\S]*)$'));
  return m ? m[1].trim() : '';
}

const segments = text => text.split('|').map(s => s.trim());

function dateOf(text) {
  const d = new Date(String(text).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) throw new Boom('"' + text + '" is not a date: write it like 2027-05-01 18:00', { statusCode: 400 });
  return d;
}

// `name | start | end=… | about=… | place=… | call=video | remind=15 | guests`
function parseEvent(text) {
  const [name, start, ...rest] = segments(text);
  if (!name || !start) throw new UsageError('usage', { statusCode: 400 });
  const event = { name, startTime: dateOf(start) };
  for (const part of rest.filter(Boolean)) {
    const at = part.indexOf('='), key = (at < 0 ? part : part.slice(0, at)).trim().toLowerCase(), value = at < 0 ? '' : part.slice(at + 1).trim();
    if (key === 'end') event.endTime = dateOf(value);
    else if (key === 'about') event.description = value;
    else if (key === 'place') event.location = { name: value };
    else if (key === 'call' && (value === 'audio' || value === 'video')) event.call = value;
    else if (key === 'remind' && /^\d+$/.test(value)) event.reminder = Number(value) * 60;
    else if (key === 'guests') event.extraGuestsAllowed = true;
    else if (key === 'canceled') event.canceled = true;
    else throw new Boom('"' + part + '" is not understood; the parts are end, about, place, call, remind, guests', { statusCode: 400 });
  }
  return event;
}

const sent = r => 'sent  ' + (r && r.id ? r.id : r);

const COMMANDS = {
  '/once': {
    usage: '/once <jid> <file|text> [caption]',
    about: 'a photo, video, voice note or text that opens once',
    async run({ client, jid, words, line }) {
      if (!jid || !words[2]) throw new UsageError('usage', { statusCode: 400 });
      const file = words[2];
      if (!fs.existsSync(file)) return sent(await client.sendText(jid, restAfter(line, 2), { viewOnce: true }));
      const kind = KIND_BY_EXTENSION[path.extname(file).slice(1).toLowerCase()];
      const caption = words.slice(3).join(' ') || undefined;
      if (kind === 'image') return sent(await client.sendImage(jid, file, { viewOnce: true, caption }));
      if (kind === 'video') return sent(await client.sendVideo(jid, file, { viewOnce: true, caption }));
      if (kind === 'voice') return sent(await client.sendAudio(jid, file, { viewOnce: true, ptt: true }));
      throw new Boom('only photos, videos and voice notes can open once: ' + file, { statusCode: 400 });
    }
  },
  '/ptv': {
    usage: '/ptv <jid> <file>',
    about: 'send a round video',
    async run({ client, jid, words }) {
      if (!jid || !words[2]) throw new UsageError('usage', { statusCode: 400 });
      return sent(await client.sendVideo(jid, words[2], { ptv: true }));
    }
  },
  '/event': {
    usage: '/event <jid> <name> | <start> [| end=… | about=… | place=… | call=video|audio | remind=<minutes> | guests]',
    about: 'send an event (start: 2027-05-01 18:00)',
    async run({ client, jid, line }) {
      if (!jid) throw new UsageError('usage', { statusCode: 400 });
      return sent(await client.sendEvent(jid, parseEvent(restAfter(line, 2))));
    }
  },
  '/rsvp': {
    usage: '/rsvp <jid> <msgId> <sender|me> going|maybe|no [guests]',
    about: 'answer an event',
    async run({ client, jid, words, toJid }) {
      const [, , id, whose, answer, guests] = words;
      const response = { going: 'going', yes: 'going', maybe: 'maybe', no: 'not_going', not_going: 'not_going' }[String(answer).toLowerCase()];
      if (!jid || !id || !whose || !response) throw new UsageError('usage', { statusCode: 400 });
      const event = whose === 'me' ? { id, fromMe: true } : { id, sender: toJid(whose) };
      return sent(await client.sendEventResponse(jid, event, response, { extraGuests: Number(guests) || 0 }));
    }
  },
  '/stickerpack': {
    usage: '/stickerpack <jid> <folder> <name> | <publisher>',
    about: 'send the .webp files of a folder as a sticker pack (cover.png or cover.webp: its icon)',
    async run({ client, jid, words, line }) {
      const [name, publisher] = segments(restAfter(line, 3));
      if (!jid || !words[2] || !name || !publisher) throw new UsageError('usage', { statusCode: 400 });
      const all = fs.readdirSync(words[2]).sort(), at = f => path.join(words[2], f);
      const cover = all.find(f => /^cover\.(png|webp)$/i.test(f));
      const stickers = all.filter(f => /\.webp$/i.test(f) && f !== cover).map(at);
      return sent(await client.sendStickerPack(jid, { name, publisher, stickers, ...(cover ? { cover: at(cover) } : {}) }));
    }
  }
};

/**
 * Run a command of this file.
 *
 * @param {string} line  the whole line as typed
 * @param {{client: object, toJid: (s: string) => string}} ctx
 * @returns {Promise<{usage: string}|{lines: string[]}|null>} null when it is not one of these
 */
async function runCommand(line, { client, toJid }) {
  const words = String(line).trim().split(/\s+/), command = COMMANDS[words[0].toLowerCase()];
  if (!command) return null;
  try {
    const result = await command.run({ client, words, line, toJid, jid: words[1] ? toJid(words[1]) : null });
    return { lines: [].concat(result || []) };
  } catch (e) {
    if (e instanceof UsageError) return { usage: command.usage };
    throw e;
  }
}

module.exports = { COMMANDS, UsageError, runCommand, parseEvent, restAfter };
