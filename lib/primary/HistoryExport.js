'use strict';
// The chat history a primary hands a newly linked companion, in the form the
// official phone hands it: a HistorySync, deflated, announced by a
// HistorySyncNotification inside a ProtocolMessage.
const { Boom } = require('@hapi/boom');
const zlib = require('node:zlib');
const { Writer } = require('protobufjs/minimal');

// A deflated HistorySync up to this size rides inside the notification; a
// larger one is uploaded as an md-msg-hist blob and only pointed to.
const INLINE_MAX = 64 * 1024;
const ON_DEMAND = 6;                   // HistorySyncType of older messages asked for
const HISTORY_SYNC_NOTIFICATION = 5;   // ProtocolMessage.type
const REVOKE = 1;                      // WebMessageInfo.messageStubType

const VARINT = 0, LEN = 2;
const tag = (field, wire) => field * 8 + wire;
const has = v => v !== undefined && v !== null;
const isUint = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

function failure(code, detail) {
    const full = 'PRIMARY_HISTORY_EXPORT_' + code;
    const error = new Boom(detail ? full + ': ' + detail : full);
    error.code = full;
    return error;
}
function requireValue(ok, code, detail) { if (!ok) throw failure(code, detail); }

// syncType, chunkOrder and progress are written even when 0: the live bootstrap
// carries all three, and Web gets no default to guess at.
function checkChunk(syncType, chunkOrder, progress) {
    requireValue(isUint(syncType, 0x7fffffff) && isUint(chunkOrder, 0xffffffff) && isUint(progress, 100), 'OPTIONS_INVALID');
}

// Every list of records belongs to one of the chats. One that does not would
// be skipped by the export and still counted by recordsAfter.
function checkRecords(snapshot) {
    const chats = new Set(snapshot.chats.map(c => c.id));
    for (const id of Object.keys(snapshot.records)) {
        requireValue(chats.has(id), 'SNAPSHOT_INVALID', 'records for ' + id + ', which is not one of the chats');
    }
}

// tokenOf: (chat) => the trusted-contact token held for it, or null.
function buildHistorySync(snapshot, { syncType = 0, chunkOrder = 0, progress = 100, nctSalt = null, tokenOf = null } = {}) {
    checkChunk(syncType, chunkOrder, progress);
    checkRecords(snapshot);
    const w = Writer.create();
    w.uint32(tag(1, VARINT)).int32(syncType);
    for (const { chat, messages } of conversations(snapshot)) {
        w.uint32(tag(2, LEN)).fork();                                    // conversations
        conversation(w, chat, messages, { token: tokenOf ? tokenOf(chat) : null });
        w.ldelim();
    }
    w.uint32(tag(5, VARINT)).uint32(chunkOrder);
    w.uint32(tag(6, VARINT)).uint32(progress);
    for (const p of snapshot.pushNames) {
        w.uint32(tag(7, LEN)).fork()                                     // pushnames
            .uint32(tag(1, LEN)).string(p.id)
            .uint32(tag(2, LEN)).string(p.pushname)
            .ldelim();
    }
    // From every chat that knows both its jids, whether or not it went over
    // as a conversation: a mapping is true without one. A contact with a chat
    // under each jid would give the same pair twice; it goes over once.
    const pairs = new Set();
    for (const chat of snapshot.chats) {
        if (!chat.pnJid || !chat.lidJid) continue;
        const pair = JSON.stringify([chat.pnJid, chat.lidJid]);
        if (pairs.has(pair)) continue;
        pairs.add(pair);
        w.uint32(tag(15, LEN)).fork()                                    // phoneNumberToLidMappings
            .uint32(tag(1, LEN)).string(chat.pnJid)
            .uint32(tag(2, LEN)).string(chat.lidJid)
            .ldelim();
    }
    // The salt a linked device makes its cstokens from is the phone's.
    if (nctSalt) w.uint32(tag(19, LEN)).bytes(nctSalt);
    return zlib.deflateSync(w.finish());
}

