'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The wa shell's interactive commands: /button, /list, /carousel,
// /legacybuttons, /template and /flowreply. Each line becomes a client call,
// and that call is accepted by the sender as it is.

const I = require('../lib/cli/interactiveCommands');
const { MessageSender } = require('../lib/messages/MessageSender');
const { WhalibmobClient } = require('../lib/Client');

const SOURCE = fs.readFileSync(path.join(__dirname, '..', 'cli.js'), 'utf8');
const DOCS = fs.readFileSync(path.join(__dirname, '..', 'docs', 'interactive-buttons.md'), 'utf8');
const CLI_DOCS = fs.readFileSync(path.join(__dirname, '..', 'docs', 'cli-commands.md'), 'utf8');

const parse = line => {
  const cmd = line.trim().split(/\s+/)[0];
  return I.parseInteractiveCommand(cmd, I.restOfLine(line));
};

// A connected client whose sender records what it would send, uploads faked.
function client() {
  const s = Object.create(MessageSender.prototype);
  s.sent = [];
  s._sendMessage = async (to, id, buf, type, opts) => { s.sent.push({ to, buf, opts }); return { id }; };
  s._uploadMedia = async kind => ({ url: 'https://cdn/' + kind, directPath: '/' + kind, mediaKey: Buffer.alloc(32, 1),
    fileSha256: Buffer.alloc(32, 2), fileEncSha256: Buffer.alloc(32, 3), fileLength: 10 });
  s._toMediaBuffer = () => Buffer.from('media');
  const c = Object.create(WhalibmobClient.prototype);
  c._sender = s; c._connected = true;
  return { c, s };
}
const run = async line => {
  const { c, s } = client();
  const spec = parse(line);
  await c[spec.method]('40712345678', spec.opts);
  return { spec, sent: s.sent[0] };
};

test('/button: link, call, copy, location and quick replies', () => {
  const { method, opts } = parse('/button 40712345678 Check our offer! | --footer whalibmob | Open=https://example.com | Call=call:15551234567 | Copy=copy:PROMO2026');
  assert.equal(method, 'sendInteractive');
  assert.equal(opts.body, 'Check our offer!');
  assert.equal(opts.footer, 'whalibmob');
  assert.deepEqual(opts.buttons, [
    { type: 'cta_url', text: 'Open', url: 'https://example.com' },
    { type: 'cta_call', text: 'Call', phoneNumber: '15551234567' },
    { type: 'cta_copy', text: 'Copy', code: 'PROMO2026' }
  ]);
  assert.deepEqual(parse('/button 1 Hi | Share=location:').opts.buttons, [{ type: 'send_location', text: 'Share' }]);
  assert.deepEqual(parse('/button 1 Hi | Yes | No=n').opts.buttons,
    [{ type: 'quick_reply', text: 'Yes', id: 'Yes' }, { type: 'quick_reply', text: 'No', id: 'n' }]);
  assert.equal(parse('/card 1 Hi | Yes').method, 'sendInteractive', '/card is the same command');
});

test('/button: up to 10 quick replies, up to 3 other buttons', () => {
  const ten = Array.from({ length: 10 }, (_, i) => 'Q' + i).join(' | ');
  assert.equal(parse('/button 1 Pick | ' + ten).opts.buttons.length, 10);
  assert.throws(() => parse('/button 1 Pick | ' + ten + ' | Q10'), /at most 10 quick-reply/);
  assert.throws(() => parse('/button 1 Pick | a=https://a | b=call:1 | c=copy:2 | d=location:'), /at most 3 buttons/);
  assert.throws(() => parse('/button 1 Pick | --footer f'), /at least one button/);
  assert.throws(() => parse('/button 1 Pick | --nope x | A'), /unknown option --nope/);
});

test('/button: headers with a title, image, video, document or location', () => {
  assert.deepEqual(parse('/button 1 Hi | --title Offer | --subtitle Today | --image ./a.jpg | A').opts.header,
    { title: 'Offer', subtitle: 'Today', image: './a.jpg' });
  assert.deepEqual(parse('/button 1 Hi | --video ./a.mp4 | A').opts.header, { video: './a.mp4' });
  assert.deepEqual(parse('/button 1 Hi | --doc ./invoice.pdf Invoice 12 | A').opts.header,
    { document: './invoice.pdf', mimetype: 'application/pdf', fileName: 'Invoice 12' });
  assert.deepEqual(parse('/button 1 Hi | --doc ./notes.bin | A').opts.header,
    { document: './notes.bin', mimetype: 'application/octet-stream', fileName: 'notes.bin' });
  assert.deepEqual(parse('/button 1 Hi | --location 44.43 26.10 Bucharest Centre | A').opts.header,
    { location: { latitude: 44.43, longitude: 26.1, name: 'Bucharest Centre' } });
  assert.throws(() => parse('/button 1 Hi | --image a | --video b | A'), /only one of/);
  assert.throws(() => parse('/button 1 Hi | --location north | A'), /<lat> <lon>/);
});

