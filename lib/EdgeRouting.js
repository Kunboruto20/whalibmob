'use strict';

// The route WhatsApp hands out: a blob to show at the start of the next
// connection, ahead of everything else, so that it ends up where the account is.

const MAGIC = Buffer.from([0x45, 0x44, 0x00, 0x01]);   // "ED", 0, 1
const MAX_BYTES = 256;

/** Keep the route in the session. True when it is a new one. */
function keepRoutingInfo(store, bytes) {
  if (!store || !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_BYTES) return false;
  const text = bytes.toString('base64');
  if (store.routingInfo === text) return false;
  store.routingInfo = text;
  return true;
}

/** What goes out before the handshake; empty when no route was given. */
function edgeHeader(store) {
  const info = store && store.routingInfo ? Buffer.from(String(store.routingInfo), 'base64') : null;
  if (!info || !info.length || info.length > MAX_BYTES) return Buffer.alloc(0);
  const length = Buffer.alloc(3);
  length.writeUIntBE(info.length, 0, 3);
  return Buffer.concat([MAGIC, length, info]);
}

module.exports = { keepRoutingInfo, edgeHeader, MAX_BYTES };
