'use strict';

const { Boom } = require('@hapi/boom');
const { dbg: _whaDbg } = require('./logger');

const { BinaryNode }  = require('./BinaryNode');
const { USyncQuery, USyncUser } = require('./WAUSync');
const { NodeCache }   = require('@cacheable/node-cache');
const fs   = require('fs');
const path = require('path');

const DEVICE_CACHE_TTL = '5m';

// After a query the server did not answer, how long a send goes to device 0
// alone before the list is asked for again.
const GUESS_TTL_WEB_MS    = 10 * 1000;
const GUESS_TTL_MOBILE_MS = 5 * 60 * 1000;
// How long a group's device the server has no keys for is left out.
const NO_KEYS_TTL_MS      = 60 * 1000;

// ─── JID helpers ─────────────────────────────────────────────────────────────

function stripUser(jid) {
  const at    = jid.indexOf('@');
  const user  = at >= 0 ? jid.slice(0, at) : jid;
  const colon = user.indexOf(':');
  if (colon >= 0) return { user: user.slice(0, colon), device: parseInt(user.slice(colon + 1), 10) };
  return { user, device: 0 };
}

function makeDeviceJid(user, device, server) {
  server = server || 's.whatsapp.net';
  if (!device || device === 0) return `${user}@${server}`;
  return `${user}:${device}@${server}`;
}

// Convert a JID string like "user@server" or "user:device@server" into the
// BinaryNode JID object format so _writeJid() emits proper binary JID_PAIR /
// AD_JID bytes instead of raw UTF-8.
function jidStrToObj(jidStr) {
  const str    = typeof jidStr === 'string' ? jidStr : String(jidStr);
  const at     = str.indexOf('@');
  const raw    = at >= 0 ? str.slice(0, at) : str;
  const server = at >= 0 ? str.slice(at + 1) : 's.whatsapp.net';
  const colon  = raw.indexOf(':');
  const user   = colon >= 0 ? raw.slice(0, colon) : raw;
  const device = colon >= 0 ? (parseInt(raw.slice(colon + 1), 10) || 0) : 0;
  const self   = str;
  // AD_JID binary format requires both agent AND device fields — use only for
  // multi-device @s.whatsapp.net JIDs where device > 0.
  if (server === 's.whatsapp.net' && device > 0) {
    return { user, agent: 0, device, server, toString() { return self; } };
  }
  // @lid multi-device (e.g. "112713111982325:2@lid"): AD_JID with the domain in
  // the agent byte — 1 for lid.
  if (server === 'lid' && device > 0) {
    return { user, agent: 1, device, server, toString() { return self; } };
  }
  // JID_PAIR: used for @lid device-0, @g.us, and primary (device-0) @s.whatsapp.net
  return { user, server, toString() { return self; } };
}

function phoneFromJid(jid) {
  const { user } = stripUser(jid);
  return user;
}

// ─── Bundle parsing ───────────────────────────────────────────────────────────

function findChild(node, desc) {
  if (!node || !Array.isArray(node.content)) return null;
  return node.content.find(c => c && c.description === desc) || null;
}

function getContent(node) {
  if (!node) return null;
  if (Buffer.isBuffer(node.content)) return node.content;
  if (typeof node.content === 'string') return Buffer.from(node.content);
  return null;
}

function intFromBuf(buf) {
  if (!buf) return 0;
  let v = 0;
  for (const b of buf) v = (v << 8) | b;
  return v;
}

function toSignalKey(raw) {
  if (!raw) return null;
  if (raw.length === 33 && raw[0] === 0x05) return Buffer.from(raw);
  if (raw.length === 32) return Buffer.concat([Buffer.from([0x05]), Buffer.from(raw)]);
  return Buffer.from(raw);
}

function parseBundleFromUserNode(userNode) {
  if (!userNode) return null;

  const identity   = getContent(findChild(userNode, 'identity'));
  const regBuf     = getContent(findChild(userNode, 'registration'));
  const sskeyNode  = findChild(userNode, 'skey');
  const preKeyNode = findChild(userNode, 'key');

  if (!identity || !sskeyNode) return null;

  const identityKey = toSignalKey(identity);

  function parseKeyNode(kn) {
    if (!kn) return null;
    const id  = getContent(findChild(kn, 'id'));
    const val = getContent(findChild(kn, 'value'));
    const sig = getContent(findChild(kn, 'signature'));
    return { keyId: intFromBuf(id), publicKey: toSignalKey(val), signature: sig ? Buffer.from(sig) : null };
  }

  const spk = parseKeyNode(sskeyNode);
  const pk  = parseKeyNode(preKeyNode);

  if (!spk || !spk.publicKey) return null;

  const bundle = {
    registrationId: regBuf ? regBuf.readUInt32BE(0) : 0,
    identityKey,
    signedPreKey: {
      keyId:     spk.keyId,
      publicKey: spk.publicKey,
      signature: spk.signature
    }
  };
  if (pk && pk.publicKey) {
    bundle.preKey = { keyId: pk.keyId, publicKey: pk.publicKey };
  }
  return bundle;
}

// DeviceManager
// KEY OPTIMISATIONS:

class DeviceManager {
  constructor(client) {
    this._client        = client;
    // phone → deviceId[] (TTL-based: expires after 5 min, triggers fresh usync)
    this._deviceCache   = new NodeCache({ stdTTL: DEVICE_CACHE_TTL });
    // phone → Promise<jids[]>  (in-flight usync dedup)
    this._usyncInflight = new Map();
    // cache key → until when a missing list is not asked for again
    this._guessUntil    = new Map();
    // device JID → until when it is not asked for keys again
    this._noKeysUntil   = new Map();
    // ─── Disk persistence ─────────────────────────────────────────────
    this._cacheSnapshot = {};  // mirrors _deviceCache for serialisation
    this._sessionDir    = null;
    this._phone         = null;
    this._cacheFile     = null;
    this._lidMapFile    = null;
    this._diskSaveTimer = null;
  }

  // ─── NodeCache helper methods ─────────────────────────────────────────────
  // _deviceCache stores deviceId arrays (not Sets) because NodeCache serialises
  // values and Sets don't round-trip reliably.  All callers use these helpers.

