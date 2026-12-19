'use strict';
/*
  15.12.2026, Itzik approved two checks before anything is published ("תתחיל").

  1. The page. build.js is 27,000 lines and the page's own script lives inside template strings, so a stray
     backslash passes "node build.js" and only breaks on the phone. Every inline script of docs/index.html is
     compiled here (never run), and every changed .js file too.
  2. Secrets. The repository is public. Added lines are searched for real keys, narrow patterns only.

  A bad file is held, not the queue: it is taken out of this commit, everything else is published, and the page
  that is already live stays. push.js calls hold(); by hand: node lib/push-guard.js (staged files), or
  node lib/push-guard.js --history 400 (dry run on past commits).
*/
const fs = require('fs'), path = require('path'), vm = require('vm');
const { execFileSync } = require('child_process');

const SECRETS = [
  ['מפתח של Anthropic', /(?<![\w-])sk-ant-[\w-]{30,}/],
  ['מפתח של OpenAI', /(?<![\w-])sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{40,}/],
  ['טוקן של GitHub', /(?<![\w-])(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{50,})/],
  ['מפתח של Google', /(?<![\w-])(?:AIza[\w-]{35}|GOCSPX-[\w-]{20,}|ya29\.[\w-]{40,})(?![\w-])/],
  ['טוקן של מטא', /(?<![\w+\/-])(?:EAA|IGAA)[A-Za-z0-9]{100,400}(?![\w+\/=-])/],
  ['מפתח של AWS', /(?<![\w+\/])AKIA[0-9A-Z]{16}(?![\w+\/=])/],
  ['טוקן של Slack', /(?<![\w-])xox[baprs]-[\w-]{20,}/],
  ['טוקן של טלגרם', /(?<![\w-])\d{8,10}:AA[\w-]{33}(?![\w-])/],
  ['מפתח של Supabase או Vercel', /(?<![\w-])(?:sbp_[a-f0-9]{40}|sb_secret_[\w-]{20,}|vercel_blob_rw_\w{20,})/],
  ['מפתח סודי של Stripe', /(?<![\w-])[sr]k_live_[A-Za-z0-9]{20,}/],
  ['מפתח פרטי', /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/],
];
/*
  19.12.2026: the link of the call kit sat in the public page for a week, and whoever holds such a link is in.
  A private link (form.it-solution.co.il/<letter>/<hex>) is a key. It goes to the page through the sealed payload
  (payload.ckUrl, payload.tomPage in build.js). The links that were already public are in private-links-known.json,
  as hashes only; a link that is public on purpose is added there: node lib/push-guard.js --public <link>
*/
const LINK = /form\.it-solution\.co\.il\/[a-z]{1,9}\/([a-f0-9]{16,40})/g;
const KNOWN = path.join(__dirname, 'private-links-known.json');
const linkHash = (t) => require('crypto').createHash('sha256').update(t).digest('hex').slice(0, 16);
function known() { try { return JSON.parse(fs.readFileSync(KNOWN, 'utf8')); } catch (e) { return []; } }
function secretIn(line) {
  for (const m of line.matchAll(LINK)) if (!known().includes(linkHash(m[1]))) return 'קישור פרטי גלוי, להעביר למידע המוצפן';
  for (const [name, re] of SECRETS) if (re.test(line)) return name;
  // a JWT is a secret only when it is the service key
  for (const m of line.match(/eyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{20,}/g) || []) {
    try { if (/"service_role"/.test(Buffer.from(m.split('.')[1], 'base64url').toString())) return 'מפתח ניהול של Supabase'; } catch (e) {}
  }
  return '';
}
// The added lines of a diff, per file. Never returns the line itself: a secret is not copied into a log.
function scanDiff(diff) {
  const out = []; let file = '', inHunk = false;
  for (const l of String(diff).split('\n')) {
    if (l.startsWith('diff --git ')) { inHunk = false; file = ''; continue; }
    if (!inHunk && l.startsWith('+++ ')) { file = l.slice(4).replace(/^"?b\//, '').replace(/"?\t?$/, ''); continue; }
    if (l.startsWith('@@')) { inHunk = true; continue; }
    if (!inHunk || l[0] !== '+') continue;
    const why = secretIn(l.slice(1));
    if (why && !out.some((x) => x.file === file && x.why === why)) out.push({ file, why });
  }
  return out;
}
function syntaxError(js, name) {
  try { new vm.Script(js, { filename: name }); return ''; }
  catch (e) { return e instanceof SyntaxError || e.name === 'SyntaxError' ? e.message + ' (' + String(e.stack).split('\n')[0].split('/').pop() + ')' : ''; }
}
function pageError(html) {
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi; let m, n = 0;
  while ((m = re.exec(html))) {
    n += 1;
    if (/\bsrc\s*=/i.test(m[1]) || /type\s*=\s*["']?(?!text\/javascript|application\/javascript)[\w/+-]+/i.test(m[1])) continue;
    const e = syntaxError(m[2], 'script' + n);
    if (e) return e;
  }
  return n ? '' : 'אין סקריפט בדף';
}
function jsError(file, code) {
  const body = code.replace(/^#!.*/, '');
  // a Node file may use return at the top; a module file is left to node itself
  if (/^\s*(import|export)\s/m.test(body) || /\.mjs$/.test(file)) return '';
  return syntaxError('(function (exports, require, module, __filename, __dirname) {' + body + '\n});', path.basename(file));
}
/*
  Looks at what is staged and takes the bad files out of it. [{file, why}] of what was held, [] when clean.
*/
function hold(root) {
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const names = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z').split('\0').filter(Boolean);
  const bad = scanDiff(git('-c', 'core.quotepath=off', 'diff', '--cached', '--no-color', '--no-ext-diff', '-U0', '--diff-filter=ACMR'));
  const staged = (f) => git('show', ':' + f);

  for (const f of names.filter((x) => /\.m?js$/.test(x) && !x.startsWith('docs/'))) {
    const e = jsError(f, staged(f)); if (e) { bad.push({ file: f, why: 'שגיאת כתיבה: ' + e }); }
  }
  if (names.includes('docs/index.html')) {
    const e = pageError(staged('docs/index.html'));
    if (e) {
      bad.push({ file: 'docs/index.html', why: 'שגיאת כתיבה בדף: ' + e });
      if (names.includes('build.js')) bad.push({ file: 'build.js', why: 'בונה דף שבור' });
    }
  }
  const files = [...new Set(bad.map((x) => x.file))];
  if (files.length) git('reset', '-q', '--', ...files);
  return bad;
}
module.exports = { secretIn, scanDiff, pageError, jsError, hold };

if (require.main === module && process.argv[2] === '--public') {
  const m = [...String(process.argv[3] || '').matchAll(LINK)][0];
  if (!m) { console.error('צריך קישור מלא'); process.exit(2); }
  fs.writeFileSync(KNOWN, JSON.stringify([...new Set(known().concat(linkHash(m[1])))], null, 1) + '\n'); console.log('נרשם כקישור ציבורי');
} else if (require.main === module) {
  const root = path.join(__dirname, '..'), i = process.argv.indexOf('--history');
  if (i > 0) {
    const n = String(Number(process.argv[i + 1]) || 100);
    const g = (...x) => execFileSync('git', x, { cwd: root, encoding: 'utf8', maxBuffer: 400 * 1024 * 1024 });
    const ids = g('log', '-n', n, '--format=%h').split('\n').filter(Boolean); let hits = 0;
    for (const id of ids) {
      let d = ''; try { d = g('-c', 'core.quotepath=off', 'show', '-U0', '--no-color', '--format=', id); } catch (e) { console.log(id + ' לא נקרא'); continue; }
      for (const x of scanDiff(d)) { hits += 1; console.log(id + ' ' + x.file + ': ' + x.why); }
    }
    console.log(ids.length + ' קומיטים, ' + hits + ' ממצאים');
  } else {
    console.log('הדף: ' + (pageError(fs.readFileSync(path.join(root, 'docs', 'index.html'), 'utf8')) || 'תקין'));
    for (const f of execFileSync('git', ['ls-files', '-z', '*.js'], { cwd: root, encoding: 'utf8' }).split('\0').filter((x) => x && !x.startsWith('docs/'))) {
      let e = ''; try { e = jsError(f, fs.readFileSync(path.join(root, f), 'utf8')); } catch (x) { continue; }
      if (e) console.log(f + ': ' + e);
    }
  }
}
