'use strict';
/*
  4.11.2026, Itzik: "נגדיר אותך כמנהל". Every morning the manager goes over the
  same list and the home screen shows what it did: the morning brief and the
  mail behind it, today's calendar, the customers' monitors, new leads, the
  "מה בצלחת" story of the day and the WhatsApp status of the day.

  manager.js (server, 07:25, 13:00, 18:00) calls run() and writes
  data/manager/manager/<YYYYMMDD>.json. build.js hands the file of today to the
  page as D.manager (forPage). The calendar comes from the PC (cal-pull.js
  writes data/manager/cal.json), since only a session on the PC has his
  Google Calendar.

  Pure functions over what gather() read, so tests/manager.test.js can feed
  made up input. No model is called here. Visible copy has no dashes.
*/
const fs = require('fs');
const path = require('path');

const TZ = 'Asia/Jerusalem';
const DAY = 24 * 3600 * 1000;

function noDash(s) {
  return String(s == null ? '' : s).replace(/[-‐‑‒–—]/g, ' ').replace(/\s+/g, ' ').trim();
}
function clip(s, n) { const t = noDash(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; }
// Like clip, but cuts at a word boundary, so a line never ends in the middle of a word.
function clipWords(s, n) {
  const t = noDash(s);
  if (t.length <= n) return t;
  const cut = t.slice(0, n - 1);
  const sp = cut.lastIndexOf(' ');
  return (sp > n * 0.6 ? cut.slice(0, sp) : cut) + '…';
}
function dayKey(ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ }); }
function hhmm(ms) { return new Date(ms).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }); }
function weekday(ms) { return new Date(new Date(ms).toLocaleString('en-US', { timeZone: TZ })).getDay(); }

// The morning brief report of today, and its urgent lines (under "דחוף" until the first blank line).
function briefItems(reports, now) {
  const today = dayKey(now);
  const b = (reports || []).filter(r => r && /morning-brief/.test(r._file || '') && r.at && dayKey(Date.parse(r.at)) === today).pop();
  if (!b) {
    return [
      { k: 'brief', icon: '📰', st: 'warn', t: 'דוח הבוקר לא נכתב היום', sub: 'אבדוק למה' },
      { k: 'mail', icon: '✉️', st: 'warn', t: 'המיילים לא נקראו', sub: 'נקראים יחד עם דוח הבוקר' },
    ];
  }
  const lines = String(b.body || '').split('\n');
  const urgent = [];
  if (/^\s*דחוף\s*$/.test(lines[0] || '')) {
    for (let i = 1; i < lines.length && lines[i].trim(); i++) urgent.push(lines[i].trim());
  }
  return [
    { k: 'brief', icon: '📰', st: 'done', t: 'דוח הבוקר מוכן', sub: clip(String(b.title || '').replace(/^דוח בוקר [\d.]+:\s*/, ''), 90), go: 'answers' },
    urgent.length
      ? { k: 'mail', icon: '✉️', st: 'warn', t: 'מיילים: ' + (urgent.length === 1 ? 'דבר אחד דחוף' : urgent.length + ' דברים דחופים'), sub: clipWords(urgent[0], 200), go: 'answers' }
      : { k: 'mail', icon: '✉️', st: 'done', t: 'מיילים נקראו, אין דחוף', sub: 'הפירוט בדוח הבוקר', go: 'answers' },
  ];
}

// cal: {at, day, events:[{id, title, start, end, allDay, where}]} written by cal-pull.js.
function todayEvents(cal, now) {
  const today = dayKey(now);
  return ((cal && cal.events) || [])
    .map(e => ({ e, ms: Date.parse(e.start) }))
    .filter(x => x.e && x.e.title && (x.e.allDay ? String(x.e.start).slice(0, 10) === today : !isNaN(x.ms) && dayKey(x.ms) === today))
    .sort((a, b) => (a.e.allDay ? -1 : a.ms) - (b.e.allDay ? -1 : b.ms))
    .map(x => ({ id: String(x.e.id || ''), title: noDash(x.e.title), allDay: !!x.e.allDay, ms: x.ms, where: noDash(x.e.where || '') }));
}
function calItem(cal, now, appts) {
  // 4.11: the monitor's own appointments (data/appts) count too; one already in the calendar is not shown twice.
  const own = (appts || []).filter(x => x && x.what && !isNaN(Date.parse(x.when)) && dayKey(Date.parse(x.when)) === dayKey(now));
  const calOk = cal && cal.at && now - Date.parse(cal.at) <= 20 * 3600 * 1000;
  if (calOk || own.length) {
    const ev = calOk ? todayEvents(cal, now) : [];
    own.forEach(x => { const ms = Date.parse(x.when); if (!ev.some(e => !e.allDay && Math.abs(e.ms - ms) < 3600000)) ev.push({ id: 'appt-' + (x.id || ms), title: noDash(x.what), allDay: !!x.noTime, ms, where: noDash(x.where || '') }); });
    ev.sort((p, q) => (p.allDay ? -1 : p.ms) - (q.allDay ? -1 : q.ms));
    cal = { at: new Date(now).toISOString(), events: [] }; cal._ev = ev;
  }
  if (!cal || !cal.at || now - Date.parse(cal.at) > 20 * 3600 * 1000) {
    return { k: 'cal', icon: '📅', st: 'warn', t: 'היומן לא נקרא הבוקר', sub: 'נקרא מהמחשב, והוא היה כבוי. אנסה שוב', go: 'cal' };
  }
  const ev = cal._ev || todayEvents(cal, now);
  if (!ev.length) return { k: 'cal', icon: '📅', st: 'done', t: 'ביומן: אין כלום היום', sub: '', go: 'cal' };
  return {
    _ev: ev,
    k: 'cal', icon: '📅', st: 'todo',
    t: 'ביומן היום: ' + (ev.length === 1 ? 'דבר אחד' : ev.length + ' דברים'),
    sub: ev.slice(0, 4).map(e => (e.allDay ? '' : hhmm(e.ms) + ' ') + clip(e.title, 50)).join(' · '),
    go: 'cal',
  };
}

function clientsItem(health) {
  // 11.11.2026, Itzik: "כל הלקוחות תקינים" was written while no customer could transcribe a voice note. The real tests of
  // tenant-check.js (every 10 minutes: voice notes, transcription as his user, visits, answers, page) join the health cards,
  // and a stale check (the checker itself stopped) is a problem too.
  let tc = null;
  try { tc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'status', 'tenant-check.json'), 'utf8')); } catch (e) {}
  const tcOld = !tc || Date.now() - Date.parse(tc.at) > 40 * 60000;
  const cards = ((health && health.cards) || []).filter(c => c && c.id !== 'abaitzik' && !c.paused)
    .map(c => { const r = tc && tc.tenants && tc.tenants[c.id]; return Object.assign({}, c, { problems: (c.problems || []).concat(r ? r.problems || [] : []).concat(tcOld ? ['הבודק האוטומטי לא רץ יותר מ 40 דקות'] : []) }); });
  if (!cards.length) return { k: 'clients', icon: '👥', st: 'warn', t: 'אין נתונים על הלקוחות', sub: '' };
  const bad = cards.filter(c => (c.problems || []).length);
  if (!bad.length) return { k: 'clients', icon: '👥', st: 'done', t: (cards.length === 1 ? 'הלקוח תקין' : cards.length === 2 ? 'שני הלקוחות תקינים' : 'כל ' + cards.length + ' הלקוחות תקינים'), sub: cards.map(c => noDash(String(c.title || c.id).replace(/^המוניטור של /, ''))).join(', ') };
  return {
    k: 'clients', icon: '👥', st: 'warn',
    t: bad.length === 1 ? 'לקוח אחד עם תקלה' : bad.length + ' לקוחות עם תקלה',
    sub: bad.map(c => noDash(String(c.title || c.id).replace(/^המוניטור של /, '')) + ': ' + clip(c.problems[0], 50)).join(' · ') + '. אני מטפל',
  };
}

