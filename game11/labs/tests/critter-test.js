// Checks the small creatures and the tunnels: they stay in the open air, flee and come back, and nothing blocks the flight.
// node labs/tests/critter-test.js [caves per biome, default 10]      (Node 22 or newer)
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { pageUrl } = require('./shot.js');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const N = +process.argv[2] || 10, PORT = 9600 + process.pid % 150, nap = (ms) => new Promise(r => setTimeout(r, ms));
let count = 0, bad = 0;
const check = (name, ok, more) => { count++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(more))); };

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-cr-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { await nap(500); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(p => p.type === 'page'); } catch (e) { /* not up yet */ } }
    if (!page) throw new Error('Edge did not start');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('no connection to Edge')); });
    let id = 0;
    const waiting = new Map(), errors = [];
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data), w = waiting.get(d.id);
      if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value || a.description).join(' ').slice(0, 300));
      if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.text);
      if (w) { waiting.delete(d.id); d.error ? w.j(new Error(d.error.message)) : w.r(d.result); }
    };
    const send = (method, params) => new Promise((r, j) => { waiting.set(++id, { r, j }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    const js = async (code) => { const r = await send('Runtime.evaluate', { expression: '(() => { ' + code + ' })()', returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
    await send('Runtime.enable');
    await send('Page.navigate', { url: pageUrl('labyrinth-lab.html', 'quality=high') });
    for (let i = 0; i < 100 && !(await js('return !!window.__explore')); i++) await nap(200);
    for (const [b, kinds] of [['crystal', 1], ['mushroom', 2], ['ember', 1], ['frozen', 1]]) {
      const r = await js(`
        const o = { some: 0, inRock: [], far: [], after: [], held: [], back: 0, like: [], solid: [], path: [], hidden: 0, snails: 0, again: [], NaN: 0 };
        for (let n = 1; n <= ${N}; n++) {
          const seed = n * 7919, make = () => RDC.CaveBuilder.build({ seed, biome: '${b}', slots: ['passage', 'passage', 'passage', 'wall'], states: {}, quality: 'high' });
          const v = make(), sh = v.shape, c = v.critters, movers = c.all.filter(a => a.list[0].p), snails = c.all.filter(a => !a.list[0].p);
          let t = 0; const run = (sec) => { for (let i = 0; i < sec * 25; i++) v.update(t += 0.04); }, every = (f) => movers.forEach(a => a.list.forEach(f));
          v.update(0);
          if (c.all.length >= 1) o.some++;
          for (let k = 0; k < 24; k++) {
            run(1.7);
            every(x => {
              const y = x.y !== undefined ? x.y + 0.12 : x.p.y, s = sh.sample(x.p.x, y, x.p.z);
              if (!(Math.abs(x.p.x + y + x.p.z) < 99)) o.NaN++;
              if (s > (x.is === 'sit' || x.is === 'land' || x.y !== undefined ? 0.12 : 0.02)) o.inRock.push([n, x.is, +s.toFixed(2)]);
              if (sh.chamberDist(x.p.x, y, x.p.z) > 1.2) o.far.push([n, x.is]);
              if (x.step !== undefined && v.ctx.solids.some(q => Math.hypot(q.x - x.p.x, q.z - x.p.z) < q.r - 0.02)) o.solid.push(n);
            });
          }
          // The same cave built again (a wall was blasted) goes on where it was.
          const w = make(); w.update(0); w.critters.like(c);
          movers.forEach((a, i) => a.list.forEach((x, j) => { const y = w.critters.all.filter(q => q.list[0].p)[i].list[j]; if (x.p.distanceTo(y.p) > 1e-6 || x.p === y.p || x.is !== y.is) o.like.push(n); }));
          w.dispose();
          c.scare({ x: 0, y: 1, z: -2 }, true); run(3.2);
          every(x => { if (x.is !== 'gone') o.after.push([n, x.is]); });
          snails.forEach(a => a.list.forEach(s => { o.snails++; if (s.hide > 0.9) o.hidden++; }));
          run(20); every(x => { if (x.is !== 'gone') o.held.push(n); });
          c.calm(); run(16); every(x => { if (x.is === 'gone') o.again.push(n); });
          // The camera flies through the middle of every passage.
          const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), tip = new THREE.Vector3();
          for (const slot of sh.slots) if (slot.open) {
            const l = RDC.Tunnels.line(slot);
            v.group.traverse(g => { if (!g.isInstancedMesh || !g.geometry || g.material.isMeshBasicMaterial) return; for (let i = 0; i < g.count; i++) { g.getMatrixAt(i, m); m.decompose(p, q, s); if (s.y < 0.05) continue;
              for (const k of [0.5, 1]) { tip.set(0, k, 0).applyMatrix4(m); for (let d = 0.8; d < 4.4; d += 0.15) if (tip.distanceTo(l.at(d).setY(1.55)) < 0.3) { o.path.push([n, slot.index, +d.toFixed(1)]); d = 9; } } } });
          }
          v.dispose();
        }
        return o;`);
      check(b + ': creatures in every cave', r.some === N, r.some);
      check(b + ': their places are real numbers', r.NaN === 0, r.NaN);
      check(b + ': never inside the rock', !r.inRock.length, r.inRock.slice(0, 8));
      check(b + ': they stay in the cave', !r.far.length, r.far.slice(0, 8));
      if (b === 'ember') check(b + ': salamanders walk around stones', !r.solid.length, r.solid.slice(0, 8));
      check(b + ': a cave built again keeps them where they were', !r.like.length, r.like.slice(0, 8));
      check(b + ': all flee', !r.after.length, r.after.slice(0, 8));
      check(b + ': and stay away during a fight', !r.held.length, r.held.slice(0, 8));
      check(b + ': and come back later', !r.again.length, r.again.slice(0, 8));
      if (kinds === 2) check(b + ': snails hide in their shells', r.snails > 0 && r.hidden === r.snails, [r.hidden, r.snails]);
      check(b + ': the way through the tunnels is free', !r.path.length, r.path.slice(0, 8));
    }
    check('no errors on the page', !errors.length, errors.slice(0, 3));
  } finally {
    try { ws.close(); } catch (e) { /* never opened */ }
    proc.kill(); await nap(500);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + count + ' checks passed');
  process.exitCode = bad ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
