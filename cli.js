#!/usr/bin/env node
'use strict';

// Load .env from the current working directory (silently — no error if
// missing).
try { require('dotenv').config(); } catch (_) {}

// ─── Wire trace
// ─────────────────────────────────────────────────────────────── Full protocol
// tracing prints every stanza this client sends and receives.
const TRACE_FORCE_ON = process.argv.includes('--debug') || process.env.WA_DEBUG === '1';
const TRACE_FORCE_OFF = (
  process.argv.includes('--no-debug') ||
  process.argv.includes('--quiet') ||
  process.argv.includes('-q') ||
  process.env.WA_DEBUG === '0'
);
// `--trace-bytes` additionally dumps the raw encoded bytes of every stanza.
const TRACE_BYTES = process.argv.includes('--trace-bytes');

// Consume the trace flags so the command parser below never sees them and
// reports e.g. `--no-debug` as an unknown command.
const _TRACE_FLAGS = ['--debug', '--no-debug', '--quiet', '-q', '--trace-bytes'];
process.argv = process.argv.filter(a => !_TRACE_FLAGS.includes(a));

// Console starts clean: internal [DBG] lines are swallowed unless tracing is
// switched on, which restores this stream.
const _origStderrWrite = process.stderr.write.bind(process.stderr);
function installDbgSuppression() {
  process.stderr.write = function(chunk, enc, cb) {
    if (typeof chunk === 'string' && chunk.startsWith('[DBG]')) {
      if (typeof enc === 'function') enc(); else if (typeof cb === 'function') cb();
      return true;
    }
    return _origStderrWrite(chunk, enc, cb);
  };
}
installDbgSuppression();

const { Boom } = require('@hapi/boom');
const path     = require('path');
const fs       = require('fs');
const readline = require('readline');
const os       = require('os');

const {
  WhalibmobClient,
  checkNumberStatus,
  requestSmsCode,
  verifyCode,
  resetTwoFactorPin,
  assertRegistrationKeys,
  fetchWaVersion,
  getDeviceConfig,
  createNewStore,
  saveStore,
  loadStore
} = require('./lib/Client');

const { isFlashCaller } = require('./lib/Registration');
const { inWords: waitInWords } = require('./lib/RegistrationSteps');
const { assertMeId, initAuthCreds } = require('./lib/auth-utils');
const { defaultBaseDir, sessionDirFor, storeFileFor, webStoreFileFor,
        listSessions, migrateSession, isLegacyLayout } = require('./lib/SessionPaths');
// Everything the link commands do and say. This file only reads their
// arguments, asks y/N, and prints what comes back.
const LinkCli = require('./lib/cli/linkCommands');
const InteractiveCli = require('./lib/cli/interactiveCommands');
const FlashCall = require('./lib/cli/flashCall');
const MoreCli = require('./lib/cli/moreCommands');

// ─── Wire trace implementation
// ──────────────────────────────────────────────── Everything below is CLI-only
// instrumentation; the library is untouched.
let _wireTraceOn = false;
function enableWireTrace() {
  if (_wireTraceOn) return;
  _wireTraceOn = true;
  // Tracing is the point now — let [DBG] through again.
  process.stderr.write = _origStderrWrite;
  const { NoiseSocket } = require('./lib/noise');
  const { configureLogger } = require('./lib/logger');
  const https = require('https');

  // Logs are printed without ANSI colour, so the output is plain text wherever
  // it is read — a terminal, a file, a pipe, or a log collector.
  const C = { out:'', in:'', http:'', dim:'', tag:'', off:'' };

  // pino writes newline-delimited JSON to stdout.
  const stamp = () => new Date().toISOString().slice(11, 23);
  // Traffic arrives while readline owns the bottom line, so writing straight
  // out overwrites the prompt and leaves the two interleaved.
  const trace = (s) => {
    const live = _rl && process.stdout.isTTY;
    if (live) {
      readline.cursorTo(process.stdout, 0);
      readline.clearLine(process.stdout, 0);
    }
    _origStderrWrite(s + '\n');
    if (live) _rl.prompt(true);
  };

  // Route the library's internal [DBG] stream through pino at full verbosity.
  const LEVEL_NAME = { 10: 'TRACE', 20: 'DEBUG', 30: 'INFO ', 40: 'WARN ', 50: 'ERROR', 60: 'FATAL' };
  configureLogger({
    level: 'trace',
    hooks: {
      logMethod(args, _method, level) {
        const msg = args.map(a => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
        trace(`${C.dim}${stamp()} ${LEVEL_NAME[level] || level}${C.off} ${msg}`);
      }
    }
  });

  const isPrintable = (buf) => buf.length > 0 && buf.every(b => b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127));

  // JIDs decode to objects, byte fields to Buffers — render both readably.
  function attrValue(v) {
    if (v === null || v === undefined) return '';
    if (Buffer.isBuffer(v)) return isPrintable(v) ? v.toString('utf8') : '0x' + v.toString('hex');
    if (typeof v === 'object') {
      if (v.user !== undefined) {
        const dev = v.device ? ':' + v.device : '';
        return `${v.user || ''}${dev}@${v.server || ''}`;
      }
      return JSON.stringify(v);
    }
    return String(v);
  }

  function renderContent(content, pad) {
    if (content === null || content === undefined) return null;
    if (Array.isArray(content)) return content.map(n => nodeToXml(n, pad)).join('\n');
    if (Buffer.isBuffer(content)) {
      if (isPrintable(content)) return pad + content.toString('utf8');
      const hex = content.toString('hex');
      const shown = hex.length > 512 ? hex.slice(0, 512) + '…' : hex;
      return `${pad}${C.dim}[${content.length} bytes] ${shown}${C.off}`;
    }
    return pad + String(content);
  }

  function nodeToXml(node, pad) {
    pad = pad || '';
    if (!node || !node.description) return pad + String(node);
    const attrs = Object.entries(node.attrs || {})
      .map(([k, v]) => ` ${C.tag}${k}${C.off}="${attrValue(v)}"`).join('');
    const tag = node.description;
    const body = renderContent(node.content, pad + '  ');
    if (body === null) return `${pad}<${tag}${attrs}/>`;
    return `${pad}<${tag}${attrs}>\n${body}\n${pad}</${tag}>`;
  }

  function logStanza(dir, node) {
    const colour = dir === 'OUT' ? C.out : C.in;
    const arrow  = dir === 'OUT' ? '──▶ SENT' : '◀── RECV';
    trace(`\n${colour}${stamp()} ${arrow}${C.off}`);
    trace(nodeToXml(node, '  '));
    if (TRACE_BYTES) {
      try {
        const { encodeNode } = require('./lib/BinaryNode');
        const raw = encodeNode(node);
        trace(`  ${C.dim}raw ${raw.length}B: ${raw.toString('hex')}${C.off}`);
      } catch (_) {}
    }
  }

  // The Noise handshake never goes through sendNode — sendNode refuses to run
  // until the channel is secured, and the ClientHello/ClientFinish frames are
  // written straight to the TCP socket.
  const HS_OUT = ['ClientHello', 'ClientFinish'];
  const HS_IN  = ['ServerHello'];
  const origConnect = NoiseSocket.prototype.connect;
  NoiseSocket.prototype.connect = function (...args) {
    const result = origConnect.apply(this, args);
    const sock = this.socket;
    if (sock && !sock.__waTraced) {
      sock.__waTraced = true;
      let outN = 0, inN = 0;
      trace(`\n${C.out}${stamp()} ──▶ TCP CONNECT ${sock.remoteAddress || ''}${C.off}`);

      const origWrite = sock.write.bind(sock);
      sock.write = (chunk, ...rest) => {
        if (!this.secured && Buffer.isBuffer(chunk)) {
          const name = HS_OUT[outN++] || 'handshake frame';
          trace(`\n${C.out}${stamp()} ──▶ NOISE ${name}  (${chunk.length} bytes)${C.off}`);
          trace(`  ${C.dim}${chunk.toString('hex')}${C.off}`);
        }
        return origWrite(chunk, ...rest);
      };

      // Prepended, not appended: the socket already carries the handshake's own
      // data listener, registered while connect() was building the socket.
      sock.prependListener('data', (d) => {
        if (this.secured) return;
        // Label positionally, but say so when the reply is plainly not a Noise
        // frame — a proxy or captive portal answering in ASCII is worth reading
        // as text rather than staring at its hex.
        const ascii = isPrintable(d);
        const name  = ascii ? 'unexpected plaintext reply' : (HS_IN[inN++] || 'handshake frame');
        trace(`\n${C.in}${stamp()} ◀── NOISE ${name}  (${d.length} bytes)${C.off}`);
        trace(`  ${C.dim}${d.toString('hex').slice(0, 1024)}${C.off}`);
        if (ascii) trace(`  ${C.dim}as text: ${JSON.stringify(d.toString('utf8').slice(0, 400))}${C.off}`);
      });
    }
    return result;
  };

  const origSendNode = NoiseSocket.prototype.sendNode;
  NoiseSocket.prototype.sendNode = function (node) {
    try { logStanza('OUT', node); } catch (_) {}
    return origSendNode.call(this, node);
  };

  const origEmit = NoiseSocket.prototype.emit;
  NoiseSocket.prototype.emit = function (event, ...args) {
    try {
      if (event === 'node')       logStanza('IN', args[0]);
      else if (event === 'open')  trace(`\n${C.in}${stamp()} ◀── HANDSHAKE COMPLETE — channel secured${C.off}`);
      else if (event === 'error') trace(`\n${C.in}${stamp()} ◀── SOCKET ERROR: ${args[0] && args[0].message}${C.off}`);
      else if (event === 'close') trace(`\n${C.in}${stamp()} ◀── SOCKET CLOSED${C.off}`);
    } catch (_) {}
    return origEmit.apply(this, [event, ...args]);
  };

  // Registration (SMS request / code verify) goes over HTTPS, not the socket.
  const origRequest = https.request;
  https.request = function (...args) {
    const opts = typeof args[0] === 'string' ? { href: args[0] } : (args[0] || {});
    const host = opts.hostname || opts.host || opts.href || '?';
    const target = `${opts.method || 'GET'} ${host}${opts.path || ''}`;
    trace(`\n${C.http}${stamp()} ──▶ HTTP ${target}${C.off}`);
    if (opts.headers) {
      for (const [k, v] of Object.entries(opts.headers)) {
        trace(`  ${C.tag}${k}${C.off}: ${v}`);
      }
    }
    const req = origRequest.apply(this, args);
    const origWrite = req.write.bind(req);
    req.write = function (chunk, ...rest) {
      try { trace(`  ${C.dim}body: ${Buffer.isBuffer(chunk) ? chunk.toString('utf8') : chunk}${C.off}`); } catch (_) {}
      return origWrite(chunk, ...rest);
    };
    req.on('response', (res) => {
      trace(`\n${C.http}${stamp()} ◀── HTTP ${res.statusCode} from ${host}${C.off}`);
      // Registration answers in JSON, so the body was printed as text.
      const head = [];
      let seen = 0, total = 0;
      res.on('data', (d) => {
        total += d.length;
        if (seen < 4096) { head.push(d); seen += d.length; }
      });
      res.on('end', () => {
        if (!total) return;
        const buf = Buffer.concat(head).slice(0, 4096);
        if (isPrintable(buf)) {
          trace(`  ${C.dim}${buf.toString('utf8')}${total > buf.length ? ' …' : ''}${C.off}`);
        } else {
          trace(`  ${C.dim}[${total} bytes, binary]${C.off}`);
        }
      });
    });
    return req;
  };

}

// Read the version straight from package.json so it can never drift out of sync
// with the published package.  npm always ships package.json in the tarball,
// regardless of the "files" list, so this resolves for installed users too.
const VERSION = (() => {
  try { return require('./package.json').version; } catch (_) { return 'unknown'; }
})();

// ─── output helpers ───────────────────────────────────────────────────────────

const out  = (s) => process.stdout.write(s + '\n');
const warn = (s) => process.stderr.write('warning: ' + s + '\n');
const fail = (s) => { process.stderr.write('error: ' + s + '\n'); };

function kv(label, value) {
  out('  ' + label.padEnd(20) + '  ' + value);
}

function hr() { out('  ' + '─'.repeat(56)); }

// Why a group action did or did not go through, per participant. The server
// decides each one separately, so a run that half worked has to say which half.
const PARTICIPANT_ERRORS = {
  400: 'bad request',
  401: 'not authorised',
  403: 'their privacy settings do not allow it',
  404: 'not on WhatsApp',
  408: 'not a member',
  409: 'already a member',
  500: 'server error'
};

// A participant, with the phone number behind their LID when the server told
// us one — a bare LID says nothing about who the person is.
function participantLine(p) {
  const role = p.role && p.role !== 'member' ? '  [' + p.role + ']' : '';
  const pn   = (p.phoneNumber && p.phoneNumber !== p.jid) ? '  (' + p.phoneNumber + ')' : '';
  return p.jid + pn + role;
}

// The restriction the shell last told the user about, and whether /restriction
// is asking right now.
let _restrictionTold   = false;
let _askingRestriction = false;

// What /autoread was last set to, for the next connection as well.
let _autoRead = true;
const readOption = () => (_autoRead ? {} : { autoRead: false });

// Whose message a command is about: "me", or the member of a group who sent it.
function messageOwner(whose) {
  if (!whose) return { fromMe: false };
  if (whose.toLowerCase() === 'me') return { fromMe: true };
  return { fromMe: false, participant: normalizeJid(whose) };
}

// A refused login: what it means, and the step that helps, if there is one.
function printLoginRefused(f, web) {
  if (f.loggedOut === false) {
    fail('login refused for now (' + f.reason + ')' + (f.message ? ': ' + f.message : ''));
    out(f.willReconnect === false
      ? '  the session is still good, but it would be refused again now — try later with /reconnect'
      : '  the session is still good — reconnecting');
    return;
  }
  // A refusal at the handshake is spelled out by the error that comes with it.
  const said = f.message && !/^WhatsApp auth failure/.test(f.message) ? ': ' + f.message : '';
  fail('session refused (' + f.reason + ')' + said);
  if (f.violationReason) out('  reason given: ' + f.violationReason);
  if (f.url)             out('  ' + f.url);
  if (web)                                      out('  link again with /pair');
  else if (['403', '416'].includes(f.reason))   out('  WhatsApp blocked the account itself, so registering it again is not the way back');
  else                                          out('  register it again with /reg code');
}

function printGroupChange(u) {
  if (u.subject)                   kv('subject', u.subject);
  if (u.description !== undefined) kv('description', u.description || '(removed)');
  if (u.enabled !== undefined)     kv('enabled', u.enabled ? 'yes' : 'no');
  if (u.expiration !== undefined)  kv('expires after', u.expiration ? u.expiration + 's' : 'off');
  if (u.mode)                      kv('mode', u.mode);
  if (u.link)                      kv('new link', u.link);
  if (u.linkedGroup)               kv('group', u.linkedGroup.subject || u.linkedGroup.jid);
  if (u.metadata)                  kv('subject', u.metadata.subject);
  if (u.reason)                    kv('reason', u.reason);
}

// A message WhatsApp gives only to the phone.
function printUnavailable(m) {
  out('  ' + (m.viewOnce ? 'view-once message' : 'message held back from this device') +
    '  from ' + m.participant + '  id ' + m.id + (m.viewOnce ? '  — open it on the phone' : ''));
}

function typingState(p) {
  return p.state === 'composing' ? (p.media === 'audio' ? 'recording audio' : 'typing') : 'stopped typing';
}

function lastSeenText(p) {
  return p.lastSeen ? '  last seen ' + new Date(p.lastSeen * 1000).toISOString().replace('T', ' ').slice(0, 19) : '';
}

// iOS has no flash call, and a session stays on the platform it began with, so
// this has to be said before one is written.
function refuseFlashOnIos(ph, method) {
  if (method !== 'flash') return false;
  const stored = loadStore(storeFileFor(_sessDir, ph));
  const device = (stored && stored.device) || getDeviceConfig();
  if (device.os === 'android') return false;
  fail('flash works only as an Android phone');
  if (stored && stored.registered) {
    out('  +' + ph + ' is already registered, as an iPhone, and its session is in use.');
    out('  Nothing was changed. Keep the session file: deleting it loses the account here.');
  } else if (stored) {
    out('  the session of +' + ph + ' was started as an iPhone. Delete it to start over:');
    out('    ' + storeFileFor(_sessDir, ph));
    out('  or use another method:  sms, voice, email_otp');
  } else {
    out('  nothing was saved. Ask again as Android:');
    out('    WA_OS=android wa registration --request-code ' + ph + ' --method flash');
  }
  return true;
}

// A chat setting either reached app state — and so every other device — or it
// did not, and stayed here.
function countdown(client, initial) {
  return new Promise((resolve) => {
    let asked = Date.now();
    const tty = process.stdout.isTTY;
    let done  = false;

    const finish = (why) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      process.stdin.removeListener('data', onKey);
      if (tty) process.stdout.write('\n');
      resolve(why);
    };

    const draw = () => {
      const s = client.getReachoutTimelock();
      if (!s.active) { 
        if (tty) process.stdout.write('\r\x1b[2K');
        out('  the restriction has been lifted — you can start new chats again');
        return finish('lifted');
      }
      const line = '  restricted — ' + s.remaining + ' remaining' +
        (s.expiryUnknown ? '  (server did not give an end time; re-checking)' : '');
      if (tty) process.stdout.write('\r\x1b[2K' + line);
      else     out(line);
      // No end time to count to: only the server can say it is over.
      if (s.expiryUnknown && client.connected && Date.now() - asked >= 60000) {
        asked = Date.now();
        _askingRestriction = true;
        client.fetchReachoutTimelock().catch(() => {}).finally(() => { _askingRestriction = false; });
      }
    };

    // Any keypress stops the countdown; the restriction is unaffected either
    // way, so there is nothing to confirm.
    const onKey = () => finish('stopped');
    if (tty && process.stdin.isTTY) {
      process.stdin.resume();
      process.stdin.once('data', onKey);
    }

    if (tty) out('  press any key to stop watching');
    void initial;
    draw();
    const timer = setInterval(draw, 1000);
  });
}

function chatResult(label, synced, asked) {
  // Mute and read are asked of the server by a registered number itself.
  if (synced || (asked && _client && _client._mode !== 'web')) return label;
  return label + '  (this session only — no app state key)';
}

function printParticipantResults(verb, results) {
  const okList  = results.filter(r => r.ok);
  const badList = results.filter(r => !r.ok);
  if (okList.length) out('  ' + verb + '  ' + okList.map(String).join(', '));
  for (const r of badList) {
    const why = PARTICIPANT_ERRORS[r.error] || 'error ' + r.error;
    out('  failed  ' + r.jid + '  — ' + why + ' (' + r.status + ')' +
        (r.needsInvite ? '  · can be invited instead' : '') +
        (r.invited === true  ? '  · invitation sent' : '') +
        (r.invited === false ? '  · invitation failed: ' + r.inviteError : ''));
  }
  if (!okList.length && !badList.length) out('  the server answered about nobody');
}

// ─── helpers ──────────────────────────────────────────────────────────────────

// Where the authentication folder is remembered between runs, so the question
// below is asked once rather than every time.
function configPath() {
  return path.join(os.homedir(), '.whalibmob.json');
}

function readConfig() {
  try { return JSON.parse(fs.readFileSync(configPath(), 'utf8')) || {}; }
  catch (_) { return {}; }
}

function writeConfig(patch) {
  const merged = Object.assign(readConfig(), patch);
  try { fs.writeFileSync(configPath(), JSON.stringify(merged, null, 2)); } catch (_) {}
  return merged;
}

function defaultSessionDir() {
  return readConfig().sessionDir || defaultBaseDir();
}

// A folder name typed by a person, turned into somewhere to write.
function resolveAuthFolder(name) {
  const raw = String(name || '').trim();
  if (!raw) return null;
  if (raw.startsWith('~')) return path.join(os.homedir(), raw.slice(1).replace(/^[\/\\]/, ''));
  if (path.isAbsolute(raw)) return raw;
  if (/[\/\\]/.test(raw)) return path.resolve(raw);
  return path.join(os.homedir(), raw);
}

// A leading ~ is the home directory. The shell expands it in `--session ~/x`,
// but not after an `=`, so `--session=~/x` used to name a folder called "~".
function expandHome(p) {
  return p === '~' || /^~[\/\\]/.test(p) ? path.join(os.homedir(), p.slice(1)) : p;
}

