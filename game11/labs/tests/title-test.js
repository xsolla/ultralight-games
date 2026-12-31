// The monsters on the title screen: plays every scene with every monster in Edge, by a fast clock, and takes pictures.
// node labs/tests/title-test.js <folder for pictures> [pictures only: scene kind[,kind] seconds,seconds... [biome level] [wide]]
// A scene is solo, duel, dance or chase, or one trick: boast, spin, stroll, hide, dice.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [, , folder, scene, kinds, times, level, wide] = process.argv;
const out = path.resolve(folder || 'title-test'), PORT = 9700 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-tt-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio',
    '--allow-file-access-from-files', '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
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
      const r = (await send('Runtime.evaluate', { expression: '(async () => { const g = window.__game, T = g && g.title, V = T && T.guests; ' + code + ' })()', awaitPromise: true, returnByValue: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const until = async (code) => { for (let i = 0; i < 300; i++) { if (await js('return !!(' + code + ')')) return true; await nap(100); } return false; };
    // The page's own clock stands still; the test moves it. The loop still draws.
    const run = (sec) => js(`const u = window.__u; for (let t = 0; t < ${sec}; t += 1 / 30) { u.call(T, 1 / 30); g.cr.time += 1 / 30; } return V.list.map(m => [m.id, +m.x.toFixed(2), +m.z.toFixed(2), m.m.anim]);`);
    const shot = async (name) => { await nap(400); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(r.result.data, 'base64')); };
    const begin = async (act, ids) => { await js(`V.start(${JSON.stringify(act)}, ${JSON.stringify(ids)});`); if (!await until('V.list.length && V.list.every(m => m.ready)')) throw new Error('not ready: ' + ids); };

    await send('Runtime.enable'); await send('Page.enable');
    const w = wide ? 1366 : 390, h = wide ? 768 : 844;
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !wide });
    const load = async (lv) => {
      await send('Page.navigate', { url: pageUrl('../index.html', 'quality=low') }); await nap(700); await until('g && T.on');
      if (lv) await js(`g.save.d.done = ${lv - 1}; g.save.d.played = true; T.show();`);
      await js('T.guests.hold = true; T.teaseIn = 1e9; window.__u = T.update; T.update = () => {};');
    };
    await load(+level || 1);

    if (scene) {
      if (['solo', 'duel', 'dance', 'chase'].includes(scene)) await begin(scene, kinds.split(','));
      else { await begin('solo', [kinds]); await js(`V.gen = null; const m = V.list[0]; V.put(m, 0.4, -2.6, 0); m.m.group.visible = true; V.gen = V.trick(m, '${scene}'); V.gen.next(0);`); }
      let at = 0;
      for (const s of times.split(',').map(Number)) { console.log(s, JSON.stringify(await run(s - at))); at = s; await shot(scene + '-' + kinds.replace(',', '-') + '-' + s); }
    } else {
      const all = await js('return Object.keys(RDC.Monsters.defs)');
      const moves = all.filter(k => k !== 'golem' && k !== 'shaman' && k !== 'witch');
      const list = all.map(k => ['solo', [k]]).concat(all.map((k, i) => ['duel', [k, all[(i + 3) % all.length]]]), all.map(k => ['dance', [k]]), moves.filter(k => k !== 'crab').map((k, i, m) => ['chase', [k, m[(i + 1) % m.length]]]));
      for (const [act, ids] of list) {
        await begin(act, ids);
        let sec = 0, where = [], odd = null;
        while (sec < 90 && await js('return !!V.gen')) { where = await run(1); sec++; const x = where.find(m => !(Math.abs(m[1]) < 5 && m[2] > -10 && m[2] < 0)); if (x) odd = x; }
        check(act + ' ' + ids.join(' and ') + ', ' + sec + ' s', sec < 90 && !odd && await js('return !V.busy'), odd || where);
      }
      for (const k of all) {
        await begin('solo', [k]); await js('V.gen = null; const m = V.list[0]; V.put(m, 0, -2.6, 0); m.m.group.visible = true;'); await run(0.2);
        await js('for (let i = 0; i < V.list.length; i++) V.list[i].x = 0.4; V.place(V.list[0]);');
        await js('V.gen = V.trick(V.list[0], "dice"); V.gen.next(0); window.__k = 0; const kick = V.o.kick; V.o.kick = () => { window.__k++; kick(); }; window.__kick = kick;');
        for (let i = 0; i < 25 && await js('return !!V.gen'); i++) await run(1);
        check(k + ' kicks the dice', await js('V.o.kick = window.__kick; return window.__k') === 1);
      }
      await begin('solo', ['slime']); await js('V.gen = null; const m = V.list[0]; V.put(m, 0, -2.6, 0); m.m.group.visible = true;'); await run(0.2);
      const pos = await js('const p = V.list[0].m.tapCenter().project(g.cr.camera); return { x: (p.x * .5 + .5) * innerWidth, y: (-p.y * .5 + .5) * innerHeight };');
      const tap = () => js(`document.querySelector('#view').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: ${pos.x}, clientY: ${pos.y} })); return V.list[0].m.anim;`);
      check('a tap pokes it', await tap() === 'hit'); await run(1); await tap(); await run(1);
      check('the third one is too much', await tap() === 'death'); await run(4); check('it is gone', await js('return !V.busy'));
      await begin('duel', ['golem', 'bat']); await run(5); await js('T.play(1);'); await run(0.6);
      check('Play clears the way', await js('return V.list.every(m => !m.m.group.visible || m.gone > 0)')); await run(1);
      check('and the labyrinth starts', await until('g.game.e && !T.view'));
      await js('g.home(); T.guests.hold = false; T.guests.pause = 0;'); await run(0.1); check('someone comes by itself', await until('T.guests.busy'));
      await js('T.show();'); await nap(500);   // the cave goes while a monster is still being prepared
    }
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed', out);
  process.exit(bad ? 1 : 0);
})();
