'use strict';
// 31.12.2026, Itzik: football from the server is a backup for when his PC is cut off, so it runs only when
// his own message opens with the word "כדורגל". Any other message gets nothing from here.
const fs = require('fs');
const BRIEF = '/home/monitor/football-tasks/kit/BRIEF.md';
// The page and the WhatsApp bridge put the kind on the first line ("וואטסאפ\nכדורגל"), so the word is looked for at the
// start of a line under one of his own kinds. A lead ("ליד דרך ...") that mentions football never counts.
const KIND = /^\s*(?:וואטסאפ|הודעה|הערה|שיחה|בקשה|משימה|שאלה|הקלטה)\s*[:：]?\s*/;
const WORD = /^[\s\u200e\u200f"״]*(?:🎙️[^:：]*[:：]\s*)?["״]?כדורגל(?![א-ת])/;
function isAsk(text) {
  const lines = String(text || '').split('\n');
  if (WORD.test(lines[0]) || (KIND.test(lines[0]) && WORD.test(lines[0].replace(KIND, '')))) return true;
  return KIND.test(lines[0]) && lines.slice(1).some((l) => WORD.test(l));
}
function hit(list) { return (list || []).some((m) => isAsk(m && m.text) || WORD.test(String((m && m.note) || '').replace(/^\s*תמלול:\s*/, ''))) && fs.existsSync(BRIEF); }
function promptLines(list) {
  return hit(list) ? ['הודעה שמתחילה ב"כדורגל" היא עבודת הכדורגל של מוטי. לפני הכל קוראים את ' + BRIEF + ' ועובדים בדיוק לפיו.', ''] : [];
}
module.exports = { hit, promptLines };
