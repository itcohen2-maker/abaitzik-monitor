'use strict';
/*
  Dubbing (1.12.2026, Itzik: "תשים לי במוניטור אייקון דיבוב לסרטונים ... ואקליט שם, וזה יעבור אליך").
  Only Itzik's own monitor (instance.json dub: true). He records his voice, one sentence at a time, from
  his iPhone. Each take goes to the server at once and is kept here:

    data/dub/scripts/<videoId>.json        {id, title, lines:[...]}      (or)
    data/dub/scripts/<videoId>-record.txt  one sentence per line, an optional first line "# <title>"
    data/dub/<videoId>/<lineNo>.<ext>      the newest take of that sentence (m4a, webm or ogg)
    data/dub/<videoId>/<lineNo>.take-<N>.<ext>  older takes, kept
    data/dub/<videoId>/done.json           written once, when every sentence has a take

  Routes live in lib/upload-server.js (handleDub), behind the personal code, for the tenant that has dub: true.
  The first time a video is complete, the PC queue gets one task (pc-task.js add --test): the PC replaces the
  voice and renders. The marker stops a second notice when he re-records a sentence.
*/
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ID_RE = /^[A-Za-z0-9_\-֐-׿]{1,80}$/;
const MAX_TAKE = 15 * 1024 * 1024;
const MAX_LINE = 400;
const EXT_RE = /^(m4a|webm|ogg)$/;

function root(dataPath) { return path.join(dataPath, 'dub'); }
function scriptsDir(dataPath) { return path.join(root(dataPath), 'scripts'); }
function videoDir(dataPath, id) { return path.join(root(dataPath), id); }
function validId(id) { return ID_RE.test(String(id || '')); }

function cleanLine(s) { return String(s).replace(/\s+/g, ' ').trim().slice(0, MAX_LINE); }

