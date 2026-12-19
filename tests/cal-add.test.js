'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { item } = require('../cal-add.js');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('a timed item and an all-day item are accepted, with an id Google allows', () => {
  const a = item({ title: 'בדיקה', date: '2026-12-20', time: '09:00' });
  assert.equal(a.minutes, 30); assert.match(a.eid, /^[0-9a-v]{5,}$/);
  assert.equal(item({ title: 'בדיקה', date: '2026-12-20' }).time, '');
});
test('a bad date, hour or empty title is refused', () => {
  for (const o of [{ title: '', date: '2026-12-20' }, { title: 'x', date: '2026-02-31' }, { title: 'x', date: 'ראשון' }, { title: 'x', date: '2026-12-20', time: '25:00' }]) assert.throws(() => item(o));
});
test('every way the calendar replaces itself marks the old sheet, so one press closes it', () => {
  const b = read('build.js'), s = b.slice(b.indexOf('function calSheet('), b.indexOf('function connSheet('));
  assert.equal((s.match(/close\(\);(return )?calSheet\(/g) || []).length, 4);
  assert.equal((s.match(/w\.setAttribute\('data-replaced','1'\);close\(\);(return )?calSheet\(/g) || []).length, 4);
});
