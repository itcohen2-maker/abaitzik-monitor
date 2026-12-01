'use strict';
/*
  Which monitor this is.

  Until now there was one monitor and every one of its addresses was written
  into the code: Itzik's ntfy topics, his mailbox, his GitHub Pages URL, his
  data folder. Ilay is getting his own, and Itzik said plainly that he does not
  want to see Ilay's content and Ilay should not see his, so a shared instance
  was never on the table: gate.js derives one key for the whole payload, and
  anyone who can open the page opens all of it, including the medical
  appointments.

  So the addresses move here, into one file that every other file reads from,
  and `instance.json` at the root says which monitor this copy is.

  The iron rule of this module: **it never throws.** A missing file, a broken
  file, a missing field, all fall back to the value that is in the code today.
  An instance that fails to start because of its configuration is a monitor
  that does not catch his messages, and that is the one failure this whole
  system exists to prevent. Every default below is Itzik's current value, word
  for word, so deleting instance.json changes nothing at all. The ntfy topics
  are the exception: they come only from data/keys.json, see below.

  Plan: תוכנית מוניטור לאילי.md, sections 1 and 2.
*/
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// Fields where an explicit null means "none" and is kept as null.
const NULLABLE = new Set(['memoryDir', 'driveFolder']);

const DEFAULTS = {
  name: 'abaitzik',
  // 3.11: a business customer (IT Solution) never sees Itzik's name; build.js puts this in its place.
  adminName: '',
  owner: 'איציק',
  publicUrl: 'https://itcohen2-maker.github.io/abaitzik-monitor/',
  basePath: '/abaitzik-monitor/',
  origin: 'https://itcohen2-maker.github.io',
  /*
    No topic lives in the code. 30.9: the real names sat here in a public
    repository, and an ntfy topic is a password, so they were rotated and the
    defaults emptied. The only source is data/keys.json (gitignored). Without
    it every topic is the empty string, which the listener, inbox.js and the
    senders refuse loudly instead of subscribing or publishing somewhere
    guessable. That is the one exception to "never throws" being silent: the
    loader still never throws, but notes say why there is no channel.
  */
  ntfy: {
    in: '',
    live: '',
    out: '',
  },
  mailbox: '', // 21.11.2026: from data/keys.json "mail" (applied below), not written in the public code
  dataDir: 'data',
  taskPrefix: 'AbaItzik',
  pageTitle: 'אבא איציק בבנייה עצמית',
  appTitle: 'המוניטור',
  // null means every screen. It has to stay null by default, because today
  // there is no filtering at all and the default must change nothing.
  screens: null,
  // 12.10: העסק שלי, ניסיון מול Revora. Off unless instance.json says biz: true.
  biz: false,
  // 1.12.2026: dubbing (lib/dub-ui.js, lib/dub.js), the round icon and the upload routes. Off unless instance.json says dub: true.
  dub: false,
  // 3.11.2026, Shai: the business home tiles (meetings, clients, calendar, mail, quotes) from
  // data/biz-home/*.json. Off unless instance.json says bizHome: true. See lib/biz-home.js.
  bizHome: false,
  // 17.11.2026: the public demo monitor (lib/public-demo.js, setup/demo-build.sh). Off everywhere else.
  publicDemo: false,
  // 21.11.2026: a service trade (lib/trades.js): its three home cards (lib/trade-cards.js). null, as everywhere until now.
  trade: null,
  // 22.11.2026, Itzik: the new look (lib/trade-cards.js, lib/trade-desk.js) reaches his own monitor only through a dummy copy
  // of it that he checks first (setup/owner-dummy.sh). Only that copy's instance.json says true; his real one has no such field.
  ownerLook: false,
  // 23.11.2026, Itzik: the board of the cosmetician over HIS Google calendar (lib/cal-board.js). Only the dummy copy says true (setup/owner-dummy.sh), until he approves it on his own.
  calBoard: false,
  chromeProfile: 'Profile 4',
  /*
    The one machine allowed to listen and answer. Empty means any machine,
    which is what a copy with no instance.json has always done.

    25.9: the listener moved to the cloud server and the guard script on the
    PC was switched off, but the PC's scheduled task starts listen.js directly
    every five minutes, not through the guard. From 13:19 two listeners caught
    every message, both wrote receipts, both built and pushed the page, and
    the server's checkout was left mid rebase twice in an afternoon. The task
    cannot be disabled without an administrator, so the program itself checks
    where it is running and leaves quietly anywhere else.
  */
  serverHost: '',
  memoryDir: 'C:/Users/User/.claude/projects/C--Users-User/memory',
  driveFolder: '',
  /*
    The customer's own devices and greeting, 26.9. computer is 'mac' or 'win',
    phone is 'ios' or 'android', both from the intake; null shows every kind.
    welcome replaces the default greeting. All three reach the page.
  */
  computer: null,
  phone: null,
  welcome: null,
  // 6.10: a folder holding the shipments table (Home Style). Empty means none.
  shipmentsDir: '',
  // The tile the coloured status line on the home screen opens (gToday, gAlerts, gCeo).
  homeTile: '',
  // 8.10: 'f' addresses the owner in the feminine (Rinat). Anything else keeps the masculine.
  gender: '',
  // 23.11.2026: the language of the page and of the monitor's own answers. '' (Hebrew, right to left) or 'ru' (simple Russian, left to right): lib/i18n.js.
  lang: '',
  // 22.11.2026: the appointments diary (lib/bookings.js, lib/book-agent.js). Off unless true; lib/trades.js bookings: true only says the
  // trade supports it. Signup of a new customer of such a trade sets it (lib/signup-profile.js), a demo instance sets it.
  bookings: false,
  // 24.11.2026: the calls and meetings archive (lib/calls-ui.js, lib/calls-store.js). Off unless true; setup/enable-calls.sh sets it.
  calls: false,
  // 8.10: explanation tiles on the customer's home screen, each blinking until
  // opened once: [{key, icon, title, sub, text}]. See tenantGuides in build.js.
  guides: [],
  // 11.10: tiles that open a site of the customer's own in a new tab:
  // [{key, icon, title, sub, url}], https only. See tenantLinks in build.js.
  links: [],
  // 12.10: empty round places on the customer's home screen (0 to 8), each a
  // way to ask Itzik for something there. See tenantCircles in build.js.
  emptyCircles: 0,
  // 14.10: round icons on the customer's home screen that open a site, [{key, kind, title, url}],
  // kind "ner" (the candle, as on Itzik's page) or "theatre". https only. See tenantCircleLinks in build.js.
  circles: [],
  // 8.10, Itzik: "תעצור אותם בלי פעילות". A customer who has not closed a deal is
  // put on hold: no listener, no worker, no watchdog, no daily run. Set through
  // tenant-config like every other field; false again wakes it within a minute.
  paused: false,
  // 10.11.2026: tile ids hidden on this customer's home screen (TENANT_ALWAYS ones too; never gConn or gAdminReq), see tenantTiles in build.js.
  hideTiles: [],
  // 10.11.2026: the "📋 לטיפול" queue (lib/handle.js) on this monitor's home screen. Itzik's own monitor always has it; a customer opts in here.
  handle: false,
  // 11.11.2026, Itzik: the control board with its chat bar, updates and morning report (lib/board-feed.js). Only Itzik's own monitor and Ilay's: never set it for another customer.
  board: false,
  // 11.10: the big file upload service for this instance (upload.js, behind Caddy).
  // Empty keeps the old path: every file goes through ntfy, WeTransfer past 18MB.
  uploadUrl: '',
  // 12.10, Itzik on Rinat: "תהפוך את רינת למנהלת. היא לא צריכה לבקש ממני אישור
  // לשנות דברים במוניטור". True: the customer runs her own monitor. Her worker
  // makes changes without a request, her settings files stay unlocked
  // (tenant-config does not re-lock them) and the request tile is gone.
  admin: false,
  // 14.10, Itzik on Alon: "יש לו אישור שינוי של הכל", above all in the theatre.
  // With admin true, the customer changes anything in his own monitor, the page
  // included, without a request. Shared product code still comes from Itzik.
  adminFull: false,
  // 14.10, Itzik on Rinat: "תנעל את המוניטור של רינת ... רק עם סיסמה של 007".
  // The SHA-256 hex of "openpin:" + the code. Non empty: the page asks for
  // that code on every opening (each new tab), on top of the gate. It is a
  // screen lock, not encryption; the data stays sealed by the gate's own key.
  openPin: '',
  /*
    24.10.2026, stage 7: what the intake (setup/intake-to-instance.js) learned about the
    business. Shown on the "מה אני יודע על העסק שלך" screen (lib/profile-ui.js). Empty
    means not asked or not answered. tone is 'formal' or 'casual'.
  */
  profile: { business: '', hours: '', services: [], tone: 'formal', modules: [], bank: '', suggestedTier: '' },
  // 24.10.2026: answers the intake could not place, for the operator. Never shown to the customer.
  // Called intakeNotes, not notes: `notes` below is this loader's own list of load problems.
  intakeNotes: [],
};

