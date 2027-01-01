/*
  The one queue in the whole system.

  Itzik, 18.9: "it cannot be that you take one request at a time, then the
  monitor is worth nothing, it is not efficient and no client will want it."
  He is right, and the fix is not to run the sessions faster. It is to stop
  running them one at a time.

  Sessions can now run together. The single thing they cannot do together is
  write to this repository: two of them at `git commit` in the same second
  produce an index lock, a half staged tree, or a push that silently drops the
  other one's work. So the parallelism is everywhere and the queue is here, on
  the write alone, which is the smallest place it can live.

  Usage, from inside a session, instead of git add/commit/push:
    node push.js "the commit message"

  It waits its turn, builds, commits everything, pushes, and rebases once if
  the remote moved while it was waiting.
*/
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync, execFile } = require('child_process');

const HERE = __dirname;
const LOCK = path.join(HERE, 'data', 'status', 'push.lock');
const LOG = path.join(HERE, 'data', 'status', 'push.log');
// A build plus a push is seconds. A minute is already a stuck one, and holding
// the whole queue behind a corpse is the failure this file exists to avoid.
const STALE_MS = 3 * 60 * 1000;
const WAIT_MS = 4 * 60 * 1000;

const FLUSH = process.argv[2] === '--flush';
const msg = FLUSH ? 'flush' : process.argv.slice(2).join(' ').trim();
if (!msg) { console.error('צריך הודעת קומיט'); process.exit(2); }
/*
  10.11.2026, Itzik's carousel did not show for 35 minutes. Every push starts a
  GitHub Pages deploy that takes about five minutes, and a newer push cancels the
  one still running. With pushes every minute or two (health board, sessions,
  agents) no deploy finished between 15:16 and 15:50. So on Itzik's own page a
  push to GitHub is spaced: if the last one was under GAP_MS ago, the commit stays
  local and one detached "push.js --flush" pushes everything together when the
  gap is over. The newest deploy always carries every commit before it.
*/
const GAP_MS = 6 * 60 * 1000;
const REMOTE = path.join(HERE, 'data', 'status', 'push-remote.json');
const FLOCK = path.join(HERE, 'data', 'status', 'push-flush.lock');
function remoteState() { try { return JSON.parse(fs.readFileSync(REMOTE, 'utf8')) || {}; } catch (e) { return {}; } }
function markPushed() { try { fs.writeFileSync(REMOTE, JSON.stringify({ lastPush: new Date().toISOString() }), 'utf8'); } catch (e) {} }
function sinceLastPush() { const t = Date.parse(remoteState().lastPush || ''); return isNaN(t) ? Infinity : Date.now() - t; }
function flusherAlive() { try { const f = JSON.parse(fs.readFileSync(FLOCK, 'utf8')); return !!(f.pid && alive(f.pid)); } catch (e) { return false; } }
function startFlusher() {
  if (flusherAlive()) return;
  const c = require('child_process').spawn(process.execPath, [__filename, '--flush'], { cwd: HERE, detached: true, stdio: 'ignore' });
  c.unref();
}

// 24.10.2026: a session that ran this as root left docs/ owned by root, and every
// later build by the monitor user failed with EACCES until the files were handed
// back. On the server the repo belongs to the owner of this folder, so root hands
// the run to that user instead of writing as itself.
if (process.getuid && process.getuid() === 0) {
  const owner = fs.statSync(HERE).uid;
  if (owner !== 0) {
    const name = execFileSync('id', ['-nu', String(owner)], { encoding: 'utf8' }).trim();
    try {
      execFileSync('sudo', ['-E', '-u', name, process.execPath, __filename, ...process.argv.slice(2)], { stdio: 'inherit' });
      process.exit(0);
    } catch (e) { process.exit(e.status || 1); }
  }
}

