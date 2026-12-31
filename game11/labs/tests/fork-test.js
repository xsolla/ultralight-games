// The choice of the next caves after the treasure, in the real game page: from the chest to the next level, reloads
// at every moment, taps, keys. Takes pictures of the falling wall and of the ways in caves of every biome.
// node labs/tests/fork-test.js <folder for pictures> [wide] [caves per biome, default 2]
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [, , folder, ...more] = process.argv, wide = more.includes('wide'), CAVES = +(more.find(x => /^\d+$/.test(x)) || 2);
const out = path.resolve(folder || 'fork-test'), PORT = 9900 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-ft-'));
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
      const r = (await send('Runtime.evaluate', { expression: '(async () => { const g = window.__game, v = g && g.game, e = v && v.e, d = g && g.save.d, T = g && g.title, F = g && g.fork, P = g && g.prize; ' + code + ' })()', awaitPromise: true, returnByValue: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const shot = async (name) => { await nap(120); const r = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 86 })).result; fs.writeFileSync(path.join(out, (wide ? 'wide-' : '') + name + '.jpg'), Buffer.from(r.data, 'base64')); };
    // The test moves the time of the ways by itself, so every picture shows a known moment.
    const load = async () => {
      await send('Page.navigate', { url: pageUrl('../index.html', 'quality=high&r=' + (++id)) });
      await nap(600); for (let i = 0; i < 100 && !(await js('return !!(g && (T.on || F.on))')); i++) await nap(200);
      await js('T.guests && (T.guests.hold = true); window.__f = F.update.bind(F); F.update = () => {};');
    };
    const step = (sec) => js(`for (let t = 0; t < ${sec}; t += 0.025) __f(0.025);`);
    const until = async (code) => { for (let i = 0; i < 150; i++) { if (await js('return !!(' + code + ')')) return true; await nap(100); } return false; };
    const tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await nap(60); };
    const key = async (code) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, code, key: code }); await nap(60); };
    const mid = (sel) => js(`const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];`);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', wide ? { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false } : { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await load(); await js('localStorage.clear()'); await load();

    // --- From the chest to the ways ---
    await js('T.o.onPlay(1);'); await nap(300);
    const chest = 'e.s.at = e.s.lab.treasure; e.cave().enemy = null; e.cave().things = []; for (const c of e.s.lab.caves) e.s.seen[c.id] = true; v.enter(v.getView()); v.cr.resetPose(); v.draw();';
    await js(chest); await nap(900); await shot('1-chest');
    await js('v.chest();'); check('the chest opens the treasure', await until('P.on'));
    check('the choice is saved with it', await js('return !!d.prize && d.fork.ways.length === 3 && d.fork.ways[1] === "crystal" && new Set(d.fork.ways).size === 3 && !d.run'), await js('return d.fork'));
    await nap(2400);
    const ms = await js('const l = []; __f(3); while (F.jobs.length) { const a = performance.now(); __f(0.3); l.push(Math.round(performance.now() - a)); } return l;'); console.log('     the steps of building, ms:', ms.join(', '));
    check('the treasure is still there meanwhile', await js('return P.on && !F.on && !!v.e'));
    await js('P.pick(P.prize.ids[0]); P.take();'); await shot('1-taken'); check('one button: go on', await js('return document.querySelectorAll(".pz-btns button").length') === 1);
    await js('P.act("home");'); check('no title yet: the wall comes first', await js('return F.on && F.phase === "open" && !T.on && !v.e && !P.on'));
    for (const [n, sec] of [['a', 0.35], ['b', 0.4], ['c', 0.45], ['d', 0.5], ['e', 0.5]]) { await step(sec); await shot('2-fall-' + n); }
    check('not before the wall is open', await js('F.choose(1); return !!d.fork')); await step(1.5); await nap(600); await shot('3-choose');
    const labels = await js('return [...document.querySelectorAll(".fk-way")].map(b => { const r = b.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; });');
    check('the labels fit and do not touch', labels.every((r, i) => r[0] >= 0 && r[1] <= (wide ? 1366 : 390) && r[3] <= (wide ? 768 : 844) && (!i || r[0] >= labels[i - 1][1] + 2)), labels);

    // --- A style sheet got lost on the way (a real phone, a weak network): it is asked for again ---
    const look = () => js('const s = getComputedStyle(F.ui), r = [...document.querySelectorAll(".fk-way")].map(b => b.getBoundingClientRect()); return s.position + " " + r.every(q => q.left >= 0 && q.right <= innerWidth);');
    await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['*cards.css*'] });
    await load(); await until('F.on'); await step(6); await shot('4-lost-style'); check('without its style sheet the choice is bare', await look() !== 'absolute true', await look());
    await send('Network.setBlockedURLs', { urls: [] });
    check('the lost style sheet comes by itself', await until('getComputedStyle(F.ui).position === "absolute"')); await nap(700); await shot('4-style-back'); check('and the choice is right again', await look() === 'absolute true', await look());
    check('the sheets keep their order', (await js('return [...document.querySelectorAll("link")].map(l => l.href.match(/(\\w+)\\.css/)[1]).join()')) === 'lab,battle,explore,title,cards');

    // --- Reload at every moment ---
    await load(); check('a reload keeps the choice', await js('return F.on && F.phase === "open" && !T.on && !P.on')); await step(3.4);
    const want = await js('return d.fork.ways[2]'), hole = await js('const s = F.screen(F.scene.ways[2].at); const r = document.querySelector("#frame").getBoundingClientRect(); return [s.x + r.left, s.y + r.top];');
    await tap(...hole); check('a press on the way itself', await js('return d.biome') === want && await js('return d.fork === null'), [want, await js('return d.biome')]);
    await step(0.55); await shot('4-walk-a'); await step(0.25); await shot('4-walk-b'); await step(0.6);
    check('then the title screen, in those caves', await js('return T.on && !F.on && T.view.biome.id') === want); await nap(900); await shot('5-title');
    check('it is named on the button', (await js('return document.querySelector(".tt-main").textContent')).includes(await js(`return RDC.BIOMES["${want}"].name`)));
    await load(); check('and after a reload', await js('return T.on && T.view.biome.id') === want);

    // --- The next level is there ---
    await js('T.o.onPlay(2);'); await nap(300);
    check('level 2 in the chosen caves', await js(`return e.s.lab.biome === "${want}" && v.cr.view.biome.id === "${want}" && e.s.lab.caves.every(c => !c.enemy || c.enemy.elite || RDC.ENEMIES[c.enemy.id].biome === "${want}")`));
    await js('e.s.over = "lost"; e.s.hp = 0; v.changed(); g.home();'); check('a defeat keeps the way', await js('return d.biome') === want && await js('return d.fork === null'));
    await js('T.o.onPlay(1);'); check('level 1 stays crystal', await js('return g.game.e.s.lab.biome') === 'crystal'); await js('g.home(); d.run = null; g.save.write();');
    // The treasure still waits: the page was closed before a card was taken.
    await js('T.o.onPlay(2);'); await nap(300); await js(chest); await js('e.openChest(); v.changed();'); await load();
    check('a reload shows the treasure over the closed wall', await js('return P.on && F.on && F.phase === "blocked" && d.fork.ways[1] === d.fork.biome')); await nap(1500); await shot('6-reload');
    check('the middle way stays in these caves', await js(`return d.fork.ways[1]`) === want);
    await js('P.pick(P.prize.ids[1]); P.take(); P.act("home");'); await step(3.4); await key('ArrowUp'); check('a key takes the middle way', await js('return d.biome') === want && await js('return d.fork === null')); await step(1.3);
    await js('d.fork = { cave: 1, biome: "x", slots: [], doors: [], ways: [] }; d.biome = "moon"; g.save.write();'); await load(); check('a damaged choice is forgotten', await js('return T.on && d.fork === null && d.biome === null'));

    // --- Caves of every biome ---
    const kinds = ['["wall","wall","passage","wall"]', '["blasted","passage","passage","wall"]', '["wall","blasted","passage","passage"]'];
    let n = 0;
    for (const b of ['crystal', 'mushroom', 'ember', 'frozen']) for (let i = 0; i < CAVES; i++, n++) {
      await js(`T.hide(); d.fork = { cave: ${1000 + n * 7919}, biome: "${b}", slots: ${kinds[n % 3]}, doors: ${n % 3 === 1 ? '[{ slot: 1, color: "amber", open: true }]' : '[]'}, ways: RDC.Labyrinth.ways(${n + 3}, "${b}") }; F.prepare(); F.show(); F.go();`);
      await step(4); await nap(550); await shot('7-' + b + '-' + (i + 1));
      // Nothing may stand between the player and a way, and the way must be open.
      const free = await js(`const s = F.scene.view.shape; s.buildField(); return s.fork.map(w => { const o = { x: 0, y: 1.5, z: s.forkCam.z }, h = s.raycast(o, { x: w.mouth.x + w.mouthDir.x * 1.2 - o.x, y: 1.1 - o.y, z: w.mouth.z + w.mouthDir.z * 1.2 - o.z }, 30); return h ? h.t - Math.hypot(w.mouth.x - o.x, w.mouth.z - o.z) : 9; });`);
      if (free.some(x => x < 0.8)) check('an open way in ' + b + ' ' + (i + 1), false, free);
      // Rock stays between the ways all the way in.
      const thin = await js(`const s = F.scene.view.shape; return [0, 2].map(k => Math.max(...[0.6, 1, 1.4, 1.8].map(q => { const a = s.fork[1], b = s.fork[k], z = a.mouth.z - q, bx = b.mouth.x + b.mouthDir.x * (z - b.mouth.z) / b.mouthDir.z; let most = -9; for (let i = 1; i < 10; i++) most = Math.max(most, s.sample(bx * i / 10, 1.05, z)); return -most; })));`);
      if (thin.some(x => x > -0.05)) check('rock between the ways in ' + b + ' ' + (i + 1), false, thin);
    }
    console.log('     draw calls with the ways:', await js('g.cr.renderer.info.autoReset = false; g.cr.renderer.info.reset(); g.cr.render(0.001); const c = g.cr.renderer.info.render.calls; g.cr.renderer.info.autoReset = true; return c;'), ' textures:', await js('return g.cr.renderer.info.memory.textures'));
    // Crystals, stones, mushrooms and so on: how much of every way do they hide from the player?
    for (const b of ['crystal', 'mushroom', 'ember', 'frozen']) {
      const hidden = await js(`const list = [], ray = new THREE.Raycaster(), V = (x, y, z) => new THREE.Vector3(x, y, z);
        for (let n = 0; n < 25; n++) {
          const seed = 5000 + n * 7919, view = RDC.CaveBuilder.build({ seed, biome: "${b}", slots: [${kinds.join(',')}][n % 3], states: {}, fork: { ways: RDC.Labyrinth.ways(n, "${b}") }, quality: 'low' }), s = view.shape, eye = V(0, s.forkCam.y, s.forkCam.z), things = [];
          view.group.updateMatrixWorld(true);
          view.group.traverse(o => { if (o.isMesh && o.name !== 'rock' && (o.isInstancedMesh || (o.material.depthWrite && o.material.blending === THREE.NormalBlending))) things.push(o); });
          s.fork.forEach((w, i) => { let hit = 0; const by = {};
            for (let k = 0; k < 25; k++) { const r = Math.sqrt((k + 0.5) / 25) * w.size * 0.95, a = k * 2.4, to = V(w.mouth.x - w.mouthDir.z * Math.cos(a) * r, w.mouth.y + Math.sin(a) * r, w.mouth.z + w.mouthDir.x * Math.cos(a) * r).sub(eye), far = to.length();
              ray.set(eye, to.normalize()); ray.far = far - 0.1; const h = ray.intersectObjects(things, false)[0]; if (h) { hit++; const t = h.object.geometry.type + ' ' + h.object.material.type + ' at ' + h.distance.toFixed(1); by[t] = (by[t] || 0) + 1; } }
            if (hit > 3) list.push([seed, i, hit * 4 + '%', by]); });
          view.dispose();
        } return list;`);
      check('nothing hides a way, 25 caves, ' + b, !hidden.length, hidden);
    }
    // Nothing may pile up in the memory of the graphics card.
    const held = [];
    for (let i = 0; i < 4; i++) {
      await js(`T.hide(); d.fork = { cave: 77, biome: "ember", slots: ${kinds[0]}, doors: [], ways: ["crystal", "ember", "frozen"] }; F.prepare(); F.show(); F.go();`); await step(4); await nap(200);
      await js('d.fork = null; g.home();'); await nap(300); held.push(await js('const m = g.cr.renderer.info.memory; return [m.geometries, m.textures];'));
    }
    check('nothing piles up', held[3][0] === held[1][0] && held[3][1] === held[1][1], held);
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed', out);
  process.exit(bad ? 1 : 0);
})();
