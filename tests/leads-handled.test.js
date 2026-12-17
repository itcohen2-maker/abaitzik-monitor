'use strict';
/*
  16.12.2026, Itzik: "למה הליד לא מעודכן. יש מספרים שונים והליד ברשימה היה נראה כאילו לא התייחסו אליו".
  Tamara: he wrote "פגישה מחר ב 12:30" on the lead, and the list still said "לחזור אליו" in red, the 📋 לטיפול item
  stayed open, and the morning report counted 8 open leads (4 of them comments on posts) against 3 on the board.
  A note on a lead is handling it: it closes the lead's 📋 לטיפול items, replaces a default next step, and a day and
  hour in the note become the lead's reminder. A lead that is closed or lost leaves 📋 לטיפול too.
*/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const L = require('../lib/leads.js');
const H = require('../lib/handle.js');
const A = require('../lib/alarms.js');

const NOW = Date.parse('2026-12-15T15:30:00Z'); // 15.12 17:30 in Israel
function tmp(over) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ldhandled-'));
  fs.mkdirSync(path.join(d, 'biz', 'biz'), { recursive: true });
  const r = Object.assign({ id: 'biz-20261215101733-site', kind: 'lead', name: 'תמרה', phone: '0520000000', status: 'חדש', note: 'מהצ׳אט באתר',
    next: 'לחזור אליו', nextAt: '2026-12-15', at: '2026-12-15T10:17:33.849Z', updatedAt: '2026-12-15T10:17:33.849Z', source: 'site' }, over || {});
  fs.writeFileSync(path.join(d, 'biz', 'biz', r.id + '.json'), JSON.stringify(r));
  H.add(d, { key: 'lead:' + r.at, kind: 'lead', who: r.name, title: 'ליד חדש מהאתר, לחזור אליו', link: 'biz', bizId: r.id });
  return d;
}
const rec = (d) => L.readAll(d)[0];
const rm = (d) => fs.rmSync(d, { recursive: true, force: true });

test('a note with a day and an hour becomes the next step and the reminder, and closes the item in לטיפול', () => {
  const d = tmp();
  try {
    assert.strictEqual(H.open(d).length, 1);
    const res = L.apply(d, 'ליד [biz-20261215101733-site]: הערה פגישה מחר ב 12:30', NOW);
    assert.strictEqual(res.ok, true);
    const r = rec(d);
    assert.strictEqual(r.status, 'בשיחה');
    assert.strictEqual(r.next, 'פגישה ב 16.12 ב 12:30');
    assert.strictEqual(r.nextAt, '2026-12-16T10:30:00.000Z', 'the meeting itself, 12:30 in Israel');
    assert.ok(r.note.endsWith('15.12: פגישה מחר ב 12:30'), 'his own words stay in the note');
    const al = A.list(d).filter(A.isOpen);
    assert.strictEqual(al.length, 1);
    assert.strictEqual(al[0].lead, r.id);
    assert.strictEqual(al[0].due, '2026-12-16T10:00:00.000Z', 'a meeting is reminded half an hour before');
    assert.ok(al[0].text.includes('תמרה') && al[0].text.includes('12:30'));
    assert.strictEqual(H.open(d).length, 0, 'he wrote on the lead: it is handled');
  } finally { rm(d); }
});

test('a plain note replaces a default next step and keeps the day to get back', () => {
  const d = tmp();
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: הערה התקשרתי, אין מענה', NOW);
    const r = rec(d);
    assert.strictEqual(r.next, 'התקשרתי, אין מענה');
    assert.strictEqual(r.nextAt, '2026-12-15');
    assert.strictEqual(A.list(d).length, 0);
    assert.strictEqual(H.open(d).length, 0);
  } finally { rm(d); }
});

test('a plain note never replaces a next step he wrote himself', () => {
  const d = tmp({ next: 'לשלוח הצעת מחיר', status: 'בשיחה' });
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: הערה דיברנו', NOW);
    assert.strictEqual(rec(d).next, 'לשלוח הצעת מחיר');
  } finally { rm(d); }
});

test('an hour that already passed makes no reminder', () => {
  const d = tmp();
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: הערה דיברנו היום ב 09:00', NOW);
    const r = rec(d);
    assert.strictEqual(r.nextAt, '2026-12-15');
    assert.strictEqual(A.list(d).length, 0);
  } finally { rm(d); }
});

test('a date and an hour in the note are read too, a call is reminded on the hour', () => {
  const d = tmp();
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: הערה להתקשר ב 18.12 ב 10:00', NOW);
    const r = rec(d);
    assert.strictEqual(r.nextAt, '2026-12-18T08:00:00.000Z');
    assert.strictEqual(A.list(d).filter(A.isOpen)[0].due, '2026-12-18T08:00:00.000Z');
    assert.strictEqual(r.next, 'להתקשר ב 18.12 ב 10:00');
  } finally { rm(d); }
});

