'use strict';
// 13.12.2026: a note or a follow up written on a lead's card is saved by lib/lead-note.js, not by a model.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../lib/lead-note.js');

function tmp() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'leadnote-'));
  fs.mkdirSync(path.join(d, 'biz', 'biz'), { recursive: true });
  fs.writeFileSync(path.join(d, 'biz', 'biz', 'biz-1.json'), JSON.stringify({ id: 'biz-1', name: 'דנה', note: 'ראשונה', next: '', nextAt: '' }));
  return d;
}

test('parses a note with several lines', () => {
  assert.deepStrictEqual(L.parse('ליד [biz-1]: הערה שורה\nשנייה'), { id: 'biz-1', kind: 'note', note: 'שורה\nשנייה' });
});

test('parses a follow up with and without a date', () => {
  assert.deepStrictEqual(L.parse('ליד [biz-1]: צעד הבא | פולואפ 2 | 2026-12-16'), { id: 'biz-1', kind: 'next', next: 'פולואפ 2', nextAt: '2026-12-16' });
  assert.deepStrictEqual(L.parse('ליד [biz-1]: צעד הבא | לחזור אליו | -'), { id: 'biz-1', kind: 'next', next: 'לחזור אליו', nextAt: '' });
});

test('other messages are not taken', () => {
  assert.strictEqual(L.parse('עדכון עסק: דנה: בשיחה'), null);
  assert.strictEqual(L.parse('ליד [biz-1]: הערה'), null);
});

test('note is appended and the record keeps its other fields', () => {
  const d = tmp();
  const res = L.apply(d, L.parse('ליד [biz-1]: הערה חדשה'), Date.parse('2026-12-13T19:00:00Z'));
  assert.strictEqual(res.ok, true);
  const r = JSON.parse(fs.readFileSync(path.join(d, 'biz', 'biz', 'biz-1.json'), 'utf8'));
  assert.strictEqual(r.note, 'ראשונה\nחדשה');
  assert.strictEqual(r.name, 'דנה');
  assert.strictEqual(r.updatedAt, '2026-12-13T19:00:00.000Z');
});

test('follow up sets next and nextAt', () => {
  const d = tmp();
  L.apply(d, L.parse('ליד [biz-1]: צעד הבא | מחכה לתשובה | 2026-12-16'));
  const r = JSON.parse(fs.readFileSync(path.join(d, 'biz', 'biz', 'biz-1.json'), 'utf8'));
  assert.strictEqual(r.next, 'מחכה לתשובה');
  assert.strictEqual(r.nextAt, '2026-12-16');
});

test('unknown lead answers not found and writes nothing', () => {
  const d = tmp();
  const res = L.apply(d, L.parse('ליד [biz-9]: הערה x'));
  assert.strictEqual(res.ok, false);
});
