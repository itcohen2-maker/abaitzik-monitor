'use strict';
/*
  Posts the AI channel reels (docs/ai, queue /home/monitor/ai-queue.json) to the two Instagram
  accounts through the Instagram API of the app "IT Solution poster".

  Itzik, 9.11.2026: "כל יום יעלה סרטון אחד", 20:00, reel and story, Hebrew to itsolution.ai,
  English to itsolution.global. Today was the exception: posted at once with --now.

  Channels (token files are 600, owner monitor, one line, no BOM):
    he -> itsolution.ai      17841456612749770   /home/monitor/.ig-token-itsolution-ai
    en -> itsolution.global  17841452824199374   /home/monitor/.ig-token-itsolution-global

  Every 10 minutes (cron, TZ=Asia/Jerusalem): per channel, from 20:00, if nothing went up today,
  take the lowest "order" item of that language that is not posted yet and post it as a reel and a story.
  Not on Saturday or yom tov. One failure = one notification and the item is marked failed, no retry loop.

    node ai-post.js --dry          prints what would go out now
    node ai-post.js --now <id>     posts that item at once (reel and story), ignores the clock
    node ai-post.js --status       prints the state of the channels
*/
const fs = require('fs');
const path = require('path');
const { execFileSync, execFile } = require('child_process');

const QUEUE = '/home/monitor/ai-queue.json';
const STATE = '/home/monitor/ai-post-state.json';
// 25.11.2026: the reels live on our server (/srv/ai/media), GitHub Pages went over its 1GB limit.
const BASE = 'https://wa.abaitzik.com/ai/';
const API = 'https://graph.facebook.com/v23.0/';
const CHANNELS = {
  he: { name: 'itsolution.ai', id: '17841456612749770', tokenFile: '/home/monitor/.ig-token-itsolution-ai',
        page: { id: '1341874565686928', name: 'ITsolution', tokenFile: '/home/monitor/.fb-page-token-itsolution' } },
  en: { name: 'itsolution.global', id: '17841452824199374', tokenFile: '/home/monitor/.ig-token-itsolution-global',
        page: { id: '1355657644305501', name: 'It Solution Global', tokenFile: '/home/monitor/.fb-page-token-itsolution-global' } }
};
const POST_HOUR = '20:00';
const DRY = process.argv.includes('--dry');

// 29.11.2026, Itzik: "לא קיבלתי עדכון במוניטור, בוואטסאפ". notify.js copies to WhatsApp only priority 5,
// so every post and every failure also goes to his WhatsApp through sendOwner, with the channel link.
async function notify(t, m) {
  if (DRY) return console.log('notify:', t, m);
  try { execFileSync('node', [path.join(__dirname, 'notify.js'), t, m], { stdio: 'inherit' }); } catch (e) {}
  try { await require('./lib/wa-out.js').sendOwner(path.join(__dirname, 'data'), t + '\n' + m, { kind: 'ai' }); console.log('wa: sent'); } catch (e) { console.log('wa: ' + (e.message || e)); }
}
function israelNow() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, weekday: 'short' }).formatToParts(new Date());
  const g = function (k) { return p.find(function (x) { return x.type === k; }).value; };
  return { date: g('year') + '-' + g('month') + '-' + g('day'), hm: g('hour').replace('24', '00') + ':' + g('minute'), wd: g('weekday') };
}
async function yomTov(date) {
  try {
    const r = await fetch('https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&i=on&start=' + date + '&end=' + date, { signal: AbortSignal.timeout(8000) });
    const j = await r.json();
    return (j.items || []).some(function (x) { return x.yomtov; });
  } catch (e) { return false; }
}
// 9.11: the publishing core moved to lib/social.js, shared with a customer's runner.
const social = require('./lib/social.js');
function readJson(f, d) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } }
function save(q) {
  fs.writeFileSync(QUEUE, JSON.stringify(q, null, 1));
  fs.writeFileSync(path.join(__dirname, 'docs', 'ai', 'queue.json'), JSON.stringify(q, null, 1));
}
function push(msg) {
  execFile(process.execPath, ['push.js', msg], { cwd: __dirname, timeout: 180000 }, function () {});
}

// A reel, a story and the page video from the same public file. Our page tokens never expire
// (system user ai-poster, Business settings, It Solution).
function post(it, ch, now) {
  return social.postAll(ch, BASE + it.file, { caption: it.ig || '', posterUrl: it.poster ? BASE + it.poster : '', noPage: process.argv.includes('--no-page') });
}