// The messages of one chat before the oldest a companion says it has, the
// latest `count` of them. Each keeps the order number it has in the whole chat.
// type 1: nothing is left before these; 2: more is.
function buildOlderMessages(snapshot, { chatJid, oldestId, oldestFromMe, oldestTsMs, count }) {
    checkRecords(snapshot);
    const names = c => c.id === chatJid || c.pnJid === chatJid || c.lidJid === chatJid;
    const group = people(snapshot).find(g => g.chats.some(names));
    const { chat, messages } = !group ? { chat: { id: chatJid }, messages: [] }
        : group.chats.length === 1 ? { chat: group.chats[0], messages: exported(group.chats[0].id, snapshot.records[group.chats[0].id] || []) }
        : merged(group, snapshot.records);
    let end = messages.findIndex(m => m.r.id === oldestId && m.r.fromMe === !!oldestFromMe);
    // Not one of ours: placed by its time, which some companions give in seconds.
    const oldest = oldestTsMs < 1e11 ? oldestTsMs : oldestTsMs / 1000;
    if (end < 0 && oldest > 0) end = messages.findIndex(m => m.r.ts >= oldest);
    if (end < 0) end = messages.length;
    const first = Math.max(0, end - count), older = messages.slice(first, end);
    const w = Writer.create();
    w.uint32(tag(1, VARINT)).int32(ON_DEMAND);
    w.uint32(tag(2, LEN)).fork();
    conversation(w, chat, older, { before: first, transfer: first > 0 ? 2 : 1 });
    w.ldelim();
    w.uint32(tag(5, VARINT)).uint32(0);
    w.uint32(tag(6, VARINT)).uint32(100);
    if (chat.pnJid && chat.lidJid) {
        w.uint32(tag(15, LEN)).fork().uint32(tag(1, LEN)).string(chat.pnJid).uint32(tag(2, LEN)).string(chat.lidJid).ldelim();
    }
    return { bytes: zlib.deflateSync(w.finish()), records: older.length, oldest: older.length ? older[0].r.ts : 0 };
}

// One message as WebMessageInfo, under the key it was asked for with.
function messageInfo(key, r) {
    const w = Writer.create();
    webMessageInfo(w, key.remoteJid, { ...r, participant: r.participant || key.participant }, true);
    return Buffer.from(w.finish());
}

// The conversations that go over, each with the records it carries, in
// snapshot order. A person's tied chats go over as one (see people); every
// other chat goes over exactly as the snapshot has it.
function conversations(snapshot) {
    const out = [];
    for (const group of people(snapshot)) {
        const alone = group.chats.length === 1 ? group.chats[0] : null;
        const { chat, messages } = alone ? { chat: alone, messages: exported(alone.id, snapshot.records[alone.id] || []) } : merged(group, snapshot.records);
        // Nothing to show and no time to place it at: Web would list an
        // empty chat from 1970.
        if (!messages.length && !(chat.conversationTimestamp > 0)) continue;
        out.push({ chat, messages });
    }
    return out;
}

const isPn  = jid => typeof jid === 'string' && jid.endsWith('@s.whatsapp.net');
const isLid = jid => typeof jid === 'string' && jid.endsWith('@lid');

// The snapshot's chats, a person's together.
function people(snapshot) {
    const namedBy = new Map();
    for (const c of snapshot.chats) if (isPn(c.id) && isLid(c.lidJid) && !namedBy.has(c.lidJid)) namedBy.set(c.lidJid, c.id);
    const groups = [], byNumber = new Map();
    for (const chat of snapshot.chats) {
        const number = isPn(chat.id) ? chat.id : isLid(chat.id) ? (isPn(chat.pnJid) ? chat.pnJid : namedBy.get(chat.id)) : undefined;
        let group = number ? byNumber.get(number) : undefined;
        if (!group) {
            groups.push(group = { key: number || chat.id, chats: [] });
            if (number) byNumber.set(number, group);
        }
        group.chats.push(chat);
    }
    return groups;
}

