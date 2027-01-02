'use strict';

function encodeVarint(n) {
  const out = [];
  let v = BigInt(n);
  while (v > 127n) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
  return Buffer.from(out);
}

function writeField(fieldNum, wireType, valueBytes) {
  const tag = (fieldNum << 3) | wireType;
  return Buffer.concat([encodeVarint(tag), valueBytes]);
}

function varint(v) { return encodeVarint(v); }
function bytes(b) { return Buffer.concat([encodeVarint(b.length), b]); }
function string(s) { return bytes(Buffer.from(s, 'utf8')); }
function bool(v) { return varint(v ? 1 : 0); }
function fixed32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); return b; }

function field(num, type, v) { return writeField(num, type, v); }
const VARINT = 0, FIXED32 = 5, LEN = 2;

function encodeVersion(major, minor, patch, q) {
  const parts = [];
  if (major !== undefined && major !== null) parts.push(field(1, VARINT, varint(major)));
  if (minor !== undefined && minor !== null) parts.push(field(2, VARINT, varint(minor)));
  if (patch !== undefined && patch !== null) parts.push(field(3, VARINT, varint(patch)));
  if (q !== undefined && q !== null) parts.push(field(4, VARINT, varint(q)));
  return Buffer.concat(parts);
}

function encodeUserAgent({ platform, version, mcc, mnc, osVersion, manufacturer, device, osBuildNumber, phoneId, releaseChannel, localeLanguage, localeCountry, deviceBoard, deviceExpId, deviceType, deviceModelType }) {
  const versionBuf = encodeVersion(...version.split('.').map(Number));
  const parts = [
    field(1, VARINT, varint(platform)),
    field(2, LEN, bytes(versionBuf)),
    field(3, LEN, string(mcc || '000')),
    field(4, LEN, string(mnc || '000'))
  ];
  if (osVersion) parts.push(field(5, LEN, string(osVersion)));
  if (manufacturer) parts.push(field(6, LEN, string(manufacturer)));
  if (device) parts.push(field(7, LEN, string(String(device).replace(/_/g, ' '))));
  if (osBuildNumber) parts.push(field(8, LEN, string(osBuildNumber)));
  if (phoneId) parts.push(field(9, LEN, string(phoneId)));
  parts.push(field(10, VARINT, varint(releaseChannel || 0)));
  parts.push(field(11, LEN, string(localeLanguage || 'en')));
  parts.push(field(12, LEN, string(localeCountry || 'US')));
  // Build.BOARD (13) — only when the profile carries one, matching the native
  // client, which sets it only if the string is non-empty.
  if (deviceBoard) parts.push(field(13, LEN, string(deviceBoard)));
  // deviceExpId (14) — the installation expid, lowercased. The native client
  // always writes it (the value may be empty), so it is sent unconditionally.
  if (deviceExpId !== undefined) parts.push(field(14, LEN, string(deviceExpId)));
  if (deviceType !== undefined) parts.push(field(15, VARINT, varint(deviceType)));
  if (deviceModelType) parts.push(field(16, LEN, string(deviceModelType)));
  return Buffer.concat(parts);
}

// dnsSource (ClientPayload field 15, message C1J4): field 15 dnsMethod (enum),
// field 16 appCached (bool). The inner message reuses the numbers 15/16 — that
// is how the native schema is laid out.
function encodeDnsSource({ dnsMethod, appCached }) {
  const parts = [field(15, VARINT, varint(dnsMethod || 0))];
  if (appCached !== undefined) parts.push(field(16, VARINT, bool(appCached)));
  return Buffer.concat(parts);
}

