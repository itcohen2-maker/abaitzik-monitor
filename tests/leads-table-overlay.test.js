'use strict';
/*
  22.12.2026, Itzik: the leads in his monitor and the leads page he shares with Tom are one and the same. In his
  copy every way in opens that page full screen; a customer's copy carries none of it. The address is private and
  never written here.
*/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'build.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = new Function(SRC.slice(SRC.indexOf('function jsStandIns('), SRC.indexOf('// 22.10, Itzik: the lecture tile')) + '; return cutFor;')();
const PAGE = SRC.slice(SRC.indexOf('function bizSheet(t0){') - 6000, SRC.indexOf("if(typeof t0!=='string')t0='';") + 400);
const lift = new Function('inst', 'require', SRC.slice(SRC.indexOf('function leadsHiddenHere('), SRC.indexOf('function newestLead(')) + '; return leadsTile;');

test('his copy: every way in opens the shared page; while its address is loading there is a waiting line, never the old board', () => {
  const own = cut({ name: 'abaitzik' }, PAGE);
  const start = own.indexOf('window.leadsTableOpen=function');
  assert.ok(start > 0, 'the overlay is in his build');
  const code = own.slice(start, own.indexOf("window.addEventListener('message'", start));
  const run = (D) => {
    const made = [], waits = [];
    const node = (tag) => { const n = { tag, kids: [], parts: {}, isConnected: false, setAttribute() {}, remove() { n.gone = true; },
      appendChild(c) { n.kids.push(c); c.isConnected = true; }, querySelector(s) { return n.parts[s] || (n.parts[s] = node(s)); } }; return n; };
    const document = { head: node('head'), body: node('body'), getElementById: () => null, createElement: (tag) => { const n = node(tag); made.push(n); return n; } };
    const window = { D };
    new Function('window', 'document', 'D', 'setTimeout', code)(window, document, D, (f) => waits.push(f));
    assert.equal(window.leadsTableOpen(), true);
    return { made, waits, box: document.body.kids[0] };
  };
  const ready = run({ tomPage: 'https://x.test/p/page.html' });
  assert.equal(ready.made.find((n) => n.tag === 'iframe').src, 'https://x.test/p/page.html#itzik');
  const D = {}, late = run(D);
  assert.equal(late.made.filter((n) => n.tag === 'iframe').length, 0);
  assert.equal(late.waits.length, 1);
  while (late.waits.length) late.waits.shift()();
  assert.match(late.box.parts['.ltMsg'].innerHTML, /לנסות שוב/);
  D.tomPage = 'https://x.test/p/page.html';
  late.box.parts['.ltMsg'].parts.button.onclick();
  assert.equal(late.made.filter((n) => n.tag === 'iframe').length, 1);
});

test('his copy has no path that draws the old board', () => {
  const own = cut({ name: 'abaitzik' }, SRC.slice(SRC.indexOf('function bizSheet(t0){') - 6000));
  assert.match(own, /if\(\(t0==='leads'\|\|t0==='due'\)&&window\.leadsTableOpen\(\)\)return;/);
  const only = own.indexOf("if(tab==='leads')return '<button"), board = own.indexOf('+ldBoardHtml()+newLeadHtml()');
  assert.ok(only > 0 && board > only && board - only < 500, 'the tab returns its one button before the board');
  assert.equal(own.split('ldBoardHtml()').length - 1, 2, 'the board is declared once and drawn from that one line');
  assert.doesNotMatch(SRC, /icTomCalls|data-tom="1"|שיחות עם טום<\/(a|button|span)>/);
});

test('a customer copy contains none of it', () => {
  const t = cut({ name: 't1' }, SRC.slice(SRC.indexOf('function cutFor(')));
  assert.ok(t.includes('function bizSheet(t0){'));
  assert.doesNotMatch(t, /leadsTableOpen|leadsTable|ltCss|data-lt=|ltDeep/);
  assert.match(t, /ldBoardHtml\(\)\+newLeadHtml\(\)/, 'the customer keeps the board');
});

test('his tile counts what the חדשים tab counts: no signup, no post comment', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lto-'));
  fs.mkdirSync(path.join(d, 'biz', 'biz'), { recursive: true });
  [['a', 'site'], ['b', 'whatsapp'], ['c', 'signup'], ['e', 'post-comment']].forEach(([id, source]) => fs.writeFileSync(path.join(d, 'biz', 'biz', 'biz-20261201000000-' + id + '.json'),
    JSON.stringify({ id: 'biz-20261201000000-' + id, kind: 'lead', name: id, status: 'חדש', at: '2026-12-01T00:00:00.000Z', source })));
  const req = (m) => require(path.join(ROOT, m));
  assert.match(lift({ name: 'abaitzik', dataPath: d }, req)(), /<small>2 לידים חדשים<\/small>/);
  assert.match(lift({ name: 't1', dataPath: d }, req)(), /<small>3 לידים חדשים<\/small>/);
});