// One conversation for a person's chats: under the phone number, with both
// jids.
function merged({ key, chats }, records) {
    const main = chats.find(c => c.id === key);
    const ordered = main ? [main, ...chats.filter(c => c !== main)] : chats;
    const chat = { id: key, pnJid: key };
    const lidJid = ordered.map(c => c.lidJid).find(isLid) || ordered.map(c => c.id).find(isLid);
    if (lidJid) chat.lidJid = lidJid;
    const name = ordered.map(c => c.name).find(has);
    if (has(name)) chat.name = name;
    let cts = 0, unread, ephemeral;
    const setAt = e => (e.setAt > 0 ? e.setAt : -1);
    for (const c of ordered) {
        if (c.conversationTimestamp > cts) cts = c.conversationTimestamp;
        if (has(c.unreadCount)) unread = (unread || 0) + c.unreadCount;
        if (c.ephemeral && (!ephemeral || setAt(c.ephemeral) > setAt(ephemeral))) ephemeral = c.ephemeral;
    }
    if (cts > 0) chat.conversationTimestamp = cts;
    if (has(unread)) chat.unreadCount = unread;
    if (ephemeral) chat.ephemeral = ephemeral;
    for (const c of chats) for (const r of records[c.id] || []) checkContent(c.id, r);
    return { chat, messages: exported(key, resolve(chats.map(c => records[c.id] || []))) };
}

// A person's records, one per message id, in time order.
const hides = r => (!has(r.tombstone) ? 0 : r.tombstone === 'revoked' ? 1 : 2);
const editedAt = r => (has(r.tombstone) || !(r.edited > 0) ? 0 : r.edited);
function wins(r, other) {
    if (hides(r) !== hides(other)) return hides(r) > hides(other);
    if (editedAt(r) !== editedAt(other)) return editedAt(r) > editedAt(other);
    return r.seq > other.seq;
}
function resolve(lists) {
    const kept = new Map();
    for (const list of lists) {
        for (const r of list) {
            const other = kept.get(r.id);
            if (!other || wins(r, other)) kept.set(r.id, r);
        }
    }
    // A Map keeps each id where it first came; sort is stable.
    return [...kept.values()].sort((a, b) => a.ts - b.ts);
}

// What buildHistorySync carries, counted: the chats that go over and their
// records, revoke stubs included, the records it leaves out not.
function exportedCounts(snapshot) {
    checkRecords(snapshot);
    let chats = 0, records = 0;
    for (const { messages } of conversations(snapshot)) { chats++; records += messages.length; }
    return { chats, records };
}

// Whether a record goes over at all: with its content, or as a revoke stub.
const goesOver = r => r.tombstone === 'revoked' || !has(r.tombstone);

// What each record goes over as: its content, or the revoke stub.
function checkContent(chatId, r) {
    if (!has(r.tombstone)) requireValue(Buffer.isBuffer(r.raw), 'SNAPSHOT_INVALID', 'record ' + r.id + ' in ' + chatId + ' has neither content nor a tombstone');
}
function exported(chatId, records) {
    const out = [];
    for (const r of records) {
        checkContent(chatId, r);
        if (goesOver(r)) out.push({ r, content: r.tombstone !== 'revoked' });
    }
    return out;
}

