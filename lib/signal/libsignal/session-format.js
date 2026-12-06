"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasOpenSession = exports.toStoredSession = exports.toTypedRecord = exports.fromTypedRecord = exports.pickOpenLegacySession = exports.legacySkippedKeyLimit = exports.isLegacySessionRecord = exports.hasOpenLegacySession = exports.entryRegistrationId = void 0;
const baileys_core_1 = require("../core/index.cjs");
const legacy_session_js_1 = require("./legacy-session.js");
const legacy_session_codec_js_1 = require("./legacy-session-codec.js");
var legacy_session_js_2 = require("./legacy-session.js");
Object.defineProperty(exports, "entryRegistrationId", { enumerable: true, get: function () { return legacy_session_js_2.entryRegistrationId; } });
Object.defineProperty(exports, "hasOpenLegacySession", { enumerable: true, get: function () { return legacy_session_js_2.hasOpenLegacySession; } });
Object.defineProperty(exports, "isLegacySessionRecord", { enumerable: true, get: function () { return legacy_session_js_2.isLegacySessionRecord; } });
Object.defineProperty(exports, "legacySkippedKeyLimit", { enumerable: true, get: function () { return legacy_session_js_2.legacySkippedKeyLimit; } });
Object.defineProperty(exports, "pickOpenLegacySession", { enumerable: true, get: function () { return legacy_session_js_2.pickOpenLegacySession; } });
var legacy_session_codec_js_2 = require("./legacy-session-codec.js");
Object.defineProperty(exports, "fromTypedRecord", { enumerable: true, get: function () { return legacy_session_codec_js_2.fromTypedRecord; } });
Object.defineProperty(exports, "toTypedRecord", { enumerable: true, get: function () { return legacy_session_codec_js_2.toTypedRecord; } });
/** A core legacy projection as the JSON row 6.x reads, keeping the backlog limit. */
const toStoredSession = ({ record, skippedKeyLimit }) => {
    const stored = (0, legacy_session_codec_js_1.fromTypedRecord)(record);
    if (skippedKeyLimit !== undefined)
        stored.skippedMessageKeyLimit = skippedKeyLimit;
    return stored;
};
exports.toStoredSession = toStoredSession;
/** Does a stored row, in either format, hold a session that can send? */
const hasOpenSession = (stored) => {
    if (!stored)
        return false;
    if ((0, legacy_session_js_1.isLegacySessionRecord)(stored))
        return (0, legacy_session_js_1.hasOpenLegacySession)(stored);
    try {
        const record = baileys_core_1.SessionRecord.deserialize(stored);
        try {
            return record.haveOpenSession();
        }
        finally {
            record.free();
        }
    }
    catch {
        return false;
    }
};
exports.hasOpenSession = hasOpenSession;
