'use strict';

// A stand-in for WhalibmobClient, so cli.js can be driven end to end with no
// network:

if (process.env.WA_FAKE_CLIENT) install(process.env.WA_FAKE_CLIENT);

function install(file) {
  const fs = require('node:fs');
  const path = require('node:path');
  const { EventEmitter } = require('node:events');
  const lib = require(path.join(__dirname, '..', '..', 'lib', 'Client'));
  const scenario = JSON.parse(fs.readFileSync(file, 'utf8'));

  process.stderr.write = process.stdout.write.bind(process.stdout);

  // Buffers (a parsed proof) are logged as base64.
  const replacer = (key, value) =>
    (value && value.type === 'Buffer' && Array.isArray(value.data) ? Buffer.from(value.data).toString('base64') : value);
  const log = (method, args) => fs.appendFileSync(scenario.log, JSON.stringify({ method, args }, replacer) + '\n');

  let invitations = [];

  function answer(client, method, args) {
    log(method, args);
    const list = (scenario.answers || {})[method];
    if (!list || !list.length) throw new Error('fake client: no answer for ' + method);
    const next = list.length > 1 ? list.shift() : list[0];
    for (const [event, payload] of next.emit || []) client.emit(event, payload);
    if (next.error) throw Object.assign(new Error(next.error.message || next.error.code), next.error);
    return next.result;
  }

  class FakeClient extends EventEmitter {
    constructor(opts) {
      super();
      log('constructor', [opts]);
      this.connected = false;
      this._mode = null;
      this._store = null;
    }

    get store() { return this._store; }

    _open(mode, phone) {
      this._mode = mode;
      this._store = { phoneNumber: phone, name: 'Owner' };
      this.connected = true;
      setImmediate(() => {
        this.emit('connected');
        const now = Date.now();
        invitations = (scenario.invitations || []).map(i => ({ id: i.id, expiresAt: now + i.expiresIn, companion: i.companion }));
        for (const invitation of invitations) this.emit('primary_link_invitation', invitation);
        for (const [event, payload] of scenario.onConnect || []) this.emit(event, payload);
      });
    }

    async init(phone) { log('init', [phone]); this._open('mobile', phone); }
    async connectWeb(phone) { log('connectWeb', [phone]); this._open('web', phone); }
    disconnect() { log('disconnect', []); this.connected = false; }

    async logout() { const r = answer(this, 'logout', []); this.connected = false; this.emit('disconnected'); return r; }
    async sendReaction(...args) { return answer(this, 'sendReaction', args); }
    async deleteMessage(...args) { return answer(this, 'deleteMessage', args); }
    async sendContact(...args) { return answer(this, 'sendContact', args); }
    getPrimaryLinkInvitations() { log('getPrimaryLinkInvitations', []); return invitations; }
    async getPrimaryLinkReadiness() { return answer(this, 'getPrimaryLinkReadiness', []); }
    async approveCompanionCode(code, options) { return answer(this, 'approveCompanionCode', [code, options]); }
    async approveCompanionQr(payload, options) { return answer(this, 'approveCompanionQr', [payload, options]); }
    async bootstrapPrimaryCompanion(options) { return answer(this, 'bootstrapPrimaryCompanion', [options]); }
    async getPrimaryLinkStatus() { return answer(this, 'getPrimaryLinkStatus', []); }
    async retireAbsentPrimaryLink(options) { return answer(this, 'retireAbsentPrimaryLink', [options]); }
    async reconcilePrimaryLink(proof, options) { return answer(this, 'reconcilePrimaryLink', [proof, options]); }
    getPrimaryLinkLockHolder() { return answer(this, 'getPrimaryLinkLockHolder', []); }
    unlockPrimaryLink(options) { return answer(this, 'unlockPrimaryLink', [options]); }
  }

  lib.WhalibmobClient = FakeClient;
  if (scenario.storeOpenError) {
    const { PrimaryMessageStore } = require(path.join(__dirname, '..', '..', 'lib', 'primary', 'MessageStore'));
    PrimaryMessageStore.open = () => { throw Object.assign(new Error(scenario.storeOpenError), { code: scenario.storeOpenError }); };
  }
  if (scenario.verify) {
    lib.verifyCode = async (store, code) => { log('verifyCode', [code]); return scenario.verify; };
  }
}
