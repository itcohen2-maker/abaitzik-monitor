'use strict';
/*
  16.11.2026: the wa-bridge delivered one message twice, 22 seconds apart (two ids, the same text).
  The session of the first copy answered it; the second copy had no answer of its own, so the
  session-end check reported "הודעה נשארה בלי תשובה" and sent it back to the queue. He asked once.
  A repeat of a message that is already answered, sent within 10 minutes with the same text, is the
  same request, so it counts as answered by its twin.

  1.12.2026: one tap in the monitor's lead card sent two lines from one notification ("ליד להעברה" and
  "תסנן את המודעה ..."). They have different text but the same "(ההקשר: ...)" tail and arrived one
  second apart. The session answered the second; the first was reported as missed and sent back to
  the queue. Two auto lines from the same notification within 2 minutes are one request.
*/
const WINDOW_MS = 10 * 60 * 1000;
const CTX_WINDOW_MS = 2 * 60 * 1000;
const norm = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const ctxOf = (t) => { const s = norm(t); const i = s.indexOf('(ההקשר:'); return i >= 0 ? s.slice(i) : ''; };

// records: chat records (id, from, text, at). answered: Set of ids that have an answer of mine.
// Returns the ids of his messages that are repeats of an already answered message.
function twinIds(records, answered) {
  const out = new Set();
  const mine = (records || []).filter((m) => m && m.from === 'itzik' && m.id && norm(m.text) && m.at);
  mine.forEach((m) => {
    if (answered.has(m.id)) return;
    const t = Date.parse(m.at);
    const twin = mine.some((o) => {
      if (o.id === m.id || !answered.has(o.id)) return false;
      const gap = Math.abs(Date.parse(o.at) - t);
      if (norm(o.text) === norm(m.text) && gap <= WINDOW_MS) return true;
      return !!(m.auto && o.auto && ctxOf(m.text) && ctxOf(o.text) === ctxOf(m.text) && gap <= CTX_WINDOW_MS);
    });
    if (twin) out.add(m.id);
  });
  return out;
}

module.exports = { twinIds };