// Ask what to call the authentication folder, once, and remember the answer.
function askSessionDir(cmd, explicit) {
  const OFFLINE = ['version', '--version', '-v', 'help', '--help', '-h'];
  if (explicit) return Promise.resolve(expandHome(explicit));
  if (cmd && OFFLINE.includes(cmd)) return Promise.resolve(defaultSessionDir());
  if (process.env.WA_SESSION_DIR) return Promise.resolve(process.env.WA_SESSION_DIR);

  const remembered = readConfig().sessionDir;
  if (remembered) return Promise.resolve(remembered);

  const fallback = defaultBaseDir();
  // An installation that already has sessions keeps them where they are.
  if (listSessions(fallback).length) return Promise.resolve(fallback);
  if (!process.stdin.isTTY) return Promise.resolve(fallback);

  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    out('');
    out('  where should sessions be kept? each number gets its own folder inside.');
    out('  a bare name goes under your home directory; enter for ' + fallback);
    rl.question('  authentication folder:  ', (answer) => {
      rl.close();
      const dir = resolveAuthFolder(answer) || fallback;
      try {
        fs.mkdirSync(dir, { recursive: true });
        writeConfig({ sessionDir: dir });
        out('  sessions will be kept in ' + dir);
        out('');
      } catch (e) {
        warn('could not create ' + dir + ' (' + e.message + ') — using ' + fallback);
        resolve(fallback);
        return;
      }
      resolve(dir);
    });
  });
}

function normalizePhone(s) {
  return String(s || '').replace(/^\+/, '').replace(/\D/g, '');
}

// What to tell the person once a code request has gone through.
function printCodeNextSteps(store, phone, confirmCmd) {
  if (store && store.codeMethod === 'flash') {
    const cc      = store.flashCliCc ? ' (from +' + store.flashCliCc + ')' : '';
    const left    = Number(store.flashTimeout) > 0 && store.flashSentAt
      ? Math.max(0, Math.round(store.flashTimeout - (Date.now() - store.flashSentAt) / 1000)) : null;
    out('  a call will ring +' + phone + ' and hang up by itself — do not answer it');
    if (left !== null) out('  ⚠ be quick: WhatsApp allows about ' + left + 's more, counted from now and not from the call');
    out('  type the WHOLE number that called' + cc + ' and press enter, nothing else');
    out('  (from another terminal: ' + confirmCmd + ' <number-that-called>)');
    return;
  }
  out('  important: enter the code within 10 minutes');
  out('  run: ' + confirmCmd + ' <code>');
}

// A flash call that has not been confirmed yet: the prompt takes the bare
// number, and in Termux the call log is watched for it.
let _flash = null;
function startFlash(store, phone, before) {
  if (!store || store.codeMethod !== 'flash') return;
  const call = _flash = { phone };
  if (!before) {
    if (process.env.TERMUX_VERSION) out('  (with Termux:API wa reads that call by itself: docs/cli-getting-started.md)');
    return;
  }
  out('  reading the call log of this phone — the code is sent by itself when the call shows up');
  FlashCall.waitForCall({
    before,
    matches: (number) => isFlashCaller(store, number),
    until:   (store.flashSentAt || Date.now()) + (Number(store.flashTimeout) || 60) * 1000,
    stopped: () => _flash !== call
  }).then((number) => {
    if (!number || _flash !== call) return;
    out('call from +' + number + ' found in the call log');
    return handleLine(number);
  }).catch(() => {});
}

// A number registered here starts its message store at registration, so a
// companion it links later is handed everything since then and is told so,
// instead of everything since some later connect.
async function startMessageStoreAtRegistration(store, phone) {
  const dir = sessionDirFor(_sessDir, phone);
  const who = String(store.phoneNumber || phone);
  if (_messageStoreUnlock) await unlockMessageStore(dir, who, askYesNo);
  const { PrimaryMessageStore } = require('./lib/primary/MessageStore');
  let setAside = false;
  try {
    if (earlierStoreFiles(dir, who).length) PrimaryMessageStore.withLock({ dir, phone: who }, () => setEarlierStoreAside(dir, who));
    setAside = true;
    if (!_messageStoreOn) return;
    PrimaryMessageStore.open({ dir, phone: who, origin: 'registration', lc: store.connectionLc || 0 }).close();
  } catch (e) {
    const code = e && typeof e.code === 'string' && e.code.startsWith('PRIMARY_') ? e.code : null;
    warn('the message store did not start: ' +
         (code ? LinkCli.explainError(code, e).title + ' (' + code + ')' : (e && e.message) || String(e)));
    const base = path.join(dir, who + '.primary-messages');
    if (setAside) {
      out('  the registration itself is fine. The store starts at the first connect instead, and a');
      out('  companion linked later is told it holds only the messages kept from then on.');
    } else if (code === 'PRIMARY_MESSAGE_STORE_BUSY') {
      out('  the registration itself is fine, but the earlier store was not set aside, as another wa holds it.');
      out('  stop that wa, then move ' + base + '.log and ' + base + '.json out of the session folder before connecting;');
      out('  if no wa is running any more, move them all the same and connect with --unlock-message-store.');
    } else {
      out('  the registration itself is fine, but the earlier store could not be set aside. Move');
      out('  ' + path.join(dir, who + '.primary-messages.*') + ' out of the session folder before connecting.');
    }
  }
}

// --unlock-message-store, for the number whose store is about to open in `dir`:
// who holds its lock, and the lock broken on a yes (LinkCli's
// runMessageStoreUnlock).
async function unlockMessageStore(dir, phone, ask) {
  _messageStoreUnlock = false;
  const { PrimaryMessageStore } = require('./lib/primary/MessageStore');
  try {
    return await LinkCli.runMessageStoreUnlock({
      phone,
      readHolder: () => PrimaryMessageStore.readHolder({ dir, phone }),
      breakLock:  (holder) => PrimaryMessageStore.breakLock({ dir, phone, holder }),
      confirm: ask ? (question) => ask(question + '  [y/N] ') : null,
      print: out
    });
  } catch (e) {
    failLink(e, 'unlock');
    return { status: 'failed' };
  }
}

const fileThere = file => { try { fs.lstatSync(file); return true; } catch (_) { return false; } };

// An earlier store's journal and snapshot, those that are there.
function earlierStoreFiles(dir, who) {
  return [who + '.primary-messages.log', who + '.primary-messages.json'].map(name => path.join(dir, name)).filter(fileThere);
}

// Run under the store's lock. A write-failed marker the earlier store left
// (a window of refused writes it never wrote down) is its own and goes aside
// with it, under the same stamp.
function setEarlierStoreAside(dir, who) {
  const files = earlierStoreFiles(dir, who);
  if (!files.length) return;
  const present = files.concat([path.join(dir, who + '.primary-messages.write-failed')].filter(fileThere));
  // When it was set aside, without the colons some filesystems refuse.
  const suffix = '.before-' + new Date().toISOString().replace(/[:.]/g, '-');
  const moved = [];
  try {
    for (const file of present) {
      if (fs.existsSync(file + suffix)) throw new Boom(file + suffix + ' already exists', { statusCode: 409 });
      fs.renameSync(file, file + suffix);
      moved.push(file);
    }
  } catch (e) {
    // All or nothing: half a store set aside is a store neither old nor new.
    for (const file of moved.reverse()) { try { fs.renameSync(file + suffix, file); } catch (_) {} }
    throw e;
  }
  out('  the earlier message store of this number is kept, set aside and no longer handed over: ' +
      path.join(dir, who + '.primary-messages.*' + suffix));
}

function normalizeJid(s) {
  if (!s) return null;
  s = String(s);
  if (s === 'status@broadcast') return s;
  if (s.includes('@')) return s;
  return s.replace(/^\+/, '').replace(/\D/g, '') + '@s.whatsapp.net';
}

function asGroupJid(s) {
  if (!s) return null;
  if (s.endsWith('@g.us')) return s;
  if (s.includes('@')) return s;
  return s + '@g.us';
}

const makeJid = normalizeJid;

function ts() {
  return new Date().toISOString().replace('T', ' ').replace(/\.\d+Z$/, '');
}

// ─── global state ─────────────────────────────────────────────────────────────

let _client  = null;
let _phone   = null;
let _sessDir = defaultSessionDir();
// Set when a failed connect turned out to be a number-form mismatch, so
// /fixnumber knows what it is fixing without probing the server again.
let _pendingFix = null;
let _rl      = null;
// Whether clients keep the primary message store: the record of what this
// number sends and receives that a companion it links is handed as history.
// On unless `--no-message-store` was given (the library's own default is off).
let _messageStoreOn = true;
// --reset-message-store: a store whose files are damaged is started again,
// its files kept beside it as <file>.corrupt-<time> (PRIMARY_MESSAGE_STORE_
// LOG_CORRUPT and SNAPSHOT_CORRUPT say to run with it).
let _messageStoreReset = false;
// What the clients are given as their messageStore option.
const messageStoreOption = () => (!_messageStoreOn ? false : _messageStoreReset ? { setAsideCorrupt: true } : true);
// --unlock-message-store: before this run first opens a number's message
// store (a connect of a registered number, or a registration), show who holds
// its lock and break it on a y. Once a run; wa listen cannot ask, and refuses.
let _messageStoreUnlock = false;
// Link commands still running, and whether one of them is waiting on a y/N.
// An event that arrives meanwhile prints among the command's lines rather than
// redrawing the prompt in the middle of them.
let _linkActive = 0;
let _linkAsking = false;

// ─── shell help ───────────────────────────────────────────────────────────────

const HELP = `
  whalibmob v${VERSION}

  Messaging
    /send     <jid> <text>                    send text message
    /reply    <jid> <msgId> <senderJid> <text>  reply quoting a message
                                                  (senderJid = same as jid for DMs; member JID for groups)
    /image    <jid> <file> [caption]          send image
    /button   <jid> <text> | <Label>=<target> | ...  card with buttons: link, call, copy, location, up to 10 quick replies
    /list     <jid> <text> | --button <label> | # <Section> | <id>=<Title> ~ <desc> | ...  list menu
    /carousel <jid> <text> | --card <file> | --title <t> | <Label>=<target> | --card ...  cards side by side
    /legacybuttons <jid> <text> | <Label>[=<id>] | ...  older buttons message (up to 3)
    /template <jid> <text> | <Label>=<url> | <Label>=call:<num> | <Label>[=<id>]  template buttons (up to 3)
    /flowreply <jid> <flow name> | <params JSON> | <text>  answer a native flow
              (type any of them alone for its options and an example)
    /video    <jid> <file> [caption]          send video
    /audio    <jid> <file>                    send audio file
    /ptt      <jid> <file>                    send voice note
    /doc      <jid> <file> [name]             send document
    /sticker  <jid> <file>                    send sticker (.webp)
    /stickerpack <jid> <folder> <name> | <publisher>  send a folder of .webp files as a sticker pack
    /ptv      <jid> <file>                    send a round video
    /once     <jid> <file|text> [caption]     a photo, video, voice note or text that opens once
    /react    <jid> <msgId> <emoji>|remove [me|sender]  react to a message, or take it back
    /edit     <jid> <msgId> <text>            edit a sent message
    /delete   <jid> <msgId> [all [sender]]    delete message (all: for everyone; sender: as group admin)
    /status   <text>                          post a text Status/Story
    /status   image|video|audio <file> [caption]  post a media Status/Story
    /forward  <jid> <text|msgObj>             forward text (or decoded msg) with forwarded flag
    /poll     <jid> <question> | <opt1> | <opt2> [selectable=N]  send a poll
    /event    <jid> <name> | <start> [| end=… | about=… | place=… | call=video|audio | remind=<minutes> | guests]  send an event
    /rsvp     <jid> <msgId> <sender|me> going|maybe|no [guests]  answer an event

  Broadcast lists  (this number registered here; each person gets the message in their own chat)
    /broadcast create <name> | <number> <number> ...  make a list (256 people at most)
    /broadcast list                          the lists and who is on them
    /broadcast send   <list> <text>          send to a list (any send command takes its jid too)
    /broadcast add|remove <list> <number...>  change who is on it
    /broadcast rename <list> <name>
    /broadcast delete <list>
    /broadcast quota                         how many messages to lists are left this month
    /location <jid> <lat> <lon> [name] [| address]              send a location pin
    /vcard    <jid> <name> <vcard-string>                        send a contact card (\\n in the vCard starts a new line)

  Presence
    /online                                  set yourself as online
    /offline                                 set yourself as offline
    /typing    <jid>                         show typing indicator
    /recording <jid>                         show recording indicator
    /stop      <jid>                         stop typing / recording
    /subscribe <jid>                         subscribe to contact's presence

  Profile
    /name    <text>                          change display name
    /about   <text>                          change own bio / about text
    /photo   <file>|remove                   change or remove own profile picture (any image)
    /privacy [<type> <value>]                show or change privacy settings
                                               types:  last_seen profile_picture status
                                                       online read_receipts groups_add
                                                       call_add messages defense stickers
                                               values: all contacts contact_blacklist
                                                       contact_allowlist none known
                                                       match_last_seen on_standard off

  Account email  (recovery address — bound on the connected account)
    /email status                            show the email bound to the account
    /email set     <address>                 bind (or change) the recovery email
    /email request [lg] [lc]                 send a verification code to that email
    /email verify  <code>                    submit the six-digit code from the email
    /email confirm                           confirm ownership after verifying

  Two-step verification  (6-digit PIN — the best defence against takeover)
    /2fa status                              show whether a two-step PIN is set
    /2fa set <pin> [email]                   enable or change the PIN; with an email, a code is sent to it
    /2fa verify <code>                       submit the emailed code and confirm the recovery email
    /2fa remove                              disable the two-step PIN

  Contacts
    /whatsapp  <phone...>                    check which numbers have WhatsApp
    /picture   <jid> [file]                  profile picture URL; downloads it when a file is given
    /read      <jid> <msgId...>              mark messages as read (blue ticks)
    /autoread  on|off                        auto-send read receipts for incoming messages
    /contact about <jid>                     get bio/status text of a contact

  Chats
    /read      <jid>                         mark chat as read
    /unread    <jid>                         mark chat as unread
    /mute      <jid> [minutes]               mute (no minutes = indefinite)
    /unmute    <jid>                         unmute
    /pin       <jid>                         pin chat
    /unpin     <jid>                         unpin chat
    /archive   <jid>                         archive chat
    /unarchive <jid>                         unarchive chat
    /star      <jid> <msgId> [me|sender]     star a message ("me" if you sent it, the sender in a group)
    /unstar    <jid> <msgId> [me|sender]     unstar a message
    /appstate  [collection...]               pull pins/archives/mutes/stars from your phone
    /appstate  --snapshot                    re-read all of it from scratch
    /restriction                             account restriction + live countdown
    /restriction --once                      just the numbers, no countdown  (/limit is the same command)
    /restriction --demo [seconds]            fake countdown to check the display
    /ephemeral         <jid> <seconds>        set disappearing timer for chat
    /ephemeral-default <seconds>             set default timer for ALL new chats
    /block     <jid>                         block contact
    /unblock   <jid>                         unblock contact
    /blocklist                               show blocked contacts
    /report    <jid> [block|leave]           report a person, group or channel to WhatsApp
    /report    admins <groupJid> <msgId>     report a message to the admins of its group

  Username  (the name this number can be found by, without giving the number)
    /username show                           yours, and its key
    /username check  <name>                  whether it is free
    /username set    <name> [key]            take it; the key is needed to write to you first
    /username key    <key>|off
    /username delete
    /username find   <name> [key]            who has it

  Groups
    /group create  <name> <jid...>           create group
    /group leave   <jid>                     leave group
    /group add     <jid> <member...>         add participants
    /group add-invite <jid> <member...>      add, and invite whoever cannot be added
    /group remove  <jid> <member...>         remove participants
    /group promote <jid> <member...>         promote to admin
    /group demote  <jid> <member...>         demote from admin
    /group subject <jid> <name>              rename group
    /group desc    <jid> <text>              change description
    /group invite      <jid>                  get invite link
    /group revoke      <jid>                  revoke invite link
    /group join        <code|link>            join by invite code or full link
    /group invite-info <code|url>             preview group metadata from invite link
    /group photo       <jid> <file>           change group picture (JPEG)
    /group meta        <jid>                  query group metadata + participants
    /group participants <jid>                 list participants of a group
    /group pending      <jid>                 list pending join requests
    /group approve      <jid> <member...>     approve pending join requests
    /group reject       <jid> <member...>     reject pending join requests
    /group send-invite  <jid> <member> <code> <expiration>
                                              send a personal invitation
    /group accept-invite <jid> <inviter> <code> [expiration]
                                              accept a personal invitation
    /group preview-invite <jid> <inviter> <code> [expiration]
                                              preview a group from a personal invitation
    /group revoke-invite <jid> <member>       withdraw a personal invitation
    /group settings     <jid> <setting> <policy>
                                               settings: edit_group_info send_messages
                                                         add_participants approve_participants
                                               policies: admins all
    /groups                                  list ALL groups you are in (full metadata)

  Community
    /community create     <subject> [desc]           create a community
    /community deactivate <communityJid>             deactivate / delete a community
    /community link       <communityJid> <groupJid>  link a group into a community
    /community unlink     <communityJid> <groupJid>  unlink a group from a community

  Newsletter (Channels)
    /newsletter create  <name> [description]         create a channel
    /newsletter join    <jid>                         subscribe to a channel
    /newsletter leave   <jid>                         unsubscribe from a channel
    /newsletter info    <jid>                         query channel metadata
    /newsletter desc    <jid> <text>                  update channel description
    /newsletter post    <jid> <text>                  post a text update to your channel

  Business
    /biz <phone|jid>                                 query business profile

  Registration
    /reg check   <phone>                              check if number has WhatsApp
    /reg code    <phone> [sms|voice|wa_old|flash|email_otp]  request verification code
    /reg push    <phone> [sms|voice]                  request code and receive it over push
    /reg confirm <phone> <code>                       complete registration
    /reg reset-pin <phone>                            take a forgotten two-step PIN off the account
               add --name "Your Name" to code, push or confirm to set the display name

  Connection
    /connect    <phone> [sms|pair]           connect to WhatsApp (asks which if unset)
    /pair       <phone> [code]               link to an existing account by 8-character code
    /qrcode     <phone>                       link to an existing account by scanning a QR  (or /qr)
    /fixnumber                               re-file a session under the number WhatsApp uses
    /disconnect                              disconnect
    /logout                                  unlink this device from the account (asks first)
    /reconnect                              force reconnection
    /session                                show session info

  Companions  (this number is the primary: it approves WhatsApp Web and hands it the chats)
    the chats are the messages this program has kept for the number: since it
    registered here, or since the store was first on (wa --no-message-store keeps none)
    /link-invitations                        pairing requests waiting from WhatsApp Web
    /link-code CODE [n|id]                   approve Web's 8-character code, then send the chats
                                               n|id: which request, when more than one is waiting
    /link-qr PAYLOAD                         approve Web's QR (its text or wa.me link), then send the chats
    /link-status                             where the link and the chat handover stand
    /linked-devices                          this number's companions
    /link-bootstrap [--resume] [--resend-uncertain]
                                             send the chats, or continue a handover that stopped
    /link-confirm FILE|JSON                  confirm an approval with the companion's public proof
    /link-retire                             clear an approval whose companion never appeared
    /link-remove ID|all                      unlink one companion, or every one
    /link-unlock                             show who holds the link-journal lock; break it on a y

    /help                                   show this help
    /quit  /exit                            disconnect and exit
`.trim();

// ─── incoming event display ───────────────────────────────────────────────────

// A failure reported by an event rather than by a command: what went wrong and
// the step to take, in linkCommands' words, with the code to report. `error`,
// when the event carries one, can say more (a busy store names its holder).
function failEvent(what, code, detail, context, error) {
  const { title, next } = LinkCli.explainError(code, error || null, context);
  fail(what + ': ' + title + '  (' + code + (detail ? ', ' + detail : '') + ')');
  out('  next: ' + next);
}

// The message store reports each message it could not record, and on a full
// disk that is every message. Shown once per code a minute; the next one shown
// says how many were held back meanwhile.
const storeErrors = LinkCli.createEventLimiter();

function storeErrorEvent(e, held, context) {
  const event = e || {};
  failEvent('message store', event.code, event.op, context, event.err);
  if (held) out(LinkCli.formatHeldBack(held));
}

