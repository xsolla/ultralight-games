// Checks the light of a fight: every scheme in every biome, the change there and back, the bursts of hits, reduced motion.
// node labs/tests/fight-light-test.js [caves per biome, default 5]      (Node 22 or newer)
'use strict';
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { pageUrl } = require('./shot.js');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const N = +process.argv[2] || 5, PORT = 9600 + process.pid % 150, nap = (ms) => new Promise(r => setTimeout(r, ms));
let count = 0, bad = 0;
const check = (name, ok, more) => { count++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : ' ' + JSON.stringify(more))); };

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-fl-'));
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
    await send('Page.navigate', { url: pageUrl('battle-lab.html', 'quality=medium') });
    for (let i = 0; i < 100 && !(await js('return !!window.__battle')); i++) await nap(200);
    await js(`const v = window.__battle, cr = v.cr, F = RDC.FightLight;
      v.update = () => {}; const render = cr.render.bind(cr); cr.render = () => {};   // only this test moves the time
      window.T = { v, cr, F, f: cr.fight, render, all: Object.keys(F.SCHEMES),
        build: (seed, biome) => RDC.CaveBuilder.build({ seed, biome, slots: ['wall', 'passage', 'wall', 'wall'], states: {}, quality: 'medium' }),
        lamps: () => cr.points.map(p => [p.position.x, p.position.y, p.position.z, p.color.r, p.color.g, p.color.b, p.distance, p.intensity]),
        sky: () => [...cr.hemi.color.toArray(), ...cr.hemi.groundColor.toArray(), cr.hemi.intensity, ...RDC.Mat.shared.uGlowTint.value.toArray()],
        run: (sec, each) => { for (let i = 0; i < sec * 30; i++) { render(1 / 30); if (each) each(i / 30); } },
        // How bright the picture is: the average, and the part that is burnt out.
        light: () => { const c = document.createElement('canvas'); c.width = 60; c.height = 100; const x = c.getContext('2d', { willReadFrequently: true }); render(1 / 60); x.drawImage(cr.renderer.domElement, 0, 0, 60, 100);
          const d = x.getImageData(0, 0, 60, 100).data; let sum = 0, hot = 0; for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255; sum += y; if (y > 0.96) hot++; } return [sum / 6000, hot / 6000]; } };`);

    for (const b of ['crystal', 'mushroom', 'ember', 'frozen']) {
      const r = await js(`const o = { rock: [], jump: [], same: [], dark: [], hot: [], bad: [], looks: {}, programs: 0 }, { cr, f, run } = T;
        for (let n = 1; n <= ${N}; n++) {
          const view = T.build(n * 7919, '${b}'), sh = view.shape; cr.calm = false; cr.setView(view); cr.resetPose(); run(0.2);
          const own = view.lights.length, programs = cr.renderer.info.programs.length;
          for (const name of T.all) {
            // Each scheme for a while, a full circle of the moving ones at least in the first cave.
            f.begin({ seed: n, scheme: name }); let was = null;
            const watch = () => { const l = T.lamps(); l.forEach((p, i) => { if (p.some(x => !isFinite(x))) o.bad.push(name); if (f.k > 0.55 && sh.sample(p[0], p[1], p[2]) > -0.02) o.rock.push([n, name, i]); });
              // Where a lamp moves over to the monsters it must be dark, or the jump is seen.
              if (was) l.forEach((p, i) => { if (Math.hypot(p[0] - was[i][0], p[1] - was[i][1], p[2] - was[i][2]) > 0.4 && Math.min(p[7], was[i][7]) > 2.5) o.jump.push([n, name, i, +p[7].toFixed(1), +was[i][7].toFixed(1)]); }); was = l; };
            for (let i = 0; i < (n === 1 ? 300 : 90); i++) { cr.time += 1 / 30; cr.points.forEach(p => { if (p.userData.base) p.intensity = p.userData.base; }); RDC.Mat.shared.uGlowPulse.value = 1; f.update(1 / 30); watch(); }
            const [avg, hot] = T.light(); if (avg < 0.035) o.dark.push([n, name, +avg.toFixed(3)]); if (hot > 0.06) o.hot.push([n, name, +hot.toFixed(3)]);
            if (n === 1) o.looks[name] = T.sky().concat(...T.lamps()).map(x => x.toFixed(1)).join();
            f.end(); run(1.3);
            const now = T.sky().concat(...T.lamps().map((p, i) => i < own ? p.slice(0, 7) : [])); f.cut(); cr.caveLights(view); const want = T.sky().concat(...T.lamps().map((p, i) => i < own ? p.slice(0, 7) : []));
            if (now.some((x, i) => Math.abs(x - want[i]) > 1e-6) || cr.points.some((p, i) => i >= own && p.intensity)) o.same.push([n, name]);
          }
          o.programs += cr.renderer.info.programs.length - programs; cr.setView(null); view.dispose();
        }
        o.looks = new Set(Object.values(o.looks)).size; return o;`);
      check(b + ': every number is a number', !r.bad.length, r.bad);
      check(b + ': no lamp is inside the rock', !r.rock.length, r.rock.slice(0, 8));
      check(b + ': a lamp is dark when it changes its place', !r.jump.length, r.jump.slice(0, 8));
      check(b + ': never too dark', !r.dark.length, r.dark);
      check(b + ': never burnt out', !r.hot.length, r.hot);
      check(b + ': all schemes are different', r.looks === 10, r.looks);
      check(b + ': afterwards the light of the cave is back', !r.same.length, r.same);
      check(b + ': no new shader is made', r.programs === 0, r.programs);
    }

    const pick = await js(`const { cr, f, F } = T, o = {}, view = T.build(5, 'crystal'); T.view = view; cr.setView(view); const list = [];
      for (let i = 1; i <= 80; i++) { f.begin({ seed: i * 31, enemy: 'slime' }); list.push(f.name); }
      o.repeat = list.filter((n, i) => list.slice(Math.max(0, i - 4), i).includes(n)).length; o.used = new Set(list).size; o.boss = list.some(n => F.SCHEMES[n].boss);
      o.own = ['golem', 'spirit'].map(e => { f.begin({ seed: 3, enemy: e }); return f.name; }).join(); return o;`);
    check('the last four schemes are not used again', pick.repeat === 0, pick);
    check('all eight are used, and none of a boss', pick.used === 8 && !pick.boss, pick);
    check('the bosses have their own', pick.own === 'golem,spirit', pick.own);

    const hit = await js(`const { cr, f, run } = T, o = {}, lum = () => cr.points[2].intensity; f.begin({ seed: 1, scheme: 'spot' }); run(2); const calm = lum();
      f.flash({ p: { x: 0, y: 1, z: -1.7 }, color: '#ff0000', power: 1, sec: 0.5 }); run(0.07); o.up = lum() > calm * 3; o.red = cr.points[2].color.r > 0.9 && cr.points[2].color.g < 0.1; run(1.6); o.back = Math.abs(lum() - calm) < 0.01 && !f.hit;
      cr.calm = true; f.flash({ p: { x: 0, y: 1, z: -1.7 }, color: '#ff0000', power: 1, sec: 0.5 }); run(0.07); o.soft = lum(); run(1.6);
      o.still = []; for (const n of T.all) { f.begin({ seed: 2, scheme: n }); run(2); const a = JSON.stringify(T.lamps()); run(3); if (JSON.stringify(T.lamps()) !== a) o.still.push(n); }
      cr.calm = false; f.end(); run(2); f.flash({ p: { x: 0, y: 1, z: 0 }, color: '#fff', power: 1 }); o.after = !f.hit; return o;`);
    check('a hit flashes in its color', hit.up && hit.red, hit);
    check('and the lamp comes back', hit.back, hit);
    check('reduced motion: a much softer flash', hit.soft < 60 * 0.36, hit.soft);
    check('reduced motion: nothing moves or flickers', !hit.still.length, hit.still);
    check('no flash outside a fight', hit.after);

    const slow = await js(`const { cr, f, run } = T, o = {}; f.begin({ seed: 1, scheme: 'heart' }); run(2); let n = 0, was = 0, up = false; const beats = (sec) => { n = 0; was = cr.points[0].intensity; run(sec, () => { const i = cr.points[0].intensity; if (i > was + 0.5 && !up) { n++; up = true; } if (i < was) up = false; was = i; }); return n / sec; };
      o.calm = beats(10); f.mood(0.05, 1); o.fast = beats(10);
      const s = {}; f.begin({ seed: 1, enemy: 'golem' }); run(3); s.a = RDC.Mat.shared.uGlowTint.value.g; f.mood(1, 0.1); run(5); s.b = RDC.Mat.shared.uGlowTint.value.g; o.boss = s.b < s.a - 0.05;
      // The same cave built again keeps the light that is fading; another cave has its own at once.
      f.end(); run(0.5); const k = f.k, again = T.build(5, 'crystal'); cr.setView(again); run(0.1); o.keeps = f.k > 0 && f.k < k; const other = T.build(6, 'frozen'); f.begin({ seed: 1, scheme: 'heart' }); run(2); cr.setView(other); run(0.04); o.other = f.k === 0 && !f.on && cr.hemi.intensity === other.biome.hemiIntensity;
      const t0 = performance.now(); cr.setView(again); f.begin({ seed: 1, scheme: 'storm' }); for (let i = 0; i < 5000; i++) f.update(1 / 60); o.ms = (performance.now() - t0) / 5000; cr.setView(null); [T.view, again, other].forEach(v => v.dispose()); return o;`);
    check('the heart beats faster near the end, but never flashes quickly', slow.fast > slow.calm * 1.3 && slow.fast < 2.6, slow);
    check('a weak boss colors the cave more', slow.boss, slow);
    check('the cave built again keeps its fading light', slow.keeps);
    check('another cave has its own light at once', slow.other);
    check('it costs almost no time', slow.ms < 0.1, slow.ms);

    // A whole battle that plays itself.
    await send('Page.navigate', { url: pageUrl('battle-lab.html', 'enemy=bat&n=2&level=1&seed=11&start=1&auto=2&quality=low&page=2') }); await nap(500);
    for (let i = 0; i < 100 && !(await js('return !!(window.__battle && window.__battle.view)')); i++) await nap(200);
    const game = await (async () => { const r = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => { const v = window.__battle, f = v.cr.fight, o = { name: f.name, on: f.on, colors: {}, kicks: 0 }, step = v.update.bind(v), flash = f.flash.bind(f);
      v.update = () => {}; f.flash = (q) => { o.colors[q.color] = (o.colors[q.color] || 0) + 1; flash(q); };
      const ch = new MessageChannel(), tick = () => new Promise(r => { ch.port1.onmessage = r; ch.port2.postMessage(0); });
      for (let i = 0; i < 30000 && !v.b.s.over; i++) { step(1 / 20); await tick(); } for (let i = 0; i < 500; i++) { step(1 / 20); await tick(); }
      o.over = v.b.s.over; o.mood = [f.me, f.foe]; o.hp = [v.b.s.player.hp / v.b.s.player.max, v.b.s.foe.units.reduce((a, u) => a + u.hp, 0)]; v.close(); o.off = !f.on; return o; })()` }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; })();
    check('a real battle starts with a scheme', game.on && !!game.name, game);
    check('hits on both sides flash', !!(game.colors['#ffb65a'] || game.colors['#ff8ad8'] || game.colors['#fff0c8']) && !!(game.colors['#ff3a30'] || game.colors['#5a9cff']), game);
    check('the light knows the health of both sides', !!game.over && Math.abs(game.mood[0] - game.hp[0]) < 0.01 && (game.over !== 'player' || game.mood[1] === 0), game);
    check('the light ends with the battle', game.off, game);
    check('no errors on the page', errors.length === 0, errors);
  } finally {
    try { ws.close(); } catch (e) { /* never opened */ }
    proc.kill(); await nap(500);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + count + ' checks passed');
  process.exitCode = bad ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
