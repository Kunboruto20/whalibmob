'use strict';

// Every error this library raises itself is a Boom
// (https://hapi.dev/module/boom) rather than a bare Error.

const { Boom } = require('@hapi/boom');

// The status a server gave, when it is one Boom accepts (an integer from 400 to
// 599); otherwise the fallback. Server codes arrive as strings, numbers, or not
// at all, and Boom throws on anything below 400.
function statusFrom(code, fallback = 502) {
  const n = typeof code === 'string' && code.trim() !== '' ? Number(code) : code;
  return Number.isInteger(n) && n >= 400 && n <= 599 ? n : fallback;
}

module.exports = { Boom, statusFrom };
