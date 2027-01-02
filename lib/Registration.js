'use strict';
//registration tool//
const { Boom } = require('@hapi/boom');
const { statusFrom } = require('./errors');
const crypto = require('crypto');
const https  = require('https');
const tls    = require('tls');
const zlib   = require('zlib');
const fs     = require('fs');
const os     = require('os');
const path   = require('path');
const curveJs = require('./curve');
const { v4: uuidv4 } = require('uuid');
const { getDeviceConfig } = require('./DeviceConfig');
const AndroidApk  = require('./AndroidApk');
const attestation = require('./Attestation');
const { pushClientFor } = require('./PushClient');
const Steps = require('./RegistrationSteps');
const { keepRoutingInfo } = require('./EdgeRouting');
const { dbg: _whaDbg, warn: _whaWarn } = require('./logger');

// Request envelope
// The server reads the platform only from the User-Agent; an unknown one is
// refused with {"param":"platform","reason":"bad_param"}.
function _uaPlatformName(device) {
  if (device.os === 'android') return device.business ? 'SMBA' : 'Android';
  return device.business ? 'SMB iOS' : 'iOS';
}

// iOS User-Agent device token: the marketing name with spaces turned into
// underscores (the native client sends "Device/iPhone_16_Pro_Max", never with
// spaces). A profile may pin an explicit uaModel.
function iosUaModel(device) {
  const raw = (device && (device.uaModel || device.model)) || 'iPhone';
  return String(raw).trim().replace(/\s+/g, '_');
}

// The x-fb-friendly-name the Tigon stack stamps per endpoint. The three core
// registration calls share one; the pre-number funnel log carries its own.
function iosFriendlyName(path) {
  if (path === '/pre_pn_client_log') return 'registration_pre_pn_fetch';
  return 'registration_session_fetch';
}

// The Android app keeps letters, digits and , . _ - ( ) in the User-Agent and
// writes "_" for anything else: "Pixel 9 Pro" goes out as "Pixel_9_Pro".
function _androidUaToken(value) {
  return String(value == null ? '' : value).replace(/[^,.\w\-()]/g, '_');
}

// The headers of one request, in the order the platform writes them. Android
// has the length and the host before Connection; iOS is left as it was.
function requestHeaders(device, base, length, host, authHeader) {
  if (device.os !== 'android') {
    const out = Object.assign({}, base, { 'Content-Length': length });
    // Attestation header, only when available.
    if (authHeader) out['Authorization'] = authHeader;
    return out;
  }
  const out = {};
  for (const name of Object.keys(base)) {
    if (name === 'Connection') { out['Content-Length'] = length; out['Host'] = host; }
    out[name] = base[name];
    if (name === 'WaMsysRequest' && authHeader) out['Authorization'] = authHeader;
  }
  return out;
}

function registrationHeaders(device, waVersion, opts) {
  if (device.os === 'android') {
    // Same headers and order as the native POST. request_token is an UPPERCASE UUID.
    return {
      'User-Agent':      `WhatsApp/${waVersion} ${_uaPlatformName(device)}/${_androidUaToken(device.osVersion)} Device/${_androidUaToken(device.manufacturer)}-${_androidUaToken(device.modelId)}`,
      'WaMsysRequest':   '1',
      // Fresh per request.
      'request_token':   uuidv4().toUpperCase(),
      'Content-Type':    'application/x-www-form-urlencoded',
      'Connection':      'Keep-Alive',
      'Accept-Encoding': 'gzip'
    };
  }
  // iOS reaches v.whatsapp.net through the Tigon/MNS stack, which stamps a fixed
  // set of x-fb-* headers on every registration request. Matches a real-device
  // capture: priority, client-ip/server-cluster hints, the friendly name, the
  // analytics tags (product = the WhatsApp iOS app id) and the retry flag.
  const friendlyName = (opts && opts.friendlyName) || 'registration_session_fetch';
  return {
    'User-Agent':                  `WhatsApp/${waVersion} ${_uaPlatformName(device)}/${device.osVersion} Device/${iosUaModel(device)}`,
    'Content-Type':                'application/x-www-form-urlencoded',
    'priority':                    'u=3, i',
    'x-fb-client-ip':              'True',
    'x-fb-friendly-name':          friendlyName,
    'x-fb-request-analytics-tags': '{"network_tags":{"product":"306069495113","request_category":"api","purpose":"none","retry_attempt":"0"}}',
    'x-fb-server-cluster':         'True',
    'x-tigon-is-retry':            'False',
    'x-fb-conn-uuid-client':       crypto.randomBytes(16).toString('hex'),
    'x-fb-http-engine':            'Tigon/MNS/TCP'
  };
}

// ---------- SOCKS4 / SOCKS5 / Tor support ----------
// Lives in ./socks (shared by all transports); re-exported below for old importers.
const {
  parseSocksProxy, socksProxyUrl, socksConnect, proxyAgent
} = require('./socks');

async function httpPostViaSocks(path, body, waVersion, proxyUrl, authHeader, device, query) {
  const dHost = 'v.whatsapp.net';
  const dPort = 443;

  // socksConnect has a 20s handshake timeout, so a silent proxy cannot hang us.
  const rawSocket = await socksConnect(proxyUrl, dHost, dPort);

  const tlsSocket = tls.connect({
    socket:             rawSocket,
    host:               dHost,
    servername:         dHost,
    rejectUnauthorized: true
  });

  await new Promise((res, rej) => {
    tlsSocket.once('secureConnect', res);
    tlsSocket.once('error', rej);
  });

  const from     = device || getDeviceConfig();
  const headers  = requestHeaders(from,
    registrationHeaders(from, waVersion, { friendlyName: iosFriendlyName(path) }),
    Buffer.byteLength(body), dHost, authHeader);
  // Like the native client, params go both as the URL query and encrypted in ENC.
  const target   = query ? `/v2${path}?${query}` : `/v2${path}`;
  const reqLines = [
    `POST ${target} HTTP/1.1`,
    ...(headers.Host ? [] : [`Host: ${dHost}`]),
    ...Object.keys(headers).map(k => `${k}: ${headers[k]}`)
  ];
  // Keep-Alive comes from registrationHeaders; the socket is destroyed after the read.
  reqLines.push('', body);
  const req = reqLines.join('\r\n');

  tlsSocket.write(req);

  const { status, headers: resHeaders, body: bodyBuf } = await readHttpResponse(tlsSocket, path);
  const bodyStr = decodeBody(bodyBuf, resHeaders).toString('utf8');

  if (status !== 200) throw new Boom(`HTTP ${status} ${path}: ${bodyStr}`, { statusCode: statusFrom(status) });
  try { return JSON.parse(bodyStr); } catch (_) { return { raw: bodyStr }; }
}

// A response ends at its declared length (Content-Length or the last chunk),
// not when the socket closes: WhatsApp keeps the connection open. end/close
// remain a fallback for replies with no declared length.
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

function readHttpResponse(socket, label, timeoutMs) {
  return new Promise((resolve, reject) => {
    let raw    = Buffer.alloc(0);
    let done   = false;

    const timer = setTimeout(() => {
      settle(reject, new Boom('SOCKS proxy timed out reading ' + label, { statusCode: 408 }));
    }, timeoutMs || 30000);

    function settle(fn, arg) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.removeListener('data',  onData);
      socket.removeListener('end',   onEnd);
      socket.removeListener('close', onEnd);
      socket.removeListener('error', onError);
      socket.destroy();
      fn(arg);
    }

    function onData(chunk) {
      raw = raw.length ? Buffer.concat([raw, chunk]) : chunk;
      if (raw.length > MAX_RESPONSE_BYTES) {
        return settle(reject, new Boom('response too large reading ' + label, { statusCode: 413 }));
      }
      const parsed = parseHttpResponse(raw, false);
      if (parsed) settle(resolve, parsed);
    }

    // Connection closed: whatever arrived is the whole reply.
    function onEnd() {
      const parsed = parseHttpResponse(raw, true);
      if (parsed) return settle(resolve, parsed);
      settle(reject, new Boom('connection closed mid-response reading ' + label, { statusCode: 502 }));
    }

    function onError(err) { settle(reject, err); }

    socket.on('data',  onData);
    socket.on('end',   onEnd);
    socket.on('close', onEnd);
    socket.on('error', onError);
  });
}

// Gunzip when content-encoding says gzip; otherwise (or on failure) raw bytes.
function decodeBody(bodyBuf, headers) {
  if (/^content-encoding:[ \t]*gzip/im.test(headers || '')) {
    try { return zlib.gunzipSync(bodyBuf); } catch (_) { /* fall through */ }
  }
  return bodyBuf;
}

/** Returns { status, headers, body } when complete, else null. `atEof`: no more bytes coming. */
function parseHttpResponse(raw, atEof) {
  const headerEnd = raw.indexOf('\r\n\r\n');
  if (headerEnd < 0) return null;

  // Headers are latin1 by definition; only the body may be UTF-8.
  const headers   = raw.slice(0, headerEnd).toString('latin1');
  const status    = parseInt(headers.split(' ')[1], 10);
  const bodyStart = headerEnd + 4;

  if (/^transfer-encoding:[ \t]*chunked/im.test(headers)) {
    const decoded = decodeChunkedBody(raw.slice(bodyStart));
    if (decoded) return { status, headers, body: decoded };
    return atEof ? { status, headers, body: Buffer.alloc(0) } : null;
  }

  const match = /^content-length:[ \t]*(\d+)/im.exec(headers);
  if (match) {
    const length = parseInt(match[1], 10);
    // Count bytes on the buffer, not characters on a string.
    if (raw.length - bodyStart >= length) {
      return { status, headers, body: raw.slice(bodyStart, bodyStart + length) };
    }
    return atEof ? { status, headers, body: raw.slice(bodyStart) } : null;
  }

  // These two carry no body at all, whatever else the headers say.
  if (status === 204 || status === 304) {
    return { status, headers, body: Buffer.alloc(0) };
  }

  // No length anywhere: the body runs to the end of the connection.
  return atEof ? { status, headers, body: raw.slice(bodyStart) } : null;
}

/** Decode a chunked body, or null while the terminating chunk is still missing. */
function decodeChunkedBody(buf) {
  const parts = [];
  let pos = 0;

  for (;;) {
    const lineEnd = buf.indexOf('\r\n', pos);
    if (lineEnd < 0) return null;
    // A size line may carry extensions after a semicolon; parseInt stops there.
    const size = parseInt(buf.slice(pos, lineEnd).toString('latin1'), 16);
    if (!Number.isFinite(size) || size < 0) return null;
    if (size === 0) return Buffer.concat(parts);      // the terminating chunk
    const start = lineEnd + 2;
    const end   = start + size;
    if (buf.length < end + 2) return null;            // chunk still arriving
    parts.push(buf.slice(start, end));
    pos = end + 2;
  }
}
const {
  REGISTRATION_ENDPOINT,
  REGISTRATION_PUBLIC_KEY,
  IOS_STATIC_TOKEN,
  IOS_BUSINESS_STATIC_TOKEN,
  IOS_VERSION_FALLBACK,
  ANDROID_VERSION_FALLBACK,
  IOS_USER_AGENT,
  IOS_DEVICE,
  SIGNAL_KEY_TYPE,
  RELEASE_CHANNEL,
  WHATSAPP_PACKAGE,
  WHATSAPP_BUSINESS_PACKAGE,
  IOS_BUNDLE_ID,
  IOS_BUSINESS_BUNDLE_ID
} = require('./constants');

// ---------- MD5 helpers ----------

function md5Hex(str) {
  return crypto.createHash('md5').update(str, 'utf8').digest('hex');
}

function md5Bytes(str) {
  return crypto.createHash('md5').update(str, 'utf8').digest();
}

