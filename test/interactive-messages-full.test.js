'use strict';

// Every interactive message kind: native-flow buttons of every type (up to 10
// quick replies), headers with image / video / document / location, list menus,
// carousels, the older buttons / list / template messages, flow answers, and
// reading the choice someone made.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');

const P = require('../lib/proto/MessageProto');
const { MessageSender } = require('../lib/messages/MessageSender');
const { DeviceManager } = require('../lib/DeviceManager');
const { WhalibmobClient, getInteractiveResponse } = require('../lib/Client');
const wa = require('../index');

function walk(buf) {
  let o = 0; const out = [];
  const rv = () => { let r = 0n, s = 0n; for (;;) { const x = BigInt(buf[o++]); r |= (x & 0x7fn) << s; if (!(x & 0x80n)) break; s += 7n; } return r; };
  while (o < buf.length) {
    const t = rv(); const f = Number(t >> 3n), w = Number(t & 7n);
    let v;
    if (w === 2) { const l = Number(rv()); v = buf.subarray(o, o + l); o += l; }
    else if (w === 0) { v = Number(rv()); }
    else if (w === 5) { o += 4; v = 'f32'; }
    else if (w === 1) { o += 8; v = 'f64'; }
    out.push([f, v]);
  }
  return out;
}
const fields = buf => walk(buf).map(e => e[0]);
const sub    = (buf, f) => walk(buf).find(e => e[0] === f)[1];
const all    = (buf, f) => walk(buf).filter(e => e[0] === f).map(e => e[1]);
const str    = (buf, f) => sub(buf, f).toString('utf8');

// A sender that records what it would send, with uploads faked.
function sender() {
  const s = Object.create(MessageSender.prototype);
  s.sent = [];
  s._sendMessage = async (to, id, buf, type, opts) => { s.sent.push({ to, id, buf, type, opts }); return { id }; };
  s._uploadMedia = async kind => ({ url: 'https://cdn/' + kind, directPath: '/' + kind, mediaKey: Buffer.alloc(32, 1),
    fileSha256: Buffer.alloc(32, 2), fileEncSha256: Buffer.alloc(32, 3), fileLength: 10, mimetype: kind === 'image' ? 'image/jpeg' : undefined });
  return s;
}
const last = s => s.sent[s.sent.length - 1];
const interactiveOf = sent => sub(sent.buf, 45);
const buttonsOf = content => all(sub(content, 6), 1).map(b => ({ name: str(b, 1), params: JSON.parse(str(b, 2)) }));
const biz = sent => sent.opts.additionalNodes.find(n => n.description === 'biz');
const IMG = Buffer.from('fake-image');

test('every button type builds the native-flow params WhatsApp expects', async () => {
  const s = sender();
  await s.sendInteractive('15550000999', { body: 'x', buttons: [
    { type: 'cta_url', text: 'Site', url: 'https://a.b', merchantUrl: 'https://m.b' },
    { type: 'cta_call', text: 'Call', phoneNumber: '15551234567' },
    { type: 'cta_copy', text: 'Copy', code: 'X1' }
  ] });
  assert.deepEqual(buttonsOf(interactiveOf(last(s))), [
    { name: 'cta_url', params: { display_text: 'Site', url: 'https://a.b', merchant_url: 'https://m.b' } },
    { name: 'cta_call', params: { display_text: 'Call', phone_number: '15551234567' } },
    { name: 'cta_copy', params: { display_text: 'Copy', copy_code: 'X1' } }
  ]);
  await s.sendInteractive('15550000999', { body: 'x', buttons: [
    { type: 'single_select', title: 'Menu', sections: [{ title: 'S', highlightLabel: 'New', rows: [{ id: 'r1', title: 'One', description: 'd' }] }] },
    { type: 'send_location', text: 'Share' },
    { name: 'review_and_pay', params: { total: 5 } }
  ] });
  assert.deepEqual(buttonsOf(interactiveOf(last(s))), [
    { name: 'single_select', params: { title: 'Menu', sections: [{ title: 'S', highlight_label: 'New',
      rows: [{ header: '', title: 'One', description: 'd', id: 'r1' }] }] } },
    { name: 'send_location', params: { display_text: 'Share' } },
    { name: 'review_and_pay', params: { total: 5 } }
  ]);
});

