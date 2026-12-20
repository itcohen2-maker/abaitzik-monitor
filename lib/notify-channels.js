'use strict';
/*
  One way out, with a budget it can count.

  13.9.2026: both notification channels went down inside an hour and nobody
  knew until Itzik asked why the monitor had fallen. Two separate faults with
  the same shape.

  ntfy: a heartbeat I added published every sixty seconds and burned the free
  daily quota. Every send from this machine shares that quota, so the
  indicator killed the notifications.

  FormSubmit: hit its own daily cap independently, and it had always been the
  fallback for exactly this.

  Neither failure was visible. Both callers fired and forgot, so a refusal
  looked identical to a delivery. That is the part being fixed here, not just
  the counting: a message that cannot go out is written to a queue and retried,
  and the caller is told the truth about what happened to it.

  Caps below are deliberately under the real limits, so we run out of budget
  before the service runs out of patience and we can see it coming.
*/
const fs = require('fs');
const path = require('path');

// Which monitor this is. Every default is Itzik's current address, so a copy
// with no instance.json notifies exactly whom it notified yesterday.
const inst = require('./instance.js');
const quiet = require('./quiet.js');
const kinds = require('./alert-kinds.js');
const wp = require('./webpush.js');
const STATUS = path.join(inst.dataPath, 'status');
const QUOTA = path.join(STATUS, 'quota.json');
const QUEUE = path.join(STATUS, 'undelivered.json');

// ntfy free is about 250 a day per address; FormSubmit does not publish a
// number, so its cap is a guess kept small on purpose.
/*
  Two channels for reaching him, and a third line that is not a channel at all.

  `beat` is the listener's own pulse. It shares ntfy's address and therefore
  ntfy's daily allowance, which is how 132 pulses took the notifications down
  on 13.9. It gets its own small ration here so it can never again spend what
  the notifications need: when the pulse runs out of ration it simply stops
  pulsing, and the page falls back to the file on our own origin.
*/
const CHANNELS = {
  // 24.10.2026: Web Push to the phone. It draws from the same daily budget as ntfy
  // (shares), but a refusal from the push service blocks only this channel.
  push: { cap: 150, capPaid: 5000, label: 'התראה לטלפון', shares: 'ntfy' },
  ntfy: { cap: 150, capPaid: 5000, label: 'ntfy' },
  mail: { cap: 40, label: 'מייל' },
  beat: { cap: 30, capPaid: 1500, label: 'פעימה' }
};
// The bucket a channel spends from. Push and ntfy share one; the rest are their own.
function keyOf(k) { return CHANNELS[k].shares || k; }
function capOf(k) {
  const c = CHANNELS[keyOf(k)];
  return (paid() && c.capPaid) ? c.capPaid : c.cap;
}

const NTFY_TOPIC = inst.ntfy.out;
const MAILBOX = inst.mailbox;

/*
  The paid account, when there is one.

  Itzik chose on 13.9 to pay for ntfy rather than keep living under the free
  daily allowance. The token is his and it never touches this repository: it
  is read from data/ntfy-token.txt, which is gitignored like the topic file
  beside it. Nothing here creates or pays for anything.

  With a token present every send is attributed to his account instead of to
  this machine's address, which is what lifts the cap. The local budget stays
  in place anyway, just far higher: a runaway loop should still hit a wall of
  ours before it hits a wall of theirs. That is the whole lesson of today.
*/
const TOKEN_FILE = path.join(inst.dataPath, 'ntfy-token.txt');
function token() {
  try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (e) { return ''; }
}
function paid() { return !!token(); }
function authHeaders() {
  const t = token();
  return t ? { 'Authorization': 'Bearer ' + t } : {};
}

function today() { return new Date().toISOString().slice(0, 10); }
function readJson(p, d) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return d; }
}
function writeJson(p, v) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 1), 'utf8');
}

function state() {
  const s = readJson(QUOTA, {});
  if (s.day !== today()) return { day: today(), used: {}, blocked: {} };
  return s;
}
function save(s) { writeJson(QUOTA, s); }

