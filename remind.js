'use strict';
/*
  תזכורות לתאריך רחוק.

  איציק, 21.9: "שים לי תזכורת עוד חודש לבקש תו נכה, תעשה כפתור ייעודי".
  alarm.js לא מתאים לזה: ntfy מחזיק הודעה מתוזמנת עד שלושה ימים בלבד. אז כל
  תזכורת היא קובץ ב-data/reminders/reminders, והמשימה AbaItzikReminders מריצה
  את זה כל בוקר ב-09:00 ושולחת את מה שהגיע זמנו.

  Usage: node remind.js                       שולח את מה שהגיע זמנו
         node remind.js --dry                 מראה מה היה נשלח, בלי לשלוח
         node remind.js add YYYY-MM-DD "טקסט" [id ההודעה שלו]
         node remind.js add YYYY-MM-DD "טקסט" --daily [--at HH:MM]   כל יום, מאותו תאריך והלאה (ברירת מחדל 09:00)

  התקציב: הודעה אחת לכל תזכורת, פעם אחת. רוב הימים אפס. תזכורת שנשלחה
  מסומנת בקובץ שלה, כך שריצה כפולה לא שולחת שוב, ותזכורת שלא יצאה נכנסת
  לתור של notify ומסומנת כך שלא תיכנס לתור פעמיים.
*/
const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const DIR = path.join(HERE, 'data', 'reminders', 'reminders');
const args = process.argv.slice(2);

function list() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => {
    const file = path.join(DIR, f);
    return { file, doc: JSON.parse(fs.readFileSync(file, 'utf8')) };
  });
}

function add(day, text, re, opt) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '') || !text) {
    console.error('usage: node remind.js add YYYY-MM-DD "text" [re] [--daily] [--at HH:MM] [--nag] [--wa]');
    process.exit(1);
  }
  const hm = /^\d{2}:\d{2}$/.test(opt.at || '') ? opt.at : '09:00';
  fs.mkdirSync(DIR, { recursive: true });
  // 6.10: the server runs on UTC, so without this "09:00" landed at 12:00 his
  // time, after the 09:00 run, and went out a day late.
  process.env.TZ = 'Asia/Jerusalem';
  // תשע בבוקר שלו. שעון ישראל באוקטובר עדיין קיץ עד סוף החודש, אבל התאריך
  // נקבע כאן לפי השעון של המחשב שמריץ את המשימה, שהוא שעון ישראל.
  const due = new Date(day + 'T' + hm + ':00');
  const slug = String(text).replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30).replace(/^-|-$/g, '');
  const name = day.replace(/-/g, '') + '-' + (slug || 'reminder') + '.json';
  const doc = { at: new Date().toISOString(), due: due.toISOString(), text };
  if (opt.daily) doc.every = 'day';
  // 3.11, Itzik: a reminder that must nag him, like a new lead, waves the top tile ⏰ until he marks it done.
  if (opt.nag) doc.nag = true;
  // 13.12.2026, Itzik: a reminder he asked to get on WhatsApp too (--wa). asked:true passes the quiet mode.
  if (opt.wa) doc.wa = true;
  if (re) doc.re = re;
  fs.writeFileSync(path.join(DIR, name), JSON.stringify(doc, null, 1) + '\n', 'utf8');
  console.log('נקבעה: ' + name + '  ' + due.toLocaleString('he-IL'));
}

// 1.11, איציק: "תן לי כל יום בבוקר בשעה שמונה תזכורת". כמו החודשית, רק +24 שעות.
function nextRepeat(r) {
  const d = new Date(r.doc.due);
  // יום הבא לפי שעון ישראל, כדי ש"שמונה בבוקר" נשאר שמונה גם אחרי מעבר שעון.
  process.env.TZ = 'Asia/Jerusalem';
  if (r.doc.every === 'day') d.setDate(d.getDate() + 1);
  if (r.doc.every === 'month') d.setUTCMonth(d.getUTCMonth() + 1);
  const day = d.toISOString().slice(0, 10).replace(/-/g, '');
  const name = path.basename(r.file).replace(/^\d{8}/, day);
  const file = path.join(DIR, name);
  if (fs.existsSync(file)) return;
  const doc = { at: new Date().toISOString(), due: d.toISOString(), text: r.doc.text, every: r.doc.every };
  if (r.doc.re) doc.re = r.doc.re;
  if (r.doc.nag) doc.nag = true;
  if (r.doc.wa) doc.wa = true;
  fs.writeFileSync(file, JSON.stringify(doc, null, 1) + '\n', 'utf8');
  console.log('הבאה: ' + name);
}