test('the short button forms keep working as before', async () => {
  const s = sender();
  await s.sendInteractive('15550000999', { body: 'x', buttons: [
    { text: 'Open', url: 'https://example.com' }, { text: 'Call', phone: '15551234567' }, { text: 'Copy', copy: 'P1' }] });
  assert.deepEqual(buttonsOf(interactiveOf(last(s))).map(b => b.name), ['cta_url', 'cta_call', 'cta_copy']);
  await s.sendInteractive('15550000999', { body: 'x', buttons: [{ text: 'Yes', id: 'yes' }] });
  assert.deepEqual(buttonsOf(interactiveOf(last(s))), [{ name: 'quick_reply', params: { display_text: 'Yes', id: 'yes' } }]);
  assert.equal(last(s).type, 'text');
  const node = biz(last(s));
  assert.equal(node.content[0].content[0].attrs.name, 'mixed');
});

test('up to 10 quick replies, up to 3 other buttons', async () => {
  const s = sender();
  const replies = n => Array.from({ length: n }, (_, i) => ({ type: 'quick_reply', id: 'q' + i, text: 'Q' + i }));
  await s.sendInteractive('15550000999', { body: 'x', buttons: replies(10) });
  assert.equal(buttonsOf(interactiveOf(last(s))).length, 10);
  await assert.rejects(s.sendInteractive('15550000999', { body: 'x', buttons: replies(11) }), /at most 10 quick-reply/);
  const links = Array.from({ length: 4 }, (_, i) => ({ text: 'L' + i, url: 'https://a.b/' + i }));
  await assert.rejects(s.sendInteractive('15550000999', { body: 'x', buttons: links }), /at most 3 interactive/);
  await assert.rejects(s.sendInteractive('15550000999', { body: 'x', buttons: [] }), /at least one button/);
  await assert.rejects(s.sendInteractive('15550000999', { body: 'x', buttons: [{ type: 'nope' }] }), /unknown button type/);
});

test('headers carry one image, video, document or location', async () => {
  const s = sender();
  await s.sendInteractive('15550000999', { body: 'x', header: { title: 'T', video: Buffer.from('v') }, buttons: [{ text: 'a', id: 'a' }] });
  let h = sub(interactiveOf(last(s)), 1);
  assert.deepEqual(fields(h), [1, 7, 5]);
  assert.equal(str(sub(h, 7), 1), 'https://cdn/video');
  await s.sendInteractive('15550000999', { body: 'x', header: { document: Buffer.from('d'), mimetype: 'application/pdf', fileName: 'a.pdf' }, buttons: [{ text: 'a', id: 'a' }] });
  h = sub(interactiveOf(last(s)), 1);
  assert.deepEqual(fields(h), [3, 5]);
  await s.sendInteractive('15550000999', { body: 'x', header: { location: { latitude: 44.4, longitude: 26.1, name: 'Here' } }, buttons: [{ text: 'a', id: 'a' }] });
  h = sub(interactiveOf(last(s)), 1);
  assert.deepEqual(fields(h), [8, 5]);
  await s.sendInteractive('15550000999', { body: 'x', image: IMG, title: 'Old', buttons: [{ text: 'a', id: 'a' }] });
  h = sub(interactiveOf(last(s)), 1);
  assert.deepEqual(fields(h), [1, 4, 5], 'the older image/title options still make the header');
  await assert.rejects(s.sendInteractive('15550000999', { body: 'x', header: { image: IMG, video: IMG }, buttons: [{ text: 'a', id: 'a' }] }), /only one of/);
  await assert.rejects(s.sendInteractive('15550000999', { body: 'x', header: { document: IMG }, buttons: [{ text: 'a', id: 'a' }] }), /mimetype/);
});

test('sendList sends a single_select menu, or the older listMessage with legacy', async () => {
  const s = sender();
  const sections = [{ title: 'Sizes', rows: [{ id: 's', title: 'Small' }, { id: 'l', title: 'Large', description: 'big' }] }];
  await s.sendList('15550000999', { title: 'Shop', body: 'Pick a size', footer: 'f', buttonText: 'Sizes', sections });
  const c = interactiveOf(last(s));
  assert.equal(str(sub(c, 1), 1), 'Shop');
  const [btn] = buttonsOf(c);
  assert.equal(btn.name, 'single_select');
  assert.equal(btn.params.title, 'Sizes');
  assert.deepEqual(btn.params.sections[0].rows.map(r => r.id), ['s', 'l']);

  await s.sendList('15550000999', { body: 'Pick', buttonText: 'Open', sections, legacy: true });
  const sent = last(s);
  assert.deepEqual(fields(sent.buf), [36]);
  const list = sub(sent.buf, 36);
  assert.equal(str(list, 2), 'Pick');
  assert.equal(str(list, 3), 'Open');
  assert.equal(sub(list, 4), 1);
  const rows = all(sub(list, 5), 2);
  assert.deepEqual(rows.map(r => str(r, 3)), ['s', 'l']);
  assert.equal(sent.opts._mediaSubtype, 'list');
  const node = biz(sent);
  assert.equal(node.attrs.actual_actors, '2');
  assert.equal(node.content[0].description, 'list');
  assert.equal(node.content[1].description, 'quality_control');
  await assert.rejects(s.sendList('15550000999', { buttonText: 'x', sections: [{ rows: [] }] }), /at least one row/);
  await assert.rejects(s.sendList('15550000999', { buttonText: 'x', sections: [{ rows: [{ title: 'no id' }] }] }), /id and a title/);
});

