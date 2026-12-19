'use strict';
/*
  19.12.2026, Itzik: "ביקשתי מהמוניטור להכניס ... ליומן והוא לא עושה". A dated item goes into his Google Calendar from the
  server, without the PC: this writes data/cal/add/<id>.json and cal-sync.js (root, every 10 minutes) creates the event.
  node cal-add.js --title "<title>" --date YYYY-MM-DD [--time HH:MM] [--minutes 30] [--where "<place>"] [--note "<text>"]
  Without --time it is an all-day item.
*/
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function item(o) {
  const title = String(o.title || '').trim(), date = String(o.date || ''), time = String(o.time || '');
  if (!title) throw new Error('חסרה כותרת');
  const d = new Date(date + 'T12:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(d) || d.toISOString().slice(0, 10) !== date) throw new Error('תאריך לא תקין: ' + date);
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('שעה לא תקינה: ' + time);
  // Google event ids: only 0-9 and a-v.
  return { title, date, time, minutes: Number(o.minutes) || 30, where: String(o.where || ''), note: String(o.note || ''),
    eid: 'add' + crypto.randomBytes(12).toString('hex'), at: new Date().toISOString() };
}
module.exports = { item };

if (require.main === module) {
  const o = {}, v = process.argv.slice(2);
  for (let i = 0; i < v.length; i += 2) o[v[i].replace(/^--/, '')] = v[i + 1];
  try {
    const a = item(o), dir = path.join(require('./lib/instance.js').dataPath, 'cal', 'add');
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, a.eid + '.json');
    fs.writeFileSync(f + '.tmp', JSON.stringify(a)); fs.renameSync(f + '.tmp', f);
    console.log('בתור ליומן, ייכנס תוך 10 דקות: ' + a.title + ', ' + a.date + (a.time ? ' ' + a.time : ', כל היום'));
  } catch (e) { console.error(e.message); process.exit(1); }
}
