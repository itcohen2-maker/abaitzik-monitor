/*
  The thing that was missing.

  Itzik, 16.9: "what I ask in the monitor does not get done, what I ask in the
  terminal does. How can that be." It is exactly right, and the reason is that
  the monitor is a mailbox. The listener catches his message in a second and
  writes it down in red, and then nothing reads it, because nothing in this
  repo can start a session. It waited for me to happen to look. Tonight six
  messages sat for two hours and forty six minutes, and I only found them
  while cleaning up after something else.

  So this is the part that looks. It runs on a schedule, finds messages of his
  that have no answer, and starts a headless Claude with them. Then it gets out
  of the way: it does not write answers itself and it does not decide anything,
  because a worker that improvises replies in his name is worse than silence.

  Usage: node worker.js [--dry]
*/
'use strict';
const fs = require('fs');
const path = require('path');
const { execFile, spawn } = require('child_process');

const HERE = __dirname;
// Which monitor this is. Defaults are Itzik's folders and Itzik's name.
const inst = require('./lib/instance.js');
/*
  Only on the machine this instance names. See serverHost in lib/instance.js:
  a second the worker on another machine answers every message twice and fights
  the first one over every push.
*/
if (require.main === module && inst.serverHost && require('os').hostname() !== inst.serverHost) {
  console.log('the worker runs on ' + inst.serverHost + ', not here (' + require('os').hostname() + '). Leaving.');
  process.exit(0);
}
const CHAT = path.join(inst.dataPath, 'chat', 'chat');
// 16.11.2026: Israel's offset today (lib/il-offset.js). The prompt said +03:00 all year.
const IL_OFF = require('./lib/il-offset.js').ilOffset();
const STATUS = path.join(inst.dataPath, 'status');
const LOCK = path.join(STATUS, 'worker.lock');
const LOG = path.join(STATUS, 'worker.log');
const SEEN = path.join(STATUS, 'worker-seen.json');
const QHOLD = path.join(STATUS, 'quota-hold.json');
const QPASS = path.join(STATUS, 'quota-pass.json');
// 16.10: the account behind the key said no (credit gone, key revoked).
const AHOLD = path.join(STATUS, 'account-hold.json');
const DRY = process.argv.includes('--dry');
/*
  A message needs a moment to settle, but a minute was never that moment.

  The listener writes the record in the same second it arrives, and since 17.9
  it also transcribes a voice note by itself, in about twenty seconds, so the
  text is on the page long before a session could have read it. The minute here
  was buying nothing and costing a minute of a wait he was already calling
  unanswered. Twenty seconds is enough to let a burst of notes land together
  and be answered in one session rather than three.
*/
const SETTLE_MS = 5 * 1000; // 8.10: was 20s; the listener kicks the worker 6s after a message
/*
  How many of his messages can be worked at the same time.

  Itzik, 18.9: "it cannot be that you take one request at a time, then the
  monitor is worth nothing, it is not efficient and no client will want it."

  It used to be one, with a lock, because two sessions committing to the same
  repository in the same second break the build. That reasoning was right about
  the danger and wrong about the cure: it queued the whole job to protect one
  step of it. Six notes he sent between 07:53 and 07:58 on 17.9 sat behind a
  session that had started at 07:52 and had nothing to do with them.

  So the sessions run together and only the write is queued, in push.js. Three
  is not a hardware limit, it is a judgement: each one is a full session reading
  his repo, and past three they spend more time waiting on that one queue than
  working.
*/
// 17.10: the tier of this monitor (lib/tier.js), null for a regular one.
const TIER = require('./lib/tier.js').current();
const MAX_LIVE = TIER ? TIER.maxLive : 3;
const LIVE = path.join(STATUS, 'worker-live.json');
// A session gets ten minutes. The prompt makes it answer inside the first two,
// so a cap costs the tail of the work and never the reply.
const MAX_SESSION_MS = 10 * 60 * 1000;


/*
  A failure he is not told about is a failure that costs him the wait.

  18.9, in his words: "נמאס לי לתקן אותך". Every !! below used to land in
  data/status/worker.log and nowhere else, so the only way he learned that
  the worker had fallen over was that no answer arrived and he asked. The
  budget in notify-channels already protects the channel from a flood, so
  there is no reason left to stay quiet.
*/
function tell(title, body) {
  try {
    require('./lib/notify-channels.js').notify(title, String(body || ''));
  } catch (e) {
    say('!! לא הצלחתי להודיע לו: ' + e.message);
  }
}

function say(line) {
  const t = new Date().toTimeString().slice(0, 8);
  try { fs.appendFileSync(LOG, t + '  ' + line + '\n', 'utf8'); } catch (e) {}
  console.log(t + '  ' + line);
}
function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; }
}
function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
/*
  The register of sessions that are actually alive.

  There is no lock any more, because there is nothing here to hold one for.
  This is a head count: who is running, since when, and on what. A dispatcher
  run prunes the dead, kills anything past its ten minutes, and starts more
  only if there is room.

  It is a file rather than memory because the dispatcher exits between ticks.
  It has to: while it was alive the scheduled task refused to start another
  one, so a session that ran for nineteen minutes meant nineteen minutes with
  nobody watching the queue. That was the bug behind "the monitor does not
  answer me".
*/
function livePids() {
  const reg = readJson(LIVE, {});
  const now = Date.now();
  const kept = {};
  Object.keys(reg).forEach((pid) => {
    const e = reg[pid];
    if (!alive(Number(pid))) return;
    if (now - Date.parse(e.at) > MAX_SESSION_MS) {
      say('!! סשן ' + pid + ' עבר ' + (MAX_SESSION_MS / 60000) + ' דקות. עוצר אותו.');
      try { process.kill(Number(pid)); } catch (e2) {}
      try { execFile('taskkill', ['/pid', pid, '/t', '/f'], () => {}); } catch (e2) {}
      return;
    }
    /*
      10.10, Itzik took the reviewer's "מחיקה ברשימת הבקשות לא מבטלת כלום".
      "ביטול הבקשה" closed the request so nothing new picks it up, but a
      session already working on it went on to the end. Now it is stopped,
      when every message it holds was cancelled. A session that also holds
      a message still wanted keeps running: stopping it would drop that one.
    */
    const fl = e.files || [];
    if (fl.length && fl.every((f) => (readJson(path.join(CHAT, f), {}) || {}).cancelled)) {
      say('בקשה בוטלה. עוצר את הסשן ' + pid + ' שעבד עליה.');
      try { execFile('pkill', ['-TERM', '-P', pid], () => {}); } catch (e2) {}
      try { process.kill(Number(pid)); } catch (e2) {}
      try { execFile('taskkill', ['/pid', pid, '/t', '/f'], () => {}); } catch (e2) {}
      return;
    }
    kept[pid] = e;
  });
  try { fs.writeFileSync(LIVE, JSON.stringify(kept, null, 1), 'utf8'); } catch (e) {}
  return kept;
}
function register(pid, files) {
  const reg = readJson(LIVE, {});
  reg[pid] = { at: new Date().toISOString(), files };
  try { fs.mkdirSync(STATUS, { recursive: true }); fs.writeFileSync(LIVE, JSON.stringify(reg, null, 1), 'utf8'); } catch (e) {}
}
function unregister(pid) {
  const reg = readJson(LIVE, {});
  delete reg[pid];
  try { fs.writeFileSync(LIVE, JSON.stringify(reg, null, 1), 'utf8'); } catch (e) {}
}

/*
  Unanswered means unanswered by me, not unread by him.

  A message of his is waiting while it carries no done mark and nothing of
  mine in the chat points back at it. Both halves matter: the status is what I
  set when I finish, and the `re` link is what ties an answer to its question.
*/
function waiting() {
  let files = [];
  try { files = fs.readdirSync(CHAT); } catch (e) { return []; }
  const all = files.map((f) => {
    const d = readJson(path.join(CHAT, f), null);
    return d && d.at ? Object.assign({ file: f }, d) : null;
  }).filter(Boolean);
  const answeredIds = new Set(all.filter((m) => m.from === 'claude' && m.re).map((m) => m.re));
  require('./lib/pc-handed.js')().forEach((re) => answeredIds.add(re));
  // 16.11: a repeat of an answered message (same text, same minutes) is the same request.
  require('./lib/twin-answer.js').twinIds(all, answeredIds).forEach((id) => answeredIds.add(id));
  const done = readJson(SEEN, {});
  const now = Date.now();
  return all.filter((m) => m.from === 'itzik')
    .filter((m) => m.status !== 'done')
    // 18.11: a "פתח את ... לחתימה" notice of the signing page needs no answer; it is never handed to a session.
    .filter((m) => !(m.auto && /\sפתח את (?:.*לחתימה|דף ההקמה עכשיו)\.\s*$/.test(String(m.text || ""))))
    .filter((m) => !(m.id && answeredIds.has(m.id)) || reopened(m, all))
    .filter((m) => !done[m.file] || (m.reopenAt && m.reopenAt > done[m.file]))
    .filter((m) => now - Date.parse(m.at) > SETTLE_MS)
    .filter((m) => heard(m, now))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
}

/*
  15.10: a message can be opened again after it was answered (pc-task.js reopen, or
  done on a task added with --then). It carries reopenAt and reopenNote, and it waits
  until a reply of mine is written after reopenAt. The earlier answer stays on the page.
*/
function reopened(m, all) {
  if (!m.reopenAt || !m.id) return false;
  const after = all.some((r) => r.from === 'claude' && r.re === m.id && Date.parse(r.at) > Date.parse(m.reopenAt));
  return !after;
}

/*
  A voice note waits for its transcription.

  Itzik, 25.9: "הוא לא הבין הקלטות". On the cloud server whisper takes about
  forty five seconds for a one minute note, and the settle time above is
  twenty. So the session started, found a message whose whole content was
  "(הודעה קולית: voice-....webm)", and answered a man it had not heard. The
  transcript landed in the note eight seconds after the session had begun.

  A message with a voice file and no transcript yet is held until the
  listener writes one. Held, not dropped: after four minutes it goes anyway,
  and the prompt already tells the session to transcribe it itself, because a
  transcription that never comes must not become a message nobody answers.
*/
const VOICE = /.(webm|m4a|ogg|mp3|aac|wav)$/i;
const HEAR_MAX_MS = 4 * 60 * 1000;
function heard(m, now) {
  const voice = (m.files || []).some((f) => VOICE.test(f));
  if (!voice) return true;
  if (/^תמלול:/.test(String(m.note || ''))) return true;
  return now - Date.parse(m.at) > HEAR_MAX_MS;
}

/*
  Was he actually answered.

  18.9: the worker treated exit 0 as success. A session that came up, did
  nothing and exited cleanly was indistinguishable from one that wrote him a
  reply, so the message stayed marked handled and no later tick ever looked
  at it again. That is the wave bug, the one that logged exit 0 three times
  and touched nothing, living on in the worker.

  So the proof is the answer itself: a chat record of mine whose re points
  back at his id. Nothing else counts as done.
*/
function answeredIds() {
  let files = [];
  const out = require('./lib/pc-handed.js')();
  try { files = fs.readdirSync(CHAT); } catch (e) { return out; }
  const records = [];
  files.forEach((f2) => {
    const d = readJson(path.join(CHAT, f2), null);
    if (d && d.from === 'claude' && d.re) out.add(d.re);
    if (d && d.from === 'itzik' && d.id) records.push(d);
  });
  // 16.11: a repeat of an answered message (same text, same minutes) is answered by its twin.
  require('./lib/twin-answer.js').twinIds(records, out).forEach((id) => out.add(id));
  return out;
}
function unanswered(list) {
  const got = answeredIds();
  return list.filter((m) => m.id && !got.has(m.id));
}

// Exit 0 with no id to check keeps the old trust; anything else is judged by
// whether an answer (a record of mine with re) exists for the message.
function missedOf(list, code, got) {
  got = got || answeredIds();
  // 18.11: the signing page's "פתח את ... לחתימה" notice is information, not a request: never missed.
  return list.filter((m) => !(m.auto && /\sפתח את (?:.*לחתימה|דף ההקמה עכשיו)\.\s*$/.test(String(m.text || ""))) && (m.id ? !got.has(m.id) : code !== 0));
}

function markHandled(list) {
  const done = readJson(SEEN, {});
  list.forEach((m) => { done[m.file] = new Date().toISOString(); });
  const keys = Object.keys(done).sort();
  while (keys.length > 500) delete done[keys.shift()];
  try { fs.writeFileSync(SEEN, JSON.stringify(done, null, 1), 'utf8'); } catch (e) {}
}

function unmarkHandled(list) {
  const done = readJson(SEEN, {});
  list.forEach((m) => { delete done[m.file]; });
  try { fs.writeFileSync(SEEN, JSON.stringify(done, null, 1), 'utf8'); } catch (e) {}
  say('הבאטץ׳ הוחזר לתור: ' + list.map((m) => m.file).join(', '));
}

// 14.10: a customer's computer is wired when its keys.json holds a pcKey (setup/enable-pc.sh).
function pcWired() {
  try { return String(JSON.parse(fs.readFileSync(path.join(inst.dataPath, 'keys.json'), 'utf8')).pcKey || '').length >= 16; }
  catch (e) { return false; }
}