  _dcHas(key)       { return this._deviceCache.has(key); }
  _dcGet(key)       { return this._deviceCache.get(key) || null; }   // number[] | null
  _dcSet(key, arr)  { this._deviceCache.set(key, arr); this._cacheSnapshot[key] = arr; this._guessUntil.delete(key); }
  _dcAdd(key, id) {
    const arr = this._deviceCache.get(key) || [];
    if (!arr.includes(id)) arr.push(id);
    this._deviceCache.set(key, arr);
    this._cacheSnapshot[key] = arr;
  }
  _dcDel(keys) {
    for (const k of keys) { this._deviceCache.del(k); delete this._cacheSnapshot[k]; this._guessUntil.delete(k); }
  }
  // Whether the list has to be asked for: none on file, and not one we have
  // just asked for in vain.
  _dcMissing(key) {
    if (this._dcHas(key)) return false;
    const until = this._guessUntil.get(key);
    if (until && Date.now() < until) return false;
    this._guessUntil.delete(key);
    return true;
  }
  _dcGuess(key) {
    const web = this._client && this._client._mode === 'web';
    this._guessUntil.set(key, Date.now() + (web ? GUESS_TTL_WEB_MS : GUESS_TTL_MOBILE_MS));
  }
  _dcFlush() {
    this._deviceCache.flushAll();
    this._cacheSnapshot = {};
    this._guessUntil.clear();
    this._noKeysUntil.clear();
  }


  // Session-dir attachment & disk persistence
  // Call attachSession(sessionDir, phone) right after DeviceManager
  // construction.

  attachSession(sessionDir, phone) {
    this._sessionDir = sessionDir;
    this._phone      = String(phone);
    this._cacheFile  = path.join(sessionDir, this._phone + '.device-cache.json');
    this._lidMapFile = path.join(sessionDir, this._phone + '.lid-mapping.json');
    this._loadFromDisk();
  }

  _loadFromDisk() {
    if (!this._cacheFile) return;
    try {
      if (fs.existsSync(this._cacheFile)) {
        const raw  = fs.readFileSync(this._cacheFile, 'utf8');
        const data = JSON.parse(raw);
        const age  = Date.now() - (data.saved || 0);
        if (data.entries && age < 5 * 60 * 1000) {
          for (const [key, ids] of Object.entries(data.entries)) {
            if (Array.isArray(ids)) {
              this._deviceCache.set(key, ids);
              this._cacheSnapshot[key] = ids;
            }
          }
          _whaDbg('[DBG] DEVICE_CACHE_LOADED entries=' + Object.keys(data.entries).length + ' age=' + Math.round(age / 1000) + 's');
        } else if (data.entries) {
          _whaDbg('[DBG] DEVICE_CACHE_STALE age=' + Math.round(age / 1000) + 's — usync will re-query');
        }
      }
    } catch (e) {
      _whaDbg('[DBG] DEVICE_CACHE_LOAD_ERR ' + e.message);
    }
  }

  // Debounced save (300 ms) so rapid usync responses don't cause I/O storms
  _scheduleSave() {
    if (!this._cacheFile) return;
    if (this._diskSaveTimer) clearTimeout(this._diskSaveTimer);
    this._diskSaveTimer = setTimeout(() => {
      this._diskSaveTimer = null;
      this._saveToDisk();
    }, 300);
  }

  _saveToDisk() {
    if (!this._sessionDir || !this._cacheFile) return;
    try {
      // The snapshot mirrors the cache on every write, but nothing tells it
      // when an entry expires — so once entries actually start expiring it
      // keeps them, and writing it out unfiltered would put a device list on
      // disk after the cache had already decided it was too old to trust.
      const entries = {};
      for (const key of Object.keys(this._cacheSnapshot)) {
        if (this._deviceCache.has(key)) entries[key] = this._cacheSnapshot[key];
        else delete this._cacheSnapshot[key];
      }

      // ── Combined cache file ─────────────────────────────────────────────────
      fs.writeFileSync(
        this._cacheFile,
        JSON.stringify({ saved: Date.now(), ttl: 300000, entries }, null, 2),
        'utf8'
      );

      // ── Individual device-list files ───────────────────────────────────────
      for (const [key, ids] of Object.entries(entries)) {
        let fileName;
        if (key.startsWith('lid:')) {
          fileName = 'device-list-' + key.slice(4) + '@lid.json';
        } else {
          fileName = 'device-list-' + key + '@s.whatsapp.net.json';
        }
        try {
          fs.writeFileSync(path.join(this._sessionDir, fileName), JSON.stringify(ids), 'utf8');
        } catch (_) {}
      }

      // ── LID mapping files ────────────────────────────────────────────────────
      if (this._client._pnToLid && this._client._lidToPn) {
        const pnToLid = {};
        const lidToPn = {};
        for (const [pn, lid] of this._client._pnToLid)  { pnToLid[pn]  = lid; }
        for (const [lid, pn] of this._client._lidToPn)  { lidToPn[lid] = pn; }
        fs.writeFileSync(
          this._lidMapFile,
          JSON.stringify({ pnToLid, lidToPn }, null, 2),
          'utf8'
        );
        fs.writeFileSync(
          path.join(this._sessionDir, this._phone + '.lid-reverse-mapping.json'),
          JSON.stringify(lidToPn, null, 2),
          'utf8'
        );
      }

      _whaDbg('[DBG] DEVICE_CACHE_SAVED entries=' + Object.keys(entries).length);
    } catch (e) {
      _whaDbg('[DBG] DEVICE_CACHE_SAVE_ERR ' + e.message);
    }
  }

  // A LID and the phone number it belongs to, kept by the client.
  _learnPair(lidUser, phone) {
    const c = this._client;
    if (typeof c._storeLidPnMapping === 'function') {
      c._storeLidPnMapping(lidUser + '@lid', phone + '@s.whatsapp.net');
      return;
    }
    if (c._lidToPn) c._lidToPn.set(lidUser, phone);
    if (c._pnToLid) c._pnToLid.set(phone, lidUser);
    const store = c._signal && c._signal.store;
    if (store && store.setLidMapping) store.setLidMapping(phone, lidUser);
  }

