'use strict';

// Which collection, index and api version each kind of change is filed under.

// muteEndTimestampMs: when the mute ends, -1 for a mute with no end, 0 to unmute.
function mutePatch(jid, muteEndTimestampMs) {
  return {
    name:  'regular_high',
    index: ['mute', jid],
    apiVersion: 2,
    action: {
      muteAction: {
        muted: !!muteEndTimestampMs,
        muteEndTimestamp: muteEndTimestampMs || undefined
      }
    }
  };
}

// Up to which message an archive or a read reaches: everything there is now.
function messageRange() {
  return { lastMessageTimestamp: Math.floor(Date.now() / 1000) };
}

// Archiving a chat unpins it too, in the same patch.
function archivePatch(jid, archived) {
  const archive = {
    index: ['archive', jid],
    apiVersion: 3,
    action: { archiveChatAction: { archived: !!archived, messageRange: messageRange() } }
  };
  return { name: 'regular_low', mutations: archived ? [archive, pinPatch(jid, false)] : [archive] };
}

function markReadPatch(jid, read) {
  return {
    name:  'regular_low',
    index: ['markChatAsRead', jid],
    apiVersion: 3,
    action: { markChatAsReadAction: { read: !!read, messageRange: messageRange() } }
  };
}

function pinPatch(jid, pinned) {
  return {
    name:  'regular_low',
    index: ['pin_v1', jid],
    apiVersion: 5,
    action: { pinAction: { pinned: !!pinned } }
  };
}

// The salt cstokens are made from, given by the phone to its linked devices.
function nctSaltPatch(salt) {
  return {
    name:  'regular_high',
    index: ['nct_salt_sync'],
    apiVersion: 1,
    action: { nctSaltSyncAction: { salt } }
  };
}

// A star is per message, so the index carries the message it belongs to as well
// as the chat — otherwise starring a second message would unstar the first.
// sender: who sent it, in a group, when it is not one of ours.
function starPatch(jid, msgId, fromMe, starred, sender) {
  return {
    name:  'regular_high',
    index: ['star', jid, msgId, fromMe ? '1' : '0', !fromMe && sender ? sender : '0'],
    apiVersion: 2,
    action: { starAction: { starred: !!starred } }
  };
}

function pushNamePatch(name) {
  return {
    name:  'critical_block',
    index: ['setting_pushName'],
    apiVersion: 1,
    action: { pushNameSetting: { name } }
  };
}

function contactPatch(jid, contact) {
  return {
    name:  'critical_unblock_low',
    index: ['contact', jid],
    apiVersion: 2,
    action: { contactAction: contact || {} },
    // No contact means forget this one, which is a removal rather than an
    // empty value.
    operation: contact ? 0 : 1
  };
}

// Labels live in their own collection. A label is created, renamed, recoloured
// or deleted by its id; a chat or one message is then tagged with it.
function labelEditPatch(labelId, name, color, deleted) {
  return {
    name:  'regular',
    index: ['label_edit', String(labelId)],
    apiVersion: 3,
    action: { labelEditAction: { name: name || '', color: color || 0, deleted: !!deleted } }
  };
}

function labelChatPatch(jid, labelId, labeled) {
  return {
    name:  'regular',
    index: ['label_jid', String(labelId), jid],
    apiVersion: 3,
    action: { labelAssociationAction: { labeled: !!labeled } }
  };
}

function labelMessagePatch(jid, labelId, msgId, labeled) {
  return {
    name:  'regular',
    index: ['label_message', String(labelId), jid, msgId, '0', '0'],
    apiVersion: 3,
    action: { labelAssociationAction: { labeled: !!labeled } }
  };
}

// A broadcast list of the phone: who is on it and its name; without them it is gone.
function broadcastListPatch(jid, list) {
  return {
    name:  'regular',
    index: ['business_broadcast_list', jid],
    apiVersion: 7,
    action: { broadcastListAction: list || { deleted: true, participants: [], name: '' } },
    operation: list ? 0 : 1
  };
}

// Delete one message on this account's devices only; nobody else's copy moves.
function deleteMessageForMePatch(jid, msgId, fromMe, messageTimestamp, deleteMedia, sender) {
  return {
    name:  'regular_high',
    index: ['deleteMessageForMe', jid, msgId, fromMe ? '1' : '0', !fromMe && sender ? sender : '0'],
    apiVersion: 3,
    action: { deleteMessageForMeAction: {
      deleteMedia: !!deleteMedia, messageTimestamp: messageTimestamp || undefined
    } }
  };
}

// The index tells you what a decoded mutation was about. The first element is
// the kind; what follows depends on it.
function describeIndex(index) {
  if (!Array.isArray(index) || !index.length) return null;
  const [kind, jid, msgId, fromMe] = index;
  switch (kind) {
    case 'mute':            return { kind: 'mute',     jid };
    case 'archive':         return { kind: 'archive',  jid };
    case 'markChatAsRead':  return { kind: 'markRead', jid };
    case 'pin_v1':          return { kind: 'pin',      jid };
    case 'star':            return { kind: 'star',     jid, msgId, fromMe: fromMe === '1' };
    case 'contact':         return { kind: 'contact',  jid };
    case 'setting_pushName':return { kind: 'pushName' };
    case 'clearChat':       return { kind: 'clear',    jid };
    case 'deleteChat':      return { kind: 'delete',   jid };
    // The label's id comes first in a label index, then what it is put on.
    case 'label_edit':      return { kind: 'labelEdit',    labelId: jid };
    case 'label_jid':       return { kind: 'labelChat',    labelId: jid, jid: msgId };
    case 'label_message':   return { kind: 'labelMessage', labelId: jid, jid: msgId, msgId: fromMe };
    case 'deleteMessageForMe':
      return { kind: 'deleteForMe', jid, msgId, fromMe: fromMe === '1' };
    case 'userStatusMute':  return { kind: 'statusMute', jid };
    case 'setting_unarchiveChats': return { kind: 'unarchiveChats' };
    // Account-wide, no jid: the salt the cstoken fallback is derived from.
    case 'nct_salt_sync':   return { kind: 'nct_salt_sync' };
    default:                return { kind, jid };
  }
}

module.exports = {
  mutePatch, archivePatch, markReadPatch, pinPatch, nctSaltPatch, starPatch,
  pushNamePatch, contactPatch, labelEditPatch, labelChatPatch, labelMessagePatch,
  broadcastListPatch, deleteMessageForMePatch, describeIndex
};
