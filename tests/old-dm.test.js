'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const H = require('../lib/handle.js');

test('only old private messages close by themselves', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'olddm-'));
  const now = Date.parse('2026-12-27T10:00:00Z');
  const add = (key, kind, at) => H.add(d, { key, kind, who: 'x', title: key, at });
  add('dm:old', 'other', '2026-12-20T10:00:00Z');
  add('dm:new', 'other', '2026-12-26T10:00:00Z');
  add('dm:lead', 'lead', '2026-12-01T10:00:00Z');
  add('form:old', 'form', '2026-12-01T10:00:00Z');
  assert.strictEqual(H.closeOldDms(d, now), 1);
  assert.deepStrictEqual(H.open(d).map((r) => r.key).sort(), ['dm:lead', 'dm:new', 'form:old']);
  assert.strictEqual(H.closeOldDms(d, now), 0);
  fs.rmSync(d, { recursive: true });
});
