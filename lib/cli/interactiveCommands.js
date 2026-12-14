'use strict';

const path = require('path');
const { Boom } = require('@hapi/boom');

// The logic behind the CLI's interactive-message commands, with no terminal in
// it: each command line becomes the method to call and its options.
//
// Every command takes its parts separated by `|`. The first part is the text
// of the message. A part that starts with `--` is an option (`--footer text`,
// `--image ./a.jpg`, ...). Any other part is a button, a list row, ...

const MAX_QUICK_REPLIES = 10;
const MAX_CTA_BUTTONS   = 3;
const MAX_CARDS         = 10;

const USAGE = Object.freeze({
  '/button': [
    'usage: /button <jid> <text> | <Label>=<target> | <Label2> | ...',
    '  Label=https://site.com   link button',
    '  Label=call:15551234567   call button',
    '  Label=copy:CODE123       copy button',
    '  Label=location:          "send location" button',
    '  Label   or  Label=<id>   quick reply (up to 10 when all are quick replies)',
    '  options: --title <t>  --subtitle <t>  --footer <t>',
    '           --image <file>  --video <file>  --doc <file> [name]  --location <lat> <lon> [name]',
    '  example: /button 40712345678 Check our offer! | --footer whalibmob | Open=https://example.com | Call=call:15551234567'
  ],
  '/list': [
    'usage: /list <jid> <text> | --button <label> | # <Section> | <id>=<Title> ~ <description> | ...',
    '  # Section           starts a section   (# Drinks ~ New  adds a highlight label)',
    '  id=Title            a row; ~ <description> is optional',
    '  options: --button <label>  --title <t>  --footer <t>  --legacy',
    '  example: /list 40712345678 What would you like? | --button See the menu | # Pizza | margherita=Margherita ~ Tomato, mozzarella | diavola=Diavola'
  ],
  '/carousel': [
    'usage: /carousel <jid> <text> | --card <file> | --title <t> | --body <t> | <Label>=<target> | --card <file> | ...',
    '  --card <file>        starts a card; the file is its image or video (.mp4 .mov .webm .mkv .3gp = video)',
    '  --title / --body / --footer after a --card belong to that card; before the first --card, --footer is the message footer',
    '  buttons are written as in /button, and belong to the card above them',
    '  example: /carousel 40712345678 Our picks | --card ./shoes.jpg | --title Runner | --body 79 EUR | Buy=https://example.com/runner | --card ./boots.jpg | --title Hiker | Buy=https://example.com/hiker'
  ],
  '/legacybuttons': [
    'usage: /legacybuttons <jid> <text> | <Label> | <Label>=<id> | ...   (up to 3)',
    '  the older buttons message; phones show it as coming from a business',
    '  options: --title <t>  --footer <t>  --image <file>  --video <file>  --doc <file> [name]  --location <lat> <lon> [name]',
    '  example: /legacybuttons 40712345678 Confirm your booking? | --title Booking | Confirm=yes | Cancel=no'
  ],
  '/template': [
    'usage: /template <jid> <text> | <Label>=https://site.com | <Label>=call:<number> | <Label>[=<id>]   (up to 3)',
    '  options: --title <t>  --footer <t>  --id <templateId>  --image <file>  --video <file>  --doc <file> [name]  --location <lat> <lon> [name]',
    '  example: /template 40712345678 Your order has shipped | --title Order 1042 | Track=https://example.com/track/1042 | Support=call:15551234567 | Thanks!'
  ],
  '/flowreply': [
    'usage: /flowreply <jid> <flow name> | <params JSON> | <text>',
    '  answers a native flow, as the app does when the user submits it',
    '  example: /flowreply 40712345678 galaxy_message | {"id": "slot_18"} | Booked for 18:00'
  ]
});

const fail = (cmd, why) => {
  const err = new Boom(why, { statusCode: 400 });
  err.usage = USAGE[cmd] || [];
  return err;
};

// The text after `/command <jid>`, as typed (quotes and spaces kept).
function restOfLine(line) {
  const m = /^\s*\S+\s+\S+\s?([\s\S]*)$/.exec(String(line || ''));
  return m ? m[1] : '';
}

const parts = rest => String(rest || '').split('|').map(s => s.trim());

