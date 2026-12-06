#!/usr/bin/env node
'use strict';

// Shortens long comments in the project's JavaScript files.
//
//   node tools/shorten-comments.js            report what would change
//   node tools/shorten-comments.js --write    rewrite the files
//   node tools/shorten-comments.js --write lib/Client.js
//
// A comment of MIN_LINES lines or more is cut down to its first sentence.
// Short comments, comments after code, commented-out code and directives are
// left alone. Each file is checked before it is written: with comments
// removed, its tokens must be exactly what they were.

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const acorn = require('acorn');

const ROOT = path.resolve(__dirname, '..');
const MIN_LINES = 4;
const WIDTH = 80;

const SKIP = [
  /^lib\/signal\/libsignal\//,
  /^lib\/signal\/core\//,
  /^examples\//,
  /^node_modules\//,
];

const KEEP = /eslint|@ts-|istanbul|c8 ignore|SPDX|copyright|@license|@preserve|#__PURE__|prettier-ignore/i;
const ABBREV = /(?:\be\.g|\bi\.e|\betc|\bvs|\bcf|\bNo|\bapprox|\bincl)\.$/i;
const DECOR = /^[\s─━═\-=*#~_]*[─━═]{2,}[\s─━═\-=*#~_]*$|^[─━═\-=]{3,}\s*(.*?)\s*[─━═\-=]*$/;

function parseComments(src) {
  const comments = [];
  const opts = (type) => ({
    ecmaVersion: 'latest',
    sourceType: type,
    allowHashBang: true,
    allowReturnOutsideFunction: true,
    onComment: (block, text, start, end) => comments.push({ block, text, start, end }),
  });
  try {
    acorn.parse(src, opts('script'));
  } catch {
    comments.length = 0;
    acorn.parse(src, opts('module'));
  }
  return comments;
}

function tokens(src) {
  for (const type of ['script', 'module']) {
    try {
      const out = [];
      for (const t of acorn.tokenizer(src, { ecmaVersion: 'latest', sourceType: type, allowHashBang: true })) {
        out.push(t.type.label + ':' + (t.value === undefined ? '' : String(t.value)));
      }
      return out.join('\n');
    } catch { /* try the other source type */ }
  }
  throw new Error('cannot tokenize');
}

function lineStart(src, i) { return src.lastIndexOf('\n', i - 1) + 1; }
function lineEnd(src, i) { const n = src.indexOf('\n', i); return n === -1 ? src.length : n; }

// Own-line comments only; runs of // lines on consecutive lines form one group.
function groupComments(src, comments) {
  const groups = [];
  for (const c of comments) {
    const ls = lineStart(src, c.start);
    if (!/^[ \t]*$/.test(src.slice(ls, c.start))) continue;          // code before it
    if (!/^[ \t]*$/.test(src.slice(c.end, lineEnd(src, c.end)))) continue; // code after it
    const indent = src.slice(ls, c.start);
    const last = groups[groups.length - 1];
    if (!c.block && last && !last.block && last.indent === indent &&
        /^[ \t]*\n[ \t]*$/.test(src.slice(last.end, c.start))) {
      last.items.push(c);
      last.end = c.end;
    } else {
      groups.push({ block: c.block, indent, start: c.start, end: c.end, items: [c] });
    }
  }
  return groups;
}

function looksLikeCode(lines) {
  const body = lines.map(l => l.trim()).filter(Boolean);
  if (!body.length) return false;
  const code = body.filter(l =>
    /[;{}]$/.test(l) || /^(const|let|var|if|for|while|return|await|function|async|class|module\.exports|require\()\b/.test(l) ||
    /^[\w$.]+\(.*\);?$/.test(l));
  return code.length / body.length > 0.3;
}

function firstSentence(text) {
  const re = /[.!?](?=\s|$)/g;
  let m;
  while ((m = re.exec(text))) {
    const head = text.slice(0, m.index + 1);
    if (ABBREV.test(head)) continue;
    if (/\.\.\.$/.test(head)) continue;
    return head.trim();
  }
  return text.trim();
}

function wrap(text, width) {
  const words = text.split(/\s+/).filter(Boolean);
  const out = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > width) { out.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) out.push(cur);
  return out;
}

// Paragraphs of a comment's text, each a single line of prose.
function paragraphs(lines) {
  const paras = [];
  let cur = [];
  for (const l of lines) {
    if (!l.trim()) { if (cur.length) paras.push(cur); cur = []; } else cur.push(l.trim());
  }
  if (cur.length) paras.push(cur);
  return paras;
}

function summarize(lines) {
  const paras = paragraphs(lines);
  if (!paras.length) return null;
  const out = [];
  let i = 0;
  const first = paras[0];
  if (first.length === 1 && DECOR.test(first[0])) {
    const title = first[0].replace(/^[\s─━═\-=*#~_]+|[\s─━═\-=*#~_]+$/g, '').trim();
    if (title) out.push({ title });
    i = 1;
  }
  if (i < paras.length) out.push({ text: firstSentence(paras[i].join(' ')) });
  return out;
}

// True when the summary keeps every word: then there is nothing to shorten.
function keepsAll(parts, lines) {
  const norm = (t) => t.replace(/[\s─━═\-=*#~_]+/g, ' ').trim();
  const kept = parts.map(p => p.title || p.text).join(' ');
  return norm(kept) === norm(lines.join(' '));
}

function renderLine(parts, indent) {
  const width = Math.max(40, WIDTH - indent.length - 3);
  const lines = [];
  for (const p of parts) {
    if (p.title) lines.push(indent + '// ' + p.title);
    else for (const l of wrap(p.text, width)) lines.push(indent + '// ' + l);
  }
  return lines.join('\n');
}

function shortenLineGroup(src, g) {
  const lines = g.items.map(c => c.text.replace(/^ ?/, ''));
  if (lines.length < MIN_LINES) return null;
  if (lines.some(l => KEEP.test(l)) || looksLikeCode(lines)) return null;
  const parts = summarize(lines);
  if (!parts || !parts.length || keepsAll(parts, lines)) return null;
  return renderLine(parts, g.indent);
}

function shortenBlock(src, g) {
  const c = g.items[0];
  const raw = c.text.split('\n');
  if (raw.length < MIN_LINES) return null;
  if (KEEP.test(c.text)) return null;
  const jsdoc = c.text.startsWith('*');
  const body = raw.map(l => l.replace(/^\s*\*?\s?/, '').replace(/\s+$/, ''));
  if (jsdoc) body[0] = body[0].replace(/^\*\s?/, '');
  const tagAt = body.findIndex(l => /^@\w/.test(l.trim()));
  const prose = tagAt === -1 ? body : body.slice(0, tagAt);
  const tags = tagAt === -1 ? [] : body.slice(tagAt).filter((l, i, a) => l.trim() || (i && i < a.length - 1));
  if (looksLikeCode(prose)) return null;
  const parts = summarize(prose) || [];
  if (keepsAll(parts, prose)) return null;
  const width = Math.max(40, WIDTH - g.indent.length - 3);
  const text = [];
  for (const p of parts) {
    if (p.title) text.push(p.title);
    else text.push(...wrap(p.text, width));
  }
  while (tags.length && !tags[tags.length - 1].trim()) tags.pop();
  const all = text.concat(text.length && tags.length ? [''] : [], tags);
  if (!all.length) return null;
  const open = jsdoc ? '/**' : '/*';
  if (all.length === 1 && (g.indent + open + ' ' + all[0] + ' */').length <= WIDTH) {
    return g.indent + open + ' ' + all[0] + ' */';
  }
  return [g.indent + open, ...all.map(l => g.indent + ' *' + (l ? ' ' + l : '')), g.indent + ' */'].join('\n');
}

function processFile(rel, write) {
  const file = path.join(ROOT, rel);
  const src = fs.readFileSync(file, 'utf8');
  const groups = groupComments(src, parseComments(src));
  const edits = [];
  for (const g of groups) {
    const next = g.block ? shortenBlock(src, g) : shortenLineGroup(src, g);
    if (next === null) continue;
    const start = lineStart(src, g.start);
    const end = g.end;
    const before = src.slice(start, end);
    if (next === before) continue;
    edits.push({ start, end, next, before });
  }
  if (!edits.length) return { rel, groups: 0, removed: 0 };
  let out = src;
  for (const e of edits.slice().reverse()) out = out.slice(0, e.start) + e.next + out.slice(e.end);
  if (tokens(out) !== tokens(src)) throw new Error(rel + ': code changed, not writing');
  const removed = src.split('\n').length - out.split('\n').length;
  if (write) fs.writeFileSync(file, out);
  return { rel, groups: edits.length, removed, sample: edits[0] };
}

function main() {
  const argv = process.argv.slice(2);
  const write = argv.includes('--write');
  const given = argv.filter(a => !a.startsWith('--'));
  const files = given.length
    ? given.map(f => path.relative(ROOT, path.resolve(f)))
    : execSync("git ls-files '*.js' '*.cjs' '*.mjs'", { cwd: ROOT, encoding: 'utf8' }).trim().split('\n');
  let groups = 0, removed = 0, changed = 0;
  for (const rel of files) {
    if (SKIP.some(re => re.test(rel))) continue;
    const r = processFile(rel, write);
    if (!r.groups) continue;
    changed++; groups += r.groups; removed += r.removed;
    console.log(`${String(r.groups).padStart(4)} comments  -${String(r.removed).padStart(4)} lines  ${rel}`);
  }
  console.log(`\n${groups} comments in ${changed} files, ${removed} lines ${write ? 'removed' : 'would be removed (dry run; pass --write)'}`);
}

main();
