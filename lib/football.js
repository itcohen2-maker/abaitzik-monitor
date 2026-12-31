'use strict';
// 31.12.2026, Itzik: football from the server is a backup for when his PC is cut off, so it runs only when
// his own message opens with the word "כדורגל". Any other message gets nothing from here.
const fs = require('fs');
const BRIEF = '/home/monitor/football-tasks/kit/BRIEF.md';
const RE = /^\s*(?:(?:משימה|בקשה)\s*[:：]?\s*)?(?:🎙️[^:：\n]*[:：]\s*)?["״]?כדורגל(?![א-ת])/;
function hit(list) { return (list || []).some((m) => RE.test(String((m && m.text) || ''))) && fs.existsSync(BRIEF); }
function promptLines(list) {
  return hit(list) ? ['הודעה שמתחילה ב"כדורגל" היא עבודת הכדורגל של מוטי. לפני הכל קוראים את ' + BRIEF + ' ועובדים בדיוק לפיו.', ''] : [];
}
module.exports = { hit, promptLines };