// ---------- Country metadata (MCC, MNC, locale) ----------
// cc → { mcc, mnc (main operator), lg (ISO 639-1), lc (ISO 3166-1) }.
// '000'/'000' looks like a SIM-less third-party client, so map to a real operator.
const COUNTRY_META = {
  '1':   { mcc: '310', mnc: '410', lg: 'en', lc: 'US' }, // US (AT&T)
  '7':   { mcc: '250', mnc: '01',  lg: 'ru', lc: 'RU' }, // Russia
  '20':  { mcc: '602', mnc: '01',  lg: 'ar', lc: 'EG' }, // Egypt
  '27':  { mcc: '655', mnc: '10',  lg: 'en', lc: 'ZA' }, // South Africa
  '30':  { mcc: '202', mnc: '01',  lg: 'el', lc: 'GR' }, // Greece
  '31':  { mcc: '204', mnc: '04',  lg: 'nl', lc: 'NL' }, // Netherlands
  '32':  { mcc: '206', mnc: '01',  lg: 'nl', lc: 'BE' }, // Belgium
  '33':  { mcc: '208', mnc: '01',  lg: 'fr', lc: 'FR' }, // France
  '34':  { mcc: '214', mnc: '01',  lg: 'es', lc: 'ES' }, // Spain
  '36':  { mcc: '216', mnc: '01',  lg: 'hu', lc: 'HU' }, // Hungary
  '39':  { mcc: '222', mnc: '01',  lg: 'it', lc: 'IT' }, // Italy
  '40':  { mcc: '226', mnc: '010', lg: 'ro', lc: 'RO' }, // Romania (Orange)
  '41':  { mcc: '228', mnc: '01',  lg: 'de', lc: 'CH' }, // Switzerland
  '43':  { mcc: '232', mnc: '01',  lg: 'de', lc: 'AT' }, // Austria
  '44':  { mcc: '234', mnc: '30',  lg: 'en', lc: 'GB' }, // UK
  '45':  { mcc: '238', mnc: '01',  lg: 'da', lc: 'DK' }, // Denmark
  '46':  { mcc: '240', mnc: '01',  lg: 'sv', lc: 'SE' }, // Sweden
  '47':  { mcc: '242', mnc: '01',  lg: 'no', lc: 'NO' }, // Norway
  '48':  { mcc: '260', mnc: '01',  lg: 'pl', lc: 'PL' }, // Poland
  '49':  { mcc: '262', mnc: '01',  lg: 'de', lc: 'DE' }, // Germany
  '51':  { mcc: '716', mnc: '10',  lg: 'es', lc: 'PE' }, // Peru
  '52':  { mcc: '334', mnc: '020', lg: 'es', lc: 'MX' }, // Mexico
  '54':  { mcc: '722', mnc: '310', lg: 'es', lc: 'AR' }, // Argentina
  '55':  { mcc: '724', mnc: '05',  lg: 'pt', lc: 'BR' }, // Brazil
  '56':  { mcc: '730', mnc: '01',  lg: 'es', lc: 'CL' }, // Chile
  '57':  { mcc: '732', mnc: '101', lg: 'es', lc: 'CO' }, // Colombia
  '58':  { mcc: '734', mnc: '04',  lg: 'es', lc: 'VE' }, // Venezuela
  '60':  { mcc: '502', mnc: '12',  lg: 'ms', lc: 'MY' }, // Malaysia
  '61':  { mcc: '505', mnc: '01',  lg: 'en', lc: 'AU' }, // Australia
  '62':  { mcc: '510', mnc: '01',  lg: 'id', lc: 'ID' }, // Indonesia
  '63':  { mcc: '515', mnc: '01',  lg: 'en', lc: 'PH' }, // Philippines
  '64':  { mcc: '530', mnc: '01',  lg: 'en', lc: 'NZ' }, // New Zealand
  '65':  { mcc: '525', mnc: '01',  lg: 'en', lc: 'SG' }, // Singapore
  '66':  { mcc: '520', mnc: '01',  lg: 'th', lc: 'TH' }, // Thailand
  '81':  { mcc: '440', mnc: '10',  lg: 'ja', lc: 'JP' }, // Japan
  '82':  { mcc: '450', mnc: '05',  lg: 'ko', lc: 'KR' }, // South Korea
  '84':  { mcc: '452', mnc: '01',  lg: 'vi', lc: 'VN' }, // Vietnam
  '86':  { mcc: '460', mnc: '00',  lg: 'zh', lc: 'CN' }, // China
  '90':  { mcc: '286', mnc: '01',  lg: 'tr', lc: 'TR' }, // Turkey
  '91':  { mcc: '404', mnc: '20',  lg: 'en', lc: 'IN' }, // India (Airtel)
  '92':  { mcc: '410', mnc: '01',  lg: 'ur', lc: 'PK' }, // Pakistan
  '93':  { mcc: '412', mnc: '01',  lg: 'fa', lc: 'AF' }, // Afghanistan
  '94':  { mcc: '413', mnc: '02',  lg: 'si', lc: 'LK' }, // Sri Lanka
  '95':  { mcc: '414', mnc: '01',  lg: 'my', lc: 'MM' }, // Myanmar
  '98':  { mcc: '432', mnc: '11',  lg: 'fa', lc: 'IR' }, // Iran
  '212': { mcc: '604', mnc: '01',  lg: 'ar', lc: 'MA' }, // Morocco
  '213': { mcc: '603', mnc: '01',  lg: 'ar', lc: 'DZ' }, // Algeria
  '216': { mcc: '605', mnc: '02',  lg: 'ar', lc: 'TN' }, // Tunisia
  '218': { mcc: '606', mnc: '01',  lg: 'ar', lc: 'LY' }, // Libya
  '234': { mcc: '621', mnc: '20',  lg: 'en', lc: 'NG' }, // Nigeria
  '254': { mcc: '639', mnc: '02',  lg: 'en', lc: 'KE' }, // Kenya
  '255': { mcc: '640', mnc: '02',  lg: 'sw', lc: 'TZ' }, // Tanzania
  '256': { mcc: '641', mnc: '10',  lg: 'en', lc: 'UG' }, // Uganda
  '351': { mcc: '268', mnc: '01',  lg: 'pt', lc: 'PT' }, // Portugal
  '353': { mcc: '272', mnc: '01',  lg: 'en', lc: 'IE' }, // Ireland
  '358': { mcc: '244', mnc: '03',  lg: 'fi', lc: 'FI' }, // Finland
  '380': { mcc: '255', mnc: '01',  lg: 'uk', lc: 'UA' }, // Ukraine
  '420': { mcc: '230', mnc: '01',  lg: 'cs', lc: 'CZ' }, // Czech Republic
  '966': { mcc: '420', mnc: '01',  lg: 'ar', lc: 'SA' }, // Saudi Arabia
  '971': { mcc: '424', mnc: '02',  lg: 'ar', lc: 'AE' }, // UAE
  '972': { mcc: '425', mnc: '01',  lg: 'he', lc: 'IL' }, // Israel
  '880': { mcc: '470', mnc: '01',  lg: 'bn', lc: 'BD' }, // Bangladesh
  // From the ITU tables: one real operator per country (else 000/000 = no SIM).
  '53':    { mcc: '368', mnc: '01', lg: 'es', lc: 'CU' }, // Cuba (CUBACEL)
  '211':   { mcc: '659', mnc: '02', lg: 'en', lc: 'SS' }, // South Sudan (MTN)
  '220':   { mcc: '607', mnc: '01', lg: 'en', lc: 'GM' }, // Gambia (Gamcel)
  '221':   { mcc: '608', mnc: '01', lg: 'fr', lc: 'SN' }, // Senegal (Orange)
  '222':   { mcc: '609', mnc: '01', lg: 'ar', lc: 'MR' }, // Mauritania (Mattel)
  '223':   { mcc: '610', mnc: '01', lg: 'fr', lc: 'ML' }, // Mali (Malitel)
  '224':   { mcc: '611', mnc: '01', lg: 'fr', lc: 'GN' }, // Guinea (Orange)
  '225':   { mcc: '612', mnc: '02', lg: 'fr', lc: 'CI' }, // Ivory Coast (Moov)
  '226':   { mcc: '613', mnc: '01', lg: 'fr', lc: 'BF' }, // Burkina Faso (Telmob)
  '227':   { mcc: '614', mnc: '01', lg: 'fr', lc: 'NE' }, // Niger (SahelCom)
  '228':   { mcc: '615', mnc: '01', lg: 'fr', lc: 'TG' }, // Togo (Togo Cell)
  '229':   { mcc: '616', mnc: '01', lg: 'fr', lc: 'BJ' }, // Benin (Benin Telecoms Mob)
  '230':   { mcc: '617', mnc: '01', lg: 'en', lc: 'MU' }, // Mauritius (my.t)
  '231':   { mcc: '618', mnc: '01', lg: 'en', lc: 'LR' }, // Liberia (Lonestar Cell MTN)
  '232':   { mcc: '619', mnc: '01', lg: 'en', lc: 'SL' }, // Sierra Leone (Orange)
  '233':   { mcc: '620', mnc: '01', lg: 'en', lc: 'GH' }, // Ghana (MTN)
  '235':   { mcc: '622', mnc: '01', lg: 'ar', lc: 'TD' }, // Chad (Airtel)
  '236':   { mcc: '623', mnc: '01', lg: 'fr', lc: 'CF' }, // Central African Republic (Moov)
  '237':   { mcc: '624', mnc: '01', lg: 'en', lc: 'CM' }, // Cameroon (MTN Cameroon)
  '238':   { mcc: '625', mnc: '01', lg: 'pt', lc: 'CV' }, // Cape Verde (CVMOVEL)
  '239':   { mcc: '626', mnc: '01', lg: 'pt', lc: 'ST' }, // São Tomé and Príncipe (CSTmovel)
  '240':   { mcc: '627', mnc: '01', lg: 'fr', lc: 'GQ' }, // Equatorial Guinea (Orange GQ)
  '241':   { mcc: '628', mnc: '01', lg: 'fr', lc: 'GA' }, // Gabon (Libertis)
  '242':   { mcc: '629', mnc: '01', lg: 'fr', lc: 'CG' }, // Republic of the Congo (Airtel)
  '243':   { mcc: '630', mnc: '01', lg: 'fr', lc: 'CD' }, // DR Congo (Vodacom)
  '244':   { mcc: '631', mnc: '02', lg: 'pt', lc: 'AO' }, // Angola (UNITEL)
  '245':   { mcc: '632', mnc: '01', lg: 'pt', lc: 'GW' }, // Guinea-Bissau (Guinetel)
  '248':   { mcc: '633', mnc: '01', lg: 'en', lc: 'SC' }, // Seychelles (Cable & Wireless)
  '249':   { mcc: '634', mnc: '01', lg: 'ar', lc: 'SD' }, // Sudan (Zain SD)
  '250':   { mcc: '635', mnc: '10', lg: 'en', lc: 'RW' }, // Rwanda (MTN)
  '251':   { mcc: '636', mnc: '01', lg: 'am', lc: 'ET' }, // Ethiopia (MTN)
  '252':   { mcc: '637', mnc: '01', lg: 'ar', lc: 'SO' }, // Somalia (Telesom)
  '253':   { mcc: '638', mnc: '01', lg: 'ar', lc: 'DJ' }, // Djibouti (Evatis)
  '257':   { mcc: '642', mnc: '01', lg: 'fr', lc: 'BI' }, // Burundi (econet Leo)
  '258':   { mcc: '643', mnc: '01', lg: 'pt', lc: 'MZ' }, // Mozambique (mCel)
  '260':   { mcc: '645', mnc: '01', lg: 'en', lc: 'ZM' }, // Zambia (Airtel)
  '261':   { mcc: '646', mnc: '01', lg: 'fr', lc: 'MG' }, // Madagascar (Airtel)
  '263':   { mcc: '648', mnc: '01', lg: 'en', lc: 'ZW' }, // Zimbabwe (Net*One)
  '264':   { mcc: '649', mnc: '01', lg: 'af', lc: 'NA' }, // Namibia (MTC)
  '265':   { mcc: '650', mnc: '01', lg: 'en', lc: 'MW' }, // Malawi (TNM)
  '266':   { mcc: '651', mnc: '01', lg: 'en', lc: 'LS' }, // Lesotho (Vodacom)
  '267':   { mcc: '652', mnc: '01', lg: 'en', lc: 'BW' }, // Botswana (Mascom)
  '268':   { mcc: '653', mnc: '02', lg: 'en', lc: 'SZ' }, // Eswatini (Eswatini Mobile Li)
  '269':   { mcc: '654', mnc: '01', lg: 'ar', lc: 'KM' }, // Comoros (HURI)
  '290':   { mcc: '658', mnc: '01', lg: 'en', lc: 'SH' }, // Saint Helena, Ascension and Tristan da Cunha (Sure)
  '291':   { mcc: '657', mnc: '01', lg: 'ar', lc: 'ER' }, // Eritrea (Eritel)
  '297':   { mcc: '363', mnc: '01', lg: 'nl', lc: 'AW' }, // Aruba (SETAR)
  '298':   { mcc: '288', mnc: '01', lg: 'da', lc: 'FO' }, // Faroe Islands (Føroya Tele)
  '299':   { mcc: '290', mnc: '01', lg: 'kl', lc: 'GL' }, // Greenland (tusass)
  '350':   { mcc: '266', mnc: '01', lg: 'en', lc: 'GI' }, // Gibraltar (GibTel)
  '352':   { mcc: '270', mnc: '01', lg: 'de', lc: 'LU' }, // Luxembourg (POST)
  '354':   { mcc: '274', mnc: '01', lg: 'is', lc: 'IS' }, // Iceland (Síminn)
  '355':   { mcc: '276', mnc: '01', lg: 'sq', lc: 'AL' }, // Albania (ONE)
  '356':   { mcc: '278', mnc: '01', lg: 'en', lc: 'MT' }, // Malta (Epic)
  '357':   { mcc: '280', mnc: '01', lg: 'el', lc: 'CY' }, // Cyprus (Cytamobile-Vodafon)
  '359':   { mcc: '284', mnc: '01', lg: 'bg', lc: 'BG' }, // Bulgaria (A1 BG)
  '370':   { mcc: '246', mnc: '01', lg: 'lt', lc: 'LT' }, // Lithuania (Telia)
  '371':   { mcc: '247', mnc: '01', lg: 'lv', lc: 'LV' }, // Latvia (LMT)
  '372':   { mcc: '248', mnc: '01', lg: 'et', lc: 'EE' }, // Estonia (Telia)
  '373':   { mcc: '259', mnc: '01', lg: 'ro', lc: 'MD' }, // Moldova (Orange)
  '374':   { mcc: '283', mnc: '01', lg: 'hy', lc: 'AM' }, // Armenia (Beeline)
  '375':   { mcc: '257', mnc: '01', lg: 'be', lc: 'BY' }, // Belarus (A1)
  '376':   { mcc: '213', mnc: '03', lg: 'ca', lc: 'AD' }, // Andorra (Som, Mobiland)
  '377':   { mcc: '212', mnc: '10', lg: 'fr', lc: 'MC' }, // Monaco (Office des Telepho)
  '378':   { mcc: '292', mnc: '01', lg: 'it', lc: 'SM' }, // San Marino (PRIMA)
  '381':   { mcc: '220', mnc: '01', lg: 'sr', lc: 'RS' }, // Serbia (Yettel)
  '382':   { mcc: '297', mnc: '01', lg: 'en', lc: 'ME' }, // Montenegro (One)
  '383':   { mcc: '221', mnc: '01', lg: 'sq', lc: 'XK' }, // Kosovo (Vala)
  '385':   { mcc: '219', mnc: '01', lg: 'hr', lc: 'HR' }, // Croatia (HT HR)
  '386':   { mcc: '293', mnc: '10', lg: 'sl', lc: 'SI' }, // Slovenia (SŽ - Infrastruktur)
  '387':   { mcc: '218', mnc: '03', lg: 'bs', lc: 'BA' }, // Bosnia and Herzegovina (HT-ERONET)
  '389':   { mcc: '294', mnc: '01', lg: 'mk', lc: 'MK' }, // North Macedonia (Telekom.mk)
  '421':   { mcc: '231', mnc: '01', lg: 'sk', lc: 'SK' }, // Slovakia (Orange)
  '423':   { mcc: '295', mnc: '01', lg: 'de', lc: 'LI' }, // Liechtenstein (Swisscom)
  '500':   { mcc: '750', mnc: '001', lg: 'en', lc: 'FK' }, // Falkland Islands (Sure)
  '501':   { mcc: '702', mnc: '67', lg: 'en', lc: 'BZ' }, // Belize (DigiCell)
  '502':   { mcc: '704', mnc: '01', lg: 'es', lc: 'GT' }, // Guatemala (Claro)
  '503':   { mcc: '706', mnc: '01', lg: 'es', lc: 'SV' }, // El Salvador (Claro)
  '504':   { mcc: '708', mnc: '001', lg: 'es', lc: 'HN' }, // Honduras (Claro)
  '505':   { mcc: '710', mnc: '21', lg: 'es', lc: 'NI' }, // Nicaragua (Claro)
  '506':   { mcc: '712', mnc: '01', lg: 'es', lc: 'CR' }, // Costa Rica (Kölbi ICE)
  '507':   { mcc: '714', mnc: '01', lg: 'es', lc: 'PA' }, // Panama (Cable & Wireless)
  '508':   { mcc: '308', mnc: '01', lg: 'fr', lc: 'PM' }, // Saint Pierre and Miquelon (Ameris)
  '509':   { mcc: '372', mnc: '02', lg: 'fr', lc: 'HT' }, // Haiti (Digicel)
  '591':   { mcc: '736', mnc: '01', lg: 'es', lc: 'BO' }, // Bolivia (Viva)
  '592':   { mcc: '738', mnc: '00', lg: 'en', lc: 'GY' }, // Guyana (E-Networks)
  '593':   { mcc: '740', mnc: '00', lg: 'es', lc: 'EC' }, // Ecuador (Movistar)
  '590':   { mcc: '340', mnc: '01', lg: 'fr', lc: 'GP' }, // Guadeloupe (Orange)
  '596':   { mcc: '340', mnc: '01', lg: 'fr', lc: 'MQ' }, // Martinique (Orange)
  '262':   { mcc: '647', mnc: '00', lg: 'fr', lc: 'RE' }, // Réunion (Orange)
  '594':   { mcc: '340', mnc: '01', lg: 'fr', lc: 'GF' }, // French Guiana (Orange)
  '595':   { mcc: '744', mnc: '01', lg: 'es', lc: 'PY' }, // Paraguay (VOX)
  '597':   { mcc: '746', mnc: '02', lg: 'nl', lc: 'SR' }, // Suriname (Telesur)
  '598':   { mcc: '748', mnc: '01', lg: 'es', lc: 'UY' }, // Uruguay (Antel)
  '670':   { mcc: '514', mnc: '01', lg: 'pt', lc: 'TL' }, // Timor-Leste (Telkomcel)
  '672':   { mcc: '505', mnc: '10', lg: 'en', lc: 'NF' }, // Norfolk Island (Norfolk Telecom)
  '673':   { mcc: '528', mnc: '02', lg: 'ms', lc: 'BN' }, // Brunei (PCSB)
  '674':   { mcc: '536', mnc: '02', lg: 'en', lc: 'NR' }, // Nauru (Digicel)
  '675':   { mcc: '537', mnc: '01', lg: 'en', lc: 'PG' }, // Papua New Guinea (bmobile)
  '676':   { mcc: '539', mnc: '01', lg: 'en', lc: 'TO' }, // Tonga (U-Call)
  '677':   { mcc: '540', mnc: '01', lg: 'en', lc: 'SB' }, // Solomon Islands (BREEZE)
  '678':   { mcc: '541', mnc: '00', lg: 'bi', lc: 'VU' }, // Vanuatu (AIL)
  '679':   { mcc: '542', mnc: '01', lg: 'en', lc: 'FJ' }, // Fiji (Vodafone)
  '680':   { mcc: '552', mnc: '01', lg: 'en', lc: 'PW' }, // Palau (PNCC)
  '681':   { mcc: '543', mnc: '01', lg: 'fr', lc: 'WF' }, // Wallis and Futuna (Manuia)
  '682':   { mcc: '548', mnc: '01', lg: 'en', lc: 'CK' }, // Cook Islands (Vodafone)
  '683':   { mcc: '555', mnc: '01', lg: 'en', lc: 'NU' }, // Niue (Telecom Niue)
  '685':   { mcc: '549', mnc: '01', lg: 'en', lc: 'WS' }, // Samoa (Digicel)
  '686':   { mcc: '545', mnc: '01', lg: 'en', lc: 'KI' }, // Kiribati (Kiribati - ATH)
  '687':   { mcc: '546', mnc: '01', lg: 'fr', lc: 'NC' }, // New Caledonia (Mobilis)
  '688':   { mcc: '553', mnc: '01', lg: 'en', lc: 'TV' }, // Tuvalu (TTC)
  '689':   { mcc: '547', mnc: '05', lg: 'fr', lc: 'PF' }, // French Polynesia (Ora)
  '690':   { mcc: '554', mnc: '01', lg: 'en', lc: 'TK' }, // Tokelau (Teletok)
  '691':   { mcc: '550', mnc: '01', lg: 'en', lc: 'FM' }, // Micronesia (FSMTC)
  '692':   { mcc: '551', mnc: '01', lg: 'en', lc: 'MH' }, // Marshall Islands (Marshall Islands N)
  '850':   { mcc: '467', mnc: '05', lg: 'ko', lc: 'KP' }, // North Korea (Koryolink)
  '852':   { mcc: '454', mnc: '00', lg: 'en', lc: 'HK' }, // Hong Kong (1O1O / One2Free / )
  '853':   { mcc: '455', mnc: '00', lg: 'pt', lc: 'MO' }, // Macau (SmarTone)
  '855':   { mcc: '456', mnc: '01', lg: 'km', lc: 'KH' }, // Cambodia (Cellcard)
  '856':   { mcc: '457', mnc: '01', lg: 'lo', lc: 'LA' }, // Laos (LaoTel)
  '886':   { mcc: '466', mnc: '01', lg: 'zh', lc: 'TW' }, // Taiwan (FarEasTone)
  '960':   { mcc: '472', mnc: '01', lg: 'dv', lc: 'MV' }, // Maldives (Dhiraagu)
  '961':   { mcc: '415', mnc: '01', lg: 'ar', lc: 'LB' }, // Lebanon (Alfa)
  '962':   { mcc: '416', mnc: '01', lg: 'ar', lc: 'JO' }, // Jordan (zain JO)
  '963':   { mcc: '417', mnc: '01', lg: 'ar', lc: 'SY' }, // Syria (Syriatel)
  '964':   { mcc: '418', mnc: '00', lg: 'ar', lc: 'IQ' }, // Iraq (Asia Cell)
  '965':   { mcc: '419', mnc: '02', lg: 'ar', lc: 'KW' }, // Kuwait (zain KW)
  '967':   { mcc: '421', mnc: '01', lg: 'ar', lc: 'YE' }, // Yemen (SabaFon)
  '968':   { mcc: '422', mnc: '02', lg: 'ar', lc: 'OM' }, // Oman (Omantel)
  '970':   { mcc: '425', mnc: '05', lg: 'ar', lc: 'PS' }, // Palestine (Jawwal)
  '973':   { mcc: '426', mnc: '01', lg: 'ar', lc: 'BH' }, // Bahrain (Batelco)
  '974':   { mcc: '427', mnc: '01', lg: 'ar', lc: 'QA' }, // Qatar (Ooredoo)
  '975':   { mcc: '402', mnc: '11', lg: 'dz', lc: 'BT' }, // Bhutan (B-Mobile)
  '976':   { mcc: '428', mnc: '88', lg: 'mn', lc: 'MN' }, // Mongolia (Unitel)
  '977':   { mcc: '429', mnc: '01', lg: 'ne', lc: 'NP' }, // Nepal (Namaste / NT Mobil)
  '992':   { mcc: '436', mnc: '01', lg: 'ru', lc: 'TJ' }, // Tajikistan (Tcell)
  '993':   { mcc: '438', mnc: '02', lg: 'ru', lc: 'TM' }, // Turkmenistan (TM-Cell)
  '994':   { mcc: '400', mnc: '01', lg: 'az', lc: 'AZ' }, // Azerbaijan (Azercell)
  '995':   { mcc: '282', mnc: '01', lg: 'ka', lc: 'GE' }, // Georgia (Geocell)
  '996':   { mcc: '437', mnc: '01', lg: 'ky', lc: 'KG' }, // Kyrgyzstan (Beeline)
  '998':   { mcc: '434', mnc: '03', lg: 'ru', lc: 'UZ' }, // Uzbekistan (UzMobile)
};

