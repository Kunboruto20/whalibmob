'use strict';

// WAM — the stats channel WhatsApp Web reports on.

const { WEB_EVENTS, WEB_GLOBALS, FLAG_BYTE, FLAG_GLOBAL,
        FLAG_EVENT, FLAG_FIELD, FLAG_EXTENDED } = require('./constants');
const { encodeWAM }  = require('./encode');
const { BinaryInfo } = require('./BinaryInfo');

module.exports = {
  WEB_EVENTS, WEB_GLOBALS,
  FLAG_BYTE, FLAG_GLOBAL, FLAG_EVENT, FLAG_FIELD, FLAG_EXTENDED,
  encodeWAM, BinaryInfo
};
