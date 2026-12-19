'use strict';
/*
  19.12.2026, Itzik approved the split of private messages. Rules only, no model (a stranger's words never reach a session).
    hot    a phone number or a question about price: a lead on the board + a lead push
    warm   wrote in his own words about a real need, or answered a person (not the bot): 📋 לטיפול + push
    offer  a business proposal: 📋 לטיפול + push
    stuck  asked for what a reel promised and says it did not arrive: 📋 לטיפול, no push
    crowd  a keyword, a button, a reel with no text: the bot handles it, nothing is sent
  When in doubt about a real sentence it is warm.
*/
const D = require('./dm-lead.js');
const PHONE = /(?:\+?972[- ]?|0)5\d[- ]?\d{3}[- ]?\d{4}/;
const PRICE = /מחיר|כמה (?:זה |אתה |אתם )?(?:עול|כסף|לוקח|גובה)|עלות|תקציב|how much|\bprice\b/i;
const OFFER = /שיתופ?ף? פעולה|שיתופי פעולה|שת["״]?פ|\bcollab|partnership|sponsor/i;
const STUCK = /(?:לא|טרם) (?:נשלח|קי?בלתי|שלחת|הגיע|קיבלנו|שולח|עובד|נפתח)|עוד לא ק/;
const BUTTON = /^(?:following|שלח לי את (?:הנוסח|הטופס|הקישור|ההוראות)|send me the link|get started|להתחלה|תחילת העבודה)$/i;
const OWN = ['abaitzik', 'itsolution.ai', 'itsolution.global', 'candle.times'];
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// titles of the buttons we sent in this conversation: a click comes back as a message with the same words
function buttons(msgs) {
  const out = new Set();
  (msgs || []).forEach((m) => ((m.attachments && m.attachments.data) || []).forEach((a) => ((a.generic_template && a.generic_template.cta) || []).forEach((c) => out.add(norm(c.title)))));
  return out;
}
const isBot = (m) => ((m.attachments && m.attachments.data) || []).some((a) => a.generic_template);
// a person of ours wrote here (the bot writes templates; the late "חשוד" note is not a talk)
const talked = (msgs, mine) => (msgs || []).some((m) => mine(m) && norm(m.message) && !isBot(m) && !/ביקשת את נוסח/.test(m.message) && /[A-Za-z\u0590-\u05FF]{2}/.test(m.message));

// f: { who, texts:[...], plat, talk, bot, btn:Set } -> { kind, text }
function classify(f) {
  if (OWN.includes(String(f.who || '').toLowerCase())) return { kind: 'crowd', text: '' };
  const texts = (f.texts || []).map(norm).filter((t) => t && !BUTTON.test(t) && !(f.btn && f.btn.has(t)));
  const text = texts.join(' · ');
  const media = (f.texts || []).some((t) => !norm(t));
  const r = (kind) => ({ kind, text });
  if (f.bot) return r('crowd');
  if (PHONE.test(text)) return r('hot');
  if (OFFER.test(text)) return r('offer');
  if (PRICE.test(text)) return r('hot');
  const words = text.split(/\s+/).filter((w) => /[A-Za-z\u0590-\u05FF]{2}/.test(w)).length;
  if (STUCK.test(text) && words <= 12) return r('stuck');
  if (f.talk && (text || media)) return r('warm');
  if (!text) return r('crowd');
  if (words >= 8) return r('warm');
  return r(D.why({ src: f.plat === 'messenger' ? 'messenger' : 'ig-dm', text }) ? 'crowd' : 'warm');
}
module.exports = { classify, buttons, isBot, talked, PHONE };