function conversation(w, chat, messages, { token = null, before = 0, transfer = 0 } = {}) {
    w.uint32(tag(1, LEN)).string(chat.id);                               // ID
    // Newest first, as the phone sends them: Web reverses the list and takes
    // the last one's msgOrderID as the oldest it holds. msgOrderID counts up
    // from the oldest.
    for (let i = messages.length - 1; i >= 0; i--) {
        const { r, content } = messages[i];
        w.uint32(tag(2, LEN)).fork();                                    // messages: HistorySyncMsg
        w.uint32(tag(1, LEN)).fork();                                    //   message: WebMessageInfo
        webMessageInfo(w, chat.id, r, content);
        w.ldelim();
        w.uint32(tag(2, VARINT)).uint64(before + i + 1);                 //   msgOrderID, 1..n from the oldest
        w.ldelim();
    }
    if (has(chat.unreadCount)) w.uint32(tag(6, VARINT)).uint32(chat.unreadCount);
    // The disappearing-messages timer. Without it Web shows the chat as not
    // disappearing and sends from it without one. setAt is in seconds, the
    // ts of the message that set it.
    const eph = chat.ephemeral;
    if (eph && eph.seconds > 0) {
        w.uint32(tag(9, VARINT)).uint32(eph.seconds);                    // ephemeralExpiration
        if (eph.setAt > 0) w.uint32(tag(10, VARINT)).int64(eph.setAt);   // ephemeralSettingTimestamp
    }
    if (transfer) w.uint32(tag(11, VARINT)).int32(transfer);             // endOfHistoryTransferType
    if (chat.conversationTimestamp > 0) w.uint32(tag(12, VARINT)).uint64(chat.conversationTimestamp);
    if (has(chat.name)) w.uint32(tag(13, LEN)).string(chat.name);
    // The contact's token for us and when we last gave them ours, so that a
    // companion does not write to a known contact as to a stranger.
    if (token && token.token) {
        w.uint32(tag(21, LEN)).bytes(token.token);                       // tcToken
        w.uint32(tag(22, VARINT)).uint64(token.timestamp);               // tcTokenTimestamp
    }
    if (token && token.senderTimestamp > 0) w.uint32(tag(28, VARINT)).uint64(token.senderTimestamp);
    if (has(chat.pnJid)) w.uint32(tag(39, LEN)).string(chat.pnJid);
    if (has(chat.lidJid)) w.uint32(tag(42, LEN)).string(chat.lidJid);
    // Web on an account moved to LIDs drops a 1:1 chat that comes under a
    // number without the lid it is kept under ("Migrated account not sending
    // accountLid for a PN chat"), with every message in it.
    if (isPn(chat.id) && isLid(chat.lidJid)) w.uint32(tag(49, LEN)).string(chat.lidJid); // accountLid
}

function webMessageInfo(w, chatId, r, content) {
    w.uint32(tag(1, LEN)).fork();                                        // key: MessageKey
    w.uint32(tag(1, LEN)).string(chatId);                                //   remoteJID
    w.uint32(tag(2, VARINT)).bool(r.fromMe === true);                    //   fromMe
    w.uint32(tag(3, LEN)).string(r.id);                                  //   ID
    if (has(r.participant)) w.uint32(tag(4, LEN)).string(r.participant); //   participant
    w.ldelim();
    // The Message bytes exactly as they were stored; a stub has none.
    if (content) w.uint32(tag(2, LEN)).bytes(r.raw);                     // message
    w.uint32(tag(3, VARINT)).uint64(r.ts);                               // messageTimestamp, seconds
    if (has(r.status)) w.uint32(tag(4, VARINT)).int32(r.status);         // status
    // A group sender is in the key and here too, exactly as stored: a lid
    // stays a lid.
    if (has(r.participant)) w.uint32(tag(5, LEN)).string(r.participant); // participant
    if (has(r.pushName)) w.uint32(tag(19, LEN)).string(r.pushName);      // pushName
    if (!content) w.uint32(tag(24, VARINT)).int32(REVOKE);               // messageStubType
    // A message sent with a timer keeps it on Web, counted from when it came.
    if (content && r.expiration > 0) {
        w.uint32(tag(32, VARINT)).uint64(r.ts);                          // ephemeralStartTimestamp
        w.uint32(tag(33, VARINT)).uint32(r.expiration);                  // ephemeralDuration, seconds
    }
}

function validBlob(b) {
    return !!b && typeof b === 'object' && Buffer.isBuffer(b.fileSha256) && Buffer.isBuffer(b.mediaKey)
        && Buffer.isBuffer(b.fileEncSha256) && Number.isSafeInteger(b.fileLength) && b.fileLength >= 0
        && typeof b.directPath === 'string' && b.directPath.length > 0;
}

