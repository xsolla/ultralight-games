// Checks the treasure chest and puts all its color sets on one picture, closed and open.
// node labs/tests/chest-test.js <folder for pictures> [level]
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [, , folder, level = '3'] = process.argv;
const out = path.resolve(folder || 'chest-test'), PORT = 9900 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-ct-'));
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
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Page.navigate', { url: pageUrl('labyrinth-lab.html', 'quality=high&seed=5&level=' + level + '&start=1') });
    await nap(500); for (let i = 0; i < 150 && !(await js('return !!(e && v.cr.view)')); i++) await nap(200);
    await js('e.s.at = e.s.lab.treasure; e.cave().enemy = null; e.cave().things = []; v.enter(v.getView()); v.cr.resetPose(); v.draw();'); await nap(1500);
    let r = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).result; fs.writeFileSync(path.join(out, 'l' + level + '-game.jpg'), Buffer.from(r.data, 'base64'));
    const own = await js('v.dress(); const a = v.layer.look; v.dress(); return [a, v.layer.look];');
    check('the chest keeps its colors', own[0] && own[0] === own[1], own);
    check('all sets can come', await js('const s = new Set(), P = RDC.GameStates.parts, view = v.cr.view, was = view.seed; for (let i = 1; i < 80; i++) { view.seed = i * 7919; const l = RDC.CaveThings.layer(view, { chest: true }); s.add(l.look); l.dispose(); } view.seed = was; return s.size === Object.keys(RDC.Chest.LOOKS).length;'));
    await js('window.__u = v.update; v.update = () => {};');
    // Every set from near, through the game's own renderer.
    const sheet = (open, looks, size, near) => js(`const looks = ${looks || 'Object.keys(RDC.Chest.LOOKS)'}, n = looks.length > 1 ? 4 : 1, S = ${size}, c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = S * n; c.height = S * Math.ceil(looks.length / n); v.cr.idle = false;
      for (let i = 0; i < looks.length; i++) {
        v.layer.dispose(); v.layer = RDC.CaveThings.layer(v.cr.view, { chest: looks[i] }); v.layer.openChest(${open}); v.layer.update(2.2);
        const p = v.layer.chest; Object.assign(v.cr.pose, { x: p.x, y: p.y + 0.62, z: p.z + ${near}, yaw: 0, pitch: -0.3 });
        v.cr.render(0.001);
        const k = v.cr.renderer.domElement, w = k.width, h = k.height;
        g.drawImage(k, 0, (h - w) / 2, w, w, (i % n) * S, Math.floor(i / n) * S, S, S);
        g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText(looks[i], (i % n) * S + 10, Math.floor(i / n) * S + 22);
      }
      v.cr.idle = true; return c.toDataURL('image/jpeg', 0.9);`);
    keep('l' + level + '-closed', await sheet(0, '', 340, 1.75)); keep('l' + level + '-open', await sheet(1, '', 340, 1.75));
    keep('l' + level + '-near', await sheet(0, "['ruby']", 780, 1.45)); keep('l' + level + '-near-open', await sheet(1, "['sapphire']", 780, 1.45));
    console.log('     draw calls with the chest:', await js('v.cr.renderer.info.autoReset = false; v.cr.renderer.info.reset(); v.cr.render(0.001); const n = v.cr.renderer.info.render.calls; v.layer.group.visible = false; v.cr.renderer.info.reset(); v.cr.render(0.001); return n + ", without: " + v.cr.renderer.info.render.calls;'));
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed', out);
  process.exit(bad ? 1 : 0);
})();