// Leads of the last 24 hours: site leads held in the chat, and contacts that are not closed.
// 20.11.2026: a lead that came on WhatsApp is only a biz record (no chat line), so the records count too. A site lead is both
// (a chat line and a biz record with the same time), so it is counted once, by the record.
function leadsItem(chat, contacts, now, isTest, biz) {
  const t = isTest || (() => false);
  const site = (chat || []).filter(m => m && m.heldWhy === 'lead' && m.at && now - Date.parse(m.at) <= DAY && !t(m.text));
  const recs = (biz || []).filter(r => r && r.kind === 'lead' && !r.test && r.at && now - Date.parse(r.at) <= DAY && !t(String(r.name || '') + ' ' + String(r.phone || '') + ' ' + String(r.email || '')));
  const siteOnly = site.filter(m => !recs.some(r => Math.abs(Date.parse(r.at) - Date.parse(m.at)) < 2000));
  const other = (contacts || []).filter(c => c && c.status !== 'done' && !c.test && c.at && now - Date.parse(c.at) <= DAY);
  const n = siteOnly.length + recs.length + other.length;
  if (!n) return { k: 'leads', icon: '🔔', st: 'done', t: 'לידים: אין חדשים מאתמול', sub: '' };
  return { k: 'leads', icon: '🔔', st: 'warn', t: n === 1 ? 'ליד חדש אחד מחכה לך' : n + ' לידים חדשים מחכים לך', sub: 'בעסק שלי, לחזור אליהם היום', go: 'biz' };
}

/*
  14.11.2026, Itzik: "אני רוצה בודק לידים. תרשום למנהל". The leads of the table (data/biz): one still "חדש" two hours
  after it came in, and one whose day to get back to has come and is not closed, are both on the card by name until handled.
  (leadsItem above only counts the last 24 hours; Ofira sat as "חדש" for two days and no one said a word.)
*/
function bizLeadsCheck(biz, now, isTest) {
  const t = isTest || (() => false);
  const ilDay = ms => new Date(ms).toLocaleDateString('en-CA', { timeZone: TZ });
  const today = ilDay(now);
  // 18.11.2026 (review): a full ISO nextAt is due on its Israel day; a date only one is already a day
  const dueDay = v => { v = String(v || ''); if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v; const ms = Date.parse(v); return isNaN(ms) ? v.slice(0, 10) : ilDay(ms); };
  const live = (biz || []).filter(r => r && (r.kind === 'lead' || r.kind === 'customer') && !r.test && !t(String(r.name || '') + ' ' + String(r.phone || '') + ' ' + String(r.email || '')));
  // 25.11.2026, Itzik: a trial signup is nobody to call back (lib/leads.js); the board brings it up a week later, so it is not 'not handled' here
  const fresh = live.filter(r => r.status === 'חדש' && r.source !== 'signup' && r.at && now - Date.parse(r.at) >= 2 * 3600 * 1000);
  const due = live.filter(r => r.status !== 'חדש' && r.status !== 'נסגר' && r.status !== 'אבד' && r.nextAt && dueDay(r.nextAt) <= today);
  // 14.11.2026, Itzik: "בלידים תרשום גם באיזה שעה הגיעו": the day and hour it came in, then how long ago.
  const when = r => { const d = new Date(Date.parse(r.at)); return d.toLocaleDateString('he-IL', { timeZone: TZ, day: 'numeric', month: 'numeric' }) + ' בשעה ' + hhmm(Date.parse(r.at)); };
  const age = r => { const h = Math.floor((now - Date.parse(r.at)) / 3600000); return 'הגיע ' + when(r) + ', ' + (h < 24 ? 'לפני ' + h + ' שעות' : h < 48 ? 'אתמול' : 'לפני ' + Math.floor(h / 24) + ' ימים'); };
  return { fresh, due, age, dueDay, today };
}
function bizLeadsItem(biz, now, isTest) {
  // a monitor with no leads table at all gets no line
  if (!(biz || []).some(r => r && (r.kind === 'lead' || r.kind === 'customer'))) return null;
  const { fresh, due, age, dueDay, today } = bizLeadsCheck(biz, now, isTest);
  const base = { k: 'bizleads', icon: '🕵️', go: 'biz' };
  if (!fresh.length && !due.length) return Object.assign(base, { st: 'done', t: 'בודק לידים: כל ליד טופל', sub: '' });
  const nm = r => clip(r.name || 'בלי שם', 24);
  const parts = [];
  if (fresh.length) parts.push((fresh.length === 1 ? 'לא טופל: ' : fresh.length + ' לא טופלו: ') + fresh.map(r => nm(r) + ' (' + age(r) + ')').join(', '));
  // 20.11.2026: a day that already passed is not "today": say which day it was due (Ofira's 16.11 showed as "היום")
  const dm = r => { const [, m, d] = dueDay(r.nextAt).split('-'); return (+d) + '.' + (+m); };
  const dueToday = due.filter(r => dueDay(r.nextAt) === today);
  const late = due.filter(r => dueDay(r.nextAt) < today);
  if (dueToday.length) parts.push('הגיע היום לחזור: ' + dueToday.map(nm).join(', '));
  if (late.length) parts.push('היה אמור לחזור כבר: ' + late.map(r => nm(r) + ' (ב' + dm(r) + ')').join(', '));
  const n = fresh.length + due.length;
  return Object.assign(base, { st: 'warn', t: n === 1 ? 'בודק לידים: ליד אחד מחכה לך' : 'בודק לידים: ' + n + ' לידים מחכים לך', sub: parts.join('. ') });
}

// plate: the queue of /home/monitor/plate-queue.json (order, posted, postedAt, name).
function plateItem(queue, now) {
  const q = Array.isArray(queue) ? queue.slice() : [];
  const today = dayKey(now);
  const up = q.find(x => x && x.postedAt && dayKey(Date.parse(x.postedAt)) === today);
  if (up) return { k: 'plate', icon: '🍽️', st: 'done', t: 'מה בצלחת עלה היום', sub: clip(up.name, 60), go: 'plate' };
  const next = q.filter(x => x && !x.posted).sort((a, b) => (a.order || 0) - (b.order || 0))[0];
  if (!next) return { k: 'plate', icon: '🍽️', st: 'warn', t: 'מה בצלחת: אין סטורי מוכן בתור', sub: 'אכין את הבאים' };
  return { k: 'plate', icon: '🍽️', st: 'todo', t: 'להעלות היום מה בצלחת', sub: clip(next.name, 60) + '. אחרי ההעלאה ✅ עלה באריח', go: 'plate' };
}

