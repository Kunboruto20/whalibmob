"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.equalBytes = exports.view = void 0;
/** A plain Uint8Array over the same memory, so no Buffer leaks out of the API. */
const view = (bytes) => bytes.constructor === Uint8Array ? bytes : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
exports.view = view;
const equalBytes = (a, b) => {
    if (!a || !b || a.length !== b.length)
        return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i])
            return false;
    }
    return true;
};
exports.equalBytes = equalBytes;