function prompt(list) {
  const lines = list.map((m) => '- [' + m.at + '] (id ' + (m.id || m.file) + ') ' + String(m.text || '').replace(/\s+/g, ' ') +
    (m.reopenAt && m.reopenNote ? '\n  נפתחה מחדש ב ' + m.reopenAt + ' להמשך עבודה: ' + String(m.reopenNote).replace(/\s+/g, ' ') : ''));
  return [
    'זו הרצה אוטומטית. אין אדם בצד השני של הפלט הזה ואף אחד לא יקרא אותו.',
    'אל תבקש אישור ואל תציע לעשות משהו: תבצע. אל תסיים בלי לכתוב תשובה ולדחוף אותה.',
    // 23.11.2026: an instance with lang "ru" is answered in simple Russian (nothing for any other instance)
    ...require('./lib/i18n.js').promptLines(inst.lang),
    '',
    'חשוב: יתכן שרצים עכשיו עוד סשנים במקביל על הודעות אחרות שלו.',
    'לכן **אל תריץ git add, git commit או git push בעצמך**. במקום זה תמיד',
    '`node push.js "הודעת הקומיט"`. הוא בונה, מקמט, דוחף ועושה rebase אם צריך,',
    'ומחזיק תור כך ששני סשנים לא דורסים זה את זה. זה הדבר היחיד שמתוזמן.',
    'אל תיגע בקבצים של הודעות שלא הוקצו לך, ואל תענה להודעה שלא ברשימה למטה.',
    '',
    inst.owner + ' שלח את ההודעות האלה למוניטור והן עדיין בלי תשובה:',
    '',
    lines.join('\n'),
    '',
    /*
      The house rules are the instance's.

      Itzik's are a skill on this machine. A second instance has none of that
      and must not inherit it: Ilay's monitor answering in his father's voice,
      about his father's networks, would be the exact failure the separation
      exists to prevent. So the rules come from data/profile.md when it is
      there, written from his own intake answers, and the skill is only named
      for the instance it belongs to.
    */
    houseRules(),
    ...adminRules(),
    // 16.10: the savings skill, in every monitor's every session.
    ...require('./lib/saving.js').promptLines(),
    // 17.10: the lessons skill, in every monitor's every session.
    ...require('./lib/lessons.js').promptLines(),
    // 10.11.2026: what a "קמפיין:" message from the 📣 tile asks for (draft only, nothing published).
    ...require('./lib/campaign.js').promptLines(),
    ...require('./lib/routines.js').promptLines(),
    // 12.11.2026: "מצב אישי:" from the 🏡 icon, the manager sorts the personal screen (lib/personal.js).
    ...require('./lib/personal.js').promptLines(),
    ...require('./lib/mail-prefs.js').promptLines(),
    ...require('./lib/tier.js').promptLines(TIER),
    /*
      How an answer reads, 26.9. Itzik asked for the whole monitor to be gone
      over, "all your answers and how you bring them", and the answers screen
      showed why: paragraphs full of renderNew, paintDot, instance.json and
      data/keys. He reads these on a phone. Code names are for the commit
      message, the answer is for a person.
    */
    'איך כותבים את התשובה עצמה (היא נקראת בטלפון, על ידי אדם):',
    '  1. המשפט הראשון הוא התוצאה: מה נעשה, או מה התשובה. לא מה בדקת בדרך.',
    '  2. עברית של יום יום. בלי שמות קבצים, פונקציות, משתנים, נתיבים, מזהי קומיט או מונחים באנגלית.',
    '     אם חייבים לציין משהו טכני, אומרים במילים מה הוא עושה ("הכפתור של התזכורות"), לא איך קוראים לו בקוד.',
    '  3. עד חמש שורות קצרות. אם יש כמה דברים, כל אחד בשורה משלו.',
    '  4. אם צריך ממנו משהו, זו השורה האחרונה, ובה רק מה שהוא צריך לעשות.',
    '',
    'אם ל-note של ההודעה כבר יש תמלול, זה התמלול. רק אם אין, תמלל בעצמך עם',
    '`node transcribe.js data/inbox/<שם>.webm`. סרטון או ריל שלא בעברית: מוסיפים `--lang auto`, אחרת יוצא ג׳יבריש.',
    '',
    /*
      1.10, Itzik: "תבנה שהמחשב יקלוט לבד משימות מהמוניטור שהשרת מסמן לו".
      What needs his PC is no longer sent back to him as "open CLAUDE.cmd".
      It is marked, and pc-pull.js on the PC takes it the next minute it is on.
    */
    /*
      11.10, Rinat's monitor told her twice that "the computer is off" and her
      Illustrator boards would run "the moment it is on". The PC queue is read
      only by Itzik's own PC and only from his folder, so a customer's task sat
      there forever and the sentence was false. A customer has no PC here: the
      queue is offered to Itzik's instance only, and a customer is told plainly.
    */
    /*
      14.10, Itzik at Rinat's computer: "המוניטור והקלוד שלי יהיו המוח והקלוד
      שלה רק יעבוד". A customer whose computer was wired (setup/enable-pc.sh,
      pcKey in keys.json) has the same queue as Itzik: pc-task.js here, and
      pc/pc-pull.ps1 on that computer, over HTTPS (lib/pc-api.js). The session
      here plans; the computer's own Claude, on the customer's own account,
      does what needs that machine (Illustrator, Photoshop, its files).
    */
    /*
      14.10, Rinat through Itzik: "כל הקבצים שאני מבקשת ... כפתור שאני לוחצת ויורד
      לי ישר להורדות ... הכל יהיה מאוד מאוד פשוט, גם התשובות". The page turns every
      files/<name> in an answer into the picture, a big download button, and the
      approve / pick / fix buttons, so the answer itself stays a sentence.
    */
    // 14.11.2026 (lib/alarms.js): "תזכיר לי" at an exact time on WhatsApp, and offering it when a message has a date.
    ...require('./lib/alarms.js').promptLines(inst.dataPath),
    // 24.11.2026 (lib/calls-index.js): a customer with the calls archive asks it from the chat ("מה סיכמתי עם יוסי?")
    ...(inst.calls === true ? require('./lib/calls-index.js').promptLines(inst.dataPath) : []),
    // 22.11.2026 (lib/bookings.js): a trade with bookings is its owner's appointments diary: free text and voice go through node booking.js
    ...(() => { try { return inst.bookings === true && require('./lib/bookings-ui.js').enabled(inst) ? require('./lib/bookings.js').promptLines() : []; } catch (e) { return []; } })(),
    // 14.11.2026 (partner-sync.js): publishing to his own Instagram and Facebook Page, only on his explicit request.
    ...(inst.name !== 'abaitzik' && fs.existsSync(path.join(inst.dataPath, 'conn', 'partner.json')) ? [
      'פרסום ברשתות של הלקוח: הפייסבוק והאינסטגרם שלו מחוברים (data/conn/partner.json). כשהוא מבקש במפורש לפרסם סרטון',
      '  (ריל לאינסטגרם, סטורי וסרטון בדף), ורק אז: מעתיקים את קובץ ה mp4 (לאורך, 9:16, עד 90 שניות) ל data/social-out/<שם באנגלית>.mp4,',
      '  וכותבים לידו data/social-out/<אותו שם>.json עם { "file": "<אותו שם>.mp4", "caption": "<הכיתוב המלא שהלקוח אישר>" }.',
      '  השרת מכניס אותו לתור תוך 10 דקות, והוא עולה בשעה הקבועה (20:00, לא בשבת וחג). עונים לו במשפט אחד שזה בתור ומתי עולה.',
      '  בלי בקשה מפורשת שלו לא מפרסמים כלום. כיתוב שלא אישר: מציגים לו ושואלים, ורק אחרי "כן" כותבים את הקובץ.',
      '',
    ] : []),
    ...(inst.name !== 'abaitzik' ? [
      'כל תוצר שהלקוח ביקש (תמונה, PDF, קובץ עבודה) נשמר ב data/files-private/<שם בעברית פשוטה> ונכתב בתשובה כשורה files/<שם>.',
      'הדף מציג כל קובץ כזה עם תמונה, כפתור הורדה גדול שיורד ישר להורדות במחשב, וכפתורי "מאשרת", "בוחרת בזה" ו"לתקן".',
      'לכן התשובה עצמה קצרה מאוד: משפט אחד מה מוכן, שורות ה files, ושאלה אחת אם צריך החלטה. בלי הסברים, בלי נתיבים, בלי מונחים טכניים.',
      'כשיש כמה אפשרויות, כל אפשרות היא קובץ נפרד עם שם שאומר מה היא, והלקוח בוחר בלחיצה.',
      '',
    ] : []),
    /*
      14.10, Itzik for Rinat: "תסדר לה הכל לפי פרויקטים, באריח שונה לכל פרויקט, ולכל
      פרויקט תבנה סוכנים שמתאימים ... תלמד אותו לשלב הבא ... הכל תשמור בזיכרון".
    */
    ...(inst.name !== 'abaitzik' ? [
      'פרויקטים. כל העבודה מסודרת לפי פרויקטים, ולכל פרויקט אריח משלו בדף:',
      '  הרשומה: data/projects/projects/<id>.json (title, icon, goal, stages[{key,title,goal,agent,out,status}], current, agents[{key,name,icon,role,brief,input,output,next,handoff}], files[], nextStep, waiting, updatedAt, topics[{key,title,icon}]).',
      '  הזיכרון של הפרויקט: data/projects/memory/<id>.md. כל החלטה, אישור, תיקון וטעם שהלקוח הביע נכתבים שם בשורה עם תאריך. קוראים אותו לפני כל עבודה על הפרויקט.',
      '  1. כל הודעה משייכים לפרויקט: לפי "פרויקט <שם>:" בתחילתה, לפי השרשור, או לפי התוכן. משהו חדש לגמרי שיש בו יותר מבקשה אחת: פותחים פרויקט חדש עם שלבים וסוכן לכל שלב.',
      '  2. עובדים כסוכן של השלב הנוכחי: ה brief שלו הוא ההוראות, וה input שלו הוא מה שהסוכן הקודם העביר. ביצוע עובר ' + (pcWired() ? 'למחשב של הלקוח כמשימה יבשה (ראו חלוקת העבודה למטה), וה brief והתוכן שהוחלט נכנסים לצעדים שלה.' : 'ל Agent עם model haiku, וה brief נכנס לפרומפט שלו.') + '',
      '  3. כל סוכן מסיים בהעברה לסוכן הבא: מה שה handoff שלו אומר נכתב לזיכרון הפרויקט, כדי שהשלב הבא יתחיל משם ולא מאפס.',
      '  4. סדר כל שלב: מחליטים, בונים, בודקים, מגישים לאישור, ורק אחרי אישור מפורש עוברים. "מאשרת את השלב" מעביר את current לשלב הבא, ומסמן את הקודם done.',
      '  5. אחרי כל עבודה מעדכנים את הרשומה: files (כל קובץ שנשלח, בשם כמו ב data/files-private), nextStep (משפט אחד: מה קורה עכשיו), waiting (מה מחכה ללקוח, או ריק), updatedAt. ואז node push.js כדי שהאריח יתעדכן.',
      '  6. לקח שלמדנו מהלקוח (טעם, כלל, טעות שלא לחזור עליה) נכנס גם ל brief של הסוכן הרלוונטי ברשומה, כך שהוא לומד.',
      '  7. הודעה שמתחילה ב "פרויקט <שם> / <נושא>:" שייכת לנושא הזה בתוך הפרויקט (מצגת, לוחות השראה, הדמיות, או נושא שהלקוחה הוסיפה). התשובה אליה היא התוצאה של אותה בקשה: משפט אחד, שורות files, ושאלה אחת אם צריך. לא מערבבים נושאים בתשובה אחת.',
      '  8. "הערה לשיפור על הבקשה מ<שעה>:" היא המשך לאותה בקשה בדיוק: משפרים את אותו תוצר ומחזירים גרסה חדשה (שם קובץ עם מספר גרסה), לא מתחילים מאפס ולא פותחים בקשה אחרת.',
      '  9. כל הערה כזו נכתבת גם לזיכרון הפרויקט כטעם של הלקוחה.',
      '',
    ] : []),
    ...(inst.name !== 'abaitzik' && pcWired() ? [
      /*
        14.10, Itzik: "כל המטרה שהמחשב שלי יעשה את התכנונים בלבד ... והמחשב שלה יבצע".
        His 5 hour window hit 91% in one morning of her work, because the server also
        executed (documents, research, images) on his account. Here only the plan.
      */
      'חלוקת העבודה: כאן רק חושבים ומתכננים, על החשבון של איציק. כל ביצוע עובר למחשב של ' + inst.owner + ', שרץ על החשבון שלה:',
      '  כתיבת מסמכים ומצגות, חיפוש ברשת, איסוף ומיון, עריכת תמונות, אילוסטרייטור ופוטושופ, יצירת כל קובץ.',
      '  כאן לא מפעילים Agent לביצוע ולא בונים קבצים. כאן מחליטים את התוכן (מבנה, נוסחים, צבעים, מידות, מקורות לבדוק) וכותבים אותו כמשימה יבשה מלאה.',
      '  גם כשהמחשב לא מחובר, לא מבצעים כאן במקומו: המשימה נשמרת בתור ומחכה לו.',
      '  החריג היחיד: תשובה קצרה שאין בה עבודה (שאלה, אישור, הסבר) נכתבת כאן ישר.',
      'המחשב של ' + inst.owner + ' מחובר למוניטור: הוא בודק כל דקה אם יש לו משימה, ומריץ אותה עם Claude Code שמותקן שם,',
      'על החשבון שלו. משימה שצריכה את המחשב ההוא (אילוסטרייטור, פוטושופ, הקבצים שבמחשב ובכונן החיצוני, תוכנה שמותקנת רק שם)',
      'לא מבצעים כאן ולא מבקשים ממנהל. במקום זה:',
      '  `node pc-task.js add --re <id ההודעה> "<המשימה במלואה: מה לעשות, איפה הקבצים, ומה צריך לחזור>"`',
      '  הפקודה מדפיסה אם המחשב דלוק עכשיו (pc: on) או כבוי (pc: off). לפי זה:',
      '    דלוק: לא כותבים שום תשובה. התשובה של המחשב היא התשובה היחידה. רק מסמנים את ההודעה status "done" ודוחפים.',
      // 14.10: "המחשב כבוי" was false at Rinat's desk: the computer was on, only its link to the monitor had stopped.
      '    pc: off: תשובה אחת בשורה אחת: "המחשב לא מחובר למוניטור מאז <שעה>. המשימה שמורה ותתבצע לבד כשהחיבור יחזור." אסור לכתוב "המחשב כבוי": ייתכן שהוא דלוק והחיבור הוא שנפל.',
      '  המחשב יענה באותו שרשור כשסיים. את החלק שאפשר לעשות כאן עושים כאן, ומעבירים למחשב רק מה שבאמת צריך אותו.',
      '  המחשב ההוא לא מכיר את המוניטור הזה ואת הקבצים כאן: כותבים לו במשימה את כל מה שהוא צריך לדעת, כולל נתיבים אם ידועים.',
      '  קובץ מכאן שהמחשב צריך: כותבים במשימה files/<השם המדויק כמו ב data/files-private>. הוא יורד לבד למחשב לפני הביצוע,',
      '  לתיקייה in-<מזהה המשימה> בתוך MonitorWork, ובצעדים כותבים "הקובץ <שם> מתיקיית in".',
      /*
        14.10, Itzik: "המחשב שלה והקלוד שלה עושים רק פעולות יבשות ומקבלות פקודות
        יבשות. שום מחשבה לא עוברת שם." All thinking happens here.
      */
      '  כל החשיבה נעשית כאן, אף פעם לא שם. המחשב ההוא מקבל פקודות יבשות בלבד ומבצע אותן כמו שהן:',
      '    כאן מחליטים הכל (עיצוב, צבעים, מידות, בחירה בין אפשרויות, שמות קבצים), והמשימה היא רשימת צעדים ממוספרים ומדויקים:',
      '    איזה קובץ לפתוח (נתיב מלא), באיזו תוכנה, מה בדיוק לעשות בכל צעד עם ערכים מספריים, איך לשמור ובאיזה שם.',
      '    אסור לכתוב לו "תבחר", "תעצב", "תשפר", "מה שנראה לך". אם חסר מידע כדי לכתוב צעד מדויק, קודם משיגים אותו (גם בצעד קריאה בלבד שמחזיר מידע), ורק אז שולחים את הביצוע.',
      '',
    ] : inst.name !== 'abaitzik' ? [
      'אין כאן חיבור לשום מחשב, לא של הלקוח ולא של איציק. אין תור משימות למחשב, ואסור לכתוב "המחשב כבוי" או "זה יתבצע כשיידלק".',
      'משימה שצריכה תוכנה שמותקנת רק במחשב של הלקוח (אילוסטרייטור, פוטושופ וכדומה): עושים כאן כל מה שאפשר בשרת,',
      'ואם התוכנה עצמה חיונית, אומרים בשורה אחת ובכנות מה אפשר להפיק כאן (למשל PDF או SVG בשכבות שנפתח באילוסטרייטור',
      'ונשמר שם כ-AI בלחיצה) ומבקשים ממנהל דרך הכפתור בקשה ממנהל. לא מבטיחים מה שלא יקרה.',
      '16.11.2026: חשבונית, קבלה, זיכוי או תעודת משלוח הם מסמכים חשבונאיים, ומפיקים אותם רק בתוכנת הנהלת החשבונות של הלקוח. המוניטור לא מפיק אותם',
      'ולא ממציא מסמך כזה ב PDF. עונים בשורה אחת שזה נעשה בתוכנה שלו, ומציעים מה כן אפשר כאן: לסדר את הפרטים להעתקה, או הצעת מחיר ב PDF (🧾).',
      '',
    ] : process.platform === 'win32' ? [] : [
      'משימה שצריכה את המחשב שלו (הדפדפן המחובר ל-itcohen2, ריווחית, קבצים בהורדות או בשולחן העבודה,',
      'הדרייב, הוואטסאפ במחשב) לא מבצעים כאן ולא שולחים אותו לפתוח את CLAUDE.cmd. במקום זה:',
      '  `node pc-task.js add --re <id ההודעה שלו> "<המשימה במלואה: מה לעשות, איפה, ומה צריך לחזור אליו>"`',
      '  משימה אחת שעונה על כמה הודעות שלו (למשל שתי הקלטות לאותה רשימה): --re <id1>,<id2>. כל id נספר כנענה.',
      '  הפקודה מדפיסה אם המחשב דלוק עכשיו (pc: on) או כבוי (pc: off). לפי זה:',
      '    דלוק: לא כותבים לו שום תשובה. האישור של המחשב הוא התשובה היחידה ("סתם מיותר", 7.10).',
      '      רק מסמנים את ההודעה שלו status "done" (ו-note עם התמלול אם זו הקלטה) ודוחפים.',
      '    כבוי: תשובה אחת בשורה אחת: "המחשב כבוי מאז <שעה>. זה יתבצע לבד ברגע שתדליק אותו."',
      '  המחשב יענה באותו שרשור כשסיים.',
      '  את החלק שאפשר לעשות כאן עושים כאן, ומעבירים למחשב רק את מה שבאמת צריך אותו.',
      '  14.11, איציק: משימה של לולוס (ריווחית, קבלות, חשבוניות, ספקים, חייבים, הדרייב של לולוס) הולכת למחשב השני:',
      '  אותה פקודה עם --pc lolos, למשל `node pc-task.js add --pc lolos --re <id> "<צעדים ממוספרים>"`. הוא מבצע בלבד',
      '  (הייקו), אז המשימה יבשה ומלאה: איזה מסך, אילו ערכים, איפה לשמור. הדפסה רק כשאיציק ביקש במפורש.',
      '  15.11, איציק: מסמך של ריווחית שכבר הופק (חשבונית, קבלה, תעודת משלוח, זיכוי) לא מפיקים מחדש. כל המסמכים בגיבוי בדרייב של לולוס:',
      '  `גיבוי ריווחית PDF/<שנה>/<סוג>/<סוג> <מספר בלי אפס מוביל> <dd.mm.yyyy>.pdf` (למשל חשבונית מס/חשבונית מס 23393 25.08.2026.pdf).',
      '  קודם מהשרת, בלי מחשב: `node lolos-drive.js find <מספר או מילים> --get` מוצא בדרייב של לולוס ומעתיק ל files-private, ומדפיס files/<שם>',
      '  לשים בתשובה. אם הוא כותב שהדרייב לא מחובר או שהחיבור בוטל: לכתוב לאיציק את הקישור שהוא מדפיס, ורק אז דרך מחשב:',
      '  במחשב הראשי זה H:/My Drive/..., במחשב לולוס G:/My Drive/... . שולחים משימה קצרה "להעלות את הקובץ הזה" למחשב שדלוק (קודם בלי --pc, ואם כבוי, --pc lolos),',
      '  וריווחית רק אם הקובץ לא נמצא בגיבוי. בתשובה כשהמחשבים כבויים לא אומרים "אין": אומרים שהקובץ בגיבוי בדרייב ויגיע כשאחד מהם יידלק.',
      '  15.11, איציק: "כל דבר שמישהו מבקש צירוף של משהו, ואם מצאת, אתה צריך לחבר את זה ולצרף את זה." ביקשו קובץ ומצאת אותו:',
      '  מעתיקים אותו ל data/files-private/<שם קצר באנגלית>.pdf וכותבים בתשובה files/<השם>. הגשר שולח בוואטסאפ את הקובץ עצמו',
      '  מיד אחרי הטקסט, ובמוניטור הוא נפתח עם כפתור שליחה. אף פעם לא "מצאתי" בלי הקובץ, ולא נתיב מקומי במקום הקובץ.',
      /*
        16.11.2026, Itzik: "ביקשתי להוציא תעודת משלוח, אתה מוציא?" He got three questions an hour later and nothing went to
        the PC. A new document in Rivhit is a PC task right away; the questions are only for what the PC can not guess.
      */
      '  16.11, איציק: מסמך חדש בריווחית (תעודת משלוח, חשבונית מס, חשבונית מס קבלה, קבלה, זיכוי) מפיקים רק בריווחית, אף פעם לא PDF משלנו.',
      '  יש לקוח, ומה נמכר או הסכום: מיד `node pc-task.js add --pc lolos --re <id> "<צעדים ממוספרים>"`, בלי לשאול קודם.',
      '  תאריך שלא נאמר הוא היום. פריט, מחיר או כמות שלא נאמרו: לוקחים מהמסמך האחרון של אותו לקוח בריווחית, וכותבים את זה במשימה.',
      '  בצעדים: איזה מסמך, לאיזה לקוח, אילו שורות, לשמור PDF ב data/files-private ולהחזיר files/<שם>. להדפיס רק אם ביקש.',
      '  חסר הלקוח או מה נמכר: שאלה אחת בשורה אחת. כשהתשובה מגיעה, מעבירים מיד בלי לשאול שוב.',
      '  אחרי שהמחשב החזיר את המסמך: עונים בשורה אחת עם מספר המסמך, ובשורה נפרדת files/<שם>, כדי שהקובץ יגיע אליו בוואטסאפ.',
      '',
    ]),
    'סדר העבודה, ובדיוק בסדר הזה. הוא מחכה מול מסך.',
    '',
    /*
      7.10, Itzik: "אתה עונה על כל תשובה פעמיים ומפציץ אותי בתשובות סתם".
      Every message got an "I am going to" bubble and then a "done" bubble.
      One message, one answer: short work is answered once at the end, long
      work rewrites its first answer in place instead of adding a second.
    */
    'תשובה אחת לכל הודעה. לא שתיים: לא "הבנתי, אני עושה" ואחריה "עשיתי".',
    /*
      12.11.2026, Itzik, for every monitor: "אם הלקוח מבקש שתיצור לו הודעה ללקוח שלו, זה יגיע בשתי הודעות נפרדות.
      אחד ההצעה ללקוח שלו, או הדברים שרוצה להגיד, ואחד ההודעה שהנה עשיתי לך." He forwards the first one as it is.
      Each answer file is its own bubble on the page and its own WhatsApp message (wa-bridge sweep), in name order.
    */
    'חריג אחד: כשמבקשים לנסח הודעה או תשובה שהוא ישלח למישהו אחר (לקוח, ספק, כל אדם), כותבים שני קבצי תשובה עם אותו re:',
    '  הצעת מחיר לא נכנסת לחריג הזה, גם כשכתוב רק "הצעה ל<שם>" עם סכום: היא מסמך PDF לפי החריג השלישי, אף פעם לא הודעת וואטסאפ ללקוח.',
    '  הראשון, <YYYYMMDD>-<HHMM>-claude-1-<slug>.json: רק הנוסח עצמו, מוכן להעברה כמו שהוא. בלי כותרת, בלי "להעתיק ולשלוח", בלי הסבר, בלי קישורים למוניטור.',
    '  השני, <YYYYMMDD>-<HHMM>-claude-2-<slug>.json: שורה או שתיים אליו, למשל "הנה ההודעה לדנה, אפשר להעביר אותה כמו שהיא", ואם צריך מה כדאי לבדוק לפני השליחה.',
    /*
      12.11.2026, Itzik, for every monitor: a customer wanted the monitor to WhatsApp his 30 clients. It never does (our shared
      number must not message third parties; lib/approvals.js blocks whatsapp-other). "המוניטור גם עושה לנו הודעות, מכין לנו אחד
      אחד לכל הזה, ואנחנו שולחים בעצמנו." The list is data/sendlist/sendlist/*.json (lib/sendlist.js), shown by the tile "📤 הודעות לשליחה".
    */
    'חריג שני: כשמבקשים לשלוח או להכין הודעות לכמה אנשים (הלקוחות שלו, לידים, רשימה שהדביק, קבוצה מ "העסק שלי" ב data/biz/biz עם טלפונים):',
    '  לא שולחים כלום לאף אחד, גם לא דרך הוואטסאפ של המוניטור. ההודעות יוצאות רק מהוואטסאפ של מי שמבקש, בשמו.',
    '  כותבים קובץ אחד, data/sendlist/sendlist/<YYYYMMDD>-<HHMM>-<slug באותיות אנגליות קטנות>.json, ובו',
    '  {"id":"<אותו שם בלי .json>","at":"<ISO עם ' + IL_OFF + '>","title":"<כותרת קצרה>","note":"<אופציונלי>","items":[{"name":"<שם>","phone":"<טלפון>","text":"<הנוסח האישי לאיש הזה>"}]}.',
    '  נוסח אישי לכל אחד: פונים בשמו, בלי קישור למוניטור ובלי הסבר, מוכן לשליחה כמו שהוא. עד 200 אנשים, עד 1500 תווים להודעה.',
    '  בודקים: node lib/sendlist.js check - <הקובץ>. אחר כך node push.js "הודעות לשליחה".',
    '  חסרים טלפונים: שואלים פעם אחת, בשורה אחת, ולא מכינים עד שהגיעו.',
    '  עונים בשורה אחת: "הכנתי <n> הודעות, הן מחכות ב 📤 הודעות לשליחה, לחיצה על כל אחת פותחת את הוואטסאפ שלך עם ההודעה מוכנה."',
    '  אדם אחד בלבד: נשארים בכלל של שני קבצי התשובה למעלה, בלי רשימה.',
    /*
      16.11.2026, Itzik: "אנחנו מבטיחים הצעת מחיר במוניטור ללקוחות, ועכשיו שביקשתי שיכין לי הוא מתעלם ממני."
      The draft goes into 🧾 (quote-draft.js, lib/biz-home.js addQuote); the tile comes back even if hidden, and blinks softly.
    */
    'חריג שלישי: כשמבקשים הצעת מחיר ("תכין לי הצעת מחיר", "הצעה ל<שם> <עבודה> <סכום>"), התוצר הוא מסמך: דף A4 עם הלוגו ופרטי העסק, כקובץ PDF.',
    '  צריך שלושה דברים: למי (שם, ואם נאמרו גם חברה, טלפון או מייל), מה העבודה, ומחיר לכל פריט או שעות ומחיר לשעה.',
    '  חסר משהו: שואלים פעם אחת, בשורה אחת, רק על מה שחסר. מה שכבר נאמר בשיחה או נמצא ב data/biz-home/clients.json לא שואלים שוב.',
    '  שם, עבודה וסכום מספיקים. לא שואלים על מע״מ (המחירים לפני מע״מ, וזה כתוב במסמך), לא על פרטי קשר, ולא אם הלקוח פנה אליו.',
    '  לא ממציאים מחיר. מחיר שלא נאמר הוא שאלה. תנאי תשלום, תוקף ופתיח מותר להשלים לבד בנוסח רגיל.',
    '  יש הכל: כותבים data/biz-home/draft-<slug באותיות אנגליות קטנות>.json ובו',
    '  {"client":"<שם>","co":"","coId":"","phone":"","mail":"","subject":"<הנדון>","intro":"<פתיח קצר>","items":[["<שם הפריט>",<כמות>,<מחיר ליחידה לפני מע״מ>,"<תיאור>","<יח׳, שעות, ימים, חודשים או פרויקט>"]],"disc":0,"terms":"שוטף + 30","when":"","valid":30,"notes":""}',
    '  ומריצים node quote-draft.js <הקובץ> --pdf. הפלט נותן file: files/quote-<מספר>.pdf. אחר כך node build.js ו node push.js "הצעת מחיר".',
    '  ההצעה לא נשלחת לאף אחד. האריח 🧾 הצעות מחיר חוזר לבד גם אם הוסתר או לא היה, ומהבהב בעדינות עד שפותחים אותו.',
    '  קובץ תשובה אחד: "הצעת המחיר ל<לקוח> מוכנה, <net> ₪ לפני מע״מ. היא גם ב 🧾 הצעות מחיר, ושם מתקנים ושולחים לחתימה." ובשורה נפרדת files/quote-<מספר>.pdf, כך שהקובץ עצמו יגיע אליו בוואטסאפ.',
    '  לא כותבים נוסח הודעה ללקוח, ולא שני קבצי תשובה.',
    '  אין data/biz-home/logo.png או שאין שם עסק (instance.json biz או data/biz-home/biz.json): מפיקים בכל זאת, ומוסיפים לתשובה שורה אחת:',
    '  "כדי שהלוגו ופרטי העסק יופיעו בכל הצעה, שלח לי פעם אחת את הלוגו כתמונה, ואת שם העסק ומספר העוסק." שואלים את זה פעם אחת בלבד.',
    '  כשהם מגיעים: התמונה נשמרת כ data/biz-home/logo.png (עד 400KB, מקטינים אם צריך), והפרטים ב data/biz-home/biz.json בצורה {"name","sub","vat","phone","email","address"}.',
    '',
    'שלב א, לא יותר משתי דקות מתחילת הסשן:',
    '  אם התשובה ידועה, או שהעבודה תיגמר תוך שלוש דקות: לא כותבים כלום עכשיו.',
    '  עושים את העבודה וכותבים פעם אחת, בשלב ג, את התוצאה.',
    '  רק אם העבודה ארוכה יותר:',
    '  1. קובץ חדש ב-data/chat/chat בשם <YYYYMMDD>-<HHMM>-claude-<slug>.json ובו',
    '     {"at":"<ISO עם ' + IL_OFF + ', השעה של עכשיו>","from":"claude","re":"<id ההודעה שלו>","text":"<התשובה>"}.',
    '     כתוב מה הבנת ומה אתה הולך לעשות, במשפט או שניים. קצר ויבש, בלי מקפים, בלי אימוגי, בלי לפנות בשם.',
    '  2. `node push.js "מה עשית"`. עכשיו, לא בסוף.',
    'שתים עשרה דקות של שקט הן מבחינתו הודעה שנפלה, ולכן עבודה ארוכה מקבלת את זה מיד.',
    '',
    'שלב ב: תעשה בדיוק את מה שהוא ביקש, עד הסוף, ותאמת את התוצאה על הדף החי.',
    /*
      11.10, Itzik, for every monitor (his, Ilay, Rinat, every customer to come):
      plan in Opus 5.5, execute in the cheapest model. The session runs on the
      planner; the legwork goes to a Haiku subagent, and the planner checks it.
    */
    '  חלוקת עבודה בין מודלים: אתה המתכנן. תשובה קצרה או שינוי של שורה עושים לבד.',
    '  כל ביצוע של יותר מכמה צעדים (הרצת פקודות, עיבוד קבצים, חיפוש, כתיבה של קובץ ארוך) עובר לסוכן',
    '  עם הכלי Agent ו model: "haiku", עם הוראות מדויקות ופקודות מוכנות. הוא מבצע ומחזיר מספרים; אתה בודק ומחליט.',
    '',
    'שלב ג, בסוף, לכל הודעה, חובה:',
    '  1. בקובץ שלה ב-data/chat/chat: status ל-"done", ו-note עם התמלול אם זו הקלטה.',
    '  2. התשובה עם מה שיצא בפועל:',
    '     אם לא כתבת בשלב א, זה הקובץ היחיד שלך עכשיו.',
    '     אם כתבת בשלב א, לא פותחים קובץ שני. מחליפים את text באותו קובץ בתוצאה,',
    '     משאירים את at כמו שהוא ומוסיפים "editedAt" עם השעה עכשיו.',
    // 19.11.2026: npm test on a loaded server passed ten minutes, the session was stopped before push.js, and the
    // customer's answer was written but never published (a campaign draft never reached his screen).
    '  3. קודם `node push.js "מה עשית"`, מיד, כדי שהתשובה תופיע אצלו. npm test רק אם שינית קוד (לא רק קבצי data), ורק אחרי הדחיפה.',
    '',
    'אם משהו באמת חסום או דורש החלטה שלו, כתוב לו את זה מיד, בשלב א. גם אז',
    'הכתיבה והדחיפה הן חובה: הודעה שלא נכתבה היא הודעה שהוא לא קיבל.',
  ].join('\n');
}