/*
  11.11.2026, Itzik: "תבדוק עם המנהל אם הוא גם עדכן באתר של אבא איציק את מה בצלחת האחרון, ב highlight. צריך להיות חלק
  מהעבודה שלו, תכניס את זה ככלל." Peas (6.11) and yogurt (9.11) were ticked posted but never reached /plate/: the site
  script took only "approved" items. Rule: every story marked posted is on the site (onSite) and in the Instagram
  highlight "מה בצלחת? 🍽️" within the day. An hour after posting the manager sends the PC job itself (once per item)
  and shows a warn line until onSite. Items before SINCE were checked by hand (the carrot is a text story, not on /plate/).
*/
const PLATE_SINCE = '2026-11-05';
function plateSiteMissing(queue, now) {
  return (Array.isArray(queue) ? queue : []).filter(x => x && x.posted && !x.onSite && x.postedAt
    && x.postedAt.slice(0, 10) >= PLATE_SINCE && now - Date.parse(x.postedAt) >= 3600000);
}
function plateSiteItem(queue, now) {
  const miss = plateSiteMissing(queue, now);
  if (!miss.length) return null;
  return { k: 'platesite', icon: '🍽️', st: 'warn', t: 'מה בצלחת: ' + miss.length + ' שעלו ועוד לא באתר ובהיילייט',
    sub: clip(miss.map(x => String(x.name || x.id).split(' (')[0]).join(', '), 80) + '. שלחתי למחשב לעדכן', go: 'plate' };
}
function plateSiteJob(it) {
  return 'מה בצלחת, בדיקת המנהל: "' + it.name + '" (id ' + it.id + ') סומן שעלה ב ' + it.postedAt.slice(0, 10) + ' ועוד לא באתר. '
    + 'cd C:/Users/User/clip/plate_tile && python publish_plate.py ' + it.id
    + ' (אם הקובץ כבר נמחק מהשרת: --src עם העותק המקומי מ C:/Users/User/clip, אותה גרסה). אם אין מלל, לחלץ פריימים ולהעתיק את המלל של כל מסך ל texts.json ולהריץ עם --text. בלי מקפים.'
    + ' אחר כך, בכרום בחשבון abaitzik: לבדוק שהסטורי נמצא בהיילייט "מה בצלחת? 🍽️" אחרון. אם לא, מהארכיון: "הוספה להיילייט", ההיילייט הקיים בלבד, לא ליצור חדש ולא לגעת בסטוריז אחרים.';
}

// 8.11: what the manager closed by himself today (manager-work.js), and what stays with Itzik.
function workItems(work) {
  const it = (work && work.items) || [];
  const out = [];
  const sweeps = it.filter(x => x.kind === 'mailsweep' && x.status !== 'failed');
  const last = sweeps[sweeps.length - 1];
  if (last) out.push({ k: 'mailsweep', icon: '📬', st: last.status === 'needsItzik' ? 'warn' : 'done', t: last.status === 'needsItzik' ? 'עברתי על המיילים, יש דבר שמחכה לך' : 'עברתי על המיילים, אין דחוף', sub: clip(last.line, 200), go: 'answers' });
  const done = it.filter(x => x.status === 'done');
  const him = it.filter(x => x.status === 'needsItzik' && x.kind !== 'mailsweep');
  if (done.length) out.push({ k: 'work', icon: '🛠️', st: 'done', t: 'עשיתי לבד: ' + (done.length === 1 ? 'דבר אחד' : done.length + ' דברים'), sub: clip(done.map(x => x.text + ': ' + x.line).join(' · '), 160), go: 'reminders' });
  if (him.length) out.push({ k: 'work2', icon: '🙋', st: 'warn', t: 'נשאר לך: ' + (him.length === 1 ? 'דבר אחד' : him.length + ' דברים'), sub: clip(him.map(x => x.text + ': ' + x.line).join(' · '), 160), go: 'reminders' });
  return out;
}

// status: docs/status/queue.json [{date, topic, caption, posted?}]. Saturday is a day off (whatsapp-status-tile).
function statusItem(queue, now, done) {
  if (weekday(now) === 6) return { k: 'status', icon: '📲', st: 'done', t: 'סטטוס וואטסאפ: שבת, לא מעלים', sub: '' };
  const today = dayKey(now);
  const it = (Array.isArray(queue) ? queue : []).find(x => x && x.date === today);
  if (!it && Object.values(done || {}).some(t => dayKey(Date.parse(t)) === today)) return { k: 'status', icon: '📲', st: 'done', t: 'סטטוס וואטסאפ עלה', sub: '', go: 'status' };
  if (!it) return { k: 'status', icon: '📲', st: 'warn', t: 'סטטוס וואטסאפ להיום לא הוכן', sub: 'אכין אותו עכשיו', go: 'status' };
  if (it.posted) return { k: 'status', icon: '📲', st: 'done', t: 'סטטוס וואטסאפ עלה', sub: noDash(it.topic || ''), go: 'status' };
  return { k: 'status', icon: '📲', st: 'todo', t: 'להעלות סטטוס וואטסאפ', sub: 'מוכן באריח: ' + noDash(it.topic || '') + ', 3 נגיעות', go: 'status' };
}

// 15.11.2026, Itzik: "חלק מעבודת המנהל זה לדאוג שתמיד יהיו פוסטים למפרע". The manager watches that the
// LinkedIn queue reaches two weeks ahead; stock-check.js (every morning) asks for more posts when it does not.
function linkedinStockItem(queue, now) {
  if (!Array.isArray(queue) || !queue.length) return null; // no LinkedIn at all (tests, a new monitor)
  const q = (Array.isArray(queue) ? queue : []).filter(x => x && !x.posted && !x.failed && !linkedinRejected(x) && x.date >= dayKey(now));
  // 16.11.2026: build() passes now as a number (Date.now()); now.getTime() threw, and every manager round since 15.11 18:00
  // died, so the manager card and the agents on "המנהל שלי" were empty. Either a Date or a number works.
  const want = new Date(+now + 14 * 86400000).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const last = q.map(x => String(x.date)).sort().pop() || '';
  if (last >= want) return null;
  const d = (s) => s.split('-').reverse().slice(0, 2).map(Number).join('.');
  return { k: 'linkedinstock', icon: '💼', st: 'todo', t: last ? 'פוסטים ללינקדין רק עד ' + d(last) : 'אין פוסטים ללינקדין בתור',
    sub: 'צריך עד ' + d(want) + '. ביקשתי פוסטים חדשים, הם יגיעו אליך לאישור' };
}

// 21.11.2026: a post Itzik said no to ("איציק לא אישר", rejectedAt) is his decision, not a fault. It used to show as
// "פוסט לינקדין לא עלה" in the manager card, which went into the evening reminder and then into the fault mail.
function linkedinRejected(x) { return !!x && (!!x.rejectedAt || /^איציק לא אישר/.test(String(x.failed || ''))); }