/*
  A deep merge of exactly two levels, which is all the shape above has, and a
  type check per field.

  The type check is the part that matters. A hand edited instance.json with
  `"ntfy": "abaitzik-in-..."` instead of an object would otherwise leave the
  listener with no topic to subscribe to and no error to show for it. A field
  of the wrong type is treated the same as a missing one: the default stands,
  and the reason is recorded on the returned object rather than thrown.
*/
function merge(base, over, notes, at) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  if (!over || typeof over !== 'object' || Array.isArray(over)) return out;
  for (const key of Object.keys(base)) {
    if (!(key in over)) continue;
    const want = base[key], got = over[key];
    const where = at ? at + '.' + key : key;
    // A null default (screens) accepts anything but undefined, since its
    // whole point is that the shape is not fixed.
    if (want === null) { out[key] = got === undefined ? null : got; continue; }
    /*
      Null given for a field that has a default means "none", not "wrong".

      Ilay's instance says memoryDir: null, because his monitor must not pack
      Itzik's memory folder into its backups. The first version read that null
      as a type mismatch, kept the default, and his copy would have carried his
      father's memory files in every backup it made, with only a note in
      inst.notes to say so. The fields where null is a real answer are listed.
    */
    if (got === null && NULLABLE.has(key)) { out[key] = null; continue; }
    if (want !== null && typeof want === 'object' && !Array.isArray(want)) {
      // `"ntfy": "ily-in-..."` instead of the object it should be. Without
      // this the mismatch vanished into the recursion and left no note, so the
      // instance came up on Itzik's topics with nothing saying why.
      if (!got || typeof got !== 'object' || Array.isArray(got)) {
        notes.push(where + ': wrong type, keeping the default');
        continue;
      }
      out[key] = merge(want, got, notes, where);
      continue;
    }
    if (typeof got !== typeof want || (Array.isArray(want) !== Array.isArray(got))) {
      notes.push(where + ': wrong type, keeping the default');
      continue;
    }
    out[key] = got;
  }
  for (const key of Object.keys(over)) {
    if (!(key in base)) notes.push((at ? at + '.' : '') + key + ': unknown field, ignored');
  }
  return out;
}