// 30.11.2026, Itzik: pushes stopped starting the Pages build (since 21.11). After every push we start pages.yml
// ourselves with a token that can only run Actions on this repo (/etc/monitor-gh-dispatch.token). Fire and forget.
function kickPages() {
  try {
    const tk = fs.readFileSync('/etc/monitor-gh-dispatch.token', 'utf8').trim(); if (!tk) return;
    const c = require('child_process').spawn('curl', ['-s', '-o', '/dev/null', '-X', 'POST', '-H', 'Authorization: Bearer ' + tk, '-H', 'Accept: application/vnd.github+json', 'https://api.github.com/repos/itcohen2-maker/abaitzik-monitor/actions/workflows/pages.yml/dispatches', '-d', '{"ref":"main"}'], { detached: true, stdio: 'ignore' });
    c.unref();
  } catch (e) { /* no token: the PC kick task still covers it */ }
}
function say(line) {
  const t = new Date().toTimeString().slice(0, 8);
  try { fs.appendFileSync(LOG, t + '  [' + process.pid + '] ' + line + '\n', 'utf8'); } catch (e) {}
  console.log(t + '  ' + line);
}
function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } }
function readLock() { try { return JSON.parse(fs.readFileSync(LOCK, 'utf8')); } catch (e) { return null; } }

function take() {
  const cur = readLock();
  if (cur && cur.pid && alive(cur.pid) && Date.now() - Date.parse(cur.at) < STALE_MS) return false;
  fs.mkdirSync(path.dirname(LOCK), { recursive: true });
  fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), msg: msg.slice(0, 80) }), 'utf8');
  // Written, then read back. Two processes can both find the lock free in the
  // same millisecond; only one of them is still named in the file afterwards.
  const back = readLock();
  return !!(back && back.pid === process.pid);
}
function release() { try { const c = readLock(); if (c && c.pid === process.pid) fs.unlinkSync(LOCK); } catch (e) {} }

