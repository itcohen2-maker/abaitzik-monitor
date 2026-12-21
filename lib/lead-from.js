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
module.exports = { of };