function encodeClientPayload({ username, passive, userAgent, pushName, sessionId, shortConnect, connectType, connectReason, dnsSource, connectAttemptCount, device, oc, lc, yearClass, memClass, trafficAnonymization, lidDbMigrated, connectionSequenceInfo, paaLink, fixedSession }) {
  // Fields 9 and 43 are fixed32 in the schema.
  const session = (num, v) => fixedSession ? field(num, FIXED32, fixed32(v)) : field(num, VARINT, varint(v));
  const uaBuf = encodeUserAgent(userAgent);
  const parts = [
    field(1, VARINT, varint(username)),
    field(3, VARINT, bool(passive)),
    field(5, LEN, bytes(uaBuf))
  ];
  if (pushName) parts.push(field(7, LEN, string(pushName)));
  if (sessionId !== undefined) parts.push(session(9, sessionId));
  if (shortConnect !== undefined) parts.push(field(10, VARINT, bool(shortConnect)));
  if (connectType !== undefined) parts.push(field(12, VARINT, varint(connectType)));
  if (connectReason !== undefined) parts.push(field(13, VARINT, varint(connectReason)));
  if (dnsSource !== undefined) parts.push(field(15, LEN, bytes(encodeDnsSource(dnsSource))));
  if (connectAttemptCount !== undefined) parts.push(field(16, VARINT, varint(connectAttemptCount)));
  if (device !== undefined) parts.push(field(18, VARINT, varint(device)));
  if (oc !== undefined) parts.push(field(23, VARINT, bool(oc)));
  if (lc !== undefined) parts.push(field(24, VARINT, varint(lc)));
  if (yearClass !== undefined) parts.push(field(36, VARINT, varint(yearClass)));
  if (memClass !== undefined) parts.push(field(37, VARINT, varint(memClass)));
  if (trafficAnonymization !== undefined) parts.push(field(40, VARINT, varint(trafficAnonymization)));
  if (lidDbMigrated !== undefined) parts.push(field(41, VARINT, bool(lidDbMigrated)));
  if (connectionSequenceInfo !== undefined) parts.push(session(43, connectionSequenceInfo));
  // paaLink (field 44, bool).
  if (paaLink !== undefined) parts.push(field(44, VARINT, bool(paaLink)));
  return Buffer.concat(parts);
}

// Our static key and the login travel in the hello only when the server's key is
// already known (Noise IK).
function encodeClientHello(ephemeralPublic, staticEncrypted, payloadEncrypted) {
  const parts = [field(1, LEN, bytes(ephemeralPublic))];
  if (staticEncrypted)  parts.push(field(2, LEN, bytes(staticEncrypted)));
  if (payloadEncrypted) parts.push(field(3, LEN, bytes(payloadEncrypted)));
  return Buffer.concat(parts);
}

function encodeClientFinish(staticEncrypted, payloadEncrypted) {
  return Buffer.concat([
    field(1, LEN, bytes(staticEncrypted)),
    field(2, LEN, bytes(payloadEncrypted))
  ]);
}

function encodeHandshakeClientHello(ephemeralPublic, staticEncrypted, payloadEncrypted) {
  const clientHello = encodeClientHello(ephemeralPublic, staticEncrypted, payloadEncrypted);
  return field(2, LEN, bytes(clientHello));
}

function encodeHandshakeClientFinish(staticEnc, payloadEnc) {
  const cf = encodeClientFinish(staticEnc, payloadEnc);
  return field(4, LEN, bytes(cf));
}

function decodeServerHello(buf) {
  let offset = 0;
  let ephemeral = null, staticEnc = null, payload = null;

  function readVarint() {
    let result = 0, shift = 0;
    while (offset < buf.length) {
      const b = buf[offset++];
      result |= (b & 0x7f) << shift;
      if (!(b & 0x80)) break;
      shift += 7;
    }
    return result;
  }

  while (offset < buf.length) {
    const tag = readVarint();
    const fieldNum = tag >> 3;
    const wireType = tag & 7;
    if (wireType === 2) {
      const len = readVarint();
      const data = buf.slice(offset, offset + len);
      offset += len;

      if (fieldNum === 3) {
        let inner = 0;
        function readInnerVarint() {
          let r = 0, s = 0;
          while (inner < data.length) {
            const b = data[inner++];
            r |= (b & 0x7f) << s;
            if (!(b & 0x80)) break;
            s += 7;
          }
          return r;
        }
        while (inner < data.length) {
          const t = readInnerVarint();
          const fn = t >> 3;
          const wt = t & 7;
          if (wt === 2) {
            const l = readInnerVarint();
            const d = data.slice(inner, inner + l);
            inner += l;
            if (fn === 1) ephemeral = d;
            else if (fn === 2) staticEnc = d;
            else if (fn === 3) payload = d;
          }
        }
      }
    } else if (wireType === 0) {
      readVarint();
    }
  }
  return { ephemeral, staticEnc, payload };
}

module.exports = { encodeClientPayload, encodeHandshakeClientHello, encodeHandshakeClientFinish, decodeServerHello, encodeVersion };
