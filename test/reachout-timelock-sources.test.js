'use strict';

// A query that answers "not active" right after the server pushed a restriction
// with an end must not erase it: the two were seen to disagree within 40 ms.

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { WhalibmobClient }       = require('../lib/Client');
const { parseTimelockPayload }  = require('../lib/ReachoutTimelock');

function client(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reachout-sources-'));
  const c = new WhalibmobClient({ sessionDir: dir, refreshVersion: false });
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return c;
}

const inSeconds = (ms) => String(Math.floor((Date.now() + ms) / 1000));

test('a query saying "not active" does not overwrite a notified restriction with a future end', (t) => {
  const c = client(t);
  const events = [];
  c.on('account_restriction', (e) => events.push(e));
  c._setReachoutTimelock(parseTimelockPayload({ is_active: true, time_enforcement_ends: inSeconds(3_600_000) }), 'notification');
  const answer = c._setReachoutTimelock(parseTimelockPayload({ is_active: false }), 'query');
  assert.equal(answer.active, true);
  assert.equal(c.getReachoutTimelock().active, true);
  assert.deepEqual(events.map((e) => [e.source, e.active]), [['notification', true]]);
});

test('a notification that lifts the restriction still clears it, and a query applies again afterwards', (t) => {
  const c = client(t);
  c._setReachoutTimelock(parseTimelockPayload({ is_active: true, time_enforcement_ends: inSeconds(3_600_000) }), 'notification');
  c._setReachoutTimelock(parseTimelockPayload({ is_active: false }), 'notification');
  assert.equal(c.getReachoutTimelock().active, false);
  c._setReachoutTimelock(parseTimelockPayload({ is_active: true, time_enforcement_ends: inSeconds(60_000) }), 'query');
  assert.equal(c.getReachoutTimelock().active, true);
  c._setReachoutTimelock(parseTimelockPayload({ is_active: false }), 'query');
  assert.equal(c.getReachoutTimelock().active, false, 'a restriction from a query is not protected');
});

test('a notified restriction without an end, or one that has ended, gives way to the query', (t) => {
  const c = client(t);
  c._setReachoutTimelock(parseTimelockPayload({ is_active: true }), 'notification');
  c._setReachoutTimelock(parseTimelockPayload({ is_active: false }), 'query');
  assert.equal(c.getReachoutTimelock().active, false);

  c._setReachoutTimelock(parseTimelockPayload({ is_active: true, time_enforcement_ends: inSeconds(-1_000) }), 'notification');
  c._setReachoutTimelock(parseTimelockPayload({ is_active: false }), 'query');
  assert.equal(c.getReachoutTimelock().active, false);
});