test('sendCarousel sends cards with an image or video each', async () => {
  const s = sender();
  await s.sendCarousel('15550000999', { body: 'Our picks', cardType: 1, cards: [
    { image: IMG, title: 'One', body: 'first', buttons: [{ type: 'cta_url', text: 'Open', url: 'https://a.b' }] },
    { header: { video: Buffer.from('v') }, body: 'second', buttons: [{ type: 'quick_reply', id: 'b', text: 'B' }] }
  ] });
  const c = interactiveOf(last(s));
  assert.ok(!fields(c).includes(6), 'no native flow at the top');
  const carousel = sub(c, 7);
  const cards = all(carousel, 1);
  assert.equal(cards.length, 2);
  assert.deepEqual(fields(sub(cards[0], 1)), [1, 4, 5]);
  assert.deepEqual(fields(sub(cards[1], 1)), [7, 5]);
  assert.equal(buttonsOf(cards[0])[0].name, 'cta_url');
  assert.equal(sub(carousel, 2), 1);
  assert.equal(sub(carousel, 3), 1);
  await assert.rejects(s.sendCarousel('15550000999', { cards: [{ body: 'no media', buttons: [{ text: 'a', id: 'a' }] }] }), /needs an image or a video/);
  await assert.rejects(s.sendCarousel('15550000999', { cards: [] }), /at least one card/);
});

test('sendButtons sends the older buttons message with a hosted biz node', async () => {
  const s = sender();
  await s.sendButtons('15550000999', { body: 'Continue?', footer: 'f', header: { title: 'Q' },
    buttons: [{ id: 'y', text: 'Yes' }, { id: 'n', text: 'No' }] });
  const sent = last(s);
  const m = sub(sent.buf, 42);
  assert.equal(str(m, 1), 'Q');
  assert.equal(str(m, 6), 'Continue?');
  assert.equal(sub(m, 10), 2, 'TEXT header');
  const btns = all(m, 9);
  assert.deepEqual(btns.map(b => [str(b, 1), str(sub(b, 2), 1), sub(b, 3)]), [['y', 'Yes', 1], ['n', 'No', 1]]);
  assert.equal(biz(sent).attrs.host_storage, '2');
  await s.sendButtons('15550000999', { body: 'x', header: { image: IMG }, buttons: [{ id: 'a', text: 'A' }] });
  assert.equal(sub(sub(last(s).buf, 42), 10), 4, 'IMAGE header');
  await assert.rejects(s.sendButtons('15550000999', { body: 'x', buttons: [1, 2, 3, 4].map(i => ({ id: 'b' + i, text: 'B' })) }), /at most 3/);
});

test('sendTemplate fills hydratedTemplate and hydratedFourRowTemplate alike', async () => {
  const s = sender();
  await s.sendTemplate('15550000999', { body: 'Hi', footer: 'f', header: { title: 'T' }, templateId: 'tpl1', buttons: [
    { type: 'quick_reply', id: 'q', text: 'Reply' }, { type: 'url', text: 'Site', url: 'https://a.b' },
    { type: 'call', text: 'Call', phoneNumber: '15551234567' }] });
  const sent = last(s);
  const t = sub(sent.buf, 25);
  assert.deepEqual(sub(t, 2), sub(t, 4));
  assert.equal(str(t, 9), 'tpl1');
  const tpl = sub(t, 4);
  assert.equal(str(tpl, 2), 'T');
  assert.equal(str(tpl, 6), 'Hi');
  const b = all(tpl, 8);
  assert.deepEqual(b.map(x => [fields(x)[0], sub(x, 4)]), [[1, 0], [2, 1], [3, 2]]);
  assert.equal(str(sub(b[1], 2), 2), 'https://a.b');
  assert.equal(biz(sent), undefined, 'a template carries no biz node');
});

