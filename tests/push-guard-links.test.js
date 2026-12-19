// 19.12.2026: a private link in a public file is held before it is published.
const assert = require('assert'), g = require('../lib/push-guard.js');
const host = 'form.it-solution.' + 'co.il/', tok = 'ab12'.repeat(5);
for (const p of ['k', 'p', 'l']) assert.ok(g.secretIn("open('https://" + host + p + '/' + tok + "')"), p);
assert.strictEqual(g.secretIn('https://' + host + 'g1i'), '');
const d = 'diff --git a/docs/index.html b/docs/index.html\n+++ b/docs/index.html\n@@ -0,0 +1 @@\n+x https://' + host + 'k/' + tok;
assert.strictEqual(g.scanDiff(d).length, 1);
assert.ok(!JSON.stringify(g.scanDiff(d)).includes(tok));
console.log('ok');
