'use strict';
// 18.12.2026: 9 of the "10 leads" were people asking for a reel's text. Run: node tests/dm-lead.test.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const D = require('../lib/dm-lead.js'), L = require('../lib/leads.js');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dm-lead-'));
let k = 0;
const f = (text, o) => Object.assign({ src: 'ig-dm', key: 'm:' + (++k), name: 'p' + k, text, at: '2026-12-17T08:59:17+0000' }, o);
// the real messages of 17.12
['חשוד', 'היכל', '.', '', 'אתה יכול לשלוח לי את הנוסח', 'אתה יכול לשלוח לי את החשוד כי זה לא שולח בתגובות', 'מה המצב אשמח לקהל את הטקסט המלא',
  'שלח לי את הקישור', 'Following', 'תמלול', 'אחי אני עוקב'].forEach((t) => assert.strictEqual(L.addFound(d, f(t)), null, 'not a lead: ' + t));
// real ones must never be lost
['כמה עולה לבנות אפליקציה?', 'פרטים', 'אני צריך אתר לעסק שלי', 'ראיתי את הסרטון חשוד, אפשר לדבר על פרויקט?', '0501234567',
  'יש לי משהו שאני רוצה להראות לכם', 'how much for a website'].forEach((t) => assert.ok(L.addFound(d, f(t)), 'a lead: ' + t));
assert.ok(L.addFound(d, f('חשוד', { phone: '0501234568' })), 'a phone is always a lead');
assert.ok(L.addFound(d, f('היי', { src: 'messenger' })), 'an ad chat in Messenger that opens with hi stays a lead');
assert.ok(L.addFound(d, f('טופס "נוסח"', { src: 'leadform' })), 'a Meta form is always a lead');
// held once, written down, and a later question makes the lead
const a = f('חשוד'); assert.strictEqual(L.addFound(d, a), null); assert.ok(D.read(d).held[a.key], 'held is written down');
assert.ok(L.addFound(d, Object.assign({}, a, { text: 'כמה עולה אצלכם מערכת?' })), 'the next message is checked again');
// the bot of another creator, also when its text speaks of business; a phone still wins
assert.strictEqual(L.addFound(d, f('did you try it? Which background are you going for?', { bot: true })), null);
assert.strictEqual(L.addFound(d, f('grow your business with my app', { bot: true })), null);
assert.ok(L.addFound(d, f('call me', { bot: true, phone: '0501234569' })));
// the burst brake
const many = Array.from({ length: D.BURST }, () => f('יש לי משהו להגיד לכם'));
assert.strictEqual(D.burst(many), true); assert.strictEqual(D.burst(many.slice(1)), false);
assert.strictEqual(D.burst(many.map((x) => Object.assign({}, x, { phone: '0501234567' }))), false, 'people with a phone are never braked');
assert.strictEqual(L.isNew(d, many[0]), true); assert.strictEqual(L.isNew(d, f('חשוד')), false); assert.ok(!L.readAll(d).some((x) => x.srcKey === many[0].key), 'isNew writes nothing');
fs.rmSync(d, { recursive: true, force: true });
console.log('ok dm-lead');
// 18.12.2026: no call back falls on a Saturday
assert.strictEqual(L.workDay(Date.parse('2026-12-18T14:25:00Z')), '2026-12-20', 'Friday goes to Sunday');
assert.strictEqual(L.workDay(Date.parse('2026-12-17T14:25:00Z')), '2026-12-18'); assert.strictEqual(L.workDay(Date.parse('2026-12-19T10:00:00Z')), '2026-12-20');
console.log('ok no-saturday');
