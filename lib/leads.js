'use strict';
/*
  11.11.2026, Itzik: "תקים מערכת שתסרוק ותבדוק את כל הלידים שמגיעים, כי אני לא בודק את זה.
  ותכין בתוך העסק שלי טבלה של כל הלידים ... וליד כל ליד אפשרות לתת תגובה או למחוק או לעדכן או לרשום."

  Two jobs, no model:
  1. apply(): the buttons in the leads table send "ליד [<id>]: <action>". The listener applies
     status, note and delete here. Delete moves the file to data/biz/_deleted, never erases it.
  2. addFound(): the Meta scanner (lead-scan.js) hands every new comment, message or form lead;
     one record per person (same source id or same name from the same channel updates it).
*/
const fs = require('fs');
const path = require('path');

const STAGES = ['חדש', 'בשיחה', 'הצעה', 'נסגר', 'אבד'];
const SOURCES = {
  site: 'צ׳אט באתר', 'fb-comment': 'תגובה במודעה בפייסבוק', 'ig-comment': 'תגובה במודעה באינסטגרם',
  'igc-own': 'תגובה באינסטגרם של אבא איציק', 'fbc-own': 'תגובה בפייסבוק של אבא איציק', // 16.11.2026, comment-leads.js
  messenger: 'הודעה במסנג׳ר', 'post-comment': 'תגובה על פוסט', 'ig-dm': 'הודעה באינסטגרם', leadform: 'טופס לידים של מטא', manual: 'נרשם ידנית', aff: 'הפניה משותף', whatsapp: 'הודעה בוואטסאפ', signup: 'נרשם לשבוע ניסיון',
};

function dirOf(dataPath) { return path.join(dataPath, 'biz', 'biz'); }
function stamp(d) { return new Date(d).toISOString().replace(/\D/g, '').slice(0, 14); }