test('sendInteractiveResponse answers a flow and names it on every <enc>', async () => {
  const s = sender();
  await s.sendInteractiveResponse('15550000999', { name: 'galaxy_message', params: { id: 'r1' }, body: 'Done' });
  const sent = last(s);
  const r = sub(sent.buf, 48);
  assert.equal(str(sub(r, 1), 1), 'Done');
  assert.deepEqual([str(sub(r, 2), 1), str(sub(r, 2), 2), sub(sub(r, 2), 3)], ['galaxy_message', '{"id":"r1"}', 1]);
  assert.equal(sent.opts._mediaSubtype, 'native_flow_response');
  assert.deepEqual(sent.opts._encAttrs, { native_flow_name: 'galaxy_message' });
  await assert.rejects(s.sendInteractiveResponse('15550000999', {}), /flow name/);

  const node = DeviceManager.buildParticipantsNode(
    [{ jid: '15550000999@s.whatsapp.net', type: 'msg', ciphertext: Buffer.from('c') }],
    'native_flow_response', null, { native_flow_name: 'galaxy_message' });
  assert.deepEqual(node.content[0].content[0].attrs,
    { type: 'msg', v: '2', mediatype: 'native_flow_response', native_flow_name: 'galaxy_message' });
});

test('replies to buttons, templates, lists and flows decode to one shape', () => {
  const enc = (num, parts) => Buffer.concat([Buffer.from([(num << 3 | 2) & 0x7f | ((num << 3 | 2) > 0x7f ? 0x80 : 0)]),
    ...((num << 3 | 2) > 0x7f ? [Buffer.from([(num << 3 | 2) >> 7])] : []), Buffer.from([parts.length]), parts]);
  const s = (n, v) => { const b = Buffer.from(v); return Buffer.concat([Buffer.from([n << 3 | 2, b.length]), b]); };
  const ctxInfo = Buffer.concat([s(1, 'MSGID'), s(2, '15550000888@s.whatsapp.net')]);

  const buttons = enc(43, Buffer.concat([s(1, 'y'), s(2, 'Yes'), Buffer.from([3 << 3 | 2, ctxInfo.length]), ctxInfo]));
  assert.deepEqual(getInteractiveResponse(buttons),
    { kind: 'buttons', id: 'y', text: 'Yes', quotedId: 'MSGID', quotedParticipant: '15550000888@s.whatsapp.net' });

  const template = enc(29, Buffer.concat([s(1, 'q'), s(2, 'Reply'), Buffer.from([4 << 3, 2, 5 << 3, 1])]));
  assert.deepEqual(getInteractiveResponse(template), { kind: 'template', id: 'q', text: 'Reply', index: 2, carouselCardIndex: 1 });

  const list = enc(39, Buffer.concat([s(1, 'Large'), s(3, s(1, 'l').toString('latin1')), s(5, 'big')]));
  const listReply = getInteractiveResponse(list);
  assert.equal(listReply.kind, 'list');
  assert.equal(listReply.text, 'Large');
  assert.equal(listReply.description, 'big');

  const flow = P.encodeMessage('interactiveResponse', P.encodeInteractiveResponseMessage({ name: 'galaxy_message', params: { id: 'r9', x: 1 }, body: 'Sent' }));
  assert.deepEqual(getInteractiveResponse({ decoded: P.decodeMessageContainer(flow) }),
    { kind: 'native_flow', id: 'r9', text: 'Sent', name: 'galaxy_message', version: 1, paramsJson: '{"id":"r9","x":1}', params: { id: 'r9', x: 1 } });

  assert.equal(getInteractiveResponse({ decoded: { type: 'text', text: 'hi' } }), null);
  assert.equal(getInteractiveResponse(null), null);
  const c = Object.create(WhalibmobClient.prototype);
  assert.equal(c.getInteractiveResponse(flow).id, 'r9');
  assert.equal(wa.getInteractiveResponse, getInteractiveResponse);
});

test('a real list reply decodes its row id', () => {
  const s = (n, v) => { const b = Buffer.isBuffer(v) ? v : Buffer.from(v); return Buffer.concat([Buffer.from([n << 3 | 2, b.length]), b]); };
  const inner = Buffer.concat([s(1, 'Large'), s(3, s(1, 'l')), s(5, 'big')]);
  const msg = Buffer.concat([Buffer.from([0xba, 0x02, inner.length]), inner]);   // field 39, length-delimited
  assert.deepEqual(getInteractiveResponse(msg), { kind: 'list', id: 'l', text: 'Large', description: 'big' });
});

test('the client and the docs cover every new kind', () => {
  for (const m of ['sendInteractive', 'sendList', 'sendCarousel', 'sendButtons', 'sendTemplate', 'sendInteractiveResponse', 'getInteractiveResponse']) {
    assert.equal(typeof WhalibmobClient.prototype[m], 'function', m);
  }
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'interactive-buttons.md'), 'utf8');
  for (const word of ['sendList', 'sendCarousel', 'sendButtons', 'sendTemplate', 'sendInteractiveResponse', 'getInteractiveResponse', 'single_select', 'send_location']) {
    assert.ok(doc.includes(word), 'docs mention ' + word);
  }
});