  // The device ids an answer lists, or null when it lists none (an error for
  // that user, an empty list). Only a list the server gave is ever cached: a
  // guess kept for minutes would leave linked devices out of every message.
  // Kept are device 0 and devices with a valid key-index; without one the
  // encrypt IQ has no bundle to give.
  _listedDevices(entry) {
    const list = entry && entry.devices && Array.isArray(entry.devices.deviceList)
      ? entry.devices.deviceList : [];
    const ids = [];
    for (const dev of list) {
      const devId  = Number.isFinite(dev.id)       ? dev.id       : 0;
      const keyIdx = Number.isFinite(dev.keyIndex) ? dev.keyIndex : -1;
      if ((devId === 0 || keyIdx > 0) && !ids.includes(devId)) ids.push(devId);
    }
    return ids.length ? ids : null;
  }

  // ─── Fetch pre-key bundles for a list of JIDs via encrypt IQ ───────────────
  // Only called for JIDs where no Signal session exists yet.
  // Returns Map<string_jid, bundle> — keys are always normalised strings.
  async fetchBundles(jids) {
    if (!jids || jids.length === 0) return new Map();

    // Use the shared converter.
    // Every <user> carries reason="identity".
    const userNodes = jids.map(jid =>
      new BinaryNode('user', { jid: jidStrToObj(jid), reason: 'identity' }, null));
    const iqId   = this._client._genMsgId();
    const iqNode = new BinaryNode('iq',
      { id: iqId, xmlns: 'encrypt', type: 'get', to: 's.whatsapp.net' },
      [new BinaryNode('key', {}, userNodes)]
    );

    _whaDbg('[DBG] FETCH_BUNDLES jids=[' + jids.join(',') + ']\n');

    const response = await this._client._sendIq(iqNode);
    const bundles  = new Map();
    if (!response) {
      _whaDbg('[DBG] FETCH_BUNDLES_NULL\n');
      return bundles;
    }

    const listNode = findChild(response, 'list');
    const children = listNode ? listNode.content : (response.content || []);

    _whaDbg('[DBG] FETCH_BUNDLES_RESP childCount=' +
      (Array.isArray(children) ? children.length : 0));

    for (const userNode of (Array.isArray(children) ? children : [])) {
      if (!userNode || userNode.description !== 'user') continue;
      const jidRaw = userNode.attrs && userNode.attrs.jid;
      if (!jidRaw) continue;
      // Always normalise to a string key so Map lookups are consistent
      const jidStr = String(jidRaw);
      _whaDbg('[DBG] FETCH_BUNDLES_USER jid=' + jidStr +
        ' childTags=' + (Array.isArray(userNode.content)
          ? userNode.content.map(c => c && c.description).filter(Boolean).join(',')
          : ''));
      const bundle = parseBundleFromUserNode(userNode);
      if (bundle) bundles.set(jidStr, bundle);
      else _whaDbg('[DBG] FETCH_BUNDLES_NO_BUNDLE jid=' + jidStr);
    }
    _whaDbg('[DBG] FETCH_BUNDLES_DONE count=' + bundles.size);
    return bundles;
  }

  // usync device list query
  // OPTIMISATION 1: check _deviceCache FIRST.

  async _usyncGetDevices(phones) {
    // Fast path: all phones cached (TTL-based: NodeCache returns null for expired entries)
    const uncached = phones.filter(p => this._dcMissing(p));
    if (uncached.length === 0) {
      return this._jidsFromCache(phones);
    }

    // De-duplicate in-flight usync for the same phones
    const inflightKey = uncached.slice().sort().join(',');
    if (this._usyncInflight.has(inflightKey)) {
      // Wait for the existing IQ and merge with cached phones
      await this._usyncInflight.get(inflightKey);
      return this._jidsFromCache(phones);
    }

    // Launch a new usync IQ only for uncached phones
    const iqPromise = this._doUsyncIq(uncached).finally(() => {
      this._usyncInflight.delete(inflightKey);
    });
    this._usyncInflight.set(inflightKey, iqPromise);

    await iqPromise;
    return this._jidsFromCache(phones);
  }

  // Build JID list from cache (called after cache is guaranteed to contain all phones)
  _jidsFromCache(phones) {
    const jids = [];
    for (const p of phones) {
      const devices = this._dcGet(p);
      if (devices && devices.length > 0) {
        for (const dev of devices) jids.push(makeDeviceJid(p, dev));
      } else {
        jids.push(makeDeviceJid(p, 0));
      }
    }
    return jids.length > 0 ? jids : phones.map(p => makeDeviceJid(p, 0));
  }

