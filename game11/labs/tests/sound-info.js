// Measures sound files in Edge: length, silence at the start, where it fades out, loudness and brightness.
// Helps to choose sounds and to set their volumes without hearing them.
// node labs/tests/sound-info.js <file or folder> [more...]      (Node 22 or newer)
'use strict';
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9050 + process.pid % 140, nap = (ms) => new Promise(r => setTimeout(r, ms));
const files = [];
const add = (p) => { if (fs.statSync(p).isDirectory()) fs.readdirSync(p).sort().forEach(f => add(path.join(p, f))); else if (/\.(mp3|wav|ogg)$/i.test(p)) files.push(path.resolve(p)); };
process.argv.slice(2).forEach(add);

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-snd-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--mute-audio', '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { await nap(500); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(p => p.type === 'page'); } catch (e) { /* not up yet */ } }
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0;
    const waiting = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data), w = waiting.get(d.id); if (w) { waiting.delete(d.id); w(d.result); } };
    const js = (code) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } })); });
    console.log('length  start  end    peak  loud(dB)  bright(Hz)  same  file');
    const seen = new Map();
    for (const f of files) {
      const data = fs.readFileSync(f), sum = crypto.createHash('md5').update(data).digest('hex'), twin = seen.get(sum);
      if (!twin) seen.set(sum, path.basename(path.resolve(f, '../../..')));
      const r = await js(`(async () => {
        const s = atob(${JSON.stringify(data.toString('base64'))}), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
        const b = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(u.buffer), x = b.getChannelData(0), n = 441, e = [];
        let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
        for (let i = 0; i + n <= x.length; i += n) { let q = 0; for (let j = 0; j < n; j++) q += x[i + j] ** 2; e.push(Math.sqrt(q / n)); }
        const top = Math.max(...e), first = e.findIndex(v => v > top * 0.05), last = e.length - 1 - e.slice().reverse().findIndex(v => v > top * 0.05);
        // Loudness of the loudest quarter of a second; brightness from the size of changes between samples.
        let loud = 0; for (let i = 0; i < e.length; i++) { const w = e.slice(i, i + 25); loud = Math.max(loud, Math.sqrt(w.reduce((a, v) => a + v * v, 0) / 25)); }
        let d = 0, q = 0; for (let i = 1; i < x.length; i++) { d += (x[i] - x[i - 1]) ** 2; q += x[i] ** 2; }
        return { len: b.duration, first: first / 100, last: (last + 1) / 100, peak, loud: 20 * Math.log10(loud), hz: Math.sqrt(d / q) * b.sampleRate / 6.283 };
      })()`);
      const v = r && r.result && r.result.value;
      console.log(v ? [v.len.toFixed(2).padEnd(7), v.first.toFixed(2).padEnd(6), v.last.toFixed(2).padEnd(6), v.peak.toFixed(2).padEnd(5), v.loud.toFixed(1).padStart(6), String(Math.round(v.hz)).padStart(9), '     ' + (twin || '-').padEnd(6)].join(' ') : 'cannot be read', path.relative(path.resolve('..'), f));
    }
  } catch (e) { console.log('FAIL', e.message || e); process.exitCode = 1; } finally {
    if (ws) { try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(800);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
})();