// What is left today, per channel, and why a channel is out if it is.
function budget() {
  const s = state();
  const out = {};
  for (const k of Object.keys(CHANNELS)) {
    if (CHANNELS[k].shares) continue; // counted under the channel it shares a budget with
    const used = s.used[k] || 0;
    const until = s.blocked[k] || 0;
    out[k] = {
      label: CHANNELS[k].label,
      used: used,
      cap: capOf(k),
      left: Math.max(0, capOf(k) - used),
      paid: paid(),
      blockedUntil: until > Date.now() ? new Date(until).toISOString() : '',
      // True once the service has refused twice: the wait is until the day
      // turns over, not until the backoff we happen to be sitting in.
      daily: !!((s.daily || {})[k]) && until > Date.now()
    };
  }
  return out;
}

function spend(k) {
  const s = state();
  s.used[keyOf(k)] = (s.used[keyOf(k)] || 0) + 1;
  // It answered, so whatever we believed about it being walled off is stale.
  if (s.strikes) s.strikes[k] = 0;
  if (s.daily) delete s.daily[k];
  delete s.blocked[k];
  save(s);
}
/*
  A service that says no is taken at its word rather than argued with.

  The first version always stood down for exactly an hour and showed that hour
  on the screen. When the refusal is a daily quota rather than a burst limit,
  that hour keeps sliding: Itzik read "blocked until 21:42", waited, and found
  "blocked until 22:58". A time that moves every time you look at it is worse
  than no time at all.

  So a second refusal in a row is treated as what it is, a wall until the day
  turns over, and the screen is told to say that instead of a number it will
  have to take back.
*/
function block(k, ms) {
  const s = state();
  s.strikes = s.strikes || {};
  s.strikes[k] = (s.strikes[k] || 0) + 1;
  s.blocked[k] = Date.now() + (ms || 3600000);
  s.daily = s.daily || {};
  if (s.strikes[k] >= 2) s.daily[k] = true;
  save(s);
}
function usable(k) {
  const s = state();
  if ((s.blocked[k] || 0) > Date.now()) return false;
  return (s.used[keyOf(k)] || 0) < capOf(k);
}

// 24.10.2026: the push channel is offered only when its keys and at least one
// subscribed phone exist. A subscriptions file that will not read is said out loud.
function offered(k) {
  if (k !== 'push') return true;
  try { return wp.ready(); }
  catch (e) { console.warn('push: ' + e.message); return false; }
}

/*
  A Hebrew title, readable on his phone.

  HTTP headers are latin-1, so a Hebrew title cannot travel as itself. The
  old line percent-encoded it, which is legal and unreadable: on 19.9 he got
  a screenful of notifications titled "%D7%94%D7%95%D7%93..." and had no idea
  what any of them were about until he opened them.

  RFC 2047 is the way a header carries other alphabets, and ntfy decodes it.
  ASCII titles are left alone so nothing that already worked changes.
*/
function headerTitle(title) {
  const t = String(title || '');
  // eslint-disable-next-line no-control-regex
  if (!/[^\x00-\x7F]/.test(t)) return t;
  return '=?UTF-8?B?' + Buffer.from(t, 'utf8').toString('base64') + '?=';
}

// opts.click: a link the notification opens when he taps it. Itzik, 4.10:
// "בתיזכורת אין לי אפשרות להגיב". A tap on a reminder used to open nothing
// he could answer from; now it opens the screen with a reply box on it.
function postNtfy(topic, title, body, opts) {
  const extra = opts && opts.click ? { 'Click': opts.click } : {};
  // 20.10: opts.email also mails the notification (ntfy's Email header). FormSubmit
  // answers this server with a Cloudflare 403, so this is the mail that arrives.
  if (opts && opts.email) extra['Email'] = opts.email;
  // 1.11, Itzik: a waitlist signup is the most important thing, it must stand out.
  if (opts && opts.priority) { extra['Priority'] = String(opts.priority); extra['Tags'] = opts.tags || 'sunrise'; }
  return fetch('https://ntfy.sh/' + topic, {
    method: 'POST',
    headers: Object.assign({ 'Title': headerTitle(title) }, extra,
      authHeaders()),
    body: body
  });
}

