'use strict';

// The Message kinds beyond the everyday ones: business messages with buttons,
// products and orders, sticker packs, invitations, call logs. And the names of
// those that are handed over as their bytes.

// Field number in Message → name, for a kind that has no shape of its own.
const OTHER_KINDS = {
  10: 'call', 11: 'chat', 16: 'sendPayment', 22: 'requestPayment', 23: 'declinePaymentRequest',
  24: 'cancelPaymentRequest', 41: 'invoice', 44: 'paymentInvite', 47: 'stickerSyncRmr', 70: 'messageHistoryBundle',
  72: 'broadcastCall', 80: 'placeholder', 85: 'eventCoverImage', 87: 'statusMention', 90: 'pollOptionImage',
  92: 'groupStatusMention', 95: 'statusAddYours', 97: 'richResponse', 98: 'statusNotification', 99: 'limitSharing',
  100: 'botTask', 101: 'question', 102: 'messageHistoryNotice', 105: 'statusQuestionAnswer', 106: 'questionReply',
  107: 'questionResponse', 109: 'statusQuoted', 110: 'statusStickerInteraction', 116: 'newsletterAdminProfile',
  120: 'conditionalReveal', 121: 'pollAddOption', 123: 'groupRootKeyShare', 124: 'paymentReminder', 125: 'splitPayment',
  126: 'newsletterAdminProfileStatus', 127: 'rootSecretDistribute', 128: 'splitPaymentUpdate', 129: 'music',
  130: 'statusLinkPreview', 131: 'botPlatformRegistration', 132: 'newsletterScheduled', 133: 'acp2Setting',
  136: 'requestLocation', 137: 'botGroupParticipant', 138: 'requestLocationUpdate', 139: 'vpcRequest',
  141: 'paymentDetails', 142: 'audioStickerPack', 143: 'upiQrImage'
};

const CALL_OUTCOME = ['connected', 'missed', 'failed', 'rejected', 'accepted_elsewhere', 'ongoing',
  'silenced_by_dnd', 'silenced_unknown_caller'];

/**
 * @param {object} f  the Message's fields
 * @param {object} h  { fields, str, num, message, key } — the decoder's helpers;
 *                    `message(fieldNumber, bytes)` reads content that has the
 *                    shape of that Message field
 * @returns {object|null}
 */
