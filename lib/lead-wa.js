'use strict';
/*
  3.12.2026, Itzik: "כשאני מבקש בוואטסאפ שתיתן לי את רשימת הלידים או ליד חדש שמגיע, אתה שולח ככה:
  ליד חדש, מתאריך ושעה, אתה מצרף את הפרסומת בקטן, מאיזה פרסומת הוא הגיע, ואת כל הפרטים של הליד."
  One shape for a lead on WhatsApp: the small picture of its ad (data/status/ad-wa, ad-thumbs.js) and under it,
  as the caption, "ליד חדש", the date and time, the ad, and every detail of the lead.
  A list goes as one message per ad: the ad's picture and all its leads under it, the first one opens with the total.
*/
const fs = require('fs');
const path = require('path');

const SRC = { site: 'צ׳אט באתר', whatsapp: 'וואטסאפ', messenger: 'מסנג׳ר', 'ig-dm': 'הודעה באינסטגרם', leadform: 'טופס לידים של מטא',
  'fb-comment': 'תגובה במודעה בפייסבוק', 'ig-comment': 'תגובה במודעה באינסטגרם', aff: 'הפניה משותף', 'post-comment': 'תגובה על פוסט', 'igc-own': 'תגובה באינסטגרם של אבא איציק', 'fbc-own': 'תגובה בפייסבוק של אבא איציק', manual: 'נרשם ידנית', signup: 'נרשם לשבוע ניסיון' };

function when(at) {
  const d = new Date(at);
  if (isNaN(d)) return '';
  const p = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d);
  const g = (t) => (p.find((x) => x.type === t) || {}).value || '';
  return g('day') + '.' + g('month') + '.' + g('year') + ', ' + g('hour') + ':' + g('minute');
}

function adOf(dataPath, ref) {
  const r = String(ref || '').toLowerCase();
  if (!r) return null;
  let t = null;
  try { t = JSON.parse(fs.readFileSync(path.join(dataPath, 'status', 'ad-thumbs.json'), 'utf8'))[r]; } catch (e) { return null; }
  if (!t) return null;
  const name = String(t.name || '').replace(/[‎‏]/g, '').trim();
  const url = t.url || '';
  if (t.wa) { try { return { buf: fs.readFileSync(path.join(dataPath, 'status', 'ad-wa', path.basename(t.wa))), mime: 'image/jpeg', name: name, url: url }; } catch (e) { /* the data URI below */ } }
  const m = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(t.img || ''));
  return m ? { buf: Buffer.from(m[2], 'base64'), mime: m[1], name: name, url: url } : { name: name, url: url };
}

// The words of the lead: the first message, without the "מוואטסאפ, 07:45:" prefix, the [ref] and the בשביל/תקציב parts.
function details(r) {
  const all = String(r.note || r.last || '');
  const pick = (k) => { const m = new RegExp(k + ':\\s*([^.\\n\\[]+)').exec(all); return m ? m[1].trim() : ''; };
  let msg = (all.split('\n')[0] || '').replace(/^מוואטסאפ,\s*\d{1,2}:\d{2}:\s*/, '').replace(/\[[^\]]*\]/g, '')
    .replace(/בשביל:[^.\n]*\.?/, '').replace(/תקציב:[^.\n]*\.?/, '').replace(/\s+/g, ' ').trim();
  const later = all.split('\n').slice(1).map((s) => s.replace(/^\d{1,2}:\d{2}:\s*/, '').trim()).filter(Boolean);
  return { msg: msg, forWhat: pick('בשביל'), budget: pick('תקציב'), later: later };
}

function block(dataPath, r, ad) {
  const d = details(r);
  const a = ad === undefined ? adOf(dataPath, r.ref) : ad;
  const from = require('./lead-from.js').of(r); // 21.12.2026: which reel and network
  const lines = ['ליד חדש', 'מתאריך ' + when(r.at)];
  // 11.12.2026: one who contacted before (lib/lead-repeat.js), also an archived lead
  try { const LR = require('./lead-repeat.js'); const t = r.prev || LR.text(LR.previous(dataPath, r)); if (t) lines.push(t); } catch (e) { /* the message goes without it */ }
  lines.push('שם: ' + (r.name || 'בלי שם'));
  if (r.phone) lines.push('טלפון: ' + r.phone);
  if (r.email) lines.push('מייל: ' + r.email);
  lines.push('הגיע דרך: ' + (from || SRC[r.source] || r.source || 'לא ידוע'));
  if (a && a.name) lines.push('מהמודעה: ' + a.name);
  else if (String(r.ref || '').toLowerCase() === 'site') lines.push('מהמודעה: לא ממודעה, נכנס ישר לאתר'); // 10.12.2026
  else if (r.ref && !from) lines.push('מהמודעה: ' + r.ref);
  if (a && a.url) lines.push('הדף: ' + a.url); // 10.12.2026, Itzik: "איזה דף"
  if (d.forWhat) lines.push('בשביל: ' + d.forWhat);
  if (d.budget) lines.push('תקציב: ' + d.budget);
  if (d.msg) lines.push('כתב: ' + d.msg);
  d.later.forEach((s) => lines.push('אחר כך כתב: ' + s));
  lines.push('סטטוס: ' + (r.status || 'חדש') + (r.next ? ', ' + r.next : ''));
  return lines.join('\n');
}

// One lead: { text, image } for wa-out sendOwner.
function one(dataPath, r) {
  const ad = adOf(dataPath, r.ref);
  return { text: block(dataPath, r, ad), image: ad && ad.buf ? ad : null };
}

// A list: messages grouped by ad, newest first, the first opens with the total. Captions stay under 1000 characters.
function list(dataPath, leads) {
  const rs = leads.slice().sort((x, y) => Date.parse(y.at) - Date.parse(x.at));
  const groups = [];
  rs.forEach((r) => { const k = String(r.ref || '').toLowerCase(); let g = groups.find((x) => x.k === k); if (!g) groups.push(g = { k: k, rs: [] }); g.rs.push(r); });
  const out = [];
  groups.forEach((g) => {
    const ad = adOf(dataPath, g.k);
    let cur = [];
    const flush = () => { if (cur.length) out.push({ text: cur.join('\n\n'), image: ad && ad.buf ? ad : null }); cur = []; };
    g.rs.forEach((r) => { const b = block(dataPath, r, ad); if (cur.length && (cur.join('\n\n') + '\n\n' + b).length > 950) flush(); cur.push(b); });
    flush();
  });
  if (out.length) out[0].text = 'סה״כ ' + rs.length + (rs.length === 1 ? ' ליד' : ' לידים') + '\n\n' + out[0].text;
  return out;
}

// "לידים", "תן לי את הלידים", "רשימת הלידים", "לידים חדשים": answered in code (wa-bridge.js).
const ASK = /^\s*(?:תן לי|תשלח לי|שלח לי|תביא לי|תראה לי)?\s*(?:את\s*)?(?:רשימת\s*)?(?:ה)?לידים(?:\s*(?:ה)?חדשים)?\s*[?!.]*\s*$/;
function isAsk(t) { return ASK.test(String(t || '')); }

// The leads to send on request: every lead still "חדש", else the last three.
function pending(dataPath) {
  const all = require('./leads.js').readAll(dataPath).filter((r) => r.kind === 'lead' && r.source !== 'signup' && r.source !== 'post-comment');
  const fresh = all.filter((r) => r.status === 'חדש');
  return (fresh.length ? fresh : all.sort((x, y) => Date.parse(y.at) - Date.parse(x.at)).slice(0, 3));
}

module.exports = { one, list, isAsk, pending, when, details, block };