/*
  The current topic is the one that must succeed; its result decides whether
  the mail fallback runs. During a rotation window (see lib/instance.js) the
  same message also goes to the old topic, because his phone may still be
  subscribed only to that one. That copy is best effort, but a failure is
  said out loud, never swallowed.
*/
async function viaNtfy(title, body, opts) {
  if (!NTFY_TOPIC) throw new Error('no ntfy topic: data/keys.json has no ntfyOut');
  const res = await postNtfy(NTFY_TOPIC, title, body, opts);
  if (res.status === 429) { block('ntfy'); throw new Error('ntfy 429 quota'); }
  if (!res.ok) throw new Error('ntfy ' + res.status);
  spend('ntfy');
  for (const old of inst.outTopics().slice(1)) {
    try {
      const r = await postNtfy(old, title, body, Object.assign({}, opts, { email: '' }));
      if (r.ok) spend('ntfy');
      else console.warn('ntfy old topic ' + r.status);
    } catch (e) { console.warn('ntfy old topic: ' + e.message); }
  }
}

/*
  11.11.2026: formsubmit answered 403, and with ntfy over its quota nothing reached Itzik (156 waiting since 1.11).
  Since 11.11 the server sends its own mail from info@it-solution.co.il (lib/mailer.js, SMTP in /etc/monitor.env),
  so the mail channel goes there first, and formsubmit stays only as the fallback.
*/
function smtpEnv() {
  // A test run (node --test) never sends real mail, also when the process already carries the SMTP settings
  // (12.11.2026: sessions started with /etc/monitor.env ran the tests and 20 mails "t" / "b" reached Itzik).
  if (process.env.NODE_TEST_CONTEXT || process.env.MONITOR_NO_MAIL) return null;
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) return process.env;
  try {
    const e = Object.assign({}, process.env);
    for (const l of require('fs').readFileSync('/etc/monitor.env', 'utf8').split('\n')) {
      const m = /^\s*(SMTP_[A-Z]+|MAIL_FROM)\s*=\s*(.*)$/.exec(l);
      if (m) e[m[1]] = m[2].trim().replace(/^(["'])(.*)\1$/, '$2');
    }
    return e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASS ? e : null;
  } catch (e) { return null; }
}
function viaSmtp(title, body) {
  const env = smtpEnv();
  if (!env || !MAILBOX) return Promise.reject(new Error('no smtp'));
  return new Promise((resolve, reject) => {
    const child = require('child_process').execFile('python3', [require('path').join(__dirname, '..', 'tools', 'send-mail.py')], { timeout: 40000, env },
      (err, out, errOut) => (err || !/sent/.test(out)) ? reject(new Error('smtp ' + String(errOut || (err && err.message) || out).slice(0, 80))) : resolve());
    child.stdin.end(JSON.stringify({ to: MAILBOX, subject: title, text: body + '\n\nהמוניטור' }));
  });
}

async function viaMail(title, body) {
  try { await viaSmtp(title, body); spend('mail'); return; } catch (e) { console.warn('mail smtp: ' + e.message); }
  const payload = JSON.stringify({ _subject: title, name: 'המוניטור', message: body });
  const res = await fetch('https://formsubmit.co/ajax/' + MAILBOX, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Origin': inst.origin,
      'Referer': inst.publicUrl
    },
    body: payload
  });
  const text = await res.text();
  if (res.status === 429 || /rate limit/i.test(text)) {
    block('mail'); throw new Error('formsubmit 429 quota');
  }
  if (!res.ok) throw new Error('formsubmit ' + res.status);
  spend('mail');
}

// The heartbeat topic of this instance. It was a literal until 30.9, which
// also meant every other tenant pulsed onto Itzik's channel.
const NTFY_LIVE = inst.ntfy.live;
async function viaBeat(title, body) {
  if (!NTFY_LIVE) throw new Error('no live topic: data/keys.json has no ntfyIn');
  const res = await fetch('https://ntfy.sh/' + NTFY_LIVE, {
    method: 'POST',
    headers: Object.assign({ 'Priority': 'min', 'Title': 'live', 'X-Tags': 'none' },
      authHeaders()),
    body: body
  });
  if (res.status === 429) { block('beat'); throw new Error('ntfy 429 quota'); }
  if (!res.ok) throw new Error('ntfy ' + res.status);
  spend('beat');
}