// איציק, 4.10: "ב 11 לחודש להעביר חשבוניות לילנה". תזכורת עם every: month
// שנשלחה או נכנסה לתור מולידה את הקובץ של החודש הבא, באותו יום ובאותה שעה.
async function run() {
  const dry = args.includes('--dry');
  const now = new Date();
  // A reminder he deleted on the screen never goes out, and a monthly one stops there.
  const st = require('./lib/notes-sync.js').read(path.join(require('./lib/instance.js').dataPath, 'notes', 'notes'));
  const gone = (st && st.remGone) || {};
  const due = list().filter(r => !r.doc.sentAt && !r.doc.queuedAt && new Date(r.doc.due) <= now
    && !gone[(r.doc.at || '') + '|' + (r.doc.due || '')]);
  if (!due.length) { console.log('אין תזכורת שהגיע זמנה.'); return; }
  const ch = require('./lib/notify-channels.js');
  let changed = false;
  for (const r of due) {
    if (dry) { console.log('היה נשלח: ' + r.doc.text); continue; }
    // A tap opens the reminders screen, where every reminder has its own reply box.
    const res = await ch.notify('תזכורת', r.doc.text,
      { click: require('./lib/instance.js').publicUrl + '#reminders', urgent: true, kind: 'reminders' });
    if (res.ok) {
      r.doc.sentAt = new Date().toISOString();
      console.log('נשלחה דרך ' + res.channel + ': ' + r.doc.text);
    } else {
      r.doc.queuedAt = new Date().toISOString();
      console.log('!! לא יצאה, בתור של notify: ' + r.doc.text + '  ' + res.tried.join(' | '));
      process.exitCode = 2;
    }
    if (r.doc.wa && !r.doc.waAt) {
      try {
        const w = await require('./lib/wa-out.js').sendOwner(path.join(HERE, 'data'), '⏰ תזכורת: ' + r.doc.text, { kind: 'alert', asked: true });
        r.doc.waAt = new Date().toISOString();
        console.log('וואטסאפ: ' + w.via);
      } catch (e) { r.doc.waError = String(e.message).slice(0, 200); console.error('!! וואטסאפ לא יצא: ' + e.message); process.exitCode = 2; }
    }
    fs.writeFileSync(r.file, JSON.stringify(r.doc, null, 1) + '\n', 'utf8');
    if (r.doc.every === 'month' || r.doc.every === 'day') nextRepeat(r);
    changed = true;
  }
  // שהדף יראה "נשלחה" ולא ימשיך להבטיח תזכורת שכבר יצאה.
  if (changed) {
    try {
      require('child_process').execFileSync(process.execPath, [path.join(HERE, 'push.js'), 'reminders: sent'],
        { cwd: HERE, stdio: 'inherit' });
    } catch (e) {
      console.error('!! push נכשל: ' + e.message);
      process.exitCode = 2;
    }
  }
}

if (args[0] === 'add') {
  const opt = { daily: args.includes('--daily'), nag: args.includes('--nag'), wa: args.includes('--wa') };
  const ai = args.indexOf('--at');
  if (ai >= 0) opt.at = args[ai + 1];
  const pos = args.slice(1).filter((a, i) => a !== '--daily' && a !== '--nag' && a !== '--wa' && a !== '--at' && args[i] !== '--at');
  add(pos[0], pos[1], pos[2], opt);
}
else run().catch(e => { console.error(e); process.exit(1); });
