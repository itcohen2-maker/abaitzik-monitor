'use strict';
// 08.12.2026: a voice note whose transcript is only "תודה" needs no reply (it is not reported as missed);
// a voice note with a request still is. Same extraction as tests/signing-notice.test.js.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'worker.js'), 'utf8');
const body = src.match(/function thanksVoice[\s\S]*?\n\}/)[0] + '\n' + src.match(/function missedOf\(list, code, got\) \{[\s\S]*?\n\}/)[0];
const missedOf = new Function(body + '; return missedOf;')();

const thanks = { id: 'v1', from: 'itzik', auto: true, files: ['voice-20261208134501.m4a'], note: 'תמלול: תודה.', text: 'הודעה קולית מהמוניטור' };
const ask = { id: 'v2', from: 'itzik', auto: true, files: ['voice-20261208134530.m4a'], note: 'תמלול: תודה, תשלח לי את החשבונית', text: 'הודעה קולית' };

test('a voice note transcribed as only "תודה" is not reported as missed', () => {
  assert.deepStrictEqual(missedOf([thanks], 0, new Set()), []);
  assert.deepStrictEqual(missedOf([thanks], null, new Set()), []);
});

test('a voice note with a request is still reported when unanswered', () => {
  assert.deepStrictEqual(missedOf([ask], 0, new Set()).map((m) => m.id), ['v2']);
});