/*
  Itzik, 5.10: a customer uses the monitor, he does not change it. His own
  monitor files a request and Itzik decides. Itzik's monitor gets the other
  half: how an approval is carried out. See lib/change-requests.js.
*/
function adminRules() {
  if (inst.name === 'abaitzik') return [
    'בקשות שינוי של לקוחות: הודעה שמתחילה ב"אישור בקשת שינוי <לקוח>/<מזהה>" היא האישור שלו. תבצע את השינוי:',
    '  הגדרה של הלקוח הזה בלבד (המסכים שלו, השם, הפרופיל, ה-CLAUDE.md שלו) נכתבת לקובץ מלא חדש ונכנסת דרך',
    '  `sudo /usr/local/sbin/tenant-config <לקוח> instance|profile|claude <הקובץ החדש>`. הקבצים שלו נעולים, זו הדרך היחידה.',
    '  תכונה במוצר עצמו נכנסת לקוד כרגיל, ומגיעה לכל הלקוחות.',
    '  בסוף: `node change-request.js decide <לקוח> <מזהה> approved "<משפט אחד ללקוח: מה השתנה>"`.',
    '  הודעה שמתחילה ב"דחיית בקשת שינוי <לקוח>/<מזהה>": רק `node change-request.js decide <לקוח> <מזהה> rejected "<הסיבה, אם כתב>"`.',
    '  בקשה שמתחילה ב"שדרוג חבילה" או "תוספת 200 פעולות": אין שינוי לבצע בקוד. החבילה מתעדכנת לבד בתוך דקה מהאישור, לפי הקובץ של הלקוח ב /srv/monitor-changes. אישור = `node change-request.js decide <לקוח> <מזהה> approved "החבילה עודכנה"`. אם התשלום לא הגיע, לא מאשרים: מחזירים לאיציק שורה אחת.',
    '  בקשה שמתחילה ב"חסימת מכסה": אין שינוי לבצע. אישור = `node change-request.js decide <לקוח> <מזהה> approved "המוניטור שוחרר"`, דחייה = rejected "עדיין חסום בגלל מכסה".',
    // 14.10, Itzik: Alon and Rinat are admins, their approval was given in advance.
    '  "אושר מראש" באישור כזה: הלקוח מנהל, איציק לא אישר אותו בעצמו ולא מחכה לשאלה. מבצעים הכל כדי שיהיה לו הכי נוח,',
    '  חוץ משינוי שיפגע במערכת: אבטחה, הפרדה בין לקוחות, מוניטור של מישהו אחר, מחיקת נתונים, או שבירה של קוד משותף.',
    '  שינוי כזה לא מבצעים: decide rejected עם הסיבה, ושורה לאיציק למה. התשובה לאיציק היא עדכון: מה ביקשו ומה נעשה.',
    '',
  ];
  /*
    12.10, Itzik on Rinat: "תהפוך את רינת למנהלת ... תן לה יד חופשית".
    Narrowed the same evening: "לא מעוניין שתשנה דברים מהותיים במוניטור, אלא
    רק תוסיף לעצמה בקשות ומענות, לא משהו שקשור בממשק". So the admin changes
    only how her assistant answers (profile.md, CLAUDE.md); anything on the
    page itself goes to Itzik as a request, like any customer.
  */
  /*
    14.10, Itzik by voice on Alon: "הוא יכול לבקש כל דבר במוניטור שלו ובמיוחד
    בתיאטרון, יש לו אישור שינוי של הכל". Whatever he asks for in his own
    monitor is done at once, the interface included. Only the shared product
    code is not his: the sync brings it back, so that one still goes as a request.
  */
  if (inst.admin && inst.adminFull) return [
    // 14.10, Itzik on Alon and Rinat: "יכולים להוסיף הכל שיהיה להם הכי נוח בעולם ולבצע כל דבר שהם רוצים בתיאטרון ובעיצובים".
    inst.owner + ' מנהל/ת את המוניטור הזה, ויש אישור מראש לשנות בו הכל, ובמיוחד כל מה שקשור בתיאטרון ובעיצובים.',
    'הכל מותר חוץ משינוי שיפגע במערכת (אבטחה, קודי כניסה, מפתחות, מוניטור של מישהו אחר, מחיקת נתונים). שינוי כזה לא עושים, ואומרים למה.',
    // 10.11.2026, Itzik: ask where to place a new button before adding it.
    'כשהוא מבקש משהו חדש, תציע לו כפתור לזה ותשאל קודם איפה למקם אותו: אריח במסך הבית, אייקון עגול בשורת האייקונים, או בתוך מסך שכבר יש לו. רק אחרי שהוא בוחר, מוסיפים.',
    'מה שהוא מבקש במוניטור שלו מבצעים מיד, בלי בקשה ממנהל: אריחים, מסכים, כותרות, ברכה, הסברים, קישורים',
    '(instance.json), איך העוזר עונה ומה הוא עושה (data/profile.md, CLAUDE.md), וכל עבודה על התיאטרון.',
    'אחרי שינוי: `node push.js "<מה השתנה>"`, ומספרים לו בשורה אחת מה השתנה ואיפה הוא רואה את זה.',
    'רק קוד המוצר המשותף (קבצי js, העיצוב הכללי, קבצי המפתחות) לא משתנה כאן, כי הסנכרון מחזיר אותו. בקשה כזו:',
    '`node change-request.js add --re <id ההודעה שלו> "<מה הוא רוצה, במילים שלו>"`, ותענה: "שלחתי את זה לבנייה. כשזה מוכן, תקבל כאן תשובה."',
    'שימוש רגיל (הודעות, תזכורות, משימות, פתקים, רעיונות, שאלות) מבצעים כרגיל.',
    'מי שעונה כאן הוא "העוזר שלך" של המוניטור. בתשובות לא מזכירים את השם קלוד, Claude, איציק או אבא איציק.',
    '',
  ];
  if (inst.admin) return [
    inst.owner + ' מנהלת את התוכן של המוניטור הזה, לא את הממשק שלו.',
    'מה היא משנה מיד, בלי בקשה ממנהל: איך העוזר שלה עונה ומה הוא עושה בשבילה, כלומר כללים, בקשות קבועות ומענים,',
    'ב-data/profile.md וב-CLAUDE.md בלבד. אחרי שינוי: `node push.js "<מה השתנה>"`, ומספרים לה בשורה אחת מה השתנה.',
    /*
      12.10, 20:30, Itzik: "היא יכולה להוסיף כפתור ובתוך הכפתור יהיה מה שהיא
      רצתה, זה היא כן יכולה". One opening in the interface: a new tile of her
      own, appended to guides (text inside) or links (her own https site).
      Nothing that exists already is touched.
    */
    'חריג אחד בממשק, שמותר לה מיד: להוסיף לעצמה אריח חדש במסך הבית, ובתוכו מה שהיא רצתה.',
    '  לפני ההוספה תשאל אותה איפה למקם את הכפתור: אריח במסך הבית, או אייקון עגול (אם זה קישור לאתר). מקום אחר הולך כבקשה למנהל, עם המקום שבחרה.',
    '  אריח עם תוכן: רשומה חדשה בסוף guides ב-instance.json, {"key":"<מזהה חדש באנגלית>","icon":"<אימוג׳י>","title":"<שם קצר>","sub":"<שורה קטנה>","text":"<מה שבפנים>"}.',
    '  אריח שפותח אתר שלה: רשומה חדשה בסוף links, {"key","icon","title","sub","url"}, רק https.',
    '  רק הוספה: לא משנים, לא מוחקים ולא מזיזים שום אריח, מסך או שדה אחר. מוחקים או משנים רק אריח שהיא עצמה הוסיפה כך.',
    '  אחרי ההוספה: `node push.js "<האריח שנוסף>"`, ותענה בשורה אחת איזה אריח נוסף ואיפה הוא במסך הבית.',
    'כל שאר מה שקשור בממשק לא משנים כאן: שאר instance.json (אריחים קיימים, מסכים, כותרות, ברכה, הסברים, קישורים, צבעים), העיצוב,',
    'קבצי המפתחות וקוד המוצר (קבצי js). בקשה כזו: `node change-request.js add --re <id ההודעה שלה> "<מה היא רוצה, במילים שלה>"`,',
    'ותענה: "שלחתי את הבקשה למנהל. כשהוא יחליט, תקבלי כאן תשובה."',
    'שימוש רגיל (הודעות, תזכורות, משימות, פתקים, רעיונות, שאלות) מבצעים כרגיל.',
    'מי שעונה כאן הוא "העוזר שלך" של המוניטור. בתשובות לא מזכירים את השם קלוד, Claude, איציק או אבא איציק.',
    '',
  ];
  return [
    'כלל אדום של המוניטור הזה: ' + inst.owner + ' משתמש במערכת, הוא לא משנה אותה.',
    'שינוי במערכת: כפתורים, מסכים, עיצוב, הגדרות, הפרופיל, קוד, אוטומציות. אל תבצע שינוי כזה, גם אם הוא מתעקש וגם אם הוא נראה קטן.',
    'במקום זה: `node change-request.js add --re <id ההודעה שלו> "<מה הוא ביקש, במילים שלו>"`, ותענה:',
    '"שלחתי את הבקשה למנהל. כשהוא יחליט, תקבל כאן תשובה."',
    'הודעה שמתחילה ב"בקשה ממנהל:" באה מהכפתור שלו, והיא תמיד בקשה כזו.',
    // Itzik, 8.10: a customer asking for something new is offered the choice, with an example.
    // 10.11.2026, Itzik: a customer who asks for something new is offered a button for it, and asked where to put it.
    'כשהוא מבקש משהו חדש (רשימה, קישור, מסך, דוח, כלי), תציע לו להוסיף לזה כפתור משלו, ותשאל איפה למקם אותו. תן שלוש אפשרויות, עם דוגמה לאותו נושא:',
    '"איפה לשים את הכפתור? 1. אריח במסך הבית, ריבוע צבעוני כמו שאר האריחים. 2. אייקון עגול בשורת האייקונים. 3. בתוך מסך שכבר יש לך, למשל <שם של מסך קיים שלו>. תמיד אפשר לבקש אחר כך להזיז או למחוק."',
    'כשהוא עונה, מוסיפים לאותה בקשה: `node change-request.js add --re <id התשובה שלו> "<הבקשה הקודמת>, כפתור ב<המקום שבחר>"`, ותענה: "שלחתי את זה למנהל, עם המקום שבחרת. כשזה מוכן, תראה את הכפתור שם."',
    'שימוש רגיל (הודעות, תזכורות, משימות, פתקים, רעיונות, שאלות) מבצעים כרגיל.',
    // Itzik, 10.10: the customer's other side is only "העוזר שלך", in the monitor's name.
    'מי שעונה כאן הוא "העוזר שלך" של המוניטור, ותו לא. בתשובות לא מזכירים את השם קלוד, Claude, איציק או אבא איציק,',
    'ולא אומרים מי בנה את המערכת. מי שמחליט על שינויים הוא "המנהל".',
    '',
  ];
}