test('a lost or closed lead leaves לטיפול and has no default next step', () => {
  const d = tmp();
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: סטטוס אבד', NOW);
    assert.strictEqual(H.open(d).length, 0);
    assert.strictEqual(rec(d).next, '');
  } finally { rm(d); }
  const d2 = tmp();
  try {
    L.apply(d2, 'ליד [biz-20261215101733-site]: הערה לא מעוניין', NOW);
    assert.strictEqual(rec(d2).status, 'אבד');
    assert.strictEqual(H.open(d2).length, 0);
    assert.strictEqual(rec(d2).next, '');
  } finally { rm(d2); }
});

test('a deleted lead leaves לטיפול', () => {
  const d = tmp();
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: מחיקה', NOW);
    assert.strictEqual(H.open(d).length, 0);
  } finally { rm(d); }
});

test('the morning list of open leads never counts a comment on a post (10.12.2026)', () => {
  const d = tmp({ id: 'biz-20261210031705-post', name: 'מגיב', source: 'post-comment', next: '', nextAt: '', last: 'קונה עכשיו' });
  try {
    assert.deepStrictEqual(require('../lib/leads-open.js').lines(d, NOW), []);
  } finally { rm(d); }
});

test('the manager does not say a new lead waits once it is in a conversation', () => {
  const M = require('../lib/manager.js');
  const lead = { kind: 'lead', name: 'תמרה', phone: '0520000000', at: '2026-12-15T10:17:33.849Z', status: 'בשיחה' };
  assert.strictEqual(M.leadsItem([], [], NOW, () => false, [lead]).st, 'done');
  assert.strictEqual(M.leadsItem([], [], NOW, () => false, [Object.assign({}, lead, { status: 'חדש' })]).st, 'warn');
});

test('a day that already passed in a note is no plan: no reminder a year ahead', () => {
  const d = tmp();
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: הערה נפגשנו ב 10.12 ב 14:00', NOW);
    assert.strictEqual(A.list(d).length, 0);
    assert.strictEqual(rec(d).nextAt, '2026-12-15');
  } finally { rm(d); }
});

test('a step and a coming reminder he set himself are not replaced by a note with an hour', () => {
  const d = tmp({ next: 'לשלוח הצעת מחיר', nextAt: '2026-12-20T08:00:00.000Z', remText: 'הצעה לתמרה', status: 'בשיחה' });
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: הערה אמרה שתתקשר מחר ב 10:00', NOW);
    const r = rec(d);
    assert.strictEqual(r.next, 'לשלוח הצעת מחיר');
    assert.strictEqual(r.nextAt, '2026-12-20T08:00:00.000Z');
    assert.strictEqual(r.remText, 'הצעה לתמרה');
    assert.strictEqual(A.list(d).length, 0);
  } finally { rm(d); }
});

test('the manager counts a site lead once: its chat line never comes back when the record is already in a conversation', () => {
  const M = require('../lib/manager.js');
  const at = '2026-12-15T10:17:33.849Z';
  const chat = [{ heldWhy: 'lead', at, text: 'ליד מהאתר' }];
  assert.strictEqual(M.leadsItem(chat, [], NOW, () => false, [{ kind: 'lead', name: 'תמרה', at, status: 'בשיחה' }]).st, 'done');
  assert.strictEqual(M.leadsItem(chat, [], NOW, () => false, []).st, 'warn', 'a chat line with no record still counts');
});

// 17.12.2026, Itzik: "הפולו-אפ לא ברור". Tal's card sent "צעד הבא | לחזור אליו | 2026-12-24" and the step became that whole
// line while the date stayed 12.12. The follow up now sets the step, the day with a 09:00 reminder, and a history line.
test('a follow up from the card sets the step, the day and a reminder, and writes a line in the history', () => {
  const d = tmp({ status: 'בשיחה' });
  try {
    const res = L.apply(d, 'ליד [biz-20261215101733-site]: צעד הבא | פולואפ 1 | 2026-12-22', NOW);
    assert.strictEqual(res.ok, true);
    const r = rec(d);
    assert.strictEqual(r.next, 'פולואפ 1');
    assert.strictEqual(r.nextAt, '2026-12-22T07:00:00.000Z', '09:00 in Israel');
    assert.match(r.note, /15\.12: 🔜 פולואפ 1 ב 22\.12$/);
    const al = A.list(d).filter((a) => a.lead === r.id && !a.sentAt);
    assert.strictEqual(al.length, 1);
    assert.match(al[0].text, /פולואפ 1/);
    assert.strictEqual(H.open(d).length, 0);
  } finally { rm(d); }
});

test('a follow up with no day keeps the step only', () => {
  const d = tmp({ status: 'בשיחה' });
  try {
    L.apply(d, 'ליד [biz-20261215101733-site]: צעד הבא | לשלוח הצעה | -', NOW);
    const r = rec(d);
    assert.strictEqual(r.next, 'לשלוח הצעה');
    assert.match(r.note, /🔜 לשלוח הצעה$/);
  } finally { rm(d); }
});