// 1.12.2026: the cookies reel went live at 20:00:58 and Meta answered the last call with "An unexpected
// error" at 20:01:05, so the item was marked failed while it was up. Before failing, look at the channel:
// a reel with the same caption, less than 30 minutes old, is this post.
async function findLive(ch, it) {
  const head = String(it.ig || '').replace(/s+/g, ' ').trim().slice(0, 40);
  if (!head) return null;
  const j = await social.call(ch, ch.id + '/media', { fields: 'id,caption,timestamp', limit: '10' });
  return (j.data || []).find(function (m) {
    return String(m.caption || '').replace(/s+/g, ' ').trim().startsWith(head) && Date.now() - Date.parse(m.timestamp) < 30 * 60 * 1000;
  }) || null;
}

(async function () {
  const now = israelNow();
  const q = readJson(QUEUE, null);
  if (!q) return console.log('no queue');
  const state = readJson(STATE, {});
  const nowIdx = process.argv.indexOf('--now');
  const forced = nowIdx > -1 ? process.argv[nowIdx + 1] : null;

  if (process.argv.includes('--status')) {
    Object.keys(CHANNELS).forEach(function (l) {
      const left = q.filter(function (x) { return x.lang === l && !x.posted && !x.failed && !x.hold; }).length;
      console.log(l, CHANNELS[l].name, 'last:', state[l] || '-', 'waiting:', left);
    });
    return;
  }

  const jobs = [];
  if (forced) {
    const it = q.find(function (x) { return x.id === forced; });
    if (!it) return console.log('no such id', forced);
    if (it.posted) return console.log('already posted', forced);
    jobs.push(it);
  } else {
    // 10.11.2026: the days and hour of each channel come from 🎛️ לוח הפרסומים (lib/post-plan.js, rows ai-he and ai-en).
    // The default is Sunday to Friday at 20:00 (POST_HOUR), as before. Never on yom tov.
    if (await yomTov(now.date)) return;
    const PLAN = require('./lib/post-plan.js'), P = PLAN.read(path.join(__dirname, 'data'));
    const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(now.wd);
    Object.keys(CHANNELS).forEach(function (l) {
      const t = PLAN.time(P, 'ai-' + l, dow);
      if (!t || now.hm < t) return;
      if (state[l] === now.date) return;
      const cand = q.filter(function (x) { return x.lang === l && !x.posted && !x.failed && !x.hold; })
        .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
      // 15.11.2026, Itzik: "אתה מפרסם משהו אחד ב AI בעברית ומשהו אחר באנגלית? למה?" Same topic in both channels:
      // a video whose twin in the other language already went up goes first, so the two never drift apart.
      const base = function (x) { return String(x.id).replace(/-(he|en)$/, ''); };
      const twinUp = function (x) { return q.some(function (y) { return y.lang !== l && base(y) === base(x) && y.posted; }); };
      const next = cand.filter(twinUp)[0] || cand[0];
      if (next) jobs.push(next);
    });
  }
  if (!jobs.length) return;

  for (const it of jobs) {
    const ch = CHANNELS[it.lang];
    if (!ch) continue;
    if (DRY) { console.log('would post', it.id, 'to', ch.name, BASE + it.file); continue; }
    try {
      const r = await post(it, ch, now);
      it.posted = true; it.postedAt = new Date().toISOString(); it.auto = { reel: r.reel, story: r.story || null, storyError: r.storyError || null, page: r.page || null, pageError: r.pageError || null, channel: ch.name };
      state[it.lang] = now.date;
      fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
      save(q);
      await notify('ערוץ AI עלה', ch.name + ': ' + it.name + (r.story ? ' (ריל וסטורי)' : ' (ריל בלבד, הסטורי נכשל: ' + r.storyError + ')') + (ch.page ? (r.page ? ', וגם בדף ' + ch.page.name : ', הדף נכשל: ' + r.pageError) : '') + '\nhttps://www.instagram.com/' + ch.name + '/');
    } catch (e) {
      let live = null;
      try { live = await findLive(ch, it); } catch (e2) {}
      if (live) {
        it.posted = true; it.postedAt = new Date().toISOString();
        it.auto = { reel: live.id, story: null, storyError: 'לא נוסה, מטא החזיר שגיאה אחרי שהריל כבר עלה', page: null, pageError: null, channel: ch.name, recovered: String(e.message || e).slice(0, 200) };
        state[it.lang] = now.date;
        fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
        save(q);
        await notify('ערוץ AI עלה', ch.name + ': ' + it.name + ' (ריל בלבד, הסטורי לא נוסה)');
        continue;
      }
      it.failed = String(e.message || e).slice(0, 200); it.failedAt = new Date().toISOString();
      state[it.lang] = now.date;
      fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
      save(q);
      await notify('ערוץ AI נכשל', ch.name + ': ' + it.name + ' | ' + it.failed);
    }
  }
  if (!DRY) push('ai channel: auto post state');
})().catch(function (e) { notify('ai-post נפל', String(e.message || e).slice(0, 200)); });
