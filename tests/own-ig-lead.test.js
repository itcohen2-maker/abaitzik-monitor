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
fs.rmSync(d, { recursive: true, force: true });
console.log('ok own-ig-lead');
