'use strict';
/*
  30.11.2026: YouTube asks the server to "confirm you're not a bot", so the chord app (chords-server.js)
  cannot download from there. When that happens it leaves a request in /home/monitor/chords-data/ytq,
  and this computer, which YouTube lets through, downloads the part and sends it back to ytin/.
  No Claude here: one ssh call a minute from pc-pull.js, and work only when a request is waiting.
*/
const fs = require('fs'), path = require('path'), os = require('os');
const { execFileSync } = require('child_process');

const KEY = path.join(os.homedir(), '.ssh', 'monitor_server').replace(/\\/g, '/');   // 10.12.2026: runs on both computers (User and itcoh)
const HOST = 'root@178.105.63.97';
const Q = '/home/monitor/chords-data/ytq';
const IN = '/home/monitor/chords-data/ytin';
const LOCK = path.join(os.tmpdir(), 'chords-yt-pull.lock');
const YTDLP = [
  path.join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Packages/yt-dlp.yt-dlp_Microsoft.Winget.Source_8wekyb3d8bbwe/yt-dlp.exe'),
  'yt-dlp',
].find((p) => p === 'yt-dlp' || fs.existsSync(p));
const FFDIR = (() => { try { const b = path.join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Packages/Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe');
  const d = fs.readdirSync(b).find((x) => /^ffmpeg-/.test(x)); return d ? path.join(b, d, 'bin') : null; } catch (e) { return null; } })();
// 10.12.2026: each run says "this computer can download from YouTube" (chords-server.js pcOn reads yt-seen-*.json)
const SEEN = '/home/monitor/abaitzik-monitor/data/status/yt-seen-' + os.hostname().toLowerCase().replace(/[^a-z0-9-]/g, '') + '.json';

function ssh(cmd, timeout) {
  return execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', HOST, cmd],
    { encoding: 'utf8', timeout: timeout || 30000, windowsHide: true });
}

function main() {
  // one at a time: a download can take longer than the minute between runs
  try {
    if (fs.existsSync(LOCK) && Date.now() - fs.statSync(LOCK).mtimeMs < 10 * 60 * 1000) return;
  } catch (e) {}
  const list = ssh('echo \'{"at":"' + new Date().toISOString() + '"}\' > ' + SEEN + '; ls ' + Q + ' 2>/dev/null | grep "\\.json$" | head -3').trim().split('\n').filter(Boolean);
  if (!list.length) return;
  fs.writeFileSync(LOCK, String(process.pid));
  try {
    for (const f of list) {
      const id = f.replace(/\.json$/, '');
      if (!/^[a-z0-9]{4,40}$/.test(id)) continue;
      let req;
      try { req = JSON.parse(ssh('mv ' + Q + '/' + f + ' ' + Q + '/' + id + '.taken && cat ' + Q + '/' + id + '.taken')); } catch (e) { continue; }   // move first: with two computers only one gets it
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chords-yt-'));
      try {
        if (!/^https:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//.test(req.url || '')) throw new Error('bad url');
        const a = ['--no-update', '--no-playlist', '-q', '-f', 'bestaudio', '-x', '--audio-format', 'm4a', '-o', path.join(dir, 'src.%(ext)s')];
        if (FFDIR) a.push('--ffmpeg-location', FFDIR);
        if (req.from != null || req.to != null) a.push('--download-sections', '*' + (req.from || 0) + '-' + (req.to != null ? req.to : 'inf'));
        a.push(req.url);
        execFileSync(YTDLP, a, { timeout: 240000, windowsHide: true, stdio: 'ignore' });
        const out = fs.readdirSync(dir).map((x) => path.join(dir, x)).find((x) => /src\.m4a$/.test(x));
        if (!out) throw new Error('no file');
        execFileSync('scp', ['-q', '-i', KEY, '-o', 'BatchMode=yes', out, HOST + ':' + IN + '/' + id + '.part'], { timeout: 120000, windowsHide: true });
        ssh('mv ' + IN + '/' + id + '.part ' + IN + '/' + id + '.m4a && chown monitor:monitor ' + IN + '/' + id + '.m4a && rm -f ' + Q + '/' + id + '.taken');
      } catch (e) {
        try { ssh('echo ' + JSON.stringify(String(e.message || e).slice(0, 120).replace(/[^\w .:-]/g, ' ')) + ' > ' + IN + '/' + id + '.err && rm -f ' + Q + '/' + id + '.taken'); } catch (e2) {}
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  } finally {
    try { fs.unlinkSync(LOCK); } catch (e) {}
  }
}

try { main(); } catch (e) { /* the server did not answer: try again next minute */ }
