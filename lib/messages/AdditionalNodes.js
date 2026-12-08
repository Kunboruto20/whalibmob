'use strict';

// Extra children a caller puts on the <message> stanza (`additionalNodes`).
// They may be BinaryNode instances or plain { tag, attrs, content } objects,
// the shape other WhatsApp libraries use; both come out as BinaryNode.

const { BinaryNode } = require('../BinaryNode');

function _fail(where, why) {
  throw new TypeError('additionalNodes' + where + ': ' + why);
}

function _attrs(attrs, where) {
  if (attrs === null || attrs === undefined) return {};
  if (typeof attrs !== 'object' || Array.isArray(attrs) || Buffer.isBuffer(attrs)) {
    _fail(where, 'attrs must be an object');
  }
  const out = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string') out[k] = v;
    else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') out[k] = String(v);
    else if (typeof v === 'object' && !Array.isArray(v) && v.user !== undefined) out[k] = v; // JID object
    else _fail(where, 'attribute "' + k + '" must be a string');
  }
  return out;
}

function _node(n, where) {
  if (!n || typeof n !== 'object' || Array.isArray(n) || Buffer.isBuffer(n)) {
    _fail(where, 'each node must be a BinaryNode or { tag, attrs, content }');
  }
  const tag = n instanceof BinaryNode ? n.description
    : (n.tag !== undefined ? n.tag : n.description);
  if (typeof tag !== 'string' || !tag) _fail(where, 'node needs a non-empty string tag');
  return new BinaryNode(tag, _attrs(n.attrs, where), _content(n.content, where + '.' + tag));
}

function _content(c, where) {
  if (c === null || c === undefined) return null;
  if (typeof c === 'string') return c;
  if (typeof c === 'number' || typeof c === 'bigint') return String(c);
  if (Buffer.isBuffer(c)) return c;
  if (c instanceof Uint8Array) return Buffer.from(c);
  if (Array.isArray(c)) return c.map((x, i) => _node(x, where + '[' + i + ']'));
  // A lone child node: written as a one-element list either way.
  if (typeof c === 'object') return [_node(c, where)];
  _fail(where, 'content must be a string, bytes, a node or a list of nodes');
}

/**
 * The caller's additionalNodes as a list of BinaryNode, or [] when none.
 * Throws TypeError on anything that would not encode into a valid stanza.
 */
function normalizeAdditionalNodes(nodes) {
  if (nodes === null || nodes === undefined) return [];
  const list = Array.isArray(nodes) ? nodes : [nodes];
  const out = [];
  list.forEach((n, i) => {
    if (n === null || n === undefined || n === false) return;
    out.push(_node(n, '[' + i + ']'));
  });
  return out;
}

module.exports = { normalizeAdditionalNodes };
