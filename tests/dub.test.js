'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dub = require('../lib/dub.js');
const { createUploadServer } = require('../lib/upload-server.js');
const { tail } = require('../lib/dub-ui.js');

const ORIGIN = 'https://page.example';
const CODE = '4821';
const WAV = Buffer.from('fake-audio-bytes-for-the-test-only');

function dataDir() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'dub-'));
  const data = path.join(base, 'data');
  fs.mkdirSync(path.join(data, 'dub', 'scripts'), { recursive: true });
  return { base, data, scripts: path.join(data, 'dub', 'scripts') };
}

test('scripts load from json and from plain text, newest first, json wins over text', () => {
  const d = dataDir();
  fs.writeFileSync(path.join(d.scripts, 'a1.json'), JSON.stringify({ id: 'a1', title: 'סרטון א', lines: ['משפט אחד.', '  משפט שני  ', ''] }));
  fs.writeFileSync(path.join(d.scripts, 'b2-record.txt'), '# סרטון ב\nשורה ראשונה\n\nשורה שנייה\r\n');
  fs.writeFileSync(path.join(d.scripts, 'a1.txt'), 'לא ייבחר\n');
  fs.writeFileSync(path.join(d.scripts, 'bad name.json'), '{"lines":["x"]}');
  fs.writeFileSync(path.join(d.scripts, 'empty.txt'), '\n\n');
  const list = dub.loadScripts(d.data);
  assert.deepStrictEqual(list.map((s) => s.id).sort(), ['a1', 'b2']);
  const a = dub.findScript(d.data, 'a1');
  assert.strictEqual(a.title, 'סרטון א');
  assert.deepStrictEqual(a.lines, ['משפט אחד.', 'משפט שני']);
  const b = dub.findScript(d.data, 'b2');
  assert.strictEqual(b.title, 'סרטון ב');
  assert.deepStrictEqual(b.lines, ['שורה ראשונה', 'שורה שנייה']);
  fs.rmSync(d.base, { recursive: true, force: true });
});

test('a take keeps the newest as <n>.<ext> and older ones as <n>.take-N.<ext>; completion is announced once', () => {
  const d = dataDir();
  fs.writeFileSync(path.join(d.scripts, 'v.json'), JSON.stringify({ id: 'v', title: 'וידאו', lines: ['א', 'ב'] }));
  assert.throws(() => dub.saveTake(d.data, 'nope', 1, 'audio/mp4', WAV), (e) => e.status === 404);
  assert.throws(() => dub.saveTake(d.data, 'v', 3, 'audio/mp4', WAV), (e) => e.status === 404);
  assert.throws(() => dub.saveTake(d.data, 'v', 1, 'text/plain', WAV), (e) => e.status === 415);
  assert.throws(() => dub.saveTake(d.data, 'v', 1, 'audio/mp4', Buffer.alloc(0)), (e) => e.status === 400);

  const r1 = dub.saveTake(d.data, 'v', 1, 'audio/mp4;codecs=mp4a.40.2', WAV);
  assert.strictEqual(r1.ext, 'm4a');
  assert.strictEqual(r1.recorded, 1);
  assert.strictEqual(r1.justDone, false);
  assert.ok(fs.existsSync(path.join(d.data, 'dub', 'v', '1.m4a')));

  // A new take in another format: the old one moves to 1.take-1.m4a, the new one is 1.webm.
  dub.saveTake(d.data, 'v', 1, 'audio/webm;codecs=opus', Buffer.from('second'));
  assert.ok(fs.existsSync(path.join(d.data, 'dub', 'v', '1.webm')));
  assert.ok(fs.existsSync(path.join(d.data, 'dub', 'v', '1.take-1.m4a')));
  assert.ok(!fs.existsSync(path.join(d.data, 'dub', 'v', '1.m4a')));
  dub.saveTake(d.data, 'v', 1, 'audio/webm', Buffer.from('third'));
  assert.ok(fs.existsSync(path.join(d.data, 'dub', 'v', '1.take-2.webm')));

  const st = dub.videoState(d.data, 'v');
  assert.strictEqual(st.lines[0].takes, 3);
  assert.strictEqual(st.lines[1].recorded, false);

  const r2 = dub.saveTake(d.data, 'v', 2, 'audio/ogg', WAV);
  assert.strictEqual(r2.done, true);
  assert.strictEqual(r2.justDone, true);
  assert.ok(fs.existsSync(path.join(d.data, 'dub', 'v', 'done.json')));

  const again = dub.saveTake(d.data, 'v', 1, 'audio/mp4', WAV);
  assert.strictEqual(again.done, true);
  assert.strictEqual(again.justDone, false, 'a re-record does not announce the video a second time');

  const take = dub.takeFile(d.data, 'v', 1);
  assert.strictEqual(take.type, 'audio/mp4');
  assert.strictEqual(dub.takeFile(d.data, 'v', 5), null);
  assert.deepStrictEqual(dub.listVideos(d.data), [{ id: 'v', title: 'וידאו', total: 2, recorded: 2, done: true, closed: true, funnel: false }]);
  fs.rmSync(d.base, { recursive: true, force: true });
});

