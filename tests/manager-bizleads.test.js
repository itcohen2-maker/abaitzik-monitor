'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { bizLeadsItem } = require('../lib/manager.js');

const NOW = Date.parse('2026-11-14T08:00:00Z');
test('bizLeadsItem: a lead still new after two hours is named on the card', () => {
  const it = bizLeadsItem([
    { kind: 'lead', name: 'אופירה', status: 'חדש', at: '2026-11-12T22:13:56Z' },
    { kind: 'lead', name: 'טרי', status: 'חדש', at: '2026-11-14T07:30:00Z' },
    { kind: 'lead', name: 'בדיקה', status: 'חדש', at: '2026-11-10T07:30:00Z', test: true },
    { kind: 'customer', name: 'סגור', status: 'נסגר', at: '2026-11-01T07:30:00Z' },
  ], NOW);
  assert.strictEqual(it.st, 'warn');
  assert.match(it.t, /ליד אחד/);
  // 14.11.2026 (3c4d6766): the hour each lead came in is on the card too
  assert.match(it.sub, /אופירה \(הגיע 13\.11 בשעה 00:13, אתמול\)/);
  assert.doesNotMatch(it.sub, /טרי|בדיקה|סגור/);
});
test('bizLeadsItem: the day to get back has come', () => {
  const it = bizLeadsItem([{ kind: 'lead', name: 'דנה', status: 'בשיחה', at: '2026-11-01T07:30:00Z', nextAt: '2026-11-14' }], NOW);
  assert.match(it.sub, /הגיע היום לחזור: דנה/);
});
test('bizLeadsItem: nothing waiting', () => {
  const it = bizLeadsItem([{ kind: 'lead', name: 'דנה', status: 'בשיחה', at: '2026-11-01T07:30:00Z', nextAt: '2026-11-20' }], NOW);
  assert.strictEqual(it.st, 'done');
});
test('bizLeadsItem: an own number is a test and is not counted', () => {
  const it = bizLeadsItem([{ kind: 'lead', name: 'אני', phone: '050', status: 'חדש', at: '2026-11-10T07:30:00Z' }], NOW, (t) => /050/.test(t));
  assert.strictEqual(it.st, 'done');
});

test('bizLeadsItem: a reminder at 00:30 Israel time is due on that Israel day, not the UTC day before', () => {
  // 2026-11-14T22:30Z is 15.11 00:30 in Israel; NOW is 14.11
  const it = bizLeadsItem([{ kind: 'lead', name: 'דנה', status: 'בשיחה', at: '2026-11-01T07:30:00Z', nextAt: '2026-11-14T22:30:00.000Z' }], NOW);
  assert.strictEqual(it.st, 'done');
  const it2 = bizLeadsItem([{ kind: 'lead', name: 'דנה', status: 'בשיחה', at: '2026-11-01T07:30:00Z', nextAt: '2026-11-13T22:30:00.000Z' }], NOW);
  assert.match(it2.sub, /הגיע היום לחזור: דנה/);
});

// 25.11.2026: a trial signup still 'חדש' is not a lead to call back, so it is not on the card as not handled
test('bizLeadsItem: a trial signup that is still new is not on the card', () => {
  const it = bizLeadsItem([{ kind: 'lead', name: 'Shir', status: 'חדש', source: 'signup', at: '2026-11-14T07:30:00Z' }], NOW);
  assert.strictEqual(it.st, 'done');
});

test('bizLeadsItem: a day that already passed says which day, not "today"', () => {
  // 20.11.2026: Ofira was due 16.11 and showed as "הגיע היום לחזור"
  const it = bizLeadsItem([
    { kind: 'lead', name: 'אופירה', status: 'בשיחה', at: '2026-11-12T22:13:56.953Z', nextAt: '2026-11-11' },
    { kind: 'lead', name: 'דנה', status: 'בשיחה', at: '2026-11-01T07:30:00Z', nextAt: '2026-11-14' },
  ], NOW);
  assert.strictEqual(it.st, 'warn');
  assert.doesNotMatch(it.sub, /הגיע היום לחזור: אופירה/);
  assert.match(it.sub, /היה אמור לחזור כבר: אופירה \(ב11\.11\)/);
  assert.match(it.sub, /הגיע היום לחזור: דנה/);
});