// The name each operator of COUNTRY_META puts on its SIM and its network, by
// MCC-MNC. One left out is one whose name is not certain: it is sent empty.
const OPERATOR_NAMES = {
  '310-410': 'AT&T', '250-1': 'MTS', '602-1': 'Orange', '655-10': 'MTN',
  '202-1': 'Cosmote', '204-4': 'Vodafone', '206-1': 'Proximus',
  '208-1': 'Orange', '214-1': 'Vodafone', '216-1': 'Yettel HU', '222-1': 'TIM',
  '226-10': 'Orange', '228-1': 'Swisscom', '232-1': 'A1', '234-30': 'EE',
  '238-1': 'TDC', '240-1': 'Telia', '242-1': 'Telenor', '260-1': 'Plus',
  '262-1': 'Telekom', '716-10': 'Claro', '334-20': 'Telcel',
  '722-310': 'Claro', '724-5': 'Claro', '730-1': 'entel', '732-101': 'Claro',
  '734-4': 'Movistar', '502-12': 'Maxis', '505-1': 'Telstra',
  '510-1': 'Indosat Ooredoo Hutchison', '530-1': 'Vodafone',
  '525-1': 'SingTel', '520-1': 'AIS', '440-10': 'NTT docomo',
  '450-5': 'SKTelecom', '452-1': 'MobiFone', '460-0': 'China Mobile',
  '286-1': 'Turkcell', '404-20': 'Vi India', '410-1': 'Jazz', '412-1': 'AWCC',
  '413-2': 'Dialog', '414-1': 'MPT', '432-11': 'IR-MCI', '604-1': 'IAM',
  '603-1': 'Mobilis', '605-2': 'Tunicell', '606-1': 'Madar',
  '621-20': 'Airtel', '639-2': 'Safaricom', '640-2': 'tiGO', '641-10': 'MTN',
  '268-1': 'Vodafone', '272-1': 'Vodafone', '244-3': 'DNA',
  '255-1': 'Vodafone', '230-1': 'T-Mobile', '420-1': 'STC',
  '424-2': 'Etisalat', '425-1': 'Partner', '470-1': 'Grameenphone',
  '368-1': 'CUBACEL', '659-2': 'MTN', '607-1': 'Gamcel', '608-1': 'Orange',
  '609-1': 'Mattel', '610-1': 'Malitel', '611-1': 'Orange', '612-2': 'Moov',
  '613-1': 'Telmob', '614-1': 'SahelCom', '615-1': 'Togo Cell',
  '617-1': 'my.t', '618-1': 'Lonestar Cell MTN', '619-1': 'Orange',
  '620-1': 'MTN', '622-1': 'Airtel', '623-1': 'Moov', '624-1': 'MTN',
  '625-1': 'CVMOVEL', '626-1': 'CSTmovel', '627-1': 'Orange',
  '628-1': 'Libertis', '629-1': 'Airtel', '630-1': 'Vodacom',
  '631-2': 'UNITEL', '632-1': 'Guinetel', '633-1': 'Cable & Wireless',
  '634-1': 'Zain SD', '635-10': 'MTN', '637-1': 'Telesom',
  '638-1': 'Evatis', '642-1': 'econet Leo', '643-1': 'mCel', '645-1': 'Airtel',
  '646-1': 'Airtel', '648-1': 'Net*One', '649-1': 'MTC', '650-1': 'TNM',
  '651-1': 'Vodacom', '652-1': 'Mascom', '654-1': 'HURI', '658-1': 'Sure',
  '657-1': 'Eritel', '363-1': 'SETAR', '288-1': 'Føroya Tele',
  '290-1': 'tusass', '266-1': 'GibTel', '270-1': 'POST', '274-1': 'Síminn',
  '276-1': 'ONE', '278-1': 'Epic', '280-1': 'Cytamobile-Vodafone',
  '284-1': 'A1 BG', '246-1': 'Telia', '247-1': 'LMT', '248-1': 'Telia',
  '259-1': 'Orange', '283-1': 'Beeline', '257-1': 'A1', '292-1': 'PRIMA',
  '220-1': 'Yettel', '297-1': 'One', '221-1': 'Vala', '219-1': 'HT HR',
  '218-3': 'HT-ERONET', '294-1': 'Telekom.mk', '231-1': 'Orange',
  '295-1': 'Swisscom', '750-1': 'Sure', '702-67': 'DigiCell', '704-1': 'Claro',
  '706-1': 'Claro', '708-1': 'Claro', '710-21': 'Claro', '712-1': 'Kölbi ICE',
  '714-1': 'Cable & Wireless', '308-1': 'Ameris', '372-2': 'Digicel',
  '736-1': 'Viva', '738-0': 'E-Networks', '740-0': 'Movistar',
  '340-1': 'Orange', '647-0': 'Orange', '302-720': 'Rogers', '330-110': 'Claro', '370-2': 'Claro',
  '338-50': 'Digicel', '374-12': 'bmobile', '364-39': 'BTC', '342-600': 'FLOW', '346-140': 'FLOW',
  '348-170': 'FLOW', '352-110': 'FLOW', '358-110': 'FLOW', '360-110': 'FLOW', '366-110': 'FLOW',
  '344-920': 'FLOW', '365-840': 'FLOW', '356-110': 'FLOW', '376-350': 'FLOW', '354-860': 'FLOW',
  '350-0': 'One', '401-2': 'Kcell', '310-32': 'IT&E Wireless', '310-110': 'IT&E Wireless', '544-11': 'Bluesky', '744-1': 'VOX', '746-2': 'Telesur', '748-1': 'Antel',
  '514-1': 'Telkomcel', '505-10': 'Norfolk Is.', '528-2': 'PCSB',
  '536-2': 'Digicel', '537-1': 'bmobile', '539-1': 'U-Call', '540-1': 'BREEZE',
  '541-0': 'AIL', '542-1': 'Vodafone', '552-1': 'PNCC', '543-1': 'Manuia',
  '548-1': 'Vodafone', '555-1': 'Telecom Niue', '549-1': 'Digicel',
  '545-1': 'Kiribati - ATH', '546-1': 'Mobilis', '553-1': 'TTC',
  '547-5': 'Ora', '467-5': 'Koryolink', '455-0': 'SmarTone',
  '456-1': 'Cellcard', '457-1': 'LaoTel', '466-1': 'FarEasTone',
  '472-1': 'Dhiraagu', '415-1': 'Alfa', '416-1': 'zain JO',
  '417-1': 'Syriatel', '418-0': 'Asia Cell', '419-2': 'zain KW',
  '421-1': 'SabaFon', '422-2': 'Omantel', '425-5': 'Jawwal',
  '426-1': 'Batelco', '427-1': 'Ooredoo', '402-11': 'B-Mobile',
  '428-88': 'Unitel', '436-1': 'Tcell', '438-2': 'TM-Cell',
  '400-1': 'Azercell', '282-1': 'Geocell', '437-1': 'Beeline',
  '434-3': 'UzMobile'
};

// +1 and +7 are shared: the country is in the digits after them.
const NANP_COUNTRIES = [
  { mcc: '302', mnc: '720', lg: 'en', lc: 'CA', areas: '204 226 236 249 250 257 263 273 289 306 343 354 365 367 368 382 ' +
    '387 403 416 418 428 431 437 438 450 460 468 474 506 514 519 548 579 581 584 587 600 604 613 622 633 639 647 672 683 705 709 ' +
    '742 753 778 780 782 807 819 825 867 873 879 902 905 942' },
  { mcc: '330', mnc: '110', lg: 'es', lc: 'PR', areas: '787 939' },
  { mcc: '370', mnc: '02',  lg: 'es', lc: 'DO', areas: '809 829 849' },
  { mcc: '338', mnc: '050', lg: 'en', lc: 'JM', areas: '876 658' },
  { mcc: '374', mnc: '12',  lg: 'en', lc: 'TT', areas: '868' },
  { mcc: '364', mnc: '39',  lg: 'en', lc: 'BS', areas: '242' },
  { mcc: '342', mnc: '600', lg: 'en', lc: 'BB', areas: '246' },
  { mcc: '346', mnc: '140', lg: 'en', lc: 'KY', areas: '345' },
  { mcc: '348', mnc: '170', lg: 'en', lc: 'VG', areas: '284' },
  { mcc: '350', mnc: '00',  lg: 'en', lc: 'BM', areas: '441' },
  { mcc: '352', mnc: '110', lg: 'en', lc: 'GD', areas: '473' },
  { mcc: '358', mnc: '110', lg: 'en', lc: 'LC', areas: '758' },
  { mcc: '360', mnc: '110', lg: 'en', lc: 'VC', areas: '784' },
  { mcc: '366', mnc: '110', lg: 'en', lc: 'DM', areas: '767' },
  { mcc: '344', mnc: '920', lg: 'en', lc: 'AG', areas: '268' },
  { mcc: '365', mnc: '840', lg: 'en', lc: 'AI', areas: '264' },
  { mcc: '356', mnc: '110', lg: 'en', lc: 'KN', areas: '869' },
  { mcc: '376', mnc: '350', lg: 'en', lc: 'TC', areas: '649' },
  { mcc: '354', mnc: '860', lg: 'en', lc: 'MS', areas: '664' },
  { mcc: '310', mnc: '410', lg: 'en', lc: 'VI', areas: '340' },
  { mcc: '310', mnc: '032', lg: 'en', lc: 'GU', areas: '671' },
  { mcc: '310', mnc: '110', lg: 'en', lc: 'MP', areas: '670' },
  { mcc: '544', mnc: '11',  lg: 'en', lc: 'AS', areas: '684' }
];
const NANP_BY_AREA = new Map();
for (const { areas, ...meta } of NANP_COUNTRIES) for (const a of areas.split(' ')) NANP_BY_AREA.set(a, meta);
const KAZAKHSTAN = { mcc: '401', mnc: '02', lg: 'ru', lc: 'KZ' };

function sharedCodeMeta(cc, phoneNumber) {
  const digits = String(phoneNumber || '').replace(/\D/g, '');
  if (!digits.startsWith(cc)) return null;
  if (cc === '1') return NANP_BY_AREA.get(digits.slice(1, 4)) || null;
  if (cc === '7') return /^7[67]/.test(digits) ? KAZAKHSTAN : null;
  return null;
}

// Carrier metadata for a calling code: one operator per country (number
// portability makes guessing from the prefix worse). WA_SIM_MCC/WA_SIM_MNC or
// opts.simMcc/simMnc override it. MNC width is kept as given (10 ≠ 010).
function getCountryMeta(cc, opts) {
  const base = sharedCodeMeta(cc, opts && opts.phoneNumber) || COUNTRY_META[cc] || { mcc: '000', mnc: '000', lg: 'en', lc: 'US' };

  const mcc = (opts && opts.simMcc) || process.env.WA_SIM_MCC;
  const mnc = (opts && opts.simMnc) || process.env.WA_SIM_MNC;
  // lg/lc are the device's interface locale (language / country). They default
  // to the number's country, but a real handset can run any locale (the capture
  // device was a US number on a zh/CN phone), so allow an explicit override.
  const lg  = (opts && opts.lg) || process.env.WA_LG;
  const lc  = (opts && opts.lc) || process.env.WA_LC;
  if (!mcc && !mnc && !lg && !lc) return base;

  const out = Object.assign({}, base);
  if (mcc) out.mcc = String(mcc).trim();
  if (mnc) out.mnc = String(mnc).trim();
  if (lg)  out.lg  = String(lg).trim();
  if (lc)  out.lc  = String(lc).trim();
  return out;
}

// ---------- Phone number parsing ----------
// Like Java PhoneNumberUtil: cc (e.g. "40") and national number without leading zeros.

const THREE_DIGIT_CCS = new Set([
  '211','212','213','216','218','220','221','222','223','224','225','226',
  '227','228','229','230','231','232','233','234','235','236','237','238',
  '239','240','241','242','243','244','245','246','247','248','249','250',
  '251','252','253','254','255','256','257','258','260','261','262','263',
  '264','265','266','267','268','269','290','291','297','298','299','350',
  '351','352','353','354','355','356','357','358','359','370','371','372',
  '373','374','375','376','377','378','380','381','382','383','385','386',
  '387','389','420','421','423','500','501','502','503','504','505','506',
  '507','508','509','590','591','592','593','594','595','596','597','598',
  '599','670','672','673','674','675','676','677','678','679','680','681',
  '682','683','685','686','687','688','689','690','691','692','850','852',
  '853','855','856','880','886','960','961','962','963','964','965','966',
  '967','968','970','971','972','973','974','975','976','977','992','993',
  '994','995','996','998'
]);

const TWO_DIGIT_CCS = new Set([
  '20','27','30','31','32','33','34','36','39','40','41','43','44','45',
  '46','47','48','49','51','52','53','54','55','56','57','58','60','61',
  '62','63','64','65','66','81','82','84','86','90','91','92','93','94',
  '95','98'
]);

// Backstop: every code in COUNTRY_META must also be splittable.
for (const cc of Object.keys(COUNTRY_META)) {
  if      (cc.length === 3) THREE_DIGIT_CCS.add(cc);
  else if (cc.length === 2) TWO_DIGIT_CCS.add(cc);
}

function parsePhone(phoneNumber) {
  const str = String(phoneNumber).replace(/\D/g, '');

  const cc3 = str.slice(0, 3);
  if (THREE_DIGIT_CCS.has(cc3)) {
    return { cc: cc3, national: String(BigInt(str.slice(3))) };
  }

  const cc2 = str.slice(0, 2);
  if (TWO_DIGIT_CCS.has(cc2)) {
    return { cc: cc2, national: String(BigInt(str.slice(2))) };
  }

  const cc1 = str.slice(0, 1);
  return { cc: cc1, national: String(BigInt(str.slice(1))) };
}

// ---------- WhatsApp version fetch (iOS from iTunes, Android from Play Store) ----------

// Cached per variant (consumer / Business ship separately), for 6 hours, so
// long-running sessions pick up new releases without hammering the network.
const VERSION_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const _cachedIosVersion     = {};
const _cachedAndroidVersion = {};
const _cachedPlayVersion    = {};

function _cachedVersion(cache, key) {
  const entry = cache[key];
  if (!entry) return null;
  if (Date.now() - entry.at > VERSION_CACHE_TTL_MS) {
    delete cache[key];
    return null;
  }
  return entry.value;
}

function _cacheVersion(cache, key, value) {
  if (value) cache[key] = { value, at: Date.now() };
  return value;
}

// A looked-up version older than the pinned one is a stale store page or CDN
// answer; the server would refuse it as "old_version", so the pin wins.
function _notBelow(version, floor) {
  if (compareVersions(version, floor) >= 0) return version;
  _whaDbg('[DBG] VERSION lookup said ' + version + ', older than the pinned ' + floor + ' — using the pinned one');
  return floor;
}

/** Clear the cached versions so the next call hits the network (mainly for tests). */
function clearVersionCache() {
  for (const k of Object.keys(_cachedIosVersion))     delete _cachedIosVersion[k];
  for (const k of Object.keys(_cachedAndroidVersion)) delete _cachedAndroidVersion[k];
  for (const k of Object.keys(_cachedPlayVersion))    delete _cachedPlayVersion[k];
}

// Play lookup timeout; on the connect path, so slow means "no answer", never a hang.
const PLAY_VERSION_TIMEOUT_MS = 20000;

/**
 * The version Google Play serves, via Play's API (anonymous Aurora account).
 *
 * @param {boolean} business  the w4b package rather than the consumer one
 * @returns {Promise<string|null>} e.g. "2.26.31.77", or null if Play did not answer
 */
async function fetchPlayVersion(business) {
  const key = business ? 'business' : 'personal';
  const hit = _cachedVersion(_cachedPlayVersion, key);
  if (hit) return hit;

  const packageName = business ? WHATSAPP_BUSINESS_PACKAGE : WHATSAPP_PACKAGE;
  const PlayStore   = require('./PlayStore');

  const lookup = (async () => {
    const auth    = await PlayStore.fetchAnonymousAuth();
    const headers = PlayStore.buildFdfeHeaders(auth);
    const info    = await PlayStore.fetchVersion(packageName, headers);
    return info && info.versionName ? info.versionName : null;
  })();

  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), PLAY_VERSION_TIMEOUT_MS);
  });

  let version = null;
  try {
    version = await Promise.race([lookup, deadline]);
  } catch (err) {
    _whaDbg('[DBG] PLAY_VERSION lookup failed: ' + (err && err.message));
    version = null;
  } finally {
    if (timer) clearTimeout(timer);
  }
  // Swallow a late rejection after the deadline won.
  lookup.catch(() => {});

  if (!version) return null;
  _whaDbg('[DBG] PLAY_VERSION ' + packageName + ' -> ' + version);
  return _cacheVersion(_cachedPlayVersion, key, version);
}

/**
 * Android version for connecting: Play API, then store page, then the pinned
 * fallback.
 */
async function fetchAndroidVersionLive(business) {
  const fromPlay = await fetchPlayVersion(business);
  if (fromPlay) return fromPlay;

  // Play unavailable (common on datacenter IPs). The store page can be stale,
  // so the pinned version is a floor: older page values are discarded.
  const fromPage = await fetchAndroidVersion(business);
  if (fromPage && compareVersions(fromPage, ANDROID_VERSION_FALLBACK) > 0) {
    _whaDbg('[DBG] PLAY_VERSION unavailable — the store page says ' + fromPage);
    return fromPage;
  }
  _whaDbg('[DBG] PLAY_VERSION unavailable, and the store page said ' +
    (fromPage || 'nothing') + ' — using the pinned ' + ANDROID_VERSION_FALLBACK);
  return ANDROID_VERSION_FALLBACK;
}

async function fetchIosVersion(business) {
  const key = business ? 'business' : 'personal';
  const hit = _cachedVersion(_cachedIosVersion, key);
  if (hit) return hit;
  const bundleId = business ? IOS_BUSINESS_BUNDLE_ID : IOS_BUNDLE_ID;
  return new Promise((resolve) => {
    const agent = proxyAgent();
    const req = https.get(
      'https://itunes.apple.com/lookup?bundleId=' + bundleId,
      { agent: agent || undefined, headers: { 'User-Agent': IOS_USER_AGENT } },
      (res) => {
        const chunks = [];
        res.on('data', d => chunks.push(d));
        res.on('end', () => {
          try {
            const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            let ver = (json.results && json.results[0] && json.results[0].version) || IOS_VERSION_FALLBACK;
            if (!ver.startsWith('2.')) ver = '2.' + ver;
            ver = _notBelow(ver, IOS_VERSION_FALLBACK);
            _cacheVersion(_cachedIosVersion, key, ver);
            resolve(ver);
          } catch (_) {
            resolve(IOS_VERSION_FALLBACK);
          }
        });
      }
    );
    req.on('error', () => resolve(IOS_VERSION_FALLBACK));
    req.setTimeout(8000, () => { req.destroy(); resolve(IOS_VERSION_FALLBACK); });
  });
}

// Scrape the 2.x.x.x version from the Play Store page; fallback on any error.
async function fetchAndroidVersion(business) {
  const key = business ? 'business' : 'personal';
  const hit = _cachedVersion(_cachedAndroidVersion, key);
  if (hit) return hit;
  const packageName = business ? WHATSAPP_BUSINESS_PACKAGE : WHATSAPP_PACKAGE;
  try {
    const axios = require('axios');
    // `proxy: false` only with our SOCKS agent, so axios' env proxy never conflicts.
    const socksAgent = proxyAgent();
    const resp = await axios.get(
      'https://play.google.com/store/apps/details?id=' + packageName + '&hl=en&gl=us',
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
          // No brotli: not every axios build decodes it.
          'Accept-Encoding': 'gzip, deflate'
        },
        responseType: 'text',
        decompress:   true,
        timeout: 12000,
        // Route through SOCKS_PROXY when set.
        ...(socksAgent ? { httpsAgent: socksAgent, proxy: false } : {})
      }
    );
    // axios may hand back a Buffer; decode it before matching.
    const html = Buffer.isBuffer(resp.data)
      ? resp.data.toString('utf8')
      : String(resp.data);

    // Primary: first quoted "2.x.x.x" (the stable version comes first).
    const primary = html.match(/"(2\.\d+\.\d+\.\d+)"/);
    if (primary) {
      return _cacheVersion(_cachedAndroidVersion, key, _notBelow(primary[1], ANDROID_VERSION_FALLBACK));
    }

    // Secondary: a version next to "WhatsApp" text.
    const secondary = html.match(/WhatsApp[^<"]{0,200}?(2\.\d+\.\d+\.\d+)/);
    if (secondary) {
      return _cacheVersion(_cachedAndroidVersion, key, _notBelow(secondary[1], ANDROID_VERSION_FALLBACK));
    }

    // Last resort: the highest version anywhere on the page.
    const all = html.match(/2\.\d+\.\d+\.\d+/g);
    if (all && all.length) {
      const newest = all.sort(compareVersions).pop();
      _whaDbg('[DBG] ANDROID_VERSION scraped from an unrecognised page layout: ' + newest);
      return _cacheVersion(_cachedAndroidVersion, key, _notBelow(newest, ANDROID_VERSION_FALLBACK));
    }

    _whaWarn('could not read the current WhatsApp version off the Play Store page — ' +
      'falling back to ' + ANDROID_VERSION_FALLBACK + '. If the server refuses the ' +
      'client with 405, set WA_VERSION to a current version.');
    return ANDROID_VERSION_FALLBACK;
  } catch (err) {
    _whaWarn('could not reach the Play Store to read the current WhatsApp version (' +
      err.message + ') — falling back to ' + ANDROID_VERSION_FALLBACK + '.');
  }
  return ANDROID_VERSION_FALLBACK;
}

// Numeric compare, part by part ('2.26.9' < '2.26.29').
function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number);
  const pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/**
 * The current version for a device profile, and its source.
 *
 * @param {object} device  the profile, for os and business
 * @returns {Promise<{version: string, source: string}>}
 */
