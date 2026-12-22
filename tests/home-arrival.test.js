'use strict';
/*
  22.12.2026, Itzik: "כשאני נכנס למסך הבית של המוניטור ... אני צריך למסך הראשי עם האייקונים והאריחים". Root cause: the
  folded home is remembered (bareHome, default folded) and the desktop layout (lib/trade-desk.js) opened the old
  conversation by itself over the home. In his monitor every arrival at home shows the tiles and no chat.
*/
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'build.js'), 'utf8').replace(/\r\n/g, '\n');

function load() {
  const from = SRC.lastIndexOf('(function(){', SRC.indexOf('window.fcNoAuto=1;'));
  const code = SRC.slice(from, SRC.indexOf('/*ITZIK:END*/', from));
  assert.ok(SRC.indexOf('window.fcNoAuto=1;') > 0, 'the arrival rule is in build.js');
  const on = {}, store = { bareHome: '1' }, log = { bare: null, opened: 0, sent: 0 };
  let sheet = null, text = null, overlay = null;
  const open = () => { log.opened++; text = { value: '' }; sheet = { querySelector: () => ({ click: () => { sheet = null; text = null; } }), remove() { sheet = null; } }; };
  const listen = (t, f) => { (on[t] = on[t] || []).push(f); };
  const document = { hidden: false, addEventListener: listen, head: { appendChild() {} }, createElement: () => ({}),
    body: { classList: { contains: (c) => c === 'offHome' && document.off } },
    getElementById: (i) => (i === 'fcSheet' ? sheet : i === 'fcText' ? text : null),
    querySelector: () => overlay };
  const window = { addEventListener: listen, fcSheet: open, fcSend: () => { log.sent++; } };
  const fcS = { busy: false };
  new Function('window', 'document', 'localStorage', 'bareApply', 'MutationObserver', 'fcS', code)(
    window, document, { setItem: (k, v) => { store[k] = v; } }, (v) => { log.bare = v; }, function () { this.observe = () => {}; }, fcS);
  const fire = (t, e) => (on[t] || []).forEach((f) => f(e || {}));
  return { window, document, store, log, fcS, open, fire, chat: () => !!sheet, type: (v) => { text.value = v; }, setOverlay: (o) => { overlay = o; } };
}
const comeBack = (p) => { p.document.hidden = true; p.fire('visibilitychange'); p.document.hidden = false; p.fire('visibilitychange'); };

test('arriving home (open, בית) unfolds the tiles over a stored folded home and closes the chat', () => {
  const p = load();
  p.open();
  p.window.homeArrive();
  assert.equal(p.log.bare, false);
  assert.equal(p.store.bareHome, '0');
  assert.equal(p.chat(), false);
  p.open();
  p.fire('click', { target: { closest: (s) => (s === '#nH,#homeBtn' ? {} : null) } });
  assert.equal(p.chat(), false, 'tap on בית');
});

test('back to the tab is an arrival, but not while he types or waits, or another screen is open', () => {
  const p = load();
  p.open(); comeBack(p);
  assert.equal(p.chat(), false);
  p.open(); p.type('באמצע'); comeBack(p);
  assert.equal(p.chat(), true, 'his text stays');
  p.type(''); p.fcS.busy = true; comeBack(p);
  assert.equal(p.chat(), true, 'waiting for an answer');
  p.fcS.busy = false; p.setOverlay({}); p.log.bare = null; comeBack(p);
  assert.equal(p.log.bare, null, 'a window on top is left alone');
  p.setOverlay(null); p.document.off = true; p.log.bare = null; comeBack(p);
  assert.equal(p.log.bare, null, 'the answers screen from a link is not thrown home');
});

test('sending from the write box opens the conversation, other sends do not', () => {
  const p = load();
  p.window.fcSend('אימון מכירות');
  assert.equal(p.log.opened, 0);
  p.window.fcSend('מה שלומך', false, true);
  assert.equal(p.log.opened, 1);
  p.window.fcSend('ועוד', false, true);
  assert.equal(p.log.opened, 1, 'already open');
});

test('the desktop layout does not open the chat by itself when the page says so; a background reload waits for an open chat', () => {
  const td = require(path.join(ROOT, 'lib/trade-desk.js'));
  assert.match(td.page.toString(), /if \(window\.fcNoAuto \|\| !mql\.matches/);
  assert.match(SRC, /getElementById\('leadsTable'\)\|\|document\.getElementById\('fcSheet'\)/);
  assert.match(SRC, /if\(moved&&window\.homeArrive\)\{if\(w==='h'\)window\.homeArrive\(\);else window\.homeLeave\(\);\}/);
  // a notification or a link to an answer still opens the answers screen
  assert.match(SRC, /location\.hash==='#new'\|\|location\.hash==='#chat'\|\|ansOnly/);
});
