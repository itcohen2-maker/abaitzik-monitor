'use strict';
/*
  2.12.2026, Itzik: "לעשות לי צירוף גם במערכת, ב CRM של הלידים, מאיזה תמונה קטנה, מאיזה פרסומת זה הגיע".
  A small picture of every IT Solution ad from the last 120 days, by its ref (?ref=... in the ad's link, or the
  last "· ref" in the ad's name), any status, so a lead from a paused ad still shows its ad.
  Writes data/status/ad-thumbs.json { <ref>: { ad, name, status, img: data:image/...;base64 } }.
  build.js puts adImg and adName on every lead row whose ref is there, and the lead card shows them.
  Plain code, no model. Run: node ad-thumbs.js   (cron of monitor, every 30 minutes)
*/
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'data', 'status', 'ad-thumbs.json');
const TOKEN = '/home/monitor/.fb-ads-token-itsolution';
const ACT = 'act_191762840889782';
const G = 'https://graph.facebook.com/v23.0/';
const DAYS = 120;

async function graph(p, tk) {
  const r = await fetch(G + p + (p.includes('?') ? '&' : '?') + 'access_token=' + encodeURIComponent(tk));
  const j = await r.json(); if (j.error) throw new Error(j.error.message); return j;
}
// 10.12.2026, Itzik: "שזה יראה לי את הפרסומת שממנה הוא הגיע, איזה דף". The page the ad sends to: the link
// with ?ref= first, else the first link to one of his sites, else the first link at all.
function pageOf(ad) {
  const us = (JSON.stringify(ad.creative || {}).match(/https?:\/\/[^"\s\\]+/g) || []).filter((u) => !/fbcdn|facebook\.com|fbsbx|instagram\.com/.test(u));
  return us.find((u) => /[?&]ref=/.test(u)) || us.find((u) => /it-solution|abaitzik/.test(u)) || us[0] || '';
}
function refOf(ad) {
  const s = JSON.stringify(ad.creative || {});
  const m = s.match(/[?&]ref=([a-z0-9-]{2,40})/i);
  if (m) return m[1].toLowerCase();
  const parts = String(ad.name || '').split('·').map((x) => x.trim());
  const last = parts[parts.length - 1] || '';
  return /^[a-z0-9-]{2,40}$/i.test(last) ? last.toLowerCase() : '';
}
async function main() {
  const tk = fs.readFileSync(TOKEN, 'utf8').trim();
  let old = {}; try { old = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) {}
  const since = Math.floor((Date.now() - DAYS * 864e5) / 1000);
  const f = encodeURIComponent(JSON.stringify([{ field: 'created_time', operator: 'GREATER_THAN', value: since }]));
  let p = ACT + '/ads?fields=id,name,effective_status,created_time,creative.thumbnail_width(320).thumbnail_height(320){thumbnail_url,image_url,object_story_spec,asset_feed_spec{link_urls},title}&limit=100&filtering=' + f;
  const ads = [];
  while (p) { const j = await graph(p, tk); ads.push(...(j.data || [])); p = j.paging && j.paging.next ? j.paging.next.replace(/^https:\/\/graph\.facebook\.com\/v[0-9.]+\//, '') /* 10.12: Meta answers next in a newer version (v27), so G alone did not match */.replace(/&?access_token=[^&]*/, '') : null; }
  // newest ad wins a shared ref; a running one wins over a paused one
  ads.sort((a, b) => (a.effective_status === 'ACTIVE') - (b.effective_status === 'ACTIVE') || String(a.created_time).localeCompare(String(b.created_time)));
  const out = {};
  for (const ad of ads) {
    const ref = refOf(ad); const u = ad.creative && ad.creative.thumbnail_url;
    if (!ref || !u) continue;
    let img = old[ref] && old[ref].ad === ad.id && old[ref].w === 320 ? old[ref].img : '';
    if (!img) {
      try { const r = await fetch(u); if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); if (b.length < 90000) img = 'data:' + (r.headers.get('content-type') || 'image/jpeg').split(';')[0] + ';base64,' + b.toString('base64'); } } catch (e) {}
    }
    if (img) out[ref] = { ad: ad.id, name: ad.name, status: ad.effective_status, img, w: 320, url: pageOf(ad), title: String((ad.creative && ad.creative.title) || '').trim().slice(0, 200) };
  }
  // 3.12.2026: a sharp strip per ref for the WhatsApp lead alert (ad-banner.py), data/status/ad-wa/<ref>-<ad>.jpg. Made once per ad.
  const WAD = path.join(__dirname, 'data', 'status', 'ad-wa'); fs.mkdirSync(WAD, { recursive: true });
  for (const ad of ads) {
    const ref = refOf(ad); if (!ref || !out[ref] || out[ref].ad !== ad.id) continue;
    const f = path.join(WAD, ref + '-' + ad.id + '.jpg'); if (fs.existsSync(f)) { out[ref].wa = path.basename(f); continue; }
    const u = (ad.creative && (ad.creative.image_url || ad.creative.thumbnail_url)) || ''; if (!u) continue;
    try {
      const r = await fetch(u); if (!r.ok) continue;
      const t = f + '.src'; fs.writeFileSync(t, Buffer.from(await r.arrayBuffer()));
      require('child_process').execFileSync('python3', [path.join(__dirname, 'ad-banner.py'), t, f], { timeout: 30000 }); fs.unlinkSync(t);
      out[ref].wa = path.basename(f);
    } catch (e) { console.error('ad-wa ' + ref + ': ' + e.message); }
  }
  const tmp = OUT + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(out)); fs.renameSync(tmp, OUT);
  console.log(new Date().toISOString() + ' ad-thumbs: ' + Object.keys(out).length + ' refs from ' + ads.length + ' ads');
}
main().catch((e) => { console.error('ad-thumbs: ' + e.message); process.exit(1); });