async function currentVersionFor(device) {
  device = device || getDeviceConfig();
  const business = !!device.business;
  if (device.os === 'android') {
    const material = tryLoadAndroidMaterial(device);
    if (material && material.apkVersion) {
      return { version: material.apkVersion, source: 'the APK the token material came from' };
    }
    return { version: await fetchAndroidVersion(business), source: 'the Play Store listing' };
  }
  return { version: await fetchIosVersion(business), source: 'the App Store listing' };
}

/**
 * Update a session's stored version (an old one gets 405 on connect).
 *
 * @param {string} sessionFile   path to <number>.json
 * @param {object} [opts]        { version } to set one explicitly
 * @returns {Promise<{phoneNumber, before, after, changed, source}>}
 */
async function refreshSessionVersion(sessionFile, opts) {
  opts = opts || {};
  const { loadStore, saveStore } = require('./Store');

  const store = loadStore(sessionFile);
  if (!store) throw new Boom('no session at ' + sessionFile, { statusCode: 404 });

  const device = store.device || getDeviceConfig();
  const before = store.version;

  const explicit = opts.version != null;
  const resolved = explicit
    ? { version: String(opts.version), source: 'the value you passed' }
    : await currentVersionFor(device);

  // A looked-up version never goes backwards; an explicit one always applies.
  const olderThanStored = !explicit && !!before &&
    compareVersions(resolved.version, before) < 0;

  const changed = !olderThanStored && resolved.version !== before;
  if (changed) {
    store.version = resolved.version;
    saveStore(store, sessionFile);
  }

  return {
    phoneNumber: store.phoneNumber,
    before,
    after:       changed ? resolved.version : before,
    candidate:   resolved.version,
    changed,
    keptNewer:   olderThanStored,
    source:      resolved.source,
    os:          device.os,
    business:    !!device.business
  };
}

async function fetchWaVersion(device) {
  if (process.env.WA_VERSION) return process.env.WA_VERSION;
  const business = !!(device && device.business);
  if (device && device.os === 'android') {
    const material = tryLoadAndroidMaterial(device);
    if (material && material.apkVersion) return material.apkVersion;
    return fetchAndroidVersion(business);
  }
  return fetchIosVersion(business);
}

// Token computation
// iOS MD5( staticToken + MD5hex(waVersion) + nationalNumber ) Android HMAC-SHA1
// keyed from the APK, over the signing certs, MD5(classes.dex) and the national
// number (see AndroidApk.js)

// Android material file, one per package (consumer / Business), in the session dir.
function androidMaterialPath(device) {
  if (process.env.WA_ANDROID_APK_MATERIAL) return process.env.WA_ANDROID_APK_MATERIAL;
  const name = (device && device.business)
    ? 'android-apk-material-business.json'
    : 'android-apk-material.json';

  // Same resolver the writer (`wa apk-material`) uses.
  const { defaultBaseDir } = require('./SessionPaths');
  const primary = path.join(defaultBaseDir(), name);

  // Fall back to the legacy ~/.waSession copy.
  if (!fs.existsSync(primary)) {
    const legacy = path.join(os.homedir(), '.waSession', name);
    if (legacy !== primary && fs.existsSync(legacy)) return legacy;
  }
  return primary;
}

const _androidMaterial = {};

// The material, or null if missing.
function tryLoadAndroidMaterial(device) {
  try { return loadAndroidMaterial(device); } catch (_) { return null; }
}

// A session's device, frozen for the whole registration: /exist, /code,
// /register and retries all use the stored one, never a mix (see
// test/registration-device-consistency.test.js).
function deviceForRegistration(store, opts) {
  const env    = getDeviceConfig();
  const stored = store && store.device;
  if (!stored || !stored.os) return env;

  const say = (opts && opts.onProgress) || (m => _whaDbg('[DBG] REG ' + m));

  if (stored.os !== env.os) {
    say('note: this session was started as ' + stored.os + ', so it stays ' + stored.os +
        ' — WA_OS=' + env.os + ' does not apply to a number that already has a ' +
        'device. Delete the session file to start it over as ' + env.os + '.');
  }

  // Same rule for Business vs consumer.
  if (!!stored.business !== !!env.business) {
    say('note: this session was started as ' + (stored.business ? 'Business' : 'consumer') +
        ', so it stays that — WA_BUSINESS=' + (env.business ? '1' : '0') +
        ' does not apply to a number that already has a device. ' +
        'Delete the session file to start it over.');
  }

  return stored;
}

// Debug log of the device identity (and real User-Agent) a request goes out with.
function logDeviceIdentity(tag, store, waVersion) {
  const stored = store && store.device;
  const d      = stored || getDeviceConfig();
  const ver    = waVersion || (store && store.version) || '';
  let ua = '';
  try { ua = registrationHeaders(d, ver)['User-Agent']; } catch (_) {}
  _whaDbg('[DBG] DEVICE_IDENTITY ' + tag +
    ' os=' + d.os +
    ' osVersion=' + d.osVersion +
    ' manufacturer=' + (d.manufacturer || '-') +
    ' model=' + (d.model || d.modelId || '-') +
    ' modelId=' + (d.modelId || '-') +
    ' business=' + !!d.business +
    ' waVersion=' + (ver || '-') +
    ' source=' + (stored ? 'store.device (frozen)' : 'getDeviceConfig() (env/default)') +
    ' ua="' + ua + '"');
}

/**
 * Ensure Android token material exists, downloading the APK from Play if it is
 * missing (a repacked APK is still refused). No-op on iOS;
 * WA_NO_APK_DOWNLOAD=1 disables the download.
 */
async function ensureAndroidMaterial(opts, device) {
  opts = opts || {};
  device = device || getDeviceConfig();
  if (device.os !== 'android') return null;

  const variant    = device.business ? 'business' : 'personal';
  const packageName = device.business ? WHATSAPP_BUSINESS_PACKAGE : WHATSAPP_PACKAGE;

  try {
    return loadAndroidMaterial(device);
  } catch (err) {
    if (err.code !== 'NO_APK_MATERIAL') throw err;
    if (process.env.WA_NO_APK_DOWNLOAD === '1') throw err;
  }

  const say = opts.onProgress || (m => _whaDbg('[DBG] APK ' + m));
  const AndroidApk = require('./AndroidApk');
  const PlayStore  = require('./PlayStore');

  say('no Android token material yet — fetching ' + packageName + ' from Google Play');
  let apk;
  try {
    apk = await PlayStore.downloadApk({ packageName, onProgress: m => say('  ' + m) });
  } catch (err) {
    throw new Boom('could not fetch the WhatsApp APK automatically: ' + err.message +
      '\nRead it out of an APK you have instead:\n' +
      '  wa apk-material <base.apk> [split.apk ...]', { statusCode: 502 });
  }

  const material = AndroidApk.extractMaterial(apk.base, apk.splits);
  if (!material.apkVersion)     material.apkVersion     = apk.versionName;
  if (!material.apkVersionCode) material.apkVersionCode = apk.versionCode;

  const file = androidMaterialPath(device);
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(AndroidApk.materialToJson(material), null, 2));
  } catch (err) {
    // A read-only container (or a home that does not exist) fails here with a
    // bare ENOENT/EROFS/EACCES that says nothing about what to change.
    const boom = new Boom('could not save the Android token material to ' + file +
      ' (' + (err && err.code ? err.code : 'write failed') + '). Point WA_SESSION_DIR, or ' +
      'WA_ANDROID_APK_MATERIAL for this file alone, at a writable folder.', { statusCode: 500 });
    boom.code = 'APK_MATERIAL_UNWRITABLE';
    boom.cause = err;
    throw boom;
  }
  say('  token material written to ' + file);

  // Re-read so the download passes the same signature check.
  _androidMaterial[variant] = null;
  return loadAndroidMaterial(device);
}

function loadAndroidMaterial(device) {
  const variant = (device && device.business) ? 'business' : 'personal';
  if (_androidMaterial[variant]) return _androidMaterial[variant];
  const file = androidMaterialPath(device);
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (_) {
    const err = new Boom('registering as Android needs the token material from a WhatsApp APK, ' +
      'and there is none at ' + file + '. Fetch it with:\n' +
      '  wa apk-material --download' + (variant === 'business' ? ' --business' : '') + '\n' +
      'or read it out of an APK you already have:\n' +
      '  wa apk-material <base.apk> [split.apk ...]\n' +
      'Registering as iOS needs none of this.', { statusCode: 404 });
    // Distinct from a refused repack (never download over that).
    err.code = 'NO_APK_MATERIAL';
    throw err;
  }
  const material = AndroidApk.materialFromJson(JSON.parse(raw));

  // Refuse a re-signed APK up front: its token always gets bad_token and
  // would only burn /code attempts on the number.
  const signer = AndroidApk.describeCertificate(material.certificates[0]);
  if (signer && !AndroidApk.looksLikeWhatsAppCertificate(signer) &&
      process.env.WA_ALLOW_FOREIGN_APK !== '1') {
    throw new Boom('the APK this token material came from was not signed by WhatsApp — ' +
      'it is signed by "' + signer.subject.replace(/\n/g, ', ') + '". Re-signing replaces ' +
      'the certificate the token is built from, so every attempt would come back as ' +
      'bad_token. Take the APK from a phone that has WhatsApp installed:\n' +
      '  pm path ' + (variant === 'business' ? WHATSAPP_BUSINESS_PACKAGE : WHATSAPP_PACKAGE) + '\n' +
      'then re-run wa apk-material with it. Set WA_ALLOW_FOREIGN_APK=1 to send it anyway.', { statusCode: 400 });
  }

  _androidMaterial[variant] = material;
  return material;
}

function computeToken(waVersion, national, device) {
  device = device || getDeviceConfig();
  if (device.os === 'android') {
    return AndroidApk.computeToken(loadAndroidMaterial(device), national);
  }
  // Business has its own constant; WA_STATIC_TOKEN overrides both.
  const staticToken    = process.env.WA_STATIC_TOKEN ||
    (device.business ? IOS_BUSINESS_STATIC_TOKEN : IOS_STATIC_TOKEN);
  const versionHashHex = md5Bytes(waVersion).toString('hex');
  return md5Hex(staticToken + versionHashHex + national);
}

// ---------- Byte helpers ----------

function stripKeyPrefix(buf) {
  if (buf.length === 33 && buf[0] === 0x05) return buf.slice(1);
  return buf;
}

function intToBytes(n, len) {
  const buf = Buffer.alloc(len);
  for (let i = len - 1; i >= 0; i--) {
    buf[i] = n & 0xff;
    n >>= 8;
  }
  return buf;
}

