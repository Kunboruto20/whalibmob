"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseAddress = exports.addressToString = exports.createAddress = void 0;
const errors_js_1 = require("./errors.js");
const createAddress = (name, deviceId) => {
    if (!name || name.includes('.')) {
        throw new errors_js_1.SignalError('PROTOCOL_ERROR', `invalid address name: ${JSON.stringify(name)}`);
    }
    if (!Number.isInteger(deviceId) || deviceId < 0 || deviceId > 0xffff_ffff) {
        throw new errors_js_1.SignalError('PROTOCOL_ERROR', `invalid device id: ${deviceId}`);
    }
    return { name, deviceId };
};
exports.createAddress = createAddress;
/** `name.deviceId`, the id stores key session and identity rows by. */
const addressToString = ({ name, deviceId }) => `${name}.${deviceId}`;
exports.addressToString = addressToString;
/** The inverse of {@link addressToString}. */
const parseAddress = (encoded) => {
    const dot = encoded.lastIndexOf('.');
    const device = encoded.slice(dot + 1);
    if (dot <= 0 || !/^\d+$/.test(device)) {
        throw new errors_js_1.SignalError('PROTOCOL_ERROR', `invalid address: ${JSON.stringify(encoded)}`);
    }
    return (0, exports.createAddress)(encoded.slice(0, dot), Number(device));
};
exports.parseAddress = parseAddress;
