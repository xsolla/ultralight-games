// Walks whole labyrinths in Edge with real taps, drags and keys.
// node labs/tests/labyrinth-ui-test.js <folder for screenshots> [controls|battle|deep]      (Node 22 or newer)
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const out = path.resolve(process.argv[2] || 'ui-test'), PORT = 9400 + process.pid % 500, W = 390, H = 844;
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
      const r = await send('Runtime.evaluate', { expression: '(async () => { const v = window.__explore, e = v && v.e; ' + code + ' })()', awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const shot = async (name) => { await nap(900); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64')); };
    // Fast-forward flights and other waiting. Battles play themselves, with weak monsters and a healthy player.
    const calm = async () => { const ok = await js(`for (let i = 0; i < 6000; i++) {
      if (!v.flight.busy && !v.lock) return true;
      if (v.fighting && v.battle.b) { const w = v.battle, s = w.b.s; w.auto = 2; if (!s.over) { for (const u of s.foe.units) u.hp = Math.min(u.hp, 6); s.player.hp = Math.max(s.player.hp, 60); } if (w.pick) w.pick(RDC.AI.card(w.b, 'player')); }
      v.update(v.fighting ? 0.1 : 1 / 30); await new Promise(r => setTimeout(r, 0)); } return false;`); if (!ok) { await shot('stuck'); throw new Error('never calm'); } };
    // Until the battle asks the player for a card.
    const toCards = () => js('v.battle.auto = 0; for (let i = 0; i < 900; i++) { if (v.fighting && v.battle.pick) return true; v.update(1 / 30); await new Promise(r => setTimeout(r, 0)); } return false;');
    const at = (sel, n) => js(`const x = document.querySelectorAll(${JSON.stringify(sel)})[${n || 0}]; if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };`);
    const touch = (type, p) => send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
    const tapAt = async (p) => { await touch('touchStart', p); await nap(30); await touch('touchEnd'); await nap(60); };
    const tap = async (sel, n) => { const p = await at(sel, n); if (!p) { await shot('stuck'); throw new Error('not on the screen: ' + sel); } await tapAt(p); };
    const drag = async (a, b) => { await touch('touchStart', a); for (let i = 1; i <= 8; i++) { await touch('touchMove', { x: a.x + (b.x - a.x) * i / 8, y: a.y + (b.y - a.y) * i / 8 }); await nap(20); } await touch('touchEnd'); await nap(120); };
    const key = async (code) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: code }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code }); await nap(60); };
    const open = async (query) => { await send('Page.navigate', { url: pageUrl('labyrinth-lab.html', query) }); await nap(500); for (let i = 0; i < 100 && !(await js('return !!v')); i++) await nap(200); };

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });

    // The next useful step, found in the page from the rules; every step is then made with a finger.
    const PLAN = `
      const L = e.s.lab, open = e.reach(), slots = e.s.slots, blast = t => t && (t.t === 'bomb' || t.t === 'charge');
      if (e.enemy) return { win: true };
      const goals = [];
      if (${'WANT_ALL'}) for (const id of open) if (!e.s.seen[id]) goals.push(id);
      const act = [];
      for (const id of open) for (let d = 0; d < 4; d++) { const k = e.kind(d, id);
        if (k === 'door' && slots.some(t => t && t.t === 'key' && t.color === e.color(d, id))) act.push({ id, door: d });
        if (k === 'crack' && slots.some(blast)) act.push({ id, crack: d }); }
      const here = act.find(a => a.id === e.s.at);
      if (here) return here.door !== undefined ? { door: v.slotOf(here.door) } : { crack: here.crack };
      const c = e.cave(), take = c.things.findIndex(t => t.t !== 'potion' && t.t !== 'smoke');
      if (take >= 0 && !(c.things[take].t === 'gear' && e.s[RDC.GEAR[c.things[take].id].slot])) return { take };
      if (!goals.length) for (const a of act) goals.push(a.id);
      if (!goals.length) for (const id of open) if (e.cave(id).things.some(t => t.t === 'key' || blast(t))) goals.push(id);
      if (!goals.length) for (const id of open) if (!e.s.seen[id]) goals.push(id);
      if (!goals.length && open.has(L.treasure)) { if (e.s.at === L.treasure) return { chest: true }; goals.push(L.treasure); }
      const from = new Map([[e.s.at, null]]), q = [e.s.at];
      while (q.length) { const id = q.shift(); if (goals.includes(id)) { let x = id; while (from.get(x).id !== e.s.at) x = from.get(x).id; return { go: v.slotOf(from.get(x).d) }; }
        for (let d = 0; d < 4; d++) if (e.passable(d, id)) { const n = e.beside(d, id).id; if (!from.has(n)) { from.set(n, { id, d }); q.push(n); } } }
      return { stuck: true };`;
    async function walk(name, all, limit) {
      await js(`window.__log = []; for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'click']) document.addEventListener(t, x => window.__log.push([t, String(x.target.className.baseVal === undefined ? x.target.className || x.target.id : 'svg'), Math.round(x.clientX), Math.round(x.clientY), Math.round(performance.now()), v.lock, v.flight.busy]), true);`);
      const plan = PLAN.replace('WANT_ALL', all ? 'true' : 'false'), seen = {};
      for (let i = 0; i < limit; i++) {
        await calm();
        const p = await js(plan), what = Object.keys(p)[0], n = p[what];
        const first = !seen[what]; seen[what] = (seen[what] || 0) + 1;
        if (p.stuck) { await shot(name + '-stuck'); throw new Error('stuck'); }
        if (first && what !== 'go') await shot(name + '-' + what);
        if (what === 'win') { await tap('[data-do=fight]'); await calm(); }
        else if (what === 'take') { const was = await js('return e.cave().things.length'); await tap('[data-do=take]', n); if (await js('return e.cave().things.length') >= was) throw new Error('not taken'); }
        else if (what === 'chest') return seen;
        else if (what === 'door' || what === 'go') {
          const was = await js('return e.s.steps + ":" + e.s.slots.filter(Boolean).length');
          if (n === 2) await tap('.ex-back');
          else {
            // Turn with the finger until the passage is in front, then press it.
            for (let k = 0; k < 4 && await js('return v.facing') !== n; k++) { const d = (n - await js('return v.facing') + 4) % 4 === 3 ? 140 : -140; await drag({ x: W / 2 - d / 2, y: 330 }, { x: W / 2 + d / 2, y: 330 }); }
            await tapAt(await js(`v.cr.pose.yaw = v.cr.targetYaw; v.cr.applyPose(); v.cr.camera.updateMatrixWorld(); const m = v.cr.view.shape.slots[${n}].mouth, p = v.screen(new THREE.Vector3(m.x, 1.5, m.z)); return { x: p.x, y: p.y };`));
          }
          await calm();
          if (await js('return e.s.steps + ":" + e.s.slots.filter(Boolean).length') === was) { const log = await js('return { log: window.__log.slice(-8), at: e.s.at, busy: v.flight.busy, lock: v.lock, open: v.open, facing: v.facing, now: Math.round(performance.now()) };'); await shot(name + '-noway'); throw new Error('a tap did nothing: ' + JSON.stringify(p) + ' ' + JSON.stringify(log)); }
          if (first) await shot(name + '-after-' + what);
        } else if (what === 'crack') {
          const slot = await js('return e.s.slots.findIndex(t => t && (t.t === "bomb" || t.t === "charge"))');
          await tap('.ex-slot', slot); await shot(name + '-bomb'); await tap('[data-do=use]');
          if (first) await shot(name + '-aim');
          await tap(`[data-do=aim][data-arg="${n}"]`); await calm();
          if (await js(`return e.kind(${n})`) !== 'blasted') throw new Error('the wall stands');
          await shot(name + '-blasted');
        }
      }
      throw new Error('too long');
    }

    const part = process.argv[3] || 'all';
    if (part === 'all' || part === 'controls') {
    // --- Level 1, controls one by one ---
    await open('quality=low&seed=5&level=1');
    await shot('1-setup');
    await tap('#go');
    check('the labyrinth opens', await js('return !!e && document.getElementById("setup").hidden && !!v.cr.view'));
    await js('e.cave(1).enemy = null; v.dress(); v.draw();');   // the first monster would stop the walking checks
    await shot('2-first');
    const small = await js(`return [...document.querySelectorAll('#ex button')].filter(x => x.offsetParent).map(x => { const r = x.getBoundingClientRect(); return [x.className, Math.round(r.width), Math.round(r.height)]; }).filter(r => r[1] < 26 || r[2] < 26)`);
    check('no tiny buttons', small.length === 0, small);
    await tapAt({ x: W / 2, y: H * 0.42 }); await calm();
    check('a tap on the passage walks there', await js('return e.s.steps') === 1);
    await tap('.ex-back'); await calm();
    check('Back returns', await js('return e.s.at') === 0);
    const f0 = await js('return v.facing');
    await drag({ x: 300, y: 330 }, { x: 160, y: 330 });
    check('a drag turns the view', await js('return v.facing') === (f0 + 1) % 4);
    await key('KeyQ'); check('Q turns back', await js('return v.facing') === f0);
    await key('ArrowRight'); await key('ArrowRight'); await key('ArrowLeft');
    check('Left and Right turn without walking', await js('return v.facing') === (f0 + 1) % 4 && await js('return e.s.steps') === 2); await key('ArrowLeft');
    check('nothing lies over the cave', await js('return document.querySelectorAll("#ex button:not([hidden])").length') === 9, await js('return [...document.querySelectorAll("#ex button:not([hidden])")].map(b => b.className)'));
    await drag({ x: 200, y: 260 }, { x: 205, y: 380 }); await calm();
    check('a swipe down goes back', await js('return e.s.steps') === 3 && await js('return e.s.at') !== 0, await js('return [e.s.steps, e.s.at]'));
    await key('KeyM'); check('M opens the map', await js('return v.map && !v.modal.hidden')); await shot('3-map');
    await key('ArrowUp'); check('no walking under the map', await js('return e.s.steps') === 3);
    await tap('.ex-close'); check('the map closes', await js('return v.modal.hidden'));
    const seen1 = await walk('4-l1', false, 120);
    check('level 1: the way to the chest', true); console.log('    ', JSON.stringify(seen1));

    // Slots: put things down and pick them up by touching them in the cave.
    await js('e.s.slots = [{ t: "potion" }, { t: "key", color: "blue" }, { t: "bomb" }, { t: "bomb" }]; e.s.hp = 60; v.draw();');
    await tap('.ex-slot', 0); await shot('5-potion'); await tap('[data-do=use]');
    check('a potion heals', await js('return e.s.hp === 85 && !e.s.slots[0]'));
    await tap('.ex-slot', 1); await tap('[data-do=use]');
    check('a key without its door stays', await js('return !!e.s.slots[1]'));
    await tap('[data-do=drop]');
    check('put down', await js('return !e.s.slots[1] && e.cave().things.some(t => t.t === "key" && t.color === "blue")'));
    await nap(600);
    const spot = await js('const i = e.cave().things.findIndex(t => t.color === "blue"), p = v.screen(v.layer.spots[i].clone()); return { x: p.x, y: p.y };');
    await shot('6-dropped');
    await tapAt(spot);
    check('a tap on the thing itself takes it', await js('return e.s.slots.some(t => t && t.color === "blue")'), spot);
    await js('delete e.s.seen[Object.keys(e.s.seen).find(id => +id !== e.s.at)];');   // as if one cave were not visited
    await tap('.ex-row.gold'); await shot('7-chest-question');
    check('the chest asks first', await js('return !v.modal.hidden && !e.s.over'));
    await tap('[data-do=close]'); check('keep exploring', await js('return v.modal.hidden && !e.s.over'));
    await tap('.ex-row.gold'); await tap('.ex-modal [data-do=chest]'); await calm(); await shot('8-won');
    check('the labyrinth is completed', await js('return e.s.over') === 'won');
    await tap('[data-do=next]');
    check('next level', await js('return e.s.lab.level') === 2);

    }
    if (part === 'all' || part === 'battle') {
    // --- Meeting monsters: standoff, potion, smoke, battle, elite ---
    await open('quality=low&seed=37&level=5&start=1');
    // Two spiders in the next cave, which has a second way out.
    const second = await js(`await new Promise(r => setTimeout(r, 300)); const c = e.beside(e.s.heading); c.enemy = { id: 'spider', count: 2, elite: false }; const d = [0, 1, 2, 3].find(d => e.passable(d, c.id) && e.beside(d, c.id).id !== 0); if (d === undefined) return -1; e.beside(d, c.id).enemy = null;
      e.s.slots = [{ t: 'potion' }, { t: 'smoke' }, { t: 'bomb' }, { t: 'smoke' }]; e.s.hp = 50; v.draw(); return e.beside(d, c.id).id;`);
    check('a cave with two ways out', second > 0);
    await key('ArrowUp'); await calm(); await nap(400);
    check('meeting monsters is not a battle', await js('return !!e.enemy && !v.fighting && document.getElementById("bt").hidden && !!document.querySelector("[data-do=fight]")'));
    check('the camera waits farther back', await js('return v.cr.pose.z - v.cr.view.shape.cam.z > 1.2'));
    await shot('b1-standoff');
    await key('ArrowUp'); await tap('.ex-back'); check('the way is closed', await js('return e.s.steps') === 1);
    await tap('.ex-slot', 0); await shot('b2-potion'); await tap('[data-do=use]');
    check('a potion heals before the battle', await js('return e.s.hp') === 75);
    await tap('.ex-slot', 2); check('a bomb waits', await at('[data-do=use]') === null && await at('[data-do=drop]') === null); await shot('b2-bomb'); await tap('[data-do=shut]');
    await tap('.ex-slot', 1); await tap('[data-do=use]'); await shot('b3-smoke');
    await tap('[data-do=aim].free'); await calm();
    check('retreat is free', await js('return e.s.at === 0 && e.s.hp === 75 && e.s.wins === 0 && !e.s.slots[1]'));
    await js('v.go(v.slotOf([0, 1, 2, 3].find(d => e.passable(d) && e.beside(d).enemy)));'); await calm();
    await tap('.ex-slot', 3); await tap('[data-do=use]'); await tap('[data-do=aim].hit'); await nap(250); await shot('b4-through'); await calm();
    check('slipping past costs health', await js('return e.s.at !== 0 && !e.enemy && e.s.hp <= 71 && e.s.hp >= 61'), await js('return [e.s.at, e.s.hp]'));
    await tap('.ex-back'); await calm(); await nap(300);
    check('the monsters are still there', await js('return !!e.enemy && e.enemy.count === 2 && !v.fighting'));
    const hp = await js('return e.s.hp');
    await tap('[data-do=fight]');
    check('Fight! starts the battle', await toCards());
    check('the camera is close now', await js('return Math.abs(v.cr.pose.z - v.cr.view.shape.cam.z) < 0.01 && !document.getElementById("bt").hidden'));
    check('the battle knows the health', await js('return v.battle.b.s.player.hp') === hp);
    check('exploration is out of the way', await at('.ex-slot').then(p => !p || (p.x === 0 && p.y === 0)));
    await shot('b5-battle');
    await tap('#bt .bt-top .chip.tap', 1); check('the map opens in battle', await js('return !!v.map && v.fighting')); await shot('b6-map');
    await tap('.ex-close'); check('and closes', await js('return !v.map && v.fighting'));
    await tap('#bt .bt-deck .can'); check('cards react after the map', await js('return v.battle.b.s.player.strike.length') === 1);
    await calm(); await nap(500);
    check('a win opens the cave', await js('return !e.enemy && e.s.wins === 1 && !v.fighting && document.getElementById("bt").hidden && !v.monsters.length')); await shot('b7-won');
    await js('const d = [0, 1, 2, 3].find(d => e.passable(d)); e.beside(d).enemy = { id: "golem", count: 1, elite: true }; v.go(v.slotOf(d));');
    check('an elite starts the battle itself', await toCards()); await shot('b8-elite');
    await calm(); check('the elite falls', await js('return e.s.wins') === 2);
    await js('const d = [0, 1, 2, 3].find(d => e.passable(d)); e.beside(d).enemy = { id: "slime", count: 1, elite: false }; e.s.hp = 1; v.go(v.slotOf(d));'); await calm();
    await key('KeyF');
    const lost = await js('for (let i = 0; i < 6000; i++) { if (!v.lock) return e.s.over; const w = v.battle; if (w.b && !w.b.s.over) { w.auto = 2; w.b.s.player.hp = 1; w.b.s.foe.units[0].hp = 99; } if (w.pick) w.pick(RDC.AI.card(w.b, "player")); v.update(0.1); await new Promise(r => setTimeout(r, 0)); }');
    check('a lost battle ends the labyrinth', lost === 'lost' && await js('return !v.modal.hidden')); await shot('b9-lost');
    await tap('[data-do=again]'); check('try again starts over', await js('return e.s.hp === 100 && e.s.steps === 0 && !v.fighting'));
    }
    if (part === 'all' || part === 'deep') {
    // --- Deeper labyrinths from start to finish ---
    await open('quality=low&seed=5&level=8&start=1');
    const seen8 = await walk('l8', true, 400);
    check('level 8: every cave, doors and a cracked wall', await js('return e.percent') === 100, await js('return e.percent')); console.log('    ', JSON.stringify(seen8));
    const wins8 = await js('return e.s.wins'); check('elites did not wait for Fight!', seen8.win < wins8, [seen8.win, wins8]);
    await key('KeyM'); await shot('l8-map'); await key('Escape');
    await tap('.ex-row.gold'); await calm(); await shot('l8-bonus');
    check('100% opens at once with the bonus', await js('return e.s.over') === 'won');

    await open('quality=low&seed=5&level=20&start=1&reveal=1');
    await key('KeyM'); await shot('l20-map'); await key('KeyM');
    await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await nap(500); await shot('l20-wide');
    }
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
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