  // USync executor (mobile-API transport)
  // Builds the <query> and <list> nodes from the USyncQuery protocols/users,
  // sends the IQ, and parses the response through
  // `usyncQuery.parseUSyncQueryResult`.
  async executeUSyncQuery(usyncQuery) {
    if (!usyncQuery || usyncQuery.protocols.length === 0) {
      throw new Boom('USyncQuery must have at least one protocol', { statusCode: 400 });
    }

    // Convert a WAUSync element ({ tag, attrs, content }) into a BinaryNode.
    // Array content is recursed into child nodes; strings/Buffers/null pass
    // through as leaf content.
    const toNode = (el) => {
      if (!el) return null;
      const content = Array.isArray(el.content)
        ? el.content.map(toNode).filter(Boolean)
        : (el.content !== undefined ? el.content : null);
      return new BinaryNode(el.tag, el.attrs || {}, content);
    };

    // Encode a jid string as a JID object so BinaryNode emits JID_PAIR bytes.
    const toJidObj = (jidStr) => {
      const str    = String(jidStr);
      const at     = str.indexOf('@');
      const raw    = at >= 0 ? str.slice(0, at) : str;
      const server = at >= 0 ? str.slice(at + 1) : 's.whatsapp.net';
      const colon  = raw.indexOf(':');
      const user   = colon >= 0 ? raw.slice(0, colon) : raw;
      const device = colon >= 0 ? (parseInt(raw.slice(colon + 1), 10) || 0) : 0;
      // AD_JID (agent+device) only for multi-device @s.whatsapp.net JIDs.
      if (server === 's.whatsapp.net' && device > 0) {
        return { user, agent: 0, device, server, toString() { return str; } };
      }
      return { user: (server === 'lid' && device > 0) ? raw : user, server, toString() { return str; } };
    };

    // <user> nodes — the jid attr is set only when the user has no phone; phone
    // users carry a <contact> child instead, produced by the contact protocol's
    // getUserElement.
    const userNodes = usyncQuery.users.map(user => {
      const children = usyncQuery.protocols
        .map(p => p.getUserElement(user))
        .filter(el => el !== null)
        .map(toNode);
      const attrs = {};
      if (!user.phone && user.id) attrs.jid = toJidObj(user.id);
      return new BinaryNode('user', attrs, children.length ? children : null);
    });

    const queryNode = new BinaryNode('query', {},
      usyncQuery.protocols.map(p => toNode(p.getQueryElement())));

    const iqId = this._client._genMsgId();
    const sid  = this._client._genMsgId();

    const iqNode = new BinaryNode('iq',
      { id: iqId, to: 's.whatsapp.net', type: 'get', xmlns: 'usync' },
      [new BinaryNode('usync',
        { sid, mode: usyncQuery.mode, last: 'true', index: '0', context: usyncQuery.context },
        [
          queryNode,
          new BinaryNode('list', {}, userNodes),
          // Mobile API requires <side_list/> — server ignores the IQ without it.
          new BinaryNode('side_list', {}, null)
        ]
      )]
    );

    const response = await this._client._sendIq(iqNode);
    if (!response) return null;
    return usyncQuery.parseUSyncQueryResult(response);
  }

  // usync IQ — builds the device-list query exactly as WhatsApp APK does
  // APK-confirmed format (extracted from WhatsApp DEX string tables):
  async _doUsyncIq(phones) {
    // Build the device-discovery query via USyncQuery and the device / LID /
    // contact protocols, then run it through the mobile-API executor and parse
    // it with the shared parseUSyncQueryResult.
    const query = new USyncQuery()
      .withContext('interactive')
      .withDeviceProtocol()
      .withLIDProtocol()
      .withContactProtocol();
    for (const p of phones) {
      query.withUser(new USyncUser().withPhone('+' + p));
    }

    _whaDbg('[USYNC_IQ] phones=[' + phones.join(',') + ']');

    const parsed = await this.executeUSyncQuery(query).catch(err => {
      _whaDbg('[USYNC_ERR] ' + (err && err.message));
      return null;
    });

    if (!parsed || !Array.isArray(parsed.list)) {
      _whaDbg('[USYNC_NULL_RESP]');
      // Timed out / unparseable — fall back to contact usync for LID mapping.
      await this._doContactUsync(phones).catch(() => {});
    } else {
      for (let i = 0; i < parsed.list.length; i++) {
        const entry   = parsed.list[i];
        const userJid = entry && entry.id != null ? String(entry.id) : null;
        if (!userJid) continue;

        const isLidUser = userJid.endsWith('@lid');
        const { user: rawUser } = stripUser(userJid);

        let cachePhone;
        if (isLidUser) {
          // Server returned a LID JID — look up the corresponding phone number.
          const pn = this._client._lidToPn && this._client._lidToPn.get(rawUser);
          if (pn) {
            cachePhone = pn;
          } else if (phones.length === 1) {
            cachePhone = phones[0];
            this._learnPair(rawUser, phones[0]);
          } else {
            cachePhone = rawUser; // last resort
          }
          _whaDbg('[USYNC_LID_USER] jid=' + userJid + ' → phone=' + cachePhone);
        } else {
          // Server returned a phone JID (phone@s.whatsapp.net).
          cachePhone = rawUser;

          // The LID protocol parser returns the <lid val=...> value — populate
          // both directions of the PN↔LID mapping and pre-seed the lid: cache
          // key so bulkEnsureSessionsForLid can skip a second IQ.
          const lidVal = entry.lid;
          if (lidVal) {
            const lidUser = (lidVal && lidVal.user)
              ? String(lidVal.user)
              : String(lidVal).split('@')[0].split(':')[0];
            if (lidUser) {
              this._learnPair(lidUser, cachePhone);
              _whaDbg('[USYNC_LID_MAP] phone=' + cachePhone + ' ↔ lid=' + lidUser);
              this._lidForPhone = this._lidForPhone || new Map();
              this._lidForPhone.set(cachePhone, lidUser);
            }
          }
        }

        // A server-side error means the device list is missing entirely — log it
        // so the device-0-only fallback below is diagnosable instead of silent.
        if (entry.devices && entry.devices.error) {
          _whaDbg('[USYNC_DEVICES_ERR] phone=' + cachePhone +
            ' code=' + entry.devices.error.code + ' ' + entry.devices.error.text);
        }

        const ids = this._listedDevices(entry);

        if (ids) {
          this._dcSet(cachePhone, ids);

          // Mirror device IDs to the lid: cache key so _doUsyncIqByJid is
          // skipped when bulkEnsureSessionsForLid is later called for this LID.
          const knownLid = this._lidForPhone && this._lidForPhone.get(cachePhone);
          if (knownLid) {
            this._dcSet('lid:' + knownLid, ids.slice());
            _whaDbg('[USYNC_LID_CACHE] lid=' + knownLid + ' ids=[' + ids.join(',') + ']');
          }

          _whaDbg('[USYNC_DEVICES] phone=' + cachePhone + ' ids=[' + ids.join(',') + ']');
        } else {
          _whaDbg('[USYNC_NO_DEVLIST] phone=' + cachePhone + ' → device 0 for now');
        }
      }
    }
    for (const p of phones) if (!this._dcHas(p)) this._dcGuess(p);
    this._scheduleSave();
  }

