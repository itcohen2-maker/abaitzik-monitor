// 3.12.2026, Itzik: one WhatsApp with the first full day of clean visits on נר (4.12), next to the raw count.
// Run: node ner-clean-report.js [--dry] [YYYY-MM-DD]. Sends to Itzik only, through wa-up.js.
const https = require('https');
const { execFileSync } = require('child_process');
const dry = process.argv.includes('--dry');
const day = process.argv.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || '2026-12-04';
const key = require('/home/monitor/abaitzik-monitor/data/keys.json').nerVisit || '';
const WHY = { self: 'המערכת שלנו', bot: 'בוטים', noua: 'בלי דפדפן', nopage: 'לא מתוך הדף', hidden: 'דף שלא הוצג', utc: 'שרתים' };
const CC = { US: 'ארה״ב', IL: 'ישראל', NL: 'הולנד', FR: 'צרפת', DE: 'גרמניה', CA: 'קנדה', GB: 'בריטניה', AT: 'אוסטריה', AR: 'ארגנטינה', CH: 'שווייץ' };
const SRC = { direct: 'ישיר או וואטסאפ', homescreen: 'מסך הבית', internal: 'מתוך האתר', facebook: 'פייסבוק', google: 'גוגל', qr: 'QR' };
https.get('https://candletimes.com/api/visit', { headers: { 'x-ner-key': key } }, (r) => {
  let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => {
    const j = JSON.parse(b);
    const raw = (j.days.ner || {})[day] || 0;
    const clean = (j.clean.days.ner || {})[day] || 0;
    const d = (j.drops.ner || {})[day] || {};
    const why = Object.keys(d).sort((a, c) => d[c] - d[a]).map((k) => (WHY[k] || k) + ' ' + d[k]).join(', ');
    const from = j.clean.dayFrom.ner[day] || {}, where = j.clean.dayWhere.ner[day] || {};
    const top = (o, L) => Object.keys(o).slice(0, 4).map((k) => (L[k] || k) + ' ' + o[k]).join(', ');
    const book = ((j.clean.dayFrom['ner-chanukah'] || {})[day] || {}).show || 0;
    const p = day.split('-');
    const msg = '🕯️ כניסות לאתר הנר, ' + Number(p[2]) + '.' + Number(p[1]) + ', היום המלא הראשון אחרי הסינון\n\n'
      + 'כניסות נקיות: ' + clean + '\n'
      + 'כל מה שנספר: ' + raw + '\n'
      + (why ? 'סוננו: ' + why + '\n' : '')
      + (clean ? '\nמאיפה: ' + top(from, SRC) + '\nמדינות: ' + top(where, CC) + '\n' : '')
      + 'חוברת חנוכה הוצגה (נקי): ' + book + '\n\n'
      + 'הכל באייקון כניסות במוניטור.';
    if (dry) return console.log(msg);
    execFileSync('node', ['/home/monitor/wa-up.js', msg], { stdio: 'inherit', env: { ...process.env, HOME: '/home/monitor' } });
  });
}).on('error', (e) => { console.error(e.message); process.exit(1); });