// 24.10.2026: one notification to every subscribed phone, counted once. A refusal
// from the push service (429) blocks only the push channel, not ntfy.
async function viaPush(title, body, opts) {
  try {
    await wp.sendAll(title, body, opts);
  } catch (e) {
    if (e.statusCode === 429) block('push');
    throw e;
  }
  spend('push');
}

const SENDERS = { push: viaPush, ntfy: viaNtfy, mail: viaMail, beat: viaBeat };
// The order a notification is tried in. Push first, since it reaches the lock
// screen of the installed app; ntfy and the mailbox are the fallbacks.
const ORDER = ['push', 'ntfy', 'mail'];

// The pulse, budgeted. Returns false when there is no ration left, which is a
// normal state and not an error: the page reads the file instead.
async function pulse(body) {
  if (!usable('beat')) return false;
  try { await viaBeat('live', body); return true; } catch (e) { return false; }
}

function queueAdd(title, body) {
  const q = readJson(QUEUE, []);
  q.push({ at: new Date().toISOString(), title: title, body: body, tries: 0 });
  writeJson(QUEUE, q.slice(-200));
}

/*
  Send, and say what really happened.

  Returns { ok, channel, tried } and never throws at the caller: a caller that
  has to remember to check an exception is a caller that will forget, which is
  how this whole failure started. When nothing gets through the message goes on
  the queue instead of into the air, and drain() picks it up later.
*/
/*
  4.11.2026, the plan after the Instinct comparison: a truly urgent alert (priority
  5, a lead or a Shachar problem, see listen.js leadAlert) also lands on WhatsApp,
  the front door. Only these: everything else stays on the phone push, so WhatsApp
  never becomes a pile. A copy, never instead of the push, and a failure is logged.
*/
/*
  3.12.2026, Itzik: "כל התראת ליד עם התמונה הקטנה של המודעה". data/status/ad-thumbs.json (ad-thumbs.js, every 30 minutes)
  keeps one small picture per ad ref. A lead's ref (opts.ref, from notify.js --ref=) finds its picture. No ref, or no
  picture, and the copy is the text it always was.
*/
function adPicture(ref) {
  const r = String(ref || '').toLowerCase();
  if (!r || r === 'whatsapp') return null;
  const t = readJson(path.join(inst.dataPath, 'status', 'ad-thumbs.json'), {})[r];
  // 3.12.2026, Itzik: "זה צריך להיות תמונה קטנה, ואז הליד מתחת". The sharp short strip (ad-thumbs.js, ad-banner.py) when there is one.
  if (t && t.wa) { try { return { buf: fs.readFileSync(path.join(inst.dataPath, 'status', 'ad-wa', path.basename(t.wa))), mime: 'image/jpeg', name: String(t.name || '').replace(/[‎‏]/g, '').trim() }; } catch (e) {} }
  const m = t && /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(t.img || ''));
  if (!m) return null;
  return { buf: Buffer.from(m[2], 'base64'), mime: m[1], name: String(t.name || '').replace(/[‎‏]/g, '').trim() };
}

