// Plays the battle prototype in Edge with real taps, drags and long presses.
// node labs/tests/battle-ui-test.js <folder for screenshots>       (Node 22 or newer)
// Waiting is fast-forwarded through the battle clock, so slow graphics do not matter.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const out = path.resolve(process.argv[2] || 'ui-test'), PORT = 9377, W = 390, H = 844;
const nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-ui-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--allow-file-access-from-files', '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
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
      else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map(a => a.value || a.description).join(' '));
    };
    const send = (method, params) => new Promise((r, j) => { waiting.set(++id, { r, j }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    const js = async (code) => {
      const r = await send('Runtime.evaluate', { expression: '(async () => { ' + code + ' })()', awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    // Run the battle clock until the condition holds.
    const until = async (what, cond, seconds = 50) => {
      const ok = await js(`const v = window.__battle; for (let i = 0; i < ${seconds * 30}; i++) { if (${cond}) return true; if (v.view) v.update(1 / 30); await new Promise(r => setTimeout(r, 0)); } return false;`);
      if (!ok) {
        await shot('stuck');
        throw new Error('never happened: ' + what + ' ' + await js('const v = window.__battle, s = v.b.s; return JSON.stringify({ round: s.round, phase: v.phase, over: s.over, hp: s.player.hp, foes: s.foe.units.map(u => u.hp), waits: v.waits.length, tweens: v.tweens.length, pick: !!v.pick, placing: !!v.placing });'));
      }
    };
    const shot = async (name) => { await nap(700); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64')); };
    const at = (sel, n) => js(`const e = document.querySelectorAll(${JSON.stringify(sel)})[${n || 0}]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };`);
    const touch = (type, p) => send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
    const need = async (sel, n) => { const p = await at(sel, n); if (!p) { await shot('stuck'); throw new Error('not on the screen: ' + sel); } return p; };
    const tap = async (sel, n) => { await touch('touchStart', await need(sel, n)); await nap(40); await touch('touchEnd'); await nap(120); };
    const drag = async (a, b) => { await touch('touchStart', a); for (let i = 1; i <= 8; i++) { await touch('touchMove', { x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }); await nap(25); } await touch('touchEnd'); await nap(150); };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Page.navigate', { url: pageUrl('battle-lab.html', 'enemy=slime&n=3&quality=low&seed=77&weapon=luckDagger&armor=chanceCloak') });
    for (let i = 0; i < 100 && !(await js('return !!window.__battle')); i++) await nap(200);
    await shot('1-setup');
    await tap('#go');
    check('Start opens a battle', await js('return !!window.__battle.view && document.getElementById("setup").hidden'));

    const played = () => js('return window.__battle.b.s.player.strike.length');
    await until('the first choice', 'v.pick');
    await shot('2-choose');
    const small = await js(`return [...document.querySelectorAll('#bt button')].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return [e.className, Math.round(r.width), Math.round(r.height)]; }).filter(r => r[1] < 28 || r[2] < 28)`);
    check('no tiny buttons', small.length === 0, small);

    const hold = await need('.card.deck.can');
    await touch('touchStart', hold); await nap(650); await touch('touchEnd'); await nap(150);
    check('a long press shows the card', await js('return !document.querySelector(".bt-modal").hidden && !!document.querySelector(".card.big")'));
    check('a long press does not play it', await played() === 0);
    await shot('3-card');
    await tap('.card.big');
    check('a tap closes the card', await js('return document.querySelector(".bt-modal").hidden'));

    await tap('.card.deck.can');
    await until('my second turn', 'v.pick && v.b.s.player.strike.length === 1');
    check('a tap plays a card', await played() === 1);
    await drag(await need('.card.deck.can'), await need('.bt-me .slot', 1));
    check('a drag plays a card', await played() === 2);
    check('nothing is left hanging after a drag', await js('return document.querySelectorAll(".ghost").length') === 0);
    await until('my third turn', 'v.pick && v.b.s.player.strike.length === 2');
    await tap('.card.deck.can');
    check('three cards are down', await played() === 3);

    const seen = () => js('return +getComputedStyle(document.querySelector(".bt-me")).opacity');
    // The lowest opacity during the throw; frames are slow here, so one moment is not enough.
    const least = await js('const v = window.__battle, e = document.querySelector(".bt-me"); let min = 1, on = false; for (let i = 0; i < 1500; i++) { const r = v.ui.classList.contains("rolling"); if (on && !r) return min; on = on || r; min = Math.min(min, +getComputedStyle(e).opacity); await new Promise(r => setTimeout(r, 20)); } return -1;');
    check('my cards fade out while the dice roll', least >= 0 && least < 0.05, least);
    await until('my dice', 'v.placing');
    await nap(400); check('and come back when the dice stop', await seen() > 0.95, await seen());
    const place = () => js('return window.__battle.place.slice()');
    await tap('.bt-me .slot', 0);
    check('tap a card: the lit die goes there', (await place())[0] === 0, await place());
    await drag(await need('.bt-tray .die', 1), await need('.bt-me .slot', 1));
    check('drag a die on a card', (await place())[1] === 2, await place());
    await tap('.bt-me .slot', 2);
    check('all dice are placed', (await place()).join() === '0,2,1', await place());
    await shot('4-placed');
    await drag(await need('.bt-me .slot .die', 0), await need('.bt-me .slot', 2));
    check('dice swap places', (await place()).join() === '1,2,0', await place());
    await tap('.gearbtn', 1);
    check('the cloak asks for a die', await js('return window.__battle.one') === 'armor');
    await tap('.bt-me .slot .die', 1);
    await until('the reroll', 'v.placing && !v.rolling');
    check('one die was rerolled', await js('return !!window.__battle.b.s.player.spent.armor'));
    await tap('.bt-me .slot', 1);
    check('the rerolled die is placed again', !(await place()).includes(null), await place());
    await tap('.go');
    check('Strike! confirms', await js('return !!window.__battle.b.s.player.order'));
    await until('round 2 or the end', 'v.b.s.over || (v.b.s.round === 2 && v.pick)');
    await shot('5-round2');
    await tap('.bt-top button', 0);
    await shot('6-enemy-deck');
    check('the enemy deck opens', await js('return !document.querySelector(".bt-modal").hidden'));
    await tap('.bt-modal p');

    // Rest of the battle on autopilot, then a new one.
    await js('window.__battle.auto = 2; const v = window.__battle; if (v.pick) v.pick(RDC.AI.card(v.b, "player"));');
    await until('the end', 'v.b.s.over && !v.modal.hidden', 400);
    console.log('     the battle took', await js('return window.__battle.b.s.round'), 'rounds');
    await shot('7-end');
    await tap('.btns button', 0);
    check('Fight again starts over', await js('const s = window.__battle.b.s; return !s.over && s.round === 1'));
    await until('the new battle goes on', 'v.b.s.player.strike.length > 0');

    // A wide window: the portrait column stays in the middle.
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await until('dice in the wide window', 'v.phase === "dice"');
    await shot('8-wide');
    check('no errors on the page', errors.length === 0, errors);
  } catch (e) { bad++; console.log('FAIL', e.message); } finally {
    // Edge itself must be asked to close: ending the launcher leaves the browser running.
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill();
    await nap(1200);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? `${bad} FAILED` : `all ${done} checks passed`, out);
  process.exit(bad ? 1 : 0);
})();