// 9.11: LinkedIn posts wait for his approval in the "🔔 לאישורך" strip, and nothing reminded him.
// queue: data/linkedin/queue.json [{id, date, time, approved?, posted?, failed?}]. Nothing in the queue: no line at all.
function linkedinItem(queue, now) {
  // 15.11.2026: a post stopped for naming Shachar is not a fault to report.
  queue = (Array.isArray(queue) ? queue : []).filter(x => x && !/^שחר בהשהיה/.test(String(x.failed || '')) && !linkedinRejected(x));
  const q = queue.filter(x => x && !x.posted);
  const upToday = (Array.isArray(queue) ? queue : []).find(x => x && x.posted && x.date === dayKey(now));
  if (upToday && !q.some(x => x.failed)) return { k: 'linkedin', icon: '💼', st: 'done', t: 'פוסט לינקדין עלה היום', sub: q.length ? 'הבא: ' + q.sort((a, b) => String(a.date).localeCompare(String(b.date)))[0].date.split('-').reverse().slice(0, 2).join('.') : '' };
  if (!q.length) return null;
  const today = dayKey(now), hm = hhmm(now);
  const stuck = q.filter(x => x.approved && overdue(x, now, 60));
  if (stuck.length && !q.some(x => x.failed)) return { k: 'linkedin', icon: '💼', st: 'warn', t: 'פוסט לינקדין אושר אבל לא עלה', sub: 'מתוזמן ל ' + stuck[0].date.split('-').reverse().slice(0, 2).join('.') + ' ' + (stuck[0].time || '09:00') + '. אבדוק' };
  const failed = q.filter(x => x.failed);
  if (failed.length) return { k: 'linkedin', icon: '💼', st: 'warn', t: 'פוסט לינקדין לא עלה', sub: clip(String(failed[0].failed), 90) };
  const wait = q.filter(x => !x.approved).sort((a, b) => String(a.date + (a.time || '')).localeCompare(String(b.date + (b.time || ''))));
  if (wait.length) {
    const f = wait[0], d = String(f.date || '').split('-');
    const due = f.date < today || (f.date === today && (f.time || '09:00') <= hm);
    const when = d.length === 3 ? d[2] + '.' + d[1] + ' ב ' + (f.time || '09:00') : '';
    return { k: 'linkedin', icon: '💼', st: f.date <= today ? 'warn' : 'todo',
      t: wait.length === 1 ? 'פוסט לינקדין מחכה לאישורך' : wait.length + ' פוסטים בלינקדין מחכים לאישורך',
      sub: (due ? 'הזמן שלו עבר, הוא לא יעלה בלי אישור. ' : '') + 'מתוזמן ל ' + when + '. הכרטיס ברצועה 🔔 לאישורך' };
  }
  const next = q.sort((a, b) => String(a.date + (a.time || '')).localeCompare(String(b.date + (b.time || ''))))[0];
  return { k: 'linkedin', icon: '💼', st: 'done', t: 'פוסט לינקדין אושר', sub: 'יעלה לבד ב ' + next.date.split('-').reverse().slice(0, 2).join('.') + ' ' + (next.time || '09:00') };
}

