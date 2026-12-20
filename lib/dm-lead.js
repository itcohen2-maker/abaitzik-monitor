'use strict';
/*
  18.12.2026, Itzik: "לשים איזה בודק או לכתוב בקוד שהדבר הזה לא יקרה עוד פעם". The board said 10 new leads and only
  one was real: the scanner began to read the private messages of itsolution.ai, and every person who wrote there
  (asking for the text of a reel, "חשוד", a dot) became a lead.
  Two guards, rules only, no model (a stranger's words never reach a session):
  1. why(f): '' when the message is a lead, otherwise why it is not. When in doubt about a real sentence it IS a lead.
  2. burst(list): many new people with no phone in one scan is a new source or a reel that took off, not leads.
  What is held is written to data/status/dm-held.json, so nothing disappears. The next message of a held person is
  checked again, and a question about work or a phone number makes the lead then.
*/
const fs = require('fs');
const path = require('path');

const PHONE = /(?:\+?972[- ]?|0)5\d[- ]?\d{3}[- ]?\d{4}/;
// about work with us: always a lead, also when the message mentions a reel
const WORK = /מחיר|כמה (?:זה )?(?:עול|כסף)|עלות|תקציב|הצעת|פרויקט|פרוייקט|אפליקצי|אתר(?:\s|$|ים)|מערכת|לבנות|תבנ|בונים|שתבנ|לפתח|פיתוח|עסק|לקוחות|פגיש|לדבר|שיחה|טלפון|להתקשר|תתקשר|תחזור|תחזרו|ו?ואטסאפ|וואצאפ|פרטים|מעוניי|מתעניי|שירות|אוטומצי|רעיון|base44|lovable|price|cost|website|\bapp\b|project|interested|business|quote/i;
// asking for what a reel offered
const CONTENT = /נוסח|טקסט|קישור|לינק|פרומ[פט]ט|פרומט|תמלול|תוסף|תוספים|אפקט|מדריך|קובץ|חשוד|שלח(?:ו)? לי את ה|following|עוקבת?(?:\s|$)|\blink\b|\bprompt\b/i;

function why(f) {
  const t = String((f && f.text) || '').trim();
  // 18.12.2026, jasdeep.ai: we commented on HIS reel to get a guide, his bot wrote to us and the board called him a lead.
  // Only an automation can send a message with buttons, so a person who sent one runs a bot we answered (lead-scan.js sets bot).
  if (f && f.bot && !f.phone) return 'מערכת אוטומטית של יוצר אחר, אנחנו פנינו אליו';
  if ((f && f.phone) || PHONE.test(t) || WORK.test(t)) return '';
  if (CONTENT.test(t)) return 'ביקש את מה שהובטח בסרטון';
  // Messenger chats and Facebook comments come mostly from our own ads, so there a short "היי" stays a lead.
  // 20.12.2026: 49 people wrote "משחק" under the Instagram ad of the game reel. That is the bot's keyword, it answers them in private.
  if (!f || (f.src !== 'ig-dm' && f.src !== 'ig-comment')) return '';
  const words = t.split(/\s+/).filter((w) => /[A-Za-z\u0590-\u05FF]{2}/.test(w));
  if (!words.length) return 'אין טקסט בהודעה';
  if (words.length <= 2) return 'מילה או שתיים, בלי בקשה';
  return '';
}

const BURST = 5;
// the new people of one scan, already after why(): true when there are too many without a phone
function burst(list) { return list.filter((f) => !f.phone && f.src !== 'leadform').length >= BURST; }

function file(dataPath) { return path.join(dataPath, 'status', 'dm-held.json'); }
function read(dataPath) { try { return JSON.parse(fs.readFileSync(file(dataPath), 'utf8')); } catch (e) { return { held: {} }; } }
// hold(dataPath, f, reason) -> true when this message was not held before
function hold(dataPath, f, reason) {
  const o = read(dataPath); o.held = o.held || {};
  const was = o.held[f.key], text = String(f.text || '').slice(0, 200);
  if (was && was.text === text && was.why === reason) return false;
  o.held[f.key] = { name: f.name || '', src: f.src, text, at: f.at || '', why: reason, heldAt: new Date().toISOString() };
  const ks = Object.keys(o.held).sort((a, b) => (o.held[a].heldAt < o.held[b].heldAt ? -1 : 1));
  while (ks.length > 300) delete o.held[ks.shift()];
  fs.mkdirSync(path.dirname(file(dataPath)), { recursive: true });
  fs.writeFileSync(file(dataPath) + '.tmp', JSON.stringify(o, null, 1), 'utf8'); fs.renameSync(file(dataPath) + '.tmp', file(dataPath));
  return true;
}

module.exports = { why, burst, BURST, hold, read };