// `--name value` → ['name', 'value']; anything else → null.
function option(seg) {
  const m = /^--([a-z-]+)(?:\s+([\s\S]*))?$/i.exec(seg);
  return m ? [m[1].toLowerCase(), (m[2] || '').trim()] : null;
}

const VIDEO_EXT = new Set(['.mp4', '.mov', '.webm', '.mkv', '.3gp', '.m4v']);
const DOC_MIME = {
  '.pdf': 'application/pdf', '.txt': 'text/plain', '.csv': 'text/csv', '.json': 'application/json',
  '.zip': 'application/zip', '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
const isVideoFile = file => VIDEO_EXT.has(path.extname(String(file)).toLowerCase());
const docMime = file => DOC_MIME[path.extname(String(file)).toLowerCase()] || 'application/octet-stream';

// A header option (--title, --subtitle, --image, --video, --doc, --location)
// applied to `header`. Returns false when `name` is not one of them.
function headerOption(cmd, header, name, value) {
  switch (name) {
    case 'title':    header.title = value; return true;
    case 'subtitle': header.subtitle = value; return true;
    case 'image': case 'video': case 'doc': case 'location': {
      if (header.image || header.video || header.document || header.location) {
        throw fail(cmd, 'a header takes only one of --image, --video, --doc or --location');
      }
      if (!value) throw fail(cmd, '--' + name + ' needs a value');
      if (name === 'image') header.image = value;
      else if (name === 'video') header.video = value;
      else if (name === 'doc') {
        const [file, ...nameParts] = value.split(/\s+/);
        header.document = file;
        header.mimetype = docMime(file);
        header.fileName = nameParts.join(' ') || path.basename(file);
      } else {
        const [lat, lon, ...nameParts] = value.split(/\s+/);
        const latitude = Number(lat), longitude = Number(lon);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
          throw fail(cmd, '--location needs <lat> <lon>, e.g. --location 44.43 26.10 Bucharest');
        }
        header.location = { latitude, longitude };
        if (nameParts.length) header.location.name = nameParts.join(' ');
      }
      return true;
    }
    default: return false;
  }
}