test('the dubbing routes: code first, only the tenant with dub: true, take in and take out', async () => {
  const d = dataDir();
  fs.writeFileSync(path.join(d.scripts, 'r.json'), JSON.stringify({ id: 'r', title: 'מסלול', lines: ['שורה אחת'] }));
  const announced = [];
  const up = createUploadServer({
    root: path.join(d.base, 'stage'),
    tenants: {
      abaitzik: { dataPath: d.data, origins: [ORIGIN], code: () => CODE, dub: true },
      other: { dataPath: d.data, origins: [ORIGIN], code: () => CODE },
    },
    log: () => {}, freeBytes: () => 1e12, now: () => Date.now(),
    onDubDone: (id, title) => announced.push(id + ':' + title),
  });
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + up.server.address().port;
  const H = { 'X-Monitor-Code': CODE };
  try {
    let r = await fetch(url + '/up/v1/abaitzik/dub', { headers: { 'X-Monitor-Code': '0000' } });
    assert.strictEqual(r.status, 401, 'a wrong code is refused');
    r = await fetch(url + '/up/v1/other/dub', { headers: H });
    assert.strictEqual(r.status, 404, 'a tenant without dub: true has no dubbing route');
    r = await fetch(url + '/up/v1/abaitzik/dub', { headers: { ...H, Origin: ORIGIN } });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual((await r.json()).videos.map((v) => v.id), ['r']);
    r = await fetch(url + '/up/v1/abaitzik/dub/..%2Fx', { headers: H });
    assert.strictEqual(r.status, 404, 'an id with a slash is refused');
    r = await fetch(url + '/up/v1/abaitzik/dub/r/1', { method: 'POST', headers: { ...H, 'Content-Type': 'text/plain' }, body: WAV });
    assert.strictEqual(r.status, 415);
    r = await fetch(url + '/up/v1/abaitzik/dub/r/1', { method: 'POST', headers: { ...H, 'Content-Type': 'audio/mp4' }, body: WAV });
    assert.strictEqual(r.status, 200);
    const body = await r.json();
    assert.strictEqual(body.justDone, true);
    assert.deepStrictEqual(announced, ['r:מסלול']);
    r = await fetch(url + '/up/v1/abaitzik/dub/r/1', { headers: H });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers.get('content-type'), 'audio/mp4');
    assert.deepStrictEqual(Buffer.from(await r.arrayBuffer()), WAV);
    r = await fetch(url + '/up/v1/abaitzik/dub/r', { headers: H });
    assert.strictEqual((await r.json()).recorded, 1);
  } finally {
    up.server.closeAllConnections();
    await new Promise((res) => up.server.close(res));
    fs.rmSync(d.base, { recursive: true, force: true });
  }
});