// 9.11.2026, Itzik: the manager makes sure there are videos for "מה בצלחת" and the WhatsApp statuses, that the
// candle posts on Instagram work, and that LinkedIn has a post going up or gone up. Read only checks of the
// queues and of the media files on disk; nothing is posted or sent from here.
// 12.11.2026: queue files carry a cache-buster ("media/site-1511.mp4?v=1011b"); the query is not part of the name on disk.
function hasFile(repo, dir, f) { try { return !!f && fs.statSync(path.join(repo, 'docs', dir, String(f).split(/[?#]/)[0])).size > 1000; } catch (e) { return false; } }
function minutes(hm) { const p = String(hm || '09:00').split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); }
function overdue(x, now, graceMin) { // an item whose date and hour passed more than graceMin minutes ago
  const today = dayKey(now);
  if (x.date < today) return true;
  return x.date === today && minutes(x.time) + graceMin < minutes(hhmm(now));
}

function plateStockItem(queue, repo) {
  if (!repo || !Array.isArray(queue)) return null;
  const left = queue.filter(x => x && !x.posted);
  const ready = left.filter(x => hasFile(repo, 'plate', x.file));
  const missing = left.length - ready.length;
  if (missing) return { k: 'platestock', icon: '🎞️', st: 'warn', t: 'מה בצלחת: חסר קובץ וידאו ל ' + missing + ' מהסטוריז בתור', sub: 'אבדוק ואשלים', go: 'plate' };
  if (ready.length < 3) return { k: 'platestock', icon: '🎞️', st: 'warn', t: 'מה בצלחת: נשארו רק ' + ready.length + ' סרטונים מוכנים', sub: 'אכין עוד', go: 'plate' };
  return { k: 'platestock', icon: '🎞️', st: 'done', t: 'מה בצלחת: ' + ready.length + ' סרטונים מוכנים בתור', sub: '', go: 'plate' };
}

function statusStockItem(queue, repo, now, done) {
  // 13.11.2026: the item leaves the queue after it is posted (cleanup commit), so a date marked posted counts as ready
  const postedDays = new Set(Object.values(done || {}).map(t => dayKey(Date.parse(t))));
  if (!repo || !Array.isArray(queue)) return null;
  const miss = [];
  for (let i = 0; i < 7; i++) { // 11.11.2026, Itzik: a full week ahead, like the candles. Saturday is a day off
    const ms = now + i * DAY, d = dayKey(ms);
    if (weekday(ms) === 6) continue;
    const it = queue.find(x => x && x.date === d);
    if (postedDays.has(d)) continue;
    if (!it || !hasFile(repo, 'status', it.file)) miss.push(d.split('-').reverse().slice(0, 2).join('.') + (it ? ' (חסר קובץ)' : ''));
  }
  if (miss.length) return { k: 'statusstock', icon: '🎬', st: 'warn', t: 'סטטוס וואטסאפ: לא מוכן ל ' + miss.join(', '), sub: 'אכין', go: 'status' };
  return { k: 'statusstock', icon: '🎬', st: 'done', t: 'סטטוסים לשבוע הקרוב מוכנים', sub: '', go: 'status' };
}

// candles on Instagram: ner-queue.json (waiting) and ner-posted.json (what went out, failed set on an error).
function candlesItem(queue, posted, repo, now) {
  if (!repo || !Array.isArray(queue)) return null;
  const pl = (Array.isArray(posted) ? posted : Object.values(posted || {})).filter(x => x && x.date);
  const late = queue.filter(x => x && !x.posted && overdue(x, now, 90));
  const today = dayKey(now), from = dayKey(now - 3 * DAY);
  const failed = pl.filter(x => x.failed && x.date >= from);
  const noFile = queue.filter(x => x && !x.posted && x.date >= today && x.date <= dayKey(now + 2 * DAY) && !hasFile(repo, 'ner', x.file));
  const last = pl.filter(x => x.posted).map(x => x.date).sort().pop();
  if (failed.length) return { k: 'candles', icon: '🕯️', st: 'warn', t: 'נרות באינסטגרם: ' + failed.length + ' פרסומים נכשלו', sub: clip(String(failed[0].name) + ': ' + String(failed[0].failed), 90) };
  if (late.length) return { k: 'candles', icon: '🕯️', st: 'warn', t: 'נרות באינסטגרם: ' + late.length + ' פוסטים לא עלו בזמן', sub: clip(late[0].name + ' ' + late[0].date.split('-').reverse().slice(0, 2).join('.') + ' ' + late[0].time, 90) };
  if (noFile.length) return { k: 'candles', icon: '🕯️', st: 'warn', t: 'נרות: חסר קובץ וידאו ל ' + noFile.length + ' פרסומים הקרובים', sub: clip(noFile[0].name, 60) };
  if (!last || last < dayKey(now - 2 * DAY)) return { k: 'candles', icon: '🕯️', st: 'warn', t: 'נרות באינסטגרם: לא עלה כלום ב יומיים האחרונים', sub: last ? 'האחרון עלה ב ' + last.split('-').reverse().slice(0, 2).join('.') : '' };
  return { k: 'candles', icon: '🕯️', st: 'done', t: 'נרות באינסטגרם עובד', sub: 'האחרון עלה ב ' + last.split('-').reverse().slice(0, 2).join('.') + ', בתור ' + queue.filter(x => x && !x.posted).length };
}

// 10.11.2026, Itzik: a returned form that needs him must blink in the monitor, and the manager makes sure it lands there.
// h: lib/handle.js summary {n, oldest, hours}. No open item: no line. The tile itself never depends on quiet hours.
// 15.11.2026, Itzik: "תבדוק שיש מספיק מקום לכולם". The server disk is shared by every monitor; at night it filled
// (customer git history) and transcription failed. Under 8G free is a line, under 4G is a warning.
function diskItem(freeBytes) {
  if (typeof freeBytes !== 'number' || !isFinite(freeBytes)) return null;
  const g = Math.round(freeBytes / 1e8) / 10;
  if (freeBytes >= 8e9) return { k: 'disk', icon: '💾', st: 'done', t: 'מקום בשרת: ' + g + ' ג׳יגה פנויים', sub: 'מספיק לכל המוניטורים' };
  return { k: 'disk', icon: '💾', st: freeBytes < 4e9 ? 'warn' : 'todo', t: 'מקום בשרת: רק ' + g + ' ג׳יגה פנויים',
    sub: 'לבדוק du -sh /home/*/*/.git ו /tmp, ולפנות. מתחת ל 3 ג׳יגה תמלול ושמירות נכשלים אצל לקוחות' };
}

function handleItem(h) {
  if (!h || !h.n) return null;
  const o = h.oldest || {};
  const age = h.hours >= 24 ? Math.floor(h.hours / 24) + ' ימים' : h.hours >= 1 ? Math.floor(h.hours) + ' שעות' : 'פחות משעה';
  return { k: 'handle', icon: '📋', st: 'warn', t: h.n === 1 ? 'פריט אחד מחכה לטיפול שלך' : h.n + ' פריטים מחכים לטיפול שלך',
    sub: clip((o.who || '') + ': ' + (o.title || ''), 80) + '. הוותיק ביותר מחכה ' + age + '. האריח 📋 לטיפול במסך הראשי', go: o.link || 'answers', hours: h.hours };
}

// 10.11.2026, Itzik: a returned setup form is pulled into the customer's monitor, and this is the manager's duty (lib/setup-intake.js).
function intakeItems(sum, now) { try { return require('./setup-intake.js').managerLines(sum, now); } catch (e) { return []; } }

// 10.11.2026, Itzik: always check in Vercel that we are not building too much deployment history (it is also the manager's job).
// vh: data/status/vercel-history.json, written daily by vercel-check.js on the PC. undefined: this is not Itzik's monitor, no line.
function vercelItem(vh, now) {
  if (vh === undefined) return null;
  const base = { k: 'vercel', icon: '▲' };
  if (!vh || !Array.isArray(vh.projects)) return Object.assign(base, { st: 'warn', t: 'ורסל: בדיקת היסטוריית הפריסות עוד לא רצה', sub: 'המשימה AbaItzikVercelCheck במחשב, node vercel-check.js' });
  const age = now - Date.parse(vh.at);
  if (!(age < 36 * 3600e3)) return Object.assign(base, { st: 'warn', t: 'ורסל: בדיקת הפריסות לא רצה יותר מיום וחצי', sub: 'המחשב כבוי, או שהמשימה AbaItzikVercelCheck נעצרה' });
  // 19.11.2026, Itzik: removing old deployments is a standing approval. vercel-check.js removes them every morning (keeps 5);
  // the line warns only when that failed, or when a project still deploys too often.
  const rmErr = (vh.errors || []).filter(e => / remove: /.test(e));
  if (rmErr.length) return Object.assign(base, { st: 'warn', t: 'ורסל: הניקוי האוטומטי של פריסות ישנות נכשל', sub: clip(rmErr[0], 110) });
  const bad = vh.projects.filter(p => p.count > 30 || p.last24 > 6).sort((a, b) => b.count - a.count);
  if (bad.length) {
    const b = bad[0];
    return Object.assign(base, { st: 'warn', t: 'ורסל: ' + b.name + ' שומר ' + b.count + ' פריסות, ' + b.last24 + ' ב 24 שעות האחרונות',
      sub: clip((bad.length > 1 ? 'עוד ' + (bad.length - 1) + ' פרויקטים. ' : '') + 'לאחד תיקונים לפריסה אחת. הישנות נמחקות לבד כל בוקר, נשארות 5', 110) });
  }
  const top = vh.projects[0];
  const rm = Object.values(vh.removed || {}).reduce((x, y) => x + y, 0);
  return Object.assign(base, { st: 'done', t: 'ורסל: היסטוריית הפריסות תקינה', sub: (rm ? 'מחקתי ' + rm + ' פריסות ישנות. ' : '') + (top ? 'הגדול ביותר: ' + top.name + ', ' + top.count + ' פריסות' : '') });
}

// 10.11.2026, Itzik: the agent that walks every monitor and presses every button is part of the manager's job.
// gs: data/status/guard-summary.json, written by /home/monitor/monitor-guard/run.sh (4 times a day). undefined: not Itzik's monitor.
function guardItem(gs, now) {
  if (gs === undefined) return null;
  const base = { k: 'guard', icon: '🖱️' };
  if (!gs || !Array.isArray(gs.monitors) || !gs.monitors.length) return Object.assign(base, { st: 'warn', t: 'בודק הלחיצות עוד לא רץ', sub: 'monitor-guard.timer בשרת' });
  if (!(now - Date.parse(gs.at) < 9 * 3600e3)) return Object.assign(base, { st: 'warn', t: 'בודק הלחיצות לא רץ יותר מ 9 שעות', sub: 'monitor-guard.timer בשרת' });
  const bad = gs.monitors.filter(m => m.fails > 0);
  const n = gs.monitors.reduce((a, m) => a + (m.checked || 0), 0);
  if (bad.length) {
    const tot = bad.reduce((a, m) => a + m.fails, 0);
    return Object.assign(base, { st: 'warn', t: 'בודק הלחיצות: ' + tot + ' כפתורים לא עובדים ב ' + bad.length + ' מוניטורים',
      sub: clip(bad.map(m => m.name + ': ' + m.fails).join(', ') + '. ' + ((bad[0].first || [])[0] || ''), 120) });
  }
  return Object.assign(base, { st: 'done', t: 'בודק הלחיצות: הכל עובד', sub: gs.monitors.length + ' מוניטורים, ' + n + ' כפתורים נבדקו' });
}


// 19.11.2026, Itzik: "איך נעשה שכל מה שעובד לא יישבר בזמן שאנחנו מעדכנים". rs: data/status/routes-summary.json, written every
// 10 minutes by /home/monitor/monitor-guard/route-check.js (pages, uploads, chat, forms, ntfy, failed units). undefined: not his.
function routesItem(rs, now) {
  if (rs === undefined) return null;
  const base = { k: 'routes', icon: '🧪' };
  if (!rs || !rs.at) return Object.assign(base, { st: 'warn', t: 'בודק הכתובות עוד לא רץ', sub: 'monitor-routes.timer בשרת' });
  if (!(now - Date.parse(rs.at) < 40 * 60e3)) return Object.assign(base, { st: 'warn', t: 'בודק הכתובות לא רץ יותר מ 40 דקות', sub: 'monitor-routes.timer בשרת' });
  const f = rs.fails || [];
  const n = (rs.monitors || []).length;
  if (f.length) return Object.assign(base, { st: 'warn', t: 'בודק הכתובות: ' + clip(f[0], 70), sub: clip((f.length > 1 ? 'ועוד ' + (f.length - 1) + ': ' + f.slice(1).join('. ') + '. ' : '') + 'פרטים: routes-summary.json', 120) });
  return Object.assign(base, { st: 'done', t: 'בודק הכתובות: הכל עונה', sub: n + ' מוניטורים: דף, העלאות, צ׳אט, טפסים, התראות ושירותים בשרת' });
}


// 19.11.2026: fs: data/status/flows-summary.json, written twice a day by /home/monitor/monitor-guard/flow-check.js on the
// test monitor tb0dec1 (a big file really goes up and reaches the chat, the campaign interviewer really answers).
function flowsItem(fs_, now) {
  if (fs_ === undefined) return null;
  // 29.11.2026: tb0dec1 is disconnected on purpose (Itzik, 27.11: "לנתק את כל המוניטורים חוץ מאלון"). flow-check.js then writes
  // skipped:true and checks nothing; that is not a failure, so no line on the card.
  if (fs_ && fs_.skipped) return null;
  const base = { k: 'flows', icon: '🔁' };
  if (!fs_ || !fs_.at) return Object.assign(base, { st: 'warn', t: 'בודק הזרימות עוד לא רץ', sub: 'monitor-flows.timer בשרת' });
  if (!(now - Date.parse(fs_.at) < 14 * 3600e3)) return Object.assign(base, { st: 'warn', t: 'בודק הזרימות לא רץ יותר מ 14 שעות', sub: 'monitor-flows.timer בשרת' });
  const f = fs_.fails || [];
  if (f.length) return Object.assign(base, { st: 'warn', t: 'בודק הזרימות: ' + clip(f[0], 70), sub: clip((f.length > 1 ? 'ועוד: ' + f.slice(1).join('. ') + '. ' : '') + 'על מוניטור הבדיקה', 120) });
  return Object.assign(base, { st: 'done', t: 'בודק הזרימות: עובד באמת', sub: 'במוניטור הבדיקה: סרטון עלה והגיע לצ׳אט, מראיין הקמפיינים ענה' });
}


// 16.11.2026, Itzik: "בדיקה של הוואטסאפ היא מתקינה לכל המוניטורים". h: lib/wa-health.js check(), Itzik's monitor only
// (every number, his and the customers', goes through his bridge). undefined: not Itzik's monitor, no line.
function waItem(h) {
  if (h === undefined) return null;
  const base = { k: 'wa', icon: '💬', go: 'answers' };
  if (!h) return Object.assign(base, { st: 'warn', t: 'בדיקת הוואטסאפ לא רצה', sub: 'lib/wa-health.js' });
  const p = require('./wa-health.js').problems(h);
  const n = (h.monitors || []).length;
  if (p.length) return Object.assign(base, { st: 'warn', t: 'וואטסאפ: ' + clip(p[0], 70), sub: clip((p.length > 1 ? 'ועוד ' + (p.length - 1) + ': ' + p.slice(1).join('. ') + '. ' : '') + 'יומן /var/log/monitor-wa.log', 120) });
  return Object.assign(base, { st: 'done', t: 'וואטסאפ: כל התשובות יוצאות', sub: n + (n === 1 ? ' מספר מחובר' : ' מספרים מחוברים') + ', אין תקלות ביומן' });
}

// 12.11.2026, Itzik: "אבטחה זה מעלה ראשונה וזה חלק מעבודות המנהל השוטפות". The FIRST line of every round.
// ss: data/status/security-summary.json, written by setup/security-check.py (root, 06:50 and 16:50). undefined: not Itzik's monitor.
function securityItem(ss, now) {
  if (ss === undefined) return null;
  const base = { k: 'security', icon: '🔒' };
  if (!ss || !Array.isArray(ss.checks) || !ss.checks.length) return Object.assign(base, { st: 'warn', t: 'בודק האבטחה עוד לא רץ', sub: 'monitor-security.timer בשרת' });
  if (!(now - Date.parse(ss.at) < 14 * 3600e3)) return Object.assign(base, { st: 'warn', t: 'בודק האבטחה לא רץ יותר מ 14 שעות', sub: 'monitor-security.timer בשרת' });
  const bad = ss.checks.filter(c => !c.ok);
  if (bad.length) return Object.assign(base, { st: 'warn', t: 'אבטחה: ' + (bad.length === 1 ? 'בעיה אחת' : bad.length + ' בעיות') + ', מטפל עכשיו',
    sub: clip(bad.map(c => c.t + (c.sub ? ': ' + c.sub : '')).join(' · '), 200) });
  return Object.assign(base, { st: 'done', t: 'אבטחה: כל ' + ss.checks.length + ' הבדיקות עברו', sub: 'בידוד לקוחות, קודים, יומנים, אתרים, שרת' });
}

// 11.11.2026, Itzik: "מי אחראי לבדוק את המייל שמטא מגיעה?" External approvals (Meta, Google) are the manager's job until they close.
// list: data/manager/approvals.json (approvals.js). Pending only: a quiet done line. Rejected, needs info or late: warn. Not submitted: todo.
function approvalsItem(list, now) {
  if (!Array.isArray(list) || !list.length) return null;
  const A = require('../approvals.js');
  const open = list.filter(a => A.OPEN(a.status));
  const base = { k: 'approvals', icon: '🛡️' };
  if (!open.length) return Object.assign(base, { st: 'done', t: 'אישורים חיצוניים: הכל אושר' });
  const bad = open.filter(a => a.status === 'needsInfo' || a.status === 'rejected' || (a.status === 'pending' && a.expectBy && dayKey(now) > a.expectBy));
  const st = bad.length ? 'warn' : open.some(a => a.status === 'notSubmitted') ? 'todo' : 'done';
  const head = bad[0] || open[0];
  return Object.assign(base, { st, t: 'אישורים חיצוניים: ' + head.title + ', ' + A.LABEL[head.status],
    sub: clip(open.map(a => a.title + ': ' + A.LABEL[a.status] + (a.checkedAt ? ' (נבדק ' + a.checkedAt.slice(8, 10) + '.' + a.checkedAt.slice(5, 7) + ')' : '')).join(' · '), 160) });
}

// 12.11.2026, Itzik: "סטורי כל יום מה AI בחשבון שלי, יום עברית יום אנגלית, וזה אחד הדברים שהמנהל צריך לעשות".
// st: /home/monitor/abaitzik-story-state.json written by ai-story-abaitzik.js (from 21:00, after the AI channels post).
function storyItem(st, now) {
  if (st === undefined) return null;
  const today = dayKey(now), yest = dayKey(now - 86400000);
  const lang = (l) => l === 'he' ? 'עברית' : l === 'en' ? 'אנגלית' : '';
  const next = lang((st && st.lastLang) === 'he' ? 'en' : 'he');
  const base = { k: 'aistory', icon: '🤖', go: 'status' };
  if (st && (st.date === today || st.date === yest) && st.failed)
    return Object.assign(base, { st: 'warn', t: 'סטורי AI ב abaitzik לא עלה ' + (st.date === today ? 'היום' : 'אתמול'), sub: noDash(String(st.failed)).slice(0, 120) });
  if (st && st.date === today && st.story) return Object.assign(base, { st: 'done', t: st.story === 'remind' ? 'קישור לשיתוף סטורי AI נשלח לך בוואטסאפ' : 'סטורי AI עלה היום ב abaitzik', sub: lang(st.lastLang) });
  if (weekday(now) === 6) return Object.assign(base, { st: 'done', t: 'סטורי AI: שבת, לא עולה', sub: '' });
  const was = st && st.date === yest && st.story ? 'אתמול ב' + lang(st.lastLang) + '. ' : '';
  return Object.assign(base, { st: 'done', t: 'סטורי AI ב abaitzik: קישור לשיתוף יגיע הערב בוואטסאפ', sub: was + 'הערב ב' + next + ', אחרי שהערוצים מעלים' });
}

// 17.11.2026, Itzik: "סוכן שבודק קמפיין, שכל מודעה משויכת בסוף המודעה לאן שהיא צריכה ללכת". Monitor ads go to the
// signup page /start, the rest to the page with the WhatsApp button. cd: data/status/campaign-dest.json (campaign-dest-check.js, every 30 minutes).
function campaignDestItem(cd, now) {
  if (cd === undefined) return null;
  const base = { k: 'campdest', icon: '📣', go: 'ads' };
  if (!cd || !Array.isArray(cd.ads)) return Object.assign(base, { st: 'warn', t: 'קמפיין: בדיקת היעדים של המודעות עוד לא רצה', sub: 'node campaign-dest-check.js, כל 30 דקות' });
  if (!(now - Date.parse(cd.at) < 2 * 3600e3)) return Object.assign(base, { st: 'warn', t: 'קמפיין: בדיקת היעדים לא רצה יותר משעתיים', sub: 'campaign-dest-check.log בשרת' });
  const bad = cd.bad || [];
  if (bad.length) return Object.assign(base, { st: 'warn', t: 'קמפיין: ' + bad.length + ' מודעות מובילות למקום הלא נכון',
    sub: clip(bad.map(a => a.name + ' צריכה ללכת ל' + a.want).join(' · '), 200) });
  return Object.assign(base, { st: 'done', t: 'קמפיין: כל ' + cd.total + ' המודעות מובילות למקום הנכון',
    sub: cd.monitor + ' של המוניטור לדף ההרשמה, ' + (cd.total - cd.monitor) + ' לדף עם כפתור הוואטסאפ' });
}

function build(inp) {
  const now = inp.now;
  const items = [
    securityItem(inp.security, now),
    waItem(inp.wa),
    ...briefItems(inp.reports, now),
    calItem(inp.cal, now, inp.appts),
    clientsItem(inp.health),
    handleItem(inp.handle), diskItem(inp.diskFree),
    ...intakeItems(inp.intake, now),
    // 18.11.2026: leadsOff (lib/features.js), a customer who does not want leads gets no lead line at all.
    inp.leadsOff ? null : leadsItem(inp.chat, inp.contacts, now, inp.isTest, inp.biz),
    inp.leadsOff ? null : bizLeadsItem(inp.biz, now, inp.isTest),
    plateItem(inp.plate, now),
    plateSiteItem(inp.plate, now),
    statusItem(inp.status, now, inp.waDone),
    storyItem(inp.aiStory, now),
    linkedinItem(inp.linkedin, now), linkedinStockItem(inp.linkedin, now),
    plateStockItem(inp.plate, inp.repo), statusStockItem(inp.status, inp.repo, now, inp.waDone), candlesItem(inp.nerQueue, inp.nerPosted, inp.repo, now),
    vercelItem(inp.vercel, now),
    campaignDestItem(inp.campDest, now),
    guardItem(inp.guard, now),
    routesItem(inp.routes, now),
    flowsItem(inp.flows, now),
    approvalsItem(inp.approvals, now),
    ...workItems(inp.work),
  ].filter(Boolean);
  const ci = items.find(i => i.k === 'cal');
  const events = (ci && ci._ev) || todayEvents(inp.cal, now);
  if (ci) delete ci._ev;
  return { at: new Date(now).toISOString(), day: dayKey(now), items, events };
}

// One push line per open item: what is left for him today.
function pushText(m) {
  const open = m.items.filter(i => i.st !== 'done');
  if (!open.length) return null;
  return { title: 'המנהל: ' + (open.length === 1 ? 'דבר אחד להיום' : open.length + ' דברים להיום'), body: open.map(i => i.t + (i.sub ? ': ' + i.sub : '')).join('\n') };
}

// Timed calendar events today that still deserve a reminder 30 minutes before.
function alarmsDue(m, now, sent) {
  return (m.events || []).filter(e => !e.allDay && !isNaN(e.ms) && e.ms - 30 * 60000 > now + 60000 && !(sent || []).includes(m.day + '|' + e.id));
}

function forPage(dataPath, now) {
  const f = path.join(dataPath, 'manager', 'manager', dayKey(now).replace(/-/g, '') + '.json');
  try { const m = JSON.parse(fs.readFileSync(f, 'utf8')); return { at: m.at, items: applySeen(m.items, dataPath, now) }; } catch (e) { return null; }
}

// 23.11.2026, Itzik: "אני מוחק ואז היא מופיעה עוד פעם". Mail he closed (lib/mail-seen.js) leaves the card: the sweep
// line drops those mails, and turns done when nothing open is left; the brief's mail line is done for the day he closed it.
function applySeen(items, dataPath, now) {
  const MS = require('./mail-seen.js'), seen = MS.read(dataPath);
  if (!seen.size || !Array.isArray(items)) return items;
  return items.map((i) => {
    if (!i) return i;
    if (i.k === 'mail' && i.st === 'warn' && seen.has(MS.briefKey(dayKey(now)))) return Object.assign({}, i, { st: 'done', t: 'מיילים מדוח הבוקר: סימנת שטופל', sub: 'הפירוט בדוח הבוקר' });
    if (i.k === 'mailsweep') {
      // the card's sub is clipped at 200 and can cut a mail number, so the full line of the last sweep is filtered
      const w = readJson(path.join(dataPath, 'manager', 'work', dayKey(now).replace(/-/g, '') + '.json'), null);
      const sw = (w && Array.isArray(w.items) ? w.items : []).filter((x) => x.kind === 'mailsweep' && x.status !== 'failed').pop();
      const full = sw ? String(sw.line || '') : String(i.sub || '');
      if (!MS.uidsIn(full).length) return i;
      const left = MS.filterLine(full, seen);
      if (left === full) return i;
      if (!MS.uidsIn(left).length) return Object.assign({}, i, { st: 'done', t: 'עברתי על המיילים, מה שמחכה לך סגרת', sub: '' });
      return Object.assign({}, i, { sub: clip(left, 200) });
    }
    return i;
  });
}

/*
  16.11.2026, Itzik: "תכניס לעבודת המנהל שתמיד יחפש ליד. המנהל יכול לעבור על התגובות ברשת ולחפש ליד".
  Three scanners look for leads all day (cron, read only): lead-scan.js (the ITsolution page: comments, messages,
  forms), social-dm.js (private messages to אבא איציק) and comment-leads.js (public comments on Instagram abaitzik
  and the page אבא איציק). This line says what they found today, and warns when one of them stopped (manager.js
  runs a stopped one again before the card is built).
*/
const HUNT = [['lead-scan.json', 'IT Solution', 40], ['social-dm.json', 'הודעות פרטיות', 40], ['comment-leads.json', 'תגובות ברשתות', 60]];
function leadHuntState(dataPath) {
  return HUNT.map(([f, name, maxMin]) => { const s = readJson(path.join(dataPath, 'status', f), null); return { f, name, maxMin, s }; });
}
function leadHuntItem(hunt, now) {
  if (!Array.isArray(hunt) || !hunt.length) return null;
  const t = +now;
  const stale = hunt.filter((h) => !h.s || !h.s.at || t - Date.parse(h.s.at) > h.maxMin * 60000 || (h.s.ok === false && h.s.errs && h.s.errs.length));
  const c = hunt.find((h) => h.f === 'comment-leads.json');
  const today = c && c.s && c.s.today ? c.s.today : { scanned: 0, added: 0 };
  const base = { k: 'leadhunt', icon: '🔎' };
  if (stale.length) return Object.assign(base, { st: 'warn', t: 'חיפוש לידים: ' + stale.map((h) => h.name).join(', ') + ' לא סורק', sub: 'ניסיתי להפעיל שוב. אם זה חוזר, הטוקן של מטא כנראה פג.' });
  return Object.assign(base, { st: 'done', t: 'חיפוש לידים פעיל: אתר, מודעות, הודעות ותגובות', sub: 'היום עברתי על ' + today.scanned + ' תגובות ברשתות' + (today.added ? ', ומצאתי ' + today.added + ' לידים. הם באריח 🔔 לידים.' : ', ואף אחת לא ביקשה פרטים.') });
}

function readJson(p, fb) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fb; } }
function readAll(dataPath, dir, since) {
  const full = path.join(dataPath, dir, dir);
  if (!fs.existsSync(full)) return [];
  return fs.readdirSync(full).filter(f => f.endsWith('.json')).filter(f => !since || f >= since)
    .map(f => { const d = readJson(path.join(full, f), null); if (d && typeof d === 'object') d._file = f; return d; }).filter(Boolean);
}

function gather(dataPath, repo, now) {
  const since = dayKey(now - 2 * DAY).replace(/-/g, '');
  return {
    now,
    reports: readAll(dataPath, 'reports', since),
    chat: readAll(dataPath, 'chat', since),
    contacts: readAll(dataPath, 'contacts'),
    biz: readAll(dataPath, 'biz'),
    leadsOff: (() => { try { return require('./features.js').leadsOff(dataPath); } catch (e) { return false; } })(),
    health: readJson(path.join(dataPath, 'status', 'health-board.json'), null),
    cal: readJson(path.join(dataPath, 'manager', 'cal.json'), null),
    appts: readAll(dataPath, 'appts'),
    plate: readJson('/home/monitor/plate-queue.json', readJson(path.join(repo, 'docs', 'plate', 'queue.json'), [])),
    status: readJson(path.join(repo, 'docs', 'status', 'queue.json'), []),
    waDone: readJson('/home/monitor/wa-status-done.json', {}),
    linkedin: readJson(path.join(repo, 'data', 'linkedin', 'queue.json'), []),
    work: readJson(path.join(dataPath, 'manager', 'work', dayKey(now).replace(/-/g, '') + '.json'), null),
    handle: require('./handle.js').summary(dataPath, now),
    diskFree: (function () { try { const st = fs.statfsSync('/'); return st.bavail * st.bsize; } catch (e) { return undefined; } })(),
    // 12.11.2026: a lead from his own phone or mail is a test and is not counted (lib/own-leads.js)
    isTest: (t) => require('./biz.js').isTestLead(t) || require('./own-leads.js').isOwnText(dataPath, t),
    repo,
    security: (() => { try { return require('./instance.js').name === 'abaitzik' ? readJson(path.join(dataPath, 'status', 'security-summary.json'), null) : undefined; } catch (e) { return undefined; } })(),
    wa: (() => { try { if (require('./instance.js').name !== 'abaitzik') return undefined; const H = require('./wa-health.js'); return H.check({ dataPath, now, isActive: H.isActive }); } catch (e) { return null; } })(),
    guard: (() => { try { return require('./instance.js').name === 'abaitzik' ? readJson(path.join(dataPath, 'status', 'guard-summary.json'), null) : undefined; } catch (e) { return undefined; } })(),
    routes: (() => { try { return require('./instance.js').name === 'abaitzik' ? readJson(path.join(dataPath, 'status', 'routes-summary.json'), null) : undefined; } catch (e) { return undefined; } })(),
    flows: (() => { try { return require('./instance.js').name === 'abaitzik' ? readJson(path.join(dataPath, 'status', 'flows-summary.json'), null) : undefined; } catch (e) { return undefined; } })(),
    campDest: (() => { try { return require('./instance.js').name === 'abaitzik' ? readJson(path.join(dataPath, 'status', 'campaign-dest.json'), null) : undefined; } catch (e) { return undefined; } })(),
    vercel: (() => { try { return require('./instance.js').name === 'abaitzik' ? readJson(path.join(dataPath, 'status', 'vercel-history.json'), null) : undefined; } catch (e) { return undefined; } })(),
    approvals: (() => { try { return require('./instance.js').name === 'abaitzik' ? readJson(path.join(dataPath, 'manager', 'approvals.json'), []) : undefined; } catch (e) { return undefined; } })(),
    aiStory: (() => { try { return require('./instance.js').name === 'abaitzik' ? readJson('/home/monitor/abaitzik-story-state.json', null) : undefined; } catch (e) { return undefined; } })(),
    nerQueue: readJson('/home/monitor/ner-queue.json', null),
    nerPosted: readJson('/home/monitor/ner-posted.json', null),
  };
}

module.exports = { applySeen, campaignDestItem, leadHuntState, leadHuntItem, waItem, storyItem, securityItem, approvalsItem, plateSiteMissing, plateSiteItem, plateSiteJob, linkedinStockItem, diskItem, guardItem, routesItem, flowsItem, vercelItem, intakeItems, handleItem, noDash, dayKey, briefItems, todayEvents, calItem, clientsItem, leadsItem, bizLeadsItem, bizLeadsCheck, plateItem, statusItem, linkedinItem, workItems, build, pushText, alarmsDue, forPage, gather };
