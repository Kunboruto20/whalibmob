"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// ts/index.cjs.ts
var index_cjs_exports = {};
__export(index_cjs_exports, {
  AppStateBatch: () => AppStateBatch,
  ExpandedAppStateKeys: () => ExpandedAppStateKeys,
  GroupCipher: () => GroupCipher,
  GroupSessionBuilder: () => GroupSessionBuilder,
  InternalBinaryNode: () => InternalBinaryNode,
  LTHashAntiTampering: () => LTHashAntiTampering,
  LTHashState: () => LTHashState,
  MessageSecretDecryptResult: () => MessageSecretDecryptResult,
  NoiseSession: () => NoiseSession,
  ProtocolAddress: () => ProtocolAddress,
  SenderKeyDistributionMessage: () => SenderKeyDistributionMessage,
  SenderKeyName: () => SenderKeyName,
  SenderKeyRecord: () => SenderKeyRecord,
  SessionRecord: () => SessionRecord,
  __wasmSimdActive: () => __wasmSimdActive,
  _serializeIdentityKeyPair: () => _serializeIdentityKeyPair,
  calculateAgreement: () => calculateAgreement,
  calculateSignature: () => calculateSignature,
  decodeNode: () => decodeNode,
  decryptAddon: () => decryptAddon,
  decryptAddonWithCandidates: () => decryptAddonWithCandidates,
  decryptBotMessage: () => decryptBotMessage,
  decryptBotMessageWithCandidates: () => decryptBotMessageWithCandidates,
  decryptPreKeyWithSnapshot: () => decryptPreKeyWithSnapshot,
  decryptWhisperWithSnapshot: () => decryptWhisperWithSnapshot,
  deriveAddonKey: () => deriveAddonKey,
  deriveBotMessageKey: () => deriveBotMessageKey,
  deriveBotMessageSecret: () => deriveBotMessageSecret,
  encodeNode: () => encodeNode,
  encryptAddon: () => encryptAddon,
  encryptBotMessage: () => encryptBotMessage,
  encryptWithSnapshot: () => encryptWithSnapshot,
  expandAppStateKeys: () => expandAppStateKeys,
  generateContentMac: () => generateContentMac,
  generateIdentityKeyPair: () => generateIdentityKeyPair,
  generateIndexMac: () => generateIndexMac,
  generateKeyPair: () => generateKeyPair,
  generatePatchMac: () => generatePatchMac,
  generatePreKey: () => generatePreKey,
  generateRegistrationId: () => generateRegistrationId,
  generateSignedPreKey: () => generateSignedPreKey,
  generateSnapshotMac: () => generateSnapshotMac,
  getEnabledFeatures: () => getEnabledFeatures,
  getPublicFromPrivateKey: () => getPublicFromPrivateKey,
  getWAConnHeader: () => getWAConnHeader,
  hasLogger: () => hasLogger,
  hkdf: () => hkdf,
  importLegacySessionRecordV1: () => importLegacySessionRecordV1,
  initSync: () => initSync,
  logMessage: () => logMessage,
  md5: () => md5,
  processAppStatePatch: () => processAppStatePatch,
  processAppStateSnapshot: () => processAppStateSnapshot,
  processBundleWithSnapshot: () => processBundleWithSnapshot,
  projectLegacySenderKeyRecordV1: () => projectLegacySenderKeyRecordV1,
  projectLegacySessionRecordV1: () => projectLegacySessionRecordV1,
  readSessionSkippedKeyLimit: () => readSessionSkippedKeyLimit,
  setLogger: () => setLogger,
  updateLogger: () => updateLogger,
  verifySignature: () => verifySignature
});
module.exports = __toCommonJS(index_cjs_exports);
var import_node_path = require("node:path");

// ts/wasm-runtime.ts
var import_node_fs = require("node:fs");

