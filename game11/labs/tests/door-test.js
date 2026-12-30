// Opens a locked door in Edge by a clock the test moves, checks it and takes pictures.
// node labs/tests/door-test.js <folder for pictures> [level] [side: ahead|right|left] [wide] [gpu]
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [, , folder, level = '1', side = 'left', ...more] = process.argv, wide = more.includes('wide'), gpu = more.includes('gpu');
const out = path.resolve(folder || 'door-test'), PORT = 9800 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
const slot = { ahead: 0, right: 1, left: 3 }[side], tag = 'l' + level + '-' + side + (wide ? '-wide' : '');
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-dt-'));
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
    const shot = async (name) => { await nap(500); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 }); fs.writeFileSync(path.join(out, tag + '-' + name + '.jpg'), Buffer.from(r.result.data, 'base64')); };
    // The page's own clock stands still for the view; the test moves it.
    const run = (sec) => js(`for (let t = 0; t < ${sec}; t += 1 / 60) { window.__u.call(v, 1 / 60); await new Promise(r => setTimeout(r, 0)); }`);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: wide ? 1366 : 390, height: wide ? 768 : 844, deviceScaleFactor: 1, mobile: !wide });
    await send('Page.navigate', { url: pageUrl('labyrinth-lab.html', 'quality=' + (gpu ? 'high' : 'medium') + '&seed=5&level=' + level + '&start=1') });
    await nap(500); for (let i = 0; i < 150 && !(await js('return !!(e && v.cr.view)')); i++) await nap(200);
    // A door on the wanted side of the first cave.
    const ready = await js(`const d = [0, 1, 2, 3].find(d => e.beside(d) && e.passable(d) || e.kind(d) === 'door'); if (d === undefined) return false;
      e.s.lab.caves[0].side = e.s.lab.caves[0].side.map(x => x && x.startsWith('door:') ? 'open' : x);
      e.s.heading = (d - ${slot} + 4) % 4; e.setSide(e.s.at, d, 'door:red'); e.beside(d).enemy = null; e.cave().enemy = null; e.cave().things = [];
      e.s.slots = [{ t: 'key', color: 'red' }, null, null, null]; v.rebuild(); v.face(${slot});
      window.__u = v.update; v.update = () => {}; window.__log = RDC.Sfx.log; window.__log.length = 0; window.__view = v.cr.view; return true;`);
    if (!ready) throw new Error('no cave beside the first one');
    await run(1.5); await nap(1200); await shot('0-closed');
    await js('v.useSlot(0);');
    let at = 0;
    const T0 = 0.45;   // the camera turns and steps back first
    for (const [name, sec] of [['1-key', 0.25], ['1b-key', 0.45], ['2-in', 0.95], ['3-start', 1.6], ['4-half', 2.2], ['5-most', 2.55], ['6-stop', 2.95]]) { await run(T0 + sec - at); at = T0 + sec; await shot(name); }
    await run(1.5);
    check('the way is open', await js(`return e.kind(v.dir(${slot}))`) === 'open' && await js(`return e.opened(v.dir(${slot}))`));
    check('the key is gone', await js('return !e.s.slots[0]'));
    check('the same cave goes on', await js('return v.cr.view === window.__view && !v.lock && v.getView() === window.__view'));
    check('both sounds, in order', await js('return window.__log.filter(n => n.startsWith("door_")).join()') === 'door_unlock,door_open', await js('return window.__log'));
    await shot('7-open');
    // Through the door, and a look back at it from the other side.
    await js(`v.go(${slot});`); await run(0.42); await shot('8-through'); await run(2);
    check('the player walks through', await js('return e.s.at !== 0 && !v.flight.busy'));
    await js('v.face(2);'); await run(1.2); await nap(1000); await shot('9-behind');
    check('an open door on the other side too', await js('return !!v.cr.view.doors[2]'));
    await js('v.go(2);'); await run(2);
    check('and back', await js('return e.s.at === 0'));
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed', out);
  process.exit(bad ? 1 : 0);
})();
