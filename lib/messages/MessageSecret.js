'use strict';
//
// Messages that act on another message and are encrypted under that message's
// secret: a vote on a poll, a reaction or a comment in a community announcement
// group, a response to an event, an encrypted edit.

const { Boom } = require('@hapi/boom');
const crypto = require('crypto');
const { hkdfSha256 } = require('../hkdf');

const SECRET_TYPE = {
  POLL_VOTE:       'Poll Vote',
  REACTION:        'Enc Reaction',
  COMMENT:         'Enc Comment',
  EVENT_RESPONSE:  'Event Response',
  EVENT_EDIT:      'Event Edit',
  MESSAGE_EDIT:    'Message Edit',
  POLL_EDIT:       'Poll Edit',
  POLL_ADD_OPTION: 'Poll Add Option'
};

// SecretEncryptedMessage.secretEncType → the label its key is derived under.
const SECRET_ENC_TYPE = {
  1: SECRET_TYPE.EVENT_EDIT,
  2: SECRET_TYPE.MESSAGE_EDIT,
  4: SECRET_TYPE.POLL_EDIT,
  // An added option is sealed under the same label as an edit of the poll.
  5: SECRET_TYPE.POLL_EDIT
};

const WITH_AAD = new Set([SECRET_TYPE.POLL_VOTE, SECRET_TYPE.EVENT_RESPONSE]);

function nonAd(jid) {
  const s = String(jid || '');
  const at = s.indexOf('@');
  if (at < 0) return s;
  return s.slice(0, at).split(':')[0] + s.slice(at);
}

function deriveSecretKey(opts) {
  const type = opts.type;
  if (!Object.values(SECRET_TYPE).includes(type)) {
    throw new Boom('message secret: unknown use case ' + JSON.stringify(type), { statusCode: 400 });
  }
  const secret = opts.messageSecret;
  if (!secret || secret.length !== 32) {
    throw new Boom('message secret: the target message\'s 32-byte secret is required', { statusCode: 400 });
  }
  const targetId = String(opts.targetId || '');
  if (!targetId) throw new Boom('message secret: the target message id is required', { statusCode: 400 });
  const targetSender = nonAd(opts.targetSender);
  const sender       = nonAd(opts.sender);
  if (!targetSender || targetSender.startsWith('@')) {
    throw new Boom('message secret: who sent the target message is required', { statusCode: 400 });
  }
  if (!sender || sender.startsWith('@')) {
    throw new Boom('message secret: who sent the add-on is required', { statusCode: 400 });
  }
  const info = Buffer.from(targetId + targetSender + sender + type, 'utf8');
  const key  = hkdfSha256(Buffer.from(secret), Buffer.alloc(0), info, 32);
  const aad  = WITH_AAD.has(type)
    ? Buffer.concat([Buffer.from(targetId, 'utf8'), Buffer.from([0]), Buffer.from(sender, 'utf8')])
    : null;
  return { key, aad };
}

function openGcm(key, iv, payload, aad) {
  const dec = crypto.createDecipheriv('aes-256-gcm', key, iv);
  if (aad) dec.setAAD(aad);
  dec.setAuthTag(payload.subarray(payload.length - 16));
  return Buffer.concat([dec.update(payload.subarray(0, payload.length - 16)), dec.final()]);
}

/**
 * Open a Meta AI reply. Its key comes from the secret of the message it
 * answers, by way of a key made for bots.
 */
function decryptBotMessage({ messageSecret, messageId, targetSender, sender, encPayload, encIv }) {
  const payload = Buffer.from(encPayload || []);
  const iv      = Buffer.from(encIv || []);
  if (payload.length < 16 || iv.length !== 12) {
    throw new Boom('message secret: the reply carries no usable ciphertext', { statusCode: 400 });
  }
  const from = nonAd(sender);
  const base = hkdfSha256(Buffer.from(messageSecret), Buffer.alloc(0), Buffer.from('Bot Message', 'utf8'), 32);
  const key  = hkdfSha256(base, Buffer.alloc(0), Buffer.from(messageId + nonAd(targetSender) + from, 'utf8'), 32);
  try {
    return openGcm(key, iv, payload, Buffer.from(messageId + '\0' + from, 'utf8'));
  } catch (_) {
    throw new Boom('message secret: the reply would not open', { statusCode: 400 });
  }
}

/** Open an add-on. `encPayload` ends with the 16-byte GCM tag. */
function decryptSecret(opts) {
  const { key, aad } = deriveSecretKey(opts);
  const payload = Buffer.from(opts.encPayload || []);
  const iv      = Buffer.from(opts.encIv || []);
  if (payload.length < 16 || iv.length !== 12) {
    throw new Boom('message secret: the add-on carries no usable ciphertext', { statusCode: 400 });
  }
  try {
    return openGcm(key, iv, payload, aad);
  } catch (_) {
    throw new Boom('message secret: the add-on would not open — wrong secret, ' +
      'or the wrong sender for this target', { statusCode: 400 });
  }
}

/** Seal an add-on. Returns `{ encPayload, encIv }`. */
function encryptSecret(opts) {
  const { key, aad } = deriveSecretKey(opts);
  const iv = opts.iv || crypto.randomBytes(12);
  const enc = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (aad) enc.setAAD(aad);
  const encPayload = Buffer.concat([enc.update(Buffer.from(opts.plaintext)), enc.final(), enc.getAuthTag()]);
  return { encPayload, encIv: iv };
}

/** A poll's options are named in a ballot by the SHA-256 of their text. */
function hashPollOptions(names) {
  return (names || []).map(n => crypto.createHash('sha256').update(String(n), 'utf8').digest());
}

module.exports = {
  SECRET_TYPE, SECRET_ENC_TYPE, nonAd,
  deriveSecretKey, decryptSecret, decryptBotMessage, encryptSecret, hashPollOptions
};
