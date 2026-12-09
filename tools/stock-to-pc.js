/*
  Copies the stock videos from the server to the PC's Google Drive folder "מלאי סרטונים".

  Sources (server, read only): /srv/ai/media (AI channel) and /opt/render/plate_bring (מה בצלחת).
  Only .mp4 files that are not in the folder yet are copied (matched by name and size).
  Nothing is deleted, here or on the server, and nothing is uploaded to the server.
  No Claude, no model: plain ssh and scp, so an empty run costs nothing.

  Usage: node tools/stock-to-pc.js [--dry]
*/
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const KEY = 'C:/Users/User/.ssh/monitor_server';
const HOST = 'root@178.105.63.97';
const SOURCES = [
  { dir: '/srv/ai/media', tag: 'ai' },
  { dir: '/opt/render/plate_bring', tag: 'plate' },
];
const DEST_PARENT = 'G:/My Drive/א';
const DEST = path.join(DEST_PARENT, 'מלאי סרטונים');
const LOG = path.join(__dirname, '..', 'data', 'status', 'stock-to-pc.log');
const LOCK = path.join(__dirname, '..', 'data', 'status', 'stock-to-pc.lock');
const DRY = process.argv.includes('--dry');
const SSH = ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20'];

function say(line) {
  const l = new Date().toISOString() + ' ' + line;
  try { fs.mkdirSync(path.dirname(LOG), { recursive: true }); fs.appendFileSync(LOG, l + '\n', 'utf8'); } catch (e) {}
  console.log(l);
}

// One run at a time. A lock older than 2 hours is treated as left over from a crash.
function takeLock() {
  try {
    const st = fs.statSync(LOCK);
    if (Date.now() - st.mtimeMs < 2 * 3600 * 1000) return false;
    fs.unlinkSync(LOCK);
  } catch (e) {}
  try { fs.writeFileSync(LOCK, String(process.pid), { flag: 'wx' }); return true; } catch (e) { return false; }
}
function releaseLock() { try { fs.unlinkSync(LOCK); } catch (e) {} }

function listRemote() {
  const dirs = SOURCES.map((s) => s.dir).join(' ');
  const r = spawnSync('ssh', SSH.concat([HOST, `find ${dirs} -type f -iname '*.mp4' -printf '%s\\t%p\\n'`]), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error('ssh list failed: ' + (r.stderr || r.error || r.status));
  return r.stdout.split('\n').filter(Boolean).map((line) => {
    const i = line.indexOf('\t');
    const remote = line.slice(i + 1);
    const src = SOURCES.find((s) => remote.startsWith(s.dir + '/'));
    return { size: Number(line.slice(0, i)), remote, tag: src ? src.tag : 'x', base: path.posix.basename(remote) };
  });
}

function main() {
  if (!fs.existsSync(DEST_PARENT)) {
    say('עצור: התיקייה ' + DEST_PARENT + ' לא קיימת (הדרייב לא מחובר). לא יוצר תיקייה חדשה.');
    process.exit(2);
  }
  if (!takeLock()) { say('כבר רץ סבב אחר, יוצא.'); return; }
  try {
    if (!fs.existsSync(DEST)) { if (!DRY) fs.mkdirSync(DEST); say('נוצרה התיקייה ' + DEST + (DRY ? ' (יבש)' : '')); }
    const remote = listRemote();
    // Same file name in both sources: prefix with the source so neither overwrites the other.
    const count = new Map();
    remote.forEach((f) => count.set(f.base, (count.get(f.base) || 0) + 1));
    const have = new Map();
    const inDest = fs.existsSync(DEST) ? fs.readdirSync(DEST) : [];
    for (const f of inDest) {
      try { have.set(f, fs.statSync(path.join(DEST, f)).size); } catch (e) {}
    }
    let copied = 0, skipped = 0, failed = 0, bytes = 0;
    const perSource = {};
    for (const f of remote) {
      const name = count.get(f.base) > 1 ? f.tag + '-' + f.base : f.base;
      const target = path.join(DEST, name);
      if (have.get(name) === f.size) { skipped++; continue; }
      if (DRY) { say('יועתק: ' + name + ' (' + f.size + ' בתים) מ ' + f.remote); copied++; continue; }
      const part = path.join(DEST, '.' + name + '.part');
      const r = spawnSync('scp', SSH.concat([HOST + ':' + f.remote, part]), { encoding: 'utf8' });
      let ok = r.status === 0 && fs.existsSync(part) && fs.statSync(part).size === f.size;
      if (!ok) { try { fs.unlinkSync(part); } catch (e) {} failed++; say('נכשל: ' + name + ' ' + (r.stderr || '').trim()); continue; }
      fs.renameSync(part, target);
      copied++; bytes += f.size; perSource[f.tag] = (perSource[f.tag] || 0) + 1;
    }
    const totalIn = (DRY && !fs.existsSync(DEST) ? [] : fs.readdirSync(DEST)).filter((n) => n.toLowerCase().endsWith('.mp4')).length;
    say('סיום: הועתקו ' + copied + ', כבר היו ' + skipped + ', נכשלו ' + failed + '. מקור: ' + JSON.stringify(perSource) +
      '. סה"כ mp4 בתיקייה: ' + totalIn + '. בתים שהועתקו: ' + bytes + (DRY ? ' (יבש, לא הועתק דבר)' : ''));
    if (failed) process.exitCode = 1;
  } finally {
    releaseLock();
  }
}

main();