function clearStaleIndexLock() {
  const f = path.join(HERE, '.git', 'index.lock');
  try {
    const st = fs.statSync(f);
    if (Date.now() - st.mtimeMs > 2 * 60 * 1000) { fs.unlinkSync(f); say('נעילת git ישנה (' + Math.round((Date.now() - st.mtimeMs) / 60000) + ' דקות) נמחקה, אין תהליך git שרץ.'); }
  } catch (e) { /* no lock */ }
}
const git = (...a) => execFileSync('git', a, { cwd: HERE, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
/*
  14.11: a pull --rebase that hit a conflict (both sides rebuilt docs/) was left half done, and the
  watchdog then called git stuck. On failure the rebase is aborted: the repo is back where it was,
  and the next build publishes again.
*/
/*
  21.11.2026, security: the public repository is restarted with a clean history (the old one held leads and
  private addresses). A copy that still carries the old history must never push it back. A rebase onto a
  history it shares nothing with would replay every old commit and push them all, so it stops here instead.
*/
const MAX_AHEAD = 300;
function historyGuard() {
  // A copy with no upstream (a customer's, say) pushes nowhere anyway; its old behaviour stays.
  try { git('rev-parse', '-q', '--verify', '@{u}'); } catch (e) { return; }
  try { git('merge-base', 'HEAD', '@{u}'); }
  catch (e) { throw new Error('עצירה: ההיסטוריה כאן לא שייכת למאגר בגיטהאב (עותק ישן). לא דוחפים. צריך לעדכן את העותק לבסיס החדש.'); }
  const ahead = Number(git('rev-list', '--count', '@{u}..HEAD').trim()) || 0;
  if (ahead > MAX_AHEAD) throw new Error('עצירה: ' + ahead + ' קומיטים מקומיים שלא בגיטהאב, יותר מדי. לא דוחפים.');
}
function clearStaleRebase() {
  const gitDir = path.join(HERE, '.git');
  for (const d of require('./lib/stale-rebase.js').staleRebaseDirs(gitDir)) {
    try { git('rebase', '--abort'); } catch (e) { /* not a rebase git can abort */ }
    const p = path.join(gitDir, d);
    if (fs.existsSync(p)) {
      const sha = fs.existsSync(path.join(p, 'autostash')) ? fs.readFileSync(path.join(p, 'autostash'), 'utf8').trim() : '';
      fs.rmSync(p, { recursive: true, force: true });
      say('נשאר rebase תקוע (' + d + ') ונוקה. ה-autostash נשמר בקומיט ' + sha);
    }
  }
}
const pullRebase = () => {
  clearStaleRebase();
  git('fetch', '-q');
  historyGuard();
  try { git('pull', '--rebase', '--autostash', '-X', 'theirs'); }
  catch (e) { try { git('rebase', '--abort'); } catch (e2) { /* no rebase running */ } throw e; }
};

/*
  15.12.2026: what is about to be published is checked first (lib/push-guard.js): a secret in an added line, or a
  page or a code file that does not compile. The bad file is held and everything else goes out, so one mistake
  never stops the queue. The run that brought it gets exit code 4 and one push goes to the phone; the same held
  file later only leaves a line in the log. Customers run code that was already checked, so only Itzik's copy.
*/
const HELD = path.join(HERE, 'data', 'status', 'push-guard.json');
function guardHold() {
  let held = [];
  try {
    if (JSON.parse(fs.readFileSync(path.join(HERE, 'instance.json'), 'utf8')).name !== 'abaitzik') return;
    held = require('./lib/push-guard.js').hold(HERE);
  } catch (e) { say('בדיקת הפרסום לא רצה, ממשיך בלעדיה: ' + String(e.message || e).slice(0, 160)); return; }
  let old = []; try { old = JSON.parse(fs.readFileSync(HELD, 'utf8')).held || []; } catch (e) {}
  if (!held.length && !old.length) return;
  const key = (x) => x.file + ': ' + x.why;
  const now = held.map(key), fresh = now.filter((x) => !old.includes(x));
  try { fs.writeFileSync(HELD, JSON.stringify({ at: new Date().toISOString(), held: now }, null, 1), 'utf8'); } catch (e) {}
  for (const x of now) say('!! לא פורסם, צריך לתקן: ' + x);
  if (!fresh.length) return;
  process.exitCode = 4;
  try {
    const c = require('child_process').spawn(process.execPath, [path.join(HERE, 'notify.js'), 'קובץ אחד לא פורסם', 'הבדיקה עצרה אותו והדף הקודם נשאר באוויר. ' + fresh[0].slice(0, 140)], { cwd: HERE, detached: true, stdio: 'ignore' });
    c.unref();
  } catch (e) {}
}

async function main() {
  const until = Date.now() + WAIT_MS;
  let waited = 0;
  while (!take()) {
    if (Date.now() > until) { say('!! חיכיתי ארבע דקות לתור ולא התפנה. לא דוחף.'); process.exit(3); }
    if (!waited) say('התור תפוס. ממתין.');
    waited += 1;
    await new Promise((r) => setTimeout(r, 1500 + Math.random() * 1500));
  }
  try {
    // Built inside the lock on purpose: a build is a write to docs, and two of
    // those racing produce a page that matches neither session's data.
    await new Promise((res, rej) => execFile('node', ['build.js'], { cwd: HERE, timeout: 180000 },
      (e, o) => (e ? rej(new Error(String(o).slice(-200))) : res())));
    /*
      One retry, because the failure is a race and not a refusal.

      18.9, 21:00: add died with "open(bl.tmp): No such file or directory"
      — another session had created and deleted a temp file in the repo
      root while add was walking the tree. main() threw, nothing was
      committed, and the answer that session had written never reached the
      page. The same call succeeded a moment later by hand.
    */
    // 14.12.2026: a git process that died while writing .git/index.lock left an empty lock at 18:10, and every
    // later build failed on it (add retried, then push.js threw), so the live page stayed 40 minutes behind.
    // Nothing else writes here while this holds the push lock, so a lock older than two minutes is dead.
    clearStaleIndexLock();
    try { git('add', '-A'); }
    catch (e) {
      say('הוספה נכשלה, מנסה שוב: ' + String(e.message || e).slice(-120));
      git('add', '-A');
    }
    guardHold();
    let out = '';
    try { out = git('commit', '-m', msg); }
    catch (e) {
      out = String((e.stdout || '') + (e.stderr || ''));
      if (/nothing to commit/i.test(out)) { say('אין מה לדחוף.'); return; }
      throw new Error(out.slice(-200));
    }
    /*
      14.10: a customer's page is served straight from this server's docs by
      Caddy, so the build above is the publish; GitHub is only a backup that an
      instance may not have (no key, no repository yet). Sessions in Rinat's
      monitor read the push error as "the reply will not reach her", spent
      their turn on it and left notes unanswered. For a customer a failed push
      is one calm line and exit 0. Itzik's own page is GitHub Pages, so there
      it stays an error.
    */
    let ownPage = true;
    try { ownPage = JSON.parse(fs.readFileSync(path.join(HERE, 'instance.json'), 'utf8')).name === 'abaitzik'; } catch (e) {}
    if (ownPage && sinceLastPush() < GAP_MS) {
      startFlusher();
      say('נשמר, יידחף יחד עם הבאים (פרסום קודם עוד רץ): ' + msg.split(String.fromCharCode(10))[0].slice(0, 60));
      return;
    }
    try { historyGuard(); git('push'); markPushed(); }
    catch (e) {
      if (/^עצירה:/.test(e.message || '')) { say('!! ' + e.message); throw e; }
      try {
        say('הדחיפה נדחתה, מושך ומנסה שוב.');
        pullRebase();
        git('push'); markPushed();
      } catch (e2) {
        if (ownPage) throw e2;
        say('נבנה ופורסם בשרת. גיבוי לגיטהאב לא מחובר למופע הזה, זה בסדר, לא צריך לעשות כלום.');
        return;
      }
    }
    kickPages();
    say('נדחף: ' + msg.split('\n')[0].slice(0, 70));
  } finally {
    release();
  }
}
async function flush() {
  try { fs.writeFileSync(FLOCK, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }), 'utf8'); } catch (e) {}
  try {
    // 19.11.2026: nothing ahead of origin, nothing to wait for (the timer runs this every two minutes).
    let ahead0 = '';
    try { ahead0 = git('rev-list', '--count', '@{u}..HEAD').trim(); } catch (e) { ahead0 = '1'; }
    if (ahead0 === '0') return;
    const wait = GAP_MS - sinceLastPush();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait + 2000));
    const until = Date.now() + WAIT_MS;
    while (!take()) { if (Date.now() > until) { say('!! flush: התור לא התפנה.'); return; } await new Promise((r) => setTimeout(r, 2000)); }
    try {
      let ahead = '';
      try { ahead = git('rev-list', '--count', '@{u}..HEAD').trim(); } catch (e) { ahead = '1'; }
      if (ahead === '0') { say('flush: אין מה לדחוף.'); return; }
      historyGuard();
      try { git('push'); }
      catch (e) { say('flush: נדחה, מושך ומנסה שוב.'); pullRebase(); git('push'); }
      markPushed();
      kickPages();
      say('נדחף יחד: ' + ahead + ' קומיטים');
    } finally { release(); }
  } catch (e) { say('!! flush: ' + String(e.message || e).slice(-160)); }
  finally { try { const f = JSON.parse(fs.readFileSync(FLOCK, 'utf8')); if (f.pid === process.pid) fs.unlinkSync(FLOCK); } catch (e) {} }
}
if (FLUSH) flush();
else main().catch((e) => { release(); say('!! ' + e.message); process.exit(1); });
