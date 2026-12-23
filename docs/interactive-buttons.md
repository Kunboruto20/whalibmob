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

| What | Node API | `wa` CLI |
|------|----------|----------|
| A card with buttons (up to 10 quick replies, or up to 3 others) | [`sendInteractive`](#buttons-sendinteractive) | `/button` |
| A list menu | [`sendList`](#list-menus-sendlist) | `/list` |
| Cards side by side | [`sendCarousel`](#carousels-sendcarousel) | `/carousel` |
| The older reply-buttons message | [`sendButtons`](#older-buttons-message-sendbuttons) | `/legacybuttons` |
| A template with reply, link and call buttons | [`sendTemplate`](#templates-sendtemplate) | `/template` |
| Answer a flow | [`sendInteractiveResponse`](#answering-a-flow-sendinteractiveresponse) | `/flowreply` |
| What did they tap? | [`getInteractiveResponse`](#reading-the-choice-getinteractiveresponse) | printed by the shell |

Every section below shows the Node API first and then the same thing from the
`wa` shell. How the shell commands are written is explained in
[CLI: how the commands are written](#cli-how-the-commands-are-written).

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

From the CLI:

```
wa> /button 40712345678 Check this out! | --footer whalibmob | --title Offer | --image ./banner.jpg | Open site=https://example.com | Call us=call:15551234567 | Copy code=copy:PROMO2026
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

From the CLI:

```
wa> /button 40712345678 How was your order? | 👍 Good=good | 😐 OK=ok | 👎 Bad=bad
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
| `image` | path or Buffer |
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

From the CLI (the type of the file is taken from its extension):

```
wa> /button 40712345678 Your invoice is ready | --doc ./invoice.pdf invoice.pdf | Pay online=https://example.com/pay
wa> /button 40712345678 We are here | --location 44.4268 26.1025 Bucharest | Share yours=location:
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
| `title` / `subtitle` / `image` | the same as in `header` |
| `contextInfo` | quote / mention info, like any message |
| `id` / `additionalNodes` | your own message id; [extra stanza nodes](messaging.md#extra-stanza-nodes-additionalnodes) |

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

From the CLI: `# Section` starts a section, `id=Title ~ description` is a row,
and `# Drinks ~ New` adds a highlight label to the section.

```
wa> /list 40712345678 What would you like? | --title Pizza Place | --footer Delivery in 30 min | --button See the menu | # Pizza | margherita=Margherita ~ Tomato, mozzarella | diavola=Diavola ~ Spicy salami | # Drinks ~ New | cola=Cola
```

Add `--legacy` to send the older `listMessage`.

**How it is sent:**
- **By default** it goes out as a modern list menu (a `single_select` button).
- **With `legacy: true`** it goes out as the older `listMessage` instead. The
  phone apps draw that one only as a message from a business, so the recipient
  also sees a "this business uses a secure service from Meta" notice.

**Each row** needs an `id` and a `title`. `description` and `header` are
optional. With `legacy: true` a row's `header` and a section's `highlightLabel`
are not sent.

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

From the CLI: `--card <file>` starts a card, and the `--title`, `--body`,
`--footer` and buttons after it belong to that card. A `.mp4`, `.mov`, `.webm`,
`.mkv`, `.3gp` or `.m4v` file is sent as a video, anything else as an image.

```
wa> /carousel 40712345678 Our picks this week | --card ./shoes.jpg | --title Runner | --body €79 | Buy=https://example.com/runner | --card ./boots.jpg | --title Hiker | --body €99 | Buy=https://example.com/hiker
```

| Option | Meaning |
|--------|---------|
| `body` / `footer` | text above / below the cards |
| `cards` | 1 to 10 cards |
| `cards[].image` / `cards[].video` | the media on top (one is required) |
| `cards[].header` | the full header form, if you need more than an image or video |
| `cards[].title` / `body` / `footer` | the card's text |
| `cards[].buttons` | the card's buttons, at least one, same rules as `sendInteractive` |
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

From the CLI (each button is `Label=id`, or just `Label`):

```
wa> /legacybuttons 40712345678 Confirm your booking for 18:00? | --title Booking | --footer Reply below | Confirm=yes | Cancel=no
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

From the CLI (`Label=https://…` is a link, `Label=call:<number>` a call,
anything else a quick reply; `--id` sets the template id):

```
wa> /template 40712345678 Your order has shipped | --title Order #1042 | --footer Thank you | Track=https://example.com/track/1042 | Support=call:15551234567 | Thanks!=thanks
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

From the CLI: the flow name, then the params as JSON, then the text.

```
wa> /flowreply 40712345678 galaxy_message | {"id": "slot_18", "date": "2026-12-20"} | Booked for 18:00
```

`params` is sent as JSON. To pass the string yourself, use `paramsJson`
instead. `version` sets the flow's version (default `1`). whalibmob also puts the flow name on the stanza, so the receiver can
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
`msg.decoded.type === 'interactiveResponse'`, with the same fields except
`quotedId` and `quotedParticipant`, which are `stanzaId` and `participant` in
`msg.decoded.contextInfo`.

In the `wa` shell (and in `wa listen`) a reply is printed with what was tapped:

```
  from                  40712345678@s.whatsapp.net
  id                    3EB0C1A2B3C4D5E6F7A8
  type                  flow reply  flow: single_select
  choice                (id: margherita)
  params                {"id":"margherita"}
  answers               3EB0A1B2C3D4E5F6A7B8
```

## CLI: how the commands are written

Every interactive command in the `wa` shell is written the same way:

- the parts are separated by `|`;
- the **first part is the text** of the message;
- a part that starts with **`--` is an option**, for example `--footer whalibmob`;
- **any other part is a button** (or, in `/list`, a section or a row).

Type a command alone, with no arguments, to see its options and an example.

| Command | Sends | Node API |
|---------|-------|----------|
| `/button <jid> <text> \| …` | a card with buttons (`/card` also works) | `sendInteractive` |
| `/list <jid> <text> \| …` | a list menu | `sendList` |
| `/carousel <jid> <text> \| …` | cards side by side | `sendCarousel` |
| `/legacybuttons <jid> <text> \| …` | the older buttons message | `sendButtons` |
| `/template <jid> <text> \| …` | a template | `sendTemplate` |
| `/flowreply <jid> <flow name> \| <params JSON> \| <text>` | the answer to a flow | `sendInteractiveResponse` |

### Buttons (`/button` and each `/carousel` card)

| Part | Button |
|------|--------|
| `Label=https://site.com` | link |
| `Label=call:15551234567` | call |
| `Label=copy:CODE123` | copy |
| `Label=location:` | send location |
| `Label` or `Label=<id>` | quick reply (the id is the label when it is not given) |

There can be up to **10 quick replies**, or up to **3** buttons of the other kinds.

### Options

| Option | Commands | Meaning |
|--------|----------|---------|
| `--footer <text>` | all but `/flowreply` | small grey text under the message (in `/carousel`, after a `--card` it is the card's footer) |
| `--title <text>` | `/button`, `/list`, `/legacybuttons`, `/template`, a `/carousel` card | bold title |
| `--subtitle <text>` | `/button` | subtitle under the title |
| `--image <file>` / `--video <file>` | `/button`, `/legacybuttons`, `/template` | media header |
| `--doc <file> [name]` | `/button`, `/legacybuttons`, `/template` | a document header; its type comes from the extension |
| `--location <lat> <lon> [name]` | `/button`, `/legacybuttons`, `/template` | a location header |
| `--button <label>` | `/list` | the label of the button that opens the menu (default `Select`) |
| `--legacy` | `/list` | send the older `listMessage` |
| `--card <file>` | `/carousel` | start a card with this image or video |
| `--body <text>` | a `/carousel` card | the card's text |
| `--id <templateId>` | `/template` | the template id |

A header takes only one of `--image`, `--video`, `--doc` or `--location`.

### Examples

```
wa> /button 40712345678 Check our offer! | Open=https://example.com | Call=call:15551234567 | Yes
wa> /button 40712345678 Pick a size | S | M | L | XL
wa> /list 40712345678 Pick a size | --button Sizes | s=Small | m=Medium | l=Large ~ the big one
wa> /carousel 40712345678 New in | --card ./a.jpg | --title Red | Buy=https://example.com/red | --card ./b.mp4 | --title Blue | Buy=https://example.com/blue
wa> /legacybuttons 40712345678 Continue? | Yes=y | No=n
wa> /template 40712345678 Hi! | Site=https://example.com | Call us=call:15551234567
wa> /flowreply 40712345678 my_flow | {"ok": true} | Done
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