  // Ensure sessions exist for all devices of a set of recipients
  // OPTIMISATION: check hasSession BEFORE calling fetchBundles.
  async bulkEnsureSessions(phones, signalProto, allowPkmsg = true, _isRetry = false) {
    const uniquePhones = [...new Set(phones)];
    if (uniquePhones.length === 0) return [];

    const deviceJids = await this._usyncGetDevices(uniquePhones);

    // Split: existing sessions (ready immediately) vs new (need bundle fetch)
    const readyJids  = [];
    const fetchJids  = [];
    for (const jid of deviceJids) {
      if (signalProto.store.hasSession(this._sessionAddr(signalProto, jid))) {
        readyJids.push(jid);
      } else {
        fetchJids.push(jid);
      }
    }

    if (allowPkmsg && fetchJids.length > 0) {
      // Keep the requested string for each device: the server echoes JIDs back in
      // its own normalised form and the participants node has to name the device
      // the same way we enumerated it.
      const wanted  = new Map(fetchJids.map(j => [this._jidToAddr(j), j]));
      const bundles = await this.fetchBundles(fetchJids);
      for (const [jid, bundle] of bundles) {
        const target = wanted.get(this._jidToAddr(jid)) || jid;
        try {
          await signalProto.buildSessionFromBundle(target, bundle);
          readyJids.push(target);
        } catch (_) {}
      }
    }

    // The same guarantee the LID path makes: every enumerated device has to end
    // up with a session, because every one of them becomes a <to><enc> entry
    // and a participant list that does not cover the account's current devices
    // comes back as ack 479.
    if (allowPkmsg && readyJids.length < deviceJids.length && !_isRetry) {
      _whaDbg('[DBG] PN_DEVICE_LIST_STALE phones=[' + uniquePhones.join(',') + ']' +
        ' enumerated=' + deviceJids.length + ' sessions=' + readyJids.length +
        ' — re-running usync\n');
      this.clearCache(uniquePhones);
      return this.bulkEnsureSessions(uniquePhones, signalProto, allowPkmsg, /* _isRetry */ true);
    }

    // Fallback: if still nothing, use main device JIDs directly
    if (readyJids.length === 0) {
      for (const phone of uniquePhones) readyJids.push(makeDeviceJid(phone, 0));
    }

    return readyJids;
  }

  // Ensure sessions for a LID-addressed recipient
  // For accounts migrated to WhatsApp LID, devices are registered under the LID
  // identity (e.g. 139471160877194@lid), NOT the phone number.
  async bulkEnsureSessionsForLid(lidUser, signalProto, allowPkmsg = true, skipUsync = false, _isRetry = false) {
    const lidJid    = `${lidUser}@lid`;
    const cacheKey  = `lid:${lidUser}`;

    if (this._dcMissing(cacheKey)) {
      _whaDbg('[DBG] LID_USYNC lidUser=' + lidUser + '\n');
      await this._doUsyncIqByJid(lidJid, cacheKey, lidUser);
    }

    const deviceIds  = this._dcGet(cacheKey) || [0];
    const deviceJids = deviceIds.map(d => makeDeviceJid(lidUser, d, 'lid'));

    _whaDbg('[DBG] LID_DEVICES lidUser=' + lidUser +
      ' deviceJids=[' + deviceJids.join(',') + ']\n');

    const readyJids = await this._ensureLidSessions(lidUser, deviceJids, signalProto, allowPkmsg);

    // Every enumerated device must end up with a session, because every one of
    // them becomes a <to><enc> entry.
    if (readyJids.length < deviceJids.length && !_isRetry) {
      _whaDbg('[DBG] LID_DEVICE_LIST_STALE lidUser=' + lidUser +
        ' enumerated=' + deviceJids.length + ' sessions=' + readyJids.length +
        ' — re-running usync\n');
      this._dcDel([cacheKey]);
      return this.bulkEnsureSessionsForLid(
        lidUser, signalProto, allowPkmsg, /* skipUsync */ false, /* _isRetry */ true);
    }

    // Fallback: use primary LID device 0 directly (no session yet, will use pkmsg)
    if (readyJids.length === 0) {
      readyJids.push(makeDeviceJid(lidUser, 0, 'lid'));
    }

    return readyJids;
  }

  // The same for the members of a group: one device query and one prekey fetch
  // for all of them.
  async bulkEnsureSessionsForLids(lidUsers, signalProto, _isRetry = false) {
    const users   = [...new Set(lidUsers)];
    const missing = users.filter(u => this._dcMissing('lid:' + u));
    if (missing.length > 0) await this._doUsyncIqByLids(missing);

    const now    = Date.now();
    const byUser = new Map(users.map(u =>
      [u, this.listedDevices([u], []).filter(j => !(this._noKeysUntil.get(j) > now))]));
    const ready     = new Set(await this._ensureLidSessions(
      users.length + ' members', [...byUser.values()].flat(), signalProto, true));

    // A device left without a session may be gone: ask once more about its owner.
    const short = users.filter(u => byUser.get(u).some(j => !ready.has(j)));
    if (short.length > 0 && !_isRetry) {
      _whaDbg('[DBG] LID_DEVICE_LIST_STALE members=' + short.length + ' — re-running usync\n');
      this._dcDel(short.map(u => 'lid:' + u));
      for (const u of short) for (const j of byUser.get(u)) ready.delete(j);
      for (const j of await this.bulkEnsureSessionsForLids(short, signalProto, true)) ready.add(j);
    } else {
      for (const u of short) for (const j of byUser.get(u)) if (!ready.has(j)) this._noKeysUntil.set(j, now + NO_KEYS_TTL_MS);
    }
    return [...ready];
  }

  // Every device on file for these accounts, whether it can be encrypted to or
  // not: the list the server takes its participant hash of.
  listedDevices(lidUsers, phones) {
    return [
      ...lidUsers.flatMap(u => (this._dcGet('lid:' + u) || [0]).map(d => makeDeviceJid(u, d, 'lid'))),
      ...phones.flatMap(p => (this._dcGet(p) || [0]).map(d => makeDeviceJid(p, d)))
    ];
  }

