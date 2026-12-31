// Shield clash: both sides only defend, step by step, with pictures: the player's shield is stronger, weaker, the same, or kills.
// node labs/tests/clash-test.js <folder for pictures> [wide] [calm]       (Node 22 or newer)
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', args = process.argv.slice(3), has = (s) => args.includes(s);
const out = path.resolve(process.argv[2] || 'clash-test'), PORT = 9300 + process.pid % 140, [W, H] = has('wide') ? [1366, 768] : [390, 844];
const nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-clash-'));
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
    // D09 with a 4 is 12 Block, D08 is 8; the Modifiers do nothing with a 4.
    const CASES = { stronger: ['D09', 'D08', 40], weaker: ['D08', 'D09', 40], same: ['D09', 'D09', 40], kill: ['D09', 'D08', 3] };
    for (const [name, [mine, theirs, hp]] of Object.entries(CASES)) {
      await send('Page.navigate', { url: pageUrl('battle-lab.html', 'enemy=shaman&n=2&level=1&seed=11&start=1&first=enemy&auto=1&quality=medium&case=' + name) }); await nap(500);
      for (let i = 0; i < 100 && !(await js('return !!(v && v.view)')); i++) await nap(200);
      await js(`v.cr.calm = ${has('calm')}; v.step = v.update.bind(v); v.update = () => {}; v.now = 0; v.ev = null; v.auto = 1;
        const deck = (id) => [id, id, id, id].concat(Array.from({ length: 8 }, (x, i) => i % 2 ? 'M10' : 'M11')).map(id => ({ id, used: false }));
        const b = v.b, s = b.s; s.first = 'enemy'; s.player.gear = { weapon: null, armor: null }; s.player.deck = deck('${mine}'); s.foe.deck = deck('${theirs}'); b.throw3 = () => [4, 4, 4];
        s.foe.units.forEach((u, i) => { u.hp = u.max = i ? 40 : ${hp}; }); v.vis.hp = s.foe.units.map(u => u.hp); v.shown.hp = v.vis.hp.slice();
        const play = v.playEvents.bind(v); v.playEvents = (ev) => { v.ev = JSON.parse(JSON.stringify(ev)); return play(ev); };
        const begin = v.clash.begin.bind(v.clash); v.clash.begin = (o) => { v.since = v.now; begin(o); };
        v.go1 = async (cond, sec) => { for (let i = 0; i < sec * 60; i++) { if (cond()) return true; v.step(1 / 60); v.now += 1 / 60; await new Promise(r => setTimeout(r, 0)); } return false; };`);
      if (!await js('return v.go1(() => v.placing, 40)')) throw new Error('no dice to place');
      check(name + ': the player may choose whom it hits', await js('return v.picksTarget()'));
      await js('v.target = 0; v.setDie(0, 0); v.setDie(1, 1);'); check(name + ': no promise before all dice lie', await js('v.setDie(2, 2); return v.b.mayClash()'));
      const line = await js('v.draw(); return [v.meLine.querySelector(".clash").textContent.trim(), v.meLine.querySelector(".loss, .safe").textContent.trim()].join("|")');
      check(name + ': the screen says what will happen', line === { stronger: '4|0', weaker: '0|−4', same: '0|0', kill: '4|0' }[name], line);
      if (name === 'stronger') await shot('0-before');
      await js('v.onGo();');
      if (!await js('v.since = null; return v.go1(() => v.since !== null, 20)')) throw new Error('no clash');
      check(name + ': the cards are gone first', await js('return v.wind.fly.children.length === 0'));
      const ev = await js('return v.ev'), c = ev.find(e => e.t === 'clash'), hit = ev.find(e => e.t === 'hit');
      check(name + ': the event', c.player === (mine === 'D09' ? 12 : 8) && c.enemy === (theirs === 'D09' ? 12 : 8) && (name === 'same' ? !hit : hit.damage === 4 && hit.src === 'clash'), ev);
      const times = has('calm') ? [0.4, 0.9, 1.6] : name === 'stronger' ? [0.2, 0.6, 0.86, 0.95, 1.05, 1.25, 1.5, 1.8, 2.1, 2.32, 2.5] : [0.95, 1.3, 2.15, 2.35];
      for (const at of times) { await js(`await v.go1(() => v.now - v.since >= ${at} || !v.clash.on, 5)`); await shot(name + '-' + at); }
      const before = await js('return v.clash.on'); await js('await v.go1(() => !v.clash.on, 5); await v.go1(() => false, 1);');
      check(name + ': it ends by itself', before !== undefined && await js('return v.clash.c.hidden && !v.shields.me && v.vis.block === 0 && v.vis.foeBlock === 0'));
      const left = await js('return [v.vis.me, v.vis.hp.join(), v.b.s.player.hp, v.b.s.foe.units.map(u => u.hp).join()].join("|")'), want = { stronger: '100|36,40', weaker: '96|40,40', same: '100|40,40', kill: '100|0,40' }[name];
      check(name + ': health on the screen and in the rules', left === want + '|' + want, left);
      check(name + ': the battle goes on', await js('return v.go1(() => v.b.s.round === 2 && v.phase === "cards", 10)'));
    }
    // Leaving in the middle of it.
    await js('v.since = null; await v.go1(() => v.placing, 40); v.place = [0, 1, 2]; v.onGo(); await v.go1(() => v.since !== null && v.now - v.since > 1, 20); v.start(v.last);');
    check('a new battle in the middle of it starts clean', await js('return !v.clash.on && v.clash.c.hidden && v.banner.hidden'));
    console.log('     one moment of the clash, ms:', await js('v.clash.begin({ player: 12, enemy: 8, k: v.k, calm: false, to: { x: 200, y: 300 } }); const a = performance.now(); for (let i = 0; i < 60; i++) v.clash.at(i / 25); const ms = (performance.now() - a) / 60; v.clash.clear(); return ms.toFixed(2);'));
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
