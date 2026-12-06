"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasOpenLegacySession = exports.pickOpenLegacySession = exports.entryRegistrationId = exports.legacySkippedKeyLimit = exports.isLegacySessionRecord = void 0;
/** libsignal marks a live session with `closed === -1`. */
const OPEN = -1;
const isLegacySessionRecord = (value) => typeof value === 'object' && value !== null && !ArrayBuffer.isView(value) && '_sessions' in value;
exports.isLegacySessionRecord = isLegacySessionRecord;
const legacySkippedKeyLimit = (record) => {
    const limit = record.skippedMessageKeyLimit;
    return limit !== undefined && Number.isInteger(limit) && limit >= 0 && limit <= 0xffff_ffff ? limit : undefined;
};
exports.legacySkippedKeyLimit = legacySkippedKeyLimit;
/** The entry's own id, or the record's for a pre-v1 shape. */
const entryRegistrationId = (entry, record) => (typeof entry?.registrationId === 'number' ? entry.registrationId : record.registrationId);
exports.entryRegistrationId = entryRegistrationId;
const isUsableEntry = (entry, record) => !!entry && typeof (0, exports.entryRegistrationId)(entry, record) === 'number' && !!entry.currentRatchet;
/**
 * The live session state, or undefined when every state is closed (or the
 * record is empty). Mirrors libsignal's `getOpenSession()`.
 */
const pickOpenLegacySession = (record) => {
    for (const entry of Object.values(record._sessions || {})) {
        if (isUsableEntry(entry, record) && entry.indexInfo?.closed === OPEN) {
            return entry;
        }
    }
    return undefined;
};
exports.pickOpenLegacySession = pickOpenLegacySession;
const hasOpenLegacySession = (record) => !!(0, exports.pickOpenLegacySession)(record);
exports.hasOpenLegacySession = hasOpenLegacySession;
