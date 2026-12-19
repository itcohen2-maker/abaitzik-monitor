'use strict';
// 19.12.2026: the daily report said 56 leads instead of 28 and counted a backup file as a person.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../camp-numbers.js');
const act = (o) => Object.keys(o).map((k) => ({ action_type: k, value: String(o[k]) }));
test('the same lead under several names is counted once', () => {
  assert.strictEqual(C.pixelLeads({ actions: act({ onsite_web_lead: 13, lead: 13, 'offsite_conversion.fb_pixel_lead': 13, offsite_lead_add_20_s_calls: 13 }) }), 13);
  assert.strictEqual(C.pixelLeads(undefined), 0);
});
test('a backup file, a test lead and a broken file are not leads', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'leads-'));
  const w = (f, o) => fs.writeFileSync(path.join(d, f), typeof o === 'string' ? o : JSON.stringify(o));
  w('a.json', { kind: 'lead', ref: 'pain-client' }); w('a.json.bak-9.12', { kind: 'lead', ref: 'pain-client' });
  w('b.json', { kind: 'lead', test: true }); w('c.json', '{'); w('.gitkeep', '');
  assert.strictEqual(C.readLeads(d).length, 1);
  fs.rmSync(d, { recursive: true });
});
test('chat: unique people, no bots, only these ads', () => {
  const b = { p: 'chat', r: 'x', app: 'Instagram', t: 10, e: 'step' };
  const ev = [{ ...b, v: 'a', x: '01_open|dev' }, { ...b, v: 'a', x: '01_open|dev' }, { ...b, v: 'a', x: '03_wa|dev' }, { ...b, v: 'a', e: 'cta', x: 'wa' }, { ...b, v: 'b', x: '01_open|dev', bot: true }, { ...b, v: 'c', r: 'other', x: '01_open|dev' }, { ...b, v: 'd', t: 1, x: '01_open|dev' }];
  assert.deepStrictEqual(C.chatCounts(ev, new Set(['x']), 5), { open: 1, wa: 1, sent: 0, more: 0 });
});
test('the report: a barely shown ad is not offered for stopping, a shown one is', () => {
  const row = (ref, imp, clicks, leads) => { const n = { spend: 20, clicks, imp, pixel: 0 }; return { ref, name: ref, campaign: 'ק', from: 0, all: n, day: n, week: n, leads }; };
  const t = C.report([row('aa', 257, 0, 0), row('bb', 5000, 0, 0), row('cc', 9000, 200, 5), row('dd', 3000, 60, 0)], { open: 1, wa: 1, sent: 0, more: 0 });
  assert.ok(!/לשקול עצירה של aa/.test(t)); assert.ok(/מוקדם לשפוט.*aa/.test(t));
  assert.ok(/לשקול עצירה של bb/.test(t)); assert.ok(/להשאיר את cc/.test(t)); assert.ok(/dd: 60 לחיצות בלי ליד/.test(t));
  assert.ok(!/[-‐‑–—|]/.test(t));
});