test('the dubbing sheet is drawn only for a monitor with dub: true', () => {
  assert.strictEqual(tail({ name: 'ily' }), '');
  assert.strictEqual(tail(null), '');
  const html = tail({ name: 'abaitzik', dub: true });
  assert.ok(html.indexOf('id="dubSheet"') > -1);
  assert.ok(html.indexOf('<script>') > -1 && html.indexOf('</script>') > -1);
  assert.ok(html.indexOf('`') === -1, 'no backtick leaks into the page');
});

test("2.12.2026: a script that promises to send in private is marked as needing a lead funnel", () => {
  const d = dataDir();
  fs.writeFileSync(path.join(d.scripts, "f-record.txt"), "# משפך\nשורה\nתגיבו כלים ואשלח לכם בפרטי את הרשימה.\n");
  fs.writeFileSync(path.join(d.scripts, "q-record.txt"), "# שאלה\nשורה\nתגיבו במילה אחת.\n");
  const m = Object.fromEntries(dub.listVideos(d.data).map((v) => [v.id, v.funnel]));
  assert.deepStrictEqual(m, { f: true, q: false });
});

test("a reference strip is listed and served from data/dub-ref, never from the takes folder", () => {
  const d = dataDir();
  fs.writeFileSync(path.join(d.scripts, "r.json"), JSON.stringify({ id: "r", title: "r", lines: ["א", "ב"] }));
  const dir = path.join(d.data, "dub-ref", "r");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ lines: [{ sec: 2, vibe: "v", shot: "s" }] }));
  fs.writeFileSync(path.join(dir, "1.m4a"), "x");
  const v = dub.videoState(d.data, "r");
  assert.deepStrictEqual(v.lines[0].ref, { sec: 2, vibe: "v", shot: "s", audio: true });
  assert.strictEqual(v.lines[1].ref, undefined);
  assert.strictEqual(v.recorded, 0);
  assert.strictEqual(dub.listVideos(d.data)[0].ref, true);
  assert.ok(dub.refFile(d.data, "r", 1));
  assert.strictEqual(dub.refFile(d.data, "r", 2), null);
  assert.strictEqual(dub.refFile(d.data, "../r", 1), null);
  fs.rmSync(d.base, { recursive: true, force: true });
});

test('13.12.2026: the text can be corrected before recording, and the hints follow their sentence', () => {
  const d = dataDir();
  fs.writeFileSync(path.join(d.scripts, 'e-record.txt'), '# ישן\nא\nב\nג\n');
  const ref = path.join(d.data, 'dub-ref', 'e'); fs.mkdirSync(ref, { recursive: true });
  fs.writeFileSync(path.join(ref, 'meta.json'), JSON.stringify({ section: 'law', lines: [{ sec: 1, shot: 'א' }, { sec: 2, shot: 'ב' }, { sec: 3, shot: 'ג' }] }));
  const v = dub.saveScript(d.data, 'e', { title: 'חדש', lines: ['א', 'ג  מתוקן', '', 'ד'], from: [1, 3, 2, 0] });
  assert.strictEqual(v.title, 'חדש');
  assert.deepStrictEqual(v.lines.map((l) => l.text), ['א', 'ג מתוקן', 'ד']);
  assert.deepStrictEqual(v.lines.map((l) => l.ref && l.ref.shot), ['א', 'ג', undefined]);
  assert.strictEqual(dub.listVideos(d.data)[0].section, 'law');
  assert.strictEqual(fs.readdirSync(path.join(d.scripts, '_bak')).length, 2, 'the old text and the old hints are kept');
  assert.throws(() => dub.saveScript(d.data, 'e', { lines: ['', ' '] }), (e) => e.status === 400);
  assert.throws(() => dub.saveScript(d.data, '../e', { lines: ['x'] }), (e) => e.status === 404);
  fs.rmSync(d.base, { recursive: true, force: true });
});