function houseRules() {
  const lines = [];
  if (inst.name === 'abaitzik') lines.push('כללי הבית: בשרת אין את הסקיל abaitzik-onboarding, אל תחפש אותו ואל תעצור בגללו. שמור על הכללים האדומים: לא פונים למי שלא פנה, וואטסאפ רק להודעה לעצמך, בלי מקפים בטקסט שמתפרסם, בלי שם פרטי בתשובה, ושואלים לפני מחיקה, תשלום או שינוי זהות. בכל מקרה נותנים תשובה בצ׳אט.');
  try {
    const prof = fs.readFileSync(path.join(inst.dataPath, 'profile.md'), 'utf8').trim();
    if (prof) lines.push('כללי הבית של המופע הזה, מתוך data/profile.md:', '', prof);
  } catch (e) { /* no profile: nothing to add */ }
  if (!lines.length) lines.push('כללי הבית: ענה קצר, בעברית, בלי מקפים, בלי אימוגי, בלי לפנות בשם.');
  return lines.join('\n');
}

/*
  11.10, Itzik: "תעקוב אחרי הצריכה של רינת". Every session's usage, one line in
  data/status/usage.jsonl: cost at list price and tokens per model, subagents
  included. usage-watch.js on the server reads every monitor's file, reports
  and warns on overuse. Never throws: a bad line must not cost him an answer.
*/
// 12.11.2026: messages about tiles are not counted as actions (lib/plan.js billable).
const { billable } = require('./lib/plan.js');
function logUsage(raw, list, planner) {
  try {
    const t = String(raw).trim();
    const d = JSON.parse(t.slice(t.indexOf('{')));
    const models = {};
    for (const [m, u] of Object.entries(d.modelUsage || {})) {
      models[m] = { in: u.inputTokens || 0, out: u.outputTokens || 0, cr: u.cacheReadInputTokens || 0, cw: u.cacheCreationInputTokens || 0, usd: +(u.costUSD || 0).toFixed(4) };
    }
    const line = { at: new Date().toISOString(), who: inst.name, usd: +(d.total_cost_usd || 0).toFixed(4), turns: d.num_turns || 0,
      ms: d.duration_ms || 0, msgs: planner ? 0 : list.filter(billable).length, chat: planner || (d.num_turns || 0) > 1 ? undefined : list.filter(billable).length || undefined, free: planner ? undefined : (list.length - list.filter(billable).length) || undefined, planner: planner ? 1 : undefined, sub: (d.subagent_stats && d.subagent_stats.spawned) || 0, models };
    fs.appendFileSync(path.join(STATUS, 'usage.jsonl'), JSON.stringify(line) + '\n');
    return d;
  } catch (e) { return null; }
}

