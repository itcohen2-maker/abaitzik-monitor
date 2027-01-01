'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { staleRebaseDirs, STALE_MS } = require('../lib/stale-rebase.js');

function gitDirWith(dirs) {
  const g = fs.mkdtempSync(path.join(os.tmpdir(), 'abaitzik-stale-'));
  for (const d of dirs) {
    fs.mkdirSync(path.join(g, d.name));
    const t = (Date.now() - d.ageMs) / 1000;
    fs.utimesSync(path.join(g, d.name), t, t);
  }
  return g;
}

test('a rebase folder older than two minutes is stale', () => {
  const g = gitDirWith([{ name: 'rebase-merge', ageMs: STALE_MS + 60000 }]);
  assert.deepStrictEqual(staleRebaseDirs(g), ['rebase-merge']);
});

test('a fresh rebase folder is left alone', () => {
  const g = gitDirWith([{ name: 'rebase-merge', ageMs: 5000 }]);
  assert.deepStrictEqual(staleRebaseDirs(g), []);
});

test('no rebase folder means nothing to clear', () => {
  const g = fs.mkdtempSync(path.join(os.tmpdir(), 'abaitzik-stale-'));
  assert.deepStrictEqual(staleRebaseDirs(g), []);
});

test('push.js clears stale rebase state before it pulls', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'push.js'), 'utf8');
  assert.match(src, /const pullRebase = \(\) => \{\n  clearStaleRebase\(\);/);
});