// Android's percent-encoding (RFC 3986): letters, digits and - . _ ~ as they
// are, every other byte as uppercase %XX.
function percentEncode(value) {
  const buf = Buffer.isBuffer(value) ? value : Buffer.from(String(value), 'utf8');
  let out = '';
  for (const b of buf) {
    const ch = String.fromCharCode(b);
    out += /[A-Za-z0-9\-._~]/.test(ch) ? ch : '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

// iOS escapes every byte of `id`: "%AA%BB..." uppercase
function toUrlHex(buf) {
  return Array.from(buf).map(b => '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('');
}

// ---------- Form builder — NO URL-encoding (matches Java toFormParams) ----------
// k=v joined by "&", nulls skipped. Not URLSearchParams: it would
// double-encode the %AA hex in 'id'.

// Native field order (LinkedHashMap insertion order) captured from Android:
// 51 fields for /v2/code, 49 for /v2/register. Missing fields just drop out.
const CODE_PARAM_ORDER = [
  'method', 'backup_token', '_gs', 'sim_mnc', 'id', 'mnc', '_gg',
  'network_radio_type', 'lg', 'rc', 'pid', '_ge', 'cellular_strength', 'gpia',
  'hasinrc', 'aid', 'mcc', '_gp', 'hasav', 'device_ram', 'db', 'sim_type',
  'prefer_sms_over_flash', 'access_session_id', 'sim_mcc', 'roaming_type',
  'mistyped', 'airplane_mode_type', 'e_ident', 'e_skey_sig', 'entrypoint',
  'token', 'in', 'expid', 'simnum', 'cc', 'education_screen_displayed',
  'e_skey_val', 'authkey', 'e_keytype', 'e_regid', 'client_metrics', '_gi',
  'e_skey_id', 'first_api_level', 'feo2_query_status', 'reason', 'fdid',
  'recaptcha', '_ga', 'lc'
];

const REGISTER_PARAM_ORDER = [
  'code', 'backup_token', 'sim_mnc', '_gs', 'id', 'device_ram', 'db', '_gg',
  'sim_operator_name', 'passkey_login_status', 'lg', 'rc', 'network_radio_type',
  'pid', '_ge', 'cellular_strength', 'gpia', 'hasinrc', 'aid',
  'network_operator_name', 'mcc', '_gp', 'mnc', 'entered', 'access_session_id',
  'sim_mcc', 'roaming_type', 'mistyped', 'airplane_mode_type', 'has_play_store',
  'sim_type', 'e_ident', 'e_skey_sig', 'entrypoint', 'in', 'expid', 'simnum',
  'cc', 'e_skey_val', 'authkey', 'e_keytype', 'e_regid', '_gi', 'client_metrics',
  'e_skey_id', 'first_api_level', 'fdid', 'recaptcha', '_ga', 'lc'
];

// No capture shows the order of /v2/exist. The fields it shares with /code and
// /register keep the order those two have in common; the two of its own trail.
const EXIST_PARAM_ORDER = [
  'backup_token', '_gs', 'sim_mnc', 'id', 'mnc', '_gg', 'sim_operator_name',
  'network_radio_type', 'lg', 'rc', 'pid', '_ge', 'cellular_strength', 'gpia',
  'hasinrc', 'aid', 'network_operator_name', 'mcc', '_gp', 'device_ram', 'db',
  'access_session_id', 'sim_mcc', 'roaming_type', 'airplane_mode_type',
  'e_ident', 'e_skey_sig', 'in', 'expid', 'cc', 'e_skey_val', 'authkey',
  'e_keytype', 'e_regid', 'client_metrics', '_gi', 'e_skey_id',
  'feo2_query_status', 'fdid', 'recaptcha', '_ga', 'lc', 'sim_state',
  'read_phone_permission_granted'
];

// Reorder [k, v, …] to the native order for /code, /register and /exist (Android
// only). Unknown keys keep their order and go last; nothing is dropped.
function reorderRegistrationPairs(pairs, path, device) {
  const order = path === '/code' ? CODE_PARAM_ORDER
              : path === '/register' ? REGISTER_PARAM_ORDER
              : path === '/exist' ? EXIST_PARAM_ORDER
              : null;
  if (!order || !device || device.os !== 'android') return pairs;

  const orderSet = new Set(order);
  const seen     = new Map();
  const extras   = [];
  for (let i = 0; i < pairs.length; i += 2) {
    const k = pairs[i];
    if (seen.has(k)) continue;
    seen.set(k, pairs[i + 1]);
    if (!orderSet.has(k)) extras.push(k);
  }

  const out = [];
  for (const k of order)  if (seen.has(k)) out.push(k, seen.get(k));
  for (const k of extras) out.push(k, seen.get(k));
  return out;
}

function buildForm(pairs, extraPairs) {
  const parts = [];
  for (let i = 0; i < pairs.length; i += 2) {
    if (pairs[i + 1] == null) continue;
    parts.push(pairs[i] + '=' + pairs[i + 1]);
  }
  if (extraPairs) {
    for (let i = 0; i < extraPairs.length; i += 2) {
      if (extraPairs[i + 1] == null) continue;
      parts.push(extraPairs[i] + '=' + extraPairs[i + 1]);
    }
  }
  return parts.join('&');
}

// ---------- access_session_id ----------
// One per session, a version 4 UUID: iOS writes it out in UPPERCASE, Android
// sends its 16 bytes as URL-safe base64.

function newAccessSessionId(device) {
  // iOS reports an UPPERCASE hyphenated UUID (NSUUID.uuidString); Android a
  // 16-byte URL-safe base64 value.
  if (device && device.os !== 'android') return uuidv4().toUpperCase();
  return toBase64UrlNoPad(Buffer.from(uuidv4().replace(/-/g, ''), 'hex'));
}

function getAccessSessionId(store, device) {
  if (!store._accessSessionId) store._accessSessionId = newAccessSessionId(device);
  return store._accessSessionId;
}

// ---------- /code verification-code parameters (per platform) ----------
// Name/value pairs for /code: Android sends the long list, iOS the short one.

// Server-requested wait in seconds, or null. The method's own *_wait field
// wins, else the longest of the others, else retry_after.
const WAIT_FIELDS = ['sms_wait', 'voice_wait', 'wa_old_wait', 'flash_wait',
                     'email_otp_wait', 'send_sms_wait', 'silent_auth_wait'];

function waitHint(response, method) {
  if (!response) return null;

  const preferred = Number(response[method + '_wait']);
  if (preferred > 0) return preferred;

  let max = null;
  for (const key of WAIT_FIELDS) {
    const v = Number(response[key]);
    if (v > 0 && (max === null || v > max)) max = v;
  }
  if (max !== null) return max;

  const retry = Number(response.retry_after);
  return retry > 0 ? retry : null;
}

// ---------- device_ram ----------
// Usable RAM in GiB (totalMem, below the nominal size: 12 GB → ~11.5), taken
// from the device profile so it matches the declared phone.
const DEFAULT_DEVICE_RAM = 5.62;

// The decimal mark of a locale, '.' when it is not known.
function decimalMark(meta) {
  if (!meta || !meta.lg) return '.';
  try {
    const parts = new Intl.NumberFormat(meta.lg + (meta.lc ? '-' + meta.lc : ''),
      { numberingSystem: 'latn' }).formatToParts(1.5);
    const mark = parts.find(p => p.type === 'decimal');
    return mark && mark.value === ',' ? ',' : '.';
  } catch (_) { return '.'; }
}

// Formatted as the app's DecimalFormat("#.##") does: at most two decimals, no
// trailing zeros, and the decimal mark of the phone's own locale (lg/lc).
function deviceRam(device, meta) {
  const n   = Number(device && device.ram);
  const ram = Number.isFinite(n) && n > 0 ? n : DEFAULT_DEVICE_RAM;
  return percentEncode(String(Number(ram.toFixed(2))).replace('.', decimalMark(meta)));
}

// ---------- first_api_level ----------
// ro.product.first_api_level: the SDK the phone shipped with (not the current
// OS). From the profile's firstApiLevel, else derived from osVersion, else 34.
const ANDROID_VERSION_TO_API = {
  '10': 29, '11': 30, '12': 31, '13': 33, '14': 34, '15': 35, '16': 36, '17': 37
};
const DEFAULT_FIRST_API_LEVEL = 34;

function firstApiLevel(device) {
  const pinned = device && device.firstApiLevel;
  if (pinned != null && String(pinned).trim() !== '') {
    const n = parseInt(pinned, 10);
    if (Number.isFinite(n) && n > 0) return String(n);
  }
  const osVersion = device && device.osVersion;
  if (osVersion != null) {
    // Major version only ('14.1' → '14').
    const major = String(osVersion).trim().split('.')[0];
    if (ANDROID_VERSION_TO_API[major] != null) {
      return String(ANDROID_VERSION_TO_API[major]);
    }
  }
  return String(DEFAULT_FIRST_API_LEVEL);
}

// ---------- pid ----------
// A realistic Android app pid, derived from the session identity so it stays
// the same across /exist, /code and /register (not Node's process.pid).
function getAppPid(store) {
  if (store._appPid) return store._appPid;
  const seed = (store.identityId && Buffer.isBuffer(store.identityId))
    ? store.identityId
    : Buffer.from(String(store.phoneNumber || ''), 'utf8');
  const h = crypto.createHash('sha256').update(seed).update('pid').digest();
  // 1024..32767 — clear of the kernel and early-boot range, inside pid_max.
  store._appPid = String(1024 + (h.readUInt32BE(0) % (32768 - 1024)));
  return store._appPid;
}

// ---------- the install _gi describes ---------- sourceDir: base.apk path with
// two random 16-byte tags, as PackageManager names it.
function getInstallIdentity(store, device, packageName) {
  const seed = (store.identityId && Buffer.isBuffer(store.identityId))
    ? store.identityId
    : Buffer.from(String(store.phoneNumber || ''), 'utf8');
  const h = (label) => crypto.createHash('sha256').update(seed).update(label).digest();
  const tag = (label) => h(label).subarray(0, 16).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_');

  const sourceDir = '/data/app/~~' + tag('apkdir') + '/' +
    packageName + '-' + tag('pkgdir') + '/base.apk';

  let incremental = device && device.osBuildIncremental;
  if (!incremental) {
    const f = h('firmware');
    const model = String((device && device.modelId) || '');
    if (/^SM-/i.test(model)) {
      incremental = model.replace(/^SM-/i, '').toUpperCase() + 'XXU' +
        String(1 + f[0] % 3) +
        'ABC'[f[1] % 3] +
        'X' +
        'ABCDEFGHIJKL'[f[2] % 12] +
        String(1 + f[3] % 9);
    } else {
      incremental = String(10000000 + f.readUInt32BE(4) % 90000000);
    }
  }
  const buildId = (device && device.osBuildNumber) || 'UP1A.231005.007';

  return { did: buildId + '.' + incremental, sourceDir };
}

// No SIM when mcc is missing or all zeros. Every SIM field uses this one test,
// so a request never contradicts itself.
function _simAbsent(meta) {
  const mcc = meta && meta.mcc != null ? String(meta.mcc).trim() : '';
  return !/^\d+$/.test(mcc) || /^0+$/.test(mcc);
}

// The app adds is_sim_absent when it asks for a voice call and is_sim_number
// when it asks for a flash call; an SMS request and /register carry neither.
// /exist says whether a preinstalled stub was activated.
function buildClientMetrics(attempt, meta, method) {
  let json = '{"attempts":' + (attempt == null ? 1 : attempt)
    + ',"app_campaign_download_source":"google-play|unknown"';
  if (method === 'voice') json += ',"is_sim_absent":' + (_simAbsent(meta) ? 'true' : 'false');
  if (method === 'flash') json += ',"is_sim_number":' + (_simAbsent(meta) ? '-1' : '1');
  if (method === 'exist') json += ',"was_activated_from_stub":false';
  return encodeURIComponent(json + '}');
}

// The app writes an MNC in three digits whatever the operator's own width.
function _mnc3(mnc) {
  const s = String(mnc == null ? '' : mnc).trim();
  return /^\d{1,3}$/.test(s) ? s.padStart(3, '0') : '000';
}

// The name the SIM and its home network show. Empty with no SIM, and when the
// operator is not one we know: the app never makes a name up.
function operatorName(store, meta) {
  if (_simAbsent(meta)) return '';
  const given = (store && store.simOperator) || process.env.WA_SIM_OPERATOR;
  if (given) return String(given).trim();
  return OPERATOR_NAMES[String(meta.mcc).trim() + '-' + Number(meta.mnc)] || '';
}

// Numbers of these country codes are in WhatsApp's EU region, where the app
// never reads the advertising id.
const EU_REGION_CCS = new Set([
  '262','30','31','32','33','34','351','352','353','354','356','357','358','359',
  '36','370','371','372','376','377','378','379','385','386','39','40','41','420',
  '421','423','43','44','45','46','47','48','49','590','594','596'
]);

// tos_version belongs to a terms experiment run in these countries only
// (Mexico, Brazil, Colombia, Indonesia).
const TOS_VERSION_CCS = new Set(['52', '55', '57', '62']);

// How the code was entered: 2 typed in from an SMS or read off a flash call, 1
// for a voice call, an e-mail code or wa_old. iOS sends 1.
function codeEntryMethod(device, method) {
  if (!device || device.os !== 'android') return '1';
  return /^(voice|email_otp|wa_old)$/.test(String(method || 'sms').toLowerCase()) ? '1' : '2';
}

// `push_code` is intentionally absent: the push code arrives after /code and is
// sent on /register (see receivePushCode). An empty value would get bad_param,
// so it stays null and buildForm drops it.
function deviceAid(store) {
  const seed = (store.identityKeyPair && store.identityKeyPair.public)
    ? Buffer.from(store.identityKeyPair.public)
    : Buffer.from(String(store.phoneNumber || ''), 'utf8');
  return crypto.createHash('sha256').update(seed).update('aid').digest('base64');
}

function getRequestVerificationCodeParameters(store, method, meta, device, attempt) {
  if (device && device.os === 'android') {
    // Flash call is only routed when these three fields say the app can see calls.
    const wantsFlash = method === 'flash';
    // One SIM story: no SIM → "000" operator codes and SIM flags at 0.
    const simAbsent = _simAbsent(meta);
    const simMcc    = simAbsent ? '000' : meta.mcc;
    const simMnc    = simAbsent ? '000' : _mnc3(meta.mnc);
    // Without the phone permission the app cannot read the SIM's number, and
    // says so twice: simnum=0 and mistyped=7. A flash call needs it granted.
    const phoneAllowed = wantsFlash || !!store.phonePermission;
    const { cc } = parsePhone(store.phoneNumber);
    return [
      'method',                     method,
      'sim_mcc',                    simMcc,
      'sim_mnc',                    simMnc,
      'reason',                     '',
      'mcc',                        simMcc,
      'mnc',                        simMnc,
      'feo2_query_status',          'success_get_client_capabilities',
      'db',                         '1',
      'sim_type',                   simAbsent ? '0' : '1',
      'recaptcha',                  '%7B%22stage%22%3A%22ABPROP_DISABLED%22%7D',
      'network_radio_type',         '1',
      'prefer_sms_over_flash',      wantsFlash ? 'true' : 'false',
      'simnum',                     phoneAllowed && !simAbsent ? '1' : '0',
      'airplane_mode_type',         '0',
      'client_metrics',             buildClientMetrics(attempt, meta, method),
      'mistyped',                   !phoneAllowed ? '7' : (simAbsent ? '6' : '0'),
      'advertising_id',             EU_REGION_CCS.has(cc) ? null : (store.advertisingId || null),
      'hasinrc',                    '1',
      'roaming_type',               '0',
      'device_ram',                 deviceRam(device, meta),
      'first_api_level',            firstApiLevel(device),
      'education_screen_displayed', 'false',
      'pid',                        getAppPid(store),
      // 0..4 is a signal level; 5 means there is no signal to read, as with no SIM.
      'cellular_strength',          simAbsent ? '5' : '4',
      'backup_token',               store.backupToken ? percentEncode(store.backupToken) : '',
      'tos_version',                TOS_VERSION_CCS.has(cc) ? '5' : null,
      'call_log_permission',        phoneAllowed ? 'true' : 'false',
      'manage_call_permission',     phoneAllowed ? 'true' : 'false',
      'clicked_education_link',     'false',
      'aid',                        percentEncode(deviceAid(store)),
      // The SMS retriever, so an SMS request only.
      'hasav',                      method === 'sms' ? '2' : null,
      // No `entrypoint`: the app sends it only on a phone that already held
      // another WhatsApp account.
      // Always absent — see the note above the function.
      'push_code',                  null
    ];
  }

  // iOS: the native /code body adds only `method` over the shared base. The
  // per-endpoint builder (buildIosPayloadPairs) reads it from here; the Android
  // device/SIM fields above are never sent on iOS.
  return [
    'method', method
  ];
}

// ---------- /register device parameters (Android) ----------
// Same values as on /code; client_metrics restarts its attempt counter at 0.
const REGISTER_DEVICE_FIELDS = new Set([
  'backup_token', 'sim_mnc', 'device_ram', 'db', 'network_radio_type', 'pid',
  'cellular_strength', 'hasinrc', 'aid', 'mcc', 'mnc', 'sim_mcc',
  'roaming_type', 'mistyped', 'airplane_mode_type', 'sim_type', 'simnum',
  'recaptcha', 'first_api_level', 'tos_version'
]);

function getRegisterDeviceParameters(store, meta, device) {
  if (!device || device.os !== 'android') return [];
  const code = getRequestVerificationCodeParameters(
    store, store.codeMethod || 'sms', meta, device, 0);
  const out = [];
  for (let i = 0; i < code.length; i += 2) {
    if (REGISTER_DEVICE_FIELDS.has(code[i]) && code[i + 1] != null) out.push(code[i], code[i + 1]);
  }
  out.push('client_metrics', buildClientMetrics(0, meta));
  return out;
}

// ---------- /exist device parameters (Android) ----------
// The app describes the phone from its first request on, with the values /code
// repeats. Its number is not among them: simnum, sim_type and mistyped stay out,
// and sim_state and the phone permission are sent here only.
const EXIST_DEVICE_FIELDS = new Set([
  'backup_token', 'sim_mcc', 'sim_mnc', 'mcc', 'mnc', 'device_ram', 'db',
  'network_radio_type', 'pid', 'cellular_strength', 'hasinrc', 'aid',
  'roaming_type', 'airplane_mode_type', 'recaptcha', 'tos_version'
]);

function getExistDeviceParameters(store, meta, device) {
  if (!device || device.os !== 'android') return [];
  const code = getRequestVerificationCodeParameters(store, 'sms', meta, device, 0);
  const out = [];
  for (let i = 0; i < code.length; i += 2) {
    if (EXIST_DEVICE_FIELDS.has(code[i]) && code[i + 1] != null) out.push(code[i], code[i + 1]);
  }
  const operator = percentEncode(operatorName(store, meta));
  out.push(
    'sim_operator_name',             operator,
    'network_operator_name',         operator,
    // SIM_STATE_ABSENT / SIM_STATE_READY
    'sim_state',                     _simAbsent(meta) ? '1' : '5',
    'read_phone_permission_granted', store.phonePermission ? '1' : '0',
    // Nothing has asked the Meta services for their capabilities yet.
    'feo2_query_status',             'did_not_query',
    'client_metrics',                buildClientMetrics(store.existAttempts || 1, meta, 'exist')
  );
  return out;
}

// ---------- Payload ----------

// base64url WITH padding — matches Java's Base64.getUrlEncoder().encodeToString()
function toBase64Url(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
}

// URL-safe base64 without padding (Base64 flags 11), as the Android client sends
// ENC, the Signal-key fields, vname and expid.
function toBase64UrlNoPad(buf) {
  return toBase64Url(buf).replace(/=+$/, '');
}

// ---------- vname: the Business verified-name certificate ----------
// Business only. A self-signed VerifiedNameCertificate:
//
//   Details      { 1 serial (uint64), 2 issuer "smb:wa", 4 verifiedName "" }
//   Certificate  { 1 details (the encoded Details), 2 signature }
//
// Signed with the identity key being registered; the name stays empty until
// WhatsApp verifies the business.

const VNAME_ISSUER_SMALL_BUSINESS = 'smb:wa';

function _pbVarint(n) {
  const out = [];
  let v = BigInt(n);
  while (v > 127n) { out.push(Number((v & 0x7fn) | 0x80n)); v >>= 7n; }
  out.push(Number(v));
  return Buffer.from(out);
}

function _pbLenField(fieldNum, buf) {
  return Buffer.concat([_pbVarint((fieldNum << 3) | 2), _pbVarint(buf.length), buf]);
}

function _pbVarintField(fieldNum, value) {
  return Buffer.concat([_pbVarint((fieldNum << 3) | 0), _pbVarint(value)]);
}

/**
 * The `vname` form value for a Business registration, or null for a consumer one.
 *
 * @param {object} store   the session, for the identity key that signs it
 * @param {object} device  the active device profile
 */
function buildVerifiedNameCertificate(store, device) {
  if (!device || !device.business) return null;

  // Positive 63-bit serial (top bit cleared).
  const serialBytes = crypto.randomBytes(8);
  serialBytes[0] &= 0x7f;
  const serial = serialBytes.readBigUInt64BE(0);

  const details = Buffer.concat([
    _pbVarintField(1, serial),
    _pbLenField(2, Buffer.from(VNAME_ISSUER_SMALL_BUSINESS, 'utf8')),
    _pbLenField(4, Buffer.alloc(0))            // verifiedName: empty, not absent
  ]);

  // XEdDSA over the encoded details, with the identity key.
  const signature = Buffer.from(
    curveJs.sign(store.identityKeyPair.private, details));

  const encode = device.os === 'android' ? toBase64UrlNoPad : toBase64Url;
  return encode(Buffer.concat([
    _pbLenField(1, details),
    _pbLenField(2, signature)
  ]));
}

// ---------- iOS registration payload ----------
// The iOS client lays its registration body out in a fixed, per-endpoint field
// order that shares nothing with the Android layout. These helpers reproduce a
// real-device capture 1:1; App Attest itself still rides in the Authorization
// header and the &H= suffix (added in sendEncrypted), not in the form.

// A stable per-session 16-byte id (URL-safe base64, no padding). The native
// client derives it once and repeats it across /exist, /code and /register.
function getIosId(store) {
  if (!store._iosId) {
    store._iosId = crypto.randomBytes(16).toString('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  return store._iosId;
}

// One wall-clock second frozen at the session's first request, for the
// offline_ab exposure metrics (expid_md / expid_cd), which the native client
// stamps from the config pull that precedes /exist.
function iosSessionTs(store) {
  if (!store._iosSessionTs) store._iosSessionTs = Math.floor(Date.now() / 1000);
  return store._iosSessionTs;
}

// Percent-encode every byte of a value as %XX (uppercase). The native iOS
// client wraps its JSON / token fields (offline_ab, push_token) this way on the
// registration wire, encoding even otherwise-unreserved characters, so the ENC
// plaintext is byte-for-byte what a real device sends (e.g. `e` -> %65).
function percentEncodeAllBytes(str) {
  let out = '';
  for (const b of Buffer.from(String(str), 'utf8')) {
    out += '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

// offline_ab: the registration experiment exposure the iOS client reports on
// /exist. Faithful to the native payload — every byte percent-encoded, as the
// real device sends it. WA_IOS_OFFLINE_AB overrides the inner JSON (already
// URL-decoded) for callers that carry their own config pull.
function buildIosOfflineAb(store) {
  const override = process.env.WA_IOS_OFFLINE_AB;
  if (override != null && override !== '') return percentEncodeAllBytes(override);
  const ts = iosSessionTs(store);
  const json = JSON.stringify({
    exposure: [
      'wa_ios_tigon_offline_experiments_v4|wa_ios_tigonmns_registration_prod_v2|test',
      'wamo_exp_wave_2b_pp_tos_trigger_3_offline_rollout|wamo_exp_wave_2b_pp_tos_trigger_3_offline_rollout_exp|test'
    ],
    metrics: { fdid_c: true, rc_c: true, expid_md: ts, expid_cd: ts, expid_c: true },
    exp_hash: [
      '9372|wa_ios_tigon_offline_experiments_v4',
      '1712|wamo_exp_wave_2b_pp_tos_trigger_3_offline_rollout'
    ]
  });
  return percentEncodeAllBytes(json);
}

// Pull a single value out of a flat [k, v, ...] list (null if absent).
function pairValue(pairs, key) {
  if (!pairs) return null;
  for (let i = 0; i < pairs.length; i += 2) if (pairs[i] === key) return pairs[i + 1];
  return null;
}

// The exact native field order for the iOS registration endpoints. `ctx` holds
// the already-encoded key material; `extraPairs` is the caller's (Android-shaped)
// list, from which iOS keeps only `method` (/code) and `code` (/register); the
// other endpoints take all of it.
function buildIosPayloadPairs(store, device, path, ctx, extraPairs) {
  const pairs = [
    'cc',      ctx.cc,
    'in',      ctx.national,
    'type',    '0',
    'rc',      String(RELEASE_CHANNEL),
    'lg',      ctx.meta.lg,
    'lc',      ctx.meta.lc,
    'authkey', ctx.authkey
  ];
  // Business only (empty verified-name certificate); absent for consumer.
  if (ctx.vname) pairs.push('vname', ctx.vname);
  pairs.push(
    'e_regid',             ctx.e_regid,
    'e_keytype',           ctx.e_keytype,
    'e_ident',             ctx.e_ident,
    'e_skey_id',           ctx.e_skey_id,
    'e_skey_val',          ctx.e_skey_val,
    'e_skey_sig',          ctx.e_skey_sig,
    'fdid',                ctx.fdid,
    'expid',               ctx.expid,
    'access_session_id',   getAccessSessionId(store, device),
    'tos_version',         '5',
    'reg_client_event_ts', String(Date.now())
  );

  if (path === '/exist') {
    pairs.push(
      'offline_ab',           buildIosOfflineAb(store),
      'push_token',           ctx.pushToken ? percentEncodeAllBytes(ctx.pushToken) : null, // null → dropped
      'recovery_token_error', '-25300',
      'token',                ctx.token,
      'client_metrics',       '%7B%7D',
      'ios_id',               getIosId(store)
    );
  } else if (path === '/code') {
    pairs.push(
      'method', pairValue(extraPairs, 'method') || store.codeMethod || 'sms',
      'ios_id', getIosId(store),
      'token',  ctx.token
    );
  } else if (path === '/register') {
    pairs.push(
      'code',    pairValue(extraPairs, 'code'),
      'entered', '1',
      'ios_id',  getIosId(store)
    );
  } else {
    // /security, /challenge, /consent, /device_logout_*: what the step itself
    // has to say, which is the whole point of the request.
    if (extraPairs) pairs.push(...extraPairs);
    pairs.push('ios_id', getIosId(store));
    if (path.startsWith('/device_logout_')) pairs.push('token', ctx.token);
  }

  pairs.push(
    'id', toUrlHex(store.identityId),
    't',  String(Math.floor(Date.now() / 1000))
  );
  return pairs;
}

async function buildPayload(store, waVersion, useToken, extraPairs, path) {
  const { cc, national } = parsePhone(store.phoneNumber);
  const meta   = getCountryMeta(cc, store);
  const device = store.device || getDeviceConfig();
  const token  = useToken ? computeToken(waVersion, national, device) : null;
  // Android formats fdid lowercase, iOS uppercase (matches the native clients).
  const fdid   = device.os === 'android'
    ? store.fdid.toLowerCase()
    : store.fdid.toUpperCase();

  const authKeyRaw  = stripKeyPrefix(store.noiseKeyPair.public);
  // Attestation fields: empty unless WA_FRIDA_HOST is set. The Play Integrity
  // requestHash is the raw public authkey in URL-safe base64 — the native
  // client derives the nonce from Base64.encodeToString(authkey, 3), so it is
  // the key itself, not a hash of it.
  const nonceB64 = attestation.toBase64Url(authKeyRaw);
  // Push token from the platform's own transport (FCM / APNs), cached on the
  // store; null on failure, which just drops the field.
  const pushToken = await pushClientFor(device).getPushToken(store, device);

  // iOS builds its body in the native per-endpoint order and carries none of the
  // Android device/attestation fields. Branch out before the Android-only
  // attestation and _ga/_gi caching below.
  if (device.os !== 'android') {
    const iosCtx = {
      cc, national, meta, fdid,
      // iOS encodes the Signal key bundle with URL-safe base64 that KEEPS the
      // `=`/`==` padding (verified against a real-device capture, WA 2.26.48.76):
      // authkey, e_regid, e_keytype, e_ident, e_skey_id, e_skey_val, e_skey_sig
      // all arrive padded. Only expid uses the unpadded form. Android keeps the
      // RawURL (no-pad) encoding via its own path and is untouched here.
      authkey:    toBase64Url(stripKeyPrefix(store.noiseKeyPair.public)),
      vname:      buildVerifiedNameCertificate(store, device),
      e_regid:    toBase64Url(intToBytes(store.registrationId, 4)),
      e_keytype:  toBase64Url(Buffer.from([SIGNAL_KEY_TYPE])),
      e_ident:    toBase64Url(stripKeyPrefix(store.identityKeyPair.public)),
      e_skey_id:  toBase64Url(intToBytes(store.signedPreKey.id, 3)),
      e_skey_val: toBase64Url(stripKeyPrefix(store.signedPreKey.public)),
      e_skey_sig: toBase64Url(store.signedPreKey.signature),
      expid:      toBase64UrlNoPad(store.deviceId),
      // token rides on /exist and /code (never /register); computed here so the
      // per-path builder can place it in the native slot.
      token:      computeToken(waVersion, national, device),
      pushToken:  pushToken || null
    };
    return buildForm(buildIosPayloadPairs(store, device, path, iosCtx, extraPairs));
  }

  const apkMaterial = device.os === 'android' ? tryLoadAndroidMaterial(device) : null;
  const install     = apkMaterial ? getInstallIdentity(store, device, apkMaterial.packageName) : null;
  // _ga and _gi are each one value per registration: the app sends the same
  // blob on /code and /register, redrawing only gpia, _gg and _gs. Cache both so
  // the pair of requests carries identical bytes, as a real client does.
  if (device.os === 'android' && !store._gaToken) {
    store._gaToken = attestation.generateGaToken(authKeyRaw);
  }
  if (device.os === 'android' && !store._giToken && apkMaterial && install) {
    store._giToken = attestation.generateGiToken(authKeyRaw, apkMaterial, install);
  }
  const attestFields = await attestation.attestationFields(device, nonceB64, {
    pushToken,
    authKeyRaw,
    apkMaterial,
    install,
    ga: store._gaToken,
    gi: store._giToken
  });

  const basePairs = [
    'cc',                cc,
    'in',                national,
    'rc',                String(RELEASE_CHANNEL),
    'lg',                meta.lg,
    'lc',                meta.lc,
    'authkey',           toBase64UrlNoPad(stripKeyPrefix(store.noiseKeyPair.public)),
    // Business only (null is dropped).
    'vname',             buildVerifiedNameCertificate(store, device),
    'e_regid',           toBase64UrlNoPad(intToBytes(store.registrationId, 4)),
    'e_keytype',         toBase64UrlNoPad(Buffer.from([SIGNAL_KEY_TYPE])),
    'e_ident',           toBase64UrlNoPad(stripKeyPrefix(store.identityKeyPair.public)),
    'e_skey_id',         toBase64UrlNoPad(intToBytes(store.signedPreKey.id, 3)),
    'e_skey_val',        toBase64UrlNoPad(stripKeyPrefix(store.signedPreKey.public)),
    'e_skey_sig',        toBase64UrlNoPad(store.signedPreKey.signature),
    'fdid',              fdid,
    'expid',             toBase64UrlNoPad(store.deviceId),
    'id',                percentEncode(store.identityId),
    'access_session_id', getAccessSessionId(store),
    'token',             token,
    ...attestFields
  ];
  const extra    = extraPairs || (path === '/exist' ? getExistDeviceParameters(store, meta, device) : null);
  const allPairs = extra ? basePairs.concat(extra) : basePairs;
  // Native field order (part of the fingerprint).
  return buildForm(reorderRegistrationPairs(allPairs, path, device));
}

// ---------- Encryption (AES-256-GCM, ephemeral X25519) ----------

function encryptPayload(plaintext) {
  const seed = crypto.randomBytes(32);
  const ephKp = curveJs.generateKeyPair(seed);
  const ephemeralPub = Buffer.from(ephKp.public);
  const sharedKey    = Buffer.from(curveJs.sharedKey(ephKp.private, REGISTRATION_PUBLIC_KEY));

  const iv = Buffer.alloc(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', sharedKey, iv);
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return toBase64Url(Buffer.concat([ephemeralPub, enc, tag]));
}

// ---------- HTTP ----------

function httpPost(path, body, waVersion, authHeader, device, query) {
  const proxy = socksProxyUrl();
  if (proxy) return httpPostViaSocks(path, body, waVersion, proxy, authHeader, device, query);

  return new Promise((resolve, reject) => {
    const bodyBuf = Buffer.from(body, 'utf8');
    const from    = device || getDeviceConfig();
    const headers = requestHeaders(from,
      registrationHeaders(from, waVersion, { friendlyName: iosFriendlyName(path) }),
      bodyBuf.length, 'v.whatsapp.net', authHeader);
    // Params go both as the URL query and encrypted in ENC.
    const opts = {
      hostname: 'v.whatsapp.net',
      port: 443,
      path: query ? '/v2' + path + '?' + query : '/v2' + path,
      method: 'POST',
      timeout: 20000,
      headers
    };
    const req = https.request(opts, (res) => {
      const chunks = [];
      res.on('data', d => chunks.push(d));
      res.on('end', () => {
        const encoding = String(res.headers['content-encoding'] || '');
        let buf = Buffer.concat(chunks);
        if (/gzip/i.test(encoding)) {
          try { buf = zlib.gunzipSync(buf); } catch (_) { /* keep raw */ }
        }
        const text = buf.toString('utf8');
        if (res.statusCode !== 200) {
          return reject(new Boom(`HTTP ${res.statusCode} ${path}: ${text}`, { statusCode: statusFrom(res.statusCode) }));
        }
        try { resolve(JSON.parse(text)); }
        catch (_) { resolve({ raw: text }); }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Boom(`HTTPS timeout on ${path}`, { statusCode: 408 })); });
    req.write(bodyBuf);
    req.end();
  });
}

async function sendRequest(path, store, waVersion, useToken, extraPairs) {
  const plaintext = await buildPayload(store, waVersion, useToken, extraPairs, path);
  return sendEncrypted(path, plaintext, store, waVersion);
}

// ENC as the platform writes it: Android without base64 padding, iOS with it
// escaped ("=" as %3D), as the real-device capture shows on every request.
function buildEncBody(enc, device, bodyAttestation) {
  const value = device.os === 'android' ? enc.replace(/=+$/, '') : enc.replace(/=/g, '%3D');
  return 'ENC=' + value + (bodyAttestation ? '&H=' + bodyAttestation : '');
}

/** Encrypt a built form body and post it (funnel endpoints call this directly). */
async function sendEncrypted(path, plaintext, store, waVersion) {
  const device  = store.device || getDeviceConfig();
  // base64url ENC payload (no prefix). Android signs the string it sends, so its
  // padding goes before the attestation below, not after.
  let enc = encryptPayload(plaintext);
  if (device.os === 'android') enc = enc.replace(/=+$/, '');

  // Body attestation (&H= plus an Authorization header); skipped unless Frida is configured.
  const bodyAtt = await attestation.attestBody(enc, device, {
    noisePubB64: stripKeyPrefix(store.noiseKeyPair.public).toString('base64')
  });
  const body = buildEncBody(enc, device, bodyAtt.bodyAttestation);

  _whaDbg('[DBG] REG → ' + path + ' (' + body.length + ' bytes' +
    (bodyAtt.bodyAttestation ? ', attested' : '') + ')');
  // Mirror the plaintext into the URL query, only for Android /code and /register.
  const mirrorQuery = device.os === 'android' && (path === '/code' || path === '/register');
  const result = await httpPost(path, body, waVersion, bodyAtt.authorizationHeader, device,
    mirrorQuery ? plaintext : undefined);
  _whaDbg('[DBG] REG ← ' + path + ' ' +
    (result && result.status ? result.status : JSON.stringify(result).slice(0, 120)) +
    (result && result.reason ? ' reason=' + result.reason : ''));
  return result;
}

// Pacing
// Random human-like pauses between steps (a range, never a fixed delay):
const PACING_RANGES_MS = {
  enter_number:   [1800, 5200],
  confirm_number: [1200, 3600],
  retry_code:     [2800, 7500],
  switch_method:  [2000, 5000]
};

function pacingEnabled() {
  return process.env.WA_REG_PACING !== '0';
}

function humanPause(kind) {
  const range = PACING_RANGES_MS[kind];
  if (!range || !pacingEnabled()) return Promise.resolve();
  const ms = range[0] + Math.floor(Math.random() * (range[1] - range[0] + 1));
  _whaDbg('[DBG] REG pacing ' + kind + ' ' + ms + 'ms');
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------- Funnel telemetry ----------
// Screen events to /client_log (and /pre_pn_client_log before the number), as
// the native client sends. Fire-and-forget; WA_FUNNEL_LOG=0 disables it.

function funnelEnabled() {
  return process.env.WA_FUNNEL_LOG !== '0';
}

// verify_<method>, or enter_number before any request.
function currentVerifyScreen(store) {
  return store._lastRequestedMethod ? 'verify_' + store._lastRequestedMethod : 'enter_number';
}

// A signed pseudo-random trace id, like the native client's trace_id_int
// (a 16-ish digit integer, roughly half of them negative on the wire).
function newTraceId() {
  const n = Math.floor(Math.random() * 9e15);
  return (Math.random() < 0.5 ? '-' : '') + n;
}

// The device's own region. The native client reports the handset locale's
// country here (independent of the number); we fall back to the interface
// locale country when nothing better is known.
function funnelDeviceCountry(meta) {
  return (process.env.WA_DEVICE_COUNTRY || (meta && meta.lc) || 'US');
}

// The Signal key bundle, encoded exactly as the registration body encodes it:
// iOS keeps base64 padding, Android uses RawURL (no padding); expid is always
// unpadded. Returned as a flat [k, v, …] list in the native field order.
function signalBundlePairs(store, device) {
  const b64 = device.os === 'android' ? toBase64UrlNoPad : toBase64Url;
  return [
    'authkey',    b64(stripKeyPrefix(store.noiseKeyPair.public)),
    'e_regid',    b64(intToBytes(store.registrationId, 4)),
    'e_keytype',  b64(Buffer.from([SIGNAL_KEY_TYPE])),
    'e_ident',    b64(stripKeyPrefix(store.identityKeyPair.public)),
    'e_skey_id',  b64(intToBytes(store.signedPreKey.id, 3)),
    'e_skey_val', b64(stripKeyPrefix(store.signedPreKey.public)),
    'e_skey_sig', b64(store.signedPreKey.signature)
  ];
}

// /client_log — the post-number funnel event. Native field order (real-device
// capture, WA 2.26.48.76): the full registration identity (cc, in, type, rc,
// locale, the Signal bundle, fdid, expid, access_session_id, tos_version,
// reg_client_event_ts), then the screen triple and event_name, then
// trace_id_int, is_foldable_device, the optional ab_* fields, access_funnel_type
// and t. No `id` field here — that is a /exist|/code|/register-only parameter.
function buildFunnelBody(store, currentScreen, actionTaken, eventName) {
  const { cc, national } = parsePhone(store.phoneNumber);
  const device = store.device || getDeviceConfig();
  const meta   = getCountryMeta(cc, store);
  const fdid   = device.os === 'android'
    ? store.fdid.toLowerCase()
    : store.fdid.toUpperCase();

  // The capture-verified funnel body below is iOS-only. Android has no capture
  // of its own: it carries the identifiers the reverse-engineering notes place
  // in it (id, backup_token, access_session_id, advertising_id), in the phone's
  // own locale, and no Signal bundle.
  if (device.os === 'android') {
    return buildForm([
      'cc',              cc,
      'in',              national,
      'lg',              meta.lg,
      'lc',              meta.lc,
      'expid',           toBase64UrlNoPad(store.deviceId),
      'fdid',            fdid,
      'id',              percentEncode(store.identityId),
      'backup_token',    store.backupToken ? percentEncode(store.backupToken) : null,
      'access_session_id', getAccessSessionId(store, device),
      'advertising_id',  EU_REGION_CCS.has(cc) ? null : (store.advertisingId || null),
      'current_screen',  currentScreen,
      'previous_screen', store._funnelPreviousScreen || '',
      'action_taken',    actionTaken,
      'event_name',      eventName
    ]);
  }

  // The native client sends tos_version on the funnel events fired BEFORE
  // <success>, but drops it from the post-success completion events
  // (account_verification_complete / account_registration_complete).
  const postRegister = /^account_(verification|registration)_complete$/.test(eventName);

  const pairs = [
    'cc',                  cc,
    'in',                  national,
    'type',                '0',
    'rc',                  String(RELEASE_CHANNEL),
    'lg',                  meta.lg,
    'lc',                  meta.lc,
    ...signalBundlePairs(store, device),
    'fdid',                fdid,
    'expid',               toBase64UrlNoPad(store.deviceId),
    'access_session_id',   getAccessSessionId(store, device)
  ];
  if (!postRegister) pairs.push('tos_version', '5');
  pairs.push(
    'reg_client_event_ts', String(Date.now()),
    'current_screen',      currentScreen,
    'previous_screen',     store._funnelPreviousScreen || '',
    'action_taken',        actionTaken,
    'event_name',          eventName,
    'trace_id_int',        newTraceId(),
    'is_foldable_device',  '0'
  );
  // ab_key arrives only once the ABProp config has been pulled; absent before.
  if (store._abKey) pairs.push('ab_key', store._abKey);
  pairs.push(
    'access_funnel_type', 'wa',
    't',                  String(Math.floor(Date.now() / 1000))
  );
  return buildForm(pairs);
}

async function sendFunnelLog(store, waVersion, currentScreen, actionTaken, eventName) {
  if (!funnelEnabled()) return;
  try {
    _whaDbg('[DBG] REG funnel ' + (store._funnelPreviousScreen || '—') + ' → ' +
      currentScreen + '  ' + actionTaken + '/' + eventName);
    await sendEncrypted('/client_log',
      buildFunnelBody(store, currentScreen, actionTaken, eventName), store, waVersion);
    store._funnelPreviousScreen = currentScreen;
  } catch (err) {
    _whaDbg('[DBG] REG funnel log failed (' + currentScreen + '/' + actionTaken + '): ' +
      (err && err.message));
  }
}

// /pre_pn_client_log — the pre-number funnel event. Native field order: locale
// and rc, expid, fdid, access_session_id, reg_client_event_ts, device_country,
// then event_name ahead of the screen triple, the optional ab_key, and
// access_funnel_type. No cc/in (number not entered yet), no Signal bundle,
// no `id`.
function buildPrePnFunnelBody(store, actionTaken, eventName, currentScreen, previousScreen) {
  const device = store.device || getDeviceConfig();
  const { cc } = parsePhone(store.phoneNumber);
  const meta   = getCountryMeta(cc, store);
  const fdid   = device.os === 'android'
    ? store.fdid.toLowerCase()
    : store.fdid.toUpperCase();

  // Android: `id` belongs to a number, and none has been entered yet.
  if (device.os === 'android') {
    return buildForm([
      'lg',              meta.lg,
      'lc',              meta.lc,
      'expid',           toBase64UrlNoPad(store.deviceId),
      'fdid',            fdid,
      'access_session_id', getAccessSessionId(store, device),
      'current_screen',  'enter_number',
      'previous_screen', '',
      'action_taken',    actionTaken,
      'event_name',      eventName
    ]);
  }

  const pairs = [
    'lg',                  meta.lg,
    'lc',                  meta.lc,
    'rc',                  String(RELEASE_CHANNEL),
    'expid',               toBase64UrlNoPad(store.deviceId),
    'fdid',                fdid,
    'access_session_id',   getAccessSessionId(store, device),
    'reg_client_event_ts', String(Date.now()),
    'device_country',      funnelDeviceCountry(meta),
    'event_name',          eventName,
    'current_screen',      currentScreen || 'enter_number',
    'previous_screen',     previousScreen || '',
    'action_taken',        actionTaken
  ];
  if (store._abKey) pairs.push('ab_key', store._abKey);
  pairs.push('access_funnel_type', 'wa');
  return buildForm(pairs);
}

async function sendPrePnFunnelLog(store, waVersion, actionTaken, eventName,
                                  currentScreen, previousScreen) {
  if (!funnelEnabled()) return;
  try {
    _whaDbg('[DBG] REG funnel (pre-pn)  ' + actionTaken + '/' + eventName);
    await sendEncrypted('/pre_pn_client_log',
      buildPrePnFunnelBody(store, actionTaken, eventName, currentScreen, previousScreen),
      store, waVersion);
  } catch (err) {
    _whaDbg('[DBG] REG pre-pn funnel log failed: ' + (err && err.message));
  }
}

// ---------- Challenge and two-factor ----------

/** A captcha is a reply carrying an image or an audio blob to be solved. */
function hasChallenge(response) {
  if (!response) return false;
  return !!((response.image_blob && String(response.image_blob).length) ||
            (response.audio_blob && String(response.audio_blob).length));
}

/** Three spellings of the same demand, all of them still in use. */
function is2FARequired(response) {
  const reason = response && response.reason;
  if (!reason) return false;
  const r = String(reason).toLowerCase();
  return r === '2fa_required' || r === 'security_code' || r === 'two_factor_required';
}

/** Decode base64 or base64url (the server has used both); null if empty. */
function decodeOrNull(b64) {
  if (!b64) return null;
  const str = String(b64);
  if (!str.length) return null;
  for (const alphabet of ['base64', 'base64url']) {
    try {
      const out = Buffer.from(str, alphabet);
      if (out.length) return out;
    } catch (_) {}
  }
  return null;
}

function isSuccessful(status) {
  return status === 'ok' || status === 'sent' || status === 'verified';
}

function normalizeCodeResult(code) {
  return String(code == null ? '' : code).replace(/[\s\-]/g, '').replace(/\D/g, '');
}

// Flash call: the code is the trailing digits of the missed call's number,
// typed by the user in any format. Default length 6 (WA_FLASH_CODE_LEN overrides).
const FLASH_CODE_LENGTH = 6;
// The server counts from its own side; this close to the limit, in seconds, is late.
const FLASH_TIME_MARGIN = 5;

function flashCodeLength() {
  const raw = parseInt(process.env.WA_FLASH_CODE_LEN, 10);
  return raw > 0 ? raw : FLASH_CODE_LENGTH;
}

// Apply the server's cli_filter regex (e.g. "(.*)373(.*)") and return the last
// group with digits; null if missing, invalid or no match.
// `want`: how many digits the code has. The filter is greedy, so a prefix that
// comes back inside the code cuts it short: then the first one is the prefix.
function applyFlashFilter(digits, filter, want) {
  if (!filter) return null;
  let re;
  try { re = new RegExp(String(filter)); } catch (_) { return null; }
  const group = lastDigitGroup(re.exec(digits));
  if (!group || !(want > 0) || group.length >= want) return group;
  const lazy = lastDigitGroup(new RegExp(String(filter).replace(/^(\^?\(\.[*+])(?!\?)/, '$1?')).exec(digits));
  return lazy && lazy.length >= want ? lazy : group;
}

function lastDigitGroup(m) {
  if (!m) return null;
  for (let i = m.length - 1; i >= 1; i--) {
    const g = m[i] && m[i].replace(/\D/g, '');
    if (g) return g;
  }
  return null;
}

// `opts`: a length or { length, filter }. Filter picks the digits, length trims them.
function flashCodeFromCallerId(input, opts) {
  const digits = normalizeCodeResult(input);
  const o      = (opts && typeof opts === 'object') ? opts : { length: opts };
  const want   = Number(o.length) > 0 ? Number(o.length) : flashCodeLength();

  const filtered = applyFlashFilter(digits, o.filter, want);
  const base     = (filtered && filtered.length) ? filtered : digits;

  // Already short enough: leave it.
  return base.length > want ? base.slice(-want) : base;
}

// Is this the number the /code reply announced: cli_prefix and cli_match_length
// more digits at its end? By the filter alone when the reply gave no length.
function isFlashCaller(store, number) {
  const digits = normalizeCodeResult(number);
  const prefix = String(store.flashCliPrefix || '');
  const after  = Number(store.flashMatchLength) || 0;
  if (!prefix || !after) return !!applyFlashFilter(digits, store.flashCliFilter);
  const end = digits.slice(-(prefix.length + after));
  return end.length === prefix.length + after && end.startsWith(prefix);
}

// The code /register receives; flash calls get their digits extracted.
// The method comes from the session (opts.method overrides).
function codeForSubmission(store, code, opts) {
  const pending = String(
    (opts && opts.method) || (store && store.codeMethod) || ''
  ).toLowerCase();
  if (pending !== 'flash') return normalizeCodeResult(code);

  // Length: env, then opts, then the server's value, then the default.
  const envLen = parseInt(process.env.WA_FLASH_CODE_LEN, 10);
  const length = envLen > 0 ? envLen
               : (opts && Number(opts.flashCodeLen) > 0 ? Number(opts.flashCodeLen)
               : (store && Number(store.flashCodeLength) > 0 ? Number(store.flashCodeLength) : 0));
  // Filter: opts.flashFilter or the server's cli_filter.
  const filter = (opts && opts.flashFilter) || (store && store.flashCliFilter) || null;

  return flashCodeFromCallerId(code, { length, filter });
}

// Use the number the server registered (e.g. Brazil's extra ninth digit differs).
function adoptCanonicalNumber(store, result) {
  const canonical = result.login ? String(result.login).replace(/\D/g, '') : null;
  // The route for the first connection comes with the registration.
  if (result.edge_routing_info) keepRoutingInfo(store, Buffer.from(String(result.edge_routing_info), 'base64'));
  if (canonical && canonical !== String(store.phoneNumber)) {
    result.canonicalPhoneNumber = canonical;
    result.typedPhoneNumber     = String(store.phoneNumber);
    store.phoneNumber           = canonical;
  }
  return result;
}

/**
 * Solve captchas until the server stops asking (a wrong answer brings a new
 * one).
 */
async function handleChallenge(store, waVersion, initial, opts, state) {
  const screen = currentVerifyScreen(store);
  await sendFunnelLog(store, waVersion, screen, 'challenge_shown', 'captcha_shown');

  let response = initial;
  for (;;) {
    const image = decodeOrNull(response.image_blob);
    const audio = decodeOrNull(response.audio_blob);

    let answer = null;
    if (typeof opts.solveCaptcha === 'function') {
      answer = await opts.solveCaptcha({ image, audio, response });
    }
    if (!answer) {
      await sendFunnelLog(store, waVersion, screen, 'challenge_abandoned', 'captcha_abandoned');
      const err = new Boom(
        'Registration needs a CAPTCHA solved' +
        (typeof opts.solveCaptcha === 'function'
          ? ', and the solveCaptcha handler returned nothing.'
          : ', and no solveCaptcha handler was given.\n' +
            '  Pass one to verifyCode: verifyCode(store, code, { solveCaptcha: async ({ image, audio }) => "…" }).\n' +
            '  image and audio are Buffers, or null when that variant was not sent.'), { statusCode: 403 }
      );
      err.captcha = { image, audio };
      err.raw     = response;
      throw err;
    }

    await sendFunnelLog(store, waVersion, screen, 'challenge_submitted', 'captcha_submitted');
    response = await sendRequest('/challenge', store, waVersion, true,
      ['code', normalizeCodeResult(answer)]);

    if (isSuccessful(response.status)) {
      await sendFunnelLog(store, waVersion, 'account_verification_complete',
        'challenge_submitted', 'captcha_success');
      return adoptCanonicalNumber(store, response);
    }
    if (hasChallenge(response)) {
      await sendFunnelLog(store, waVersion, screen, 'challenge_retry', 'captcha_retry');
      continue;                                   // wrong answer, another one
    }
    const settled = await settle(store, waVersion, response, opts, state);
    if (settled) return settled;

    const err = new Boom('Registration CAPTCHA refused: ' +
      (response.reason || response.status || JSON.stringify(response)), { statusCode: 403 });
    err.raw = response;
    throw err;
  }
}

// What every step after the code carries besides its own answer (Android).
function stepFields(store) {
  const device = store.device || getDeviceConfig();
  if (device.os !== 'android') return [];
  const { cc } = parsePhone(store.phoneNumber);
  return [
    'backup_token',   store.backupToken ? percentEncode(store.backupToken) : null,
    'advertising_id', EU_REGION_CCS.has(cc) ? null : (store.advertisingId || null)
  ];
}

/** Submit the account's two-step PIN; throws without a twoFactorPin handler. */
async function handle2FA(store, waVersion, opts, state) {
  await sendFunnelLog(store, waVersion, 'verify_twofac', 'twofac_shown', 'twofac_prompt_shown');

  const reset = Steps.pinResetState(store);
  let pin = null;
  if (typeof opts.twoFactorPin === 'function') pin = await opts.twoFactorPin({ reset });
  if (pin && typeof pin === 'object' && pin.reset) return resetTwoFactorPin(store, opts, state);
  if (!pin) {
    await sendFunnelLog(store, waVersion, 'verify_twofac', 'twofac_abandoned', 'twofac_abandoned');
    const err = new Boom(
      'This number has two-step verification switched on and the registration ' +
      'needs its PIN' +
      (typeof opts.twoFactorPin === 'function'
        ? ', but the twoFactorPin handler returned nothing.'
        : '.\n  Pass one to verifyCode: verifyCode(store, code, { twoFactorPin: async () => "123456" }).\n' +
          '  It is the six-digit PIN set on the phone under Settings → Account → Two-step verification.') +
      (reset.state === 'ready' ? '\n  Forgotten: it can be reset now, with resetTwoFactorPin(store).'
        : reset.state === 'wait' ? '\n  Forgotten: WhatsApp allows a reset in ' + Steps.inWords(reset.waitMs) + '.' : ''), { statusCode: 401 }
    );
    err.reset = reset;
    throw err;
  }

  await sendFunnelLog(store, waVersion, 'verify_twofac', 'twofac_submitted', 'twofac_submitted');
  const typed    = normalizeCodeResult(pin);
  const android  = (store.device || getDeviceConfig()).os === 'android';
  const response = await sendRequest('/security', store, waVersion, true,
    ['code', typed, ...(android ? ['reset', ''] : []), ...stepFields(store)]);

  if (isSuccessful(response.status)) {
    await sendFunnelLog(store, waVersion, 'account_verification_complete',
      'twofac_submitted', 'twofac_success');
    store.pinReset = null;
    return adoptCanonicalNumber(store, response);
  }
  // A consent asked for after the PIN is given along with it.
  if (!is2FARequired(response)) {
    const settled = await settle(store, waVersion, response, opts, Object.assign(state || {}, { pin: typed }));
    if (settled) return settled;
  }
  Steps.rememberPinReset(store, response);
  throw Steps.refusal('Two-step verification PIN refused', response, 401);
}

/**
 * The PIN is forgotten: ask WhatsApp to take it off the account. Only once the
 * wait it gave is over, and what the account still had to receive can be lost,
 * so nothing here does it on its own.
 *
 * @param {object} store   the session whose code was just confirmed
 * @param {object} [opts]  { mode, force, ...RegistrationOptions }. `mode` is the
 *                         word sent as `reset`; the server's own by default
 */
async function resetTwoFactorPin(store, opts, state) {
  opts = opts || {};
  const known = Steps.pinResetState(store);
  const stop  = (text, statusCode) => {
    const err = new Boom('The PIN cannot be reset: ' + text, { statusCode });
    err.reset = known;
    return err;
  };
  if (known.state === 'unknown') {
    throw stop('WhatsApp has not said yet when it can be. Confirm the code first; the answer that asks for the PIN says it.', 409);
  }
  if (known.state === 'not_allowed') throw stop('WhatsApp does not allow it for this number.', 403);
  if (known.state === 'expired')     throw stop('the permission for it ran out. Ask for a new code and confirm it.', 410);
  if (known.state === 'wait' && !opts.force) throw stop('WhatsApp allows it in ' + Steps.inWords(known.waitMs) + '.', 425);

  const device = deviceForRegistration(store, opts);
  await ensureAndroidMaterial(opts, device);
  const waVersion = await fetchWaVersion(device);
  store.version = waVersion;
  store.device  = device;

  const { token, method } = store.pinReset;
  const response = await sendRequest('/security', store, waVersion, false, [
    'reset',      percentEncode(opts.mode || method || 'wipe'),
    'wipe_token', token ? percentEncode(token) : null,
    ...stepFields(store)
  ]);
  if (isSuccessful(response.status)) store.pinReset = null;
  const settled = is2FARequired(response) ? null : await settle(store, waVersion, response, opts, state);
  if (settled) return settled;
  Steps.rememberPinReset(store, response);
  throw Steps.refusal('The PIN was not reset', response, 403);
}

// The number is in use on another phone: WhatsApp shows a notice there, and the
// answer given on it is asked for until it comes.
async function handleOldPhone(store, waVersion, response, opts, state) {
  if (opts.accountDefence === 'code') return handleAnotherCode(store, waVersion, response, opts, state);
  const say    = progress(opts);
  const fields = stepFields(store);

  let r = await sendRequest('/device_logout_send', store, waVersion, true, fields);
  // Asked for a moment ago: the notice is there already.
  if (!isSuccessful(r.status) && !/^too_(recent|many)$/.test(Steps.reasonOf(r))) {
    if (Steps.stepOf(r) !== 'fail' && Steps.stepOf(r) !== 'confirm') return settle(store, waVersion, r, opts, state);
    say('WhatsApp does not offer the confirmation on the old phone (' + (r.reason || r.status) + '), so another code is asked for');
    return handleAnotherCode(store, waVersion, response, opts, state);
  }

  say('this number is active on another phone: open WhatsApp there and confirm that it moves here');
  const limit = Number(opts.confirmTimeoutMs) > 0 ? Number(opts.confirmTimeoutMs) : Steps.CONFIRM_TIMEOUT_MS;
  const until = Date.now() + limit;
  const android = (store.device || getDeviceConfig()).os === 'android';
  const asked = android ? [...fields, 'mistyped', store.phonePermission ? '0' : '7', 'reason', ''] : fields;
  let lost = 0;
  for (;;) {
    const wait = (Number(r && r.retry_after) > 0 ? Number(r.retry_after) : Steps.CONFIRM_POLL_S) * 1000;
    if (Date.now() + wait > until) break;
    await new Promise(resolve => setTimeout(resolve, wait));
    try { r = await sendRequest('/device_logout_fetch', store, waVersion, true, asked); lost = 0; }
    catch (err) {
      if (++lost >= 5) throw err;
      _whaDbg('[DBG] REG old phone: ' + (err && err.message));
      continue;
    }
    if (isSuccessful(r.status)) return adoptCanonicalNumber(store, r);
    const reason = Steps.reasonOf(r);
    if (reason === 'not_allowed') throw Steps.refusal('The move was not confirmed on the old phone', r, 403);
    if (/^(captcha|pin|consent)$/.test(Steps.stepOf(r))) return settle(store, waVersion, r, opts, state);
  }
  throw new Boom('Nobody confirmed on the old phone within ' + Steps.inWords(limit) + '.\n' +
    '  Confirm the code again to wait once more, or ask for a second code instead: { accountDefence: "code" }.', { statusCode: 408 });
}

// The server wants a code by another way: ask for it, and go on with it when
// the caller can give it now.
async function handleAnotherCode(store, waVersion, response, opts, state) {
  const reason = Steps.reasonOf(response);
  const method = Steps.nextCodeMethod(response, state.tried, store.device);
  if (!method) throw Steps.refusal('Verification failed', response, 409);

  state.tried.push(method);
  progress(opts)('WhatsApp wants ' + (reason === 'sms_required' ? 'the code by SMS' : 'another code') +
    ' (' + reason + '): asking for it by ' + method);
  await humanPause('switch_method');
  const sent = await requestSmsCode(store, method, opts);
  if (sent && sent.verified) return sent;

  const by   = store.codeMethod || method;
  const code = typeof opts.nextCode === 'function'
    ? await opts.nextCode({ method: by, reason, response: sent }) : null;
  if (!code) {
    const err = new Boom('The number is not registered yet: WhatsApp wants another code, and it was asked for by ' + by + '.\n' +
      '  Confirm it the same way when it arrives.', { statusCode: 409 });
    err.reason        = reason;
    err.codeRequested = true;
    err.method        = by;
    err.raw           = response;
    throw err;
  }
  return verifyCode(store, code, Object.assign({}, opts, { method: undefined }), state);
}

// A date of birth or another consent, on its own endpoint and without the code.
async function handleConsent(store, waVersion, response, opts, state) {
  const pending = String(response.pending || '').toLowerCase();
  const reason  = Steps.reasonOf(response);
  const android = (store.device || getDeviceConfig()).os === 'android';
  const asked   = (state.consents = (state.consents || 0) + 1);

  let answer = null;
  if (pending === 'app_store_age' || reason === 'app_store_age') {
    // The store's word on the user's age. There is no store here to give one.
    if (android && !state.ageSent) answer = { context: 'app_store_age', android_age_status: 'unknown' };
    state.ageSent = true;
  } else if (pending === 'dob' || (!pending && response.consent_id == null)) {
    // A fixed date is the same the second time; only a handler can change it.
    const given = typeof opts.dateOfBirth === 'function'
      ? (asked <= 3 ? await opts.dateOfBirth({ response }) : null)
      : (state.dobSent ? null : opts.dateOfBirth);
    if (given) { answer = { context: 'dob', dob: Steps.birthDate(given) }; state.dobSent = true; }
  }
  if (!answer && typeof opts.consent === 'function' && asked <= 3) {
    const given = await opts.consent({
      pending: pending || null, reason,
      consentId: response.consent_id, consentVersion: response.consent_version,
      jurisdiction: response.jurisdiction || null, ageSource: response.age_source || null, response
    });
    if (given) answer = Object.assign({ consent_id: response.consent_id, consent_version: response.consent_version }, given);
  }
  if (!answer) throw consentNeeded(store, response);

  const pairs = [];
  for (const [k, v] of Object.entries(answer)) if (v != null) pairs.push(k, percentEncode(String(v)));
  const { cc } = parsePhone(store.phoneNumber);
  const r = await sendRequest('/consent', store, waVersion, false, [
    ...pairs,
    'security_code', state.pin || null,
    ...stepFields(store),
    'tos_version', android && TOS_VERSION_CCS.has(cc) ? '5' : null
  ]);
  const settled = await settle(store, waVersion, r, opts, state);
  if (settled) return settled;
  throw Steps.refusal('Registration stopped at the age check', r, 403);
}

// What to say when there is nobody here to answer the consent.
function consentNeeded(store, result) {
  const reason    = result.reason || '';
  const dob       = String(result.pending || '').toLowerCase() === 'dob';
  const canonical = result.login ? String(result.login).replace(/\D/g, '') : null;
  const lines = [
    'Verification failed: WhatsApp wants ' + (dob ? 'a date of birth' : 'an age-consent signal') + ' for this number ' +
      'and will not finish the registration without one' +
      (result.pending ? ' (pending: ' + result.pending + ')' : '') + '.',
    '  The code itself was not refused — the account was found' +
      (canonical ? ', filed as +' + canonical : '') + '.'
  ];
  if (canonical && canonical !== String(store.phoneNumber)) {
    lines.push('  Note the digits: you typed +' + store.phoneNumber +
      ', WhatsApp keeps it as +' + canonical + '. Brazilian mobiles gained a ' +
      'ninth digit that WhatsApp did not adopt, and that alone is not the failure here.');
  }
  if (dob || !result.pending) {
    lines.push('  Give it with the code: verifyCode(store, code, { dateOfBirth: "1990-12-31" }).');
  }
  if (!dob) lines.push(
    '  Try registering as an Android device instead — that request carries the ' +
      'terms and education fields the iOS one has none of:',
    '      WA_OS=android wa registration --request-code ' + store.phoneNumber,
    '  If that is refused too, this number needs the real app once, on a phone, ' +
      'to clear the gate.'
  );
  const err = new Boom(lines.join('\n'), { statusCode: 403 });
  err.reason    = reason;
  err.pending   = result.pending || null;
  err.canonicalPhoneNumber = canonical;
  err.raw       = result;
  return err;
}

function progress(opts) {
  return (opts && opts.onProgress) || (m => _whaDbg('[DBG] REG ' + m));
}

/**
 * Follow the server from one answer to the next until the number is registered.
 * Null when the answer asks for nothing: then it is a plain refusal.
 */
async function settle(store, waVersion, response, opts, state) {
  state = state || {};
  if (!state.tried) state.tried = store.codeMethod ? [store.codeMethod] : [];
  state.steps = (state.steps || 0) + 1;
  Steps.rememberPinReset(store, response);
  const step = Steps.stepOf(response);
  if (step !== 'done' && step !== 'fail' && state.steps > Steps.MAX_STEPS) {
    throw Steps.refusal('WhatsApp keeps asking for another step', response, 409);
  }
  switch (step) {
    case 'done':    return adoptCanonicalNumber(store, response);
    case 'captcha': return handleChallenge(store, waVersion, response, opts, state);
    case 'pin':     return handle2FA(store, waVersion, opts, state);
    case 'confirm': return handleOldPhone(store, waVersion, response, opts, state);
    case 'code':    return handleAnotherCode(store, waVersion, response, opts, state);
    case 'consent': return handleConsent(store, waVersion, response, opts, state);
  }
  return null;
}

// ---------- Public API ----------

async function checkIfRegistered(store) {
  const waVersion = await fetchWaVersion(store.device || getDeviceConfig());
  return sendExist(store, waVersion);
}

// client_metrics counts the /exist requests apart from the codes asked for.
function sendExist(store, waVersion) {
  store.existAttempts = (store.existAttempts || 0) + 1;
  return sendRequest('/exist', store, waVersion, false, null);
}

/** Is a number active on WhatsApp? */
async function checkNumberStatus(phoneNumber) {
  const { createNewStore } = require('./Store');

  phoneNumber = String(phoneNumber).replace(/\D/g, '');
  const _device   = getDeviceConfig();
  const store     = createNewStore(phoneNumber);
  const waVersion = await fetchWaVersion(_device);
  const { cc }    = parsePhone(phoneNumber);
  const meta      = getCountryMeta(cc, store);

  function hasBlock(r) {
    return r && !!r.custom_block_screen;
  }

  function isCooldown(r) {
    if (!r) return false;
    const s = (r.status || '') + '|' + (r.reason || '');
    return /too_recent|too_many/.test(s);
  }

  async function tryCode(method) {
    try {
      const extra = getRequestVerificationCodeParameters(store, method, meta, _device, 1);
      return await sendRequest('/code', store, waVersion, true, extra);
    } catch (_) { return null; }
  }

  // ── Step 1: /exist ──────────────────────────────────────────────────────────
  let r;
  try {
    r = await sendExist(store, waVersion);
    if (r && r.status === 'ok') {
      return { active: true, usable: true, status: 'registered',
               note: 'Number is registered on WhatsApp.' };
    }
    if (r && r.custom_block_screen) {
      return { active: true, usable: false, status: 'registered_blocked',
               note: 'Number is active on WhatsApp but blocked from third-party clients.' };
    }
  } catch (_) {}

  // ── Step 2: /code wa_old ────────────────────────────────────────────────────
  r = await tryCode('wa_old');
  if (r) {
    if (r.status === 'sent' || r.status === 'ok') {
      return { active: true, usable: true, status: 'registered',
               note: 'Number is active on WhatsApp. Verification code delivered via WhatsApp.' };
    }
    if (hasBlock(r) || (r.status === 'fail' && r.custom_block_screen)) {
      return { active: true, usable: false, status: 'registered_blocked',
               note: 'Number is active on WhatsApp but blocked from third-party clients.' };
    }
    if (isCooldown(r)) {
      return { active: null, usable: null, status: 'cooldown',
               note: 'A verification code was recently sent. Wait 1-2 minutes and try again.' };
    }
  }

  // ── Step 3: /code sms ───────────────────────────────────────────────────────
  r = await tryCode('sms');
  if (r) {
    if (r.status === 'sent' || r.status === 'ok') {
      return { active: false, usable: true, status: 'not_registered',
               note: 'Number is NOT on WhatsApp. It can be registered. Verification SMS was sent.' };
    }
    if (hasBlock(r)) {
      return { active: true, usable: false, status: 'registered_blocked',
               note: 'Number is active on WhatsApp but blocked from third-party clients.' };
    }
    if (isCooldown(r)) {
      return { active: null, usable: null, status: 'cooldown',
               note: 'A verification code was recently sent. Wait 1-2 minutes and try again.' };
    }
  }

  return { active: null, usable: null, status: 'unknown',
           note: 'Could not determine status. Possible datacenter IP restriction. Try a residential proxy.' };
}

// ---------- assertRegistrationKeys ----------
// Up to two /exist attempts. true → keys are fresh; false → already registered.
async function assertRegistrationKeys(store, waVersion) {
  // Session-start event (before the number is known).
  await sendPrePnFunnelLog(store, waVersion, 'session_start', 'registration_session_start');
  // Typing the number.
  await humanPause('enter_number');
  await sendFunnelLog(store, waVersion, 'enter_number', 'exist_check', 'exist_attempt');

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (attempt > 0) await humanPause('retry_code');
      logDeviceIdentity('before /exist', store, waVersion);
      const result = await sendExist(store, waVersion);
      // reason === 'incorrect' → keys not found → fresh
      if (result && result.reason === 'incorrect') {
        await sendFunnelLog(store, waVersion, 'enter_number', 'exist_check', 'exist_success');
        return true;
      }
      // Any non-ok status on 2nd attempt → still treat as fresh (network/server glitch)
      if (attempt === 1 && result && result.status && result.status !== 'ok') {
        await sendFunnelLog(store, waVersion, 'enter_number', 'exist_check', 'exist_success');
        return true;
      }
    } catch (_) {
      // Network error = treat keys as fresh
      return true;
    }
  }

  await sendFunnelLog(store, waVersion, 'enter_number', 'exist_check', 'exist_failure');
  return false;
}

// Cap for a server that answers with a different reason every time.
const MAX_CODE_REQUEST_ATTEMPTS = 5;

// Save opts.name to the session; it is announced on first connect, not sent here.
function applyRegistrationName(store, opts) {
  if (!store || !opts || opts.name === undefined || opts.name === null) return;
  const { normalizePushName } = require('./Store');
  const clean = normalizePushName(opts.name);
  if (clean) {
    store.name = clean;
    store.pushName = clean;
    store.pendingPushName = clean;
  }
}

/**
 * Ask WhatsApp for a code. When the server wants another way than the one asked
 * for, it is followed there; `store.codeMethod` says how the code comes. A
 * result with `verified: true` needs no code any more: the number is registered.
 */
async function requestSmsCode(store, method, opts) {
  method = method || 'sms';
  opts   = opts   || {};
  applyRegistrationName(store, opts);
  // Before reading the version: on Android it comes from this APK.
  const _device   = deviceForRegistration(store, opts);
  // Flash is Android-only; refuse early instead of wasting an attempt.
  if (method === 'flash' && !(_device && _device.os === 'android')) {
    throw new Boom(
      'Flash call verification is Android-only — iOS has no API for reading an ' +
      'incoming call\'s number, so WhatsApp does not offer it there.\n' +
      '  Re-run as Android:  WA_OS=android wa registration --request-code ' +
      store.phoneNumber + ' --method flash' +
      (store.device && store.device.os === 'ios' && !store.registered
        ? '\n  A session started as an iPhone stays one: start this number over first.' : ''),
      { statusCode: 405 }
    );
  }

  await ensureAndroidMaterial(opts, _device);
  const waVersion = await fetchWaVersion(_device);
  store.version = waVersion;
  store.device  = _device;

  // Auto-fallback: if the primary method gets no_routes, try the alternate once.
  // sms → wa_old, wa_old → sms, voice → sms, email_otp → sms.
  const fallbackMethod = method === 'wa_old' ? 'sms'
    : (method === 'sms'       ? 'wa_old'
    : (method === 'email_otp' ? 'sms'
    : 'sms'));
  let autoFallbackDone = false;

  // Derive real MCC/MNC from the phone number being registered.
  const { cc: _regCc } = parsePhone(store.phoneNumber);
  const _regMeta       = getCountryMeta(_regCc, store);

  async function _tryMethod(m) {
    // Retry loop: success → return; too_recent → throw; no_routes → let the
    // caller fall back; block screen → throw; same error twice → throw; else retry.
    let lastReason = null;
    let attemptNum = 1;
    // "Is this your number?" sheet.
    await humanPause('confirm_number');
    while (true) {
      // Rebuilt per attempt. client_metrics counts every code this install has
      // asked for, not the tries of this call.
      store.codeAttempts = (store.codeAttempts || 0) + 1;
      if (m === 'flash') store.phonePermission = true;
      const extra = getRequestVerificationCodeParameters(store, m, _regMeta, _device, store.codeAttempts);

      // Record the method first: later events are named after it.
      store._lastRequestedMethod = m;
      const verifyScreen = currentVerifyScreen(store);
      await sendFunnelLog(store, waVersion, verifyScreen, 'request_code', 'request_code_attempt');

      logDeviceIdentity('before /code', store, waVersion);
      const sentAt = Date.now();
      const result = await sendRequest('/code', store, waVersion, true, extra);

      const status = result.status;
      if (status === 'ok' || status === 'sent') {
        // Save the method that actually worked (confirmation runs separately).
        store.codeMethod = m;

        // Save what the flash reply says about the calling number and the time
        // left, for the confirmation and the CLI.
        if (m === 'flash') {
          const srvLen = Number(result.length);
          store.flashCliFilter  = result.cli_filter || null;
          store.flashCliPrefix  = result.cli_prefix || null;
          store.flashCliCc      = result.cli_cc     || null;
          store.flashCodeLength = srvLen > 0 ? srvLen : null;
          store.flashMatchLength = Number(result.cli_match_length) > 0 ? Number(result.cli_match_length) : null;
          store.flashSentAt     = sentAt;
          store.flashTimeout    = Number(result.flash_timeout) > 0 ? Number(result.flash_timeout) : null;
          _whaDbg('[DBG] REG ← /code flash cli: cc=' + (result.cli_cc || '?')
            + ' prefix=' + (result.cli_prefix || '?')
            + ' filter=' + (result.cli_filter || '?')
            + ' length=' + (srvLen > 0 ? srvLen : '?')
            + ' match=' + (store.flashMatchLength || '?')
            + ' timeout=' + (result.flash_timeout || '?') + 's');
        }

        await sendFunnelLog(store, waVersion, verifyScreen, 'request_code', 'request_code_success');
        return result;
      }

      const reason = result.reason || status || '';

      // Too recent / too many: no point retrying.
      if (/too_recent|too_many|too_many_guesses|too_many_all_methods/i.test(reason) ||
          /too_recent|too_many|too_many_guesses|too_many_all_methods/i.test(status)) {
        const waitSec = waitHint(result, m);
        const waitMsg = waitSec ? ` (wait ${Math.ceil(waitSec / 60)} min, ${waitSec}s)` : '';
        throw new Boom(`code already sent recently — check your phone or wait a few minutes (${reason})${waitMsg}`, { statusCode: 429 });
      }

      // no_routes: let the caller try another method.
      if (reason === 'no_routes' || status === 'no_routes') {
        return { _noRoutes: true, method: m };
      }

      // The server names another way, or stops at the PIN or the old phone.
      const step = Steps.stepOf(result);
      if (step === 'code') return { _next: result, method: m };
      if (step === 'pin' || step === 'confirm') {
        const settled = await settle(store, waVersion, result, opts, { tried: [m] });
        return Object.assign({}, settled, { verified: true });
      }

      // Security block (IP or number flagged).
      if (result.custom_block_screen) {
        const body = result.custom_block_screen.body || 'blocked by WhatsApp security';
        throw new Boom(`WhatsApp security block: "${body}"\n  The answer names no cause: it can be the IP address, the number or the device. ` +
          'Leave the number alone for a day rather than retrying.', { statusCode: 403 });
      }

      // Same error twice → give up (empty reasons count too).
      if (reason === lastReason) {
        throw new Boom(`Registration error (${m}): ${reason || 'no status in response'} — raw: ${JSON.stringify(result)}`, { statusCode: 502 });
      }

      // Told to wait longer than the pause below: asking again now only adds an
      // attempt against the number.
      const retryAfter = Number(result.retry_after);
      if (retryAfter > 30) {
        throw new Boom(`Registration error (${m}): ${reason || 'no status in response'} — WhatsApp asks to wait ` +
          `${Math.ceil(retryAfter / 60)} min (${retryAfter}s) before the next try — raw: ${JSON.stringify(result)}`, { statusCode: 429 });
      }

      // First occurrence of unknown error → retry once
      lastReason = reason;
      attemptNum++;

      // Hard cap on attempts.
      if (attemptNum > MAX_CODE_REQUEST_ATTEMPTS) {
        throw new Boom(`Registration error (${m}): giving up after ${MAX_CODE_REQUEST_ATTEMPTS} attempts — raw: ${JSON.stringify(result)}`, { statusCode: 502 });
      }

      // Human pause before retrying.
      await humanPause('retry_code');
    }
  }

  // Try primary method
  let result = await _tryMethod(method);

  // The server wants the code to come another way.
  const tried = [method];
  while (result && result._next) {
    const next = Steps.nextCodeMethod(result._next, tried, _device);
    if (!next || tried.includes(next)) throw Steps.refusal(`Registration error (${result.method})`, result._next, 409);
    tried.push(next);
    progress(opts)(`WhatsApp does not send this code by ${result.method} (${result._next.reason}): asking for it by ${next}`);
    await humanPause('switch_method');
    result = await _tryMethod(next);
  }

  // Auto-fallback on no_routes
  if (result && result._noRoutes && !autoFallbackDone) {
    autoFallbackDone = true;
    process.stderr.write(`[REG] ${method} returned no_routes — auto-trying ${fallbackMethod}\n`);
    // Human pause before switching method.
    await humanPause('switch_method');
    result = await _tryMethod(fallbackMethod);
  }

  // Still no_routes: the server judges the IP, the number and the platform, so
  // the advice points there.
  if (result && result._noRoutes) {
    const tried = autoFallbackDone ? `${method}, then ${fallbackMethod}` : method;
    throw new Boom(
      `Registration blocked (no_routes) — WhatsApp has no route to deliver the ` +
      `code (tried: ${tried}).\n` +
      `  • Most often the IP: datacenter, VPS and VPN addresses are refused. ` +
      `Use a residential connection, or SOCKS_PROXY=socks5://…\n` +
      `  • Try another method: --method voice, or --method flash ` +
      `(WA_OS=android — rings the number and hangs up; the code is read ` +
      `from the calling number)\n` +
      `  • Try the other platform: WA_OS=ios (routes differ per platform)\n` +
      `  • wa_old only works if the number is already active on WhatsApp\n` +
      `  • Real SIM numbers fare better than virtual or VoIP ones\n` +
      `  • Leave the number alone for 24h rather than retrying — every attempt ` +
      `counts against it`, { statusCode: 403 }
    );
  }

  return result;
}

async function verifyCode(store, code, opts, state) {
  opts = opts || {};
  applyRegistrationName(store, opts);
  // The confirmation may run from a fresh shell.
  const _device   = deviceForRegistration(store, opts);
  await ensureAndroidMaterial(opts, _device);
  const waVersion = await fetchWaVersion(_device);
  store.version = waVersion;
  store.device  = _device;
  // Codes may arrive as numbers. For flash, the caller types the missed call's
  // number; the pending method is read from the session (opts.method overrides).
  const pendingMethod = String(opts.method || store.codeMethod || '').toLowerCase();
  const normalized    = codeForSubmission(store, code, opts);

  if (pendingMethod === 'flash') {
    const typed = normalizeCodeResult(code);
    const want  = Number(store.flashCodeLength) > 0 ? Number(store.flashCodeLength) : flashCodeLength();
    const warn  = opts.onProgress || (m => _whaDbg('[DBG] REG ' + m));
    if (normalized.length < want) {
      warn('warning: the code should have ' + want + ' digits and only ' + normalized.length +
        ' were found in what was typed. Type the whole number that called.');
    } else if (typed.length > want && store.flashCliFilter && !isFlashCaller(store, typed)) {
      warn('warning: WhatsApp said the call would come from a number holding ' +
        (store.flashCliPrefix || store.flashCliFilter) + ', and this one does not. Check that it is the right call.');
    }
    if (typed.length !== normalized.length) {
      _whaDbg('[DBG] REG flash caller-id ' + typed.length + ' digits → code ' +
        normalized + ' (last ' + normalized.length + ')');
    }
  }

  const screen = currentVerifyScreen(store);
  await sendFunnelLog(store, waVersion, screen, 'submit_code', 'submit_code_attempt');

  // How long after the call was asked for the code goes out.
  const late = pendingMethod === 'flash' && store.flashSentAt
    ? Math.round((Date.now() - store.flashSentAt) / 1000) : null;
  if (late !== null) _whaDbg('[DBG] REG flash code goes out ' + late + 's after the request, of ' + (store.flashTimeout || '?') + 's');

  // The Android app sends the setup token on /code only; iOS keeps it here.
  const registerMeta = getCountryMeta(parsePhone(store.phoneNumber).cc, store);
  const operator     = percentEncode(operatorName(store, registerMeta));
  const result = await sendRequest('/register', store, waVersion, _device.os !== 'android', [
    'code',                   normalized,
    'sim_operator_name',      operator,
    'passkey_login_status',   'not_attempted',
    'network_operator_name',  operator,
    'entered',                codeEntryMethod(_device, pendingMethod),
    'has_play_store',         'true',
    ...getRegisterDeviceParameters(store, registerMeta, _device)
  ]);

  const status = result.status;
  if (status === 'ok' || status === 'sent' || status === 'verified') {
    await sendFunnelLog(store, waVersion, 'account_verification_complete',
      'submit_code', 'submit_code_success');
    // Adopt the server's canonical number (`login`), or the login fails with 401.
    return adoptCanonicalNumber(store, result);
  }

  // What the server still wants comes first: a captcha, the PIN, a yes on the
  // old phone, another code, an age. None of them is a refusal.
  const settled = await settle(store, waVersion, result, opts, state);
  if (settled) return settled;

  const reason = result.reason || '';
  if (reason === 'mismatch' && pendingMethod === 'flash') {
    const limit = Number(store.flashTimeout) || 0;
    throw new Boom(
      'Verification failed: mismatch — WhatsApp did not take ' + normalized + ' as the code.\n' +
      (limit && late !== null && late >= limit - FLASH_TIME_MARGIN
        ? '  It went out ' + late + 's after the call was asked for, and WhatsApp gives a flash call ' + limit + 's.\n' : '') +
      '  Check that it is the number that called, whole and with its country code.\n' +
      '  Then ask for a new call, or use another method (sms, voice, wa_old).', { statusCode: 400 }
    );
  }
  if (reason === 'missing') {
    throw new Boom(
      'Verification failed: code expired or already used.\n' +
      '  Run /reg code <phone> again to get a new code, then immediately confirm it.', { statusCode: 410 }
    );
  }
  if (/bad_code|code_invalid|wrong/.test(reason)) {
    throw new Boom('Verification failed: wrong code entered. Check the SMS and try again.', { statusCode: 401 });
  }
  if (/too_many/.test(reason)) {
    throw new Boom('Verification failed: too many wrong attempts. Wait a few minutes then request a new code.', { statusCode: 429 });
  }
  const meaning = reason === 'mismatch' ? null : Steps.explain(reason);
  if (meaning) {
    const err = new Boom(`Verification failed: ${reason} — ${meaning}`, { statusCode: Steps.CONSENT_ENDS[reason] ? 403 : 400 });
    err.reason = reason;
    err.raw    = result;
    throw err;
  }
  throw new Boom(`Verification failed: ${reason || JSON.stringify(result)}`, { statusCode: 400 });
}

module.exports = { checkIfRegistered, checkNumberStatus, requestSmsCode, verifyCode, resetTwoFactorPin, fetchIosVersion, fetchAndroidVersion, fetchPlayVersion, fetchAndroidVersionLive, fetchWaVersion, currentVersionFor, refreshSessionVersion, clearVersionCache, tryLoadAndroidMaterial, compareVersions, parsePhone, getCountryMeta, assertRegistrationKeys, parseSocksProxy, socksProxyUrl };

// The HTTP reader, exposed for tests. Not part of the public API.
module.exports.isFlashCaller = isFlashCaller;
module.exports._http = { readHttpResponse, parseHttpResponse, decodeChunkedBody, decodeBody, reorderRegistrationPairs };

// Token computation, exposed for tests. Not part of the public API.
module.exports._token = { computeToken, androidMaterialPath, registrationHeaders, ensureAndroidMaterial, deviceForRegistration, buildVerifiedNameCertificate, buildPayload };

// Challenge / two-factor internals, exposed for tests. Not part of the public API.
module.exports._verify = {
  hasChallenge, is2FARequired, decodeOrNull, isSuccessful,
  normalizeCodeResult, currentVerifyScreen, adoptCanonicalNumber, funnelEnabled, waitHint,
  flashCodeFromCallerId, flashCodeLength, applyFlashFilter, isFlashCaller, codeForSubmission,
  getRequestVerificationCodeParameters, getRegisterDeviceParameters, getInstallIdentity, deviceAid,
  buildFunnelBody, buildPrePnFunnelBody, buildEncBody, percentEncode, operatorName, codeEntryMethod,
  getExistDeviceParameters, requestHeaders, mnc3: _mnc3
};

// Pacing internals, exposed for tests. Not part of the public API.
module.exports._pacing = { pacingEnabled, humanPause, buildClientMetrics, PACING_RANGES_MS };