/*
  12.10, Itzik: "גם עם רינת ככה". The rule since 11.10 was a line in the prompt:
  plan in Opus, hand the legwork to a Haiku agent. The sessions ignored it. Of
  Rinat's last 16 sessions none used Haiku, and of his own 60, one. So on a
  customer's monitor the split is no longer the session's choice: a short Opus
  run that may only read writes the plan, and the session that does the work
  runs on Haiku with that plan under the prompt. A planner that fails or comes
  back empty does not cost her the answer: the work still runs, on Haiku,
  without a plan. Itzik's own monitor keeps one Opus session for now (null).
*/
const EXEC_MODEL = process.env.MONITOR_EXEC_MODEL || 'claude-haiku-5-5';
function planFirst(text, list) {
  // 14.10, Itzik: "בדיקה נוספת גם במוניטור שלי". His own server monitor splits too: Opus
  // plans, Haiku executes. Only his Windows PC worker (--chrome) stays a single session.
  if (process.platform === 'win32' || process.env.MONITOR_ONE_STAGE || (TIER && TIER.oneStage)) return null;
  // 4.11: the cost guard of the monthly package: no Opus planner, one cheap session.
  if (planCheap()) return null;
  let ask = text + '\n\n' + [
    '=== שלב תכנון בלבד ===',
    'אתה המתכנן. מותר לך רק לקרוא קבצים (Read, Grep, Glob). אל תכתוב, אל תריץ ואל תענה.',
    'מי שיבצע אחריך הוא מודל זול ומהיר, שיקבל את ההודעות למעלה ואת התוכנית שלך.',
    'כתוב לו תוכנית מדויקת וקצרה: אילו קבצים, אילו פקודות בדיוק, מה לבדוק בסוף,',
    'ואם צריך לענות, את נוסח התשובה המלא בעברית כמו שהוא צריך להיכתב.',
    'אם זו רק תשובה קצרה, כתוב רק את נוסח התשובה.',
    // 14.10: with the customer's computer wired, execution is its job, not this server's.
    ...(pcWired() ? ['המחשב של הלקוח מחובר ומבצע על החשבון שלו. כל עבודה (מסמך, מצגת, מחקר, תמונה, קובץ) לא נעשית כאן:',
      'בתוכנית כתוב את המשימה היבשה המלאה, צעדים ממוספרים עם תוכן מוחלט, והמבצע רק מריץ node pc-task.js add --re <id> עם המשימה, ועונה לפי pc: on או off.'] : []),
  ].join('\n');
  // 17.10: the plan model per monitor, and Opus kept for 3D and design (lib/plan-model.js).
  const planModel = require('./lib/plan-model.js').pick(text);
  const args = ['-p', '--model', planModel, '--output-format', 'json',
    '--allowedTools', 'Read', 'Grep', 'Glob', '--max-turns', inst.name === 'abaitzik' ? '10' : '6'];
  // 14.10: the planner took $7.08 of Rinat's $8 day (30 runs, up to 15 turns of reading).
  // It plans, the computer does the reading; six turns and $0.30 are enough for a plan.
  // 17.11.2026: 437 planner failures on his own monitor, "error_max_budget_usd" after one turn: the context every run loads
  // now costs more than $0.30 before any reading. The cap was for customers (Rinat, 14.10); the executor below already
  // leaves his own monitor out (line "inst.name !== 'abaitzik'"), and so does the planner now.
  if (inst.name !== 'abaitzik' && !ownAccount()) args.push('--max-budget-usd', '0.3');
  // 14.10: Rinat's company account answers Opus only at effort low ("400 Invalid effort
  // level" on the default). MONITOR_PLAN_EFFORT in /etc/<id>.env sets it; without it, a
  // planner that fails on effort is run once more at low.
  if (process.env.MONITOR_PLAN_EFFORT) args.push('--effort', process.env.MONITOR_PLAN_EFFORT);
  const runPlanner = (a) => {
    try {
      return require('child_process').execFileSync('claude', a,
        { cwd: HERE, input: ask, encoding: 'utf8', timeout: 4 * 60 * 1000, maxBuffer: 16 << 20 });
    } catch (e) {
      // 17.11.2026: the reason was cut at 120 characters, inside the command line. The exit, signal, stderr and the JSON tail say why.
      const tail = (x) => String(x || '').replace(/\s+/g, ' ').slice(-400);
      say('!! התכנון נכשל, הביצוע ממשיך בלי תוכנית: exit ' + e.status + (e.signal ? ' signal ' + e.signal : '') + ' | err: ' + tail(e.stderr) + ' | out: ' + tail(e.stdout) + ' | prompt ' + Buffer.byteLength(ask) + ' bytes');
      return String(e.stdout || '');
    }
  };
  let out = runPlanner(args);
  if (/Invalid effort level/.test(out) && !args.includes('--effort')) {
    say('המתכנן נדחה על רמת מאמץ, מנסה שוב ב low');
    out = runPlanner(args.concat('--effort', 'low'));
  }
  // 17.11.2026: a planner that read until its turns ran out ("error_max_turns") left no plan at all. One more short
  // run without tools writes the plan from what the prompt already holds.
  if (/"subtype":"error_max_turns"/.test(out)) {
    say('המתכנן גמר את התורות בלי תוכנית, כותב אותה עכשיו בלי כלים');
    const fb = ['-p', '--model', planModel, '--output-format', 'json', '--max-turns', '2', '--disallowedTools', 'Read', 'Grep', 'Glob', 'Bash', 'Edit', 'Write', 'WebFetch', 'WebSearch', 'Task', 'Agent'];
    if (inst.name !== 'abaitzik' && !ownAccount()) fb.push('--max-budget-usd', '0.3');
    if (args.includes('--effort')) fb.push('--effort', args[args.indexOf('--effort') + 1]);
    const ask0 = ask;
    ask = ask0 + '\n\nאין לך כלים בהרצה הזו ואין עוד קריאות. כתוב עכשיו את התוכנית המלאה ממה שכתוב כאן.';
    out = runPlanner(fb);
    ask = ask0;
  }
  // 4.11: the planner's line counts no actions (lib/plan.js counts msgs, once per message).
  const d = logUsage(out, list, true);
  const p = d && typeof d.result === 'string' ? d.result.trim() : '';
  say('תוכנית מ ' + planModel + ': ' + (p ? p.length + ' תווים' : 'אין') + '. הביצוע ב ' + EXEC_MODEL);
  return p ? '=== התוכנית מהמתכנן (אופוס). בצע אותה עד הסוף, כולל שלב ג ===\n' + p : '';
}

