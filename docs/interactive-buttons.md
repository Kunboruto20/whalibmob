# Interactive messages: buttons, lists, carousels

Messages people tap instead of type:

- **buttons**: link, call, copy, quick reply, list menu, send location;
- **list menus**: one button that opens sections of rows;
- **carousels**: cards side by side, each with an image or video;
- the **older buttons, list and template messages**;
- **answers to flows**;
- **reading the choice** someone made.

Everything works the same on a **mobile-registered** number and a **linked
web/companion** session. A WhatsApp message is encoded the same way on both, so
the same call delivers the buttons either way.

| What | Method |
|------|--------|
| A card with buttons (up to 10 quick replies, or up to 3 others) | [`sendInteractive`](#buttons-sendinteractive) |
| A list menu | [`sendList`](#list-menus-sendlist) |
| Cards side by side | [`sendCarousel`](#carousels-sendcarousel) |
| The older reply-buttons message | [`sendButtons`](#older-buttons-message-sendbuttons) |
| A template with reply, link and call buttons | [`sendTemplate`](#templates-sendtemplate) |
| Answer a flow | [`sendInteractiveResponse`](#answering-a-flow-sendinteractiveresponse) |
| What did they tap? | [`getInteractiveResponse`](#reading-the-choice-getinteractiveresponse) |

## Works on both mobile API and web API

Every method here goes through whalibmob's normal message pipeline, exactly like
`sendText`. It does **not** matter how the session came to exist:

| Session type | How you got it | Works? |
|--------------|----------------|--------|
| **Mobile API** | registered a number over SMS / voice / `wa_old` | ✅ yes |
| **Web / companion API** | linked by QR, pairing code or passkey | ✅ yes |

The message is Signal-encrypted and sent to **every device** of the recipient
(phone, web and any linked companion), just like a normal text message. The
only extra is a `<biz>` node on the stanza, which clients need to draw the
buttons. whalibmob adds it for you.

> **Deliverability / risk.** Sending interactive messages is something only
> official and Business-API clients normally do. WhatsApp can flag an account
> that sends them. Use a warmed, trusted account, send to people who expect the
> message, and never blast strangers, which is the quickest route to a ban.
> `quick_reply` and `cta_url` are the most widely rendered. Some clients do not
> draw the more unusual flows.

## Buttons: `sendInteractive`

```js
const { WhalibmobClient } = require('whalibmob');
const client = new WhalibmobClient();
await client.connect();

await client.sendInteractive('40712345678', {
  body:   'Check this out!',
  footer: 'whalibmob',
  header: { title: 'Offer', image: './banner.jpg' },   // optional
  buttons: [
    { type: 'cta_url',  text: 'Open site', url: 'https://example.com' },
    { type: 'cta_call', text: 'Call us',   phoneNumber: '15551234567' },
    { type: 'cta_copy', text: 'Copy code', code: 'PROMO2026' }
  ]
});
```

Up to **10 quick replies**:

```js
await client.sendInteractive('40712345678', {
  body: 'How was your order?',
  buttons: [
    { type: 'quick_reply', id: 'good', text: '👍 Good' },
    { type: 'quick_reply', id: 'ok',   text: '😐 OK' },
    { type: 'quick_reply', id: 'bad',  text: '👎 Bad' }
  ]
});
```

### Button types

| Button | Typed form | Short form | When tapped |
|--------|-----------|------------|-------------|
| Quick reply | `{ type: 'quick_reply', id, text }` | `{ text, id }` | sends the text back as a reply |
| Link | `{ type: 'cta_url', text, url, merchantUrl? }` | `{ text, url }` | opens the URL |
| Call | `{ type: 'cta_call', text, phoneNumber }` | `{ text, phone }` | dials the number |
| Copy | `{ type: 'cta_copy', text, code }` | `{ text, copy }` | copies the code |
| List menu | `{ type: 'single_select', title, sections }` | `{ title, sections }` | opens a menu of rows (see [list menus](#list-menus-sendlist)) |
| Send location | `{ type: 'send_location', text? }` | none | asks the user to share their location |
| Any other flow | `{ name, params }` or `{ name, buttonParamsJson }` | none | sent untouched |

**How many buttons:**
- **Quick replies alone:** up to **10**.
- **Any other buttons:** up to **3**.
- **Over the limit:** the call is refused with an error.
- **Mixing quick replies with other buttons:** the message is still sent, but
  some clients do not draw it. Keep them separate.

`send_location` and list menus are drawn by the phone apps. WhatsApp Web asks
the user to open their phone.

### Header

The header sits on top of the card. It takes a title and a subtitle, plus at
most **one** media item:

| Field | Meaning |
|-------|---------|
| `title` / `subtitle` | bold text above the body |
| `image` | path, Buffer, or URL/base64 |
| `video` | path or Buffer |
| `document` + `mimetype` (+ `fileName`) | a file, e.g. a PDF |
| `location` | `{ latitude, longitude, name?, address? }` |
| `thumbnail` | a JPEG shown when there is no media |

```js
await client.sendInteractive('40712345678', {
  body: 'Your invoice is ready',
  header: { document: './invoice.pdf', mimetype: 'application/pdf', fileName: 'invoice.pdf' },
  buttons: [{ type: 'cta_url', text: 'Pay online', url: 'https://example.com/pay' }]
});
```

The flat options from earlier versions still work: `image`, `title` and
`subtitle` at the top level.

### Options

| Option | Meaning |
|--------|---------|
| `body` / `text` | main text of the card |
| `footer` | small grey text under the buttons |
| `header` | title, subtitle and one image / video / document / location |
| `buttons` | see [button types](#button-types) |
| `messageParamsJson` | raw parameters of the flow, for custom flows |
| `contextInfo` | quote / mention info, like any message |

## List menus: `sendList`

One button opens a menu of sections and rows. The user picks one row, and you
get its `id` back.

```js
await client.sendList('40712345678', {
  title:      'Pizza Place',
  body:       'What would you like?',
  footer:     'Delivery in 30 min',
  buttonText: 'See the menu',
  sections: [
    { title: 'Pizza', rows: [
      { id: 'margherita', title: 'Margherita', description: 'Tomato, mozzarella' },
      { id: 'diavola',    title: 'Diavola',    description: 'Spicy salami' }
    ] },
    { title: 'Drinks', highlightLabel: 'New', rows: [
      { id: 'cola', title: 'Cola' }
    ] }
  ]
});
```

**How it is sent:**
- **By default** it goes out as a modern list menu (a `single_select` button).
- **With `legacy: true`** it goes out as the older `listMessage` instead. The
  phone apps draw that one only as a message from a business, so the recipient
  also sees a "this business uses a secure service from Meta" notice.

**Each row** needs an `id` and a `title`. `description` and `header` are
optional.

## Carousels: `sendCarousel`

Cards side by side that the user swipes through. Each card needs an **image or
video** on top, and has its own text and buttons.

```js
await client.sendCarousel('40712345678', {
  body: 'Our picks this week',
  cards: [
    { image: './shoes.jpg', title: 'Runner', body: '€79', buttons: [
      { type: 'cta_url', text: 'Buy', url: 'https://example.com/runner' }
    ] },
    { image: './boots.jpg', title: 'Hiker', body: '€99', buttons: [
      { type: 'cta_url', text: 'Buy', url: 'https://example.com/hiker' }
    ] }
  ]
});
```

| Option | Meaning |
|--------|---------|
| `body` / `footer` | text above / below the cards |
| `cards` | 1 to 10 cards |
| `cards[].image` / `cards[].video` | the media on top (one is required) |
| `cards[].header` | the full header form, if you need more than an image or video |
| `cards[].title` / `body` / `footer` | the card's text |
| `cards[].buttons` | the card's buttons, same rules as `sendInteractive` |
| `cardType` | `1` horizontal cards, `2` album images |

## Older buttons message: `sendButtons`

Up to 3 reply buttons, under an optional title or one image, video, document or
location. The phone apps draw this older message only as coming from a
business, so the recipient sees the "secure service from Meta" notice.
`sendInteractive` with quick replies is the modern way to do the same thing.

```js
await client.sendButtons('40712345678', {
  body:    'Confirm your booking for 18:00?',
  footer:  'Reply below',
  header:  { title: 'Booking' },
  buttons: [{ id: 'yes', text: 'Confirm' }, { id: 'no', text: 'Cancel' }]
});
```

## Templates: `sendTemplate`

Up to 3 buttons, under a title or media header. Each button can be a quick
reply, a link or a call.

```js
await client.sendTemplate('40712345678', {
  body:   'Your order has shipped',
  footer: 'Thank you',
  header: { title: 'Order #1042' },
  buttons: [
    { type: 'url',         text: 'Track',   url: 'https://example.com/track/1042' },
    { type: 'call',        text: 'Support', phoneNumber: '15551234567' },
    { type: 'quick_reply', text: 'Thanks!', id: 'thanks' }
  ]
});
```

## Answering a flow: `sendInteractiveResponse`

This is what the app sends when a user submits a flow, such as a form or a
booking. Use it when your bot is the one answering a flow someone sent it.

```js
await client.sendInteractiveResponse('40712345678', {
  name:   'galaxy_message',          // the flow's name
  params: { id: 'slot_18', date: '2026-12-20' },
  body:   'Booked for 18:00'         // text shown in the bubble
});
```

`params` is sent as JSON. To pass the string yourself, use `paramsJson`
instead. whalibmob also puts the flow name on the stanza, so the receiver can
match the answer to its flow.

## Reading the choice: `getInteractiveResponse`

When someone taps a button, picks a row or submits a flow, a normal `message`
event arrives. `getInteractiveResponse` reads it and gives back one simple
shape, or `null` when the message is not a reply.

```js
const { getInteractiveResponse } = require('whalibmob');

client.on('message', (msg) => {
  const choice = getInteractiveResponse(msg);   // or client.getInteractiveResponse(msg)
  if (!choice) return;

  if (choice.id === 'margherita') {
    client.sendText(msg.chat, 'One Margherita coming up 🍕');
  }
});
```

| Field | Meaning |
|-------|---------|
| `kind` | `'template'` (quick replies of `sendInteractive` and carousel cards, template buttons), `'native_flow'` (list menus of `sendList`, `single_select` buttons, flows), `'list'` (`sendList({ legacy: true })`), `'buttons'` (`sendButtons`) |
| `id` | the id of the button or row you set |
| `text` | the label shown, or the row title |
| `index` | template: position of the button |
| `carouselCardIndex` | template: which carousel card |
| `description` | list: the row description |
| `name` / `params` / `paramsJson` / `version` | native_flow: the flow and what was submitted |
| `quotedId` / `quotedParticipant` | the message that was answered |

The same reply is also on the event itself as
`msg.decoded.type === 'interactiveResponse'`, with the same fields.

## CLI

```
/button <jid> <body> | <Label>=<target> | <Label2> | ...
```

Each button is `Label=target`, separated by `|`:

| Target form | Button |
|-------------|--------|
| `https://site.com` | link button |
| `call:15551234567` | call button |
| `copy:CODE123` | copy button |
| *(no `=target`)* | quick reply |

Example:

```
/button 40712345678 Check our offer! | Open=https://example.com | Call=call:15551234567 | Yes
```

## How it works

| Method | Message field | `<biz>` node |
|--------|---------------|--------------|
| `sendInteractive`, `sendList`, `sendCarousel` | `interactiveMessage` (45) | `<interactive type="native_flow" v="1"><native_flow v="9" name="mixed"/></interactive>` |
| `sendList({ legacy: true })` | `listMessage` (36) | `<list type="product_list" v="2"/>` + `<quality_control source_type="third_party"/>`, marked as a hosted business |
| `sendButtons` | `buttonsMessage` (42) | the native-flow node, marked as a hosted business |
| `sendTemplate` | `templateMessage` (25), both `hydratedTemplate` and `hydratedFourRowTemplate` | none |
| `sendInteractiveResponse` | `interactiveResponseMessage` (48) | none; every `<enc>` carries `native_flow_name` |

**Why the `<biz>` node matters:** without it, the server accepts the message but
clients do not draw the buttons. `name="mixed"` is accepted for every button set.