// pkg/baileys_core.js
var import_node_crypto = require("node:crypto");
var AppStateBatch = class _AppStateBatch {
  static __wrap(ptr) {
    const obj = Object.create(_AppStateBatch.prototype);
    obj.__wbg_ptr = ptr;
    AppStateBatchFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    AppStateBatchFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_appstatebatch_free(ptr, 0);
  }
  /**
   * @returns {Uint8Array[]}
   */
  actions() {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.appstatebatch_actions(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      var r3 = getDataViewMemory0().getInt32(retptr + 4 * 3, true);
      if (r3) {
        throw takeObject(r2);
      }
      var v1 = getArrayJsValueFromWasm0(r0, r1).slice();
      wasm.__wbindgen_export5(r0, r1 * 4, 4);
      return v1;
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {Map<any, any>}
   */
  addedMacs() {
    const ret = wasm.appstatebatch_addedMacs(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @returns {Uint8Array}
   */
  get hash() {
    const ret = wasm.appstatebatch_hash(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @returns {Uint8Array[]}
   */
  removedMacs() {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.appstatebatch_removedMacs(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var v1 = getArrayJsValueFromWasm0(r0, r1).slice();
      wasm.__wbindgen_export5(r0, r1 * 4, 4);
      return v1;
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {bigint}
   */
  get version() {
    const ret = wasm.appstatebatch_version(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
};
if (Symbol.dispose) AppStateBatch.prototype[Symbol.dispose] = AppStateBatch.prototype.free;
var ExpandedAppStateKeys = class _ExpandedAppStateKeys {
  static __wrap(ptr) {
    const obj = Object.create(_ExpandedAppStateKeys.prototype);
    obj.__wbg_ptr = ptr;
    ExpandedAppStateKeysFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    ExpandedAppStateKeysFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_expandedappstatekeys_free(ptr, 0);
  }
  /**
   * @returns {Uint8Array}
   */
  get indexKey() {
    const ret = wasm.expandedappstatekeys_indexKey(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @returns {Uint8Array}
   */
  get patchMacKey() {
    const ret = wasm.expandedappstatekeys_patchMacKey(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @returns {Uint8Array}
   */
  get snapshotMacKey() {
    const ret = wasm.expandedappstatekeys_snapshotMacKey(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @returns {Uint8Array}
   */
  get valueEncryptionKey() {
    const ret = wasm.expandedappstatekeys_valueEncryptionKey(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @returns {Uint8Array}
   */
  get valueMacKey() {
    const ret = wasm.expandedappstatekeys_valueMacKey(this.__wbg_ptr);
    return takeObject(ret);
  }
};
if (Symbol.dispose) ExpandedAppStateKeys.prototype[Symbol.dispose] = ExpandedAppStateKeys.prototype.free;
var GroupCipher = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    GroupCipherFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_groupcipher_free(ptr, 0);
  }
  /**
   * @param {Uint8Array} ciphertext
   * @returns {Promise<Uint8Array>}
   */
  decrypt(ciphertext) {
    const ptr0 = passArray8ToWasm0(ciphertext, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.groupcipher_decrypt(this.__wbg_ptr, ptr0, len0);
    return takeObject(ret);
  }
  /**
   * @param {Uint8Array} plaintext
   * @returns {Promise<Uint8Array>}
   */
  encrypt(plaintext) {
    const ptr0 = passArray8ToWasm0(plaintext, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.groupcipher_encrypt(this.__wbg_ptr, ptr0, len0);
    return takeObject(ret);
  }
  /**
   * @param {SignalStorage} storage
   * @param {string} group_id
   * @param {ProtocolAddress} sender
   */
  constructor(storage, group_id, sender) {
    const ptr0 = passStringToWasm0(group_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len0 = WASM_VECTOR_LEN;
    _assertClass(sender, ProtocolAddress);
    const ret = wasm.groupcipher_new(addHeapObject(storage), ptr0, len0, sender.__wbg_ptr);
    this.__wbg_ptr = ret;
    GroupCipherFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
};
if (Symbol.dispose) GroupCipher.prototype[Symbol.dispose] = GroupCipher.prototype.free;
var GroupSessionBuilder = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    GroupSessionBuilderFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_groupsessionbuilder_free(ptr, 0);
  }
  /**
   * @param {SenderKeyName} sender_key_name
   * @returns {Promise<SenderKeyDistributionMessage>}
   */
  create(sender_key_name) {
    _assertClass(sender_key_name, SenderKeyName);
    const ret = wasm.groupsessionbuilder_create(this.__wbg_ptr, sender_key_name.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @param {SignalStorage} storage
   */
  constructor(storage) {
    const ret = wasm.groupsessionbuilder_new(addHeapObject(storage));
    this.__wbg_ptr = ret;
    GroupSessionBuilderFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * @param {SenderKeyName} sender_key_name
   * @param {SenderKeyDistributionMessage} skdm
   * @returns {Promise<void>}
   */
  process(sender_key_name, skdm) {
    _assertClass(sender_key_name, SenderKeyName);
    _assertClass(skdm, SenderKeyDistributionMessage);
    const ret = wasm.groupsessionbuilder_process(this.__wbg_ptr, sender_key_name.__wbg_ptr, skdm.__wbg_ptr);
    return takeObject(ret);
  }
};
if (Symbol.dispose) GroupSessionBuilder.prototype[Symbol.dispose] = GroupSessionBuilder.prototype.free;
var InternalBinaryNode = class _InternalBinaryNode {
  static __wrap(ptr) {
    const obj = Object.create(_InternalBinaryNode.prototype);
    obj.__wbg_ptr = ptr;
    InternalBinaryNodeFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    InternalBinaryNodeFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_internalbinarynode_free(ptr, 0);
  }
  /**
   * @returns {{ [key: string]: string }}
   */
  get attrs() {
    const ret = wasm.internalbinarynode_attrs(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @returns {BinaryNode[] | string | Uint8Array | undefined}
   */
  get content() {
    const ret = wasm.internalbinarynode_content(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @param {{ [key: string]: string }} new_attrs
   */
  set attrs(new_attrs) {
    wasm.internalbinarynode_set_attrs(this.__wbg_ptr, addHeapObject(new_attrs));
  }
  /**
   * @param {BinaryNode[] | string | Uint8Array} new_content
   */
  set content(new_content) {
    wasm.internalbinarynode_set_content(this.__wbg_ptr, addHeapObject(new_content));
  }
  /**
   * @returns {string}
   */
  get tag() {
    let deferred1_0;
    let deferred1_1;
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.internalbinarynode_tag(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      deferred1_0 = r0;
      deferred1_1 = r1;
      return getStringFromWasm0(r0, r1);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
      wasm.__wbindgen_export5(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * @returns {any}
   */
  toJSON() {
    const ret = wasm.internalbinarynode_toJSON(this.__wbg_ptr);
    return takeObject(ret);
  }
};
if (Symbol.dispose) InternalBinaryNode.prototype[Symbol.dispose] = InternalBinaryNode.prototype.free;
var LTHashAntiTampering = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    LTHashAntiTamperingFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_lthashantitampering_free(ptr, 0);
  }
  constructor() {
    const ret = wasm.lthashantitampering_new();
    this.__wbg_ptr = ret;
    LTHashAntiTamperingFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * @param {Uint8Array} base
   * @param {Uint8Array[]} subtract
   * @param {Uint8Array[]} add
   * @returns {Uint8Array}
   */
  subtractThenAdd(base, subtract, add) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(base, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      const ptr1 = passArrayJsValueToWasm0(subtract, wasm.__wbindgen_export);
      const len1 = WASM_VECTOR_LEN;
      const ptr2 = passArrayJsValueToWasm0(add, wasm.__wbindgen_export);
      const len2 = WASM_VECTOR_LEN;
      wasm.lthashantitampering_subtractThenAdd(retptr, this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
};
if (Symbol.dispose) LTHashAntiTampering.prototype[Symbol.dispose] = LTHashAntiTampering.prototype.free;
var LTHashState = class _LTHashState {
  static __wrap(ptr) {
    const obj = Object.create(_LTHashState.prototype);
    obj.__wbg_ptr = ptr;
    LTHashStateFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    LTHashStateFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_lthashstate_free(ptr, 0);
  }
  /**
   * @returns {LTHashState}
   */
  clone() {
    const ret = wasm.lthashstate_clone(this.__wbg_ptr);
    return _LTHashState.__wrap(ret);
  }
  /**
   * @param {string} index_mac_base64
   * @returns {boolean}
   */
  deleteValueMac(index_mac_base64) {
    const ptr0 = passStringToWasm0(index_mac_base64, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.lthashstate_deleteValueMac(this.__wbg_ptr, ptr0, len0);
    return ret !== 0;
  }
  /**
   * @param {string} index_mac_base64
   * @returns {Uint8Array | undefined}
   */
  getValueMac(index_mac_base64) {
    const ptr0 = passStringToWasm0(index_mac_base64, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.lthashstate_getValueMac(this.__wbg_ptr, ptr0, len0);
    return takeObject(ret);
  }
  /**
   * @param {string} index_mac_base64
   * @returns {boolean}
   */
  hasValueMac(index_mac_base64) {
    const ptr0 = passStringToWasm0(index_mac_base64, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.lthashstate_hasValueMac(this.__wbg_ptr, ptr0, len0);
    return ret !== 0;
  }
  /**
   * @returns {Uint8Array}
   */
  get hash() {
    const ret = wasm.lthashstate_hash(this.__wbg_ptr);
    return takeObject(ret);
  }
  constructor() {
    const ret = wasm.lthashstate_new();
    this.__wbg_ptr = ret;
    LTHashStateFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * @param {string} index_mac_base64
   * @param {Uint8Array} value_mac
   */
  setValueMac(index_mac_base64, value_mac) {
    const ptr0 = passStringToWasm0(index_mac_base64, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(value_mac, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    wasm.lthashstate_setValueMac(this.__wbg_ptr, ptr0, len0, ptr1, len1);
  }
  /**
   * @param {Uint8Array} hash
   */
  set hash(hash) {
    const ptr0 = passArray8ToWasm0(hash, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.lthashstate_set_hash(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * @param {bigint} version
   */
  set version(version) {
    wasm.lthashstate_set_version(this.__wbg_ptr, version);
  }
  /**
   * @returns {bigint}
   */
  get version() {
    const ret = wasm.lthashstate_version(this.__wbg_ptr);
    return BigInt.asUintN(64, ret);
  }
};
if (Symbol.dispose) LTHashState.prototype[Symbol.dispose] = LTHashState.prototype.free;
var MessageSecretDecryptResult = class _MessageSecretDecryptResult {
  static __wrap(ptr) {
    const obj = Object.create(_MessageSecretDecryptResult.prototype);
    obj.__wbg_ptr = ptr;
    MessageSecretDecryptResultFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    MessageSecretDecryptResultFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_messagesecretdecryptresult_free(ptr, 0);
  }
  /**
   * @returns {number}
   */
  get index() {
    const ret = wasm.messagesecretdecryptresult_index(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * @returns {Uint8Array}
   */
  get plaintext() {
    const ret = wasm.messagesecretdecryptresult_plaintext(this.__wbg_ptr);
    return takeObject(ret);
  }
};
if (Symbol.dispose) MessageSecretDecryptResult.prototype[Symbol.dispose] = MessageSecretDecryptResult.prototype.free;
var NoiseSession = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    NoiseSessionFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_noisesession_free(ptr, 0);
  }
  /**
   * Updates the session hash with the given data (no-op after handshake).
   * @param {Uint8Array} data
   */
  authenticate(data) {
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.noisesession_authenticate(this.__wbg_ptr, ptr0, len0);
  }
  /**
   * @returns {number}
   */
  get bufferedBytes() {
    const ret = wasm.noisesession_bufferedBytes(this.__wbg_ptr);
    return ret >>> 0;
  }
  clearBuffer() {
    wasm.noisesession_clearBuffer(this.__wbg_ptr);
  }
  /**
   * @param {Uint8Array} new_data
   * @returns {Array<any>}
   */
  decodeFrame(new_data) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(new_data, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      wasm.noisesession_decodeFrame(retptr, this.__wbg_ptr, ptr0, len0);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @param {Uint8Array} ciphertext
   * @returns {Uint8Array}
   */
  decrypt(ciphertext) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(ciphertext, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      wasm.noisesession_decrypt(retptr, this.__wbg_ptr, ptr0, len0);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @param {EncodingNode} node
   * @returns {Uint8Array}
   */
  encodeFrame(node) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.noisesession_encodeFrame(retptr, this.__wbg_ptr, addHeapObject(node));
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @param {Uint8Array} data
   * @returns {Uint8Array}
   */
  encodeFrameRaw(data) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      wasm.noisesession_encodeFrameRaw(retptr, this.__wbg_ptr, ptr0, len0);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @param {Uint8Array} plaintext
   * @returns {Uint8Array}
   */
  encrypt(plaintext) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(plaintext, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      wasm.noisesession_encrypt(retptr, this.__wbg_ptr, ptr0, len0);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @param {Uint8Array} data
   */
  feedFrames(data) {
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.noisesession_feedFrames(this.__wbg_ptr, ptr0, len0);
  }
  finishInit() {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.noisesession_finishInit(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      if (r1) {
        throw takeObject(r0);
      }
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {Uint8Array}
   */
  getHash() {
    const ret = wasm.noisesession_getHash(this.__wbg_ptr);
    return takeObject(ret);
  }
  /**
   * @returns {boolean}
   */
  get isFinished() {
    const ret = wasm.noisesession_isFinished(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * @param {Uint8Array} data
   */
  mixIntoKey(data) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      wasm.noisesession_mixIntoKey(retptr, this.__wbg_ptr, ptr0, len0);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      if (r1) {
        throw takeObject(r0);
      }
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @param {Uint8Array} public_key
   * @param {Uint8Array} noise_header
   * @param {Uint8Array | null} [routing_info]
   */
  constructor(public_key, noise_header, routing_info) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(public_key, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      const ptr1 = passArray8ToWasm0(noise_header, wasm.__wbindgen_export);
      const len1 = WASM_VECTOR_LEN;
      var ptr2 = isLikeNone(routing_info) ? 0 : passArray8ToWasm0(routing_info, wasm.__wbindgen_export);
      var len2 = WASM_VECTOR_LEN;
      wasm.noisesession_new(retptr, ptr0, len0, ptr1, len1, ptr2, len2);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      this.__wbg_ptr = r0;
      NoiseSessionFinalization.register(this, this.__wbg_ptr, this);
      return this;
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {Uint8Array | undefined}
   */
  nextFrameRaw() {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.noisesession_nextFrameRaw(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @param {Uint8Array} noise_public_key
   * @param {Uint8Array} noise_private_key
   * @param {Uint8Array} server_ephemeral
   * @returns {Uint8Array}
   */
  processHandshakeFinish(noise_public_key, noise_private_key, server_ephemeral) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(noise_public_key, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      const ptr1 = passArray8ToWasm0(noise_private_key, wasm.__wbindgen_export);
      const len1 = WASM_VECTOR_LEN;
      const ptr2 = passArray8ToWasm0(server_ephemeral, wasm.__wbindgen_export);
      const len2 = WASM_VECTOR_LEN;
      wasm.noisesession_processHandshakeFinish(retptr, this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @param {Uint8Array} server_ephemeral
   * @param {Uint8Array} server_static_encrypted
   * @param {Uint8Array} server_payload_encrypted
   * @param {Uint8Array} private_key
   * @returns {Uint8Array}
   */
  processHandshakeInit(server_ephemeral, server_static_encrypted, server_payload_encrypted, private_key) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(server_ephemeral, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      const ptr1 = passArray8ToWasm0(server_static_encrypted, wasm.__wbindgen_export);
      const len1 = WASM_VECTOR_LEN;
      const ptr2 = passArray8ToWasm0(server_payload_encrypted, wasm.__wbindgen_export);
      const len2 = WASM_VECTOR_LEN;
      const ptr3 = passArray8ToWasm0(private_key, wasm.__wbindgen_export);
      const len3 = WASM_VECTOR_LEN;
      wasm.noisesession_processHandshakeInit(retptr, this.__wbg_ptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
};
if (Symbol.dispose) NoiseSession.prototype[Symbol.dispose] = NoiseSession.prototype.free;
var ProtocolAddress = class _ProtocolAddress {
  static __wrap(ptr) {
    const obj = Object.create(_ProtocolAddress.prototype);
    obj.__wbg_ptr = ptr;
    ProtocolAddressFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    ProtocolAddressFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_protocoladdress_free(ptr, 0);
  }
  /**
   * @returns {number}
   */
  get deviceId() {
    const ret = wasm.protocoladdress_deviceId(this.__wbg_ptr);
    return ret >>> 0;
  }
  /**
   * @param {string} encoded
   * @returns {ProtocolAddress}
   */
  static from(encoded) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.protocoladdress_from(retptr, addHeapObject(encoded));
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return _ProtocolAddress.__wrap(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {string}
   */
  get id() {
    let deferred1_0;
    let deferred1_1;
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.protocoladdress_id(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      deferred1_0 = r0;
      deferred1_1 = r1;
      return getStringFromWasm0(r0, r1);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
      wasm.__wbindgen_export5(deferred1_0, deferred1_1, 1);
    }
  }
  /**
   * @param {ProtocolAddress} other
   * @returns {boolean}
   */
  is(other) {
    _assertClass(other, _ProtocolAddress);
    const ret = wasm.protocoladdress_is(this.__wbg_ptr, other.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * @param {string} id
   * @param {number} device_id
   */
  constructor(id, device_id) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.protocoladdress_new(retptr, addHeapObject(id), addHeapObject(device_id));
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      this.__wbg_ptr = r0;
      ProtocolAddressFinalization.register(this, this.__wbg_ptr, this);
      return this;
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {string}
   */
  toString() {
    let deferred1_0;
    let deferred1_1;
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.protocoladdress_toString(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      deferred1_0 = r0;
      deferred1_1 = r1;
      return getStringFromWasm0(r0, r1);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
      wasm.__wbindgen_export5(deferred1_0, deferred1_1, 1);
    }
  }
};
if (Symbol.dispose) ProtocolAddress.prototype[Symbol.dispose] = ProtocolAddress.prototype.free;
var SenderKeyDistributionMessage = class _SenderKeyDistributionMessage {
  static __wrap(ptr) {
    const obj = Object.create(_SenderKeyDistributionMessage.prototype);
    obj.__wbg_ptr = ptr;
    SenderKeyDistributionMessageFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    SenderKeyDistributionMessageFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_senderkeydistributionmessage_free(ptr, 0);
  }
  /**
   * @param {Uint8Array} serialized
   * @returns {SenderKeyDistributionMessage}
   */
  static deserialize(serialized) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(serialized, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      wasm.senderkeydistributionmessage_deserialize(retptr, ptr0, len0);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return _SenderKeyDistributionMessage.__wrap(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {Uint8Array}
   */
  serialize() {
    const ret = wasm.senderkeydistributionmessage_serialize(this.__wbg_ptr);
    return takeObject(ret);
  }
};
if (Symbol.dispose) SenderKeyDistributionMessage.prototype[Symbol.dispose] = SenderKeyDistributionMessage.prototype.free;
var SenderKeyName = class {
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    SenderKeyNameFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_senderkeyname_free(ptr, 0);
  }
  /**
   * @param {string} group_id
   * @param {ProtocolAddress} sender
   */
  constructor(group_id, sender) {
    const ptr0 = passStringToWasm0(group_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len0 = WASM_VECTOR_LEN;
    _assertClass(sender, ProtocolAddress);
    const ret = wasm.senderkeyname_new(ptr0, len0, sender.__wbg_ptr);
    this.__wbg_ptr = ret;
    SenderKeyNameFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * @returns {string}
   */
  toString() {
    let deferred1_0;
    let deferred1_1;
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.senderkeyname_toString(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      deferred1_0 = r0;
      deferred1_1 = r1;
      return getStringFromWasm0(r0, r1);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
      wasm.__wbindgen_export5(deferred1_0, deferred1_1, 1);
    }
  }
};
if (Symbol.dispose) SenderKeyName.prototype[Symbol.dispose] = SenderKeyName.prototype.free;
var SenderKeyRecord = class _SenderKeyRecord {
  static __wrap(ptr) {
    const obj = Object.create(_SenderKeyRecord.prototype);
    obj.__wbg_ptr = ptr;
    SenderKeyRecordFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    SenderKeyRecordFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_senderkeyrecord_free(ptr, 0);
  }
  /**
   * @param {Uint8Array} serialized
   * @returns {SenderKeyRecord}
   */
  static deserialize(serialized) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      const ptr0 = passArray8ToWasm0(serialized, wasm.__wbindgen_export);
      const len0 = WASM_VECTOR_LEN;
      wasm.senderkeyrecord_deserialize(retptr, ptr0, len0);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return _SenderKeyRecord.__wrap(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {boolean}
   */
  isEmpty() {
    const ret = wasm.senderkeyrecord_isEmpty(this.__wbg_ptr);
    return ret !== 0;
  }
  constructor() {
    const ret = wasm.senderkeyrecord_new();
    this.__wbg_ptr = ret;
    SenderKeyRecordFinalization.register(this, this.__wbg_ptr, this);
    return this;
  }
  /**
   * @returns {Uint8Array}
   */
  serialize() {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.senderkeyrecord_serialize(retptr, this.__wbg_ptr);
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return takeObject(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
};
if (Symbol.dispose) SenderKeyRecord.prototype[Symbol.dispose] = SenderKeyRecord.prototype.free;
var SessionRecord = class _SessionRecord {
  static __wrap(ptr) {
    const obj = Object.create(_SessionRecord.prototype);
    obj.__wbg_ptr = ptr;
    SessionRecordFinalization.register(obj, obj.__wbg_ptr, obj);
    return obj;
  }
  __destroy_into_raw() {
    const ptr = this.__wbg_ptr;
    this.__wbg_ptr = 0;
    SessionRecordFinalization.unregister(this);
    return ptr;
  }
  free() {
    const ptr = this.__destroy_into_raw();
    wasm.__wbg_sessionrecord_free(ptr, 0);
  }
  /**
   * @param {any} val
   * @returns {SessionRecord}
   */
  static deserialize(val) {
    try {
      const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
      wasm.sessionrecord_deserialize(retptr, addHeapObject(val));
      var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
      var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
      var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
      if (r2) {
        throw takeObject(r1);
      }
      return _SessionRecord.__wrap(r0);
    } finally {
      wasm.__wbindgen_add_to_stack_pointer(16);
    }
  }
  /**
   * @returns {boolean}
   */
  haveOpenSession() {
    const ret = wasm.sessionrecord_haveOpenSession(this.__wbg_ptr);
    return ret !== 0;
  }
  /**
   * @returns {Uint8Array}
   */
  serialize() {
    const ret = wasm.sessionrecord_serialize(this.__wbg_ptr);
    return takeObject(ret);
  }
};
if (Symbol.dispose) SessionRecord.prototype[Symbol.dispose] = SessionRecord.prototype.free;
function _serializeIdentityKeyPair(key_pair) {
  const ret = wasm._serializeIdentityKeyPair(addHeapObject(key_pair));
  return takeObject(ret);
}
function calculateAgreement(public_key_bytes, private_key_bytes) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(public_key_bytes, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(private_key_bytes, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    wasm.calculateAgreement(retptr, ptr0, len0, ptr1, len1);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function calculateSignature(private_key_bytes, message) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(private_key_bytes, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(message, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    wasm.calculateSignature(retptr, ptr0, len0, ptr1, len1);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function decodeNode(data) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.decodeNode(retptr, ptr0, len0);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return InternalBinaryNode.__wrap(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function decryptAddon(enc_payload, iv, message_secret, stanza_id, original_sender, addon_sender, use_case) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(enc_payload, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(iv, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passStringToWasm0(stanza_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len3 = WASM_VECTOR_LEN;
    const ptr4 = passStringToWasm0(original_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len4 = WASM_VECTOR_LEN;
    const ptr5 = passStringToWasm0(addon_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len5 = WASM_VECTOR_LEN;
    const ptr6 = passStringToWasm0(use_case, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len6 = WASM_VECTOR_LEN;
    wasm.decryptAddon(retptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function decryptAddonWithCandidates(enc_payload, iv, message_secret, stanza_id, use_case, original_senders, addon_senders) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(enc_payload, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(iv, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passStringToWasm0(stanza_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len3 = WASM_VECTOR_LEN;
    const ptr4 = passStringToWasm0(use_case, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len4 = WASM_VECTOR_LEN;
    const ptr5 = passArrayJsValueToWasm0(original_senders, wasm.__wbindgen_export);
    const len5 = WASM_VECTOR_LEN;
    const ptr6 = passArrayJsValueToWasm0(addon_senders, wasm.__wbindgen_export);
    const len6 = WASM_VECTOR_LEN;
    wasm.decryptAddonWithCandidates(retptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return MessageSecretDecryptResult.__wrap(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function decryptBotMessage(enc_payload, iv, message_secret, msg_id, target_sender, bot_jid) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(enc_payload, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(iv, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passStringToWasm0(msg_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len3 = WASM_VECTOR_LEN;
    const ptr4 = passStringToWasm0(target_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len4 = WASM_VECTOR_LEN;
    const ptr5 = passStringToWasm0(bot_jid, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len5 = WASM_VECTOR_LEN;
    wasm.decryptBotMessage(retptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function decryptBotMessageWithCandidates(enc_payload, iv, message_secret, msg_ids, target_senders, bot_jids) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(enc_payload, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(iv, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passArrayJsValueToWasm0(msg_ids, wasm.__wbindgen_export);
    const len3 = WASM_VECTOR_LEN;
    const ptr4 = passArrayJsValueToWasm0(target_senders, wasm.__wbindgen_export);
    const len4 = WASM_VECTOR_LEN;
    const ptr5 = passArrayJsValueToWasm0(bot_jids, wasm.__wbindgen_export);
    const len5 = WASM_VECTOR_LEN;
    wasm.decryptBotMessageWithCandidates(retptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return MessageSecretDecryptResult.__wrap(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function decryptPreKeyWithSnapshot(snapshot, address, ciphertext) {
  _assertClass(address, ProtocolAddress);
  const ptr0 = passArray8ToWasm0(ciphertext, wasm.__wbindgen_export);
  const len0 = WASM_VECTOR_LEN;
  const ret = wasm.decryptPreKeyWithSnapshot(addHeapObject(snapshot), address.__wbg_ptr, ptr0, len0);
  return takeObject(ret);
}
function decryptWhisperWithSnapshot(snapshot, address, ciphertext) {
  _assertClass(address, ProtocolAddress);
  const ptr0 = passArray8ToWasm0(ciphertext, wasm.__wbindgen_export);
  const len0 = WASM_VECTOR_LEN;
  const ret = wasm.decryptWhisperWithSnapshot(addHeapObject(snapshot), address.__wbg_ptr, ptr0, len0);
  return takeObject(ret);
}
function deriveAddonKey(message_secret, stanza_id, original_sender, addon_sender, use_case) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(stanza_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passStringToWasm0(original_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passStringToWasm0(addon_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len3 = WASM_VECTOR_LEN;
    const ptr4 = passStringToWasm0(use_case, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len4 = WASM_VECTOR_LEN;
    wasm.deriveAddonKey(retptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function deriveBotMessageKey(message_secret, msg_id, target_sender, bot_jid) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(msg_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passStringToWasm0(target_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passStringToWasm0(bot_jid, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len3 = WASM_VECTOR_LEN;
    wasm.deriveBotMessageKey(retptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function deriveBotMessageSecret(message_secret) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.deriveBotMessageSecret(retptr, ptr0, len0);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function encodeNode(node_val) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    wasm.encodeNode(retptr, addHeapObject(node_val));
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function encryptAddon(plaintext, message_secret, iv, stanza_id, original_sender, addon_sender, use_case) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(plaintext, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(iv, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passStringToWasm0(stanza_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len3 = WASM_VECTOR_LEN;
    const ptr4 = passStringToWasm0(original_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len4 = WASM_VECTOR_LEN;
    const ptr5 = passStringToWasm0(addon_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len5 = WASM_VECTOR_LEN;
    const ptr6 = passStringToWasm0(use_case, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len6 = WASM_VECTOR_LEN;
    wasm.encryptAddon(retptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5, ptr6, len6);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function encryptBotMessage(plaintext, message_secret, iv, msg_id, target_sender, bot_jid) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(plaintext, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(message_secret, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(iv, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passStringToWasm0(msg_id, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len3 = WASM_VECTOR_LEN;
    const ptr4 = passStringToWasm0(target_sender, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len4 = WASM_VECTOR_LEN;
    const ptr5 = passStringToWasm0(bot_jid, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len5 = WASM_VECTOR_LEN;
    wasm.encryptBotMessage(retptr, ptr0, len0, ptr1, len1, ptr2, len2, ptr3, len3, ptr4, len4, ptr5, len5);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function encryptWithSnapshot(snapshot, address, plaintext) {
  _assertClass(address, ProtocolAddress);
  const ptr0 = passArray8ToWasm0(plaintext, wasm.__wbindgen_export);
  const len0 = WASM_VECTOR_LEN;
  const ret = wasm.encryptWithSnapshot(addHeapObject(snapshot), address.__wbg_ptr, ptr0, len0);
  return takeObject(ret);
}
function expandAppStateKeys(key_data) {
  const ptr0 = passArray8ToWasm0(key_data, wasm.__wbindgen_export);
  const len0 = WASM_VECTOR_LEN;
  const ret = wasm.expandAppStateKeys(ptr0, len0);
  return ExpandedAppStateKeys.__wrap(ret);
}
function generateContentMac(operation, data, key_id, key) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(data, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(key_id, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(key, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    wasm.generateContentMac(retptr, operation, ptr0, len0, ptr1, len1, ptr2, len2);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function generateIdentityKeyPair() {
  const ret = wasm.generateIdentityKeyPair();
  return takeObject(ret);
}
function generateIndexMac(index_bytes, key) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(index_bytes, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(key, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    wasm.generateIndexMac(retptr, ptr0, len0, ptr1, len1);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function generateKeyPair() {
  const ret = wasm.generateKeyPair();
  return takeObject(ret);
}
function generatePatchMac(snapshot_mac, value_macs, version, name, key) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(snapshot_mac, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArrayJsValueToWasm0(value_macs, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passStringToWasm0(name, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len2 = WASM_VECTOR_LEN;
    const ptr3 = passArray8ToWasm0(key, wasm.__wbindgen_export);
    const len3 = WASM_VECTOR_LEN;
    wasm.generatePatchMac(retptr, ptr0, len0, ptr1, len1, version, ptr2, len2, ptr3, len3);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function generatePreKey(key_id) {
  const ret = wasm.generatePreKey(key_id);
  return takeObject(ret);
}
function generateRegistrationId() {
  const ret = wasm.generateRegistrationId();
  return ret >>> 0;
}
function generateSignedPreKey(identity_key_pair, signed_key_id) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    wasm.generateSignedPreKey(retptr, addHeapObject(identity_key_pair), signed_key_id);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function generateSnapshotMac(lt_hash, version, name, key) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(lt_hash, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passStringToWasm0(name, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(key, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    wasm.generateSnapshotMac(retptr, ptr0, len0, version, ptr1, len1, ptr2, len2);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function getEnabledFeatures() {
  const ret = wasm.getEnabledFeatures();
  return takeObject(ret);
}
function getPublicFromPrivateKey(private_key_bytes) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(private_key_bytes, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.getPublicFromPrivateKey(retptr, ptr0, len0);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function getWAConnHeader() {
  const ret = wasm.getWAConnHeader();
  return takeObject(ret);
}
function hasLogger() {
  const ret = wasm.hasLogger();
  return ret !== 0;
}
function hkdf(buffer, expanded_length, info) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(buffer, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.hkdf(retptr, ptr0, len0, expanded_length, addHeapObject(info));
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function importLegacySessionRecordV1(record, context, skipped_key_limit) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    wasm.importLegacySessionRecordV1(retptr, addHeapObject(record), addHeapObject(context), isLikeNone(skipped_key_limit) ? Number.MAX_SAFE_INTEGER : skipped_key_limit >>> 0);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function logMessage(level, message) {
  const ptr0 = passStringToWasm0(level, wasm.__wbindgen_export, wasm.__wbindgen_export2);
  const len0 = WASM_VECTOR_LEN;
  const ptr1 = passStringToWasm0(message, wasm.__wbindgen_export, wasm.__wbindgen_export2);
  const len1 = WASM_VECTOR_LEN;
  wasm.logMessage(ptr0, len0, ptr1, len1);
}
function md5(buffer) {
  const ptr0 = passArray8ToWasm0(buffer, wasm.__wbindgen_export);
  const len0 = WASM_VECTOR_LEN;
  const ret = wasm.md5(ptr0, len0);
  return takeObject(ret);
}
function processAppStatePatch(name, bytes, version, hash, keys, previous_macs, validate_macs) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passStringToWasm0(name, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(bytes, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(hash, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    wasm.processAppStatePatch(retptr, ptr0, len0, ptr1, len1, version, ptr2, len2, addBorrowedObject(keys), addBorrowedObject(previous_macs), validate_macs);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return AppStateBatch.__wrap(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
    heap[stack_pointer++] = void 0;
    heap[stack_pointer++] = void 0;
  }
}
function processAppStateSnapshot(name, bytes, keys, validate_macs) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passStringToWasm0(name, wasm.__wbindgen_export, wasm.__wbindgen_export2);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(bytes, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    wasm.processAppStateSnapshot(retptr, ptr0, len0, ptr1, len1, addBorrowedObject(keys), validate_macs);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return AppStateBatch.__wrap(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
    heap[stack_pointer++] = void 0;
  }
}
function processBundleWithSnapshot(snapshot, address, bundle) {
  _assertClass(address, ProtocolAddress);
  const ret = wasm.processBundleWithSnapshot(addHeapObject(snapshot), address.__wbg_ptr, addHeapObject(bundle));
  return takeObject(ret);
}
function projectLegacySenderKeyRecordV1(bytes) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.projectLegacySenderKeyRecordV1(retptr, ptr0, len0);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function projectLegacySessionRecordV1(bytes) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.projectLegacySessionRecordV1(retptr, ptr0, len0);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return takeObject(r0);
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function readSessionSkippedKeyLimit(bytes) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(bytes, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    wasm.readSessionSkippedKeyLimit(retptr, ptr0, len0);
    var r0 = getDataViewMemory0().getFloat64(retptr + 8 * 0, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    var r3 = getDataViewMemory0().getInt32(retptr + 4 * 3, true);
    if (r3) {
      throw takeObject(r2);
    }
    return r0 === Number.MAX_SAFE_INTEGER ? void 0 : r0;
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function setLogger(logger) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    wasm.setLogger(retptr, addHeapObject(logger));
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    if (r1) {
      throw takeObject(r0);
    }
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function updateLogger(logger) {
  wasm.updateLogger(addHeapObject(logger));
}
function verifySignature(public_key_bytes, message, signature) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    const ptr0 = passArray8ToWasm0(public_key_bytes, wasm.__wbindgen_export);
    const len0 = WASM_VECTOR_LEN;
    const ptr1 = passArray8ToWasm0(message, wasm.__wbindgen_export);
    const len1 = WASM_VECTOR_LEN;
    const ptr2 = passArray8ToWasm0(signature, wasm.__wbindgen_export);
    const len2 = WASM_VECTOR_LEN;
    wasm.verifySignature(retptr, ptr0, len0, ptr1, len1, ptr2, len2);
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    var r2 = getDataViewMemory0().getInt32(retptr + 4 * 2, true);
    if (r2) {
      throw takeObject(r1);
    }
    return r0 !== 0;
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function __wbg_get_imports() {
  const import0 = {
    __proto__: null,
    __wbg_Error_bce6d499ff0a4aff: function(arg0, arg1) {
      const ret = Error(getStringFromWasm0(arg0, arg1));
      return addHeapObject(ret);
    },
    __wbg_Number_b7972a139bfbfdf0: function(arg0) {
      const ret = Number(getObject(arg0));
      return ret;
    },
    __wbg_String_8564e559799eccda: function(arg0, arg1) {
      const ret = String(getObject(arg1));
      const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
      const len1 = WASM_VECTOR_LEN;
      getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
      getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    },
    __wbg___wbindgen_bigint_get_as_i64_410e28c7b761ad83: function(arg0, arg1) {
      const v = getObject(arg1);
      const ret = typeof v === "bigint" ? v : void 0;
      getDataViewMemory0().setBigInt64(arg0 + 8 * 1, isLikeNone(ret) ? BigInt(0) : ret, true);
      getDataViewMemory0().setInt32(arg0 + 4 * 0, !isLikeNone(ret), true);
    },
    __wbg___wbindgen_boolean_get_2304fb8c853028c8: function(arg0) {
      const v = getObject(arg0);
      const ret = typeof v === "boolean" ? v : void 0;
      return isLikeNone(ret) ? 16777215 : ret ? 1 : 0;
    },
    __wbg___wbindgen_debug_string_edece8177ad01481: function(arg0, arg1) {
      const ret = debugString(getObject(arg1));
      const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
      const len1 = WASM_VECTOR_LEN;
      getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
      getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    },
    __wbg___wbindgen_in_07056af4f902c445: function(arg0, arg1) {
      const ret = getObject(arg0) in getObject(arg1);
      return ret;
    },
    __wbg___wbindgen_is_bigint_aeae3893f30ed54e: function(arg0) {
      const ret = typeof getObject(arg0) === "bigint";
      return ret;
    },
    __wbg___wbindgen_is_function_5cd60d5cf78b4eef: function(arg0) {
      const ret = typeof getObject(arg0) === "function";
      return ret;
    },
    __wbg___wbindgen_is_null_2042690d351e14f0: function(arg0) {
      const ret = getObject(arg0) === null;
      return ret;
    },
    __wbg___wbindgen_is_object_b4593df85baada48: function(arg0) {
      const val = getObject(arg0);
      const ret = typeof val === "object" && val !== null;
      return ret;
    },
    __wbg___wbindgen_is_undefined_35bb9f4c7fd651d5: function(arg0) {
      const ret = getObject(arg0) === void 0;
      return ret;
    },
    __wbg___wbindgen_jsval_eq_c0ed08b3e0f393b9: function(arg0, arg1) {
      const ret = getObject(arg0) === getObject(arg1);
      return ret;
    },
    __wbg___wbindgen_jsval_loose_eq_0ad77b7717db155c: function(arg0, arg1) {
      const ret = getObject(arg0) == getObject(arg1);
      return ret;
    },
    __wbg___wbindgen_number_get_f73a1244370fcc2c: function(arg0, arg1) {
      const obj = getObject(arg1);
      const ret = typeof obj === "number" ? obj : void 0;
      getDataViewMemory0().setFloat64(arg0 + 8 * 1, isLikeNone(ret) ? 0 : ret, true);
      getDataViewMemory0().setInt32(arg0 + 4 * 0, !isLikeNone(ret), true);
    },
    __wbg___wbindgen_string_get_d109740c0d18f4d7: function(arg0, arg1) {
      const obj = getObject(arg1);
      const ret = typeof obj === "string" ? obj : void 0;
      var ptr1 = isLikeNone(ret) ? 0 : passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
      var len1 = WASM_VECTOR_LEN;
      getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
      getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    },
    __wbg___wbindgen_throw_9c31b086c2b26051: function(arg0, arg1) {
      throw new Error(getStringFromWasm0(arg0, arg1));
    },
    __wbg__wbg_cb_unref_3fa391f3fcdb55f8: function(arg0) {
      getObject(arg0)._wbg_cb_unref();
    },
    __wbg_attrs_25fc48225048aa8e: function(arg0) {
      const ret = getObject(arg0).attrs;
      return addHeapObject(ret);
    },
    __wbg_call_13665d9f14390edc: function() {
      return handleError(function(arg0, arg1) {
        const ret = getObject(arg0).call(getObject(arg1));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_call_dfde26266607c996: function() {
      return handleError(function(arg0, arg1, arg2) {
        const ret = getObject(arg0).call(getObject(arg1), getObject(arg2));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_content_79f0736e71231e9e: function(arg0) {
      const ret = getObject(arg0).content;
      return addHeapObject(ret);
    },
    __wbg_createCipheriv_8f190219ba82c520: function() {
      return handleError(function(arg0, arg1, arg2, arg3, arg4, arg5) {
        const ret = (0, import_node_crypto.createCipheriv)(getStringFromWasm0(arg0, arg1), getArrayU8FromWasm0(arg2, arg3), getArrayU8FromWasm0(arg4, arg5));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_createDecipheriv_5fdca2215fd73b92: function() {
      return handleError(function(arg0, arg1, arg2, arg3, arg4, arg5) {
        const ret = (0, import_node_crypto.createDecipheriv)(getStringFromWasm0(arg0, arg1), getArrayU8FromWasm0(arg2, arg3), getArrayU8FromWasm0(arg4, arg5));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_createHmac_716892c1e8a9a589: function() {
      return handleError(function(arg0, arg1, arg2, arg3) {
        const ret = (0, import_node_crypto.createHmac)(getStringFromWasm0(arg0, arg1), getArrayU8FromWasm0(arg2, arg3));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_debug_d3e1326092962cf3: function(arg0, arg1, arg2, arg3) {
      getObject(arg0).debug(getObject(arg1), arg2 === 0 ? void 0 : getStringFromWasm0(arg2, arg3));
    },
    __wbg_digest_c2fb9043d2f7fc86: function() {
      return handleError(function(arg0) {
        const ret = getObject(arg0).digest();
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_done_54b8da57023b7ed2: function(arg0) {
      const ret = getObject(arg0).done;
      return ret;
    },
    __wbg_entries_564a7e8b1e54ede5: function(arg0) {
      const ret = Object.entries(getObject(arg0));
      return addHeapObject(ret);
    },
    __wbg_error_91d8823b61a81905: function(arg0, arg1, arg2, arg3) {
      getObject(arg0).error(getObject(arg1), arg2 === 0 ? void 0 : getStringFromWasm0(arg2, arg3));
    },
    __wbg_fill_353d1cfad8f7aaba: function(arg0, arg1, arg2, arg3) {
      const ret = getObject(arg0).fill(arg1, arg2 >>> 0, arg3 >>> 0);
      return addHeapObject(ret);
    },
    __wbg_final_a411523e67bd6068: function() {
      return handleError(function(arg0) {
        const ret = getObject(arg0).final();
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_from_fa561fa561dc8031: function(arg0) {
      const ret = Array.from(getObject(arg0));
      return addHeapObject(ret);
    },
    __wbg_getRandomValues_76dfc69825c9c552: function() {
      return handleError(function(arg0, arg1) {
        globalThis.crypto.getRandomValues(getArrayU8FromWasm0(arg0, arg1));
      }, arguments);
    },
    __wbg_get_3e9a707ab7d352eb: function() {
      return handleError(function(arg0, arg1) {
        const ret = Reflect.get(getObject(arg0), getObject(arg1));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_get_9573a5d891e60573: function(arg0, arg1) {
      const ret = getObject(arg0).get(getObject(arg1));
      return addHeapObject(ret);
    },
    __wbg_get_98fdf51d029a75eb: function(arg0, arg1) {
      const ret = getObject(arg0)[arg1 >>> 0];
      return addHeapObject(ret);
    },
    __wbg_get_dcf82ab8aad1a593: function() {
      return handleError(function(arg0, arg1) {
        const ret = Reflect.get(getObject(arg0), getObject(arg1));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_get_unchecked_1dfe6d05ad91d9b7: function(arg0, arg1) {
      const ret = getObject(arg0)[arg1 >>> 0];
      return addHeapObject(ret);
    },
    __wbg_get_with_ref_key_6412cf3094599694: function(arg0, arg1) {
      const ret = getObject(arg0)[getObject(arg1)];
      return addHeapObject(ret);
    },
    __wbg_has_ef192b1f278770eb: function() {
      return handleError(function(arg0, arg1) {
        const ret = Reflect.has(getObject(arg0), getObject(arg1));
        return ret;
      }, arguments);
    },
    __wbg_info_3d1b7b069f9ac714: function(arg0, arg1, arg2, arg3) {
      getObject(arg0).info(getObject(arg1), arg2 === 0 ? void 0 : getStringFromWasm0(arg2, arg3));
    },
    __wbg_instanceof_ArrayBuffer_53db37b06f6b9afe: function(arg0) {
      let result;
      try {
        result = getObject(arg0) instanceof ArrayBuffer;
      } catch (_) {
        result = false;
      }
      const ret = result;
      return ret;
    },
    __wbg_instanceof_Promise_09012cfa9708520a: function(arg0) {
      let result;
      try {
        result = getObject(arg0) instanceof Promise;
      } catch (_) {
        result = false;
      }
      const ret = result;
      return ret;
    },
    __wbg_instanceof_Uint8Array_abd07d4bd221d50b: function(arg0) {
      let result;
      try {
        result = getObject(arg0) instanceof Uint8Array;
      } catch (_) {
        result = false;
      }
      const ret = result;
      return ret;
    },
    __wbg_internalbinarynode_new: function(arg0) {
      const ret = InternalBinaryNode.__wrap(arg0);
      return addHeapObject(ret);
    },
    __wbg_isArray_94898ed3aad6947b: function(arg0) {
      const ret = Array.isArray(getObject(arg0));
      return ret;
    },
    __wbg_isSafeInteger_01e964d144ad3a55: function(arg0) {
      const ret = Number.isSafeInteger(getObject(arg0));
      return ret;
    },
    __wbg_iterator_1441b47f341dc34f: function() {
      const ret = Symbol.iterator;
      return addHeapObject(ret);
    },
    __wbg_legacySenderKeyWrites_df68c50e78dc3208: function() {
      return handleError(function(arg0) {
        const ret = getObject(arg0).legacySenderKeyWrites;
        return ret;
      }, arguments);
    },
    __wbg_length_2591a0f4f659a55c: function(arg0) {
      const ret = getObject(arg0).length;
      return ret;
    },
    __wbg_length_56fcd3e2b7e0299d: function(arg0) {
      const ret = getObject(arg0).length;
      return ret;
    },
    __wbg_level_326a5a1b4621f871: function(arg0, arg1) {
      const ret = getObject(arg1).level;
      const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
      const len1 = WASM_VECTOR_LEN;
      getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
      getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    },
    __wbg_loadSenderKey_54a9308ace200cab: function() {
      return handleError(function(arg0, arg1, arg2) {
        const ret = getObject(arg0).loadSenderKey(getStringFromWasm0(arg1, arg2));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_new_02d162bc6cf02f60: function() {
      const ret = new Object();
      return addHeapObject(ret);
    },
    __wbg_new_070df68d66325372: function() {
      const ret = /* @__PURE__ */ new Map();
      return addHeapObject(ret);
    },
    __wbg_new_1f236d63ba0c4784: function(arg0, arg1) {
      const ret = new Error(getStringFromWasm0(arg0, arg1));
      return addHeapObject(ret);
    },
    __wbg_new_310879b66b6e95e1: function() {
      const ret = new Array();
      return addHeapObject(ret);
    },
    __wbg_new_7ddec6de44ff8f5d: function(arg0) {
      const ret = new Uint8Array(getObject(arg0));
      return addHeapObject(ret);
    },
    __wbg_new_c75e85159e69cd5e: function(arg0, arg1) {
      const ret = new TypeError(getStringFromWasm0(arg0, arg1));
      return addHeapObject(ret);
    },
    __wbg_new_from_slice_269e35316ed2d061: function(arg0, arg1) {
      const ret = new Uint8Array(getArrayU8FromWasm0(arg0, arg1));
      return addHeapObject(ret);
    },
    __wbg_new_typed_c072c4ce9a2a0cdf: function(arg0, arg1) {
      try {
        var state0 = { a: arg0, b: arg1 };
        var cb0 = (arg02, arg12) => {
          const a = state0.a;
          state0.a = 0;
          try {
            return __wasm_bindgen_func_elem_1811(a, state0.b, arg02, arg12);
          } finally {
            state0.a = a;
          }
        };
        const ret = new Promise(cb0);
        return addHeapObject(ret);
      } finally {
        state0.a = 0;
      }
    },
    __wbg_new_with_length_99887c91eae4abab: function(arg0) {
      const ret = new Uint8Array(arg0 >>> 0);
      return addHeapObject(ret);
    },
    __wbg_new_with_length_c2a8f9ac6aaaac03: function(arg0) {
      const ret = new Array(arg0 >>> 0);
      return addHeapObject(ret);
    },
    __wbg_next_2a4e19f4f5083b0f: function(arg0) {
      const ret = getObject(arg0).next;
      return addHeapObject(ret);
    },
    __wbg_next_6429a146bf756f93: function() {
      return handleError(function(arg0) {
        const ret = getObject(arg0).next();
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_parse_2c1cad6215e84999: function() {
      return handleError(function(arg0, arg1) {
        const ret = JSON.parse(getStringFromWasm0(arg0, arg1));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_prototypesetcall_5f9bdc8d75e07276: function(arg0, arg1, arg2) {
      Uint8Array.prototype.set.call(getArrayU8FromWasm0(arg0, arg1), getObject(arg2));
    },
    __wbg_push_b77c476b01548d0a: function(arg0, arg1) {
      const ret = getObject(arg0).push(getObject(arg1));
      return ret;
    },
    __wbg_queueMicrotask_78d584b53af520f5: function(arg0) {
      const ret = getObject(arg0).queueMicrotask;
      return addHeapObject(ret);
    },
    __wbg_queueMicrotask_b39ea83c7f01971a: function(arg0) {
      queueMicrotask(getObject(arg0));
    },
    __wbg_resolve_d17db9352f5a220e: function(arg0) {
      const ret = Promise.resolve(getObject(arg0));
      return addHeapObject(ret);
    },
    __wbg_senderkeydistributionmessage_new: function(arg0) {
      const ret = SenderKeyDistributionMessage.__wrap(arg0);
      return addHeapObject(ret);
    },
    __wbg_set_24d0fa9e104112f9: function(arg0, arg1, arg2) {
      getObject(arg0).set(getArrayU8FromWasm0(arg1, arg2));
    },
    __wbg_set_6be42768c690e380: function(arg0, arg1, arg2) {
      getObject(arg0)[takeObject(arg1)] = takeObject(arg2);
    },
    __wbg_set_78ea6a19f4818587: function(arg0, arg1, arg2) {
      getObject(arg0)[arg1 >>> 0] = takeObject(arg2);
    },
    __wbg_set_a0e911be3da02782: function() {
      return handleError(function(arg0, arg1, arg2) {
        const ret = Reflect.set(getObject(arg0), getObject(arg1), getObject(arg2));
        return ret;
      }, arguments);
    },
    __wbg_set_facb7a5914e0fa39: function(arg0, arg1, arg2) {
      const ret = getObject(arg0).set(getObject(arg1), getObject(arg2));
      return addHeapObject(ret);
    },
    __wbg_set_name_e500733c75ec36b0: function(arg0, arg1, arg2) {
      getObject(arg0).name = getStringFromWasm0(arg1, arg2);
    },
    __wbg_static_accessor_GLOBAL_THIS_02344c9b09eb08a9: function() {
      const ret = typeof globalThis === "undefined" ? null : globalThis;
      return isLikeNone(ret) ? 0 : addHeapObject(ret);
    },
    __wbg_static_accessor_GLOBAL_ac6d4ac874d5cd54: function() {
      const ret = typeof global === "undefined" ? null : global;
      return isLikeNone(ret) ? 0 : addHeapObject(ret);
    },
    __wbg_static_accessor_SELF_9b2406c23aeb2023: function() {
      const ret = typeof self === "undefined" ? null : self;
      return isLikeNone(ret) ? 0 : addHeapObject(ret);
    },
    __wbg_static_accessor_WINDOW_b34d2126934e16ba: function() {
      const ret = typeof window === "undefined" ? null : window;
      return isLikeNone(ret) ? 0 : addHeapObject(ret);
    },
    __wbg_storeSenderKey_7e12fe5dbcd46c5b: function() {
      return handleError(function(arg0, arg1, arg2, arg3) {
        const ret = getObject(arg0).storeSenderKey(getStringFromWasm0(arg1, arg2), getObject(arg3));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_tag_85b6a4299e75dcea: function(arg0, arg1) {
      const ret = getObject(arg1).tag;
      const ptr1 = passStringToWasm0(ret, wasm.__wbindgen_export, wasm.__wbindgen_export2);
      const len1 = WASM_VECTOR_LEN;
      getDataViewMemory0().setInt32(arg0 + 4 * 1, len1, true);
      getDataViewMemory0().setInt32(arg0 + 4 * 0, ptr1, true);
    },
    __wbg_then_837494e384b37459: function(arg0, arg1) {
      const ret = getObject(arg0).then(getObject(arg1));
      return addHeapObject(ret);
    },
    __wbg_then_bd927500e8905df2: function(arg0, arg1, arg2) {
      const ret = getObject(arg0).then(getObject(arg1), getObject(arg2));
      return addHeapObject(ret);
    },
    __wbg_trace_d78cbf05aa7752ed: function(arg0, arg1, arg2, arg3) {
      getObject(arg0).trace(getObject(arg1), arg2 === 0 ? void 0 : getStringFromWasm0(arg2, arg3));
    },
    __wbg_update_12c24945cc3f0c26: function() {
      return handleError(function(arg0, arg1, arg2) {
        getObject(arg0).update(getArrayU8FromWasm0(arg1, arg2));
      }, arguments);
    },
    __wbg_update_2314c4e3aee42371: function() {
      return handleError(function(arg0, arg1, arg2) {
        const ret = getObject(arg0).update(getArrayU8FromWasm0(arg1, arg2));
        return addHeapObject(ret);
      }, arguments);
    },
    __wbg_value_9cc0518af87a489c: function(arg0) {
      const ret = getObject(arg0).value;
      return addHeapObject(ret);
    },
    __wbg_warn_9356d847bfdb9c5d: function(arg0, arg1, arg2, arg3) {
      getObject(arg0).warn(getObject(arg1), arg2 === 0 ? void 0 : getStringFromWasm0(arg2, arg3));
    },
    __wbindgen_cast_0000000000000001: function(arg0, arg1) {
      const ret = makeMutClosure(arg0, arg1, __wasm_bindgen_func_elem_1796);
      return addHeapObject(ret);
    },
    __wbindgen_cast_0000000000000002: function(arg0) {
      const ret = arg0;
      return addHeapObject(ret);
    },
    __wbindgen_cast_0000000000000003: function(arg0) {
      const ret = arg0;
      return addHeapObject(ret);
    },
    __wbindgen_cast_0000000000000004: function(arg0, arg1) {
      const ret = getArrayU8FromWasm0(arg0, arg1);
      return addHeapObject(ret);
    },
    __wbindgen_cast_0000000000000005: function(arg0, arg1) {
      const ret = getStringFromWasm0(arg0, arg1);
      return addHeapObject(ret);
    },
    __wbindgen_cast_0000000000000006: function(arg0) {
      const ret = BigInt.asUintN(64, arg0);
      return addHeapObject(ret);
    },
    __wbindgen_object_clone_ref: function(arg0) {
      const ret = getObject(arg0);
      return addHeapObject(ret);
    },
    __wbindgen_object_drop_ref: function(arg0) {
      takeObject(arg0);
    }
  };
  return {
    __proto__: null,
    "./baileys_core_bg.js": import0
  };
}
function __wasm_bindgen_func_elem_1796(arg0, arg1, arg2) {
  try {
    const retptr = wasm.__wbindgen_add_to_stack_pointer(-16);
    wasm.__wasm_bindgen_func_elem_1796(retptr, arg0, arg1, addHeapObject(arg2));
    var r0 = getDataViewMemory0().getInt32(retptr + 4 * 0, true);
    var r1 = getDataViewMemory0().getInt32(retptr + 4 * 1, true);
    if (r1) {
      throw takeObject(r0);
    }
  } finally {
    wasm.__wbindgen_add_to_stack_pointer(16);
  }
}
function __wasm_bindgen_func_elem_1811(arg0, arg1, arg2, arg3) {
  wasm.__wasm_bindgen_func_elem_1811(arg0, arg1, addHeapObject(arg2), addHeapObject(arg3));
}
var AppStateBatchFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_appstatebatch_free(ptr, 1));
var ExpandedAppStateKeysFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_expandedappstatekeys_free(ptr, 1));
var GroupCipherFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_groupcipher_free(ptr, 1));
var GroupSessionBuilderFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_groupsessionbuilder_free(ptr, 1));
var InternalBinaryNodeFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_internalbinarynode_free(ptr, 1));
var LTHashAntiTamperingFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_lthashantitampering_free(ptr, 1));
var LTHashStateFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_lthashstate_free(ptr, 1));
var MessageSecretDecryptResultFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_messagesecretdecryptresult_free(ptr, 1));
var NoiseSessionFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_noisesession_free(ptr, 1));
var ProtocolAddressFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_protocoladdress_free(ptr, 1));
var SenderKeyDistributionMessageFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_senderkeydistributionmessage_free(ptr, 1));
var SenderKeyNameFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_senderkeyname_free(ptr, 1));
var SenderKeyRecordFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_senderkeyrecord_free(ptr, 1));
var SessionRecordFinalization = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((ptr) => wasm.__wbg_sessionrecord_free(ptr, 1));
function addHeapObject(obj) {
  if (heap_next === heap.length) heap.push(heap.length + 1);
  const idx = heap_next;
  heap_next = heap[idx];
  heap[idx] = obj;
  return idx;
}
function _assertClass(instance, klass) {
  if (!(instance instanceof klass)) {
    throw new Error(`expected instance of ${klass.name}`);
  }
}
function addBorrowedObject(obj) {
  if (stack_pointer == 1) throw new Error("out of js stack");
  heap[--stack_pointer] = obj;
  return stack_pointer;
}
var CLOSURE_DTORS = typeof FinalizationRegistry === "undefined" ? { register: () => {
}, unregister: () => {
} } : new FinalizationRegistry((state) => wasm.__wbindgen_export4(state.a, state.b));
function debugString(val) {
  const type = typeof val;
  if (type == "number" || type == "boolean" || val == null) {
    return `${val}`;
  }
  if (type == "string") {
    return `"${val}"`;
  }
  if (type == "symbol") {
    const description = val.description;
    if (description == null) {
      return "Symbol";
    } else {
      return `Symbol(${description})`;
    }
  }
  if (type == "function") {
    const name = val.name;
    if (typeof name == "string" && name.length > 0) {
      return `Function(${name})`;
    } else {
      return "Function";
    }
  }
  if (Array.isArray(val)) {
    const length = val.length;
    let debug = "[";
    if (length > 0) {
      debug += debugString(val[0]);
    }
    for (let i = 1; i < length; i++) {
      debug += ", " + debugString(val[i]);
    }
    debug += "]";
    return debug;
  }
  const builtInMatches = /\[object ([^\]]+)\]/.exec(toString.call(val));
  let className;
  if (builtInMatches && builtInMatches.length > 1) {
    className = builtInMatches[1];
  } else {
    return toString.call(val);
  }
  if (className == "Object") {
    try {
      return "Object(" + JSON.stringify(val) + ")";
    } catch (_) {
      return "Object";
    }
  }
  if (val instanceof Error) {
    return `${val.name}: ${val.message}
${val.stack}`;
  }
  return className;
}
function dropObject(idx) {
  if (idx < 1028) return;
  heap[idx] = heap_next;
  heap_next = idx;
}
function getArrayJsValueFromWasm0(ptr, len) {
  ptr = ptr >>> 0;
  const mem = getDataViewMemory0();
  const result = [];
  for (let i = ptr; i < ptr + 4 * len; i += 4) {
    result.push(takeObject(mem.getUint32(i, true)));
  }
  return result;
}
function getArrayU8FromWasm0(ptr, len) {
  ptr = ptr >>> 0;
  return getUint8ArrayMemory0().subarray(ptr / 1, ptr / 1 + len);
}
var cachedDataViewMemory0 = null;
function getDataViewMemory0() {
  if (cachedDataViewMemory0 === null || cachedDataViewMemory0.buffer.detached === true || cachedDataViewMemory0.buffer.detached === void 0 && cachedDataViewMemory0.buffer !== wasm.memory.buffer) {
    cachedDataViewMemory0 = new DataView(wasm.memory.buffer);
  }
  return cachedDataViewMemory0;
}
function getStringFromWasm0(ptr, len) {
  return decodeText(ptr >>> 0, len);
}
var cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
  if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
    cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
  }
  return cachedUint8ArrayMemory0;
}
function getObject(idx) {
  return heap[idx];
}
function handleError(f, args) {
  try {
    return f.apply(this, args);
  } catch (e) {
    wasm.__wbindgen_export3(addHeapObject(e));
  }
}
var heap = new Array(1024).fill(void 0);
heap.push(void 0, null, true, false);
var heap_next = heap.length;
function isLikeNone(x) {
  return x === void 0 || x === null;
}
function makeMutClosure(arg0, arg1, f) {
  const state = { a: arg0, b: arg1, cnt: 1 };
  const real = (...args) => {
    state.cnt++;
    const a = state.a;
    state.a = 0;
    try {
      return f(a, state.b, ...args);
    } finally {
      state.a = a;
      real._wbg_cb_unref();
    }
  };
  real._wbg_cb_unref = () => {
    if (--state.cnt === 0) {
      wasm.__wbindgen_export4(state.a, state.b);
      state.a = 0;
      CLOSURE_DTORS.unregister(state);
    }
  };
  CLOSURE_DTORS.register(real, state, state);
  return real;
}
function passArray8ToWasm0(arg, malloc) {
  const ptr = malloc(arg.length * 1, 1) >>> 0;
  getUint8ArrayMemory0().set(arg, ptr / 1);
  WASM_VECTOR_LEN = arg.length;
  return ptr;
}
function passArrayJsValueToWasm0(array, malloc) {
  const ptr = malloc(array.length * 4, 4) >>> 0;
  const mem = getDataViewMemory0();
  for (let i = 0; i < array.length; i++) {
    mem.setUint32(ptr + 4 * i, addHeapObject(array[i]), true);
  }
  WASM_VECTOR_LEN = array.length;
  return ptr;
}
function passStringToWasm0(arg, malloc, realloc) {
  if (realloc === void 0) {
    const buf = cachedTextEncoder.encode(arg);
    const ptr2 = malloc(buf.length, 1) >>> 0;
    getUint8ArrayMemory0().subarray(ptr2, ptr2 + buf.length).set(buf);
    WASM_VECTOR_LEN = buf.length;
    return ptr2;
  }
  let len = arg.length;
  let ptr = malloc(len, 1) >>> 0;
  const mem = getUint8ArrayMemory0();
  let offset = 0;
  for (; offset < len; offset++) {
    const code = arg.charCodeAt(offset);
    if (code > 127) break;
    mem[ptr + offset] = code;
  }
  if (offset !== len) {
    if (offset !== 0) {
      arg = arg.slice(offset);
    }
    ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
    const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
    const ret = cachedTextEncoder.encodeInto(arg, view);
    offset += ret.written;
    ptr = realloc(ptr, len, offset, 1) >>> 0;
  }
  WASM_VECTOR_LEN = offset;
  return ptr;
}
var stack_pointer = 1024;
function takeObject(idx) {
  const ret = getObject(idx);
  dropObject(idx);
  return ret;
}
var cachedTextDecoder = new TextDecoder("utf-8", { ignoreBOM: true, fatal: true });
cachedTextDecoder.decode();
var MAX_SAFARI_DECODE_BYTES = 2146435072;
var numBytesDecoded = 0;
function decodeText(ptr, len) {
  numBytesDecoded += len;
  if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
    cachedTextDecoder = new TextDecoder("utf-8", { ignoreBOM: true, fatal: true });
    cachedTextDecoder.decode();
    numBytesDecoded = len;
  }
  return cachedTextDecoder.decode(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}
var cachedTextEncoder = new TextEncoder();
if (!("encodeInto" in cachedTextEncoder)) {
  cachedTextEncoder.encodeInto = function(arg, view) {
    const buf = cachedTextEncoder.encode(arg);
    view.set(buf);
    return {
      read: arg.length,
      written: buf.length
    };
  };
}
var WASM_VECTOR_LEN = 0;
var wasmModule;
var wasmInstance;
var wasm;
function __wbg_finalize_init(instance, module2) {
  wasmInstance = instance;
  wasm = instance.exports;
  wasmModule = module2;
  cachedDataViewMemory0 = null;
  cachedUint8ArrayMemory0 = null;
  return wasm;
}
function initSync(module2) {
  if (wasm !== void 0) return wasm;
  if (module2 !== void 0) {
    if (Object.getPrototypeOf(module2) === Object.prototype) {
      ({ module: module2 } = module2);
    } else {
      console.warn("using deprecated parameters for `initSync()`; pass a single object instead");
    }
  }
  const imports = __wbg_get_imports();
  if (!(module2 instanceof WebAssembly.Module)) {
    module2 = new WebAssembly.Module(module2);
  }
  const instance = new WebAssembly.Instance(module2, imports);
  return __wbg_finalize_init(instance, module2);
}

// ts/wasm-runtime.ts
var SIMD_PROBE = new Uint8Array([
  0,
  97,
  115,
  109,
  1,
  0,
  0,
  0,
  1,
  5,
  1,
  96,
  0,
  1,
  123,
  3,
  2,
  1,
  0,
  10,
  10,
  1,
  8,
  0,
  65,
  0,
  253,
  15,
  253,
  98,
  11
]);
var WasmAssetReadError = class extends Error {
  code;
  constructor(location, cause) {
    super(
      `Unable to read baileys-core WASM asset at ${location}. Keep dist/wasm beside the package entry points when copying or bundling the package.`,
      { cause }
    );
    this.name = "WasmAssetReadError";
    this.code = getErrorCode(cause);
  }
};
function getErrorCode(error) {
  if (error instanceof Error && "code" in error && typeof error.code === "string") {
    return error.code;
  }
}
function readWasm(location) {
  try {
    return (0, import_node_fs.readFileSync)(location);
  } catch (error) {
    throw new WasmAssetReadError(location, error);
  }
}
function compileWasm(location) {
  return new WebAssembly.Module(readWasm(location));
}
var warnedLegacyEnv = /* @__PURE__ */ new Set();
function readFlag(name) {
  const current = process.env[`BAILEYS_CORE_${name}`];
  if (current !== void 0) {
    return current;
  }
  const legacyName = `WHATSAPP_RUST_BRIDGE_${name}`;
  const legacy = process.env[legacyName];
  if (legacy !== void 0 && !warnedLegacyEnv.has(legacyName)) {
    warnedLegacyEnv.add(legacyName);
    process.emitWarning(
      `${legacyName} is deprecated and will be removed in a future release; use BAILEYS_CORE_${name} instead.`,
      { type: "DeprecationWarning", code: "BAILEYS_CORE_LEGACY_ENV" }
    );
  }
  return legacy;
}
function initializeWasm(resolveWasm2) {
  const forceNoSimd = readFlag("FORCE_NOSIMD") === "1";
  const simdSupported = !forceNoSimd && WebAssembly.validate(SIMD_PROBE);
  if (simdSupported) {
    try {
      const module3 = compileWasm(resolveWasm2("simd"));
      initSync({ module: module3 });
      return true;
    } catch (error) {
      if (!(error instanceof WebAssembly.CompileError)) {
        throw error;
      }
    }
  }
  const module2 = compileWasm(resolveWasm2("nosimd"));
  initSync({ module: module2 });
  return false;
}

// ts/index.cjs.ts
var wasmLocations = {
  simd: (0, import_node_path.resolve)(__dirname, "wasm/simd.wasm"),
  nosimd: (0, import_node_path.resolve)(__dirname, "wasm/nosimd.wasm")
};
function resolveWasm(variant) {
  return wasmLocations[variant];
}
var __wasmSimdActive = initializeWasm(resolveWasm);
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  AppStateBatch,
  ExpandedAppStateKeys,
  GroupCipher,
  GroupSessionBuilder,
  InternalBinaryNode,
  LTHashAntiTampering,
  LTHashState,
  MessageSecretDecryptResult,
  NoiseSession,
  ProtocolAddress,
  SenderKeyDistributionMessage,
  SenderKeyName,
  SenderKeyRecord,
  SessionRecord,
  __wasmSimdActive,
  _serializeIdentityKeyPair,
  calculateAgreement,
  calculateSignature,
  decodeNode,
  decryptAddon,
  decryptAddonWithCandidates,
  decryptBotMessage,
  decryptBotMessageWithCandidates,
  decryptPreKeyWithSnapshot,
  decryptWhisperWithSnapshot,
  deriveAddonKey,
  deriveBotMessageKey,
  deriveBotMessageSecret,
  encodeNode,
  encryptAddon,
  encryptBotMessage,
  encryptWithSnapshot,
  expandAppStateKeys,
  generateContentMac,
  generateIdentityKeyPair,
  generateIndexMac,
  generateKeyPair,
  generatePatchMac,
  generatePreKey,
  generateRegistrationId,
  generateSignedPreKey,
  generateSnapshotMac,
  getEnabledFeatures,
  getPublicFromPrivateKey,
  getWAConnHeader,
  hasLogger,
  hkdf,
  importLegacySessionRecordV1,
  initSync,
  logMessage,
  md5,
  processAppStatePatch,
  processAppStateSnapshot,
  processBundleWithSnapshot,
  projectLegacySenderKeyRecordV1,
  projectLegacySessionRecordV1,
  readSessionSkippedKeyLimit,
  setLogger,
  updateLogger,
  verifySignature
});