  // Open Signal sessions for a set of @lid device JIDs
  // Shared by the recipient path (bulkEnsureSessionsForLid), the own-device
  // path (ensureOwnLidDeviceSessions) and the repair path
  // (rebuildSessionsForJids).
  async _ensureLidSessions(lidUser, deviceJids, signalProto, allowPkmsg) {
    const readyJids = [];
    const fetchJids = [];
    for (const jid of deviceJids) {
      if (signalProto.store.hasSession(this._sessionAddr(signalProto, jid))) {
        readyJids.push(jid);
      } else {
        fetchJids.push(jid);
      }
    }

    if (!allowPkmsg || fetchJids.length === 0) return readyJids;

    // Bundles for LID devices are asked for by the LID they are encrypted to:
    // the server answers phone-number prekey requests for a LID-migrated
    // account with 400 bad-request.
    const wireToLid = new Map();
    const wireJids  = fetchJids;
    _whaDbg('[DBG] LID_BUNDLE lid=' + lidUser + ' — requesting by LID\n');

    const bundles = await this.fetchBundles(wireJids);
    for (const [wireJid, bundle] of bundles) {
      // Install under the @lid address: that is what the outgoing participants
      // node — and therefore the encrypt step — looks the session up by.
      const jid = wireToLid.get(wireJid) || wireJid;
      try {
        await signalProto.buildSessionFromBundle(jid, bundle);
        // ── CRITICAL: remap bundle JID back to @lid format
        // ──────────────────── fetchBundles always returns JIDs in
        // @s.whatsapp.net format (because the WA server uses its own AD_JID /
        // JID_PAIR encoding in responses).
        const jidBase = jid.replace(/@(?:s\.whatsapp\.net|lid)$/, '');
        const lidJidForDevice = jidBase + '@lid';
        readyJids.push(lidJidForDevice);
        _whaDbg('[DBG] LID_SESSION_BUILT jid=' + jid + ' → participant=' + lidJidForDevice);
      } catch (e) {
        _whaDbg('[DBG] LID_SESSION_ERR jid=' + jid + ' err=' + e.message);
      }
    }

    return readyJids;
  }

  // Own linked devices, addressed in LID space
  // ensureOwnDeviceSessions returns @s.whatsapp.net JIDs.
  async ensureOwnLidDeviceSessions(lidUser, ownPhone, signalProto, allowPkmsg = true) {
    if (!lidUser) return [];
    const cacheKey = 'lid:' + lidUser;

    if (this._dcMissing(cacheKey)) {
      // Our LID and our phone number address the same account, so the device
      // list is the same one. Reuse it when it is already known rather than
      // spending a second usync IQ on ourselves.
      const ownIds = ownPhone ? this._dcGet(ownPhone) : null;
      if (ownIds && ownIds.length) {
        this._dcSet(cacheKey, ownIds.slice());
      } else {
        await this._doUsyncIqByJid(`${lidUser}@lid`, cacheKey, lidUser);
      }
    }

    // Same rule as the phone-addressed path: skip the device we are, not the
    // device that happens to be numbered zero.
    const selfDevice = this._ownDeviceIndex();
    const deviceIds  = (this._dcGet(cacheKey) || [0]).filter(d => d !== selfDevice);
    const deviceJids = deviceIds.map(d => makeDeviceJid(lidUser, d, 'lid'));
    if (deviceJids.length === 0) return [];

    _whaDbg('[DBG] OWN_LID_DEVICES lid=' + lidUser + ' jids=[' + deviceJids.join(',') + ']');
    return this._ensureLidSessions(lidUser, deviceJids, signalProto, allowPkmsg, ownPhone);
  }

  // Rebuild sessions for devices that failed to encrypt
  // Drops whatever Signal state is there and opens a brand-new session from a
  // fresh prekey bundle, in whichever address family the JID came in.
  async rebuildSessionsForJids(jids, signalProto) {
    const unique = [...new Set((jids || []).map(String))].filter(Boolean);
    if (unique.length === 0) return [];

    for (const jid of unique) {
      try { await signalProto.deleteSession(jid); } catch (_) {}
    }

    const ready   = [];
    const lidJids = unique.filter(j => j.endsWith('@lid'));
    const pnJids  = unique.filter(j => !j.endsWith('@lid'));

    if (pnJids.length > 0) {
      // The server echoes JIDs in its own normalised form, so map each bundle
      // back onto the exact string the caller asked for via (user, device).
      const wanted = new Map(pnJids.map(j => [this._jidToAddr(j), j]));
      const bundles = await this.fetchBundles(pnJids).catch(() => new Map());
      for (const [jid, bundle] of bundles) {
        const target = wanted.get(this._jidToAddr(jid)) || jid;
        try {
          await signalProto.buildSessionFromBundle(target, bundle);
          ready.push(target);
        } catch (e) {
          _whaDbg('[DBG] REBUILD_SESSION_ERR jid=' + target + ' err=' + e.message);
        }
      }
    }

    // A companion asks for all of them at once, a primary one user at a time.
    const byLidUser = new Map();
    for (const j of lidJids) {
      const u = this._client._mode === 'web' ? 'all' : phoneFromJid(j);
      if (!byLidUser.has(u)) byLidUser.set(u, []);
      byLidUser.get(u).push(j);
    }
    for (const [lidUser, group] of byLidUser) {
      const got = await this._ensureLidSessions(lidUser, group, signalProto, true)
        .catch(() => []);
      ready.push(...got);
    }

    _whaDbg('[DBG] REBUILD_SESSIONS requested=' + unique.length + ' ready=' + ready.length);
    return ready;
  }

