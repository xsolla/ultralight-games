// Lasting health in the real game page: the rest, the flight of health after a battle, a potion, a loss, a defeat.
// Checks the rules and the bars and takes pictures of every animation.
// node labs/tests/health-test.js <folder for pictures> [wide]
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [, , folder, mode] = process.argv, wide = mode === 'wide';
const out = path.resolve(folder || 'health-test'), PORT = 9900 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-ht-'));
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
      const r = (await send('Runtime.evaluate', { expression: '(async () => { const g = window.__game, v = g && g.game, e = v && v.e, d = g && g.save.d, T = g && g.title; ' + code + ' })()', awaitPromise: true, returnByValue: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const shot = async (name) => { await nap(120); const r = (await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).result; fs.writeFileSync(path.join(out, (wide ? 'wide-' : '') + name + '.jpg'), Buffer.from(r.data, 'base64')); };
    // The test moves the time of the game by itself, so every picture shows a known moment.
    const load = async () => {
      await send('Page.navigate', { url: pageUrl('../index.html', 'quality=high&r=' + (++id)) });
      await nap(600); for (let i = 0; i < 100 && !(await js('return !!(g && T.on)')); i++) await nap(200);
      await js('window.__u = v.update.bind(v); v.update = () => {}; window.__step = async (sec, stop) => { for (let t = 0; t < sec; t += 0.025) { __u(0.025); for (let i = 0; i < 4; i++) await Promise.resolve(); await new Promise(r => setTimeout(r, 0)); if (stop && stop()) return true; } return false; };');
    };
    const step = (sec) => js(`await __step(${sec});`);
    const bar = () => js('const b = document.querySelector(".ex-hp"); return { n: parseInt(b.textContent), w: Math.round(parseFloat(b.firstChild.style.width)), owe: v.owe, real: e.s.hp };');
    const is = (b, n) => b.n === n && b.real === n && b.w === n && b.owe === 0;

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', wide ? { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false } : { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await load(); await js('localStorage.clear()'); await load();

    // --- The rest before a level ---
    await js('T.o.onPlay(1);'); await step(1.6);
    check('a new hero has 100 health and needs no rest', is(await bar(), 100) && !(await js('return document.querySelector(".ex-rest").classList.contains("show")')), await bar());
    await js('g.home(); d.done = 1; d.run = null; d.hp = 72; d.rest = true; g.save.write(); T.show();');
    check('the title says how much health there is', /72 health/.test(await js('return document.querySelector(".tt-main").textContent')));
    await js('T.o.onPlay(2);'); await step(0.3);
    let b = await bar(); check('the hero rested, the bar does not know yet', b.real === 82 && b.n === 72 && b.w === 72, b);
    check('it is saved at once', await js('const s = JSON.parse(localStorage.getItem("rogue-dice-caves")); return s.hp === 82 && s.rest === false && s.run.state.hp === 82'));
    await step(1.7); await shot('1-rest-a'); check('the words are there', await js('return document.querySelector(".ex-rest.show").textContent') === 'You had a good rest');
    await step(1.35); await shot('1-rest-b'); await step(0.35); await shot('1-rest-c'); await step(0.35); await shot('1-rest-d');
    b = await bar(); check('the bar grows little by little', b.n > 72 && b.n < 82, b);
    await step(2); b = await bar(); check('and is right in the end', is(b, 82), b); check('nothing is left flying', await js('return !v.blood.busy && document.querySelector("#blood").hidden'));
    await shot('1-rest-e');

    // --- A battle ---
    await js('e.cave().enemy = { id: "slime", count: 2, elite: false }; e.cave().things = [{ t: "potion" }]; v.enter(v.getView()); v.fight();'); await step(1);
    await js('const w = v.battle; w.auto = 2; w.b.s.foe.units.forEach(u => { u.hp = u.max = 22; }); w.vis.hp = [22, 22]; w.shown.hp = [22, 22]; window.__hits = 0;');
    // Both sides bleed: a picture of each.
    for (const [name, cond] of [['2-monster-hit', 'v.vis_ !== 1 && w.shown.hp.some((h, i) => h > w.vis.hp[i] + 1)'], ['2-player-hit', 'w.shown.me > w.vis.me + 0.5']]) {
      const seen = await js(`const w = v.battle; return await __step(150, () => !v.fighting || (${cond} && v.blood.drops.length > 5)) && v.fighting;`);
      if (seen) { await step(0.12); await shot(name); } else console.log('     no picture: ' + name);
    }
    const end = await js('await __step(400, () => !v.fighting); const b = document.querySelector(".ex-hp"); return { real: e.s.hp, n: parseInt(b.textContent), pours: v.blood.pours.length, over: e.s.over };');
    check('the battle is won and its bar falls apart', end.pours === 1 && end.over === null, end); check('the bar still shows the old value', end.n === 82 && end.real < 82, end);
    check('the player can go on at once', await js('return !v.lock && !!document.querySelector(".ex-panel [data-do=take]")'));
    await step(0.05); await shot('3-win-a'); await step(0.4); await shot('3-win-b'); await step(0.4); await shot('3-win-c'); await step(0.4); await shot('3-win-d');
    b = await bar(); check('it goes down little by little', b.n > end.real && b.n < 82, [b, end]);
    await step(2); b = await bar(); check('down to the real value', is(b, end.real), b); await shot('3-win-e');

    // --- A potion, a loss on the way past monsters, two changes at once ---
    await js('e.s.hp = 40; v.take(0); v.draw();'); await js('v.useSlot(0);'); b = await bar(); check('a potion: 25 more, not shown yet', b.real === 65 && b.n === 40, b);
    await step(0.5); await shot('4-potion-a'); await step(0.45); await shot('4-potion-b');
    await js('e.s.hp -= 9; v.lose(9);'); await step(0.15); await shot('5-loss'); await step(3); b = await bar(); check('a gain and a loss together end right', is(b, 56), b);
    await js('e.s.hp += 20; v.flow(v.blood.rect(v.slotsEl.children[0]), RDC.Blood.potion, v.owing(-20)); e.cave().enemy = { id: "slime", count: 1, elite: false }; v.enter(v.getView()); v.fight();'); await step(0.5);
    check('a battle in the middle of it knows the real health', await js('return v.battle.b.s.player.hp === 76 && v.owe === 0 && !v.blood.busy'));

    // --- Defeat, giving up, a finished level ---
    await js('v.battle.close(); v.fighting = v.lock = false; d.hp = 34; e.cave().enemy = { id: "slime", count: 1, elite: false }; e.fight(false); v.finish(false);');
    check('after a defeat at least 50', await js('return d.hp === 50 && !d.rest && d.run === null') && /wake up with 50 health/.test(await js('return document.querySelector(".ex-modal").textContent'))); await shot('6-defeat');
    await js('v.act("again");'); await step(1.5); b = await bar(); check('try again: 50 health, no rest', is(b, 50) && !(await js('return document.querySelector(".ex-rest").classList.contains("show")')), b);
    await js('e.s.hp = 12; v.askLeave(true);'); check('giving up says what is left', /50 health again/.test(await js('return document.querySelector(".ex-modal").textContent'))); await shot('6-give-up');
    await js('v.act("giveup");'); check('and gives back what he came with', await js('return d.hp === 50 && !d.rest && T.on'));
    await js('d.hp = 88; T.o.onPlay(2);'); await step(0.3); await js('e.s.over = "lost"; e.s.hp = 0; v.changed();'); check('a defeat takes no health away', await js('return d.hp') === 88);
    await js('v.o.onAgain();'); await step(0.3);
    await js('e.s.hp = 97; e.s.at = e.s.lab.treasure; e.cave().enemy = null; e.openChest(); v.changed(); v.changed();'); check('a finished level keeps the health', await js('return d.hp === 97 && d.rest === true'));
    await js('g.home(); d.prize = null; T.o.onPlay(1);'); check('a rest never goes above 100', await js('return e.s.hp === 100 && v.owe === -3'), await bar()); await step(5); check('and ends right', is(await bar(), 100), await bar());
    await load(); check('a reload remembers it, without a second rest', await js('return d.hp === 100 && !d.rest && d.run.state.hp === 100'));

    // --- Reduced motion ---
    await js('g.home(); d.run = null; d.hp = 60; d.rest = true; d.settings.calm = true; T.o.onSettings(); T.o.onPlay(2);'); await step(3);
    check('reduced motion: no particles', await js('return !v.blood.busy && g.cr.calm')); await step(1); check('the bar still fills', is(await bar(), 70), await bar());

    // --- Speed ---
    console.log('     a frame of 900 particles, ms:', await js('v.flow({ x: 20, y: 300, w: 340, h: 50 }, RDC.Blood.text("You had a good rest", 36, "#fff"), () => {}); g.cr.calm = false; v.flow({ x: 20, y: 300, w: 340, h: 50 }, RDC.Blood.bar(1, 100, 1), () => {}); const n = v.blood.pours[0].all; let t = 0, k = 0; for (; k < 60; k++) { const a = performance.now(); v.blood.update(0.016); t += performance.now() - a; await new Promise(r => requestAnimationFrame(r)); } return (t / k).toFixed(2) + " (" + n + " particles)";'));
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed', out);
  process.exit(bad ? 1 : 0);
})();