test('/list: sections, rows with descriptions, options and legacy', () => {
  const { method, opts } = parse('/list 40712345678 What would you like? | --button See the menu | --title Pizza Place | --footer 30 min | # Pizza | margherita=Margherita ~ Tomato, mozzarella | diavola=Diavola | # Drinks ~ New | cola=Cola');
  assert.equal(method, 'sendList');
  assert.equal(opts.buttonText, 'See the menu');
  assert.equal(opts.title, 'Pizza Place');
  assert.equal(opts.footer, '30 min');
  assert.deepEqual(opts.sections, [
    { title: 'Pizza', rows: [{ id: 'margherita', title: 'Margherita', description: 'Tomato, mozzarella' }, { id: 'diavola', title: 'Diavola' }] },
    { title: 'Drinks', highlightLabel: 'New', rows: [{ id: 'cola', title: 'Cola' }] }
  ]);
  assert.equal(opts.legacy, undefined);
  assert.equal(parse('/list 1 Pick | a=A | --legacy').opts.legacy, true);
  assert.deepEqual(parse('/list 1 Pick | a=A').opts.sections, [{ title: '', rows: [{ id: 'a', title: 'A' }] }], 'rows before any # get a section');
  assert.equal(parse('/list 1 Pick | a=A').opts.buttonText, 'Select');
  assert.throws(() => parse('/list 1 Pick | # Empty'), /at least one row/);
  assert.throws(() => parse('/list 1 Pick | just text'), /<id>=<Title>/);
});

test('/carousel: cards with their own media, text and buttons', () => {
  const { method, opts } = parse('/carousel 40712345678 Our picks | --footer weekly | --card ./shoes.jpg | --title Runner | --body 79 EUR | Buy=https://example.com/runner | --card ./clip.mp4 | --title Hiker | --footer last one | More | Later');
  assert.equal(method, 'sendCarousel');
  assert.equal(opts.footer, 'weekly');
  assert.deepEqual(opts.cards, [
    { image: './shoes.jpg', title: 'Runner', body: '79 EUR', buttons: [{ type: 'cta_url', text: 'Buy', url: 'https://example.com/runner' }] },
    { video: './clip.mp4', title: 'Hiker', footer: 'last one', buttons: [
      { type: 'quick_reply', text: 'More', id: 'More' }, { type: 'quick_reply', text: 'Later', id: 'Later' }] }
  ]);
  assert.throws(() => parse('/carousel 1 x | Buy=https://a'), /after a --card/);
  assert.throws(() => parse('/carousel 1 x | --title T'), /after a --card/);
  assert.throws(() => parse('/carousel 1 x | --card ./a.jpg'), /card 1 needs at least one button/);
  assert.throws(() => parse('/carousel 1 x'), /at least one --card/);
});

test('/legacybuttons, /template and /flowreply', () => {
  const b = parse('/legacybuttons 1 Confirm your booking? | --title Booking | --footer f | Confirm=yes | Cancel');
  assert.equal(b.method, 'sendButtons');
  assert.deepEqual(b.opts, { body: 'Confirm your booking?', footer: 'f', header: { title: 'Booking' },
    buttons: [{ id: 'yes', text: 'Confirm' }, { id: 'Cancel', text: 'Cancel' }] });
  assert.throws(() => parse('/legacybuttons 1 x | a | b | c | d'), /at most 3/);

  const t = parse('/template 1 Your order has shipped | --title Order 1042 | --id tpl1 | Track=https://example.com/t | Support=call:15551234567 | Thanks!');
  assert.equal(t.method, 'sendTemplate');
  assert.equal(t.opts.templateId, 'tpl1');
  assert.deepEqual(t.opts.buttons, [
    { type: 'url', text: 'Track', url: 'https://example.com/t' },
    { type: 'call', text: 'Support', phoneNumber: '15551234567' },
    { type: 'quick_reply', text: 'Thanks!', id: 'Thanks!' }
  ]);

  const f = parse('/flowreply 1 galaxy_message | {"id": "slot_18", "date": "2026-12-20"} | Booked for 18:00');
  assert.deepEqual(f, { method: 'sendInteractiveResponse',
    opts: { name: 'galaxy_message', body: 'Booked for 18:00', params: { id: 'slot_18', date: '2026-12-20' } } });
  assert.deepEqual(parse('/flowreply 1 my_flow').opts, { name: 'my_flow', body: '' });
  assert.throws(() => parse('/flowreply 1 g | {bad'), /not valid JSON/);
  assert.throws(() => parse('/flowreply 1 g | [1]'), /JSON object/);
});

