// Plays one round step by step and looks at how the cards of both sides are used: shine, wind, then the effects.
// node labs/tests/wind-test.js <folder for pictures> [wide] [calm] [low]       (Node 22 or newer)
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', args = process.argv.slice(3), has = (s) => args.includes(s);
const out = path.resolve(process.argv[2] || 'wind-test'), PORT = 9450 + process.pid % 140, [W, H] = has('wide') ? [1366, 768] : [390, 844];
const nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-wind-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--mute-audio', '--ignore-gpu-blocklist', '--allow-file-access-from-files', '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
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
      const d = JSON.parse(m.data);
      if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); d.error ? w.j(new Error(d.error.message)) : w.r(d.result); }
      else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception ? d.params.exceptionDetails.exception.description : d.params.exceptionDetails.text);
    };
    const send = (method, params) => new Promise((r, j) => { waiting.set(++id, { r, j }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    const js = async (code) => {
      const r = await send('Runtime.evaluate', { expression: '(async () => { const v = window.__battle; ' + code + ' })()', awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const shot = async (name) => { await nap(120); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(r.data, 'base64')); };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: has('wide') ? 1 : 2, mobile: !has('wide') });
    await send('Page.navigate', { url: pageUrl('battle-lab.html', 'enemy=shaman&n=2&level=5&deck=strong&seed=11&start=1&first=player&auto=2&quality=' + (has('low') ? 'low' : 'medium')) });
    for (let i = 0; i < 100 && !(await js('return !!(v && v.view)')); i++) await nap(200);
    // The clock belongs to the test from here on. Everything that happens is written down with its time.
    await js(`v.cr.calm = ${has('calm')}; v.step = v.update.bind(v); v.update = () => {}; v.now = 0; v.saw = [];
      const w = v.wind, begin = w.begin.bind(w), play = v.playEvents.bind(v), note = (what) => v.saw.push({ what, t: v.now });
      w.begin = (o) => { note('use ' + o.side); begin(o); v.since = v.now; v.whose = o.side; };
      v.playEvents = (ev) => { v.ev = JSON.parse(JSON.stringify(ev)); return play(ev); };
      for (const f of ['hitFoe', 'hitMe']) { const was = v[f].bind(v); v[f] = (e) => { note('effect ' + (Array.isArray(e) ? e[0] : e).side); return was(e); }; }
      const num = v.number.bind(v); v.number = (h, c, where, dx) => { if (c === 'guard') note('effect ' + (where === 'me' ? 'player' : 'enemy')); return num(h, c, where, dx); };
      v.go1 = async (cond, sec) => { for (let i = 0; i < sec * 60; i++) { if (cond()) return true; v.step(1 / 60); v.now += 1 / 60; await new Promise(r => setTimeout(r, 0)); } return false; };`);
    for (const n of [1, 2]) {
      if (!await js('v.since = null; return v.go1(() => v.since !== null, 60)')) throw new Error('nobody used cards');
      const side = await js('return v.whose'), used = await js('return v.wind.used');
      console.log('     ' + side + ': the cards are gone after ' + used.toFixed(2) + ' s');
      check(side + ': three cards leave the row', await js(`return v.wind.fly.querySelectorAll('.slot').length === 3 && getComputedStyle(v.${side === 'player' ? 'me' : 'foe'}Row).visibility === 'hidden'`));
      const start = await js('return [...v.wind.fly.children].map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })');
      check(side + ': nothing jumps at the start', start.every(p => (side === 'player' ? p[1] > H * 0.4 : p[1] < H * 0.4)), start);
      if (!has('calm')) {
        // The way of a card: around the center by more than one turn, and into it.
        const way = await js(`const out = [], f = v.frame.getBoundingClientRect(), e = v.wind.fly.children[1]; await v.go1(() => { if (!e.isConnected || e.style.visibility === 'hidden') return true; const r = e.getBoundingClientRect(); out.push([r.left + r.width / 2 - f.left - f.width / 2, r.top + r.height / 2 - f.top - f.height / 2]);
          for (const at of [0.3, 0.7, 0.9, 1.1, 1.25, 1.4, 1.55]) if (v.now - v.since >= at && !(at in (v.pics || (v.pics = {})))) { v.pics[at] = 1; return true; } return false; }, 3); return out;`);
        await shot(n + side + '-0');
        for (let i = 1; i < 8 && await js(`return v.wind.fly.children.length > 0 && v.now - v.since < v.wind.used`); i++) {
          way.push(...await js(`const out = [], f = v.frame.getBoundingClientRect(), e = v.wind.fly.children[1], next = ${[0.3, 0.75, 0.95, 1.1, 1.25, 1.4, 1.55, 1.75][i]}; await v.go1(() => { if (!e || e.style.visibility === 'hidden') return v.now - v.since >= next; const r = e.getBoundingClientRect(); out.push([r.left + r.width / 2 - f.left - f.width / 2, r.top + r.height / 2 - f.top - f.height / 2]); return v.now - v.since >= next; }, 3); return out;`));
          await shot(n + side + '-' + i);
        }
        let turn = 0; for (let i = 1; i < way.length; i++) { const a = Math.atan2(way[i][1], way[i][0]) - Math.atan2(way[i - 1][1], way[i - 1][0]); turn += Math.atan2(Math.sin(a), Math.cos(a)); }
        const far = Math.hypot(...way[0]), near = Math.hypot(...way[way.length - 1]);
        check(side + ': a spiral around the center', Math.abs(turn) > 6, turn);
        check(side + ': that ends in the center', near < far * 0.12, [far, near]);
      } else { await js('return v.go1(() => v.now - v.since >= 0.55, 3)'); await shot(n + side + '-calm'); check(side + ': no wind in calm mode', await js('return v.wind.back.hidden && v.wind.front.hidden')); }
      if (!has('calm')) { await js('return v.go1(() => v.now - v.since >= v.wind.used + 0.1, 3)'); await shot(n + side + '-8'); }
      const saw = await js('const from = v.saw.findIndex(x => x.t >= v.since && x.what.startsWith("use")) + 1; return v.go1(() => v.saw.length > from || v.b.s.over || v.phase === "cards", 6).then(() => v.saw.slice(from)[0] || null)');
      if (saw && saw.what.startsWith('effect')) check(side + ': the effects wait until the cards are gone', saw.t - await js('return v.since') >= used - 0.02, saw);
    }
    const saw = await js('await v.go1(() => v.phase === "cards" || v.b.s.over, 40); return v.saw.map(x => x.what)');
    console.log('     ' + saw.join(', '));
    const first = (s) => saw.indexOf(s);
    for (const s of ['player', 'enemy']) check(s + ': used once, before its effects', saw.filter(x => x === 'use ' + s).length === 1 && (first('effect ' + s) < 0 || first('use ' + s) < first('effect ' + s)), saw);
    check('nothing is left of the wind', await js('return v.wind.fly.children.length === 0 && v.wind.back.hidden && v.wind.front.hidden'));
    check('the next cards can be seen', await js('await v.go1(() => v.b.s.over || v.b.s.player.strike.length > 0, 20); return v.b.s.over || getComputedStyle(v.meRow).visibility === "visible"'));
    // Ending the battle in the middle of the wind leaves nothing behind.
    await js('v.since = null; await v.go1(() => v.since !== null && v.now - v.since > 0.8, 60); v.start(v.last);');
    check('a new battle in the middle of it starts clean', await js('return v.wind.fly.children.length === 0 && v.wind.front.hidden && !v.meRow.classList.contains("gone")'));
    // How long the page works on one moment of the wind.
    console.log('     one moment of the wind, ms:', await js(`await v.go1(() => v.b.s.player.strike.length === 3 && v.b.s.foe.strike.length === 3, 60); v.wind.begin({ slots: [...v.meRow.children], side: 'player', k: v.k, calm: false }); const a = performance.now(); for (let i = 0; i < 100; i++) v.wind.at(0.4 + i * 0.012); const ms = (performance.now() - a) / 100; v.wind.clear(); return +ms.toFixed(2);`));
    check('no errors on the page', errors.length === 0, errors);
  } catch (e) { bad++; console.log('FAIL', e.message); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill();
    await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? `${bad} FAILED` : `all ${done} checks passed`, out);
  process.exit(bad ? 1 : 0);
})();
