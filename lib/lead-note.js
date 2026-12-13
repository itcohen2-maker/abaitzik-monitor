'use strict';
/*
  13.12.2026 (Itzik): a note or a follow up written on a lead's card was not saved. The card sends
  "ליד [<id>]: הערה <text>" and "ליד [<id>]: צעד הבא | <label> | <YYYY-MM-DD or ->", and the session that got the message
  had to find the record and write it. Now the listener writes it here, with no model and silently:
  the note is appended to the record's note, the follow up sets next and nextAt. Only these fields and updatedAt change.
*/
const fs = require('fs');
const path = require('path');

const NOTE_RE = /^\s*ליד \[([^\]\s]{1,120})\]\s*:\s*הערה\s+([\s\S]{1,4000})$/;
const NEXT_RE = /^\s*ליד \[([^\]\s]{1,120})\]\s*:\s*צעד הבא\s*\|\s*([^|]{1,80}?)\s*\|\s*(\d{4}-\d{2}-\d{2}|-)?\s*$/;

function parse(text) {
  const s = String(text || '').replace(/\n\s*קוד[^\n]*$/, '');
  let m = NOTE_RE.exec(s);
  if (m) return { id: m[1], kind: 'note', note: m[2].trim() };
  m = NEXT_RE.exec(s);
  if (m) return { id: m[1], kind: 'next', next: m[2].trim(), nextAt: m[3] && m[3] !== '-' ? m[3] : '' };
  return null;
}

function apply(dataPath, p, now) {
  const dir = path.join(dataPath, 'biz', 'biz');
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch (e) { /* none */ }
  for (const f of files) {
    const fp = path.join(dir, f);
    let r;
    try { r = JSON.parse(fs.readFileSync(fp, 'utf8')); } catch (e) { continue; }
    if (!r || r.id !== p.id) continue;
    if (p.kind === 'note') r.note = r.note ? r.note + '\n' + p.note : p.note;
    else { r.next = p.next; r.nextAt = p.nextAt; }
    r.updatedAt = new Date(now || Date.now()).toISOString();
    fs.writeFileSync(fp, JSON.stringify(r, null, 2), 'utf8');
    return { ok: true, reply: p.kind === 'note' ? 'ההערה נשמרה בליד.' : 'הצעד הבא נשמר בליד.' };
  }
  return { ok: false, reply: 'לא מצאתי את הליד.' };
}

module.exports = { parse, apply };
