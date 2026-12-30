// Pictures of all weapons and armor: on the floor of a cave as the player sees them, and from near on every side.
// node labs/tests/gear-test.js <folder for pictures> [biome] [low] [one id, to see it large]
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [, , folder, biome = 'crystal', ...more] = process.argv, low = more.includes('low'), only = more.find(x => x !== 'low'), tag = biome + (low ? '-low' : '');
const out = path.resolve(folder || 'gear-test'), PORT = 9900 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-gt-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--mute-audio', '--allow-file-access-from-files', '--ignore-gpu-blocklist',
    '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { await nap(500); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(p => p.type === 'page'); } catch (e) { /* not up yet */ } }
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    let id = 0;
    const waiting = new Map(), errors = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); w(d); }
      else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text);
      else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value || a.description).join(' '));
    };
    const send = (method, params) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    const js = async (code) => {
      const r = (await send('Runtime.evaluate', { expression: '(async () => { const v = window.__explore, e = v && v.e; ' + code + ' })()', awaitPromise: true, returnByValue: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const keep = (name, url) => fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(url.split(',')[1], 'base64'));

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: pageUrl('labyrinth-lab.html', 'quality=' + (low ? 'low' : 'high') + '&seed=5&level=6&start=1') });
    await nap(500); for (let i = 0; i < 150 && !(await js('return !!(e && v.cr.view)')); i++) await nap(200);
    await js(`v.start({ seed: 5, level: 6, biome: '${biome}', deck: v.last.deck });`); await nap(800);
    const all = await js('return Object.keys(RDC.GEAR)');
    // As the player sees them: three things on the floor of a cave.
    for (const [i, list] of [all.slice(0, 3), all.slice(3, 6), all.slice(6, 9), all.slice(9)].entries()) {
      await js(`e.cave().enemy = null; e.cave().things = ${JSON.stringify(list)}.map(id => ({ t: 'gear', id })); v.dress(); v.draw();`); await nap(700);
      const r = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).result; fs.writeFileSync(path.join(out, tag + '-game' + i + '.jpg'), Buffer.from(r.data, 'base64'));
    }
    const info = () => js('const m = v.cr.renderer.info.memory; return [m.geometries, m.textures]');
    const again = 'for (let i = 0; i < 12; i++) { v.dress(); v.cr.render(0.001); }';
    await js(again); const was = await info(); await js(again); const now = await info();
    check('nothing piles up when a cave is dressed again', was[0] === now[0] && was[1] === now[1], [was, now]);
    await js('window.__u = v.update; v.update = () => {}; v.layer.dispose();');
    // Every thing from near, through the game's own renderer; time turns it.
    const sheet = (ids, size, near, time, n) => js(`const ids = ${JSON.stringify(ids)}, n = ${n}, S = ${size}, c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = S * n; c.height = S * Math.ceil(ids.length / n); v.cr.idle = false;
      for (let i = 0; i < ids.length; i++) {
        v.layer.dispose(); v.layer = RDC.CaveThings.layer(v.cr.view, { things: [{ t: 'key', color: 'blue' }, { t: 'key', color: 'blue' }, { t: 'gear', id: ids[i] }] });
        v.layer.update(${time});
        const p = v.layer.spots[2]; Object.assign(v.cr.pose, { x: p.x, y: p.y + 0.42, z: p.z + ${near}, yaw: 0, pitch: -0.2 });
        v.cr.render(0.001);
        const k = v.cr.renderer.domElement, w = k.width, h = k.height;
        g.drawImage(k, 0, (h - w) / 2, w, w, (i % n) * S, Math.floor(i / n) * S, S, S);
        g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText(ids[i], (i % n) * S + 10, Math.floor(i / n) * S + 22);
      }
      v.cr.idle = true; return c.toDataURL('image/jpeg', 0.92);`);
    // The third thing is turned by its number (2) at the start.
    const front = (Math.PI * 2 - 2 + 0.35) / 0.8;
    if (only) keep(tag + '-' + only, await sheet([only, only], 900, 1.05, front, 2));
    else {
      keep(tag + '-weapons', await sheet(all.slice(0, 6), 560, 1.15, front, 3)); keep(tag + '-armor', await sheet(all.slice(6), 560, 1.15, front, 3));
      keep(tag + '-side', await sheet(all, 400, 1.15, front + 1.3, 6)); keep(tag + '-back', await sheet(all, 400, 1.15, front + 3.6, 6));
    }
    const cost = await js(`const out = {}; for (const id of ${JSON.stringify(all)}) { v.layer.dispose(); v.layer = RDC.CaveThings.layer(v.cr.view, { things: [{ t: 'gear', id }] }); let tri = 0, calls = 0; v.layer.group.traverse(o => { if (o.isMesh) { calls++; const g = o.geometry; tri += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); out[id] = [calls, tri]; } return out;`);
    console.log('     meshes and triangles:', JSON.stringify(cost));
    check('no thing is too heavy', Object.values(cost).every(([c, t]) => c <= 12 && t < 45000), cost);
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed', out);
  process.exit(bad ? 1 : 0);
})();