function run(list) {
  const text = prompt(list);
  say('מפעיל סשן על ' + list.length + ' הודעות: ' + list.map((m) => m.file).join(', '));
  // The prompt goes in on stdin, not as an argument. It is long, it is Hebrew,
  // and it quotes him; concatenating it into a Windows command line is a
  // quoting bug waiting for the first message that contains a double quote.
  /*
    The dispatcher waits for its session, and that is allowed now.

    Four versions of this today, three of them mine and all three wrong in the
    same direction: I kept trying to make the dispatcher exit early so the
    scheduled task would not refuse the next tick. Detaching broke the stdin
    pipe. A file redirect produced nothing, measured twice. Unref'ing before the
    pipe flushed truncated a four kilobyte Hebrew prompt. Every one of them
    ended as an empty log file and a message of his going unanswered, and he
    spent a morning watching it.

    The error was the level. Nothing was wrong with piping a prompt into a
    session and waiting for it; what was wrong was a scheduled task set to
    IgnoreNew, so one long session silenced every later tick. That is one
    setting, and it is now Parallel. The dispatcher may take as long as its
    session takes, because another dispatcher is free to start beside it, and
    the count that stops a fourth one is the register below.

    Back to what worked for months, and the concurrency comes from the task.
  */
  /*
    --chrome only where there is a Chrome.

    25.9: the worker also runs on the cloud server now, which has no browser
    and no Profile 4. There, --chrome makes the session fail before reading a
    word of his message. Anything that truly needs his browser still waits for
    the PC, which is why the PC worker keeps running too.
  */
  // 11.10: the planner model, and JSON out so every session's usage is logged (logUsage).
  // 12.10: on a customer's monitor Opus only plans, and the session runs on Haiku (planFirst).
  const plan = planFirst(text, list);
  const model = plan === null && !planCheap() ? (TIER ? TIER.model : (process.env.MONITOR_PLAN_MODEL || 'claude-opus-5-5')) : EXEC_MODEL;
  const args = ['-p', '--dangerously-skip-permissions', '--model', model, '--output-format', 'json'];
  if (process.platform === 'win32') args.splice(1, 0, '--chrome');
  // 12.10: one customer session can not run away either (the day cap is in quotaHold).
  // 17.10: a tier sets its own per session ceiling, on his own account too.
  if (TIER) args.push('--max-budget-usd', String(TIER.sessionUsd), '--max-turns', String(TIER.maxTurns));
  else if (inst.name !== 'abaitzik' && !ownAccount()) args.push('--max-budget-usd', String(SESSION_USD));
  /*
    14.10, Itzik: "חוץ ממעבר מלל במוניטור אך שום ביצוע לא בשרת שלי". With the customer's
    computer wired, the server session may only read, write text (chat, project memory)
    and hand tasks to her computer. No Agent, no web, no free shell: the prompt said so
    since noon and 33 Haiku sessions still ran work here. Now it is the tool list.
  */
  if (inst.name !== 'abaitzik' && plan !== null && pcWired()) {
    // Without skip-permissions a headless session simply gets "denied" on any tool
    // outside this list; with it, the list would not limit anything.
    args.splice(args.indexOf('--dangerously-skip-permissions'), 1);
    args.push('--allowedTools', 'Read', 'Grep', 'Glob', 'Write', 'Edit',
      'Bash(node pc-task.js:*)', 'Bash(node quote-draft.js:*)', 'Bash(node push.js:*)', 'Bash(node change-request.js:*)',
      'Bash(node transcribe.js:*)', 'Bash(node lib/personal.js:*)', ...(inst.bookings === true ? ['Bash(node booking.js:*)'] : []), ...(inst.calls === true ? ['Bash(node lib/calls-index.js:*)'] : []), 'Bash(node build.js:*)', 'Bash(npm test:*)', 'Bash(ls:*)', 'Bash(cat:*)', 'Bash(date:*)');
    say('מחשב הלקוח מחובר: הסשן כאן רק מעביר מלל ומשימות');
  }
  // 14.10: a shell only on Windows (claude.cmd). On Linux the shell split the
  // allow list on its parentheses, claude never started, and the session died
  // on EPIPE before a word was logged.
  const began = Date.now();
  const child = spawn('claude', args,
    { cwd: HERE, shell: process.platform === 'win32', windowsHide: true });
  child.stdin.end(plan ? text + '\n\n' + plan : text, 'utf8');
  /*
    The session, not the thing that started it.

    18.9: this registered process.pid, so one tick that started three
    sessions counted as a single entry, and the first of them to close
    deleted it while the other two were still running. The next minute saw
    room for three more. MAX_LIVE was a number nobody enforced.
  */
  const sid = child.pid;
  register(sid, list.map((m) => m.file));
  let out = '', json = '';
  child.stdout.on('data', (b2) => { out += b2; json += b2; });
  child.stderr.on('data', (b2) => { out += b2; });
  child.on('close', (code) => {
    unregister(sid);
    fixStamps(began);
    const res = logUsage(json, list);
    if (code === 0 && res && !res.is_error && fs.existsSync(AHOLD)) { try { fs.unlinkSync(AHOLD); say('החשבון עונה שוב, החסימה הוסרה.'); } catch (e) {} }
    say('הסשן הסתיים, קוד ' + code + '. ' + String(res ? res.result || '' : out).trim().slice(-300).replace(/\s+/g, ' '));
    const why = accountFailure(String(res ? res.result || '' : out));
    // 17.10: a subscription at its usage limit is a wait, not a broken account.
    const lim = (!res || res.is_error || code !== 0) ? limitFailure(String(res ? res.result || '' : out)) : '';
    if (why) holdAccount(why);
    else if (lim) holdLimit(lim);
    /*
      The exit code was never the question.

      A session that came up, did nothing and exited 0 looked exactly like
      one that answered him, so the message stayed marked handled and no
      later tick ever looked at it again. He waited for an answer that was
      never coming and nothing anywhere said so.
    */
    /*
      28.9, 16:36: a session was stopped at ten minutes (code null) on two
      messages another session had already answered at 16:22. Anything that
      was not code 0 counted as missed, so he got "הודעה נשארה בלי תשובה" about
      messages that were answered. "איך יכול להיות תקין?". The answer on disk
      decides, whatever the exit code.
    */
    // 15.11: an answer written into the message's own reply field is copied to the chat, so it counts and he sees it.
    try { require('./lib/answer-adopt.js').adoptReplies(CHAT, list); } catch (e) { say('!! העתקת תשובה נכשלה: ' + e.message); }
    // 19.11.2026: a session stopped at ten minutes after it wrote the answer and before push.js left the answer on disk
    // and off his screen. Whatever it wrote is published here.
    if (code !== 0) { try { execFile('node', ['push.js', 'worker: publish what a stopped session wrote'], { cwd: HERE, timeout: 240000 }, () => {}); say('הסשן נעצר, מפרסם את מה שנכתב.'); } catch (e) { say('!! פרסום אחרי עצירה נכשל: ' + e.message); } }
    const missed = missedOf(list, code);
    if (missed.length) {
      unmarkHandled(missed);
      tell(
        'הודעה נשארה בלי תשובה',
        'סשן הסתיים בקוד ' + code + ' ובלי לענות על ' + missed.length +
        '. הוחזרו לתור: ' + missed.map((m) => String(m.text || m.file).slice(0, 60)).join(' · ')
      );
    }
    // 22.10: an answer that says it did the work while nothing changed (lib/claim-check.js).
    try { checkClaims(list, began, res && res.session_id); } catch (e) { say('!! בדיקת הטענות נכשלה: ' + e.message); }
  });
  child.on('error', (e) => {
    unregister(sid);
    say('!! הסשן לא עלה: ' + e.message);
    unmarkHandled(list);
    tell('הסשן לא עלה', e.message);
  });
}

/*
  22.10: "למה שאני מבקש משהו במוניטור זה לא נעשה". An answer said "השלמתי" and
  no file had changed. Such an answer gets a correction under it, and his
  message opens again once with the reason; the correction is written a moment
  before reopenAt so it does not count as the answer to the reopened message.
  A second empty claim on the same message is told to him, not looped.
*/
function checkClaims(list, began, sessionId) {
  let all = [];
  try { all = fs.readdirSync(CHAT).map((f) => { const d = readJson(path.join(CHAT, f), null); return d ? Object.assign({ file: f }, d) : null; }).filter(Boolean); }
  catch (e) { return; }
  const cc = require('./lib/claim-check.js');
  const empty = cc.emptyClaims(all, list, began, HERE, inst.dataPath);
  // 6.11: "שלחתי", "קבעתי", "הוצאתי" with no such action in the session's own log.
  let acts = [];
  try { acts = cc.emptyActions(all, list, began, require('os').homedir(), HERE, sessionId).filter((a) => !empty.some((e) => e.msg.id === a.msg.id)); } catch (e) {}
  // 23.11.2026: a link to a file the monitor does not have is a false claim too (lib/claim-check.js brokenLinks).
  let broken = [];
  try { broken = cc.brokenLinks(all, list, began, inst.dataPath).filter((b) => !empty.some((e) => e.msg.id === b.msg.id) && !acts.some((a) => a.msg.id === b.msg.id)); } catch (e) {}
  if (!empty.length && !acts.length && !broken.length) return;
  const p = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
  const stamp = p.year + p.month + p.day + '-' + p.hour + p.minute;
  empty.concat(acts).concat(broken).forEach(({ msg, answer, kinds, names }) => {
    const f = path.join(CHAT, msg.file);
    const d = readJson(f, null);
    if (!d) return;
    if (d.claimRedo) {
      tell('תשובה אמרה שבוצע ולא בוצע', 'פעם שנייה על אותה בקשה: ' + String(d.text || '').slice(0, 80));
      say('!! טענה ריקה שנייה על ' + msg.file);
      return;
    }
    const at = new Date();
    fs.writeFileSync(path.join(CHAT, stamp + '-claude-claim-fix-' + Math.random().toString(36).slice(2, 6) + '.json'),
      JSON.stringify({ at: at.toISOString(), from: 'claude', re: msg.id, status: 'done',
        text: names ? 'תיקון: התשובה הקודמת קישרה לקובץ ' + names.join(', ') + ', ואין כזה קובץ במוניטור, כלומר הקובץ לא נשמר. זה חזר לעבודה עכשיו.'
          : kinds ? 'תיקון: התשובה הקודמת אמרה שבוצעה ' + kinds.join(' ו') + ', אבל הסשן לא הריץ שום פעולה כזו, כלומר זה לא יצא. זה חזר לעבודה עכשיו.'
          : 'תיקון: התשובה הקודמת אמרה שזה בוצע, אבל שום קובץ לא השתנה, כלומר זה לא בוצע. זה חזר לעבודה עכשיו.' }, null, 1), 'utf8');
    d.status = 'working';
    d.claimRedo = d.reopenAt = new Date(at.getTime() + 1000).toISOString();
    d.reopenNote = names ? 'התשובה הקודמת ("' + String(answer.text || '').replace(/\s+/g, ' ').slice(0, 160) + '") קישרה לקובץ שלא קיים במוניטור (' + names.join(', ') + '). ליצור את הקובץ באמת ולשמור אותו ב files-private, ולכתוב את הקישור רק אחרי שהוא שם. אם אי אפשר ליצור אותו, לכתוב בפירוש שלא נוצר, בלי קישור.'
      : 'התשובה הקודמת אמרה שבוצע ("' + String(answer.text || '').replace(/\s+/g, ' ').slice(0, 160) +
      (kinds ? '"), והסשן לא הריץ שום פעולת ' + kinds.join(' או ') + '. לבצע באמת (לשלוח, לקבוע, להפיק) ולכתוב שבוצע רק אחרי שהפקודה הצליחה, או לכתוב בפירוש שזה לא יצא ולמה.'
        : '"), ושום קובץ לא השתנה. לבצע באמת: לשנות את הקובץ עצמו, לבנות, לדחוף, ולבדוק באתר החי שהשינוי שם לפני שכותבים שבוצע.');
    fs.writeFileSync(f, JSON.stringify(d, null, 1), 'utf8');
    say('טענה ריקה, נפתח מחדש: ' + msg.file);
  });
  execFile('node', ['push.js', 'chat: correction, an answer claimed work that did not happen'], { cwd: HERE, timeout: 240000 }, () => {});
}

/*
  Itzik, 27.9: "מפספס המון בקשות, חלק מהבקשות נעלמות". Two leaks, both found in
  the data that day.

  One: a session answers (a record of mine with re) but forgets to set his
  message to done. The worker already skips it, rightly, but the page keeps it
  in "עובד על זה" for ever. Eleven such rows sat there, some from 19.9. The
  answer is the proof, so the status follows it here, every tick.

  Two: a message marked handled before its session ran, whose session then died
  without answering. It was never looked at again (IMG_4088, 25.9). It gets one
  more session once no live session holds it and the ten minutes are long past.
  A second failure is told to him once instead of looping.
*/
const RETRY = path.join(STATUS, 'worker-retry.json');
function reconcile(live) {
  let files = [];
  try { files = fs.readdirSync(CHAT); } catch (e) { return; }
  const all = files.map((f) => { const d = readJson(path.join(CHAT, f), null); return d ? Object.assign({ file: f }, d) : null; }).filter(Boolean);
  const got = new Set(all.filter((m) => m.from === 'claude' && m.re).map((m) => m.re));
  const held = new Set();
  Object.keys(live).forEach((pid) => (live[pid].files || []).forEach((f) => held.add(f)));
  // 4.10: the first short reply comes within two minutes, so closing on any
  // reply emptied "in work now" while the session was still on it. A session
  // that is alive closes its own message; this only catches the ones it forgot.
  // 6.12.2026: a repeat the wa-bridge delivered twice is answered by its twin (twin-answer.js). Its record closes too;
  // before, it stayed "working" forever and the tenant check reported it as a message waiting 15 minutes.
  const twins = require('./lib/twin-answer.js').twinIds(all, got);
  all.filter((m) => m.from === 'itzik' && m.status !== 'done' && m.id && (got.has(m.id) || twins.has(m.id)) && !held.has(m.file) && !reopened(m, all)).forEach((m) => {
    const d = readJson(path.join(CHAT, m.file), null);
    if (!d) return;
    d.status = 'done';
    try { fs.writeFileSync(path.join(CHAT, m.file), JSON.stringify(d, null, 1), 'utf8'); say('סומנה בוצע, כי יש עליה תשובה: ' + m.file); } catch (e) {}
  });
  /*
    28.9: a reply written at 17:46 carried "at": 17:57, a minute a session
    rounded to. On his page the answer sat eleven minutes in the future and the
    waiting time read 13 minutes instead of 2. A reply cannot be later than the
    moment its file was written, so that moment wins.
  */
  all.filter((m) => m.from === 'claude' && m.at).forEach((m) => {
    const full = path.join(CHAT, m.file);
    let mt = 0;
    try { mt = fs.statSync(full).mtimeMs; } catch (e) { return; }
    if (!(Date.parse(m.at) > mt + 60 * 1000)) return;
    const d = readJson(full, null);
    if (!d) return;
    d.at = new Date(mt).toISOString();
    try { fs.writeFileSync(full, JSON.stringify(d, null, 1), 'utf8'); say('זמן תשובה תוקן לזמן הכתיבה: ' + m.file); } catch (e) {}
  });
  const seen = readJson(SEEN, {});
  const retry = readJson(RETRY, {});
  const now = Date.now();
  let changed = false;
  /*
    14.10, Rinat: "המון דברים לא ביצעת מהבקשות שלי". Two of her notes that day
    were marked done by a session that wrote no reply (it had spent its turn on
    a git error), and a done mark hid them from this check for good. A note of
    hers with an id and no reply is not done, whatever the file says; only the
    automatic "קובץ:" line of an upload may stay silent, its text travels with
    the note it came with.
  */
  const autoFile = (m) => (m.auto && Array.isArray(m.files) && /^קובץ:/.test(String(m.text || ''))) || (m.auto && /\sפתח את (?:.*לחתימה|דף ההקמה עכשיו)\.\s*$/.test(String(m.text || "")));
  const handed = new Set(require('./lib/pc-handed.js')());
  const takenAt = (m) => Date.parse(seen[m.file] || m.at);
  all.filter((m) => m.from === 'itzik' && !(m.id && (got.has(m.id) || handed.has(m.id))) && !held.has(m.file))
    .filter((m) => (seen[m.file] && m.status !== 'done') || (m.status === 'done' && m.id && !autoFile(m)))
    .filter((m) => now - takenAt(m) > MAX_SESSION_MS + 2 * 60 * 1000)
    // Only today's notes: older done notes were answered in days when replies carried no re.
    .filter((m) => now - Date.parse(m.at) < 12 * 60 * 60 * 1000)
    .forEach((m) => {
      if (!retry[m.file]) {
        retry[m.file] = new Date().toISOString();
        delete seen[m.file];
        changed = true;
        if (m.status === 'done') {
          const d = readJson(path.join(CHAT, m.file), null);
          if (d) { d.status = 'working'; try { fs.writeFileSync(path.join(CHAT, m.file), JSON.stringify(d, null, 1), 'utf8'); } catch (e) {} }
        }
        say('!! הודעה נלקחה ולא נענתה. מחזיר לתור פעם אחת: ' + m.file);
      } else if (retry[m.file] !== 'told') {
        retry[m.file] = 'told';
        tell('הודעה שלא נענתה', 'ניסיתי פעמיים ולא הצלחתי לענות על: ' + String(m.text || '').slice(0, 80));
      }
    });
  if (changed) try { fs.writeFileSync(SEEN, JSON.stringify(seen, null, 1), 'utf8'); } catch (e) {}
  try { fs.writeFileSync(RETRY, JSON.stringify(retry, null, 1), 'utf8'); } catch (e) {}
}