// payload is { inline: Buffer } — the deflated HistorySync itself — or
// { blob: { directPath, mediaKey, fileSha256, fileEncSha256, fileLength } }
// for one uploaded as md-msg-hist. Returns the Message bytes to send.
function buildNotification(payload, { syncType = 0, chunkOrder = 0, progress = 100, requestId = null, oldest = 0 } = {}) {
    checkChunk(syncType, chunkOrder, progress);
    const inline = payload ? payload.inline : undefined, blob = payload ? payload.blob : undefined;
    // Decided once, and only by whether inline is a Buffer. Any other inline
    // is not an absent one: protobufjs would read a string as base64 and send it.
    const isInline = Buffer.isBuffer(inline);
    requireValue(isInline ? !has(blob) : !has(inline) && validBlob(blob), 'PAYLOAD_INVALID');
    if (isInline) requireValue(inline.length <= INLINE_MAX, 'INLINE_TOO_LARGE');
    // initialHistBootstrapInlinePayload is the initial bootstrap's alone: Web
    // takes any other chunk from a blob, and waits for one that never comes.
    if (isInline) requireValue(syncType === 0, 'INLINE_NOT_INITIAL');

    const w = Writer.create();
    w.uint32(tag(12, LEN)).fork();                                       // Message.protocolMessage
    w.uint32(tag(2, VARINT)).int32(HISTORY_SYNC_NOTIFICATION);           //   type
    w.uint32(tag(6, LEN)).fork();                                        //   historySyncNotification
    if (!isInline) {
        w.uint32(tag(1, LEN)).bytes(blob.fileSha256);                    //     fileSHA256
        w.uint32(tag(2, VARINT)).uint64(blob.fileLength);                //     fileLength
        w.uint32(tag(3, LEN)).bytes(blob.mediaKey);                      //     mediaKey
        w.uint32(tag(4, LEN)).bytes(blob.fileEncSha256);                 //     fileEncSHA256
        w.uint32(tag(5, LEN)).string(blob.directPath);                   //     directPath
    }
    w.uint32(tag(6, VARINT)).int32(syncType);                            //     syncType
    w.uint32(tag(7, VARINT)).uint32(chunkOrder);                         //     chunkOrder
    w.uint32(tag(9, VARINT)).uint32(progress);                           //     progress
    if (oldest > 0) w.uint32(tag(10, VARINT)).int64(oldest);             //     oldestMsgInChunkTimestampSec
    if (isInline) w.uint32(tag(11, LEN)).bytes(inline);                  //     initialHistBootstrapInlinePayload
    if (requestId) w.uint32(tag(12, LEN)).string(requestId);             //     peerDataRequestSessionID
    w.ldelim();
    w.ldelim();
    return Buffer.from(w.finish());
}

// The part of a snapshot that changed after cutoff, as a RECENT chunk carries
// it: records whose seq is past cutoff.seq, the chats they belong to, and the
// push names of those chats and their senders.
function recordsAfter(snapshot, cutoff) {
    // A cutoff that is not a seq would select nothing without a word.
    requireValue(cutoff && Number.isSafeInteger(cutoff.seq) && cutoff.seq >= 0, 'CUTOFF_INVALID');
    checkRecords(snapshot);
    const taken = new Map();
    for (const group of people(snapshot)) {
        const lists = group.chats.map(c => snapshot.records[c.id] || []);
        const kept = group.chats.length > 1 ? new Set(resolve(lists)) : null;
        const after = lists.map(list => list.filter(r => r.seq > cutoff.seq && (!kept || kept.has(r))));
        if (!after.some(list => list.some(goesOver))) continue;
        group.chats.forEach((c, i) => taken.set(c, after[i]));
    }
    const chats = [], records = {}, named = new Set();
    let count = 0;
    for (const chat of snapshot.chats) {
        const list = taken.get(chat);
        if (!list) continue;
        chats.push(chat);
        records[chat.id] = list;
        count += list.length;
        for (const id of [chat.id, chat.pnJid, chat.lidJid]) if (has(id)) named.add(id);
        for (const r of list) if (has(r.participant)) named.add(r.participant);
    }
    return { ...snapshot, chats, records, pushNames: snapshot.pushNames.filter(p => named.has(p.id)),
        counts: { ...snapshot.counts, chats: chats.length, records: count } };
}

module.exports = { INLINE_MAX, buildHistorySync, buildOlderMessages, messageInfo, buildNotification, recordsAfter, exportedCounts };