test('restOfLine keeps what follows the jid as typed', () => {
  assert.equal(I.restOfLine('/flowreply 40712345678 g | {"a": "b  c"} | x'), 'g | {"a": "b  c"} | x');
  assert.equal(I.restOfLine('/list 40712345678'), '');
});

test('every usage example parses, and is accepted by the client as it is', async () => {
  for (const [cmd, lines] of Object.entries(I.USAGE)) {
    const ex = lines.find(l => l.trim().startsWith('example:'));
    assert.ok(ex, cmd + ' has an example');
    const { spec, sent } = await run(ex.trim().replace(/^example:\s*/, ''));
    assert.ok(sent, cmd + ' sent nothing');
    assert.equal(typeof WhalibmobClient.prototype[spec.method], 'function');
  }
});

test('a reply shows what was tapped', () => {
  assert.deepEqual(I.formatInteractiveReply({ kind: 'native_flow', id: 'margherita', text: '', name: 'single_select',
    paramsJson: '{"id":"margherita"}', contextInfo: { stanzaId: 'MSG1' } }), [
    ['type', 'flow reply  flow: single_select'], ['choice', '(id: margherita)'],
    ['params', '{"id":"margherita"}'], ['answers', 'MSG1']]);
  assert.deepEqual(I.formatInteractiveReply({ kind: 'template', id: 'q', text: 'Thanks!', index: 0, carouselCardIndex: 1 }),
    [['type', 'button reply'], ['choice', 'Thanks!  (id: q)'], ['card', '2']]);
  assert.deepEqual(I.formatInteractiveReply({ kind: 'list', id: 'l', text: 'Large', description: 'big' }),
    [['type', 'list reply'], ['choice', 'Large  (id: l)'], ['detail', 'big']]);
});

test('the shell lists, dispatches and prints every interactive command', () => {
  const help = /\nconst HELP = `([\s\S]*?)`/.exec(SOURCE)[1];
  for (const cmd of ['/button', '/list', '/carousel', '/legacybuttons', '/template', '/flowreply']) {
    assert.match(help, new RegExp('^\\s*' + cmd + '\\s', 'm'), cmd + ' is in HELP');
    assert.ok(SOURCE.includes("case '" + cmd + "':"), cmd + ' is dispatched');
    assert.ok(DOCS.includes(cmd + ' '), cmd + ' is in docs/interactive-buttons.md');
    assert.ok(CLI_DOCS.includes(cmd + ' '), cmd + ' is in docs/cli-commands.md');
  }
  assert.equal((SOURCE.match(/case 'interactiveResponse':/g) || []).length, 2, 'both message printers show replies');
});

test('the commands are reachable from the package as Cli.InteractiveCommands', () => {
  assert.equal(require('../index').Cli.InteractiveCommands, I);
  assert.deepEqual([...I.COMMANDS].sort(), ['/button', '/card', '/carousel', '/flowreply', '/legacybuttons', '/list', '/template']);
});

test('the README links to the interactive guide and its CLI parts, and every anchor exists', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  // GitHub's heading anchors: lower case, punctuation dropped, spaces to dashes.
  const slug = h => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
  const anchors = text => new Set(text.split('\n').filter(l => /^#{1,6}\s/.test(l)).map(l => slug(l.replace(/^#+\s*/, ''))));
  const docs = { 'interactive-buttons.md': anchors(DOCS), 'cli-commands.md': anchors(CLI_DOCS) };
  const links = [...readme.matchAll(/docs\/(interactive-buttons\.md|cli-commands\.md)#([a-z0-9-]+)/g)];
  for (const want of ['interactive-buttons.md#cli-how-the-commands-are-written', 'cli-commands.md#send-interactive-messages-cli',
    'interactive-buttons.md#list-menus-sendlist', 'interactive-buttons.md#reading-the-choice-getinteractiveresponse']) {
    assert.ok(readme.includes('docs/' + want), 'README links to ' + want);
  }
  for (const [, file, anchor] of links) assert.ok(docs[file].has(anchor), file + '#' + anchor + ' is a real heading');
});
