'use strict';
/*
  11.12.2026, Itzik: "בליד שנכנס היום זה מישהו שכבר פנה בעבר?" (הדי הופמן: מסנג׳ר ב 13.11, ארכיון ב 25.11, וואטסאפ ב 11.12).
  "כן" to: every new lead is marked as one who contacted before, by phone, also against archived leads.
  previous(dataPath, rec) looks in data/biz/biz, data/biz/_deleted and data/_deleted/<day>/ for an earlier record with the
  same phone (last 9 digits), the same source key or the same mail. text() is the one line the card and WhatsApp show.
*/
const fs = require('fs');
const path = require('path');

const digits = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : ''; };
const SRC = { site: 'בצ׳אט באתר', whatsapp: 'בוואטסאפ', messenger: 'במסנג׳ר', 'ig-dm': 'בהודעה באינסטגרם', leadform: 'בטופס לידים',
  'fb-comment': 'בתגובה בפייסבוק', 'ig-comment': 'בתגובה באינסטגרם', aff: 'דרך שותף', manual: '', signup: 'בהרשמה לשבוע ניסיון' };

function readDir(dir, archived) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => /^biz-.*\.json$/.test(n)); } catch (e) { return []; }
  const out = [];
  names.forEach((n) => { try { const r = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); if (r && r.kind === 'lead') { r._arch = archived; out.push(r); } } catch (e) { /* skip */ } });
  return out;
}

// Every lead record, live and archived. Cached per call of all() by the caller (build reads it once).
function all(dataPath) {
  let recs = readDir(path.join(dataPath, 'biz', 'biz'), false).concat(readDir(path.join(dataPath, 'biz', '_deleted'), true));
  let days = [];
  try { days = fs.readdirSync(path.join(dataPath, '_deleted')).filter((d) => /^\d{8}$/.test(d)); } catch (e) { /* none */ }
  days.forEach((d) => { recs = recs.concat(readDir(path.join(dataPath, '_deleted', d), true)); });
  return recs;
}

function previous(dataPath, rec, pool) {
  if (!rec || rec.kind !== 'lead') return [];
  const ph = digits(rec.phone), key = String(rec.srcKey || ''), em = String(rec.email || '').trim().toLowerCase();
  const at = Date.parse(rec.at) || Date.now();
  const seen = {};
  return (pool || all(dataPath)).filter((x) => {
    if (!x || x.id === rec.id || x.test || seen[x.id]) return false;
    if (!((ph && digits(x.phone) === ph) || (key && x.srcKey === key) || (em && String(x.email || '').trim().toLowerCase() === em))) return false;
    if (!((Date.parse(x.at) || 0) < at)) return false;
    seen[x.id] = 1; return true;
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

function day(at) {
  const d = new Date(at); if (isNaN(d)) return '';
  return new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: 'numeric' }).format(d);
}
// The first words the person wrote last time, without the "מוואטסאפ, 07:45:" prefix and the [ref].
function said(x) {
  const isPhone = (s) => /^[\d\s+()-]{7,}$/.test(String(s || '').trim());
  const q = /"\s*([^"\n]{2,120}?)\s*"/.exec(String(x.note || '')); // a quoted message: השאירה הודעה " מה העלות ?"
  let t = q ? q[1] : (!isPhone(x.last) ? String(x.last || '') : '');
  if (!t) t = String(x.note || '').split('\n')[0].replace(/^מוואטסאפ,\s*\d{1,2}:\d{2}:\s*/, '');
  return t.replace(/\[[^\]]*\]/g, '').replace(/["\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

// "🔁 פנה בעבר: 13.11.2026 במסנג׳ר, כתב "מה העלות ?". הליד עבר לארכיון בסטטוס בשיחה." ('' when new)
function text(prev) {
  if (!prev || !prev.length) return '';
  const x = prev[0];
  const s = said(x);
  let t = '🔁 פנה בעבר: ' + day(x.at) + (SRC[x.source] ? ' ' + SRC[x.source] : '') + (s ? ', כתב "' + s + '"' : '') + '.';
  t += x._arch ? ' הליד עבר לארכיון' + (x.status ? ' בסטטוס ' + x.status : '') + '.' : (x.status ? ' הליד הקודם עדיין פתוח, בסטטוס ' + x.status + '.' : '');
  if (prev.length > 1) t += ' סה״כ ' + prev.length + ' פניות קודמות.';
  return t;
}

module.exports = { all, previous, text, digits };