test('no separate lead board icon: the control board stays, and anything asking for the weekly board gets the table', () => {
  assert.doesNotMatch(SRC, /icLeadBoard|>לוח לידים<\/button>/);
  assert.match(SRC, /id="icBoard" data-new="1"><span class="c c-board">🎛️<\/span>לוח בקרה<\/button>/);
  const body = SRC.slice(SRC.indexOf('function leadBoard(wk){'), SRC.indexOf("on('icBoard'"));
  let opened = 0;
  new Function('window', body + '\nleadBoard(0);')({ leadsTableOpen: () => { opened++; return true; } });
  assert.equal(opened, 1);
});

const tileOf = new Function('inst', 'require', SRC.slice(SRC.indexOf('function leadsHiddenHere('), SRC.indexOf('function newestLead(')) + '; return leadsTile;');
const PAGE_ID = '0123456789abcdef0123';
function tileFor(leads, by, name) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lby-'));
  for (const sub of ['status', 'call-kit', 'side', path.join('biz', 'biz')]) fs.mkdirSync(path.join(d, sub), { recursive: true });
  leads.forEach((r) => fs.writeFileSync(path.join(d, 'biz', 'biz', r.id + '.json'), JSON.stringify(r)));
  fs.writeFileSync(path.join(d, 'call-kit', 'tom-page.txt'), 'https://example.test/p/' + PAGE_ID + '.html');
  if (by) fs.writeFileSync(path.join(d, 'side', PAGE_ID + '.json'), JSON.stringify({ by }));
  const h = tileOf({ name: name || 'abaitzik', dataPath: d, leadSide: path.join(d, 'side') }, (m) => require(m.startsWith('./') ? path.join(__dirname, '..', m) : m))();
  const a = (n) => (new RegExp(n + '="([^"]*)"').exec(h) || [])[1];
  return { h, key: a('data-lnew'), who: a('data-lwho'), hello: /textContent="(ליד חדש|כתב שוב)"/.exec(h)[1] };
}
const lead = (id, name, status, at, more) => Object.assign({ id, name, status, at, kind: 'lead', source: 'site', note: '' }, more);
const DONE = lead('biz-b', 'שרלי', 'בשיחה', '2026-12-21T15:57:00.000Z', { note: '22.12: 📵 איציק: לא ענה', updatedAt: '2026-12-22T06:32:00.000Z' });
const NEW = lead('biz-a', 'רז', 'חדש', '2026-12-19T09:15:00.000Z');
const BY = { 'biz-b': { who: 'itzik', at: '2026-12-22T06:32:00.000Z', what: 'לא ענה' } };

test('the tile announces only a lead nobody handled since it arrived', () => {
  const t = tileFor([DONE, NEW], BY);
  assert.equal(t.key, NEW.at);
  assert.match(t.who, /^רז/);
  assert.equal(t.hello, 'ליד חדש');
  assert.equal(tileFor([DONE], BY).key, '', 'nothing left: no blink, no name');
  assert.equal(tileFor([DONE], BY).who, '');
  assert.equal(tileFor([DONE], {}).key, '', 'no "by" entry, but a dated history line: handled');
  assert.equal(tileFor([lead('biz-c', 'תגובה', 'חדש', '2026-12-22T01:00:00.000Z', { source: 'post-comment' })], {}).key, '');
});

test('a handled lead that writes again is announced, and says so', () => {
  const again = Object.assign({}, DONE, { lastIn: '2026-12-22T08:00:00.000Z', updatedAt: '2026-12-22T08:00:00.000Z' });
  for (const by of [BY, {}]) {
    const t = tileFor([again, NEW], by);
    assert.equal(t.key, again.lastIn);
    assert.match(t.who, /^שרלי/);
    assert.equal(t.hello, 'כתב שוב');
  }
});

test('no side file: the tile behaves as before; a customer monitor never reads it', () => {
  assert.equal(tileFor([DONE, NEW], null).key, DONE.at);
  assert.equal(tileFor([DONE, NEW], BY, 't1').key, DONE.at);
});

test('an old talk updated days after it arrived is handled; a new lead with two messages is still "ליד חדש"', () => {
  const old = lead('biz-m', 'עמית', 'בשיחה', '2026-12-01T15:20:31+0000', { note: 'ליד ממסנג׳ר', lastIn: '2026-12-01T19:10:00.000Z', updatedAt: '2026-12-03T05:20:00.000Z', source: 'messenger' });
  assert.equal(tileFor([old], {}).key, '');
  const twice = Object.assign({}, NEW, { lastIn: '2026-12-19T10:00:00.000Z', updatedAt: '2026-12-19T10:00:00.000Z' });
  assert.equal(tileFor([twice], {}).hello, 'ליד חדש');
});
