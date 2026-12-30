// Monsters in the Monster Lab by a clock the test moves: one contact sheet of chosen moments, and checks.
// node labs/tests/monster-test.js <out.jpg> <monster> [columns=6] [n=1] [orbit=0] [zoom=1] [seed=5] [w=400] [h=520] [biome=...] [quality=high] [idle:2 attack:0.4 ...]
// Without moments it plays every animation and pictures each at several times. Uses the graphics card.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', nap = (ms) => new Promise(r => setTimeout(r, ms));
const [, , outFile, monster, ...rest] = process.argv, o = { columns: 6, n: 1, orbit: 0, zoom: 1, seed: 5, w: 400, h: 520, biome: '', quality: 'high' }, moments = [];
for (const a of rest) { const m = /^(\w+)=(.*)$/.exec(a); if (m) o[m[1]] = isNaN(+m[2]) || m[2] === '' ? m[2] : +m[2]; else moments.push(a); }
const out = path.resolve(outFile), PORT = 9600 + process.pid % 180;
let bad = 0;

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-mon-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--mute-audio', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { await nap(300); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(p => p.type === 'page'); } catch (e) { /* not up yet */ } }
    if (!page) throw new Error('Edge did not start');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('no connection to Edge')); });
    let id = 0;
    const waiting = new Map(), errors = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); w(d); }
      else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text);
      else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value || a.description).join(' ').slice(0, 1500));
    };
    const send = (method, params) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    const js = async (code) => {
      const r = (await send('Runtime.evaluate', { expression: '(async () => { const L = window.__mlab; ' + code + ' })()', awaitPromise: true, returnByValue: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 540, height: 960, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: pageUrl('monster-lab.html', `ui=0&fps=0&quality=${o.quality}&speed=0&monster=${monster}&n=${o.n}&seed=${o.seed}&orbit=${o.orbit}&zoom=${o.zoom}` + (o.biome ? '&biome=' + o.biome : '')) });
    for (let i = 0; i < 100 && !(await js('return !!L')) && !errors.length; i++) await nap(150);
    if (!await js('return !!L')) throw new Error('the lab did not start: ' + errors.join('\n'));
    // The lab's clock is stopped; every step is made here.
    await js(`L.run = (anim, t) => { const ms = L.monsters(); if (L.anim !== anim || t < L.t) { if (anim !== 'dead') for (const m of ms) { m.anim = 'idle'; if (anim !== 'idle') { m.play('appear'); for (let i = 0; i < 150; i++) m.update(1 / 60); } m.play(anim); } L.anim = anim; L.t = 0; }
      while (L.t < t - 1e-6) { const d = Math.min(1 / 60, t - L.t); for (const m of ms) m.update(d); L.t += d; } };
      L.dur = (n) => L.monsters()[0].duration(n);`);
    const list = moments.slice();
    if (!list.length) {
      list.push('idle:1', 'idle:3');
      for (const [a, ks] of [['appear', [0.2, 0.4, 0.6, 0.8]], ['attack', [0.15, 0.28, 0.4, 0.48, 0.56, 0.64, 0.75, 0.9]], ['block', [0.2, 0.5]], ['hit', [0.08, 0.3]], ['death', [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]]]) {
        const d = await js(`return L.dur('${a}')`);
        for (const k of ks) list.push(a + ':' + (k * d).toFixed(2));
      }
    }
    const pics = [];
    for (const m of list) {
      const [a, t] = m.split(':');
      await js(`L.run('${a}', ${+t}); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));`);
      const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: (540 - o.w) / 2, y: 520 - o.h * 0.55, width: o.w, height: o.h, scale: 1 } });
      pics.push([m, r.result.data]);
    }
    // Numbers that must stay sane, and the price of one step.
    const info = await js(`L.run('idle', 1); const m = L.monsters()[0]; let nan = 0, tri = 0, calls = 0; m.group.traverse(x => { if (!x.isMesh && !x.isPoints && !x.isSprite) return; calls++; const p = x.geometry.attributes.position; for (let i = 0; i < p.array.length; i++) if (!isFinite(p.array[i])) nan++; if (x.isMesh) tri += (x.geometry.index ? x.geometry.index.count : p.count) / 3 * (x.geometry.instanceCount > 0 && isFinite(x.geometry.instanceCount) ? x.geometry.instanceCount : 1); });
      const a = performance.now(); for (let i = 0; i < 300; i++) m.update(1 / 60); return { nan, parts: calls, triangles: Math.round(tri), stepMs: +((performance.now() - a) / 300).toFixed(3) };`);
    console.log(monster, JSON.stringify(info));
    if (info.nan) { bad++; console.log('FAIL broken numbers in the shape'); }
    if (errors.length) { bad++; console.log('FAIL errors:\n' + errors.slice(0, 4).join('\n')); }
    const rows = Math.ceil(pics.length / o.columns), W = o.columns * o.w, H = rows * o.h;
    await send('Page.navigate', { url: 'about:blank' }); await nap(150);
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    const frame = (await send('Page.getFrameTree')).result.frameTree.frame.id;
    await send('Page.setDocumentContent', { frameId: frame, html: '<style>*{margin:0}body{background:#000;font:bold 15px sans-serif;color:#fff}div{float:left;position:relative}img{display:block}b{position:absolute;left:6px;top:4px;text-shadow:0 0 3px #000}</style>' + pics.map(p => `<div><img src="data:image/jpeg;base64,${p[1]}"><b>${p[0]}</b></div>`).join('') });
    await nap(400);
    const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
    fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
  } catch (e) { bad++; console.log('FAIL', e.message); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(300); ws.close(); }
    proc.kill(); await nap(500);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? 'FAILED' : 'ok, picture: ' + out);
  process.exit(bad ? 1 : 0);
})();
