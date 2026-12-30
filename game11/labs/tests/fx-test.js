// Bomb and smoke bomb in Edge by a clock the test moves: checks them and takes pictures.
// node labs/tests/fx-test.js <folder for pictures> [bomb|charge|smoke|run] [side: ahead|right|left] [biome] [wide] [low] [calm] [soft]
// run: past the monsters, smoke: back from them; soft: without the graphics card
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [, , folder, what = 'bomb', side = 'ahead', biome = 'crystal', ...more] = process.argv, wide = more.includes('wide'), gpu = !more.includes('soft'), low = more.includes('low');
const out = path.resolve(folder || 'fx-test'), PORT = 9800 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
const slot = { ahead: 0, right: 1, left: 3 }[side], tag = what + '-' + side + '-' + biome + (wide ? '-wide' : '') + (low ? '-low' : '') + (more.includes('calm') ? '-calm' : '');
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-fx-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--mute-audio', '--allow-file-access-from-files', ...(gpu ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist',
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
    const shot = async (name) => { await nap(130); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); fs.writeFileSync(path.join(out, tag + '-' + name + '.jpg'), Buffer.from(r.result.data, 'base64')); };
    // The page's own clock stands still for the view; the test moves it.
    const run = (sec) => js(`for (let t = 0; t < ${sec}; t += 1 / 60) { window.__u.call(v, 1 / 60); await new Promise(r => setTimeout(r, 0)); }`);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: wide ? 1366 : 390, height: wide ? 768 : 844, deviceScaleFactor: 1, mobile: !wide });
    await send('Page.navigate', { url: pageUrl('labyrinth-lab.html', 'quality=' + (low ? 'low' : gpu ? 'high' : 'medium') + '&seed=5&level=6&start=1') });
    await nap(500); for (let i = 0; i < 150 && !(await js('return !!(e && v.cr.view)')); i++) await nap(200);
    // A wall, or monsters, on the wanted side of a cave in the wanted biome.
    await js(`const o = { seed: 5, level: 6, biome: '${biome}', deck: v.last.deck }; v.start(o);`); await nap(800);
    const ready = await js(`const d = [0, 1, 2, 3].find(d => e.beside(d)); if (d === undefined) return false;
      e.s.heading = (d - ${slot} + 4) % 4; e.setSide(e.s.at, d, ${what === 'bomb' || what === 'charge' ? "'crack'" : "'open'"}); e.beside(d).enemy = null; e.cave().things = [];
      if (${what === 'smoke' || what === 'run'}) { e.cave().enemy = { id: Object.values(RDC.ENEMIES).find(x => x.biome === '${biome}' && !x.elite).id, count: 2, elite: false }; e.s.from = ${what === 'smoke'} ? e.beside(d).id : null; }
      else e.cave().enemy = null;
      e.s.slots = [{ t: '${what === 'bomb' || what === 'charge' ? what : 'smoke'}' }, null, null, null]; v.rebuild(); v.cr.pose.z += e.enemy ? 1.4 : 0; v.face(${what === 'smoke' || what === 'run' ? 0 : slot});
      ${more.includes('calm') ? 'v.cr.calm = v.glass.calm = true;' : ''}
      window.__u = v.update; v.update = () => {}; window.__log = RDC.Sfx.log; window.__log.length = 0; window.__view = v.cr.view; window.__slow = []; return true;`);
    if (!ready) throw new Error('no cave beside the first one');
    await run(2.5); await nap(900);
    await js('v.useSlot(0);'); await run(0.3); await shot('00');
    let at = 0;
    const to = async (sec) => { await run(sec - at); at = sec; };
    const film = async (t0, list) => { for (const sec of list) { await to(t0 + sec); await shot(sec.toFixed(2)); } };
    if (what === 'bomb' || what === 'charge') {
      await js(`v.blast(v.dir(${slot}));`);
      const T = 0.6 + 1.15 + 0.02;
      await film(T, [-0.9, -0.5, -0.1]);
      check('the wall stands until the bomb goes off', await js('return v.cr.view === window.__view && !window.__log.includes("bomb")'));
      await film(T, [0.02, 0.08, 0.16, 0.28, 0.45, 0.7, 1.0, 1.4]);
      check('then it is open', await js(`return v.cr.view !== window.__view && e.kind(v.dir(${slot})) === 'blasted' && window.__log.includes('bomb')`));
      await film(T, [2.0, 3.0]);
      check('the player is free again', await js('return !v.lock && !e.s.slots[0]'));
      await to(T + 6.5); await shot('end');
    } else {
      const back = what === 'smoke';
      await js(`v.slip(v.dir(${slot}));`);
      const T = 0.42 + 0.02;
      await film(T, [-0.2, 0.02, 0.1, 0.2, 0.35, 0.55, ...(back ? [0.72] : [0.8, 1.05, 1.25])]);
      check('smoke is heard', await js('return window.__log.includes("smoke")'));
      for (let i = 0; i < 40 && await js('return !v.swapped'); i++) { await js('window.__u.call(v, 1 / 60)'); await nap(5); }
      check('away into the next cave', await js('return e.s.at !== 0'));
      await run(0.15); await shot('x1'); await run(0.3); await shot('x2'); await run(0.4); await shot('x3'); await run(1); await shot('x4'); await run(3);
      check('the monsters are still there', await js('return !!e.cave(0).enemy'));
      check(back ? 'back is free' : 'a run costs health', await js('return e.s.hp') === 100 === back);
    }
    await run(1);
    check('nothing is left of it', await js('const f = v.fx; return !f.act && !f.puffs.length && !f.chunks.length && !f.lamp && !f.model && !f.puffMesh.visible && !f.busy && v.cr.bloom.wave.w === 0 && v.cr.bloom.heat === 0'), await js('const f = v.fx; return [!!f.act, f.puffs.length, f.chunks.length, !!f.lamp, f.puffMesh.visible, v.cr.bloom.wave.w, v.cr.bloom.heat]'));
    check('the cave has its lamps again', await js('return v.cr.points.every((l, i) => { const s = v.cr.view.lights[i]; return s ? Math.abs(l.userData.base - s.intensity) < 0.01 && l.distance === s.distance : !l.userData.base; })'));
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed', out);
  process.exit(bad ? 1 : 0);
})();