/** Reads one script file. Returns {id, title, lines, mtime} or null when it is not a usable script. */
function readScript(dir, file) {
  let id = '';
  let kind = '';
  if (/\.json$/i.test(file)) { id = file.replace(/\.json$/i, ''); kind = 'json'; }
  else if (/-record\.txt$/i.test(file)) { id = file.replace(/-record\.txt$/i, ''); kind = 'txt'; }
  else if (/\.txt$/i.test(file)) { id = file.replace(/\.txt$/i, ''); kind = 'txt'; }
  if (!kind || !validId(id)) return null;
  const full = path.join(dir, file);
  let raw;
  try { raw = fs.readFileSync(full, 'utf8'); } catch (e) { return null; }
  const mtime = fs.statSync(full).mtimeMs;
  if (kind === 'json') {
    let j;
    try { j = JSON.parse(raw); } catch (e) { return null; }
    const lines = Array.isArray(j.lines) ? j.lines.map(cleanLine).filter(Boolean) : [];
    if (!lines.length) return null;
    return { id, title: cleanLine(j.title || id), lines, mtime };
  }
  const all = String(raw).replace(/\r/g, '').split('\n');
  let title = id;
  let start = 0;
  if (all.length && /^#\s+/.test(all[0].trim())) { title = cleanLine(all[0].trim().replace(/^#\s+/, '')) || id; start = 1; }
  const lines = all.slice(start).map(cleanLine).filter(Boolean);
  if (!lines.length) return null;
  return { id, title, lines, mtime };
}

/** Every usable script, newest file first. A json script beats a text one with the same id. */
function loadScripts(dataPath) {
  const dir = scriptsDir(dataPath);
  let files = [];
  try { files = fs.readdirSync(dir); } catch (e) { return []; }
  const byId = new Map();
  for (const f of files) {
    const s = readScript(dir, f);
    if (!s) continue;
    const prev = byId.get(s.id);
    if (!prev || (/\.json$/i.test(f) && !prev.json)) byId.set(s.id, Object.assign(s, { json: /\.json$/i.test(f) }));
  }
  return [...byId.values()].sort((a, b) => b.mtime - a.mtime);
}

function findScript(dataPath, id) {
  if (!validId(id)) return null;
  return loadScripts(dataPath).find((s) => s.id === id) || null;
}

function takeRe(n) { return new RegExp('^' + n + '\\.(m4a|webm|ogg)$'); }
function oldRe(n) { return new RegExp('^' + n + '\\.take-(\\d+)\\.(m4a|webm|ogg)$'); }

/** The newest take of sentence n, or null. */
function currentTake(dataPath, id, n) {
  const dir = videoDir(dataPath, id);
  let files = [];
  try { files = fs.readdirSync(dir); } catch (e) { return null; }
  const re = takeRe(n);
  const f = files.find((x) => re.test(x));
  if (!f) return null;
  const st = fs.statSync(path.join(dir, f));
  const olds = files.filter((x) => oldRe(n).test(x)).length;
  return { file: f, ext: f.split('.').pop(), at: new Date(st.mtimeMs).toISOString(), size: st.size, takes: olds + 1 };
}

/*
  7.12.2026, Itzik: hear a strip of a reference video, then say his own line in the same pace and mood.
  data/dub-ref/<videoId>/meta.json {lines:[{sec,vibe,shot}]}, <n>.m4a per sentence, 0.m4a the whole reference.
  For listening only, behind the code. Kept out of data/dub on purpose: a render must never pick one up.
*/
function refDir(dataPath, id) { return path.join(dataPath, 'dub-ref', id); }
function refMeta(dataPath, id) {
  try { const m = JSON.parse(fs.readFileSync(path.join(refDir(dataPath, id), 'meta.json'), 'utf8')); return Array.isArray(m.lines) ? m.lines : null; } catch (e) { return null; }
}
function refFile(dataPath, id, n) {
  if (!validId(id) || !Number.isInteger(n) || n < 0) return null;
  const f = path.join(refDir(dataPath, id), n + '.m4a');
  return fs.existsSync(f) ? { path: f, type: 'audio/mp4' } : null;
}

function videoState(dataPath, id) {
  const s = findScript(dataPath, id);
  if (!s) return null;
  const ref = refMeta(dataPath, id);
  const lines = s.lines.map((text, i) => {
    const n = i + 1;
    const t = currentTake(dataPath, id, n);
    const out = { n, text, recorded: !!t, ext: t ? t.ext : '', at: t ? t.at : '', size: t ? t.size : 0, takes: t ? t.takes : 0 };
    if (ref && ref[i]) out.ref = { sec: Number(ref[i].sec) || 0, vibe: String(ref[i].vibe || ''), shot: String(ref[i].shot || ''), ...(ref[i].range ? { range: String(ref[i].range) } : {}), audio: !!refFile(dataPath, id, n) };
    return out;
  });
  const recorded = lines.filter((l) => l.recorded).length;
  const st = { id, title: s.title, total: lines.length, recorded, done: recorded === lines.length, lines };
  st.closed = isClosed(dataPath, st);
  const note = builtNotes(dataPath)[id];
  if (note) st.built = String(note);
  return st;
}

/*
  13.12.2026, Itzik: "בסרטונים לדיבוב אין לי אפשרות לתקן את המלל" and "אין לי אפשרות למחוק הצעות שנתת". Both live on the
  dubbing screen now. data/dub/built.json {id: note} holds the videos that were already edited or posted: their text is
  closed. A video with some takes can still be fixed, but then it is recorded whole again (the voice changes from day
  to day), so its takes move aside to data/dub/_old-edit and the caller must say reset: true. Nothing is ever erased.
*/
function builtNotes(dataPath) {
  try { return JSON.parse(fs.readFileSync(path.join(root(dataPath), 'built.json'), 'utf8')) || {}; } catch (e) { return {}; }
}
function isClosed(dataPath, v) {
  return v.done || !!builtNotes(dataPath)[v.id] || fs.existsSync(path.join(videoDir(dataPath, v.id), 'done.json'));
}
function stampNow() { return new Date().toISOString().replace(/[:.]/g, ''); }
function scriptFiles(dataPath, id) {
  return [id + '-record.txt', id + '.json', id + '.txt'].filter((f) => fs.existsSync(path.join(scriptsDir(dataPath), f)));
}
function dropReminder(dataPath, id) {
  try { require('./alarms.js').cancelDub(dataPath, id); } catch (e) { console.error('dub reminder cancel failed: ' + e.message); }
}

/** Saves a corrected script. b = {title, lines: [text], from: [old line number of each, 0 for a new one], reset}. */
function saveScript(dataPath, id, b) {
  const v = videoState(dataPath, id);
  if (!v) throw fail(404, 'no-such-video');
  if (isClosed(dataPath, v)) throw fail(409, 'closed');
  const from = []; const lines = [];
  (Array.isArray(b && b.lines) ? b.lines : []).forEach((t, i) => {
    const c = cleanLine(t); if (!c) return;
    lines.push(c); from.push(Number((b.from || [])[i]) || 0);
  });
  if (!lines.length || lines.length > 30) throw fail(400, 'bad-lines');
  const title = cleanLine(String((b && b.title) || '').replace(/^#+\s*/, '')) || v.title;
  // A sentence that starts with "# " on the first line would be read back as the title, the title line is always written.
  const textChanged = lines.length !== v.lines.length || lines.some((l, i) => l !== v.lines[i].text);
  if (textChanged && v.recorded > 0 && !(b && b.reset)) throw fail(409, 'has-takes');
  const dir = scriptsDir(dataPath), bak = path.join(dir, '_bak'), stamp = stampNow();
  fs.mkdirSync(bak, { recursive: true });
  const had = scriptFiles(dataPath, id);
  for (const f of had) fs.copyFileSync(path.join(dir, f), path.join(bak, stamp + '-' + f));
  const main = path.join(dir, id + '-record.txt');
  fs.writeFileSync(main + '.tmp', '# ' + title + '\n' + lines.join('\n') + '\n');
  fs.renameSync(main + '.tmp', main);
  for (const f of had) if (f !== id + '-record.txt') fs.unlinkSync(path.join(dir, f)); // a json would win over the new text; it is in _bak
  // The hints (seconds, mood, picture) follow their own sentence when one is added or removed.
  const meta = path.join(refDir(dataPath, id), 'meta.json');
  if (textChanged && fs.existsSync(meta)) {
    try {
      const m = JSON.parse(fs.readFileSync(meta, 'utf8'));
      if (Array.isArray(m.lines) && (from.some((n, i) => n !== i + 1) || from.length !== m.lines.length)) {
        fs.copyFileSync(meta, path.join(bak, stamp + '-' + id + '-meta.json'));
        m.lines = from.map((n) => (n && m.lines[n - 1]) || null);
        fs.writeFileSync(meta + '.tmp', JSON.stringify(m, null, 1));
        fs.renameSync(meta + '.tmp', meta);
      }
    } catch (e) { console.error('dub hints not moved: ' + e.message); }
  }
  if (textChanged && v.recorded > 0) {
    const old = path.join(root(dataPath), '_old-edit');
    fs.mkdirSync(old, { recursive: true });
    fs.renameSync(videoDir(dataPath, id), path.join(old, id + '-' + stamp));
    dropReminder(dataPath, id);
  }
  return videoState(dataPath, id);
}

/** Takes a script off the list: moved to scripts/_deleted and logged there. replace: true asks for another idea instead. */
function deleteScript(dataPath, id, replace) {
  const v = videoState(dataPath, id);
  if (!v) throw fail(404, 'no-such-video');
  if (isClosed(dataPath, v)) throw fail(409, 'closed');
  const dir = scriptsDir(dataPath), del = path.join(dir, '_deleted'), logFile = path.join(del, 'log.json'), stamp = stampNow();
  fs.mkdirSync(del, { recursive: true });
  for (const f of scriptFiles(dataPath, id)) fs.renameSync(path.join(dir, f), path.join(del, stamp + '-' + f));
  let rows = [];
  try { rows = JSON.parse(fs.readFileSync(logFile, 'utf8')); } catch (e) { /* the first one */ }
  if (!Array.isArray(rows)) rows = [];
  rows.push({ id, title: v.title, at: new Date().toISOString(), replace: !!replace, recorded: v.recorded, by: 'מסך הדיבוב' });
  fs.writeFileSync(logFile, JSON.stringify(rows, null, 1));
  dropReminder(dataPath, id);
  return { ok: true, id, title: v.title, replace: !!replace };
}

function fixOrder(dataPath) {
  try { const a = JSON.parse(fs.readFileSync(path.join(dataPath, 'dub', 'fix-order.json'), 'utf8')); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

function listVideos(dataPath) {
  return loadScripts(dataPath).map((s) => {
    const v = videoState(dataPath, s.id);
    // 2.12.2026, Itzik: sort into posts that need a lead funnel (a promise to send in private) and the rest.
    const funnel = /אשלח לכם בפרטי/.test(s.lines.join(' '));
    // 9.12.2026, Itzik: "תסדר המוניטור לפי הסדר ואני אקליט". A finished video with lines to fix (done.json exists,
    // some line has no take) goes first, in the order of data/dub/fix-order.json, with the line numbers to record.
    const fix = !v.done && fs.existsSync(path.join(videoDir(dataPath, s.id), 'done.json'));
    const extra = fix ? { fix: true, missing: v.lines.filter((l) => !l.recorded).map((l) => l.n), pri: fixOrder(dataPath).indexOf(s.id) } : {};
    // 9.12.2026, Itzik: "תשים לי אותם בדיבוב בסקשן עובד על החוק". meta.json "section" names the group of the screen.
    let section = '';
    try { section = String(JSON.parse(fs.readFileSync(path.join(refDir(dataPath, s.id), 'meta.json'), 'utf8')).section || '').slice(0, 20); } catch (e) { /* no meta */ }
    return { id: s.id, title: s.title, total: v.total, recorded: v.recorded, done: v.done, closed: v.closed, ...(v.built ? { built: v.built } : {}), funnel, ...(refMeta(dataPath, s.id) ? { ref: true } : {}), ...(section ? { section } : {}), ...extra };
  });
}

/** The file to play for sentence n (its newest take), or null. */
function takeFile(dataPath, id, n) {
  if (!validId(id) || !Number.isInteger(n) || n < 1) return null;
  const t = currentTake(dataPath, id, n);
  if (!t) return null;
  const type = t.ext === 'm4a' ? 'audio/mp4' : (t.ext === 'ogg' ? 'audio/ogg' : 'audio/webm');
  return { path: path.join(videoDir(dataPath, id), t.file), type };
}

function extOf(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.indexOf('mp4') > -1 || m.indexOf('m4a') > -1 || m.indexOf('aac') > -1) return 'm4a';
  if (m.indexOf('webm') > -1) return 'webm';
  if (m.indexOf('ogg') > -1) return 'ogg';
  return '';
}

function fail(status, reason) { const e = new Error(reason); e.status = status; e.reason = reason; return e; }

/**
 * Stores a take of sentence n. The newest take becomes <n>.<ext>; the one it replaces (whatever its
 * extension) becomes <n>.take-<N>.<ext>. Returns the state and whether this take completed the video.
 */
function saveTake(dataPath, id, n, mime, buf) {
  const s = findScript(dataPath, id);
  if (!s) throw fail(404, 'no-such-video');
  if (!Number.isInteger(n) || n < 1 || n > s.lines.length) throw fail(404, 'no-such-line');
  const ext = extOf(mime);
  if (!ext || !EXT_RE.test(ext)) throw fail(415, 'bad-type');
  if (!buf || !buf.length) throw fail(400, 'empty');
  if (buf.length > MAX_TAKE) throw fail(413, 'too-big');
  const dir = videoDir(dataPath, id);
  fs.mkdirSync(dir, { recursive: true });
  const files = fs.readdirSync(dir);
  let next = 1;
  for (const f of files) { const m = oldRe(n).exec(f); if (m) next = Math.max(next, Number(m[1]) + 1); }
  for (const f of files) {
    if (takeRe(n).test(f)) fs.renameSync(path.join(dir, f), path.join(dir, `${n}.take-${next}.${f.split('.').pop()}`));
  }
  const final = path.join(dir, `${n}.${ext}`);
  fs.writeFileSync(final + '.tmp', buf);
  fs.renameSync(final + '.tmp', final);
  const v = videoState(dataPath, id);
  const marker = path.join(dir, 'done.json');
  const justDone = v.done && !fs.existsSync(marker);
  if (justDone) fs.writeFileSync(marker, JSON.stringify({ at: new Date().toISOString(), title: s.title, total: v.total }));
  // 2.12.2026, Itzik fixed sentence 2 of a finished video: "תבדוק אם זה מקבל אוטומטית אם אני מתקן".
  // A take of a video that was already complete is listed in done.json "redo", so the next build knows what changed.
  else if (fs.existsSync(marker)) {
    try { const m = JSON.parse(fs.readFileSync(marker, 'utf8')); m.redo = (m.redo || []).concat([{ n, at: new Date().toISOString() }]); fs.writeFileSync(marker, JSON.stringify(m)); } catch (e) { /* the take itself is saved; the note is extra */ }
  }
  remindHalf(dataPath, id, s.title, v);
  return { ok: true, n, ext, bytes: buf.length, recorded: v.recorded, total: v.total, done: v.done, justDone, title: s.title };
}

/*
  9.12.2026, Itzik: "ברגע שאני מתחיל להקליט סרטון, אם לא הקלטתי את כולו ... ב 5 דקות שאחרי שסיימתי ויצאתי ממנו,
  אתה צריך לתת לי התראה בוואטסאפ, כדי שאני אקליט אותו שוב". The voice changes from day to day, so a video is
  recorded whole in one sitting. Every take of an unfinished video moves its WhatsApp reminder to 5 minutes from
  now (lib/alarms.js, sent by worker.js every minute); a complete video cancels it.
*/
/*
  9.12.2026, Itzik: "את הסרטון הראשון כבר הקלטתי, אז תן לי אישור בוואטסאפ". When the last sentence of a video comes in,
  a chat record with waPush goes to his own chat folder; wa-bridge.js waPushSweep sends it to his WhatsApp.
*/
function confirmDone(dataPath, title, total) {
  try {
    const dir = path.join(dataPath, 'chat', 'chat');
    const at = new Date(), pad = (n) => String(n).padStart(2, '0');
    const stamp = at.getFullYear() + pad(at.getMonth() + 1) + pad(at.getDate()) + '-' + pad(at.getHours()) + pad(at.getMinutes()) + pad(at.getSeconds());
    fs.mkdirSync(dir, { recursive: true });
    let name = stamp + '-claude-push.json'; for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = stamp + '-claude-push-' + i + '.json';
    const text = '✅ קיבלתי את כל הדיבוב של "' + title + '": ' + total + ' מתוך ' + total + ' משפטים. הוא בדרך לבנייה.';
    fs.writeFileSync(path.join(dir, name), JSON.stringify({ at: at.toISOString(), from: 'claude', text, status: 'done', waPush: true, id: 'dub-' + at.getTime().toString(36) }, null, 1), 'utf8');
  } catch (e) { console.error('dub confirm failed: ' + e.message); }
}


function remindHalf(dataPath, id, title, v) {
  try {
    const A = require('./alarms.js');
    A.cancelDub(dataPath, id);
    // 9.12.2026, Itzik: the confirmation went out while he was still re-recording. Now it waits 3 minutes of quiet,
    // like the reminder: every take moves it, and it goes out once he has stopped.
    if (v.done) {
      const t3 = new Date(Date.now() + 4 * 60e3);
      const q = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t3).map((x) => [x.type, x.value]));
      A.add(dataPath, q.year + '-' + q.month + '-' + q.day + ' ' + q.hour + ':' + q.minute, '✅ קיבלתי את כל הדיבוב של "' + title + '": ' + v.total + ' מתוך ' + v.total + ' משפטים. הוא בדרך לבנייה.', null, { dub: id, plain: true });
      return;
    }
    const t = new Date(Date.now() + 6 * 60e3);
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(t).map((x) => [x.type, x.value]));
    const local = p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute;
    const miss = v.lines.filter((l) => !l.recorded).map((l) => l.n).join(', ');
    A.add(dataPath, local, '🎙️ הדיבוב של "' + title + '" לא הושלם: הוקלטו ' + v.recorded + ' מתוך ' + v.total + ' (חסר: ' + miss + '). כדאי להקליט אותו עכשיו מההתחלה, באותו וייב.', null, { dub: id });
  } catch (e) { console.error('dub remind failed: ' + e.message); }
}

/** One PC queue task when a video is complete. Runs pc-task.js of the repo in dir, with --test: the answer stays in the record. */
function notifyPc(dir, title) {
  // 2.12.2026, Itzik: "start one video and see how it comes out". While data/dub/hold-pc exists, a finished
  // video does not go to the PC queue (cheap PC workers rendered on their own); the main session takes it from done.json.
  if (fs.existsSync(path.join(dir, 'data', 'dub', 'hold-pc'))) { console.log('dub notify held: ' + title); return; }
  const task = `הדיבוב של ${title} הוקלט, להחליף קול ולרנדר`;
  execFile(process.execPath, [path.join(dir, 'pc-task.js'), 'add', '--test', task], { cwd: dir, timeout: 60000 }, (err, stdout, stderr) => {
    if (err) console.error('dub notify failed: ' + (stderr || err.message));
    else console.log('dub notify: ' + String(stdout).trim().split('\n').join(' | '));
  });
}

module.exports = { confirmDone, validId, loadScripts, findScript, videoState, listVideos, takeFile, refFile, saveTake, saveScript, deleteScript, notifyPc, MAX_TAKE, extOf };
