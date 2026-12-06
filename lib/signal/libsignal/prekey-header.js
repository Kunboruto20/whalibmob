"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readPreKeyHeader = void 0;
const PRE_KEY_ID = 1;
const SIGNED_PRE_KEY_ID = 6;
const readPreKeyHeader = (message) => {
    const header = {};
    // Byte 0 is the version tuple; the protobuf follows.
    let offset = 1;
    const varint = () => {
        let value = 0;
        let shift = 0;
        for (;;) {
            if (offset >= message.length || shift > 35)
                throw new RangeError('truncated varint');
            const byte = message[offset++];
            value += (byte & 0x7f) * 2 ** shift;
            if (byte < 0x80)
                return value;
            shift += 7;
        }
    };
    try {
        while (offset < message.length) {
            const tag = varint();
            const field = Math.floor(tag / 8);
            switch (tag & 7) {
                case 0: {
                    const value = varint();
                    if (field === PRE_KEY_ID)
                        header.preKeyId = value >>> 0;
                    else if (field === SIGNED_PRE_KEY_ID)
                        header.signedPreKeyId = value >>> 0;
                    break;
                }
                case 1:
                    offset += 8;
                    break;
                case 2: {
                    // Read the length before adding: `offset += varint()` would
                    // add it to the offset from before the length prefix.
                    const length = varint();
                    offset += length;
                    break;
                }
                case 5:
                    offset += 4;
                    break;
                default:
                    return header;
            }
        }
    }
    catch {
        // A truncated tail leaves whatever was read before it.
    }
    return header;
};
exports.readPreKeyHeader = readPreKeyHeader;