function waCopy(title, body, opts) {
  if (!(opts && opts.urgent && Number(opts.priority) >= 5)) return;
  // 13.11.2026, Itzik: "אני מקבל הודעות שחר. ביקשתי להפסיק להתעסק בשחר". Shachar alerts stay on the phone push
  // only, never copied to WhatsApp (the 🌅 alerts from listen.js are the ones that were copied).
  if (/🌅|(^|\s)שחר(\s|:|$)|לשחר|משחר/.test(String(title || ''))) return;
  if (!fs.existsSync(path.join(inst.dataPath, 'wa.json'))) return;
  // 3.12.2026, Itzik: "ליד חדש, מתאריך ושעה, הפרסומת בקטן, מאיזה פרסומת, וכל הפרטים של הליד" (lib/lead-wa.js).
  // 20.12.2026, Itzik: "הודעה שיש לי חדש תשלח לוואצאפ בנוסף ללוח הלידים". A lead goes out even while wa-quiet.json is on (asked: true).
  if (opts.leadId) {
    try {
      const rec = require('./leads.js').readAll(inst.dataPath).find((x) => x.id === opts.leadId);
      if (rec) {
        const m = require('./lead-wa.js').one(inst.dataPath, rec);
        require('./wa-out.js').sendOwner(inst.dataPath, m.text, { kind: 'alert', image: m.image, asked: true })
          .then(function (r) { console.log('whatsapp lead: ' + r.via + (r.imageError ? ' (בלי תמונה: ' + r.imageError + ')' : '')); })
          .catch(function (e) { console.error('!! whatsapp lead failed: ' + e.message); });
        return;
      }
    } catch (e) { console.error('!! whatsapp lead format: ' + e.message); }
  }
  const pic = adPicture(opts.ref);
  const text = '🔔 ' + title + '\n' + body + (pic && pic.name ? '\nמודעה: ' + pic.name : '');
  require('./wa-out.js').sendOwner(inst.dataPath, text, { kind: 'alert', image: pic })
    .then(function (r) { console.log('whatsapp copy: ' + r.via + (r.imageError ? ' (בלי תמונה: ' + r.imageError + ')' : '')); })
    .catch(function (e) { console.error('!! whatsapp copy failed: ' + e.message); });
}

/*
  10.11.2026, agreement audit (security annex 4.1: an alert on the phone carries no names and no
  content, only "there is an update"). It was a promise with nothing in the code behind it:
  every caller passed whatever text it had. A monitor with the file data/status/generic-alerts
  (new-tenant.sh writes it for every customer) now sends the same plain line whatever the caller
  wrote, on every channel, including the quiet hours summary, the queue and the WhatsApp copy.
  The details stay inside the monitor, behind the code.
*/
const GENERIC_TITLE = 'עדכון מהמוניטור';
const GENERIC_BODY = 'יש עדכון במוניטור';
function genericAlerts() {
  try { return fs.existsSync(path.join(inst.dataPath, 'status', 'generic-alerts')); } catch (e) { return false; }
}

/*
  13.11.2026, Itzik: "למה אני מקבל כל כך הרבה מיילים? אפשר לוותר על זה וישר להעביר למנהל?"
  On his monitor the mailbox is no longer a notification channel: when ntfy hit its daily wall that day,
  15 alerts fell through to mail. Now every alert also goes to the manager's own inbox
  (data/manager/inbox.jsonl), which fault-mail.js reads beside the mailbox, so faults are still fixed.
  A caller that really wants mail passes { mail: true } (a lead uses ch.mail directly). Customers unchanged.
*/
const NO_MAIL = inst.name === 'abaitzik';
const MGR_INBOX = path.join(inst.dataPath, 'manager', 'inbox.jsonl');
function toManager(title, body) {
  const id = 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  try {
    fs.mkdirSync(path.dirname(MGR_INBOX), { recursive: true });
    fs.appendFileSync(MGR_INBOX, JSON.stringify({ id: id, at: new Date().toISOString(), from: 'info@it-solution.co.il', subject: String(title || ''), body: String(body || '') }) + '\n');
    const lines = fs.readFileSync(MGR_INBOX, 'utf8').split('\n').filter(Boolean);
    if (lines.length > 600) fs.writeFileSync(MGR_INBOX, lines.slice(-400).join('\n') + '\n');
    return id;
  } catch (e) { console.warn('manager inbox: ' + e.message); return null; }
}
function skipMail(k, opts) { return k === 'mail' && NO_MAIL && !(opts && opts.mail); }