function readAll(dataPath) {
  const dir = dirOf(dataPath);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch (e) { return []; }
  return names.map((n) => { try { return Object.assign(JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')), { _file: n }); } catch (e) { return null; } })
    .filter(Boolean);
}

function write(dataPath, r) {
  const dir = dirOf(dataPath);
  fs.mkdirSync(dir, { recursive: true });
  const file = r._file || (r.id + '.json');
  const o = Object.assign({}, r); delete o._file;
  fs.writeFileSync(path.join(dir, file), JSON.stringify(o, null, 1), 'utf8');
}

// "ליד [biz-...]: סטטוס בשיחה" | "ליד [biz-...]: הערה <text>" | "ליד [biz-...]: מחיקה"
function parse(text) {
  // The page sends "<kind line>\n<text>\n\nקוד ..." (ntfyText); the caller strips the code line.
  const m = /^\s*ליד \[([A-Za-z0-9_.-]{4,80})\]\s*:\s*(סטטוס|הערה|מחיקה|צעד|אתר|מייל|תזכורת|זימון)[ \t]*([\s\S]*)$/m.exec(String(text || ''));
  if (!m) return null;
  return { id: m[1], act: m[2], arg: m[3].trim() };
}

// 18.11.2026: a site must be an http(s) host; anything else (javascript:, markup) is rejected.
function normSite(s) {
  s = String(s || '').trim();
  if (!s || /[\s<>"'`\\]/.test(s)) return '';
  if (!/^https?:\/\//i.test(s)) { if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return ''; s = 'https://' + s; }
  if (!/^https?:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*(:[0-9]+)?([/?#]|$)/i.test(s) || s.length > 300) return '';
  return s;
}
const NOTE_REMOVE = /(^|[^א-ת])(תסיר|להסיר|תמחק|למחוק|תוריד|להוריד)[^א-ת]*(אותו|אותה|אותם|את זה|מפה|מכאן|מהטבלה|מהרשימה|$)/;
const NOTE_LOST = /לא מעוניי?[ןנ]|לא רלוונטי/;
/*
  16.12.2026, Itzik: "למה הליד לא מעודכן ... הליד ברשימה היה נראה כאילו לא התייחסו אליו". He wrote "פגישה מחר ב 12:30"
  on a lead and the list still said "לחזור אליו" in red, with its item open in 📋 לטיפול.
  A note is handling the lead: its 📋 לטיפול items close, a default next step gives way to the note, and a day with
  an hour in the note ("מחר ב 12:30", "ב 18.12 ב 10:00") becomes the next step and the lead's reminder.
*/
const NEXT_DEFAULT = /^(לחזור מחר|לחזור אליו|לחזור אליה|לחזור אליהם)?$/;
function closeHandle(dataPath, id) {
  try { const H = require('./handle.js'); H.forPage(dataPath).forEach((o) => { if (o.kind === 'lead' && o.bizId === id) H.done(dataPath, o.id); }); } catch (e) { /* the lead is saved anyway */ }
}
function ilDay(ms) { return new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' }); }
// -> { local: 'YYYY-MM-DD HH:MM', label: the note with the day as a date } or null. The hour must be written as HH:MM.
function noteWhen(text, now) {
  const m = /(^|[^א-ת0-9])(היום|מחרתיים|מחר|ב ?(\d{1,2})[./](\d{1,2}))([^0-9\n]{0,14}?)(\d{1,2}):(\d{2})(?![0-9])/.exec(String(text || ''));
  if (!m || +m[6] > 23 || +m[7] > 59) return null;
  const today = ilDay(now), y = +today.slice(0, 4);
  let day;
  if (m[3]) {
    if (+m[3] < 1 || +m[3] > 31 || +m[4] < 1 || +m[4] > 12) return null;
    const mk = (yy) => yy + '-' + String(m[4]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0');
    day = mk(y);
    if (day < today) return null; // a day that passed is a story about what happened, not a plan
  } else {
    const add = m[2] === 'היום' ? 0 : m[2] === 'מחר' ? 1 : 2;
    day = new Date(Date.UTC(y, +today.slice(5, 7) - 1, +today.slice(8, 10) + add)).toISOString().slice(0, 10);
  }
  const dm = (+day.slice(8, 10)) + '.' + (+day.slice(5, 7));
  const label = m[3] ? String(text) : String(text).replace(m[2], 'ב ' + dm);
  return { local: day + ' ' + String(m[6]).padStart(2, '0') + ':' + m[7], label: label.replace(/\s+/g, ' ').trim().slice(0, 200) };
}
const MEET_RE = /פגיש|זום|מיט|zoom|meet/i;
// The text of a lead's reminder on WhatsApp (lib/alarms.js sends it as is, with one ⏰).
// 3.12.2026: his own words for the reminder (remText, from the board's editor) come first.
function remText(r) { return '⏰ ' + (r.name || 'הליד') + ': ' + (r.remText || r.next || 'לחזור אליו') + (r.phone ? ' · ' + r.phone : ''); }
const MAIL_RE = /^[^@\s<>"'`,;|]+@[^@\s<>"'`,;|]+\.[a-z]{2,}$/i;
/*
  3.12.2026, Itzik: "אם אני רוצה לעשות זימון בגוגל מיטינג, אז שאני אכניס מייל וזה ישלח הזימון אוטומטית ליומן וגם לטום".
  "ליד [<id>]: זימון YYYY-MM-DD HH:MM | mail[,mail] | <minutes> [| טום]" leaves one file in data/cal/meet/.
  cal-sync.js (root, his Google connection; monitor-cal-meet.path starts it within seconds) makes the event with a
  Meet link and sends the invites (sendUpdates all), then writes the link back on the lead. The event id comes from
  the lead and the time, so a retry never sends a second invite. Tom's address is never in the page: it is
  data/cal/meet-guests.json on the server ({"טום": "<mail>"}), so only Itzik's monitor can add him.
*/
function meetAdd(dataPath, r, arg, now, A) {
  const n = now == null ? Date.now() : now;
  const parts = String(arg || '').split('|').map((x) => x.trim());
  const when = parts[0] || '', t = A.parseLocal(when);
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(when) || isNaN(t)) return { ok: false, reply: 'פורמט הזימון: YYYY-MM-DD HH:MM.' };
  if (t < n - 60e3) return { ok: false, reply: 'הזמן הזה כבר עבר.' };
  const mails = String(parts[1] || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  if (!mails.length || mails.length > 5 || mails.some((m) => !MAIL_RE.test(m) || m.length > 120)) return { ok: false, reply: 'המייל לזימון לא תקין.' };
  let min = parseInt(parts[2], 10); if (!(min >= 15 && min <= 240)) min = 45;
  // 24.12.2026, Itzik: "ביקשתי גם לשים שם זימון לגוגל מיטינג ולזום". "זום <his permanent link>" goes in the invite
  // instead of a Meet link, and the link is kept so he pastes it once.
  const zp = parts.slice(3).find((x) => x.startsWith('זום ')), zoom = zp ? zp.slice(4).trim() : '';
  if (zp && (zoom.length > 300 || !/^https:\/\/([a-z0-9-]+\.)?zoom\.us\/(j|my|s)\/[A-Za-z0-9?=&._%-]+$/.test(zoom))) return { ok: false, reply: 'קישור הזום לא תקין.' };
  const guests = mails.slice();
  if (parts.slice(3).includes('טום')) {
    let g = {}; try { g = JSON.parse(fs.readFileSync(path.join(dataPath, 'cal', 'meet-guests.json'), 'utf8')); } catch (e) { /* not Itzik's */ }
    const tm = String(g['טום'] || '').toLowerCase();
    if (MAIL_RE.test(tm) && !guests.includes(tm)) guests.push(tm);
  }
  const eid = 'ldm' + require('crypto').createHash('sha1').update(r.id + '|' + when).digest('hex').slice(0, 24);
  const dir = path.join(dataPath, 'cal', 'meet');
  fs.mkdirSync(dir, { recursive: true });
  const item = { kind: 'meet', eid, lead: r.id, title: 'פגישה: ' + (r.name || 'ליד') + ' ו IT Solution', start: when, minutes: min, guests,
    note: [r.name, r.phone, r.email].filter(Boolean).join(' · '), at: new Date(n).toISOString() };
  if (zoom) { item.zoom = zoom; fs.mkdirSync(path.join(dataPath, 'cal'), { recursive: true }); fs.writeFileSync(path.join(dataPath, 'cal', 'zoom.json'), JSON.stringify({ url: zoom })); }
  fs.writeFileSync(path.join(dir, eid + '.json'), JSON.stringify(item, null, 1), 'utf8');
  return { ok: true, item };
}
function apply(dataPath, text, now) {
  const A = require('./alarms.js');
  const p = parse(text);
  if (!p) return null;
  const at = new Date(now || Date.now()).toISOString();
  const r = readAll(dataPath).find((x) => x.id === p.id);
  if (!r) return { ok: false, reply: 'לא מצאתי את הליד הזה, אולי כבר נמחק.' };
  const nm = r.name || 'הליד';
  if (p.act === 'מחיקה') {
    const del = path.join(dataPath, 'biz', '_deleted');
    fs.mkdirSync(del, { recursive: true });
    const o = Object.assign({}, r, { deletedAt: at }); delete o._file;
    fs.writeFileSync(path.join(del, r._file), JSON.stringify(o, null, 1), 'utf8');
    fs.unlinkSync(path.join(dirOf(dataPath), r._file));
    A.cancelLead(dataPath, r.id, now);
    closeHandle(dataPath, r.id); // 16.12.2026
    return { ok: true, reply: 'מחקתי את ' + nm + ' מטבלת הלידים.' };
  }
  if (p.act === 'סטטוס') {
    if (STAGES.indexOf(p.arg) < 0) return { ok: false, reply: 'סטטוס לא מוכר: ' + p.arg };
    const shut = p.arg === 'נסגר' || p.arg === 'אבד';
    r.status = p.arg; r.updatedAt = at; if (shut) { r.nextAt = ''; if (NEXT_DEFAULT.test(String(r.next || '').trim())) r.next = ''; } write(dataPath, r);
    if (shut) { A.cancelLead(dataPath, r.id, now); closeHandle(dataPath, r.id); } // 16.12.2026: a closed or lost lead leaves 📋 לטיפול
    return { ok: true, reply: nm + ': ' + p.arg + '.' };
  }
  if (p.act === 'צעד') {
    if (!p.arg) return { ok: false, reply: 'הצעד ריק.' };
    // 17.12.2026, Itzik: "הפולו-אפ לא ברור". The card sends "צעד הבא | <what> | <YYYY-MM-DD or ->" and this branch took
    // the whole line as the step text (Tal: "הבא | לחזור אליו | 2026-12-24"), so the date never became a reminder.
    // Now the follow up sets the step, the day (a WhatsApp reminder at 09:00 Israel time) and a line in the history.
    const fu = /^הבא\s*\|\s*([^|]{1,80}?)\s*\|\s*(\d{4}-\d{2}-\d{2}|-)?\s*$/.exec(p.arg);
    if (fu) {
      const lab = fu[1].trim(), day = fu[2] && fu[2] !== '-' ? fu[2] : '', n = now == null ? Date.now() : now;
      const d0 = new Date(at).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' });
      r.next = lab; r.remText = '';
      if (r.status === 'חדש') r.status = 'בשיחה';
      let said = '';
      if (day) {
        const res = A.add(dataPath, day + ' 09:00', remText(r), n, { lead: r.id });
        if (res.ok) { A.cancelLead(dataPath, r.id, now, res.alarm.id); r.nextAt = res.alarm.due; said = ' אזכיר לך ' + res.when + '.'; }
        else { A.cancelLead(dataPath, r.id, now); r.nextAt = day; } // today after 09:00: on the list as due, no WhatsApp
      }
      r.note = (r.note ? r.note + '\n' : '') + d0 + ': 🔜 ' + lab + (day ? ' ב ' + (+day.slice(8, 10)) + '.' + (+day.slice(5, 7)) : '');
      r.updatedAt = at; write(dataPath, r);
      closeHandle(dataPath, r.id);
      return { ok: true, reply: 'רשמתי אצל ' + nm + ': ' + lab + '.' + said, next: r.next, nextAt: r.nextAt };
    }
    r.next = p.arg.slice(0, 200); r.updatedAt = at; write(dataPath, r);
    A.retextLead(dataPath, r.id, remText(r)); // the open reminder says the new step (review, 18.11)
    return { ok: true, reply: 'רשמתי צעד אצל ' + nm + '.', next: r.next };
  }
  if (p.act === 'אתר') {
    const clear = p.arg === 'ביטול' || p.arg === '';
    const site = clear ? '' : normSite(p.arg);
    if (!clear && !site) return { ok: false, reply: 'כתובת האתר לא תקינה.' };
    r.site = site; r.updatedAt = at; write(dataPath, r);
    return { ok: true, reply: clear ? 'הסרתי את האתר של ' + nm + '.' : 'רשמתי אתר אצל ' + nm + '.', site };
  }
  // 24.12.2026, Itzik: "אין לי מקום להכניס את האימייל". The mail is saved on the lead itself; "ביטול" removes it.
  if (p.act === 'מייל') {
    const clear = p.arg === 'ביטול';
    const email = clear ? '' : p.arg.toLowerCase();
    if (!clear && (!MAIL_RE.test(email) || email.length > 120)) return { ok: false, reply: 'כתובת המייל לא תקינה.' };
    r.email = email; r.updatedAt = at; write(dataPath, r);
    return { ok: true, reply: clear ? 'הסרתי את המייל של ' + nm + '.' : 'רשמתי מייל אצל ' + nm + '.', email };
  }
  if (p.act === 'תזכורת') {
    if (p.arg === 'ביטול') {
      A.cancelLead(dataPath, r.id, now);
      r.nextAt = ''; r.updatedAt = at; write(dataPath, r);
      return { ok: true, reply: 'ביטלתי את התזכורת של ' + nm + '.', nextAt: '' };
    }
    // "YYYY-MM-DD HH:MM | what to remind" (3.12.2026); the text is optional
    const bar = p.arg.indexOf('|'), when = (bar < 0 ? p.arg : p.arg.slice(0, bar)).trim();
    const own = bar < 0 ? '' : p.arg.slice(bar + 1).replace(/\s+/g, ' ').trim().slice(0, 160);
    const t = A.parseLocal(when);
    if (isNaN(t)) return { ok: false, reply: 'פורמט התזכורת: YYYY-MM-DD HH:MM.' };
    const res = A.add(dataPath, when, remText(Object.assign({}, r, own ? { remText: own } : {})), now == null ? Date.now() : now, { lead: r.id });
    if (res.ok && own) r.remText = own;
    if (!res.ok) return { ok: false, reply: res.why === 'past' ? 'הזמן הזה כבר עבר.' : 'לא הצלחתי לקבוע את התזכורת.' };
    A.cancelLead(dataPath, r.id, now, res.alarm.id); // the previous open one is replaced
    r.nextAt = res.alarm.due; r.updatedAt = at; write(dataPath, r);
    return { ok: true, reply: 'אזכיר לך על ' + nm + ' ' + res.when + '.', nextAt: r.nextAt };
  }
  if (p.act === 'זימון') {
    const m = meetAdd(dataPath, r, p.arg, now, A);
    if (!m.ok) return m;
    const d0 = new Date(at).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' });
    const sd = (+m.item.start.slice(8, 10)) + '.' + (+m.item.start.slice(5, 7)) + ' ' + m.item.start.slice(11);
    r.meet = { start: m.item.start, minutes: m.item.minutes, guests: m.item.guests, state: 'queued', eid: m.item.eid };
    if (r.status === 'חדש') r.status = 'בשיחה';
    r.note = (r.note ? r.note + '\n' : '') + d0 + ': 📹 זימון לגוגל מיט ל ' + sd + ' (' + m.item.guests.join(', ') + ')';
    r.updatedAt = at; write(dataPath, r);
    // 6.12.2026, Itzik: "וייתן לנו מחר תזכורת בבוקר שיש לנו פגישה". 08:00 on the meeting's day, in WhatsApp and the
    // monitor. Not tied to the lead, so a later lead reminder does not cancel it. Skipped when 08:00 is past or after the start.
    const am = m.item.start.slice(0, 10) + ' 08:00';
    let morn = '';
    if (am < m.item.start) {
      const ar = A.add(dataPath, am, '📹 היום ב ' + m.item.start.slice(11) + ' פגישה בגוגל מיט עם ' + nm + ' (' + m.item.guests.join(', ') + ')', now == null ? Date.now() : now);
      if (ar.ok) morn = ' אזכיר לך ב 08:00 באותו בוקר.';
    }
    return { ok: true, reply: 'הזימון של ' + nm + ' ל ' + sd + ' בדרך ליומן.' + morn };
  }
  if (!p.arg) return { ok: false, reply: 'ההערה ריקה.' };
  // 15.11.2026, Itzik: "תבדוק את ההערות שאני כותב ליד הלידים, ואם למשל כתוב תסיר אותו, אז תסיר אותו."
  // A note that asks to remove the lead removes it; "לא מעוניין" closes it as lost.
  if (NOTE_REMOVE.test(p.arg)) return apply(dataPath, 'ליד [' + p.id + ']: מחיקה', now);
  const lost = NOTE_LOST.test(p.arg);
  if (lost && r.status !== 'אבד') { r.status = 'אבד'; r.nextAt = ''; if (NEXT_DEFAULT.test(String(r.next || '').trim())) r.next = ''; A.cancelLead(dataPath, r.id, now); }
  // 18.11.2026: a note on a lead still חדש means someone already wrote about him: it is no longer new (Talia, 13.11, stayed חדש for 5 days after her note).
  else if (r.status === 'חדש') { r.status = 'בשיחה'; }
  const d = new Date(at).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' });
  r.note = (r.note ? r.note + '\n' : '') + d + ': ' + p.arg;
  // 16.12.2026: the note is the latest word on the lead (see NEXT_DEFAULT above)
  let said = '';
  if (!lost && r.status !== 'נסגר' && r.status !== 'אבד') {
    const n = now == null ? Date.now() : now, w = noteWhen(p.arg, n), t = w ? A.parseLocal(w.local) : NaN;
    // only over a default step or a reminder that already passed: a step and a coming reminder he set himself stay
    const dueMs = /^\d{4}-\d{2}-\d{2}$/.test(String(r.nextAt || "")) ? A.parseLocal(r.nextAt + " 09:00") : Date.parse(r.nextAt || "");
    const free = NEXT_DEFAULT.test(String(r.next || "").trim()) || !(dueMs > n);
    if (w && t > n + 60e3 && free) {
      const early = MEET_RE.test(p.arg) && t - 30 * 60e3 > n + 60e3 ? t - 30 * 60e3 : t;
      const loc = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(early)).slice(0, 16);
      const res = A.add(dataPath, loc, remText(Object.assign({}, r, { remText: w.label })), n, { lead: r.id });
      if (res.ok) { A.cancelLead(dataPath, r.id, now, res.alarm.id); r.next = w.label; r.remText = ''; r.nextAt = new Date(t).toISOString(); said = ' אזכיר לך ' + res.when + '.'; }
    } else if (NEXT_DEFAULT.test(String(r.next || '').trim())) r.next = p.arg.split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, 200);
  }
  r.updatedAt = at; write(dataPath, r);
  closeHandle(dataPath, r.id);
  return { ok: true, reply: 'רשמתי אצל ' + nm + '.' + said };
}

/*
  f = { src: 'fb-comment'|..., key: '<meta id of the person or comment>', name, text, at, link, phone?, email? }
  Returns the record when it is new (the caller alerts once), null when known.
*/
// 18.12.2026, Itzik: "כל הדברים האלה רק ביום ראשון, מחר זה יום שבת". The day after, and never a Saturday (Sunday instead).
const backLabel = (ms) => (new Date(ms + 26 * 3600 * 1000).getUTCDay() === 6 ? 'לחזור אליו' : 'לחזור מחר');
function workDay(ms) {
  const d = new Date(ms + 26 * 3600 * 1000);
  if (d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
// 18.12.2026: would addFound open a new lead for this? Writes nothing (the burst brake of lead-scan.js counts with it).
function isNew(dataPath, f) {
  if (require('./lead-delete.js').isGone(dataPath, f.key) || require('./foreign-phone.js').isForeign(f.phone)) return false;
  const own = require('./own-leads.js'); if (own.isOwnIg(f.src, f.name) || own.isOwn(dataPath, { phone: f.phone, email: f.email })) return false;
  if (readAll(dataPath).some((x) => (x.srcKey && x.srcKey === f.key) || (x.source === f.src && f.name && x.name === f.name) || (igUser(f) && igUser(x) === igUser(f)))) return false;
  return f.src === 'post-comment' || !isDm(f.src) || !require('./dm-lead.js').why(f);
}
// 20.12.2026: the same Instagram user, from a comment and from a private message, is one lead (lead.ig, or the name when it is a username)
const igUser = (x) => { const u = /^(ig-dm|ig-comment|igc-own)$/.test(x.src || x.source || '') ? String(x.ig || x.name || '').trim().replace(/^@/, '').toLowerCase() : ''; return /^[a-z0-9._]+$/.test(u) ? u : ''; };
const isDm = (src) => ['ig-dm', 'messenger', 'ig-comment', 'fb-comment'].includes(src);

function addFound(dataPath, f, onUpdate) { // onUpdate(lead, line): 14.11, a new message from a lead we already have
  // 12.11.2026: a lead he deleted does not come back when the scanner sees the same comment again
  if (require('./lead-delete.js').isGone(dataPath, f.key)) return null;
  // 25.11.2026, Itzik: a lead from abroad is phishing, never on the list (lib/foreign-phone.js)
  if (require('./foreign-phone.js').isForeign(f.phone)) { require('./foreign-phone.js').note(dataPath, f.src, f.phone); return null; }
  if (require('./own-leads.js').isOwnIg(f.src, f.name)) return null; // 18.12.2026: a message from his own Instagram account is a test
  const all = readAll(dataPath);
  const same = all.find((x) => (x.srcKey && x.srcKey === f.key) || (x.source === f.src && f.name && x.name === f.name) || (igUser(f) && igUser(x) === igUser(f)));
  const at = f.at || new Date().toISOString();
  if (same) {
    const line = String(f.text || '').trim();
    // 10.12.2026: a post comment (lead-scan.js) that writes again or leaves a phone becomes a lead, due tomorrow
    if (same.source === 'post-comment' && f.src !== 'post-comment') {
      same.source = f.src; same.next = backLabel(Date.now()); same.nextAt = workDay(Date.now());
      if (!line || String(same.last || '') === line) { if (f.phone && !same.phone) same.phone = f.phone; same.updatedAt = new Date().toISOString(); same.lastIn = same.updatedAt; write(dataPath, same); if (typeof onUpdate === 'function') { try { onUpdate(same, line || same.last || ''); } catch (e) { /* never blocks */ } } return null; }
    }
    if (line && String(same.last || '') !== line) {
      same.last = line; if (f.phone && !same.phone) same.phone = f.phone; if (f.email && !same.email) same.email = f.email; same.updatedAt = new Date().toISOString(); same.lastIn = same.updatedAt; /* 1.12.2026 Itzik: a reply makes the 🔔 tile blink too */ write(dataPath, same); // 14.11: a phone sent later fills the lead
      if (typeof onUpdate === 'function') { try { onUpdate(same, line); } catch (e) { /* the alert never blocks the table */ } }
    }
    return null;
  }
  // 18.12.2026: a message that only asks for a reel's text, or says nothing, is held aside and is not a lead (lib/dm-lead.js)
  if (isDm(f.src)) { const dm = require('./dm-lead.js'), no = dm.why(f); if (no) { dm.hold(dataPath, f, no); return null; } }
  const r = {
    id: 'biz-' + stamp(at) + '-' + String(f.src).replace(/[^a-z]/g, '').slice(0, 4),
    kind: 'lead', name: f.name || 'בלי שם', phone: f.phone || '', email: f.email || '',
    status: 'חדש', amount: 0, note: '', last: String(f.text || '').trim().slice(0, 2000),
    // 14.11.2026, Itzik: "תשים באריח הלידים לחזור מחר את אופירה ומי שעוד נכנס ויכנס": every new lead is due the next day.
    // 25.11.2026, Itzik: a trial signup is nobody to call back; the board brings it up a week after it signed up (lbWeek)
    next: (f.src === 'signup' || f.src === 'post-comment') ? '' : backLabel(Date.parse(at)), nextAt: (f.src === 'signup' || f.src === 'post-comment') ? '' : workDay(Date.parse(at)),
    at: at, updatedAt: at, source: f.src, srcKey: f.key, link: f.link || '', first: String(f.text || '').trim().slice(0, 2000), adName: f.ad || '',
  };
  // his own phone or mail: a test (lib/own-leads.js). Until 24.11 it was created greyed; Itzik 24.11: "תתקן שליד לא יכנס"
  if (require('./own-leads.js').isOwn(dataPath, { phone: r.phone, email: r.email })) return null;
  if (all.some((x) => x.id === r.id)) r.id += '-' + Math.random().toString(16).slice(2, 6);
  write(dataPath, r);
  return r;
}

module.exports = { STAGES, SOURCES, parse, apply, normSite, addFound, isNew, workDay, readAll };