function attachEvents(client) {
  client.on('message', (msg) => {
    _rl && _rl.pause();
    out('');
    hr();
    kv('time',   ts());
    // sender_pn gives the real phone JID even when from is a LID
    const spn = msg.node && msg.node.attrs && msg.node.attrs.sender_pn;
    kv('from',   spn && spn.user ? spn.user + '@s.whatsapp.net' : msg.from);
    if (msg.participant && msg.participant !== msg.from) kv('sender', msg.participant);
    kv('id',     msg.id);

    const d = msg.decoded;
    if (d) {
      switch (d.type) {
        case 'text':
          kv('text', d.text);
          break;
        case 'image':
          kv('type', 'image' + (d.caption ? '  caption: ' + d.caption : ''));
          break;
        case 'video':
          kv('type', 'video' + (d.caption ? '  caption: ' + d.caption : ''));
          break;
        case 'audio':
          kv('type', 'audio');
          break;
        case 'voice':
          kv('type', 'voice note');
          break;
        case 'document':
          kv('type', 'document  file: ' + d.fileName);
          break;
        case 'sticker':
          kv('type', 'sticker');
          break;
        case 'reaction':
          kv('type', 'reaction  emoji: ' + d.emoji);
          break;
        case 'location':
          kv('type', 'location  lat: ' + d.latitude + '  lon: ' + d.longitude + (d.name ? '  name: ' + d.name : ''));
          break;
        case 'contact':
          kv('type', 'contact  name: ' + d.displayName);
          break;
        case 'groupInvite':
          kv('type', 'group invitation  ' + (d.groupName || d.groupJid));
          kv('accept with', '/group accept-invite ' + d.groupJid + ' ' +
             (msg.participant || msg.from) + ' ' + d.inviteCode + ' ' + d.inviteExpiration);
          break;
        case 'interactiveResponse':
          for (const [k, v] of InteractiveCli.formatInteractiveReply(d)) kv(k, v);
          break;
        default:
          kv('type', d.type);
      }
    }

    out('');
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('group_update', (u) => {
    _rl && _rl.pause();
    out('');
    hr();
    kv('group_update', u.groupJid);
    kv('type',         u.type);
    if (u.actor)        kv('by',      u.actor);
    if (u.participants && u.participants.length) kv('members', u.participants.join(', '));
    printGroupChange(u);
    kv('time',         new Date(u.timestamp * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ''));
    out('');
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  // Changes made on the phone or another linked device. `remote` marks them as
  // somebody else's doing — our own calls emit the same events without it.
  // A time the server sent, printed as ISO, or as the raw number when it is not
  // a date JavaScript can hold.
  const isoTime = (ms) => {
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? String(ms) : d.toISOString();
  };
  const chatChange = (label) => (u) => {
    if (!u || !u.remote) return;
    _rl && _rl.pause();
    out('  ' + label(u));
    _rl && (_rl.resume(), _rl.prompt(true));
  };
  client.on('chat_pinned',    chatChange(u => (u.pinned ? 'pinned' : 'unpinned') + '  ' + u.jid));
  client.on('chat_archived',  chatChange(u => (u.archived ? 'archived' : 'unarchived') + '  ' + u.jid));
  client.on('chat_read',      chatChange(u => 'marked ' + (u.read ? 'read' : 'unread') + '  ' + u.jid));
  client.on('chat_muted',     chatChange(u => (u.muted ? 'muted' : 'unmuted') + '  ' + u.jid +
    (u.muted ? (u.until > 0 ? '  until ' + isoTime(u.until) : '  with no end') : '')));
  client.on('message_starred', chatChange(u =>
    (u.starred ? 'starred' : 'unstarred') + '  ' + u.msgId + '  in ' + u.chatJid));
  client.on('contact_update',  chatChange(u => 'contact  ' + u.jid + (u.name ? '  → ' + u.name : '')));
  client.on('push_name_update', chatChange(u => 'your name is now  ' + u.name));

  client.on('app_state_key_missing', (e) => {
    _rl && _rl.pause();
    out('  app state: waiting for a sync key from your phone (' + e.collection + ')');
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  // The server announces a restriction starting and being lifted, so a session
  // that is just sitting there still finds out.
  client.on('account_restriction', (r) => {
    // The answer to a check that a refused send set off is news too. One that
    // /restriction asked for is printed there.
    const told = _restrictionTold;
    if (r.source !== 'demo') _restrictionTold = !!r.active;
    if (r.source !== 'notification' && (_askingRestriction || r.source !== 'query' || !r.active || told)) return;
    _rl && _rl.pause();
    if (r.active) {
      out('  ACCOUNT RESTRICTED — ' + r.reason + (r.expiryUnknown ? ', end not given' : ', ' + r.remaining + ' remaining'));
      out('  run /restriction to watch the countdown');
    } else {
      out('  account restriction lifted — you can start new chats again');
    }
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('app_state_keys', (e) => {
    _rl && _rl.pause();
    out('  app state: received ' + e.keys.length + ' sync key(s) from your phone —' +
        ' pins, archives, mutes and stars will sync from now on');
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('decrypt_error', (e) => {
    _rl && _rl.pause();
    out('  DECRYPT_ERROR  from ' + e.from + '  id ' + e.id + '  : ' + (e.err && e.err.message));
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('node', (node) => {
    if (!node || !node.description) return;
    const tag = node.description;
    // Only log unexpected incoming nodes (not handled internally)
    _rl && _rl.pause();
    out('  RAW_NODE  <' + tag + '>  ' + JSON.stringify(node.attrs || {}));
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('receipt', (r) => {
    _rl && _rl.pause();
    const label = r.type === 'read'     ? 'read'
                : r.type === 'delivery' ? 'delivered'
                : r.type === 'played'   ? 'played'
                : r.type;
    out('  receipt  ' + label + '  id: ' + r.id + '  from: ' + r.from);
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('message_unavailable', (m) => {
    _rl && _rl.pause();
    printUnavailable(m);
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('chat_presence', (p) => {
    _rl && _rl.pause();
    out('  presence  ' + p.participant + '  ' + typingState(p));
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('presence', (p) => {
    _rl && _rl.pause();
    out('  presence  ' + p.from + '  ' + (p.available ? 'online' : 'offline' + lastSeenText(p)));
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('reconnecting', ({ delay, attempt }) => {
    _rl && _rl.pause();
    out('  reconnecting  attempt=' + attempt + '  delay=' + (delay / 1000) + 's');
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('reconnected', () => {
    _rl && _rl.pause();
    out('  reconnected');
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('disconnected', () => {
    _rl && _rl.pause();
    out('  disconnected');
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  client.on('auth_failure', (f) => {
    _rl && _rl.pause();
    printLoginRefused(f, client._mode === 'web');
    _rl && _rl.resume();
    // A passing refusal is one the client reconnects from by itself.
    if (f.loggedOut !== false || f.willReconnect === false) notConnected();
    else _rl && _rl.prompt(true);
  });

  // Someone else opened a session for this number. Reconnecting would fight
  // them for it, so the client stands down and says so.
  client.on('connection_replaced', (r) => {
    _rl && _rl.pause();
    fail('connection replaced');
    out('  ' + r.message);
    _rl && _rl.resume();
    notConnected();
  });

  // A stanza whose shape we mishandled. Not fatal — the connection kept going.
  client.on('node_error', (e) => {
    _rl && _rl.pause();
    fail('could not handle a <' + e.tag + '>: ' + (e.err && e.err.message));
    _rl && (_rl.resume(), _rl.prompt(true));
  });

  // The server declined the client, not the session. Nothing to re-register.
  client.on('client_rejected', (r) => {
    _rl && _rl.pause();
    fail('rejected by WhatsApp (' + r.reason +
         (r.location ? ', edge ' + r.location : '') + ')');
    out('  ' + r.message);
    _rl && _rl.resume();
    notConnected();
  });

  // Linking a companion, as the primary.
  const linkEvent = (print) => (e) => {
    if (_linkActive > 0 && !_linkAsking) { print(e || {}); return; }
    if (_rl && process.stdout.isTTY) {
      readline.cursorTo(process.stdout, 0);
      readline.clearLine(process.stdout, 0);
    }
    _rl && _rl.pause();
    print(e || {});
    _rl && (_rl.resume(), _rl.prompt(true));
  };
  client.on('primary_link_invitation', linkEvent(inv => out(LinkCli.formatInvitationNotice(inv))));
  client.on('primary_link_progress', linkEvent(e => out('  ' + LinkCli.formatLinkProgress(e))));
  client.on('primary_linked', linkEvent(e => out('  ' + LinkCli.formatLinkStatus({ phase: 'committed', confirmed: true })[0] +
    '   companion #' + e.deviceId + ', key index ' + e.keyIndex)));
  client.on('primary_link_error', linkEvent(e => failEvent('link request', e.code)));
  client.on('primary_message_store_error', (e) => {
    const shown = storeErrors(e && e.code);
    if (shown) linkEvent(event => storeErrorEvent(event, shown.held))(e);
  });

  client.on('error', (e) => {
    _rl && _rl.pause();
    fail(e.message || String(e));
    _rl && (_rl.resume(), _rl.prompt(true));
  });
}

// ─── readline setup ───────────────────────────────────────────────────────────

function openShell(prompt) {
  if (_rl) { try { _rl.close(); } catch (_) {} }
  _rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: prompt || 'wa> ' });
  _rl.on('line', (l) => handleLine(l.trim()));
  _rl.on('close', () => {
    if (_client) { try { _client.disconnect(); } catch (_) {} }
    process.exit(0);
  });
  process.removeAllListeners('SIGINT');
  process.on('SIGINT', () => {
    out('\ntype /quit to exit');
    process.removeAllListeners('SIGINT');
    process.on('SIGINT', () => { if (_client) _client.disconnect(); process.exit(0); });
    _rl.prompt();
  });
  return _rl;
}

// ─── connect helper ───────────────────────────────────────────────────────────

// Which way in: register this number over SMS as the account's own device, or
// link to an account that already exists the way WhatsApp Web does.
function readSessionKind(file, extra) {
  if (!fs.existsSync(file)) return null;
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!j.registered) return null;
    if (extra && !extra(j)) return null;
    return { mtime: fs.statSync(file).mtimeMs };
  } catch (_) { return null; }
}

function mobileSession(phone) {
  return readSessionKind(storeFileFor(_sessDir, phone));
}

function webSession(phone) {
  return readSessionKind(webStoreFileFor(_sessDir, phone), j => !!(j.me && j.me.id));
}

function hasMobileSession(phone) { return !!mobileSession(phone); }
function hasWebSession(phone)    { return !!webSession(phone); }

/**
 * Work out how to connect a number, without asking.
 *
 * @returns {'sms'|'pairing'|null}  null when the number has no usable session
 */
function resolveLoginMethod(phone) {
  const mob = mobileSession(phone);
  const web = webSession(phone);
  if (mob && !web) return 'sms';
  if (web && !mob) return 'pairing';
  if (!mob && !web) return null;
  return web.mtime >= mob.mtime ? 'pairing' : 'sms';
}

// Handlers for the two things a registration can stop and ask for.
function registrationPrompts() {
  const prompt = (question) => new Promise((resolve) => {
    if (!process.stdin.isTTY) return resolve(null);
    // The shell's own reader has to stand down first.
    _rl && _rl.pause();
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      _rl && (_rl.resume(), _rl.prompt(true));
      resolve(String(answer).trim());
    });
  });

  return {
    async solveCaptcha({ image, audio }) {
      out('');
      hr();
      out('  WhatsApp is asking for a CAPTCHA before it will finish this registration.');
      // Written out rather than described: it is a picture, and there is
      // nothing useful to say about it in a terminal.
      for (const [what, buf, ext] of [['image', image, 'png'], ['audio', audio, 'mp3']]) {
        if (!buf || !buf.length) continue;
        const file = path.join(os.tmpdir(), 'whalibmob-captcha-' + Date.now() + '.' + ext);
        try {
          fs.writeFileSync(file, buf);
          out('  ' + what + ' saved to  ' + file + '  (' + buf.length + ' bytes)');
        } catch (e) {
          out('  could not save the ' + what + ': ' + e.message);
        }
      }
      hr();
      const answer = await prompt('  what does it say?  ');
      return answer || null;
    },

    async twoFactorPin(info) {
      const reset = (info && info.reset) || { state: 'unknown' };
      out('');
      out('  this number has two-step verification switched on');
      if (reset.state === 'ready') out('  forgotten: type  reset  to take the PIN off the account (messages still waiting for it can be lost)');
      if (reset.state === 'wait')  out('  forgotten: WhatsApp allows a reset in ' + waitInWords(reset.waitMs) + ' — then run  /reg reset-pin <phone>');
      const pin = await prompt('  six-digit PIN:  ');
      if (/^reset$/i.test(pin || '') && reset.state === 'ready') return { reset: true };
      return pin || null;
    },

    async dateOfBirth() {
      out('');
      out('  WhatsApp asks for your date of birth before it finishes this registration');
      const date = await prompt('  date of birth (YYYY-MM-DD):  ');
      return date || null;
    },

    async nextCode({ method }) {
      if (!process.stdin.isTTY) return null;
      out('  the new code comes by ' + method);
      if (method === 'flash') out('  type the whole number that called');
      const code = await prompt('  new code (enter alone to do it later):  ');
      return code || null;
    }
  };
}

// Confirm a code and file the session. A refusal is saved as well: it can say
// which way the next code comes, or when a forgotten PIN can be reset.
async function confirmAndSave(store, ph, opts, run) {
  let r;
  try { r = await run(Object.assign(registrationPrompts(), { onProgress: out }, opts)); }
  catch (e) {
    sessionDirFor(_sessDir, ph, { create: true });
    saveStore(store, storeFileFor(_sessDir, ph));
    throw e;
  }
  return r;
}

// File a session WhatsApp accepted, under the number it gave back: that can
// differ from the one typed. Returns the number and the file.
async function saveRegistered(store, ph, r) {
  const finalStore = (r && r.store) || store;
  finalStore.registered  = true;
  finalStore.codePending = false;
  const savedPhone = String(finalStore.phoneNumber || ph);
  sessionDirFor(_sessDir, savedPhone, { create: true });
  const savedFile  = storeFileFor(_sessDir, savedPhone);
  saveStore(finalStore, savedFile);
  await startMessageStoreAtRegistration(finalStore, savedPhone);
  if (r && r.canonicalPhoneNumber) {
    out('note: WhatsApp knows this account as +' + r.canonicalPhoneNumber +
        ', not +' + r.typedPhoneNumber);
    out('      the session is saved under that number');
  }
  out('registered  session saved to ' + savedFile);
  return { savedPhone, finalStore };
}

// The forgotten PIN, from the shell and from the command line.
async function resetPinFor(ph, opts) {
  const store = loadStore(storeFileFor(_sessDir, ph));
  if (!store) throw new Boom('no session for +' + ph + ' — request a code and confirm it first', { statusCode: 404 });
  const r = await confirmAndSave(store, ph, opts, o => resetTwoFactorPin(store, o));
  if (r && r.login) {
    out('the PIN is off');
    const { savedPhone } = await saveRegistered(store, ph, r);
    out('now run: /connect ' + savedPhone);
  } else {
    saveStore(store, storeFileFor(_sessDir, ph));
    out('  status  ' + (r && r.status));
    out('  WhatsApp took the request; confirm a new code to finish');
  }
}

// Link as a companion device.
async function doConnectWeb(phone, opts) {
  opts  = opts || {};
  phone = normalizePhone(phone);
  const client = new WhalibmobClient({ sessionDir: _sessDir, ...readOption(), messageStore: messageStoreOption() });
  attachEvents(client);

  client.on('pair_device', () => { /* QR path — nothing to draw in a terminal */ });

  client.once('paired', (p) => {
    out('');
    out('  linked as ' + p.jid + (p.lid ? '  (' + p.lid + ')' : ''));
    out('  device slot ' + p.deviceIndex + (p.platform ? '  ·  primary is ' + p.platform : ''));
    out('  finishing handshake...');
  });

  client.on('history_sync', (r) => {
    out('  history  ' + r.syncTypeName +
        '  chats=' + r.chats.length +
        '  contacts=' + r.contacts.length);
  });

  client.once('connected', () => {
    _client = client;
    _phone  = phone;
    out('connected as +' + phone + '  (web / companion)');
    _rl.setPrompt('wa +' + phone + '> ');
    _rl.prompt();
  });

  const alreadyLinked = hasWebSession(phone);

  try {
    await client.connectWeb(phone, { syncFullHistory: true });

    if (!alreadyLinked) {
      const code = await client.requestPairingCode(phone, opts.customCode);
      out('');
      hr();
      out('  pairing code   ' + code.slice(0, 4) + '-' + code.slice(4));
      hr();
      out('  on the phone that owns +' + phone + ':');
      out('    WhatsApp → Settings → Linked Devices → Link a device');
      out('    → Link with phone number instead → enter the code above');
      out('');
      out('  the code is valid for a few minutes; waiting...');
    } else {
      out('session already linked — reconnecting');
    }

    const keepAlive = setInterval(() => {}, 10000);
    client.once('connected',    () => clearInterval(keepAlive));
    client.once('auth_failure', () => clearInterval(keepAlive));
  } catch (e) {
    fail(e.message);
    notConnected();
  }
}

// Link by QR instead of a pairing code. Same companion connection, but nothing
// asks for a code — the server volunteers a pair-device, the client turns each
// ref into a QR, and this draws it in the terminal for the phone to scan.
async function doConnectWebQr(phone) {
  phone = normalizePhone(phone);
  const client = new WhalibmobClient({ sessionDir: _sessDir, ...readOption(), messageStore: messageStoreOption() });
  attachEvents(client);

  let renderQr = null;
  try {
    const qrcode = require('qrcode-terminal');
    renderQr = (text) => qrcode.generate(text, { small: true }, (art) => out('\n' + art));
  } catch (_) {
    out('  (qrcode-terminal is not installed — printing the raw QR string instead)');
    out('  install it for a scannable image:  npm install qrcode-terminal');
    renderQr = (text) => { out(''); out(text); out(''); };
  }

  client.on('qr', ({ qr, remaining }) => {
    out('');
    hr();
    out('  scan this from the phone that owns +' + phone + ':');
    out('    WhatsApp → Settings → Linked Devices → Link a device');
    hr();
    renderQr(qr);
    out('  the code refreshes on its own' +
        (remaining ? ' (' + remaining + ' more before it expires)' : '') + '; waiting...');
  });

  client.on('qr_timeout', () => {
    out('  the QR set expired — run /qrcode ' + phone + ' again for a fresh one');
  });

  // WhatsApp can offer a passkey link to an account that has a passkey. A
  // terminal has no authenticator to answer with, so say what is happening and
  // that the QR, drawn again just above, still works.
  client.on('passkey_request', () => {
    out('  this account offered a passkey link, which the shell cannot answer; scan the QR above instead');
  });

  client.once('paired', (pp) => {
    out('');
    out('  scanned — linked as ' + pp.jid + (pp.lid ? '  (' + pp.lid + ')' : ''));
    out('  device slot ' + pp.deviceIndex + (pp.platform ? '  ·  primary is ' + pp.platform : ''));
    out('  finishing handshake...');
  });

  client.on('history_sync', (r) => {
    out('  history  ' + r.syncTypeName +
        '  chats=' + r.chats.length + '  contacts=' + r.contacts.length);
  });

  client.once('connected', () => {
    _client = client;
    _phone  = phone;
    out('connected as +' + phone + '  (web / companion)');
    _rl.setPrompt('wa +' + phone + '> ');
    _rl.prompt();
  });

  const alreadyLinked = hasWebSession(phone);
  try {
    // connectWeb WITHOUT requestPairingCode — that is what makes the server
    // offer the QR pair-device instead of waiting on a code.
    await client.connectWeb(phone, { syncFullHistory: true });
    if (alreadyLinked) out('session already linked — reconnecting');

    const keepAlive = setInterval(() => {}, 10000);
    client.once('connected',    () => clearInterval(keepAlive));
    client.once('auth_failure', () => clearInterval(keepAlive));
  } catch (e) {
    fail(e.message);
    notConnected();
  }
}

async function doConnect(phone) {
  phone = normalizePhone(phone);

  // A WA_VERSION left in .env is announced by every connect from this
  // directory, in place of the version the session was registered with, and a
  // stale one is refused with a 405 that says nothing about where the value
  // came from.
  if (process.env.WA_VERSION) {
    warn('WA_VERSION=' + process.env.WA_VERSION + ' is pinned (shell or .env in ' +
         process.cwd() + ') — connecting announces it instead of the version ' +
         'stored in the session. Unset it to use the session\'s own.');
  }

  // Before the client, so before the store it opens at login.
  if (_messageStoreUnlock) await unlockMessageStore(sessionDirFor(_sessDir, phone), phone, askYesNo);

  const client = new WhalibmobClient({ sessionDir: _sessDir, ...readOption(), messageStore: messageStoreOption() });
  attachEvents(client);

  // The session may be re-filed mid-connect when WhatsApp turns out to keep the
  // account under a different form of the number. Everything from here on has
  // to use the corrected one, including the prompt.
  client.on('number_corrected', ({ from, to }) => {
    phone = to;
    out('  this account is registered as +' + to + ' (not +' + from + ') — session updated');
  });

  client.once('connected', () => {
    _client = client;
    _phone  = phone;
    out('connected as +' + phone);
    _rl.setPrompt('wa +' + phone + '> ');
    _rl.prompt();
  });

  try {
    await client.init(phone);
    const keepAlive = setInterval(() => {}, 10000);
    client.once('connected',    () => clearInterval(keepAlive));
    client.once('auth_failure', () => clearInterval(keepAlive));
  } catch (e) {
    fail(e.message);
    if (/No (primary )?session for/i.test(e.message)) {
      if (hasWebSession(phone)) {
        out('  this number is linked as a companion — use:  /pair ' + phone);
      } else {
        out('  register it:  /reg code ' + phone + '   then  /reg confirm ' + phone + ' <code>');
        out('  or link it to an account already on a phone:  /pair ' + phone);
      }
    } else if (e.code === '401' || /auth failure 401/i.test(e.message)) {
      // 401 says the credentials were refused; it does not say whether the
      // number itself is still registered. Ask, so the next step is obvious.
      out('  checking whether the number is still registered...');
      try {
        const probe = await client.checkSessionAlive();

        if (probe.mismatch) {
          // Reached only when the automatic correction inside init() could not
          // run — a session already exists under the canonical number, or the
          // rename failed. Say what it would have done.
          hr();
          out('  the session is filed under a number WhatsApp does not use');
          out('    session : +' + probe.current);
          out('    server  : +' + probe.canonical);
          hr();
          out('  this is normally corrected automatically; it could not be here.');
          out('  check whether a session for +' + probe.canonical + ' already exists,');
          out('  then:  /fixnumber');
        } else if (probe.alive) {
          out('  the number IS still registered, but this device was logged out.');
          out('  register it again:  /reg code ' + phone);
        } else if (probe.error) {
          out('  could not reach the registration endpoint: ' + probe.error);
        } else {
          out('  the registration is gone server-side (' + (probe.status || 'no status') + ').');
          out('  register it again:  /reg code ' + phone);
        }
        // keep the client around so /fixnumber has a store to work from
        _pendingFix = probe.mismatch ? { client, probe } : null;
      } catch (probeErr) {
        out('  status check failed: ' + probeErr.message);
      }
    }
    notConnected();
  }
}

// Put the shell back in its disconnected state.
function notConnected() {
  _client = null;
  _phone  = null;
  if (_rl) { _rl.setPrompt('wa> '); _rl.prompt(); }
}

// ─── guard ────────────────────────────────────────────────────────────────────

function requireConn() {
  if (!_client || !_client.connected) throw new Boom('not connected — use /connect <phone>', { statusCode: 428 });
}

// ─── tokenizer ────────────────────────────────────────────────────────────────

// Pull `--flag value` out of a token list, in place, and hand back the value.
// Removing it keeps every positional argument at the index the usage line
// promises, whichever end of the command the flag was typed at.
function takeFlag(toks, flag) {
  const i = toks.indexOf(flag);
  if (i === -1) return null;
  const value = (i + 1 < toks.length && !toks[i + 1].startsWith('--')) ? toks[i + 1] : null;
  toks.splice(i, value === null ? 1 : 2);
  return value;
}

function tokens(line) {
  const s = String(line || '');
  const t = []; let b = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    // A quote groups only when it opens an argument and is actually closed
    // later in the line.
    if ((c === '"' || c === "'") && b === '') {
      const end = s.indexOf(c, i + 1);
      if (end !== -1) { b += s.slice(i + 1, end); i = end; continue; }
    }
    if (c === ' ') { if (b) { t.push(b); b = ''; } } else b += c;
  }
  if (b) t.push(b);
  return t;
}

// companion linking
// This number as the primary: it approves a separate companion (WhatsApp Web)
// and hands it the chats it has kept.

const printLines = (lines) => { for (const line of lines) out(line); };

// A failure as linkCommands explains it: what happened, the step to take, and
// the code to report. Never a stack.
function failLink(e, context) {
  const [first, ...rest] = LinkCli.describeError(e, context);
  fail(first);
  printLines(rest);
}

function linkUsage(usage, ...more) {
  fail('usage: ' + usage);
  for (const line of more) out('  ' + line);
}

// Approving a companion is the primary's job. A companion session would be
// refused by the library too, in terms that do not say what to do instead.
function requirePrimary() {
  requireConn();
  if (_client._mode !== 'mobile') {
    const e = new Boom('PRIMARY_LINK_PRIMARY_REQUIRED');
    e.code = 'PRIMARY_LINK_PRIMARY_REQUIRED';
    throw e;
  }
}

// y/N through the shell's own reader: a second reader on the same stdin would
// split the answer with it.
function askYesNo(question) {
  return new Promise((resolve) => {
    if (!_rl && process.stdin.isTTY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      return rl.question(question, (answer) => { rl.close(); resolve(/^y(es)?$/i.test(String(answer).trim())); });
    }
    if (!_rl || _linkAsking) return resolve(false);
    _linkAsking = true;
    _rl.question(question, (answer) => {
      _linkAsking = false;
      resolve(/^y(es)?$/i.test(String(answer).trim()));
    });
  });
}

// Asked only when the readiness check says the history is partial, after it
// has printed what is and is not in it, and after the request is chosen: the
// question (linkCommands' words) names that browser.
const confirmHistory = (readiness, ask) =>
  askYesNo(((ask && ask.question) || 'approve the link and send this history?') + '  [y/N] ');

// The number this connection is the primary for.
const linkPhone = () => String((_client && _client.store && _client.store.phoneNumber) || _phone || '');

function linkOutcome(result) {
  if (result && result.status === 'aborted') out('cancelled: nothing was approved');
}

// The proof /link-confirm takes: a file, or the JSON itself. It is read off
// the line as typed, because the tokenizer drops quotes that JSON needs.
function proofText(arg) {
  const quoted = /^(["'])([\s\S]*)\1$/.exec(arg);
  const text = quoted ? quoted[2].trim() : arg;
  if (text.startsWith('{')) return { text };
  const file = path.resolve(expandHome(text));
  try { return { text: fs.readFileSync(file, 'utf8') }; }
  catch (error) { return { file, error }; }
}

async function linkCommand(cmd, p, line) {
  const K = LinkCli.COMMANDS;
  _linkActive++;
  try {
    switch (cmd) {
      case '/link-code': {
        // Web shows the code in two halves, and `ABCD EFGH` is how it gets
        // typed. A half is never a whole code, so two 4-character tokens are
        // one code, and the selector, if any, comes after them.
        const split = p.length >= 3 && p[1].length === 4 && p[2].length === 4;
        const args = split ? [p[0], p[1] + p[2], ...p.slice(3)] : p;
        if (!args[1] || args.length > 3) {
          return linkUsage('/link-code CODE [n|id]',
            'CODE  the 8-character code WhatsApp Web shows after "Link with phone number"',
            'n|id  which request, when ' + K.invitations + ' lists more than one: its number or its id');
        }
        requirePrimary();
        linkOutcome(await LinkCli.runLinkCode({
          client: _client, code: args[1], selector: args[2], confirm: confirmHistory, print: out
        }));
        return;
      }

      case '/link-qr': {
        if (p.length !== 2) {
          return linkUsage('/link-qr PAYLOAD', 'PAYLOAD  the text of the QR WhatsApp Web shows, or its wa.me link');
        }
        requirePrimary();
        linkOutcome(await LinkCli.runLinkQr({ client: _client, payload: p[1], confirm: confirmHistory, print: out }));
        return;
      }

      case '/link-invitations': {
        if (p.length > 1) return linkUsage('/link-invitations');
        requirePrimary();
        // One reading of the clock, so what is grouped is what is shown.
        const now = Date.now();
        printLines(LinkCli.formatInvitations(LinkCli.groupInvitations(await _client.getPrimaryLinkInvitations(), now), now));
        return;
      }

      case '/link-status': {
        if (p.length > 1) return linkUsage('/link-status');
        requirePrimary();
        printLines(LinkCli.formatLinkStatus(await _client.getPrimaryLinkStatus()));
        return;
      }

      case '/linked-devices': {
        if (p.length > 1) return linkUsage('/linked-devices');
        requirePrimary();
        // The status carries the device list and the journal, from one query:
        // how and when the companion was linked and what history it was handed
        // are kept in the journal, so they outlive the run that made the link.
        const status = await _client.getPrimaryLinkStatus();
        printLines(LinkCli.formatLinkedDevices({ phone: linkPhone(), devices: status && status.devices, journal: status }));
        return;
      }

      case '/link-retire': {
        if (p.length > 1) return linkUsage('/link-retire');
        requirePrimary();
        const result = await _client.retireAbsentPrimaryLink();
        out('retired the unfinished approval' +
            (result && result.operationId ? ' (operation ' + String(result.operationId).slice(0, 8) + ')' : '') +
            '; nothing was linked');
        printLines(LinkCli.formatLinkStatus(await _client.getPrimaryLinkStatus()));
        return;
      }

      case '/link-remove': {
        const which = (p[1] || '').toLowerCase().replace(/^#/, '');
        if (p.length !== 2 || !(which === 'all' || /^[1-9]\d?$/.test(which))) {
          return linkUsage('/link-remove ID|all', 'ID   the number /linked-devices shows, without the #', 'all  every companion of this number');
        }
        requirePrimary();
        const { removed } = await _client.removeLinkedDevice(which === 'all' ? { all: true } : { deviceId: Number(which) });
        out(removed.length ? 'unlinked  ' + removed.map(id => '#' + id).join(' ') : 'no companion linked');
        return;
      }

      case '/link-confirm': {
        const arg = line.replace(/^\S+\s*/, '');
        if (!arg) {
          return linkUsage(K.reconcile,
            "FILE  a file holding the companion's public proof JSON",
            'JSON  or that JSON itself, on the line');
        }
        requirePrimary();
        const given = proofText(arg);
        if (given.error) {
          fail('could not read ' + given.file + ' (' + (given.error.code || given.error.message) + ')');
          out('  next: ' + LinkCli.explainError('PRIMARY_LINK_WEB_PROOF_INVALID').next);
          return;
        }
        const { parseWhatsAppWebPublicProof } = require('./lib/WhatsAppWebProof');
        const result = await _client.reconcilePrimaryLink(parseWhatsAppWebPublicProof(given.text));
        out("confirmed: the companion's proof was verified" +
            (result && Number.isFinite(result.deviceId) ? ' (companion #' + result.deviceId + ')' : ''));
        printLines(LinkCli.formatLinkStatus(await _client.getPrimaryLinkStatus()));
        return;
      }

      case '/link-bootstrap': {
        const options = { history: 'store', resume: false, resendUncertain: false };
        for (const t of p.slice(1)) {
          if (t === '--resume') options.resume = true;
          else if (t === '--resend-uncertain') options.resendUncertain = true;
          else {
            return linkUsage('/link-bootstrap [--resume] [--resend-uncertain]',
              '--resume            continue the last attempt after its last accepted step (harmless when there is none)',
              '--resend-uncertain  with --resume: send once more a step whose reply never came');
          }
        }
        requirePrimary();
        // A resend is a resend of the attempt on record; without --resume the
        // library would refuse it as already attempted.
        if (options.resendUncertain && !options.resume) {
          options.resume = true;
          out('note: --resend-uncertain only counts on a resume, so this runs as ' + K.resend);
        }
        out('sending the stored history to the companion...');
        const result = await _client.bootstrapPrimaryCompanion(options);
        printLines(LinkCli.formatBootstrapResult(result));
        return;
      }

      case '/link-unlock': {
        if (p.length > 1) return linkUsage('/link-unlock');
        // No connection needed: the lock is a file, and a session that cannot
        // link because of it is still able to connect. Who holds it is shown
        // first, and it is broken only on a y; Enter is no.
        if (!_client) throw new Boom('not connected — use /connect <phone>', { statusCode: 428 });
        await LinkCli.runLinkUnlock({ client: _client, confirm: (question) => askYesNo(question + '  [y/N] '), print: out });
        return;
      }
    }
  } catch (e) {
    failLink(e, cmd === '/link-unlock' ? 'unlock' : cmd === '/link-bootstrap' ? 'bootstrap' : undefined);
  } finally {
    _linkActive--;
  }
}

// ─── command dispatch ─────────────────────────────────────────────────────────

async function handleLine(line) {
  if (!line) { _rl.prompt(); return; }
  const caller = _flash && FlashCall.bareNumber(line);
  if (caller) line = '/reg confirm ' + _flash.phone + ' ' + caller;
  const p   = tokens(line);
  const cmd = p[0] && p[0].toLowerCase();

  try {
    switch (cmd) {

      case '/help':
        out('\n' + HELP + '\n');
        break;

      case '/quit': case '/exit':
        out('disconnecting...');
        if (_client) { try { _client.disconnect(); } catch (_) {} }
        process.exit(0);

      case '/session': {
        if (!_client || !_client.store) { fail('not connected'); break; }
        let _meJid = '—';
        try { _meJid = assertMeId(_client.store); } catch (_) {}
        const web = _client._mode === 'web';
        hr();
        kv('phone',   _client.store.phoneNumber);
        kv('mode',    web ? 'web / companion' : 'mobile / primary');
        kv('jid',     web && _client.store.me ? _client.store.me.id : _meJid);
        if (web) {
          kv('lid',    (_client.store.me && _client.store.me.lid) || '—');
          kv('device', String(_client.store.deviceIndex || 0));
          kv('primary', _client.store.platform || '—');
        }
        kv('name',    _client.store.pushName || _client.store.name || '—');
        kv('session', _sessDir);
        hr();
        break;
      }

      case '/connect': {
        const ph = p[1];
        if (!ph) { fail('usage: /connect <phone> [sms|pair]'); break; }
        if (_client && _client.connected) { fail('already connected'); break; }
        const phn = normalizePhone(ph);
        const forced = (p[2] || '').toLowerCase();
        const method = forced === 'pair' || forced === 'pairing' ? 'pairing'
                     : forced === 'sms'                          ? 'sms'
                     : resolveLoginMethod(phn);
        // Nothing on disk to connect with. Say which of the two things to do
        // rather than picking one and letting the server explain it as a 401.
        if (!method) {
          fail('no session for +' + phn);
          out('  register it as its own device:  /reg code ' + phn);
          out('  or link it to an account:       /pair ' + phn);
          break;
        }
        out('connecting as ' + (method === 'pairing' ? 'companion (pairing code)'
                                                     : 'primary device (sms)') + '...');
        if (method === 'pairing') await doConnectWeb(phn);
        else                      await doConnect(phn);
        break;
      }

      case '/fixnumber': {
        if (!_pendingFix) {
          fail('nothing to fix — run /connect <phone> first and let it report a mismatch');
          break;
        }
        const { client, probe } = _pendingFix;
        out('renaming session +' + probe.current + ' → +' + probe.canonical + '...');
        const r = await client.adoptCanonicalNumber(probe.canonical);
        out('  moved ' + r.files.length + ' file(s)');
        _pendingFix = null;
        out('now connect with the number WhatsApp uses:');
        out('  /connect ' + r.phoneNumber);
        break;
      }

      case '/pair': {
        const ph = p[1] || _phone;
        if (!ph) {
          fail('usage: /pair <phone> [8-char-code]');
          out('  the phone number is the account you want to link to, digits only');
          out('  example: /pair 919634847671');
          break;
        }
        if (_client && _client.connected) { fail('already connected — /disconnect first'); break; }
        out('connecting...');
        await doConnectWeb(ph, { customCode: p[2] });
        break;
      }

      case '/qrcode':
      case '/qr': {
        const ph = p[1] || _phone;
        if (!ph) {
          fail('usage: /qrcode <phone>');
          out('  links the number as a companion by QR instead of a pairing code');
          out('  a QR is drawn in the terminal — scan it from the phone that owns');
          out('  the number:  WhatsApp → Linked Devices → Link a device');
          out('  example: /qrcode 919634847671');
          break;
        }
        if (_client && _client.connected) { fail('already connected — /disconnect first'); break; }
        out('connecting...');
        await doConnectWebQr(ph);
        break;
      }

      // ── companion linking (this number as the primary) ─────────────────────

      case '/link-code':
      case '/link-qr':
      case '/link-invitations':
      case '/link-status':
      case '/linked-devices':
      case '/link-retire':
      case '/link-remove':
      case '/link-confirm':
      case '/link-bootstrap':
      case '/link-unlock':
        await linkCommand(cmd, p, line);
        break;

      case '/logout': {
        requireConn();
        if (_client._mode !== 'web') {
          fail('+' + _phone + ' is registered here: this is the account\'s own phone, with nothing to unlink from');
          out('  /disconnect closes the connection and keeps the account');
          break;
        }
        if (!(await askYesNo('unlink this device from +' + _phone + '?  [y/N] '))) { out('still linked'); break; }
        out('unlinking...');
        const phone = _phone, removed = await _client.logout();
        notConnected();
        if (!removed) {
          fail('WhatsApp did not confirm the removal');
          out('  check Linked devices on the phone, and remove this one there if it is still listed');
          break;
        }
        out('unlinked  history and messages stay in the session folder');
        out('link again with:  /pair ' + phone + '   or  /qrcode ' + phone);
        break;
      }

      case '/disconnect':
        if (_client) { _client.disconnect(); _client = null; _phone = null; }
        _rl.setPrompt('wa> ');
        out('disconnected');
        break;

      case '/reconnect': {
        if (!_client) { fail('not connected'); break; }
        // A companion session has no primary registration of its own, so it can
        // only come back the way it was linked. Read the mode before the
        // disconnect, while the client that knows it is still the current one.
        const web = _client._mode === 'web';
        _client.disconnect();
        await new Promise(r => setTimeout(r, 1200));
        out('reconnecting...');
        if (web) await doConnectWeb(_phone);
        else     await doConnect(_phone);
        break;
      }

      // ── messaging ──────────────────────────────────────────────────────────

      case '/send': {
        requireConn();
        const [, jR, ...rest] = p;
        const jid = normalizeJid(jR);
        if (!jid || !rest.length) { fail('usage: /send <jid> <text>'); break; }
        const _t0 = Date.now();
        out('sending...');
        _client.sendText(jid, rest.join(' '))
          .then(r  => out('sent  ' + (r && r.id ? r.id : r) + '  (' + (Date.now() - _t0) + 'ms)'))
          .catch(e => fail('send error: ' + e.message));
        break;
      }

      case '/image': {
        requireConn();
        const [, jR, file, ...cap] = p;
        const jid = normalizeJid(jR);
        if (!jid || !file) { fail('usage: /image <jid> <file> [caption]'); break; }
        out('uploading...');
        _client.sendImage(jid, file, { caption: cap.join(' ') || undefined })
          .then(r => out('sent  ' + (r && r.id ? r.id : r)))
          .catch(e => fail('image error: ' + e.message));
        break;
      }

      case '/button':
      case '/card':
      case '/list':
      case '/carousel':
      case '/legacybuttons':
      case '/template':
      case '/flowreply': {
        const jid = normalizeJid(p[1]);
        const rest = InteractiveCli.restOfLine(line);
        if (!jid || !rest.trim()) { InteractiveCli.usageOf(cmd).forEach((l, i) => (i ? out : fail)(l)); break; }
        let spec;
        try { spec = InteractiveCli.parseInteractiveCommand(cmd, rest); } catch (e) {
          fail(e.message);
          (e.usage || []).forEach(l => out(l));
          break;
        }
        requireConn();
        out('sending...');
        _client[spec.method](jid, spec.opts)
          .then(r => out('sent  ' + (r && r.id ? r.id : r)))
          .catch(e => fail(cmd.slice(1) + ' error: ' + e.message));
        break;
      }

      case '/video': {
        requireConn();
        const [, jR, file, ...cap] = p;
        const jid = normalizeJid(jR);
        if (!jid || !file) { fail('usage: /video <jid> <file> [caption]'); break; }
        out('uploading...');
        _client.sendVideo(jid, file, { caption: cap.join(' ') || undefined })
          .then(r => out('sent  ' + (r && r.id ? r.id : r)))
          .catch(e => fail('video error: ' + e.message));
        break;
      }

      case '/audio': {
        requireConn();
        const [, jR, file] = p;
        const jid = normalizeJid(jR);
        if (!jid || !file) { fail('usage: /audio <jid> <file>'); break; }
        out('uploading...');
        _client.sendAudio(jid, file, {})
          .then(r => out('sent  ' + (r && r.id ? r.id : r)))
          .catch(e => fail('audio error: ' + e.message));
        break;
      }

      case '/ptt': {
        requireConn();
        const [, jR, file] = p;
        const jid = normalizeJid(jR);
        if (!jid || !file) { fail('usage: /ptt <jid> <file>'); break; }
        out('uploading...');
        _client.sendAudio(jid, file, { ptt: true })
          .then(r => out('sent  ' + (r && r.id ? r.id : r)))
          .catch(e => fail('ptt error: ' + e.message));
        break;
      }

      case '/doc': {
        requireConn();
        const [, jR, file, fname] = p;
        const jid = normalizeJid(jR);
        if (!jid || !file) { fail('usage: /doc <jid> <file> [name]'); break; }
        out('uploading...');
        _client.sendDocument(jid, file, { fileName: fname || path.basename(file) })
          .then(r => out('sent  ' + (r && r.id ? r.id : r)))
          .catch(e => fail('document error: ' + e.message));
        break;
      }

      case '/sticker': {
        requireConn();
        const [, jR, file] = p;
        const jid = normalizeJid(jR);
        if (!jid || !file) { fail('usage: /sticker <jid> <file>'); break; }
        out('uploading...');
        _client.sendSticker(jid, file, {})
          .then(r => out('sent  ' + (r && r.id ? r.id : r)))
          .catch(e => fail('sticker error: ' + e.message));
        break;
      }

      case '/react': {
        requireConn();
        const [, jR, msgId, emoji, whose] = p;
        const jid = normalizeJid(jR);
        if (!jid || !msgId || !emoji) {
          fail('usage: /react <jid> <msgId> <emoji>|remove [me|sender]');
          out('  me      the message is one you sent');
          out('  sender  in a group, who sent the message');
          break;
        }
        _client.sendReaction(jid, msgId, emoji.toLowerCase() === 'remove' ? '' : emoji.trim(), messageOwner(whose))
          .then(r => out('sent  ' + (r && r.id ? r.id : r)))
          .catch(e => fail('react error: ' + e.message));
        break;
      }

      case '/edit': {
        requireConn();
        const [, jR, msgId, ...rest] = p;
        const jid = normalizeJid(jR);
        if (!jid || !msgId || !rest.length) { fail('usage: /edit <jid> <msgId> <text>'); break; }
        _client.editMessage(msgId, jid, rest.join(' '))
          .then(() => out('edited  ' + msgId))
          .catch(e => fail('edit error: ' + e.message));
        break;
      }

      case '/delete': {
        requireConn();
        const [, jR, msgId, scopeRaw, sender] = p;
        const jid = normalizeJid(jR);
        const scope = (scopeRaw || '').toLowerCase();
        if (!jid || !msgId || (scope && scope !== 'all')) {
          fail('usage: /delete <jid> <msgId> [all [sender]]');
          out("  sender  who sent it, when you are a group admin deleting somebody else's message");
          break;
        }
        const owner = sender ? messageOwner(sender) : { fromMe: true };
        _client.deleteMessage(msgId, jid, owner.fromMe, scope === 'all', { participant: owner.participant })
          .then(() => out('deleted  ' + (scope === 'all' ? 'for everyone' : 'for me')))
          .catch(e => fail('delete error: ' + e.message));
        break;
      }

      case '/status': {
        requireConn();
        const [, ...rest] = p;
        if (!rest.length) {
          fail('usage: /status <text>   |   /status image|video|audio <file> [caption]');
          break;
        }
        const kind = rest[0] && rest[0].toLowerCase();
        let r;
        if ((kind === 'image' || kind === 'video' || kind === 'audio') && rest[1]) {
          const opts = { [kind]: rest[1] };
          if (rest.length > 2) opts.caption = rest.slice(2).join(' ');
          r = await _client.sendStatus(opts);
        } else {
          r = await _client.sendStatus(rest.join(' '));
        }
        out('status posted  ' + (r && r.id ? r.id : ''));
        break;
      }

      case '/forward': {
        requireConn();
        const [, jR, ...rest] = p;
        const jid = normalizeJid(jR);
        if (!jid || !rest.length) { fail('usage: /forward <jid> <text>'); break; }
        const r = await _client.forwardMessage(jid, rest.join(' '));
        out('forwarded  ' + (r && r.id ? r.id : r));
        break;
      }

      // ── quoted reply ────────────────────────────────────────────────────────
      // /reply <jid> <msgId> <senderJid> <text>
      // senderJid = same as jid for DMs; the group member's JID for groups

      case '/reply': {
        requireConn();
        const [, jR, msgId, senderR, ...rest] = p;
        const jid    = normalizeJid(jR);
        const sender = normalizeJid(senderR);
        if (!jid || !msgId || !sender || !rest.length) {
          fail('usage: /reply <jid> <msgId> <senderJid> <text>');
          out('  DM example:    /reply 491234567890@s.whatsapp.net ABC123 491234567890@s.whatsapp.net Hello!');
          out('  Group example: /reply 120363000@g.us ABC123 491234567890@s.whatsapp.net Hello!');
          break;
        }
        const r = await _client.sendReply(jid, msgId, sender, rest.join(' '));
        out('replied  ' + (r && r.id ? r.id : r));
        break;
      }

      // ── location ───────────────────────────────────────────────────────────
      // /location <jid> <lat> <lon> [name] [| address]

      case '/location': {
        requireConn();
        const [, jR, latStr, lonStr, ...rest] = p;
        const jid = normalizeJid(jR);
        const lat = parseFloat(latStr);
        const lon = parseFloat(lonStr);
        if (!jid || isNaN(lat) || isNaN(lon)) {
          fail('usage: /location <jid> <lat> <lon> [name] [| address]');
          break;
        }
        const combined = rest.join(' ');
        const pipeParts = combined.split('|').map(s => s.trim());
        const name    = pipeParts[0] || undefined;
        const address = pipeParts[1] || undefined;
        const r = await _client.sendLocation(jid, lat, lon, { name, address });
        out('sent  ' + (r && r.id ? r.id : r));
        break;
      }

      // ── contact vcard ──────────────────────────────────────────────────────
      // /vcard <jid> <displayName> <vcard-string>
      // The vCard can be a full multi-line string (wrap in quotes in the shell)

      case '/vcard': {
        requireConn();
        const [, jR, dName, ...vcardParts] = p;
        const jid = normalizeJid(jR);
        if (!jid || !dName || !vcardParts.length) {
          fail('usage: /vcard <jid> <displayName> <vcard-string>');
          break;
        }
        // A line typed in the shell has no line breaks; \n stands for one.
        const vcard = vcardParts.join(' ').replace(/\\r?\\n|\\n/g, '\n');
        const r = await _client.sendContact(jid, dName, vcard);
        out('sent  ' + (r && r.id ? r.id : r));
        break;
      }

      // ── presence ───────────────────────────────────────────────────────────

      case '/online':   requireConn(); _client.setOnline(true);  out('online'); break;
      case '/offline':  requireConn(); _client.setOnline(false); out('offline'); break;

      case '/typing': {
        requireConn();
        const jid = normalizeJid(p[1]);
        if (!jid) { fail('usage: /typing <jid>'); break; }
        _client.setChatPresence(jid, 'composing');
        out('typing in ' + jid);
        break;
      }

      case '/recording': {
        requireConn();
        const jid = normalizeJid(p[1]);
        if (!jid) { fail('usage: /recording <jid>'); break; }
        _client.setChatPresence(jid, 'recording');
        out('recording in ' + jid);
        break;
      }

      case '/stop': {
        requireConn();
        const jid = normalizeJid(p[1]);
        if (!jid) { fail('usage: /stop <jid>'); break; }
        _client.setChatPresence(jid, 'paused');
        out('stopped in ' + jid);
        break;
      }

      case '/subscribe': {
        requireConn();
        const jid = normalizeJid(p[1]);
        if (!jid) { fail('usage: /subscribe <jid>'); break; }
        _client.subscribeToPresence(jid);
        out('subscribed to ' + jid);
        break;
      }

      // ── profile ────────────────────────────────────────────────────────────

      case '/name': {
        requireConn();
        const name = p.slice(1).join(' ');
        if (!name) { fail('usage: /name <text>'); break; }
        const synced = await _client.changeName(name);
        out(synced
          ? 'name announced; linked-device App State write accepted'
          : 'name announced and saved for reconnect; linked-device App State write unconfirmed');
        out('the other phone may refresh its ~name when it receives your next message');
        break;
      }

      case '/about': {
        requireConn();
        const text = p.slice(1).join(' ');
        if (!text) { fail('usage: /about <text>'); break; }
        await _client.changeAbout(text);

        // The server answers the set IQ before the new about has to be visible
        // anywhere, so "result" is not the same as "changed" — this used to
        // report success on the strength of that empty reply alone.
        let stored = null;
        try { stored = await _client.queryOwnAbout(); } catch (_) {}
        if (stored === text)  out('about updated');
        else if (stored)      out('sent, but the server still reports: ' + stored);
        else                  out('sent, and the server accepted it — it reports no about for this number yet');

        // An about that is stored and still nowhere to be seen is a privacy
        // setting rather than a failed write: on the wire the category that
        // governs who may read it is "status".
        try {
          const priv = await _client.queryPrivacySettings({ force: true });
          if (priv && priv.status && priv.status !== 'all') {
            out('  about visibility is "' + priv.status + '" — /privacy status all shows it to everyone');
          }
        } catch (_) {}
        break;
      }

      case '/privacy': {
        requireConn();
        const [, type, value] = p;
        // with no arguments, show what the settings currently are
        if (!type) {
          const s = await _client.queryPrivacySettings({ force: true });
          out('  privacy settings');
          for (const k of Object.keys(s)) out('    ' + k.padEnd(14) + (s[k] || '(unset)'));
          break;
        }
        if (!value) {
          fail('usage: /privacy [<type> <value>]');
          out('  types:  last_seen  profile_picture  status  online  read_receipts');
          out('          groups_add  call_add  messages  defense  stickers');
          out('  values: all  contacts  contact_blacklist  contact_allowlist  none');
          out('          not every setting takes every value — read_receipts is');
          out('          all/none, online is all/match_last_seen. on and off are');
          out('          accepted and translated.');
          out('          match_last_seen  known  on_standard  off');
          break;
        }
        await _client.changePrivacySetting(type, value);
        out('privacy updated  ' + type + ' = ' + value);
        break;
      }

      case '/photo': {
        requireConn();
        const file = p[1];
        if (!file) { fail('usage: /photo <file>   (or /photo remove)'); break; }
        if (file !== 'remove' && !fs.existsSync(file)) { fail('file not found: ' + file); break; }
        const buf = file === 'remove' ? null : fs.readFileSync(file);
        const picId = await _client.changeProfilePicture(buf);
        out(picId === 'remove' ? 'profile picture removed'
                               : 'profile picture updated' + (picId ? '  id=' + picId : ''));
        break;
      }

      case '/email': {
        requireConn();
        const action = (p[1] || '').toLowerCase();
        if (action === 'status' || action === '') {
          const st = await _client.getEmailStatus();
          if (!st.email) { out('  no email bound to this account'); break; }
          out('  email      ' + st.email);
          out('  verified   ' + (st.verified ? 'yes' : 'no'));
          out('  confirmed  ' + (st.confirmed ? 'yes' : 'no'));
          break;
        }
        if (action === 'set') {
          const addr = p[2];
          if (!addr) { fail('usage: /email set <address>'); break; }
          const st = await _client.setEmail(addr, { context: 'settings' });
          out('  email bound: ' + (st.email || addr));
          out('  next:  /email request    then  /email verify <code>');
          break;
        }
        if (action === 'request') {
          const lg = p[2] || 'en';
          const lc = p[3] || 'US';
          await _client.requestEmailCode({ lg, lc });
          out('  code sent — check the inbox, then:  /email verify <code>');
          break;
        }
        if (action === 'verify') {
          const code = p[2];
          if (!code) { fail('usage: /email verify <code>'); break; }
          const r = await _client.verifyEmailCode(code);
          if (r.verified) {
            out('  code accepted' + (r.email ? ' for ' + r.email : ''));
            out('  finishing:  /email confirm');
          } else {
            out('  not verified' + (r.autoVerifyFailed ? ' (auto-verify failed — run /email confirm)' : ''));
          }
          break;
        }
        if (action === 'confirm') {
          await _client.confirmEmail({ context: 'settings' });
          out('  email confirmed');
          break;
        }
        fail('usage: /email status|set <address>|request [lg] [lc]|verify <code>|confirm');
        break;
      }

      case '/2fa': {
        requireConn();
        const action = (p[1] || '').toLowerCase();
        if (action === 'status' || action === '') {
          const st = await _client.getTwoStepStatus();
          out('  two-step   ' + (st.enabled ? 'enabled' : 'disabled'));
          const em = await _client.getEmailStatus();
          if (em.email) {
            out('  email      ' + em.email);
            out('  verified   ' + (em.verified ? 'yes' : 'no'));
            out('  confirmed  ' + (em.confirmed ? 'yes' : 'no'));
          } else {
            out('  email      none');
          }
          break;
        }
        if (action === 'set') {
          const pin = p[2];
          const email = p[3];
          if (!pin) { fail('usage: /2fa set <pin> [email]'); break; }
          let st;
          try {
            st = await _client.setTwoStepPin(pin, email ? { email } : undefined);
          } catch (e) {
            if (e && e.pinSet) {
              out('  two-step PIN set (enabled)');
              fail('the recovery email could not be bound: ' + (e.message || e) +
                '  — retry it with /email set ' + email + ' then /email request');
              break;
            }
            throw e;
          }
          out('  two-step PIN set' + (st.enabled ? ' (enabled)' : ''));
          if (st.emailCodeSent) {
            out('  recovery email bound: ' + st.email);
            out('  code sent — check the inbox, then:  /2fa verify <code>');
          }
          break;
        }
        if (action === 'verify') {
          const code = p[2];
          if (!code) { fail('usage: /2fa verify <code>'); break; }
          const r = await _client.verifyTwoStepEmail(code);
          if (r.verified) {
            out('  recovery email verified' + (r.email ? ': ' + r.email : ''));
            out('  confirmed  ' + (r.confirmed ? 'yes' : 'no'));
          } else {
            out('  code not accepted' +
              (r.waitTimeSeconds ? ' — wait ' + r.waitTimeSeconds + 's before trying again' : ''));
          }
          break;
        }
        if (action === 'remove') {
          await _client.removeTwoStepPin();
          out('  two-step PIN removed');
          break;
        }
        fail('usage: /2fa status|set <pin> [email]|verify <code>|remove');
        break;
      }

      // ── contacts ───────────────────────────────────────────────────────────

      case '/whatsapp': {
        requireConn();
        const phones = p.slice(1);
        if (!phones.length) { fail('usage: /whatsapp <phone...>'); break; }
        out('checking...');
        const has = await _client.hasWhatsapp(phones.map(normalizePhone));
        if (!has || !has.length) { out('  none of those numbers have WhatsApp'); break; }
        out('  has WhatsApp (' + has.length + ')');
        has.forEach(j => out('    ' + j));
        break;
      }

      case '/picture': {
        requireConn();
        const jid  = normalizeJid(p[1]);
        const dest = p[2];
        if (!jid) { fail('usage: /picture <jid> [file]'); break; }
        const info = await _client.queryPictureInfo(jid);
        if (!info || !info.url) { out('  (no picture or private)'); break; }
        out('  ' + info.url);
        if (info.id) out('  id  ' + info.id);
        if (!dest) break;
        const buf = await _client.downloadProfilePicture(jid);
        if (!buf) { fail('download returned nothing'); break; }
        require('fs').writeFileSync(dest, buf);
        out('  saved  ' + dest + '  (' + buf.length + ' bytes)');
        break;
      }

      case '/read': {
        requireConn();
        const jid = normalizeJid(p[1]);
        const ids = p.slice(2);
        if (!jid) { fail('usage: /read <jid> [msgId...]'); break; }
        // Two different requests share the name: receipts for named messages,
        // and the whole chat. Without message ids there is nothing to send a
        // receipt for, so the chat itself is what gets marked.
        if (!ids.length) {
          await _client.markChatRead(jid);
          out('marked read');
          break;
        }
        _client.markRead(jid, ids);
        out('marked read  ' + ids.length + ' message(s) in ' + jid);
        break;
      }

      case '/autoread': {
        const val = (p[1] || '').toLowerCase();
        if (val !== 'on' && val !== 'off') { fail('usage: /autoread on|off'); break; }
        _autoRead = val === 'on';
        if (_client) _client.autoRead = _autoRead;
        out('auto read receipts  ' + val);
        break;
      }

      case '/contact': {
        requireConn();
        const sub = p[1] && p[1].toLowerCase();
        if (sub === 'about') {
          const jid = normalizeJid(p[2]);
          if (!jid) { fail('usage: /contact about <jid>'); break; }
          const text = await _client.queryAbout(jid);
          out('  ' + (text || '(empty or private)'));
        } else {
          fail('usage: /contact about <jid>');
        }
        break;
      }

      // ── chats ──────────────────────────────────────────────────────────────

      case '/restriction':
      case '/limit': {
        // --demo feeds a made-up restriction into this session and counts it
        // down, so the display can be checked without waiting to be restricted.
        // Nothing is sent and nothing is asked of the server.
        const demoAt = p.indexOf('--demo');
        if (demoAt !== -1) {
          const secs = parseInt(p[demoAt + 1], 10) || 5 * 3600;
          const { parseTimelockPayload } = require('./lib/ReachoutTimelock');
          if (!_client) { fail('/restriction --demo needs a client; use /connect first'); break; }
          const fake = parseTimelockPayload({
            is_active: true,
            time_enforcement_ends: String(Math.floor(Date.now() / 1000) + secs),
            enforcement_type: 'BIZ_QUALITY'
          });
          const shown = _client._setReachoutTimelock(fake, 'demo');
          hr();
          kv('status',    'RESTRICTED  (demo — not real)');
          kv('reason',    shown.reason);
          kv('remaining', shown.remaining);
          hr();
          _rl && _rl.pause();
          await countdown(_client, shown);
          _rl && _rl.resume();
          // Leave nothing behind that a later check could mistake for real.
          _client._reachoutTimelock = null;
          out('  demo over — nothing was recorded');
          break;
        }

        requireConn();
        const watch = !p.includes('--once');
        out('checking account restriction...');
        let st;
        try {
          _askingRestriction = true;
          st = await _client.fetchReachoutTimelock().finally(() => { _askingRestriction = false; });
        } catch (e) {
          fail(e.message);
          if (e.mexDecoded !== undefined) {
            out('');
            out('  The reply was read, but it says nothing about a restriction either');
            out('  way — so it is not being reported as an all-clear.');
            out('');
            out('  You will still be told if one starts: the server announces that, and');
            out('  the announcement carries the countdown.');
          } else if (e.mexFormat) {
            out('');
            out('  The query worked, but the reply is in an encoding that could not be');
            out('  decoded. Paste the bytes above when reporting this.');
          } else {
            out('');
            out('  If the reply is sketched above, paste that line when reporting this —');
            out('  it is the server\'s actual answer. Run with --debug for the raw stanza.');
          }
          break;
        }
        hr();
        if (!st.active) {
          kv('status', 'not restricted — you can start new chats');
          hr();
          break;
        }
        kv('status',    'RESTRICTED');
        kv('reason',    st.reason);
        kv('type',      st.enforcementType);
        kv('ends at',   st.endsAtDate && !st.expiryUnknown ? st.endsAtDate.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC') : 'unknown');
        kv('remaining', st.expiryUnknown ? 'the server did not say' : st.remaining);
        hr();
        out('  New chats with people you have never messaged are refused with');
        out('  error 463 until this expires. Existing conversations keep working,');
        out('  and sending more only makes the restriction longer.');
        out('');
        if (watch) {
          _rl && _rl.pause();
          await countdown(_client, st);
          _rl && _rl.resume();
        }
        break;
      }

      case '/appstate': {
        requireConn();
        const snapshot = p.includes('--snapshot');
        const names    = p.slice(1).filter(a => a !== '--snapshot');
        out('syncing app state' + (snapshot ? ' from scratch' : '') + '...');
        const r = await _client.syncAppState(names.length ? names : null, { snapshot });
        if (r.waitingForKeys) {
          out('  no app state key for this session.');
          out('  On a linked (pairing-code) session the key comes from your phone —');
          out('  open WhatsApp there and leave it connected for a moment.');
          out('  On an SMS session this device IS the primary, so there is no app');
          out('  state to read unless you have linked a companion to it.');
          break;
        }
        hr();
        for (const [name, info] of Object.entries(r.collections)) {
          if (info.waitingForKey) { kv(name, 'waiting for key ' + info.waitingForKey); continue; }
          kv(name, 'v' + info.version + '  ' + info.applied + ' change(s)' +
            (info.snapshot ? '  (full re-read)' : '') +
            (info.skipped ? '  ' + info.skipped + ' unreadable' : '') +
            (info.macOk === false ? '  — partial' : ''));
        }
        kv('total', r.applied + ' change(s) applied');
        hr();
        break;
      }

      case '/unread':
        requireConn();
        if (!p[1]) { fail('usage: /unread <jid>'); break; }
        out(chatResult('marked unread', await _client.markChatUnread(normalizeJid(p[1]))));
        break;

      case '/mute': {
        requireConn();
        const jid = normalizeJid(p[1]);
        if (!jid) { fail('usage: /mute <jid> [minutes]'); break; }
        const minutes = p[2] === undefined ? 0 : Number(p[2]);
        if (!Number.isFinite(minutes) || minutes < 0) { fail('usage: /mute <jid> [minutes]'); break; }
        const ms = Math.round(minutes * 60000);
        out(chatResult('muted  ' + jid, await _client.muteChat(jid, ms), true));
        break;
      }

      case '/unmute':
        requireConn();
        if (!p[1]) { fail('usage: /unmute <jid>'); break; }
        out(chatResult('unmuted', await _client.unmuteChat(normalizeJid(p[1])), true));
        break;

      case '/pin':
        requireConn();
        if (!p[1]) { fail('usage: /pin <jid>'); break; }
        out(chatResult('pinned', await _client.pinChat(normalizeJid(p[1]))));
        break;

      case '/unpin':
        requireConn();
        if (!p[1]) { fail('usage: /unpin <jid>'); break; }
        out(chatResult('unpinned', await _client.unpinChat(normalizeJid(p[1]))));
        break;

      case '/archive':
        requireConn();
        if (!p[1]) { fail('usage: /archive <jid>'); break; }
        out(chatResult('archived', await _client.archiveChat(normalizeJid(p[1]))));
        break;

      case '/unarchive':
        requireConn();
        if (!p[1]) { fail('usage: /unarchive <jid>'); break; }
        out(chatResult('unarchived', await _client.unarchiveChat(normalizeJid(p[1]))));
        break;

      case '/star': {
        requireConn();
        const [, jR, msgId, whose] = p;
        if (!jR || !msgId) { fail('usage: /star <jid> <msgId> [me|sender]'); break; }
        const owner = messageOwner(whose);
        out(chatResult('starred', await _client.starMessage(msgId, normalizeJid(jR), owner.fromMe, owner.participant)));
        break;
      }

      case '/unstar': {
        requireConn();
        const [, jR, msgId, whose] = p;
        if (!jR || !msgId) { fail('usage: /unstar <jid> <msgId> [me|sender]'); break; }
        const owner = messageOwner(whose);
        out(chatResult('unstarred', await _client.unstarMessage(msgId, normalizeJid(jR), owner.fromMe, owner.participant)));
        break;
      }

      case '/ephemeral': {
        requireConn();
        // The timer is set with a different stanza for a group than for a DM,
        // so the domain decides which one goes out.
        const raw = p[1] || '';
        const isGroupId = /@g\.us$/.test(raw) ||
                          (!raw.includes('@') && (/^\d+-\d+$/.test(raw) || /^120363\d*$/.test(raw)));
        const jid = isGroupId ? asGroupJid(raw) : normalizeJid(raw);
        const sec = p[2];
        if (!jid || sec === undefined) {
          fail('usage: /ephemeral <jid> <seconds>  (0=off  86400=1d  604800=1w  7776000=90d)');
          break;
        }
        await _client.changeEphemeralTimer(jid, parseInt(sec, 10) || 0);
        out('ephemeral timer set to ' + sec + 's for ' + jid);
        break;
      }

      case '/ephemeral-default': {
        requireConn();
        const sec = p[1];
        if (sec === undefined) {
          fail('usage: /ephemeral-default <seconds>  (0=off  86400=1d  604800=1w  7776000=90d)');
          break;
        }
        await _client.changeNewChatsEphemeralTimer(parseInt(sec, 10) || 0);
        out('default ephemeral timer set to ' + sec + 's for all new chats');
        break;
      }

      case '/block': {
        requireConn();
        const jid = normalizeJid(p[1]);
        if (!jid) { fail('usage: /block <jid>'); break; }
        const after = await _client.blockContact(jid);
        out('blocked  ' + jid + '  (' + after.length + ' blocked in total)');
        break;
      }

      case '/unblock': {
        requireConn();
        const jid = normalizeJid(p[1]);
        if (!jid) { fail('usage: /unblock <jid>'); break; }
        const left = await _client.unblockContact(jid);
        out('unblocked  ' + jid + '  (' + left.length + ' blocked in total)');
        break;
      }

      case '/blocklist': {
        requireConn();
        const list = await _client.queryBlockList();
        if (!list || !list.length) { out('  no blocked contacts'); break; }
        out('  blocked (' + list.length + ')');
        list.forEach(j => out('    ' + j));
        break;
      }

      // ── groups ─────────────────────────────────────────────────────────────

      case '/group': {
        requireConn();
        const sub = p[1] && p[1].toLowerCase();

        if (sub === 'create') {
          const name = p[2];
          const members = p.slice(3).map(normalizeJid);
          if (!name || !members.length) { fail('usage: /group create <name> <jid...>'); break; }
          out('creating group...');
          const r = await _client.createGroup(name, members);
          if (!r) { out('  no response'); break; }
          out('created  ' + (r.jid || ''));
          if (r.subject) out('  subject  ' + r.subject);
          if (r.participants && r.participants.length) {
            out('  members  ' + r.participants.map(p => p.jid).join(', '));
          }
        }
        else if (sub === 'leave') {
          const gj = asGroupJid(p[2]);
          if (!gj) { fail('usage: /group leave <jid>'); break; }
          await _client.leaveGroup(gj);
          out('left  ' + gj);
        }
        else if (sub === 'add') {
          const gj  = asGroupJid(p[2]);
          const jids = p.slice(3).map(normalizeJid);
          if (!gj || !jids.length) { fail('usage: /group add <jid> <member...>'); break; }
          printParticipantResults('added', await _client.addGroupParticipants(gj, jids));
        }
        else if (sub === 'remove') {
          const gj  = asGroupJid(p[2]);
          const jids = p.slice(3).map(normalizeJid);
          if (!gj || !jids.length) { fail('usage: /group remove <jid> <member...>'); break; }
          printParticipantResults('removed', await _client.removeGroupParticipants(gj, jids));
        }
        else if (sub === 'promote') {
          const gj  = asGroupJid(p[2]);
          const jids = p.slice(3).map(normalizeJid);
          if (!gj || !jids.length) { fail('usage: /group promote <jid> <member...>'); break; }
          printParticipantResults('promoted', await _client.promoteGroupParticipants(gj, jids));
        }
        else if (sub === 'demote') {
          const gj  = asGroupJid(p[2]);
          const jids = p.slice(3).map(normalizeJid);
          if (!gj || !jids.length) { fail('usage: /group demote <jid> <member...>'); break; }
          printParticipantResults('demoted', await _client.demoteGroupParticipants(gj, jids));
        }
        else if (sub === 'subject') {
          const gj   = asGroupJid(p[2]);
          const name = p.slice(3).join(' ');
          if (!gj || !name) { fail('usage: /group subject <jid> <name>'); break; }
          await _client.changeGroupSubject(gj, name);
          out('subject updated');
        }
        else if (sub === 'desc') {
          const gj   = asGroupJid(p[2]);
          const desc = p.slice(3).join(' ');
          if (!gj) { fail('usage: /group desc <jid> [text]'); break; }
          await _client.changeGroupDescription(gj, desc || null);
          out('description updated');
        }
        else if (sub === 'invite') {
          const gj = asGroupJid(p[2]);
          if (!gj) { fail('usage: /group invite <jid>'); break; }
          const link = await _client.queryGroupInviteLink(gj);
          out('  ' + (link || '(none)'));
        }
        else if (sub === 'revoke') {
          const gj = asGroupJid(p[2]);
          if (!gj) { fail('usage: /group revoke <jid>'); break; }
          const fresh = await _client.revokeGroupInvite(gj);
          out('invite link revoked');
          if (fresh) out('  new link  ' + fresh);
        }
        else if (sub === 'join') {
          const code = p[2];
          if (!code) { fail('usage: /group join <code|link>'); break; }
          const r = await _client.joinGroupWithLink(code);
          out((r.pendingApproval ? 'join request sent  ' : 'joined  ') + r.jid);
        }
        else if (sub === 'invite-info') {
          const code = p[2];
          if (!code) { fail('usage: /group invite-info <code|url>'); break; }
          out('querying group info from invite link...');
          const r = await _client.queryGroupInviteInfo(code);
          if (!r) { out('  no data (invalid code or expired link)'); break; }
          hr();
          kv('jid',         r.jid);
          kv('subject',     r.subject);
          kv('creator',     r.creator || '—');
          kv('created',     r.creation ? new Date(r.creation * 1000).toISOString() : '—');
          kv('description', r.description || '—');
          kv('participants', '(' + r.participants.length + ')');
          for (const pt of r.participants) out('    ' + participantLine(pt));
          hr();
        }
        else if (sub === 'meta') {
          const gj = asGroupJid(p[2]);
          if (!gj) { fail('usage: /group meta <jid>'); break; }
          const r = await _client.getGroupMetadata(gj);
          if (!r) { out('  no data'); break; }
          hr();
          kv('jid',         r.jid);
          kv('subject',     r.subject);
          kv('creator',     r.creator || '—');
          kv('created',     r.creation ? new Date(r.creation * 1000).toISOString() : '—');
          kv('description', r.description || '—');
          kv('ephemeral',   r.ephemeral ? r.ephemeral + 's' : 'off');
          kv('only admins send', r.onlyAdminsSend ? 'yes' : 'no');
          kv('only admins edit', r.onlyAdminsEdit ? 'yes' : 'no');
          kv('join approval',    r.joinApprovalMode ? 'required' : 'not required');
          kv('who can add',      r.memberAddMode === 'admin_add' ? 'admins only'
                               : r.memberAddMode === 'all_member_add' ? 'any member' : '—');
          if (r.isCommunity)   kv('community', 'yes');
          if (r.linkedParent)  kv('part of',   r.linkedParent);
          // A suspended group answers every send with a refusal and nothing
          // else, so it has to be said out loud rather than left to be guessed.
          if (r.isSuspended)   kv('suspended',  'yes — this group has been taken down');
          if (r.isIncognito)   kv('incognito',  'yes — phone numbers are hidden');
          kv('size',          String(r.size));
          kv('participants', '(' + r.participants.length + ')');
          for (const p of r.participants) out('    ' + participantLine(p));
          hr();
        }
        else if (sub === 'participants') {
          const gj = asGroupJid(p[2]);
          if (!gj) { fail('usage: /group participants <jid>'); break; }
          const r = await _client.getGroupMetadata(gj);
          if (!r) { out('  no data'); break; }
          out('  ' + r.subject + '  (' + r.participants.length + ' participants)');
          for (const pt of r.participants) out('    ' + participantLine(pt));
        }
        else if (sub === 'photo') {
          const gj   = asGroupJid(p[2]);
          const file = p[3];
          if (!gj || !file) { fail('usage: /group photo <jid> <file>'); break; }
          if (!fs.existsSync(file)) { fail('file not found: ' + file); break; }
          const buf = fs.readFileSync(file);
          const picId = await _client.changeGroupPicture(gj, buf);
          out('group picture updated' + (picId ? '  id=' + picId : ''));
        }
        else if (sub === 'pending') {
          const gj = asGroupJid(p[2]);
          if (!gj) { fail('usage: /group pending <jid>'); break; }
          const list = await _client.queryGroupPendingParticipants(gj);
          if (!list || !list.length) { out('  no pending requests'); break; }
          out('  pending (' + list.length + ')');
          list.forEach(r => out('    ' + r.jid +
            (r.requestedAt ? '   ' + new Date(r.requestedAt * 1000).toISOString() : '')));
        }
        else if (sub === 'approve') {
          const gj   = asGroupJid(p[2]);
          const jids = p.slice(3).map(normalizeJid);
          if (!gj || !jids.length) { fail('usage: /group approve <jid> <member...>'); break; }
          printParticipantResults('approved',
            await _client.approveGroupParticipants(gj, true, jids));
        }
        else if (sub === 'reject') {
          const gj   = asGroupJid(p[2]);
          const jids = p.slice(3).map(normalizeJid);
          if (!gj || !jids.length) { fail('usage: /group reject <jid> <member...>'); break; }
          printParticipantResults('rejected',
            await _client.approveGroupParticipants(gj, false, jids));
        }
        else if (sub === 'add-invite') {
          const gj   = asGroupJid(p[2]);
          const jids = p.slice(3).map(normalizeJid);
          if (!gj || !jids.length) { fail('usage: /group add-invite <jid> <member...>'); break; }
          printParticipantResults('added', await _client.addGroupParticipantsOrInvite(gj, jids));
        }
        else if (sub === 'send-invite') {
          const gj     = asGroupJid(p[2]);
          const member = normalizeJid(p[3]);
          const code   = p[4];
          const exp    = parseInt(p[5], 10) || 0;
          if (!gj || !member || !code) {
            fail('usage: /group send-invite <jid> <member> <code> <expiration>');
            break;
          }
          const r = await _client.sendGroupInvite(member, gj, code, exp);
          out('invitation sent to ' + member + '  id=' + (r && r.id));
        }
        else if (sub === 'accept-invite') {
          const gj      = asGroupJid(p[2]);
          const inviter = normalizeJid(p[3]);
          const code    = p[4];
          const exp     = parseInt(p[5], 10) || 0;
          if (!gj || !inviter || !code) {
            fail('usage: /group accept-invite <jid> <inviter> <code> [expiration]');
            break;
          }
          out('joined ' + await _client.acceptGroupInviteMessage(gj, inviter, code, exp));
        }
        else if (sub === 'preview-invite') {
          const gj      = asGroupJid(p[2]);
          const inviter = normalizeJid(p[3]);
          const code    = p[4];
          const exp     = parseInt(p[5], 10) || 0;
          if (!gj || !inviter || !code) {
            fail('usage: /group preview-invite <jid> <inviter> <code> [expiration]');
            break;
          }
          const r = await _client.queryGroupInviteMessageInfo(gj, inviter, code, exp);
          hr();
          kv('jid',          r.jid);
          kv('subject',      r.subject);
          kv('participants', String(r.size));
          kv('description',  r.description || '—');
          hr();
        }
        else if (sub === 'revoke-invite') {
          const gj     = asGroupJid(p[2]);
          const member = normalizeJid(p[3]);
          if (!gj || !member) { fail('usage: /group revoke-invite <jid> <member>'); break; }
          await _client.revokeGroupInviteForParticipant(gj, member);
          out('invitation to ' + member + ' withdrawn');
        }
        else if (sub === 'settings') {
          const gj      = asGroupJid(p[2]);
          const setting = p[3];
          const policy  = p[4];
          if (!gj || !setting || !policy) {
            fail('usage: /group settings <jid> <setting> <admins|all>');
            break;
          }
          await _client.changeGroupSetting(gj, setting, policy);
          out('setting updated  ' + setting + ' = ' + policy);
        }
        else {
          fail('unknown /group subcommand — type /help');
        }
        break;
      }

      // ── fetch all groups ───────────────────────────────────────────────────

      case '/groups': {
        requireConn();
        out('fetching all groups...');
        const groups = await _client.fetchAllGroups();
        if (!groups || !groups.length) { out('  no groups found'); break; }
        out('  total: ' + groups.length + ' group(s)\n');
        for (const g of groups) {
          hr();
          kv('jid',          g.jid);
          kv('subject',      g.subject);
          kv('creator',      g.creator || '—');
          kv('created',      g.creation ? new Date(g.creation * 1000).toISOString() : '—');
          kv('description',  g.description || '—');
          kv('ephemeral',    g.ephemeral ? g.ephemeral + 's' : 'off');
          kv('admins only send', g.onlyAdminsSend ? 'yes' : 'no');
          kv('admins only edit', g.onlyAdminsEdit ? 'yes' : 'no');
          kv('participants', '(' + g.participants.length + ')');
          for (const pt of g.participants) out('    ' + participantLine(pt));
        }
        hr();
        break;
      }

      // ── registration ───────────────────────────────────────────────────────

      case '/reg': {
        // --name is pulled out before anything reads a position, so the phone
        // and the code stay where the usage lines say they are no matter where
        // the flag was typed. A name with spaces needs quoting: --name "A B".
        const regName = takeFlag(p, '--name');
        const sub = p[1] && p[1].toLowerCase();

        if (sub === 'check') {
          const ph = normalizePhone(p[2]);
          if (!ph) { fail('usage: /reg check <phone>'); break; }
          out('checking...');
          const r = await checkNumberStatus(ph);
          out('  status  ' + r.status);
          if (r.note) out('  note    ' + r.note);
        }
        else if (sub === 'code') {
          const ph     = normalizePhone(p[2]);
          const method = (p[3] || 'sms').toLowerCase();
          if (!ph) {
            fail('usage: /reg code <phone> [sms|voice|wa_old|flash|email_otp] [--name "Your Name"]');
            out('  --name sets the display name the account registers with — what people');
            out('  who have not saved your number see. It can be changed later with /name.');
            break;
          }
          if (refuseFlashOnIos(ph, method)) break;
          sessionDirFor(_sessDir, ph, { create: true });
          const sessFile = storeFileFor(_sessDir, ph);
          let store = loadStore(sessFile);
          if (!store) {
            store = initAuthCreds(ph, { name: regName });
            saveStore(store, sessFile);
          } else if (!store.codePending && !store.registered) {
            // Only check /exist when keys were never used to request a code.
            out('checking device keys...');
            // The stored handset, not the environment's: /exist must announce the same
            // platform and version as the /code request that follows it.
            const waVersion = await fetchWaVersion(store.device || getDeviceConfig());
            const fresh = await assertRegistrationKeys(store, waVersion);
            if (!fresh) {
              out('  device keys already registered — generating new keys...');
              store = initAuthCreds(ph, { name: regName });
              saveStore(store, sessFile);
              out('  new keys saved — proceed with code below');
            }
          }
          out('requesting ' + method + ' code for +' + ph + '...');
          const codeOpts = { onProgress: out, name: regName };
          if (regName) out('  registering as "' + (store.name || regName) + '"');
          const calls = method === 'flash' ? await FlashCall.readCalls() : null;
          const r = await confirmAndSave(store, ph, codeOpts, o => requestSmsCode(store, method, o));
          if (r && r.verified) {
            const { savedPhone } = await saveRegistered(store, ph, r);
            out('now run: /connect ' + savedPhone);
            break;
          }
          store.codePending = true;
          saveStore(store, sessFile);
          out('  status  ' + (r && r.status));
          printCodeNextSteps(store, ph, '/reg confirm ' + ph);
          startFlash(store, ph, calls);
        }
        else if (sub === 'confirm') {
          const ph   = normalizePhone(p[2]);
          // A number pasted with spaces is still one number.
          const code = p.slice(3).join('');
          _flash = null;
          if (!ph || !code) { fail('usage: /reg confirm <phone> <code> [--name "Your Name"]'); break; }
          const file  = storeFileFor(_sessDir, ph);
          const store = loadStore(file) || initAuthCreds(ph, { name: regName });
          out('verifying...');
          const r = await confirmAndSave(store, ph, { name: regName }, o => verifyCode(store, code, o));
          if (r && (r.status === 'ok' || r.status === 'sent' || r.status === 'verified')) {
            const { savedPhone, finalStore } = await saveRegistered(store, ph, r);
            if (finalStore.name && finalStore.name !== 'User') {
              out('  name        ' + finalStore.name + '  (announced on every connect)');
            } else {
              out('  name        not set — run /name <text> after connecting');
            }
            out('now run: /connect ' + savedPhone);
          } else {
            fail('verification failed  ' + JSON.stringify(r));
          }
        }
        else if (sub === 'reset-pin') {
          const ph = normalizePhone(p[2]);
          if (!ph) {
            fail('usage: /reg reset-pin <phone>');
            out('  takes a forgotten two-step PIN off the account, once the wait WhatsApp');
            out('  gave is over. Messages still waiting for the account can be lost.');
            break;
          }
          out('resetting the two-step PIN of +' + ph + '...');
          await resetPinFor(ph, { name: regName });
        }
        else if (sub === 'push') {
          // Full push flow: open the MCS listener, request the code, and wait
          // for it to arrive over Firebase instead of by SMS. Falls back to the
          // ordinary code path automatically when no push comes.
          const ph = normalizePhone(p[2]);
          if (!ph) {
            fail('usage: /reg push <phone> [sms|voice] [--name "Your Name"]');
            out('  opens the push listener this device profile keeps open — Firebase');
            out('  on Android, APNs on iOS — requests a code, and waits for');
            out('  it to arrive over push. If it does, registration is confirmed');
            out('  automatically. If no push comes, request the code normally with');
            out('  /reg code and confirm it with /reg confirm.');
            break;
          }
          const method = (p[3] && !p[3].startsWith('--')) ? p[3] : 'sms';
          const { pushClientFor } = require('./lib/PushClient');

          sessionDirFor(_sessDir, ph, { create: true });
          const sessFile = storeFileFor(_sessDir, ph);
          let store = loadStore(sessFile);
          if (!store) { store = initAuthCreds(ph, { name: regName }); saveStore(store, sessFile); }
          if (!store.device) store.device = getDeviceConfig();

          // Push verification needs a push line, and it has to be the one the
          // announced platform actually keeps open.
          const pushClient = pushClientFor(store.device);
          if (!pushClient.supportsPush) {
            fail('push verification is not available for this device profile (' +
                 (store.device.os || 'unknown') + ')');
            out('  the code arrives over the push line of the platform being announced,');
            out('  and only android and ios have one (Firebase and APNs).');
            out('  either register this number on one of those profiles:');
            out('    leave wa, start it again with WA_OS=android or WA_OS=ios, and re-run /reg push ' + ph);
            out('  or use the ordinary path:  /reg code ' + ph + '  then  /reg confirm ' + ph + ' <code>');
            break;
          }
          const receivePushCode = (s, d, o) => pushClient.receivePushCode(s, d, o);

          out('opening the ' + (pushClient.platform === 'ios' ? 'APNs' : 'Firebase') +
              ' push listener (this can take a moment)...');
          // Open the listener first so the push has somewhere to land. onReady
          // fires once MCS is logged in — only then is it safe to ask for the
          // code.
          let ready = false;
          const codePromise = receivePushCode(store, store.device, {
            timeoutMs: 180000,
            onReady: () => { ready = true; out('  push listener ready — requesting code'); }
          });

          // Give the listener a few seconds to log in before requesting. If it
          // has not, request anyway — SMS still works, and the push may yet come.
          const waitReady = async () => {
            for (let i = 0; i < 40 && !ready; i++) await new Promise(r => setTimeout(r, 250));
          };
          await waitReady();
          if (!ready) out('  listener not ready yet — requesting code anyway (SMS fallback stands)');

          // An iPhone hands its push token over on the number check, so without
          // one the server has nowhere to push the code. Android sends it with
          // the code request itself.
          if (pushClient.platform === 'ios') {
            out('checking the number, which carries the push token...');
            const fresh = await assertRegistrationKeys(store, await fetchWaVersion(store.device));
            if (!fresh) out('  these keys are already registered on WhatsApp — carrying on with them');
            saveStore(store, sessFile);
          }

          out('requesting ' + method + ' code for +' + ph + '...');
          const r = await confirmAndSave(store, ph, { name: regName }, o => requestSmsCode(store, method, o));
          if (r && r.verified) {
            const { savedPhone } = await saveRegistered(store, ph, r);
            out('now run: /connect ' + savedPhone);
            break;
          }
          store.codePending = true;
          saveStore(store, sessFile);
          out('  status  ' + (r && r.status));

          out('waiting for the code over push (up to 3 min; Ctrl-C to stop and use /reg confirm)...');
          const code = await codePromise;
          if (!code) {
            out('no code arrived over push — WhatsApp likely sent it by SMS.');
            out('  read the SMS and run:  /reg confirm ' + ph + ' <code>');
            saveStore(store, sessFile);
            break;
          }
          out('code received over push: ' + code + ' — confirming...');
          const v = await confirmAndSave(store, ph, { name: regName }, o => verifyCode(store, code, o));
          if (v && (v.status === 'ok' || v.status === 'sent' || v.status === 'verified')) {
            const finalStore = v.store || store;
            finalStore.registered = true; finalStore.codePending = false;
            const savedPhone = String(finalStore.phoneNumber || ph);
            saveStore(finalStore, storeFileFor(_sessDir, savedPhone));
            await startMessageStoreAtRegistration(finalStore, savedPhone);
            out('registered via push  session saved');
            out('now run: /connect ' + savedPhone);
          } else {
            fail('verification failed  ' + JSON.stringify(v));
          }
        }
        else {
          fail('usage: /reg check|code|push|confirm|reset-pin ...');
        }
        break;
      }

      // ── poll ───────────────────────────────────────────────────────────────
      // /poll <jid> <question> | <opt1> | <opt2> [| <opt3> ...]
      // Optional last segment: selectable=<N>

      case '/poll': {
        requireConn();
        const jid   = makeJid(p[1]);
        const rest  = p.slice(2).join(' ');
        if (!jid || !rest) { fail('usage: /poll <jid> <question> | <option1> | <option2> ...'); break; }
        const parts = rest.split('|').map(s => s.trim()).filter(Boolean);
        if (parts.length < 3) { fail('/poll needs at least 2 options (separate with |)'); break; }
        const question  = parts[0];
        let   options   = parts.slice(1);
        let   selCount  = 0;
        const lastOpt   = options[options.length - 1];
        const selMatch  = lastOpt && lastOpt.match(/^selectable=(\d+)$/i);
        if (selMatch) { selCount = parseInt(selMatch[1], 10); options = options.slice(0, -1); }
        if (options.length < 2) { fail('/poll needs at least 2 options'); break; }
        out('sending poll "' + question + '" (' + options.length + ' options)...');
        const r = await _client.sendPoll(jid, question, options, selCount);
        out('poll sent  id: ' + (r && r.id ? r.id : r));
        break;
      }

      // ── business profile ───────────────────────────────────────────────────

      case '/biz': {
        requireConn();
        const jid = makeJid(p[1]);
        if (!jid) { fail('usage: /biz <phone|jid>'); break; }
        out('querying business profile for ' + jid + '...');
        const bp = await _client.queryBusinessProfile(jid);
        if (!bp) { out('  not a business account or no data returned'); break; }
        hr();
        kv('jid',         bp.jid);
        kv('category',    bp.category || '—');
        kv('email',       bp.email    || '—');
        kv('website',     bp.website  || '—');
        kv('address',     bp.address  || '—');
        if (bp.description) { kv('description', bp.description); }
        hr();
        break;
      }

      // ── community ──────────────────────────────────────────────────────────
      // /community create   <subject> <description>
      // /community deactivate <communityJid>
      // /community link     <communityJid> <groupJid>
      // /community unlink   <communityJid> <groupJid>

      case '/community': {
        requireConn();
        const sub = p[1] && p[1].toLowerCase();
        if (sub === 'create') {
          const subject     = p[2];
          const description = p.slice(3).join(' ');
          if (!subject) { fail('usage: /community create <subject> [description]'); break; }
          out('creating community "' + subject + '"...');
          const g = await _client.createCommunity(subject, description || '');
          if (!g) { fail('community creation failed'); break; }
          hr();
          kv('jid',     g.jid);
          kv('subject', g.subject);
          hr();
        }
        else if (sub === 'deactivate') {
          const cJid = makeJid(p[2]);
          if (!cJid) { fail('usage: /community deactivate <communityJid>'); break; }
          out('deactivating community ' + cJid + '...');
          await _client.deactivateCommunity(cJid);
          out('community deactivated');
        }
        else if (sub === 'link') {
          const cJid = makeJid(p[2]);
          const gJid = makeJid(p[3]);
          if (!cJid || !gJid) { fail('usage: /community link <communityJid> <groupJid>'); break; }
          out('linking ' + gJid + ' to community ' + cJid + '...');
          const linked = await _client.linkGroupsToCommunity(cJid, gJid);
          if (linked.length) out('linked: ' + linked.join(', '));
          else               fail('not linked — the server refused that group');
        }
        else if (sub === 'unlink') {
          const cJid = makeJid(p[2]);
          const gJid = makeJid(p[3]);
          if (!cJid || !gJid) { fail('usage: /community unlink <communityJid> <groupJid>'); break; }
          out('unlinking ' + gJid + ' from community ' + cJid + '...');
          const ok = await _client.unlinkGroupFromCommunity(cJid, gJid);
          out(ok ? 'unlinked' : 'not unlinked (check JIDs)');
        }
        else {
          fail('usage: /community create|deactivate|link|unlink ...');
        }
        break;
      }

      // ── newsletter ─────────────────────────────────────────────────────────
      // /newsletter create  <name> [description]
      // /newsletter join    <jid>
      // /newsletter leave   <jid>
      // /newsletter info    <jid>
      // /newsletter desc    <jid> <new description>
      // /newsletter post    <jid> <text>

      case '/newsletter': {
        requireConn();
        const sub = p[1] && p[1].toLowerCase();
        if (sub === 'create') {
          const name = p[2];
          const desc = p.slice(3).join(' ');
          if (!name) { fail('usage: /newsletter create <name> [description]'); break; }
          out('creating newsletter "' + name + '"...');
          const nl = await _client.createNewsletter(name, desc || '');
          if (!nl) { fail('newsletter creation failed'); break; }
          hr();
          kv('jid',  nl.jid);
          kv('name', nl.name);
          hr();
        }
        else if (sub === 'join') {
          const jid = p[2];
          if (!jid) { fail('usage: /newsletter join <jid>'); break; }
          out('joining newsletter ' + jid + '...');
          await _client.joinNewsletter(jid);
          out('joined');
        }
        else if (sub === 'leave') {
          const jid = p[2];
          if (!jid) { fail('usage: /newsletter leave <jid>'); break; }
          out('leaving newsletter ' + jid + '...');
          await _client.leaveNewsletter(jid);
          out('left');
        }
        else if (sub === 'info') {
          const jid = p[2];
          if (!jid) { fail('usage: /newsletter info <jid>'); break; }
          out('querying newsletter ' + jid + '...');
          const nl = await _client.queryNewsletterMetadata(jid);
          if (!nl) { out('no data'); break; }
          hr();
          kv('jid',         nl.jid);
          kv('name',        nl.name        || '—');
          kv('description', nl.description || '—');
          kv('subscribers', nl.subscriberCount || 0);
          hr();
        }
        else if (sub === 'desc') {
          const jid  = p[2];
          const desc = p.slice(3).join(' ');
          if (!jid || !desc) { fail('usage: /newsletter desc <jid> <new description>'); break; }
          out('updating newsletter description...');
          await _client.changeNewsletterDescription(jid, desc);
          out('description updated');
        }
        else if (sub === 'post') {
          const jid  = p[2];
          const text = p.slice(3).join(' ');
          if (!jid || !text) { fail('usage: /newsletter post <jid> <text>'); break; }
          out('posting to newsletter ' + jid + '...');
          const r = await _client.sendNewsletterText(jid, text);
          out('posted  id: ' + (r && r.id ? r.id : r));
        }
        else {
          fail('usage: /newsletter create|join|leave|info|desc|post ...');
        }
        break;
      }

      // ── unknown ────────────────────────────────────────────────────────────

      default:
        if (MoreCli.COMMANDS[cmd]) {
          requireConn();
          const done = await MoreCli.runCommand(line, { client: _client, toJid: normalizeJid });
          if (done.usage) fail('usage: ' + done.usage);
          else done.lines.forEach(l => out(l));
        } else if (line.startsWith('/')) {
          fail('unknown command: ' + cmd + '  — type /help');
        } else {
          fail('use /send <jid> <text> to send a message, or /help for all commands');
        }
    }
  } catch (e) {
    fail(e.message || String(e));
  }

  _rl.prompt();
}

// ─── argument parser ──────────────────────────────────────────────────────────

// Options that are switches: on when present, and never followed by a value, so
// `wa connect --no-message-store <phone>` keeps the phone as the phone.
const SWITCHES = new Set(['no-message-store', 'reset-message-store', 'unlock-message-store', 'sms', 'pair', 'business', 'all', 'download']);
// What `--switch=value` may say.
const SWITCH_VALUES = { 'true': true, 'yes': true, 'on': true, '1': true,
                        'false': false, 'no': false, 'off': false, '0': false };
// Commands spelled like options. Typed first, they are still the command.
const COMMAND_OPTIONS = new Set(['--version', '--help']);

// `wa [options] <command> [<sub>] [arguments and options]`
function parseArgs(argv) {
  const a = argv.slice(2);
  const r = { cmd: null, sub: null, flags: {}, pos: [], error: null };

  // The option at a[i]; returns the index of what follows it.
  const option = (i) => {
    const body = a[i].slice(2);
    const eq   = body.indexOf('=');
    const name = eq === -1 ? body : body.slice(0, eq);
    if (eq !== -1) {
      const value = body.slice(eq + 1);
      if (!SWITCHES.has(name)) r.flags[name] = value;
      else if (Object.prototype.hasOwnProperty.call(SWITCH_VALUES, value.toLowerCase())) r.flags[name] = SWITCH_VALUES[value.toLowerCase()];
      else if (!r.error) r.error = '--' + name + ' is a switch and takes no value (got "' + value + '")';
      return i + 1;
    }
    if (SWITCHES.has(name)) { r.flags[name] = true; return i + 1; }
    if (a[i + 1] && !a[i + 1].startsWith('-')) { r.flags[name] = a[i + 1]; return i + 2; }
    r.flags[name] = true;
    return i + 1;
  };

  let i = 0;
  while (i < a.length && a[i].startsWith('--') && !COMMAND_OPTIONS.has(a[i])) i = option(i);
  if (i >= a.length) return r;
  r.cmd = a[i++];
  if (a[i] && !a[i].startsWith('-')) r.sub = a[i++];
  while (i < a.length) {
    if (a[i].startsWith('--')) i = option(i);
    else r.pos.push(a[i++]);
  }
  return r;
}

// ─── main ─────────────────────────────────────────────────────────────────────

// The commands main() runs, by name. Keep in step with it.
const MAIN_COMMANDS = new Set(['connect', 'pair', 'listen', 'registration', 'reg', 'apk-material',
                               'refresh-version', 'migrate-sessions', 'version', 'help']);

const USAGE = `
whalibmob v${VERSION}

usage:
  wa                                        open interactive shell
  wa connect <phone>                        connect and open interactive shell
  wa pair    <phone> [code]                 link to an existing account (8-character code)
  wa listen  <phone>                        connect and listen (stay-alive)
  wa registration --request-code <phone> [--name "Your Name"]
  wa registration --register <phone> --code <code> [--name "Your Name"]
  wa registration --reset-pin <phone>   take a forgotten two-step PIN off the account
  wa registration --check <phone>
                                            (wa reg is short for wa registration)
  wa apk-material <base.apk> [split.apk ...]  read the Android token material
  wa apk-material --download                  fetch that APK from Google Play
  wa refresh-version <phone>                  update the version a session announces
  wa migrate-sessions [phone]                 move old flat sessions into folders
  wa version

options:  before or after the command; --session <dir> and --session=<dir> are the same
  --session <dir>   authentication folder (default: remembered, else ~/.waSession)
  --no-message-store  keep no record of messages. By default a registered number keeps
                    one, from registration on, to hand a companion it links as history
  --reset-message-store  when the message store's files are damaged, keep them (renamed
                    <file>.corrupt-<time>) and start the store again; history starts from now
  --unlock-message-store  before the message store opens, show who holds its lock and
                    break it on a y — for a wa that is gone (wa listen cannot ask, and refuses)
  --out <file>      where apk-material writes  (default: <session dir>/android-apk-material.json)
  --sms             connect by registering this number over SMS
  --pair            connect by linking to an existing account (8-character code)
  --method          sms | voice | wa_old | flash | email_otp  (default: sms)
                    flash: WhatsApp rings the number and hangs up; type that
                    number at once, or let Termux:API read it (Android only)
  --business        register/connect as WhatsApp Business (same as WA_BUSINESS=1)
  --all             refresh-version: every session in the session directory
  --version <x>     refresh-version: write this version instead of looking one up

device a new number registers as (set before starting wa, or in .env):
  WA_OS             ios | android       (default: ios)
  WA_DEVICE         a profile key       (default: iphone_18_pro_max on ios,
                    samsung_a16_5g on android; auto picks one on android)
                    every key: docs/internals.md, "iOS Profiles", "Android Profiles"

debug:
  an interactive session asks once whether to trace the protocol.
  answer y to print every stanza sent and received, n to keep it quiet.

  --debug           trace without asking  (same as WA_DEBUG=1)
  --no-debug, -q    stay quiet without asking  (same as WA_DEBUG=0)
  --name <text>     display name to register with (registration commands only)
  --trace-bytes     also dump the raw encoded bytes of every stanza

after connecting, type /help for all available commands.
`.trim();

function announceTrace() {
  out('debug full ON — every stanza sent and received will be printed' +
      (TRACE_BYTES ? ', with raw frame bytes' : '') + '.\n');
}

// Ask once, at startup, whether to trace the protocol.
function askDebugMode(cmd) {
  if (TRACE_FORCE_ON)  { enableWireTrace(); announceTrace(); return Promise.resolve(); }
  if (TRACE_FORCE_OFF) return Promise.resolve();
  // Commands that never open a WhatsApp connection: there is no wire for a
  // trace to show, and stopping a maintenance command to ask is what makes
  // `wa apk-material --download && wa refresh-version --all` prompt twice.
  const OFFLINE = ['version', '--version', '-v', 'help', '--help', '-h',
                   'apk-material', 'refresh-version', 'migrate-sessions'];
  if (cmd && OFFLINE.includes(cmd)) return Promise.resolve();
  if (!process.stdin.isTTY) return Promise.resolve();

  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('do you want debug full?  [y/N] ', (answer) => {
      rl.close();
      if (/^y(es)?$/i.test(String(answer).trim())) {
        enableWireTrace();
        announceTrace();
      }
      resolve();
    });
  });
}

// Donation prompt — asked at startup, right after the debug question.
function askDonation(cmd) {
  // Commands that never open a WhatsApp connection: there is no wire for a
  // trace to show, and stopping a maintenance command to ask is what makes
  // `wa apk-material --download && wa refresh-version --all` prompt twice.
  const OFFLINE = ['version', '--version', '-v', 'help', '--help', '-h',
                   'apk-material', 'refresh-version', 'migrate-sessions'];
  if (cmd && OFFLINE.includes(cmd)) return Promise.resolve();
  if (!process.stdin.isTTY) return Promise.resolve();
  if (process.env.WA_NO_DONATE === '1') return Promise.resolve();

  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('do you want to donate USDT to support whalibmob?  [y/N] ', (answer) => {
      rl.close();
      if (/^y(es)?$/i.test(String(answer).trim())) {
        out('');
        hr();
        out('  Kunboruto20 — USDT address (Tron · TRC-20)');
        out('  To send crypto, copy the address below:');
        out('');
        out('  TNxxWvAc5m5YS89uz5uSrbXC9EKPuS27aP');
        out('');
        out('  Send ONLY USDT on the Tron (TRC-20) network to this address.');
        out('  Every donation keeps whalibmob maintained — thank you!');
        hr();
        out('');
      }
      resolve();
    });
  });
}

async function main() {
  const { cmd, sub, flags, pos, error } = parseArgs(process.argv);
  if (error) {
    fail(error);
    process.exit(1);
  }
  _messageStoreOn = !flags['no-message-store'];
  _messageStoreReset = !!flags['reset-message-store'];
  _messageStoreUnlock = !!flags['unlock-message-store'];
  if (_messageStoreReset && !_messageStoreOn) {
    fail('--reset-message-store starts the message store again, and --no-message-store keeps none: use one of them');
    process.exit(1);
  }

  // `--session` with nothing after it parses as `true`, and so does an empty
  // value, which is what `--session "$DIR"` turns into when $DIR is unset.
  if (flags.session !== undefined && !(typeof flags.session === 'string' && flags.session.trim())) {
    fail('--session needs a directory, e.g. --session ./sessions');
    process.exit(1);
  }
  // `wa --session connect <phone>` (the folder left out) reads "connect" as
  // the folder and the phone as the command. A folder named after a command is
  // that mistake far more often than a real folder, so say where options go.
  if (typeof flags.session === 'string' && MAIN_COMMANDS.has(flags.session.trim())) {
    fail('--session needs a directory; put options after the command, e.g. wa connect <phone> --session <dir>');
    process.exit(1);
  }

  // The authentication folder first: it decides where everything this run
  // touches lives, and asking it after the other two made the answer to the
  // first question land in the wrong prompt.
  _sessDir = path.resolve(await askSessionDir(cmd, flags.session));

  // One source of truth for the rest of the run.
  process.env.WA_SESSION_DIR = _sessDir;

  await askDebugMode(cmd);
  await askDonation(cmd);

  // `--business` is the flag form of WA_BUSINESS, mapped onto the environment
  // before anything reads a device profile.
  if (flags.business) process.env.WA_BUSINESS = '1';

  if (!cmd) {
    out('whalibmob v' + VERSION + '  —  type /help for commands');
    openShell();
    _rl.prompt();
    return;
  }

  if (cmd === 'version' || cmd === '--version' || cmd === '-v') {
    out(VERSION);
    return;
  }

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    out(USAGE);
    return;
  }

  // Move sessions out of the old flat layout into a folder each.
  if (cmd === 'migrate-sessions') {
    const one = normalizePhone(sub || '');
    const all = listSessions(_sessDir);
    const legacy = all.filter(x => x.legacy && (!one || x.phone === one));

    if (!legacy.length) {
      out(one
        ? 'nothing to move for +' + one + ' — it is already in a folder of its own'
        : 'nothing to move — every session in ' + _sessDir + ' already has its own folder');
      return;
    }

    out('moving ' + legacy.length + ' session(s) into folders under ' + _sessDir);
    out('');
    let files = 0, skipped = 0;
    for (const entry of legacy) {
      try {
        const r = migrateSession(_sessDir, entry.phone);
        files   += r.moved.length;
        skipped += r.skipped.length;
        out('  +' + entry.phone.padEnd(18) + r.moved.length + ' file(s)' +
            (r.skipped.length ? '   ' + r.skipped.length + ' left (already there)' : ''));
      } catch (e) {
        fail('+' + entry.phone + ': ' + e.message);
      }
    }
    out('');
    out('  ' + files + ' file(s) moved' + (skipped ? ', ' + skipped + ' skipped' : ''));
    return;
  }

  // Bring a session's stored version up to date.
  if (cmd === 'refresh-version') {
    const { refreshSessionVersion } = require('./lib/Registration');
    const one = normalizePhone(sub || '');

    if (!one && !flags.all) {
      fail('usage: wa refresh-version <phone>   (or --all for every session)');
      process.exit(1);
    }

    let files;
    if (flags.all) {
      try {
        files = listSessions(_sessDir)
          .filter(x => x.hasMobile)
          .map(x => x.storeFile);
      } catch (_) { files = []; }
      if (!files.length) { fail('no sessions in ' + _sessDir); process.exit(1); }
    } else {
      files = [storeFileFor(_sessDir, one)];
    }

    if (process.env.WA_VERSION) {
      warn('WA_VERSION=' + process.env.WA_VERSION + ' is set — connecting will announce ' +
           'that instead of what this command writes. Unset it for the refresh to take effect.');
    }

    let changed = 0, failed = 0, kept = 0;
    const sources = new Set();
    for (const file of files) {
      try {
        const r = await refreshSessionVersion(file, flags.version ? { version: flags.version } : null);
        const who = '+' + r.phoneNumber + '  ' + r.os + (r.business ? '/business' : '');
        if (r.changed) {
          changed++;
          sources.add(r.source);
          out(who.padEnd(30) + r.before + '  →  ' + r.after);
        } else if (r.keptNewer) {
          kept++;
          out(who.padEnd(30) + r.before + '  (kept — newer than the ' +
              r.candidate + ' available)');
        } else {
          out(who.padEnd(30) + r.after + '  (already current)');
        }
      } catch (e) {
        failed++;
        fail(path.basename(file) + ': ' + e.message);
      }
    }

    out('');
    out('  ' + changed + ' session(s) updated' +
        (kept ? ', ' + kept + ' left alone (already ahead)' : '') +
        (failed ? ', ' + failed + ' failed' : ''));
    if (changed) {
      out('  read from ' + [...sources].join(', ') + '.');
      out('  reconnect for it to be announced.');
    }
    process.exit(failed ? 1 : 0);
  }

  // Read the Android registration token material out of a WhatsApp APK.
  if (cmd === 'apk-material') {
    // parseArgs puts the first non-flag argument in sub, the rest in pos.
    const apks = [sub, ...pos].filter(Boolean);
    if (!apks.length && !flags.download) {
      fail('usage: wa apk-material <base.apk> [split.apk ...]');
      out('       wa apk-material --download        fetch the APK from Google Play instead');
      process.exit(1);
    }
    // The Business build gets its own file: it is signed with different
    // certificates and carries a different classes.dex, so its token cannot be
    // computed from the consumer material.
    const outFile = flags.out ||
      process.env.WA_ANDROID_APK_MATERIAL ||
      path.join(_sessDir, flags.business
        ? 'android-apk-material-business.json'
        : 'android-apk-material.json');
    try {
      const AndroidApk = require('./lib/AndroidApk');
      let material;
      if (flags.download) {
        const PlayStore = require('./lib/PlayStore');
        out('fetching ' + (flags.business ? 'com.whatsapp.w4b' : 'com.whatsapp') + ' from Google Play...');
        const apk = await PlayStore.downloadApk({
          packageName: flags.business ? 'com.whatsapp.w4b' : 'com.whatsapp',
          onProgress:  (m) => out('  ' + m)
        });
        material = AndroidApk.extractMaterial(apk.base, apk.splits);
        // The catalogue's version is the authority when the manifest has none.
        if (!material.apkVersion)     material.apkVersion     = apk.versionName;
        if (!material.apkVersionCode) material.apkVersionCode = apk.versionCode;
      } else {
        const [basePath, ...splitPaths] = apks;
        out('reading ' + basePath + '...');
        material = AndroidApk.extractMaterial(
          fs.readFileSync(basePath),
          splitPaths.map(p => ({ name: path.basename(p), data: fs.readFileSync(p) }))
        );
      }
      if (flags.version) material.apkVersion = String(flags.version);
      if (!fs.existsSync(_sessDir)) fs.mkdirSync(_sessDir, { recursive: true });
      fs.writeFileSync(outFile, JSON.stringify(AndroidApk.materialToJson(material), null, 2));
      kv('package', material.packageName);
      kv('version', material.apkVersion
        ? material.apkVersion + (material.apkVersionCode ? '  (code ' + material.apkVersionCode + ')' : '')
        : '(not in the manifest — pass --version <x.y.z.w>)');
      if (material.aboutLogoFrom) kv('about_logo', material.aboutLogoFrom);
      kv('certificates', String(material.certificates.length));
      const signer = AndroidApk.describeCertificate(material.certificates[0]);
      if (signer) {
        kv('signed by', signer.subject);
        kv('sha256', signer.fingerprint256);
      }
      kv('classes.dex md5', material.classesDexMd5.toString('hex'));
      kv('written to', outFile);
      out('');
      if (signer && !AndroidApk.looksLikeWhatsAppCertificate(signer)) {
        warn('this APK is not signed by WhatsApp — the subject above is somebody else.');
        out('  Mirrors re-sign the APKs they host, and re-signing replaces the certificate');
        out('  the token is built from. The token will come out well-formed and belong to');
        out('  nobody, which the server answers with bad_token. Use the APK installed on a');
        out('  phone instead: pm path com.whatsapp');
        out('');
      }
      if (material.apkVersion) {
        out('  Registration will announce ' + material.apkVersion + ' from now on, because the');
        out('  token is signed over this APK — the live Play Store version would name a');
        out('  different build. WA_VERSION still overrides it.');
      } else {
        out('  The manifest carries no versionName, so the live Play Store version will be');
        out('  announced. If that does not match this APK, pass --version or set WA_VERSION.');
      }
      out('  Re-run this when you update the APK — classes.dex changes every release.');
    } catch (e) {
      fail(e.message);
      process.exit(1);
    }
    return;
  }

  if (cmd === 'registration' || cmd === 'reg') {
    const rawPhone =
      flags['request-code'] !== undefined && flags['request-code'] !== true ? String(flags['request-code']) :
      flags.register         !== undefined && flags.register         !== true ? String(flags.register) :
      flags.check            !== undefined && flags.check            !== true ? String(flags.check) :
      sub || pos[0] || '';
    const phone = normalizePhone(rawPhone);

    if (flags.check !== undefined) {
      out('checking +' + phone + '...');
      try {
        const r = await checkNumberStatus(phone);
        out('  status  ' + r.status);
        if (r.note) out('  note    ' + r.note);
      } catch (e) { fail(e.message); }
      out('\nstaying in shell — type /help for commands');
      openShell(); _rl.prompt();
      return;
    }

    if (flags['request-code'] !== undefined) {
      const ph        = phone || normalizePhone(pos[0] || '');
      const method    = (flags.method || 'sms').toLowerCase();
      if (!ph) { fail('phone number required'); process.exit(1); }
      // Before anything is saved: a session keeps the platform it began with.
      if (refuseFlashOnIos(ph, method)) process.exit(1);
      if (!fs.existsSync(_sessDir)) fs.mkdirSync(_sessDir, { recursive: true });
      // Same file the shell's /reg code writes: a number already filed loose in
      // the base directory stays there, a new one gets a directory of its own.
      sessionDirFor(_sessDir, ph, { create: true });
      const sessFile = storeFileFor(_sessDir, ph);
      const regName = typeof flags.name === 'string' ? flags.name : null;
      let store = loadStore(sessFile);
      if (!store) {
        // Brand new — generate fresh keys, save immediately, no need to check /exist
        store = initAuthCreds(ph, { name: regName });
        saveStore(store, sessFile);
      } else if (!store.codePending && !store.registered) {
        // Existing store but code was never sent and not registered — check if
        // keys are already taken (e.g. leftover from a previous failed attempt).
        // FIX: only 1 /exist call now (was 2), and skipped entirely when codePending.
        out('checking device keys...');
        // The stored handset, not the environment's: /exist must announce the same
        // platform and version as the /code request that follows it.
        const waVersion = await fetchWaVersion(store.device || getDeviceConfig());
        const fresh = await assertRegistrationKeys(store, waVersion);
        if (!fresh) {
          out('  device keys already registered — generating new keys...');
          store = initAuthCreds(ph, { name: regName });
          saveStore(store, sessFile);
        }
      }
      // If store.codePending === true, keys were already accepted by WhatsApp in a
      // prior /code request — reuse the exact same store without any /exist call.
      out('requesting ' + method + ' code for +' + ph + '...');
      let begin = () => {};
      try {
        const codeOpts = { onProgress: out, name: regName };
        if (regName) out('  registering as "' + (store.name || regName) + '"');
        const calls = method === 'flash' ? await FlashCall.readCalls() : null;
        const r = await confirmAndSave(store, ph, codeOpts, o => requestSmsCode(store, method, o));
        if (r && r.verified) {
          const { savedPhone } = await saveRegistered(store, ph, r);
          out('\nstaying in shell — type /connect ' + savedPhone + ' to start chatting');
          openShell(); _rl.prompt();
          return;
        }
        store.codePending = true;
        saveStore(store, sessFile);
        out('  status  ' + (r && r.status));
        if (r && (r.status === 'sent' || r.status === 'ok')) {
          printCodeNextSteps(store, ph, 'wa registration --register ' + ph + ' --code');
          begin = () => startFlash(store, ph, calls);
        }
      } catch (e) {
        out('  ' + (e.message || String(e)));
      }
      out('\nstaying in shell — use /reg confirm ' + ph + ' <code> to complete');
      openShell(); begin(); _rl.prompt();
      return;
    }

    if (flags.register !== undefined) {
      let   ph   = phone || normalizePhone(pos[0] || '');
      const code = flags.code;
      if (!ph)   { fail('phone number required'); process.exit(1); }
      if (!code) { fail('--code is required');    process.exit(1); }
      const regName = typeof flags.name === 'string' ? flags.name : null;
      const file  = storeFileFor(_sessDir, ph);
      const store = loadStore(file) || initAuthCreds(ph, { name: regName });
      out('verifying code for +' + ph + '...');
      try {
        const r = await confirmAndSave(store, ph, { name: regName }, o => verifyCode(store, code, o));
        if (r && (r.status === 'ok' || r.status === 'sent' || r.status === 'verified')) {
          const { savedPhone } = await saveRegistered(store, ph, r);
          out('run: wa connect ' + savedPhone);
          ph = savedPhone;
        } else {
          out('  status  ' + (r && r.status ? r.status : JSON.stringify(r)));
        }
      } catch (e) { fail(e.message); }
      out('\nstaying in shell — type /connect ' + ph + ' to start chatting');
      openShell(); _rl.prompt();
      return;
    }

    if (flags['reset-pin'] !== undefined) {
      const ph = normalizePhone(flags['reset-pin'] !== true ? String(flags['reset-pin']) : rawPhone);
      if (!ph) { fail('phone number required'); process.exit(1); }
      out('resetting the two-step PIN of +' + ph + '...');
      try { await resetPinFor(ph, {}); } catch (e) { fail(e.message); }
      out('\nstaying in shell — type /help for commands');
      openShell(); _rl.prompt();
      return;
    }

    fail('specify --check, --request-code, --register or --reset-pin');
    process.exit(1);
    return;
  }

  if (cmd === 'connect') {
    const phone = normalizePhone(sub || pos[0] || flags.phone || '');
    if (!phone) { fail('phone number required'); process.exit(1); }
    const forced = String(flags.method || '').toLowerCase();
    const method = flags.pair || forced === 'pair' || forced === 'pairing' ? 'pairing'
                 : flags.sms  || forced === 'sms'                          ? 'sms'
                 : resolveLoginMethod(phone);
    if (!method) {
      fail('no session for +' + phone);
      out('  register it as its own device:  wa registration --request-code ' + phone);
      out('  or link it to an account:       wa pair ' + phone);
      process.exit(1);
    }
    // Plain `wa>` until the connection actually opens.
    openShell();
    out('connecting to +' + phone + '...');
    if (method === 'pairing') await doConnectWeb(phone);
    else                      await doConnect(phone);
    return;
  }

  if (cmd === 'pair') {
    // `wa pair <phone> [code]` — parseArgs puts the phone in sub, so the
    // optional code is the first positional that remains.
    const phone = normalizePhone(sub || pos[0] || flags.phone || '');
    if (!phone) { fail('phone number required'); process.exit(1); }
    const custom = (sub ? pos[0] : pos[1]) ||
                   (typeof flags.code === 'string' ? flags.code : undefined);
    openShell();
    out('linking +' + phone + ' to an existing WhatsApp account...');
    await doConnectWeb(phone, { customCode: custom });
    return;
  }

  if (cmd === 'listen') {
    const phone = normalizePhone(sub || pos[0] || flags.phone || '');
    if (!phone) { fail('phone number required'); process.exit(1); }

    // No one to ask here: a lock that is held is named, and left as it is.
    if (_messageStoreUnlock) {
      const unlock = await unlockMessageStore(sessionDirFor(_sessDir, phone), phone, null);
      if (unlock.status === 'refused') process.exit(1);
    }

    const client = new WhalibmobClient({ sessionDir: _sessDir, ...readOption(), messageStore: messageStoreOption() });

    client.on('connected', () => {
      _client = client;
      out('connected  listening on +' + phone + '  (Ctrl+C to stop)');
    });

    client.on('message', (msg) => {
      hr();
      kv('time',    ts());
      // sender_pn gives the real phone JID even when from is a LID
      const spn = msg.node && msg.node.attrs && msg.node.attrs.sender_pn;
      if (spn && spn.user) kv('from', spn.user + '@s.whatsapp.net');
      else kv('from', msg.from);
      if (msg.participant && msg.participant !== msg.from) kv('sender', msg.participant);
      kv('id',      msg.id);
      const d = msg.decoded;
      if (d) {
        switch (d.type) {
          case 'text':     kv('text',    d.text); break;
          case 'image':    kv('type',    'image'    + (d.caption ? '  caption: ' + d.caption : '')); break;
          case 'video':    kv('type',    'video'    + (d.caption ? '  caption: ' + d.caption : '')); break;
          case 'audio':    kv('type',    'audio'); break;
          case 'voice':    kv('type',    'voice note'); break;
          case 'document': kv('type',    'document  file: ' + d.fileName); break;
          case 'sticker':  kv('type',    'sticker'); break;
          case 'reaction': kv('type',    'reaction  emoji: ' + d.emoji); break;
          case 'location': kv('type',    'location  lat: ' + d.latitude + '  lon: ' + d.longitude + (d.name ? '  name: ' + d.name : '')); break;
          case 'contact':  kv('type',    'contact  name: ' + d.displayName); break;
          case 'groupInvite':
            kv('type', 'group invitation  ' + (d.groupName || d.groupJid));
            kv('accept with', '/group accept-invite ' + d.groupJid + ' ' +
               (msg.participant || msg.from) + ' ' + d.inviteCode + ' ' + d.inviteExpiration);
            break;
          case 'interactiveResponse':
            for (const [k, v] of InteractiveCli.formatInteractiveReply(d)) kv(k, v);
            break;
          default:         kv('type',    d.type);
        }
      }
      out('');
    });

    client.on('group_update', (u) => {
      hr();
      kv('group_update', u.groupJid);
      kv('type',         u.type);
      if (u.actor)        kv('by',      u.actor);
      if (u.participants && u.participants.length) kv('members', u.participants.join(', '));
      printGroupChange(u);
      kv('time',         new Date(u.timestamp * 1000).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ''));
      out('');
    });

    client.on('receipt', (r) => {
      const label = r.type === 'read'     ? 'read'
                  : r.type === 'delivery' ? 'delivered'
                  : r.type === 'played'   ? 'played'
                  : r.type;
      out('  receipt  ' + label + '  id: ' + r.id + '  from: ' + r.from);
    });

    client.on('presence', (p) => {
      out('  presence  ' + p.from + '  ' + (p.available ? 'online' : 'offline' + lastSeenText(p)));
    });
    client.on('chat_presence', (p) => out('  presence  ' + p.participant + '  ' + typingState(p)));
    client.on('message_unavailable', printUnavailable);

    client.on('decrypt_error', (e) => {
      out('  DECRYPT_ERROR  from ' + e.from + '  id ' + e.id + '  : ' + (e.err && e.err.message));
    });

    client.on('node', (node) => {
      if (!node || !node.description) return;
      out('  RAW_NODE  <' + node.description + '>  ' + JSON.stringify(node.attrs || {}));
    });

    client.on('reconnecting', ({ delay }) => out('  reconnecting in ' + delay / 1000 + 's...'));
    client.on('reconnected',  ()   => out('  reconnected'));
    client.on('auth_failure', (f)  => {
      printLoginRefused(f, false);
      if (f.loggedOut !== false) process.exit(1);
    });
    client.on('primary_message_store_error', (e) => {
      const shown = storeErrors(e && e.code);
      if (shown) storeErrorEvent(e, shown.held, 'listen');
    });
    client.on('error',        (e)  => fail(e.message));

    process.on('SIGINT', () => { out('\nstopping...'); client.disconnect(); process.exit(0); });

    const keepAlive = setInterval(() => {}, 60000);
    client.on('auth_failure', (f) => { if (f.loggedOut !== false) clearInterval(keepAlive); });

    try {
      await client.init(phone);
    } catch (e) {
      fail(e.message);
      clearInterval(keepAlive);
      process.exit(1);
    }
    return;
  }

  fail('unknown command: ' + cmd);
  out(USAGE);
  process.exit(1);
}

main().catch(e => { fail(e.message || String(e)); process.exit(1); });