async function notify(title, body, opts) {
  if (genericAlerts()) { title = GENERIC_TITLE; body = GENERIC_BODY; }
  const mid = NO_MAIL ? toManager(title, body) : null;
  // 23.11.2026, Itzik: "אם זה תוקן תוך 5 דקות עד 10 דקות, אין צורך להטריד". A fault alert waits for the manager's fix
  // (lib/fault-hold.js); fault-mail.js --release sends it only when the fix failed, is slow, or was never ordered.
  if (mid) { const FH = require('./fault-hold.js'); if (FH.holdable(title, body, opts)) { try { FH.hold(inst.dataPath, mid, title, body); return { ok: true, channel: 'fault-hold', faultHold: true, tried: [] }; } catch (e) { /* rings as before */ } } }
  // 14.11.2026: a kind switched off in Settings does not ring at all (lib/alert-kinds.js).
  const kind = (opts && opts.kind) || kinds.guess(title);
  if (kinds.muted(kind)) return { ok: true, channel: 'muted', muted: true, tried: [] };
  waCopy(title, body, opts);
  // Quiet hours: kept for the morning line, the answer is already in the chat.
  if (!(opts && opts.urgent) && quiet.active()) {
    quiet.hold(title, body);
    return { ok: true, channel: 'quiet', held: true, tried: [] };
  }
  const tried = [];
  for (const k of ORDER) {
    if (!offered(k) || skipMail(k, opts)) continue;
    if (!usable(k)) { tried.push(k + ':no budget'); continue; }
    /* jshint ignore:line */
    try {
      await SENDERS[k](title, body, opts);
      return { ok: true, channel: k, tried: tried };
    } catch (e) {
      tried.push(k + ':' + e.message);
    }
  }
  // 13.11.2026: with mail gone from his monitor, an urgent alert (a reminder, a lead) that reached no phone
  // channel goes to WhatsApp instead, unless waCopy above already sent it there. The queue keeps it too.
  // 23.11.2026, Itzik: "התראות לטלפון יעברו לוואטסאפ שלי כשהמכסה נגמרת": every alert, not only an urgent one.
  if (NO_MAIL && !(opts && Number(opts.priority) >= 5) && fs.existsSync(path.join(inst.dataPath, 'wa.json'))) {
    try {
      const r = await require('./wa-out.js').sendOwner(inst.dataPath, '🔔 ' + title + '\n' + body, { kind: 'alert' });
      if (r && r.ok) return { ok: true, channel: 'whatsapp', tried: tried };
    } catch (e) { tried.push('whatsapp:' + e.message); }
  }
  queueAdd(title, body);
  return { ok: false, channel: '', tried: tried, queued: true };
}

// Anything that could not go out, retried when a channel comes back. Kept
// small and quiet: three failed attempts and it stays on the queue for a human
// rather than looping forever.
async function drain() {
  const q = readJson(QUEUE, []);
  if (!q.length) return { sent: 0, left: 0 };
  const left = [], old = [];
  let sent = 0;
  for (const m of q) {
    // 17.11.2026: a notice that failed three times and is a day old is news no more. It used to stay here for good
    // (51 of them from 15 and 16.11), keeping "queued" lit on every pulse. It moves to undelivered-old.json, not erased.
    if (m.tries >= 3 && Date.now() - Date.parse(m.at || 0) > 24 * 3600e3) { old.push(m); continue; }
    if (m.tries >= 3) { left.push(m); continue; }
    const r = await notifyOnce(m.title, m.body);
    if (r.ok) sent++;
    else { m.tries++; left.push(m); }
  }
  if (old.length) { const OLD = path.join(STATUS, 'undelivered-old.json'); writeJson(OLD, readJson(OLD, []).concat(old).slice(-500)); }
  writeJson(QUEUE, left);
  return { sent: sent, left: left.length, old: old.length };
}

// The same as notify() but without re-queueing, so drain cannot grow the queue
// it is trying to empty.
async function notifyOnce(title, body) {
  for (const k of ORDER) {
    if (!offered(k) || !usable(k) || skipMail(k)) continue;
    try {
      await SENDERS[k](title, body);
      return { ok: true, channel: k };
    } catch (e) { /* try the next channel */ }
  }
  return { ok: false, channel: '' };
}

// After the quiet window: one push for everything kept during it.
async function releaseQuiet() {
  const q = quiet.held();
  if (!q.length || quiet.active()) return { sent: 0 };
  const m = quiet.summary(q);
  quiet.clear();
  const r = await notify(m.title, m.body, { urgent: true });
  return { sent: q.length, ok: r.ok };
}

module.exports = { mail: (t, b) => viaMail(t, b), notify, drain, releaseQuiet, budget, pulse, paid, queueLength: () => readJson(QUEUE, []).length };