  // ─── Contact usync fallback ────────────────────────────────────────────────
  // When query/devices usync times out (server silently ignores it for LID
  // accounts), we fall back to query/contact which uses the older
  // <user><contact>+phone</contact></user> format and DOES get a response.
  async _doContactUsync(phones) {
    // Contact-only fallback (device/lid protocols omitted): the plain contact
    // query is the form the mobile server reliably answers when the richer
    // device query times out.  Built via the shared USyncQuery builder.
    const query = new USyncQuery()
      .withContext('interactive')
      .withContactProtocol();
    for (const p of phones) {
      query.withUser(new USyncUser().withPhone('+' + p));
    }

    _whaDbg('[CONTACT_USYNC] phones=[' + phones.join(',') + ']');

    const parsed = await this.executeUSyncQuery(query).catch(err => {
      _whaDbg('[CONTACT_USYNC_ERR] ' + (err && err.message));
      return null;
    });

    if (!parsed || !Array.isArray(parsed.list)) {
      _whaDbg('[CONTACT_USYNC_NULL]');
      return;
    }

    for (let i = 0; i < parsed.list.length; i++) {
      const entry = parsed.list[i];
      const actualJidStr = entry && entry.id != null ? String(entry.id) : null;
      if (!actualJidStr) continue;

      const isLid = actualJidStr.endsWith('@lid');
      // For single-phone queries the phone is unambiguous; for multi-phone
      // queries match by list index (order preserved by parseUSyncQueryResult).
      const phone = phones.length === 1 ? phones[0] : phones[i];

      if (isLid) {
        const { user: lidUser } = stripUser(actualJidStr);
        if (phone) {
          _whaDbg('[DBG] CONTACT_USYNC_LID phone=' + phone + ' → lid=' + lidUser);
          this._learnPair(lidUser, phone);
        }
      } else {
        // PN account — note it (still on phone-based routing, no LID needed)
        _whaDbg('[DBG] CONTACT_USYNC_PN phone=' + phone + ' jid=' + actualJidStr);
      }
    }
    this._scheduleSave();
  }

  // ─── usync IQ for a specific JID (LID or phone-based) ─────────────────────
  // Used when we already know the routing JID and want to look up devices for it.
  async _doUsyncIqByJid(jid, cacheKey, lidUser) {
    const jidStr = typeof jid === 'string' ? jid : String(jid);

    // Discovery for an already-known routing JID (a LID) — addressed via
    // USyncUser().withId(jid) → <user jid="...">.
    const query = new USyncQuery()
      .withContext('interactive')
      .withDeviceProtocol()
      .withLIDProtocol();
    query.withUser(new USyncUser().withId(jidStr));

    _whaDbg('[USYNC_LID_IQ] jid=' + jidStr);

    const parsed = await this.executeUSyncQuery(query).catch(err => {
      _whaDbg('[USYNC_LID_ERR] ' + (err && err.message));
      return null;
    });

    if (parsed && Array.isArray(parsed.list) && parsed.list.length) {
      for (const entry of parsed.list) {
        if (entry.devices && entry.devices.error) {
          _whaDbg('[USYNC_LID_DEVICES_ERR] jid=' + jidStr +
            ' code=' + entry.devices.error.code + ' ' + entry.devices.error.text);
        }

        const ids = this._listedDevices(entry);
        if (ids) {
          this._dcSet(cacheKey, ids);
          _whaDbg('[USYNC_LID_DEVICES] jid=' + jidStr + ' ids=[' + ids.join(',') + ']');
        } else {
          _whaDbg('[USYNC_LID_NO_DEVLIST] jid=' + jidStr + ' → device 0 for now');
        }
      }
    } else {
      _whaDbg('[USYNC_LID_NULL_RESP] jid=' + jidStr);
    }
    if (!this._dcHas(cacheKey)) this._dcGuess(cacheKey);
    this._scheduleSave();
  }

  // The same query for many LIDs at once, one <user> each.
  async _doUsyncIqByLids(lidUsers) {
    const query = new USyncQuery()
      .withContext('interactive')
      .withDeviceProtocol()
      .withLIDProtocol();
    for (const u of lidUsers) query.withUser(new USyncUser().withId(u + '@lid'));

    _whaDbg('[USYNC_LIDS_IQ] count=' + lidUsers.length);
    const parsed = await this.executeUSyncQuery(query).catch(err => {
      _whaDbg('[USYNC_LIDS_ERR] ' + (err && err.message));
      return null;
    });
    for (const entry of (parsed && Array.isArray(parsed.list) ? parsed.list : [])) {
      const jid = entry && entry.id != null ? String(entry.id) : '';
      const ids = jid.endsWith('@lid') ? this._listedDevices(entry) : null;
      if (ids) this._dcSet('lid:' + stripUser(jid).user, ids);
    }
    for (const u of lidUsers) if (!this._dcHas('lid:' + u)) this._dcGuess('lid:' + u);
    this._scheduleSave();
  }

  // Ensure sessions for own linked devices (device != 0)
  _ownDeviceIndex() {
    const store = this._client && this._client._store;
    return (store && store.deviceIndex) || 0;
  }

  async ensureOwnDeviceSessions(ownPhone, signalProto, allowPkmsg = true) {
    // Everything the account owns except the device doing the sending.
    const selfDevice = this._ownDeviceIndex();

    const deviceJids = await this._usyncGetDevices([ownPhone]);
    const others = deviceJids.filter(j => stripUser(j).device !== selfDevice);
    return this._ensureSessions(others, signalProto, allowPkmsg);
  }

  // Internal: ensure Signal sessions for a list of JIDs (own linked devices)
  async _ensureSessions(jids, signalProto, allowPkmsg = true) {
    if (jids.length === 0) return [];
    const fetchJids  = [];
    const readyJids  = [];
    for (const jid of jids) {
      if (signalProto.store.hasSession(this._sessionAddr(signalProto, jid))) {
        readyJids.push(jid);
      } else {
        fetchJids.push(jid);
      }
    }
    if (allowPkmsg && fetchJids.length > 0) {
      const bundles = await this.fetchBundles(fetchJids);
      for (const [jid, bundle] of bundles) {
        const has = await signalProto.hasSession(jid);
        if (!has) {
          try { await signalProto.buildSessionFromBundle(jid, bundle); }
          catch (_) { continue; }
        }
        readyJids.push(jid);
      }
    }
    return readyJids;
  }

  // Convert a JID string to the Signal session address string
  _jidToAddr(jid) {
    const { user, device } = stripUser(jid);
    return `${user}.${device}`;
  }

  // Where Signal keeps this device's session: under its LID once known.
  _sessionAddr(signalProto, jid) {
    return typeof signalProto.sessionAddress === 'function'
      ? signalProto.sessionAddress(jid) : this._jidToAddr(jid);
  }