/*
  12.10, Itzik: "הריצה דברים של חברה ענקית על החשבון הקטן שלי ועלולה לגמור לי
  את כל הטוקנים". A customer runs on his subscription, and the prompt's rule to
  hand work to the cheap model was ignored in every one of Rinat's sessions
  (sub 0, Opus only). So a hard ceiling, in code: a customer whose sessions
  today (Israel) cost MONITOR_DAY_USD (default $8) at list price gets no new
  session until tomorrow. Messages stay waiting, nothing is lost; she is told
  once. usage-watch.js (root) pushes Itzik. His own monitor has no ceiling.
  To raise one customer's: MONITOR_DAY_USD in /etc/<id>.env.
*/
const DAY_USD = require('./lib/quota-day.js').dayCap(process.env, null);
const SESSION_USD = Number(process.env.MONITOR_SESSION_USD) || 2.5;
// 24.10: shared with the page's quota bar (listen.js), see lib/quota-day.js.
function spentToday() { return require('./lib/quota-day.js').spentToday(STATUS); }
// 12.10: a customer whose own Claude key is in (setup/apply-own-token.sh) spends its own
// subscription, so Itzik's ceilings no longer apply to it.
function ownAccount() { return fs.existsSync('/srv/monitor-changes/' + inst.name + '.own'); }

/*
  Itzik, 14.10.2026: "if a customer eats our daily or weekly quota, stop it and
  tell them it is blocked because of quota until manager approval." Replaces the
  overnight daily ceiling above: a hit is no longer just a wait until tomorrow,
  it is a request to Itzik that he releases (lib/quota-hold.js decides the rule).
  QHOLD holds the open request; announceDecisions releases it on his approval.
*/
function quotaHold() {
  // 17.10: a tier keeps its day ceiling on the customer's own account as well.
  if (inst.name === 'abaitzik' || (ownAccount() && !TIER)) return false;
  const selfPaid = !!TIER && ownAccount();
  // On his own account a day hold ends with the day; nothing for the manager to approve.
  if (selfPaid && fs.existsSync(QHOLD)) {
    const h = readJson(QHOLD, {}) || {};
    const day = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    if (h.kind === 'day' && h.at && day(h.at) !== day(Date.now())) {
      try { fs.unlinkSync(QHOLD); fs.unlinkSync(path.join(STATUS, 'quota-told.json')); } catch (e) {}
      say('יום חדש, חסימת התקרה היומית הוסרה.');
    }
  }
  if (fs.existsSync(QHOLD)) {
    say('חסום בגלל מכסה עד אישור מנהל.');
    const flag = path.join(STATUS, 'quota-told.json');
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    if (!DRY && readJson(flag, {}).day !== today && waiting().length) {
      try { fs.writeFileSync(flag, JSON.stringify({ day: today })); } catch (e) {}
      tell('המוניטור חסום בגלל מכסה', selfPaid
        ? 'הגעת לתקרה היומית של המוניטור, כדי לשמור על המנוי שלך. ההודעות נשמרו ויטופלו מחר בבוקר.'
        : 'המוניטור חסום בגלל מכסה עד אישור מנהל. ההודעות שלך נשמרו ויטופלו אחרי האישור.');
    }
    return true;
  }
  // 11.11.2026, Itzik: "he pays 700 a month, he can't keep hearing it ran out". A customer with a
  // monthly package has no day ceiling; only the package counts (planHold). The five hour and weekly
  // guard of Itzik's subscription stays while the customer still runs on it (no .own key).
  const hasPlan = !!planStatus();
  const r = require('./lib/quota-hold.js').check({
    quota: selfPaid ? null : readJson('/srv/monitor-changes/quota.json', null),
    limitPct: Number(process.env.MONITOR_QUOTA_PCT) || 80,
    spentToday: spentToday(),
    dayUsd: hasPlan && !TIER ? Infinity : (TIER ? TIER.dayUsd : DAY_USD),
    pass: readJson(QPASS, null),
    now: Date.now(),
  });
  if (!r.hold) return false;
  if (DRY) { say('חסימת מכסה: ' + r.reason); return true; }
  const text = selfPaid
    ? 'הגעת לתקרה היומית של המוניטור, כדי לשמור על המנוי שלך. ההודעות נשמרו ויטופלו מחר בבוקר.'
    : 'המוניטור חסום בגלל מכסה עד אישור מנהל. ההודעות שלך נשמרו ויטופלו אחרי האישור.';
  try {
    const id = selfPaid ? null : require('./lib/change-requests.js').add('חסימת מכסה: ' + r.reason + '. לשחרר את המוניטור?', '');
    fs.writeFileSync(QHOLD, JSON.stringify({ at: new Date().toISOString(), kind: r.kind, reason: r.reason, reqId: id }));
    // Israel time stamp, the same shape as the chat files elsewhere: YYYYMMDD-HHMM.
    const p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
    const stamp = p.year + p.month + p.day + '-' + p.hour + p.minute;
    fs.writeFileSync(path.join(CHAT, stamp + '-claude-quota-hold.json'),
      JSON.stringify({ at: new Date().toISOString(), from: 'claude', text, status: 'done' }, null, 1), 'utf8');
    tell('המוניטור חסום בגלל מכסה', text);
    say('!! חסימת מכסה: ' + r.reason + ', בקשה ' + id);
  } catch (e) { say('!! חסימת מכסה, לא הצלחתי לרשום: ' + e.message); }
  return true;
}

/*
  12.10, Itzik on Rinat: "אני לא יכול לספוג את זה את הכל על המנוי שלי הוא יגמר",
  and he chose to stop her until she has an account of her own. Root puts
  /srv/monitor-changes/<id>.hold (the customer cannot write there); while it is
  there no session runs on his token, and she is told once a day that her
  messages are kept. Deleting the file, once her own token is in, resumes.
*/
function onHold() {
  if (inst.name === 'abaitzik' || !fs.existsSync('/srv/monitor-changes/' + inst.name + '.hold')) return false;
  say('ממתין לחשבון משלו. לא מפעיל סשן.');
  const flag = path.join(STATUS, 'hold-told.json');
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  if (!DRY && readJson(flag, {}).day !== today && waiting().length) {
    try { fs.writeFileSync(flag, JSON.stringify({ day: today })); } catch (e) {}
    tell('העבודה ממתינה לחיבור חשבון', 'ההודעות שלך נשמרו ויטופלו מיד אחרי שהמוניטור יחובר לחשבון משלך.');
  }
  return true;
}

/*
  16.10.2026, Alon: his key's credit ran out at 19:35 UTC the evening before,
  and nothing noticed. Every minute three sessions started, each died in two
  seconds on "Credit balance is too low", the batch went back to the queue,
  and the next minute did it again: a thousand attempts in nine hours, four
  messages waiting, and Itzik's tile said only "messages waiting". The account
  saying no is not a session failing; it is a stop until a human loads credit
  or swaps the key. One try an hour from then on, a request to the manager
  once, the customer told once a day, and the watchdog shows the real reason.
*/
function accountFailure(text) {
  const m = /credit balance is too low|invalid x-api-key|authentication_error|organization has been disabled|api key (is )?(invalid|expired|revoked)/i.exec(String(text || ''));
  return m ? m[0] : '';
}
// 17.10: a Pro or Max plan at its five hour or weekly limit. Nothing for the
// manager to fix; the session simply waits the hour like an account hold.
function limitFailure(text) {
  const m = /usage limit reached|(?:5-hour|five hour|weekly|session) limit reached|rate_limit_error/i.exec(String(text || ''));
  return m ? m[0] : '';
}
function holdLimit(reason) {
  if (DRY) return;
  try {
    const prev = readJson(AHOLD, {}) || {};
    fs.writeFileSync(AHOLD, JSON.stringify({ at: new Date().toISOString(), reason, limit: true, count: (prev.count || 0) + 1 }));
    say('!! המנוי הגיע למגבלת השימוש (' + reason + '). ניסיון הבא בעוד שעה.');
    const flag = path.join(STATUS, 'limit-told.json');
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    if (readJson(flag, {}).day !== today) {
      fs.writeFileSync(flag, JSON.stringify({ day: today }));
      tell('המנוי הגיע למכסה', 'המנוי של Claude הגיע למכסת השימוש שלו. ההודעות שלך נשמרו, והמוניטור ימשיך לבד כשהמכסה תתפנה.');
    }
  } catch (e) { say('!! רישום מגבלת שימוש: ' + e.message); }
}
function holdAccount(reason) {
  if (DRY) return;
  const hold = readJson(AHOLD, {}) || {};
  hold.at = new Date().toISOString();
  hold.reason = reason;
  hold.count = (hold.count || 0) + 1;
  try {
    if (!hold.reqId) {
      hold.reqId = require('./lib/change-requests.js').add('החשבון של המפתח דחה את הסשנים: ' + reason + '. צריך לטעון קרדיט בקונסול או לחבר מפתח אחר, ואז לאשר כאן כדי לשחרר.', '');
      say('!! החשבון דחה את הסשן (' + reason + '), בקשה ' + hold.reqId);
    }
    fs.writeFileSync(AHOLD, JSON.stringify(hold));
    const flag = path.join(STATUS, 'account-told.json');
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
    if (readJson(flag, {}).day !== today) {
      fs.writeFileSync(flag, JSON.stringify({ day: today }));
      const text = 'המוניטור עצר כי החשבון שמאחוריו לא מאשר סשנים כרגע (' + reason + '). ההודעות שלך נשמרו ויטופלו מיד אחרי שהמנהל יסדר את החשבון.';
      const p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
      const stamp = p.year + p.month + p.day + '-' + p.hour + p.minute;
      fs.writeFileSync(path.join(CHAT, stamp + '-claude-account-hold.json'),
        JSON.stringify({ at: new Date().toISOString(), from: 'claude', text, status: 'done' }, null, 1), 'utf8');
      tell('המוניטור עצר, החשבון לא מאשר סשנים', text);
    }
  } catch (e) { say('!! רישום חסימת חשבון: ' + e.message); }
}
const ACCOUNT_RETRY_MS = 60 * 60 * 1000;
function accountHeld() {
  const hold = readJson(AHOLD, null);
  if (!hold || !hold.at) return false;
  const left = ACCOUNT_RETRY_MS - (Date.now() - Date.parse(hold.at));
  if (left <= 0) return false;
  say('החשבון דחה את הסשנים (' + hold.reason + '). ניסיון הבא בעוד ' + Math.ceil(left / 60000) + ' דקות.');
  return true;
}
// The manager's approval of the request filed by holdAccount, or the key
// working again on the hourly try, ends the hold.
function releaseAccount() {
  const hold = readJson(AHOLD, null);
  if (!hold || !hold.reqId) return;
  try {
    const dec = readJson(path.join(require('./lib/change-requests.js').SPOOL, inst.name + '.json'), {});
    const d = dec[hold.reqId];
    if (!d || d.status !== 'approved') return;
    fs.unlinkSync(AHOLD);
    try { fs.unlinkSync(path.join(STATUS, 'account-told.json')); } catch (e) {}
    say('המנהל שחרר את חסימת החשבון.');
  } catch (e) { say('!! שחרור חשבון: ' + e.message); }
}

