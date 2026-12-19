'use strict';
/*
  19.12.2026, Itzik ("תקן"): the daily campaign check was counted by a model on the PC, and it was wrong.
  Meta returns the same lead under several action types (lead, onsite_web_lead, offsite_conversion.fb_pixel_lead...),
  the model added them up (56 instead of 28) and mixed in paused ads. The numbers are now computed here, on the server.
  Read only: no ad is ever changed from this file.
  Usage: node camp-numbers.js          writes the report to his chat, mails it and pushes
         node camp-numbers.js --dry    prints it only
*/
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const HERE = __dirname;
const ACCOUNT = 'act_191762840889782';
const TOKEN = '/home/monitor/.fb-ads-token-itsolution';
const KILL_AT = 100;   // campaign-kill-rule.js: link clicks without a lead
const MIN_IMP = 1000;  // below this an ad has not been shown enough to judge

// One action type only. The others are the same event under another name.
const pixelLeads = (ins) => Number((((ins || {}).actions || []).find((a) => a.action_type === 'offsite_conversion.fb_pixel_lead') || {}).value || 0);
const nums = (ins) => ({ spend: Number((ins || {}).spend || 0), clicks: Number((ins || {}).inline_link_clicks || 0), imp: Number((ins || {}).impressions || 0), pixel: pixelLeads(ins) });
function adRef(ad) {
  const o = ((ad.creative || {}).object_story_spec) || {};
  const d = o.video_data || o.link_data || {};
  const link = (((d.call_to_action || {}).value || {}).link) || d.link || '';
  return (/[?&]ref=([^&#]+)/.exec(link) || [])[1] || '';
}
// Only real records: a backup such as x.json.bak-9.12 is the same person again.
function readLeads(dir) {
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch (e) { return null; }
  }).filter((r) => r && r.kind === 'lead' && !r.test);
}
const leadRef = (r) => String(r.ref || '').split(' ')[0];
function chatCounts(events, refs, from) {
  const s = { open: new Set(), wa: new Set(), sent: new Set(), more: new Set() };
  events.forEach((e) => {
    if (e.bot || e.p !== 'chat' || !refs.has(e.r) || e.t < from || !/^(Facebook|Instagram)$/.test(e.app || '') || /HeadlessChrome/.test(e.ua || '')) return;
    const x = String(e.x || '').split('|')[0];
    if (x === '01_open') s.open.add(e.v);
    if (x === '03_wa' || (e.e === 'cta' && x === 'wa')) s.wa.add(e.v);
    if (x === '05_sent') s.sent.add(e.v);
    if (x === '02_more') s.more.add(e.v);
  });
  return { open: s.open.size, wa: s.wa.size, sent: s.sent.size, more: s.more.size };
}
const sum = (rows, k, f) => rows.reduce((a, r) => a + r[k][f], 0);
const money = (n) => (Math.round(n * 100) / 100).toLocaleString('en-US') + ' ₪';

function report(rows, chat) {
  const L = [];
  if (!rows.length) return 'הבדיקה היומית של הקמפיין: אין עכשיו אף מודעה פעילה.';
  const byRef = {}; rows.forEach((r) => { if (r.ref) byRef[r.ref] = r.leads; });
  const leads = Object.values(byRef).reduce((a, b) => a + b, 0);
  const spend = sum(rows, 'all', 'spend');
  L.push('📣 הבדיקה היומית של הקמפיין', 'רק מודעות פעילות, מהיום שכל אחת עלתה. ' + rows.length + ' מודעות.', '');
  L.push('סך הכל: ' + money(spend) + ', ' + sum(rows, 'all', 'clicks') + ' לחיצות, ' + leads + ' לידים ברשימה שלנו' + (leads ? ', ' + money(spend / leads) + ' לליד' : '') + '.');
  L.push('אתמול: ' + money(sum(rows, 'day', 'spend')) + ', ' + sum(rows, 'day', 'clicks') + ' לחיצות.');
  L.push('7 ימים אחרונים: ' + money(sum(rows, 'week', 'spend')) + ', ' + sum(rows, 'week', 'clicks') + ' לחיצות.');
  L.push('הפיקסל של מטא ספר ' + sum(rows, 'all', 'pixel') + '. הוא סופר גם לחיצה על כפתור הוואטסאפ, ולכן זה לא מספר הפונים.', '');
  const groups = {}; rows.forEach((r) => { (groups[r.campaign] = groups[r.campaign] || []).push(r); });
  Object.keys(groups).forEach((c) => {
    L.push('קמפיין: ' + c);
    groups[c].sort((a, b) => b.all.spend - a.all.spend).forEach((r) => {
      L.push('• ' + (r.ref || r.name) + ': ' + money(r.all.spend) + ', ' + r.all.clicks + ' לחיצות, ' + (r.ref ? r.leads + ' לידים' : 'אין סימון, אי אפשר לשייך לידים'));
    });
    L.push('');
  });
  L.push('הצ׳אט באתר, מהמודעות האלה: ' + chat.open + ' פתחו, ' + chat.wa + ' לחצו על וואטסאפ, ' + chat.more + ' ביקשו לשמוע עוד, ' + chat.sent + ' שלחו טופס.', '');
  const tips = [];
  const best = rows.filter((r) => r.leads > 0).sort((a, b) => b.leads - a.leads)[0];
  if (best) tips.push('להשאיר את ' + (best.ref || best.name) + ', היא מביאה הכי הרבה לידים (' + best.leads + ').');
  rows.filter((r) => r.ref && !r.leads).forEach((r) => {
    if (r.all.clicks >= KILL_AT / 2) tips.push(r.ref + ': ' + r.all.clicks + ' לחיצות בלי ליד. ב ' + KILL_AT + ' כלל העצירה יוריד אותה לבד.');
    else if (!r.all.clicks && r.all.imp >= MIN_IMP) tips.push('לשקול עצירה של ' + r.ref + ': ' + r.all.imp + ' חשיפות ואף לחיצה. רק באישור שלך.');
  });
  const young = rows.filter((r) => !r.leads && r.all.clicks < KILL_AT / 2 && r.all.imp < MIN_IMP).map((r) => r.ref || r.name);
  if (young.length) tips.push('מוקדם לשפוט, פחות מ ' + MIN_IMP + ' חשיפות: ' + young.join(', ') + '.');
  L.push('מה מציעים:');
  (tips.length ? tips : ['אין מה לשנות היום.']).forEach((t) => L.push('• ' + t));
  L.push('', 'לא שיניתי שום מודעה.');
  return L.join('\n');
}

async function get(p, q, token) {
  let last;
  for (let i = 0; i < 4; i++) {
    if (i) await new Promise((r) => setTimeout(r, i * 15000));
    try {
      const u = new URL('https://graph.facebook.com/v23.0/' + p);
      Object.keys(q).forEach((k) => u.searchParams.set(k, q[k]));
      u.searchParams.set('access_token', token);
      const j = await (await fetch(u, { signal: AbortSignal.timeout(30000) })).json();
      if (j.error) throw new Error(j.error.message);
      return j;
    } catch (e) { last = e; }
  }
  throw last;
}
async function collect() {
  const token = fs.readFileSync(TOKEN, 'utf8').replace(/^\uFEFF/, '').trim();
  const active = JSON.stringify([{ field: 'effective_status', operator: 'IN', value: ['ACTIVE'] }]);
  const ads = []; let after = '';
  do {
    const j = await get(ACCOUNT + '/ads', Object.assign({ fields: 'id,name,created_time,campaign{name},creative{object_story_spec}', filtering: active, limit: '100' }, after ? { after } : {}), token);
    ads.push(...(j.data || [])); after = j.paging && j.paging.next ? j.paging.cursors.after : '';
  } while (after);
  const leads = readLeads(path.join(HERE, 'data', 'biz', 'biz'));
  const rows = await Promise.all(ads.map(async (ad) => {
    const one = async (preset) => nums((await get(ad.id + '/insights', { fields: 'spend,impressions,inline_link_clicks,actions', date_preset: preset }, token)).data[0]);
    const ref = adRef(ad);
    const [all, day, week] = await Promise.all([one("maximum"), one("yesterday"), one("last_7d")]);
    return { name: ad.name, campaign: (ad.campaign || {}).name || '', ref, from: Date.parse(ad.created_time), all, day, week, leads: ref ? leads.filter((r) => leadRef(r) === ref).length : 0 };
  }));
  const events = JSON.parse(fs.readFileSync(path.join(HERE, 'data', 'views', 'events.json'), 'utf8'));
  const chat = chatCounts(events, new Set(rows.map((r) => r.ref).filter(Boolean)), Math.min(...rows.map((r) => r.from)));
  return { rows, chat };
}
// Straight from the server over SMTP. mailme.js goes through FormSubmit, which answered with a block page on 19.12 and still exited 0.
async function mail(text) {
  let to = "";
  try { to = require("./data/private-ids.json").owner || ""; } catch (e) { /* reported below */ }
  if (!to) { console.error("mail: no address"); return false; }
  let r = {};
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((x) => setTimeout(x, 20000));
    r = await require("./lib/mailer.js").send(path.join(HERE, "data"), { to, subject: "📣 הבדיקה היומית של הקמפיין", text });
    if (r.ok) { console.log("mail sent"); return true; }
  }
  console.error("mail failed: " + r.error);
  return false;
}
async function main() {
  const dry = process.argv.includes('--dry');
  let text, ok = true;
  try { const d = await collect(); text = report(d.rows, d.chat); }
  catch (e) { ok = false; console.error(String(e.message || e)); text = 'הבדיקה היומית של הקמפיין לא הצליחה היום: לא הצלחתי לקרוא את הנתונים אחרי 4 ניסיונות. אין מספרים היום, ולא שיניתי שום מודעה.'; }
  if (dry) { console.log(text); process.exitCode = ok ? 0 : 1; return; }
  const d = new Date();
  const stamp = d.toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  fs.writeFileSync(path.join(HERE, 'data', 'chat', 'chat', stamp + '-claude-camp-daily.json'), JSON.stringify({ at: d.toISOString(), from: 'claude', re: 'campaign-daily', text }, null, 1), 'utf8');
  const run = (args, opt) => { try { console.log(String(execFileSync(process.execPath, args, Object.assign({ cwd: HERE, timeout: 300000 }, opt))).slice(-200)); } catch (e) { console.error(args[0] + ' failed: ' + e.message); ok = false; } };
  if (!(await mail(text))) ok = false;
  run(['push.js', 'campaign daily numbers']);
  process.exitCode = ok ? 0 : 1;
}
if (require.main === module) main();
module.exports = { mail, pixelLeads, nums, adRef, readLeads, chatCounts, report };
