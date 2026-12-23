'use strict';

// The examples of the docs have to be ones a reader can paste: they parse, they
// take from whalibmob only what it exports, and they call methods it has.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');
const vm     = require('node:vm');
const wa     = require('../index.js');

const ROOT  = path.join(__dirname, '..');
const FILES = ['README.md', 'Brasil.md', ...fs.readdirSync(path.join(ROOT, 'docs'))
  .filter(f => f.endsWith('.md')).map(f => 'docs/' + f)];

function snippets(lang) {
  const out = [];
  for (const file of FILES) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const m of text.matchAll(new RegExp('^( *(?:> ?)?)```' + lang + '\\n([\\s\\S]*?)^ *(?:> ?)?```', 'gm'))) {
      const quote = m[1].trimStart().startsWith('>');
      out.push({
        at:   file + ':' + text.slice(0, m.index).split('\n').length,
        code: quote ? m[2].replace(/^ *> ?/gm, '') : m[2]
      });
    }
  }
  return out;
}

test('whalibmob exports every name the docs take from it', () => {
  let seen = 0;
  for (const { at, code } of snippets('js')) {
    for (const m of code.matchAll(/(?:const|import)\s*\{([^}]*)\}\s*(?:=\s*require\(|from\s*)['"]whalibmob['"]/g)) {
      for (const name of m[1].replace(/\/\/.*$/gm, '').split(',').map(s => s.trim().split(/\s*(?::|\bas\b)\s*/)[0]).filter(Boolean)) {
        assert.ok(name in wa, `${at}: ${name}`);
        seen++;
      }
    }
  }
  assert.ok(seen > 50);
});

test('the client has every method the docs call on it', () => {
  const client = new wa.WhalibmobClient({ sessionDir: path.join(ROOT, 'no-such-dir') });
  let seen = 0;
  for (const { at, code } of snippets('js')) {
    for (const m of code.matchAll(/\bclient\.(\w+)\(/g)) {
      assert.equal(typeof client[m[1]], 'function', `${at}: client.${m[1]}()`);
      seen++;
    }
  }
  assert.ok(seen > 200);
});

test('the js examples of the docs parse', () => {
  let seen = 0;
  for (const { at, code } of snippets('js')) {
    const body = code.replace(/^import .*$/gm, '').replace(/^export (default )?/gm, '');
    // An object's shape written out ("{ id: string, … }") is not a program.
    if (/^\s*(?:\/\/.*\n\s*)*\{/.test(body)) continue;
    assert.doesNotThrow(() => new vm.Script('(async () => {\n' + body + '\n})', { filename: at }), at);
    seen++;
  }
  assert.ok(seen > 100);
});
