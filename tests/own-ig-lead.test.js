'use strict';
// 18.12.2026: "בדיקה" from candle.times (his own account) became a lead. Run: node tests/own-ig-lead.test.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const L = require('../lib/leads.js');
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'own-ig-'));
const f = (o) => Object.assign({ src: 'ig-dm', key: 'm:1', name: 'candle.times', text: 'בדיקה', at: '2026-12-18T07:25:31+0000' }, o);
let updates = 0;
assert.strictEqual(L.addFound(d, f()), null, 'his own account is not a lead');
assert.strictEqual(L.addFound(d, f({ src: 'ig-comment', key: 'igc:1', name: '@AbaItzik' })), null, 'nor his comment');
assert.ok(L.addFound(d, f({ key: 'm:2', name: 'candle.times2', text: 'כמה עולה אתר?' })), 'a similar name is a real person');
assert.ok(L.addFound(d, f({ src: 'messenger', key: 'm:3' })), 'only the Instagram sources');
assert.strictEqual(L.addFound(d, f({ key: 'm:3' }), () => updates++), null);
assert.strictEqual(updates, 0, 'no alert for a further message of his');
// 20.12.2026: a comment under an ad and then a private message with a phone: one lead, with the phone
const c1 = L.addFound(d, f({ src: 'ig-comment', key: 'igc:9', name: 'some.user8', text: 'כמה עולה משחק כזה?' }));
assert.ok(c1);
assert.strictEqual(L.addFound(d, f({ src: 'ig-comment', key: 'igc:10', name: 'other.user', text: 'משחק' })), null, 'a keyword of a reel is not a lead');
assert.ok(L.addFound(d, f({ src: 'ig-comment', key: 'igc:11', name: 'eran.x', text: 'פרטים' })), 'asking for details is a lead');
assert.strictEqual(L.addFound(d, f({ key: 'dm-own:instagram:some.user8', name: '@some.user8', text: '050-1234567', phone: '050-1234567' })), null, 'the same person is not a second lead');
assert.strictEqual(L.readAll(d).find((x) => x.id === c1.id).phone, '050-1234567');
assert.strictEqual(L.isNew(d, f({ key: 'm:77', name: '@some.user8', text: 'כמה עולה?' })), false);
fs.rmSync(d, { recursive: true, force: true });
console.log('ok own-ig-lead');