test('13.12.2026: a half recorded video needs reset, its takes move aside; a finished or built one is closed', () => {
  const d = dataDir();
  fs.writeFileSync(path.join(d.scripts, 'h.json'), JSON.stringify({ title: 'חצי', lines: ['א', 'ב'] }));
  dub.saveTake(d.data, 'h', 1, 'audio/mp4', WAV);
  assert.throws(() => dub.saveScript(d.data, 'h', { lines: ['א', 'ב2'], from: [1, 2] }), (e) => e.status === 409 && e.reason === 'has-takes');
  assert.strictEqual(dub.saveScript(d.data, 'h', { title: 'רק שם', lines: ['א', 'ב'], from: [1, 2] }).recorded, 1, 'a new title alone keeps the takes');
  const v = dub.saveScript(d.data, 'h', { lines: ['א', 'ב2'], from: [1, 2], reset: true });
  assert.strictEqual(v.recorded, 0);
  const old = fs.readdirSync(path.join(d.data, 'dub', '_old-edit'));
  assert.ok(fs.existsSync(path.join(d.data, 'dub', '_old-edit', old[0], '1.m4a')), 'the take is kept aside');
  dub.saveTake(d.data, 'h', 1, 'audio/mp4', WAV); dub.saveTake(d.data, 'h', 2, 'audio/mp4', WAV);
  assert.throws(() => dub.saveScript(d.data, 'h', { lines: ['x'], reset: true }), (e) => e.reason === 'closed');
  assert.throws(() => dub.deleteScript(d.data, 'h'), (e) => e.reason === 'closed');
  fs.writeFileSync(path.join(d.scripts, 'b-record.txt'), '# נבנה\nא\n');
  fs.writeFileSync(path.join(d.data, 'dub', 'built.json'), JSON.stringify({ b: 'עלה' }));
  assert.throws(() => dub.deleteScript(d.data, 'b'), (e) => e.reason === 'closed');
  assert.strictEqual(dub.listVideos(d.data).find((x) => x.id === 'b').built, 'עלה');
  fs.rmSync(d.base, { recursive: true, force: true });
});

test('13.12.2026: the edit and delete routes, behind the code; a deleted script is kept and logged', async () => {
  const d = dataDir();
  fs.writeFileSync(path.join(d.scripts, 'x-record.txt'), '# הצעה\nשורה\n');
  const up = createUploadServer({ root: path.join(d.base, 'stage'), tenants: { abaitzik: { dataPath: d.data, origins: [ORIGIN], code: () => CODE, dub: true } }, log: () => {}, freeBytes: () => 1e12, now: () => Date.now() });
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + up.server.address().port + '/up/v1/abaitzik/dub/x/';
  const go = (what, b, code) => fetch(url + what, { method: 'POST', headers: { 'X-Monitor-Code': code || CODE, 'Content-Type': 'application/json' }, body: typeof b === 'string' ? b : JSON.stringify(b) });
  try {
    assert.strictEqual((await go('delete', {}, '0000')).status, 401);
    assert.strictEqual((await go('script', '{bad')).status, 400);
    let r = await go('script', { title: 'הצעה', lines: ['שורה מתוקנת'], from: [1] });
    assert.strictEqual(r.status, 200);
    assert.strictEqual((await r.json()).lines[0].text, 'שורה מתוקנת');
    r = await go('delete', { replace: true });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(dub.listVideos(d.data), []);
    const del = path.join(d.scripts, '_deleted');
    assert.strictEqual(fs.readdirSync(del).filter((f) => /x-record\.txt$/.test(f)).length, 1);
    assert.strictEqual(JSON.parse(fs.readFileSync(path.join(del, 'log.json'), 'utf8'))[0].replace, true);
    assert.strictEqual((await go('delete', {})).status, 404);
  } finally {
    up.server.closeAllConnections();
    await new Promise((res) => up.server.close(res));
    fs.rmSync(d.base, { recursive: true, force: true });
  }
});