  // ─── Invalidate cached device list (used on phash mismatch / 421 retry) ───
  /**
   * Apply a device-list change and check the result against the server's own
   * hash of what the list should now be.
   *
   * @param   {object} opts
   * @param   {string} opts.priKey     the cache entry: digits, or 'lid:<user>'
   * @param   {string} opts.priUser    the JID user part the ids belong to
   * @param   {string} [opts.priServer] 's.whatsapp.net' (default) or 'lid'
   * @param   {string} [opts.lidKey]   cache entry for the LID half, when known
   * @param   {string} [opts.lidUser]  the LID user part
   * @param   {Array}  opts.steps      from Client._parseDeviceDelta
   * @returns {{primaryOk: boolean, lidOk: boolean}} which halves ended verified
   */
  applyDeviceDelta(opts) {
    opts = opts || {};
    const priKey    = opts.priKey;
    const priUser   = opts.priUser;
    const priServer = opts.priServer || 's.whatsapp.net';
    const steps     = opts.steps;
    const out       = { primaryOk: false, lidOk: false };

    if (!priKey || !priUser) return out;
    if (!Array.isArray(steps) || !steps.length) return out;

    // No baseline means there is nothing to apply a change to. The LID half is
    // looked at all the same: a direct message goes by that list.
    const cached  = this._dcGet(priKey);
    const haveLid = !!(opts.lidKey && opts.lidUser);
    const havePri = !!(cached && cached.length);
    if (!havePri && !haveLid) return out;
    const pri = new Set(havePri ? cached : []);
    // The LID half starts from whatever is on file, empty included. It cannot
    // go wrong the way the primary half could: a list built from nothing has to
    // pass the server's hash before it is written anywhere.
    const lid = haveLid ? new Set(this._dcGet(opts.lidKey) || []) : null;

    for (const step of steps) {
      if (!step) continue;

      // `update` does not say what changed. The list on file cannot be trusted
      // and cannot be repaired, so it goes — and the remaining steps still get
      // their turn.
      if (step.tag === 'update') {
        this._dcDel(haveLid ? [priKey, opts.lidKey] : [priKey]);
        out.primaryOk = false;
        out.lidOk     = false;
        _whaDbg('[DBG] DEV_HASH update for ' + priKey + ' — cache dropped');
        continue;
      }
      if (step.tag !== 'add' && step.tag !== 'remove') continue;
      if (!Number.isFinite(step.deviceId) || !step.hash) continue;

      if (step.tag === 'add') pri.add(step.deviceId);
      else                    pri.delete(step.deviceId);

      const ids  = [...pri].sort((a, b) => a - b);
      const ours = havePri ? this._phashOfDevices(priUser, ids, priServer) : null;
      if (!havePri) {
        out.primaryOk = false;
      } else if (ours && ours === step.hash) {
        this._dcSet(priKey, ids);
        out.primaryOk = true;
        _whaDbg('[DBG] DEV_HASH verified for ' + priKey + ' ids=[' + ids.join(',') +
          '] hash=' + ours);
      } else {
        this._dcDel([priKey]);
        out.primaryOk = false;
        _whaDbg('[DBG] DEV_HASH mismatch for ' + priKey + ' ours=' + ours +
          ' server=' + step.hash + ' — dropping cache');
      }

      // The LID half of the same change, checked on its own. The server hashes
      // the two lists separately and one going wrong does not cost the other.
      if (!haveLid || step.lidDeviceId === null || !step.lidHash) continue;

      if (step.tag === 'add') lid.add(step.lidDeviceId);
      else                    lid.delete(step.lidDeviceId);

      const lidIds  = [...lid].sort((a, b) => a - b);
      const lidOurs = this._phashOfDevices(opts.lidUser, lidIds, 'lid');
      if (lidOurs && lidOurs === step.lidHash) {
        this._dcSet(opts.lidKey, lidIds);
        out.lidOk = true;
        _whaDbg('[DBG] DEV_HASH verified for ' + opts.lidKey + ' ids=[' +
          lidIds.join(',') + '] hash=' + lidOurs);
      } else {
        this._dcDel([opts.lidKey]);
        out.lidOk = false;
        _whaDbg('[DBG] DEV_HASH mismatch for ' + opts.lidKey + ' ours=' + lidOurs +
          ' server=' + step.lidHash + ' — dropping cache');
      }
    }

    return out;
  }

  // The participant hash of one user's device ids, or null when it cannot be
  // computed. Same function the group fan-out and the server both use, which is
  // the whole reason the comparison above means anything.
  _phashOfDevices(user, deviceIds, server) {
    try {
      // Lazily required: MessageSender requires this file, so taking it at the
      // top would close the cycle before either module finishes loading.
      const { computePhash } = require('./messages/MessageSender');
      return computePhash(deviceIds.map(d => makeDeviceJid(user, d, server)));
    } catch (_) {
      return null;
    }
  }

  clearCache(phones) {
    if (!phones || phones.length === 0) {
      this._dcFlush();
    } else {
      this._dcDel(phones);
    }
  }

  // ─── Build participants node ───────────────────────────────────────────────
  static buildParticipantsNode(encryptedList, mediaSubtype, decryptFail, extraEncAttrs) {
    const toNodes = encryptedList.map(({ jid, type, ciphertext }) => {
      const encAttrs = { type, v: '2' };
      if (mediaSubtype) encAttrs.mediatype = mediaSubtype;
      // Extra attributes a message kind needs on every <enc> (native_flow_name).
      if (extraEncAttrs) Object.assign(encAttrs, extraEncAttrs);
      // What the recipient shows if this payload will not decrypt — see
      // resolveDecryptFail() in MessageSender.
      if (decryptFail) encAttrs['decrypt-fail'] = decryptFail;
      // Always encode the jid as a binary JID object (JID_PAIR / AD_JID) so the
      // server can route the per-device enc payload to the correct Signal session.
      // Raw UTF-8 strings are silently dropped for @lid recipients.
      const jidAttr = jidStrToObj(jid);
      return new BinaryNode('to', { jid: jidAttr },
        [new BinaryNode('enc', encAttrs, ciphertext)]
      );
    });
    return new BinaryNode('participants', {}, toNodes);
  }
}

module.exports = { DeviceManager, makeDeviceJid, stripUser, phoneFromJid, parseBundleFromUserNode, jidStrToObj };