// `Label=target` → one native-flow button, as /button writes them.
function flowButton(seg) {
  const eq = seg.indexOf('=');
  if (eq === -1) return { type: 'quick_reply', text: seg, id: seg };
  const text = seg.slice(0, eq).trim();
  const tgt  = seg.slice(eq + 1).trim();
  if (/^https?:\/\//i.test(tgt)) return { type: 'cta_url', text, url: tgt };
  if (/^call:/i.test(tgt))       return { type: 'cta_call', text, phoneNumber: tgt.replace(/^call:/i, '').trim() };
  if (/^copy:/i.test(tgt))       return { type: 'cta_copy', text, code: tgt.replace(/^copy:/i, '').trim() };
  if (/^location:?$/i.test(tgt)) return { type: 'send_location', text };
  return { type: 'quick_reply', text, id: tgt || text };
}

function checkFlowButtons(cmd, buttons, where) {
  if (!buttons.length) throw fail(cmd, (where || cmd) + ' needs at least one button');
  const replies = buttons.filter(b => b.type === 'quick_reply').length;
  if (replies === buttons.length) {
    if (buttons.length > MAX_QUICK_REPLIES) {
      throw fail(cmd, 'WhatsApp allows at most ' + MAX_QUICK_REPLIES + ' quick-reply buttons');
    }
  } else if (buttons.length > MAX_CTA_BUTTONS) {
    throw fail(cmd, 'WhatsApp allows at most ' + MAX_CTA_BUTTONS + ' buttons when they are not all quick replies');
  }
}

const hasKeys = o => Object.keys(o).length > 0;

// ─── the commands ───────────────────────────────────────────────────────────

function parseButton(cmd, rest) {
  const [body, ...segs] = parts(rest);
  const header = {}; let footer; const buttons = [];
  for (const seg of segs) {
    if (!seg) continue;
    const opt = option(seg);
    if (opt) {
      if (opt[0] === 'footer') { footer = opt[1]; continue; }
      if (headerOption(cmd, header, opt[0], opt[1])) continue;
      throw fail(cmd, 'unknown option --' + opt[0]);
    }
    buttons.push(flowButton(seg));
  }
  checkFlowButtons(cmd, buttons);
  const opts = { body: body || '', buttons };
  if (footer !== undefined) opts.footer = footer;
  if (hasKeys(header)) opts.header = header;
  return { method: 'sendInteractive', opts };
}

function parseList(cmd, rest) {
  const [body, ...segs] = parts(rest);
  const opts = { body: body || '', buttonText: 'Select', sections: [] };
  let section = null;
  for (const seg of segs) {
    if (!seg) continue;
    const opt = option(seg);
    if (opt) {
      const [name, value] = opt;
      if (name === 'button') opts.buttonText = value || opts.buttonText;
      else if (name === 'title') opts.title = value;
      else if (name === 'footer') opts.footer = value;
      else if (name === 'legacy') opts.legacy = true;
      else throw fail(cmd, 'unknown option --' + name);
      continue;
    }
    if (seg.startsWith('#')) {
      const [title, highlight] = seg.slice(1).split('~').map(s => s.trim());
      section = { title, rows: [] };
      if (highlight) section.highlightLabel = highlight;
      opts.sections.push(section);
      continue;
    }
    const eq = seg.indexOf('=');
    if (eq === -1) throw fail(cmd, 'a row is written <id>=<Title>, got "' + seg + '"');
    const id = seg.slice(0, eq).trim();
    const [title, description] = seg.slice(eq + 1).split('~').map(s => s.trim());
    if (!id || !title) throw fail(cmd, 'a row needs an id and a title, got "' + seg + '"');
    if (!section) { section = { title: '', rows: [] }; opts.sections.push(section); }
    const row = { id, title };
    if (description) row.description = description;
    section.rows.push(row);
  }
  if (!opts.sections.some(s => s.rows.length)) throw fail(cmd, '/list needs at least one row');
  return { method: 'sendList', opts };
}

function parseCarousel(cmd, rest) {
  const [body, ...segs] = parts(rest);
  const opts = { body: body || '', cards: [] };
  let card = null;
  for (const seg of segs) {
    if (!seg) continue;
    const opt = option(seg);
    if (opt) {
      const [name, value] = opt;
      if (name === 'card') {
        if (!value) throw fail(cmd, '--card needs the image or video file');
        card = { buttons: [] };
        card[isVideoFile(value) ? 'video' : 'image'] = value;
        opts.cards.push(card);
      } else if (name === 'footer') {
        if (card) card.footer = value; else opts.footer = value;
      } else if (card && (name === 'title' || name === 'body')) {
        card[name] = value;
      } else {
        throw fail(cmd, card ? 'unknown card option --' + name : '--' + name + ' must come after a --card');
      }
      continue;
    }
    if (!card) throw fail(cmd, 'buttons go after a --card');
    card.buttons.push(flowButton(seg));
  }
  if (!opts.cards.length) throw fail(cmd, '/carousel needs at least one --card');
  if (opts.cards.length > MAX_CARDS) throw fail(cmd, 'a carousel holds at most ' + MAX_CARDS + ' cards');
  opts.cards.forEach((c, i) => checkFlowButtons(cmd, c.buttons, 'card ' + (i + 1)));
  return { method: 'sendCarousel', opts };
}

function parseLegacyButtons(cmd, rest) {
  const [body, ...segs] = parts(rest);
  const header = {}; let footer; const buttons = [];
  for (const seg of segs) {
    if (!seg) continue;
    const opt = option(seg);
    if (opt) {
      if (opt[0] === 'footer') { footer = opt[1]; continue; }
      if (opt[0] !== 'subtitle' && headerOption(cmd, header, opt[0], opt[1])) continue;
      throw fail(cmd, 'unknown option --' + opt[0]);
    }
    const eq = seg.indexOf('=');
    const text = (eq === -1 ? seg : seg.slice(0, eq)).trim();
    const id = (eq === -1 ? seg : seg.slice(eq + 1)).trim() || text;
    buttons.push({ id, text });
  }
  if (!buttons.length) throw fail(cmd, '/legacybuttons needs at least one button');
  if (buttons.length > 3) throw fail(cmd, 'the buttons message holds at most 3 buttons');
  const opts = { body: body || '', buttons };
  if (footer !== undefined) opts.footer = footer;
  if (hasKeys(header)) opts.header = header;
  return { method: 'sendButtons', opts };
}

function parseTemplate(cmd, rest) {
  const [body, ...segs] = parts(rest);
  const header = {}; const opts = { body: body || '', buttons: [] };
  for (const seg of segs) {
    if (!seg) continue;
    const opt = option(seg);
    if (opt) {
      const [name, value] = opt;
      if (name === 'footer') opts.footer = value;
      else if (name === 'id') opts.templateId = value;
      else if (name === 'subtitle' || !headerOption(cmd, header, name, value)) throw fail(cmd, 'unknown option --' + name);
      continue;
    }
    const eq = seg.indexOf('=');
    const text = (eq === -1 ? seg : seg.slice(0, eq)).trim();
    const tgt = eq === -1 ? '' : seg.slice(eq + 1).trim();
    if (/^https?:\/\//i.test(tgt)) opts.buttons.push({ type: 'url', text, url: tgt });
    else if (/^call:/i.test(tgt)) opts.buttons.push({ type: 'call', text, phoneNumber: tgt.replace(/^call:/i, '').trim() });
    else opts.buttons.push({ type: 'quick_reply', text, id: tgt || text });
  }
  if (!opts.buttons.length) throw fail(cmd, '/template needs at least one button');
  if (opts.buttons.length > 3) throw fail(cmd, 'a template holds at most 3 buttons');
  if (hasKeys(header)) opts.header = header;
  return { method: 'sendTemplate', opts };
}

function parseFlowReply(cmd, rest) {
  const [name, json, ...text] = parts(rest);
  if (!name) throw fail(cmd, '/flowreply needs the flow name');
  const opts = { name, body: text.join(' | ') };
  if (json) {
    try { opts.params = JSON.parse(json); } catch (_) {
      throw fail(cmd, 'the params are not valid JSON: ' + json);
    }
    if (!opts.params || typeof opts.params !== 'object' || Array.isArray(opts.params)) {
      throw fail(cmd, 'the params must be a JSON object, e.g. {"id": "slot_18"}');
    }
  }
  return { method: 'sendInteractiveResponse', opts };
}

const PARSERS = {
  '/button': parseButton, '/card': parseButton,
  '/list': parseList,
  '/carousel': parseCarousel,
  '/legacybuttons': parseLegacyButtons,
  '/template': parseTemplate,
  '/flowreply': parseFlowReply
};

/**
 * The client method and options a command line asks for.
 *
 * @param {string} cmd   the command, e.g. '/list'
 * @param {string} rest  what follows `<cmd> <jid>` on the line
 * @returns {{ method: string, opts: object }}
 * @throws a 400 Boom whose `usage` holds the command's usage lines
 */
function parseInteractiveCommand(cmd, rest) {
  const key = String(cmd || '').toLowerCase();
  const parse = PARSERS[key];
  if (!parse) throw fail(key, 'not an interactive command: ' + cmd);
  return parse(key === '/card' ? '/button' : key, rest);
}

/** The usage lines of a command. */
const usageOf = cmd => USAGE[String(cmd || '').toLowerCase() === '/card' ? '/button' : String(cmd || '').toLowerCase()] || [];

/**
 * The lines the CLI prints for a reply to buttons, a list, a template, a
 * carousel or a flow: [label, value] pairs.
 */
function formatInteractiveReply(d) {
  if (!d) return [];
  const what = { buttons: 'button reply', template: 'button reply', list: 'list reply', native_flow: 'flow reply' }[d.kind] || 'reply';
  const lines = [['type', what + (d.name && d.kind === 'native_flow' ? '  flow: ' + d.name : '')]];
  const label = d.text || d.title || '';
  lines.push(['choice', (label ? label + '  ' : '') + '(id: ' + (d.id || '-') + ')']);
  if (d.description) lines.push(['detail', d.description]);
  if (d.carouselCardIndex !== undefined) lines.push(['card', String(d.carouselCardIndex + 1)]);
  if (d.kind === 'native_flow' && d.paramsJson) lines.push(['params', d.paramsJson]);
  const quoted = d.quotedId || (d.contextInfo && d.contextInfo.stanzaId);
  if (quoted) lines.push(['answers', quoted]);
  return lines;
}

module.exports = {
  COMMANDS: Object.freeze(Object.keys(PARSERS)),
  USAGE,
  parseInteractiveCommand,
  usageOf,
  restOfLine,
  formatInteractiveReply,
  flowButton
};
