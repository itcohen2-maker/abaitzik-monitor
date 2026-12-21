'use strict';
/*
  21.12.2026, Itzik: "תבדוק מאיפה הוא בא הליד ובאיזה שעה". A lead of a shared link (source aff) said only "שותף" and
  the bare ref ("mischak"). Its record already says which link and which network: "השאיר פרטים בקישור של ריל המשחקים. ...
  (מ instagram)", or a note "הגיע מטיקטוק, ...". of() -> "ריל המשחקים, אינסטגרם"; '' for any other lead.
*/
const NETS = [[/instagram|אינסטגרם/i, 'אינסטגרם'], [/tiktok|טיקטוק/i, 'טיקטוק'], [/facebook|פייסבוק/i, 'פייסבוק'], [/youtube|יוטיוב/i, 'יוטיוב']];
function of(r) {
  if (!r || r.source !== 'aff') return '';
  const first = String(r.first || r.last || ''), note = String(r.note || '').split('\n')[0];
  const name = ((/בקישור של ([^.\n]{2,60})\./.exec(first) || [])[1] || (/דרך ([^,(\n]{2,60})/.exec(note) || [])[1] || '').trim();
  // only the tag the form adds at the end, or our own first note line: a network he merely mentions is not where he came from
  const tag = (/\(מ ([a-z]+)\)\s*$/i.exec(first) || [])[1] || (/הגיע מ([א-ת]+)/.exec(note) || [])[1] || '';
  const net = (NETS.find((n) => n[0].test(tag)) || [])[1] || '';
  return [name || 'קישור של שותף', net].filter(Boolean).join(', ');
}
/*
  21.12.2026, Itzik: "בטופס הלידים ... צריך להיות ברור ליד כל ליד מאיפה הוא הגיע. מפרסומת ומריל. וזה צריך להיות מתחת לשם".
  via(r) -> { k: 'ad' | 'reel' | 'other', t: the line under the name }. Run after the build put adImg/adName/from on the row.
*/
const NOT_AD = /^(מקור לא ידוע|מהאתר, בלי מודעה|לא ממודעה)/;
const OTHER = { 'ig-dm': '📩 הודעה ישירה באינסטגרם', messenger: '📩 הודעה במסנג׳ר', 'post-comment': '💬 תגובה על פוסט בפייסבוק', site: '🌐 מהאתר, בלי פרסומת', whatsapp: '💬 וואטסאפ, בלי פרסומת', manual: '✍️ הוספתי ידנית', signup: '🆕 נרשם לשבוע ניסיון', leadform: '📝 טופס לידים במטא' };
function via(r) {
  if (!r) return null;
  const src = String(r.source || ''), ref = String(r.ref || ''), name = String(r.adName || '').trim();
  const reel = r.from || of(r);
  if (reel) return { k: 'reel', t: '🎬 מריל: ' + reel };
  if (/^(igc|fbc)-own$/.test(src)) return { k: 'reel', t: '🎬 מריל או פוסט: תגובה ' + (src[0] === 'i' ? 'באינסטגרם' : 'בפייסבוק') };
  if (r.adImg || (name && !NOT_AD.test(name)) || /^(fb|ig)-comment$/.test(src) || (ref && !/^(site|whatsapp)$/.test(ref))) {
    return { k: 'ad', t: '📣 מפרסומת: ' + (name && !NOT_AD.test(name) ? name : ref || 'תגובה במודעה') };
  }
  if (ref === 'site') return { k: 'other', t: OTHER.site };
  return { k: 'other', t: OTHER[src] || (r.kind === 'customer' ? '🤝 לקוח' : '❓ מקור לא ידוע') };
}
module.exports = { of, via };
