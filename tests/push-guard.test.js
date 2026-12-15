'use strict';
const test = require('node:test'), assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const G = require('../lib/push-guard.js');
// built at run time, so this file never looks like a leak itself
const KEY = 'sk-' + 'ant-' + 'a1B2'.repeat(12);

test('a real key is found, encrypted base64 and look alikes are not', () => {
  assert.ok(G.secretIn('const k = "' + KEY + '"'));
  assert.ok(G.secretIn('-----BEGIN ' + 'PRIVATE KEY-----'));
  assert.equal(G.secretIn('x="' + 'AbCd+/'.repeat(30) + 'EAA' + 'b1C2'.repeat(60) + '+Zz"'), '');
  assert.equal(G.secretIn('process.env.ANTHROPIC_API_KEY'), '');
  assert.equal(G.secretIn('class="task-item sk-list"'), '');
});
test('the page: a broken inline script is found, data scripts are not read as code', () => {
  assert.equal(G.pageError('<script type="application/json">{"a":1}</script><script>var a=1;</script>'), '');
  assert.ok(G.pageError('<script>var a = ;</script>'));
});
test('a Node file may return at the top', () => {
  assert.equal(G.jsError('a.js', '#!/usr/bin/env node\nif (1) return;\n'), '');
  assert.ok(G.jsError('a.js', 'const a = {;'));
});
test('hold takes out only the bad files', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-')), g = (...a) => execFileSync('git', a, { cwd: d, encoding: 'utf8' });
  g('init', '-q'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  fs.mkdirSync(path.join(d, 'docs'));
  const w = (f, t) => fs.writeFileSync(path.join(d, f), t);
  w('docs/index.html', '<script>var ok=1;</script>'); w('build.js', 'let a=1;'); g('add', '-A'); g('commit', '-qm', 'a');
  w('good.js', 'let b=2;'); w('leak.txt', KEY); w('bad.js', 'let = = 1'); w('docs/index.html', '<script>var ok=;</script>'); w('build.js', 'let a=2;');
  g('add', '-A');
  const held = [...new Set(G.hold(d).map((x) => x.file))].sort();
  assert.deepEqual(held, ['bad.js', 'build.js', 'docs/index.html', 'leak.txt']);
  assert.equal(g('diff', '--cached', '--name-only').trim(), 'good.js');
  g('commit', '-qm', 'b');
  assert.match(g('show', 'HEAD:docs/index.html'), /ok=1/);
  assert.ok(fs.existsSync(path.join(d, 'leak.txt')), 'the file stays on disk');
  assert.deepEqual(G.hold(d), []);
});