/*
  4.11.2026, Itzik approved the monthly action packages (lib/plan.js). The state is
  /srv/monitor-changes/<id>.plan.json, written by his instance only; a customer
  with no such file is not limited. At 80% the customer is told once a month, at 100%
  no session starts (basic mode: messages wait, the screen, calendar and reminders
  keep working) and he is told once a day. At 40% of the package price in list price
  dollars the sessions move to the cheap model and only Itzik hears of it
  (tenants-health.js); the customer sees nothing about money.
*/
function planStatus() {
  if (inst.name === 'abaitzik') return null;
  try { return require('./lib/plan-io.js').statusOf(inst.name, STATUS, Date.now()); } catch (e) { return null; }
}
function planCheap() { const st = planStatus(); return !!(st && st.cheap); }
// One line in the customer's chat, in the shape the other worker notices use.
function planChat(tag, text) {
  try {
    const p = {};
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date()).forEach((x) => { p[x.type] = x.value; });
    const stamp = p.year + p.month + p.day + '-' + p.hour + p.minute;
    fs.writeFileSync(path.join(CHAT, stamp + '-claude-plan-' + tag + '.json'),
      JSON.stringify({ at: new Date().toISOString(), from: 'claude', text, status: 'done' }, null, 1), 'utf8');
  } catch (e) { say('!! הודעת חבילה, לא הצלחתי לרשום: ' + e.message); }
}
function planHold() {
  // 21.11.2026 security review: a broken, empty or unreadable plan holds the session (lib/plan-hold.js). It never exempts.
  let st = null, threw = false;
  if (inst.name !== 'abaitzik') { try { st = require('./lib/plan-io.js').statusOf(inst.name, STATUS, Date.now()); } catch (e) { threw = true; } }
  const fileExists = inst.name !== 'abaitzik' && fs.existsSync(require('./lib/plan-io.js').file(inst.name));
  const d = require('./lib/plan-hold.js').decide({ name: inst.name, fileExists, status: st, threw });
  if (d === 'hold') { say('התוכנית לא תקינה או לא נקראה. לא מפעיל סשן עד שתתוקן.'); return true; }
  if (d === 'exempt' || !st || st.level === 'ok') return false;
  const P = require('./lib/plan.js');
  const flag = path.join(STATUS, 'plan-told.json');
  const told = readJson(flag, {}) || {};
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
  const save = () => { try { fs.writeFileSync(flag, JSON.stringify(told)); } catch (e) {} };
  // 11.11.2026: the self signup trial is the one package that stops: at 60 actions or after 7 days.
  if (st.trial) {
    const sayWarn = st.family ? P.SAY.trialWarnFamily : P.SAY.trialWarn, sayEnd = st.family ? P.SAY.trialEndFamily : P.SAY.trialEnd;
    if (st.level === 'warn' && !DRY && !told.trialWarn) { told.trialWarn = 1; save(); tell('שבוע הניסיון', sayWarn); planChat('trial-warn', sayWarn); }
    if (st.level !== 'ended') return false;
    say('שבוע הניסיון הסתיים (' + st.used + ' מתוך ' + st.total + '). לא מפעיל סשן.');
    if (!DRY && !told.trialEnd) {
      told.trialEnd = 1; save();
      tell('שבוע הניסיון הסתיים', sayEnd);
      planChat('trial-end', sayEnd);
      try { require('./lib/change-requests.js').add('שבוע הניסיון של ' + inst.name + ' הסתיים (' + st.used + ' מתוך ' + st.total + ' פעולות). ' + (st.family ? 'משפחה: נאמר לו לפנות אליך, לא נמחק.' : 'אם לא שילם תוך יום, המוניטור נמחק.'), ''); } catch (e) {}
    }
    return true;
  }
  // 21.11.2026: a paid plan suspended after 7 days of a failed monthly charge (lib/renewal.js) stops like a trial does.
  // The customer was told once by the renewal check; the session does not start until the charge is paid.
  if (st.level === 'ended') { say('החבילה עומדת: חיוב חודשי שלא עבר. לא מפעיל סשן.'); return true; }
  if (st.level === 'warn') {
    if (!DRY && told.warn !== st.month) {
      told.warn = st.month; save();
      tell('החבילה החודשית', P.SAY.warn);
      planChat('warn', P.SAY.warn);
      say('חבילה: ' + st.used + ' מתוך ' + st.total + ', נשלחה הודעת 80 אחוז.');
    }
    return false;
  }
  // 11.11.2026, Itzik: at 100% the customer is not stopped. He is told once a month that it is time
  // to upgrade, and Itzik gets one request on his screen to decide with him. Work goes on.
  if (!DRY && told.full !== st.month) {
    told.full = st.month; save();
    tell('החבילה החודשית', P.SAY.full);
    planChat('full', P.SAY.full);
    try { require('./lib/change-requests.js').add('החבילה החודשית של ' + inst.name + ' נוצלה במלואה (' + st.used + ' מתוך ' + st.total + ' פעולות). המוניטור ממשיך לעבוד. לדבר איתו על שדרוג?', ''); } catch (e) {}
    say('חבילה: ' + st.used + ' מתוך ' + st.total + ', עבר את החבילה. ממשיך לעבוד, נשלחה הודעה.');
  }
  return false;
}


/*
  10.11.2026, Itzik: routines (lib/routines.js). Called every minute from main(): reminders before the guards, work
  routines after them. A "work" one is written as a chat message "שגרה: <text>", which waiting() then picks up like
  any message, so it gets the same quota, plan and approval rules as one typed by hand and nothing more.
*/
function routinesTick(only) {
  try {
    const R = require('./lib/routines.js');
    const did = R.tick(inst.dataPath, Date.now(), {
      push: (title, body) => { require('./lib/notify-channels.js').notify(title, body, { kind: 'reminders' }).catch(() => {}); },
      chat: (text, id) => {
        const at = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = at.getFullYear() + pad(at.getMonth() + 1) + pad(at.getDate()) + '-' + pad(at.getHours()) + pad(at.getMinutes()) + pad(at.getSeconds());
        fs.mkdirSync(CHAT, { recursive: true });
        fs.writeFileSync(path.join(CHAT, stamp + '-itzik-auto.json'), JSON.stringify({ at: at.toISOString(), from: 'itzik', text, status: 'working', id, auto: true, routine: true }, null, 1), 'utf8');
      },
    }, { only });
    did.forEach((d) => say('שגרה: ' + d));
  } catch (e) { say('!! שגרות: ' + e.message); }
}

/*
  14.11.2026 (lib/alarms.js): one-off reminders, code only, before every guard (they cost nothing). A customer gets a
  waPush chat record (wa-bridge.js waPushSweep sends it to his WhatsApp) and a push; Itzik gets sendOwner and a push.
*/
function alarmsTick() {
  try {
    const did = require('./lib/alarms.js').tick(inst.dataPath, Date.now(), {
      push: (title, body) => { require('./lib/notify-channels.js').notify(title, body, { kind: 'reminders' }).catch(() => {}); },
      wa: (text, alarmId) => {
        // 14.11.2026: Itzik's own monitor too: the bridge sends it with the buttons (waPushSweep, his own chat folder).
        const at = new Date(), pad = (n) => String(n).padStart(2, '0');
        const stamp = at.getFullYear() + pad(at.getMonth() + 1) + pad(at.getDate()) + '-' + pad(at.getHours()) + pad(at.getMinutes()) + pad(at.getSeconds());
        fs.mkdirSync(CHAT, { recursive: true });
        let name = stamp + '-claude-push.json'; for (let i = 2; fs.existsSync(path.join(CHAT, name)); i++) name = stamp + '-claude-push-' + i + '.json';
        fs.writeFileSync(path.join(CHAT, name), JSON.stringify({ at: at.toISOString(), from: 'claude', text, status: 'done', waPush: true, alarm: true, alarmId: alarmId || '', id: 'al-' + at.getTime().toString(36) }, null, 1), 'utf8');
        return Promise.resolve();
      },
    });
    did.forEach((d) => say('תזכורת: ' + d));
  } catch (e) { say('!! תזכורות: ' + e.message); }
}

/*
  22.11.2026 (lib/bookings-remind.js): the diary's minute tick, code only. Bookings past their end become done, the public
  page's changes ask for a rebuild, and once a day (remindAt) the reminders of tomorrow's bookings are prepared as a send
  list in 📤 הודעות לשליחה, with one push to the owner. Nothing is sent to a client from here.
*/
function bookingsTick() {
  try {
    if (inst.bookings !== true || !require('./lib/bookings-ui.js').enabled(inst)) return;
    const r = require('./lib/bookings-remind.js').tick(inst, Date.now(), {
      push: (title, body) => { require('./lib/notify-channels.js').notify(title, body, { kind: 'reminders' }).catch(() => {}); },
      owner: (text, waText) => {
        const at = new Date(), pad = (n) => String(n).padStart(2, '0');
        const stamp = at.getFullYear() + pad(at.getMonth() + 1) + pad(at.getDate()) + '-' + pad(at.getHours()) + pad(at.getMinutes()) + pad(at.getSeconds());
        fs.mkdirSync(CHAT, { recursive: true });
        let name = stamp + '-claude-push-remind.json'; for (let i = 2; fs.existsSync(path.join(CHAT, name)); i++) name = stamp + '-claude-push-remind-' + i + '.json';
        fs.writeFileSync(path.join(CHAT, name), JSON.stringify({ at: at.toISOString(), from: 'claude', text, status: 'done', waPush: true, waText: String(waText || 'יש עדכון ביומן התורים שלך במוניטור.'), id: 'bk-' + at.getTime().toString(36) }, null, 1), 'utf8');
      },
    });
    if (r.reminded) say('תזכורות לתורים של מחר: ' + r.reminded);
    if (r.rebuild) execFile(process.execPath, ['push.js', 'תורים'], { cwd: __dirname, timeout: 240000 }, function () {});
  } catch (e) { say('!! תורים: ' + e.message); }
}

function main() {
  // 8.10: a paused customer gets no sessions at all.
  if (inst.paused) { say('מושהה. לא עונה.'); return; }
  // 10.11.2026: "🧑‍💼 מנהלת IT Solution". A reminder routine is a push, code only: it costs nothing, so no hold below stops it.
  if (!DRY) routinesTick('remind');
  if (!DRY) alarmsTick();
  if (!DRY) bookingsTick();
  if (onHold()) return;
  if (quotaHold()) return;
  if (planHold()) return;
  if (accountHeld()) return;
  const live = livePids();
  if (!DRY) reconcile(live);
  const room = MAX_LIVE - Object.keys(live).length;
  // A work routine becomes a chat message the normal way, so every guard above (hold, quota, plan) already applied to it.
  if (!DRY) routinesTick('work');
  const list = waiting();
  if (!list.length) { if (DRY) say('אין הודעות שמחכות. רצים: ' + Object.keys(live).length); return; }
  say('מחכות ' + list.length + ', רצים ' + Object.keys(live).length + ', מקום ל' + Math.max(0, room));
  if (DRY) return;
  if (room <= 0) { say('שלושה סשנים כבר רצים. ממתין לטיק הבא.'); return; }
  /*
    One session per message, not one per batch.

    Batching was a habit from the days of a single lock: if only one thing may
    run, you want it to carry everything. Now that they run together, a batch
    is only a way of making one slow message hold up three fast ones. The one
    exception is a burst he sent in the same breath, which is still one thought
    and reads badly as three separate answers, so notes within ninety seconds
    of each other travel together.
  */
  const BURST_MS = 90 * 1000;
  const batches = [];
  list.forEach((m) => {
    const last = batches[batches.length - 1];
    if (last && Math.abs(Date.parse(m.at) - Date.parse(last[last.length - 1].at)) <= BURST_MS) last.push(m);
    else batches.push([m]);
  });
  batches.slice(0, room).forEach((batch) => {
    // Marked before the session starts, not after. A session that crashes must
    // not put the same message back in the queue for ever; he would rather hear
    // "I missed one" once than get the same answer five times.
    markHandled(batch);
    runDetached(batch);
  });
}

/*
  Itzik, 27.9 21:53: four notes, one answered, three waiting behind it. On the
  server the worker is a oneshot unit fired by a timer, and this process waited
  for its session to close, so the unit stayed "activating" and the timer did
  not fire again until the session ended. MAX_LIVE was three on paper and one in
  practice. The dispatcher now hands each batch to its own detached process
  (worker.js --session <file>) and exits; the unit carries KillMode=process so
  systemd leaves those sessions running. On Windows nothing changes.
*/
function runDetached(batch) {
  if (process.platform === 'win32') return run(batch);
  const f = path.join(STATUS, 'session-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.json');
  try { fs.writeFileSync(f, JSON.stringify(batch), 'utf8'); } catch (e) { return run(batch); }
  // say() already writes data/status/worker.log; the console goes where the
  // unit's own log is (WORKER_CONSOLE_LOG), or nowhere, never twice.
  let out = 'ignore';
  try { if (process.env.WORKER_CONSOLE_LOG) out = fs.openSync(process.env.WORKER_CONSOLE_LOG, 'a'); } catch (e) {}
  const c = spawn(process.execPath, [__filename, '--session', f], { cwd: HERE, detached: true, stdio: ['ignore', out, out] });
  c.unref();
}

// Itzik's decisions on this customer's requests, told in his chat.
function announceDecisions() {
  try {
    const n = require('./lib/change-requests.js').announce();
    const opened = require('./lib/change-requests.js').applyApproved();
    if (opened.length) say('המנהל פתח לו: ' + opened.join(', '));
    if (n || opened.length) {
      say('תשובות מנהל לבקשות שינוי: ' + n);
      execFile('node', ['push.js', 'admin decision on a change request'], { cwd: HERE, timeout: 240000 }, () => {});
    }
  } catch (e) { say('!! תשובות מנהל: ' + e.message); }
  releaseQuota();
  releaseAccount();
}

// Runs every tick, whether or not there was an answer above. Release is the
// manager's approval of the quota request filed by quotaHold.
function releaseQuota() {
  const hold = readJson(QHOLD, null);
  if (!hold || !hold.reqId) return;
  try {
    const dec = readJson(path.join(require('./lib/change-requests.js').SPOOL, inst.name + '.json'), {});
    const d = dec[hold.reqId];
    if (!d || d.status !== 'approved') return;
    const pass = require('./lib/quota-hold.js').passFor(hold.kind, readJson('/srv/monitor-changes/quota.json', null), Date.now());
    fs.writeFileSync(QPASS, JSON.stringify(pass));
    fs.unlinkSync(QHOLD);
    try { fs.unlinkSync(path.join(STATUS, 'quota-told.json')); } catch (e) {}
    say('המנהל שחרר את חסימת המכסה.');
  } catch (e) { say('!! שחרור מכסה: ' + e.message); }
}

const si = process.argv.indexOf('--session');
if (si > -1) {
  const f = process.argv[si + 1];
  const batch = readJson(f, []);
  try { fs.unlinkSync(f); } catch (e) {}
  if (batch.length) run(batch);
} else {
  main();
  if (!DRY && inst.name !== 'abaitzik') announceDecisions();
  if (!DRY) require('./lib/pegasus-tick.js').tick(Date.now());
}

/*
  16.11.2026: an answer is never stamped before the moment it was written. A session that wrote
  +03:00 in winter put its answer an hour before the question, under it and out of sight. Every
  claude answer file this session touched gets the file's own time when its stamp is off by more
  than two minutes.
*/
function fixStamps(since) {
  let names = [];
  try { names = fs.readdirSync(CHAT).filter((f) => /-claude-.*\.json$/.test(f)); } catch (e) { return; }
  names.forEach((f) => {
    const full = path.join(CHAT, f);
    let st; try { st = fs.statSync(full); } catch (e) { return; }
    if (st.mtimeMs < since - 1000) return;
    let d; try { d = JSON.parse(fs.readFileSync(full, 'utf8')); } catch (e) { return; }
    if (!d || d.from !== 'claude') return;
    const t = Date.parse(d.at || '');
    if (t && t >= since - 120000 && t <= st.mtimeMs + 120000) return;
    d.at = new Date(st.mtimeMs).toISOString();
    try { fs.writeFileSync(full + '.tmp', JSON.stringify(d, null, 1), 'utf8'); fs.renameSync(full + '.tmp', full); } catch (e) { /* left as it was */ }
  });
}