// A topic name as ntfy accepts it. Anything else, a comma above all, would
// quietly turn one subscription into several.
const TOPIC_RE = /^[A-Za-z0-9_-]{1,64}$/;

/*
  The topics in use right now: the current one, plus the old one while its
  window is still open. The current one always comes first; senders treat it
  as the one that must succeed.
*/
function activeTopics(current, old, until, now) {
  const t = now === undefined ? Date.now() : now;
  const list = current ? [current] : [];
  if (old && old !== current && until && Date.parse(until) > t) list.push(old);
  return list;
}

function load() {
  const notes = [];
  let raw = null;
  /*
    ABAITZIK_INSTANCE_FILE points the loader at another file. The tests use it:
    they used to rewrite the real instance.json while other test files, run in
    parallel by node --test, were loading build.js, which then read a
    temporary data folder and failed. A test that edits shared state under a
    running suite is the same collision this repository keeps fixing in
    production, one level down.
  */
  const file = process.env.ABAITZIK_INSTANCE_FILE || path.join(ROOT, 'instance.json');
  try {
    if (fs.existsSync(file)) raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    notes.push('instance.json could not be read: ' + e.message);
  }
  const inst = merge(DEFAULTS, raw, notes, '');
  /*
    The topics come from data/keys.json when it has them.

    instance.json is committed, and both repositories are public. An ntfy
    topic is a password: whoever knows it can read what reaches the phone and
    publish into the inbox. So the committed file may leave the ntfy block and
    the mailbox out, and the real values live in data/keys.json, which is
    ignored by git and already holds them for the page payload. A value in
    keys.json wins over one in instance.json, so an instance that still
    carries topics in the clear can be cleaned without a code change.
  */
  // A copy, never the DEFAULTS object itself: merge() hands back the same
  // nested object when instance.json has no ntfy block, and writing the
  // topics into it made every later load() inherit them.
  inst.ntfy = { ...inst.ntfy };
  let keysLive = false;
  try {
    const kf = path.join(path.isAbsolute(inst.dataDir) ? inst.dataDir : path.join(ROOT, inst.dataDir), 'keys.json');
    const k = JSON.parse(fs.readFileSync(kf, 'utf8'));
    if (typeof k.ntfyIn === 'string' && k.ntfyIn) {
      inst.ntfy.in = k.ntfyIn;
      keysLive = typeof k.ntfyLive === 'string' && !!k.ntfyLive;
      inst.ntfy.live = keysLive ? k.ntfyLive : k.ntfyIn + '-live';
    }
    if (typeof k.ntfyOut === 'string' && k.ntfyOut) inst.ntfy.out = k.ntfyOut;
    if (typeof k.mail === 'string' && k.mail) inst.mailbox = k.mail;
    /*
      A rotation window. 30.9: the topics were replaced, and for a while the
      old ones must keep working: a page still open on his phone publishes to
      the old inbound topic, and his ntfy app is subscribed to the old
      outbound one until he adds the new. keys.json then carries ntfyInOld /
      ntfyOutOld and an ISO time until which they are honoured. inTopics() and
      outTopics() below decide at the moment of use, so a listener that runs
      past the deadline drops the old topic on its next connection.
    */
    for (const [key, field] of [['ntfyInOld', 'inOld'], ['ntfyOutOld', 'outOld']]) {
      const v = k[key], until = k[key + 'Until'];
      if (typeof v === 'string' && TOPIC_RE.test(v) && typeof until === 'string' && !isNaN(Date.parse(until))) {
        inst.ntfy[field] = v;
        inst.ntfy[field + 'Until'] = until;
      }
    }
  } catch (e) { /* no keys.json: no topics, see DEFAULTS */ }
  if (!inst.ntfy.in || !inst.ntfy.out) {
    notes.push('ntfy: no topic in data/keys.json, there is no channel until it is filled in');
  }
  /*
    The heartbeat topic follows the inbound one unless it is spelled out.

    Without this, a second instance that sets only `ntfy.in` inherits Itzik's
    `live` topic from the defaults, and both monitors pulse onto his channel.
    The page reads that channel to decide whether its listener is alive, so his
    indicator would go green off Ilay's heartbeat and stay green through his
    own listener being down. Silent, and exactly backwards.
  */
  const gaveIn = raw && raw.ntfy && typeof raw.ntfy.in === 'string';
  const gaveLive = raw && raw.ntfy && typeof raw.ntfy.live === 'string';
  if (gaveIn && !gaveLive && !keysLive) inst.ntfy.live = inst.ntfy.in + '-live';
  // Called at the moment of use, never cached: the rotation window closes by
  // the clock, not by a restart.
  inst.inTopics = (now) => activeTopics(inst.ntfy.in, inst.ntfy.inOld, inst.ntfy.inOldUntil, now);
  inst.outTopics = (now) => activeTopics(inst.ntfy.out, inst.ntfy.outOld, inst.ntfy.outOldUntil, now);
  inst.isDefault = raw === null;
  inst.notes = notes;
  // The one derived value, because every caller that wants the data folder
  // wants it absolute and would otherwise join it against its own __dirname.
  inst.dataPath = path.isAbsolute(inst.dataDir)
    ? inst.dataDir : path.join(ROOT, inst.dataDir);
  // 23.11.2026: the language the owner chose in Settings (lib/monitor-lang.js) wins over instance.json.
  try { const l = require('./monitor-lang.js').read(inst.dataPath); if (l !== null) inst.lang = l; } catch (e) { /* instance.json decides */ }
  return inst;
}

module.exports = load();
module.exports.DEFAULTS = DEFAULTS;
module.exports.load = load;
module.exports.activeTopics = activeTopics;