function decodeKind(f, h) {
  const { str, num } = h;
  const sub  = b => (Buffer.isBuffer(b) ? h.fields(b) : {});
  const list = v => [].concat(v === undefined ? [] : v).filter(Buffer.isBuffer);
  const json = s => { try { return JSON.parse(s); } catch (_) { return undefined; } };
  // The media a header may hold: [field in the header, field in Message].
  const media = (m, pairs) => {
    for (const [own, field] of pairs) if (Buffer.isBuffer(m[own])) return h.message(field, m[own]);
    return null;
  };

  const interactive = buf => {
    const m = h.fields(buf), head = sub(m[1]), flow = sub(m[6]), carousel = sub(m[7]);
    const out = {
      type: 'interactive', title: str(head[1]), subtitle: str(head[2]),
      text: str(sub(m[2])[1]), footer: str(sub(m[3])[1]),
      media: media(head, [[3, 7], [4, 3], [7, 9], [8, 5], [9, 30]]),
      buttons: list(flow[1]).map(b => {
        const n = h.fields(b), paramsJson = str(n[2]);
        return { name: str(n[1]), paramsJson, params: json(paramsJson) };
      })
    };
    if (Buffer.isBuffer(m[7])) out.cards = list(carousel[1]).map(interactive);
    return out;
  };

  const template = buf => {
    const m = h.fields(buf);
    if (Buffer.isBuffer(m[5])) return interactive(m[5]);
    const t = sub(m[4] || m[2]);
    return {
      type: 'template', title: str(t[2]), text: str(t[6]), footer: str(t[7]), templateId: str(m[9]) || str(t[9]),
      media: media(t, [[1, 7], [3, 3], [4, 9], [5, 5]]),
      buttons: list(t[8]).map(b => {
        const n = h.fields(b), index = num(n[4]);
        if (n[2]) { const u = sub(n[2]); return { type: 'url', index, text: str(u[1]), url: str(u[2]) }; }
        if (n[3]) { const c = sub(n[3]); return { type: 'call', index, text: str(c[1]), phoneNumber: str(c[2]) }; }
        const q = sub(n[1]);
        return { type: 'quick_reply', index, text: str(q[1]), id: str(q[2]) };
      })
    };
  };

  const KINDS = {
    42: b => {
      const m = h.fields(b);
      return {
        type: 'buttons', title: str(m[1]), text: str(m[6]), footer: str(m[7]), media: media(m, [[2, 7], [3, 3], [4, 9], [5, 5]]),
        buttons: list(m[9]).map(x => { const n = h.fields(x); return { id: str(n[1]), text: str(sub(n[2])[1]) }; })
      };
    },
    36: b => {
      const m = h.fields(b);
      return {
        type: 'list', title: str(m[1]), text: str(m[2]), buttonText: str(m[3]), footer: str(m[7]),
        sections: list(m[5]).map(s => {
          const n = h.fields(s);
          return { title: str(n[1]), rows: list(n[2]).map(r => {
            const x = h.fields(r); return { id: str(x[3]), title: str(x[1]), description: str(x[2]) };
          }) };
        })
      };
    },
    25: template,
    14: b => { const m = h.fields(b); return m[9] ? template(m[9]) : { type: 'template', title: '', text: str(m[2]), footer: '', templateId: '', media: null, buttons: [] }; },
    45: interactive,
    30: b => {
      const m = h.fields(b), p = sub(m[1]);
      return {
        type: 'product', productId: str(p[2]), title: str(p[3]), description: str(p[4]), currency: str(p[5]),
        priceAmount1000: num(p[6]), salePriceAmount1000: num(p[12]), retailerId: str(p[7]), url: str(p[8]),
        businessOwnerJid: str(m[2]), text: str(m[5]), footer: str(m[6]),
        media: Buffer.isBuffer(p[1]) ? h.message(3, p[1]) : null
      };
    },
    38: b => {
      const m = h.fields(b);
      return {
        type: 'order', orderId: str(m[1]), itemCount: num(m[3]),
        status: { 1: 'inquiry', 2: 'accepted', 3: 'declined' }[num(m[4])] || null,
        text: str(m[6]), title: str(m[7]), sellerJid: str(m[8]), token: str(m[9]),
        totalAmount1000: num(m[10]), currency: str(m[11]), jpegThumbnail: m[2] || null
      };
    },
    86: b => {
      const m = h.fields(b);
      return {
        type: 'stickerPack', stickerPackId: str(m[1]), name: str(m[2]), publisher: str(m[3]), caption: str(m[10]),
        description: str(m[12]), fileLength: num(m[5]), fileSha256: m[6] || null, fileEncSha256: m[7] || null,
        mediaKey: m[8] || null, directPath: str(m[9]), trayIconFileName: str(m[14]),
        stickers: list(m[4]).map(s => {
          const n = h.fields(s);
          return { fileName: str(n[1]), isAnimated: !!n[2], emojis: list(n[3]).map(str), isLottie: !!n[5], mimetype: str(n[6]) };
        })
      };
    },
    88: b => {
      const m = h.fields(b);
      return { type: 'pollResult', question: str(m[1]),
        votes: list(m[2]).map(v => { const n = h.fields(v); return { option: str(n[1]), count: num(n[2]) }; }) };
    },
    77: b => { const m = h.fields(b); return { type: 'comment', comment: h.message(0, m[1]), targetKey: h.key(m[2]) }; },
    69: b => {
      const m = h.fields(b);
      return {
        type: 'callLog', isVideo: !!m[1], outcome: CALL_OUTCOME[num(m[2])] || null, durationSecs: num(m[3]),
        participants: list(m[5]).map(p => { const n = h.fields(p); return { jid: str(n[1]), outcome: CALL_OUTCOME[num(n[2])] || null }; })
      };
    },
    78: b => {
      const m = h.fields(b);
      return { type: 'newsletterInvite', role: 'admin', newsletterJid: str(m[1]), newsletterName: str(m[2]),
        caption: str(m[4]), inviteExpiration: num(m[5]), jpegThumbnail: m[3] || null };
    },
    113: b => {
      const m = h.fields(b);
      return { type: 'newsletterInvite', role: 'follower', newsletterJid: str(m[1]), newsletterName: str(m[2]),
        caption: str(m[4]), inviteExpiration: 0, jpegThumbnail: m[3] || null };
    },
    122: b => {
      const m = h.fields(b);
      return { type: 'eventInvite', eventId: str(m[2]), name: str(m[3]), startTime: num(m[5]), endTime: num(m[8]),
        caption: str(m[6]), isCanceled: !!m[7], joinLink: str(m[9]), locationName: str(m[11]), jpegThumbnail: m[4] || null };
    },
    61: b => {
      const m = h.fields(b);
      return { type: 'scheduledCall', scheduledTimestampMs: num(m[1]), isVideo: num(m[2]) === 2, title: str(m[3]) };
    },
    65: b => { const m = h.fields(b); return { type: 'scheduledCallEdit', targetKey: h.key(m[1]), canceled: num(m[2]) === 1 }; },
    54: () => ({ type: 'requestPhoneNumber' }),
    135: b => h.message(3, b),
    140: b => h.message(9, b)
  };
  KINDS[115] = KINDS[88];

  for (const [field, read] of Object.entries(KINDS)) {
    if (Buffer.isBuffer(f[field])) return read(f[field]);
  }
  return null;
}

/** The name of whatever else is in the Message, or null. */
function otherKind(f) {
  for (const [field, name] of Object.entries(OTHER_KINDS)) if (f[field] !== undefined) return name;
  return null;
}

module.exports = { decodeKind, otherKind, OTHER_KINDS };
