// Uses the real game page (index.html) in Edge with taps, drags and keys: title screen, levels, saving, settings.
// node labs/tests/game-ui-test.js <folder for screenshots>      (Node 22 or newer)
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const out = path.resolve(process.argv[2] || 'ui-test'), PORT = 9900 + process.pid % 90, W = 390, H = 844;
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
      const r = await send('Runtime.evaluate', { expression: '(async () => { const g = window.__game, T = g && g.title, v = g && g.game, e = v && v.e, d = g && g.save.d, $ = (s) => document.querySelector(s); ' + code + ' })()', awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const until = async (code, sec) => { for (let i = 0; i < (sec || 40) * 5; i++) { if (await js('return !!(' + code + ')')) return true; await nap(200); } return false; };
    const shot = async (name) => { await nap(900); const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64')); };
    const at = (sel, n) => js(`const x = document.querySelectorAll(${JSON.stringify(sel)})[${n || 0}]; if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };`);
    const touch = (type, p) => send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
    const tapAt = async (p) => { await touch('touchStart', p); await nap(30); await touch('touchEnd'); await nap(120); };
    const tap = async (sel, n) => { const p = await at(sel, n); if (!p || !p.w) { await shot('stuck'); throw new Error('not on the screen: ' + sel); } await tapAt(p); };
    const drag = async (a, b) => { await touch('touchStart', a); for (let i = 1; i <= 10; i++) { await touch('touchMove', { x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 }); await nap(25); } await touch('touchEnd'); await nap(200); };
    const key = async (code) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: code }); await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code }); await nap(80); };
    const load = async () => { await send('Page.navigate', { url: pageUrl('../index.html', 'quality=low&r=' + (++id)) }); await nap(600); await until('g && (T.on || g.fork.on)'); await js('const show = T.show; T.show = function () { show.call(T); T.guests.hold = true; }; if (T.guests) T.guests.hold = true;'); await nap(300); };   // no visitors: title-test.js checks them
    const text = (sel) => js(`const x = $(${JSON.stringify(sel)}); return x ? x.innerText.replace(/\\s+/g, ' ').trim() : null;`);
    const size = (w, h) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: w < 600 ? 2 : 1, mobile: w < 600 });
    const silent = (...names) => js(`return ${JSON.stringify(names)}.filter(n => !RDC.Sfx.log.includes(n))`);   // which of these have not played

    await send('Runtime.enable'); await send('Page.enable');
    await size(W, H);
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });

    // --- First visit ---
    await load(); await js('localStorage.clear()'); await load();
    check('first visit: Play', await text('.tt-main') === 'Play Start your adventure on level 1', await text('.tt-main'));
    check('no deck button yet', await at('.tt-deck') === null);
    check('the corner buttons stand side by side above the name', await js('const [a, b] = [...document.querySelectorAll(".tt-fs button")].map(x => x.getBoundingClientRect()); return a.top === b.top && a.right < b.left && b.bottom <= $(".tt-name").getBoundingClientRect().top'));
    const gear = await at('.tt-gear'); check('the gear is large', gear.w >= 60 && gear.h >= 54, gear);
    await nap(1500); await shot('1-first');
    const pos = await js('const p = T.dice.dice.player[0].mesh.position.clone().project(g.cr.camera), r = $("#frame").getBoundingClientRect(); window.__q = T.dice.dice.player[0].t; return { x: (p.x * .5 + .5) * r.width, y: (-p.y * .5 + .5) * r.height };');
    check('the dice are in sight, above the buttons', pos.x > 20 && pos.x < W - 20 && pos.y > 300 && pos.y < (await at('.tt-main')).y - 60, pos);
    await tapAt(pos); check('a tap rolls the dice', await js('return T.dice.dice.player[0].t < 1'));
    await tap('.tt-main'); check('Play goes straight to level 1', await until('e && e.s.lab.level === 1')); await nap(900); await shot('2-level1');
    check('the title is gone', await js('return $("#tt").hidden && !T.view && !v.ui.hidden'));
    check('every sound file loads', await until('Object.values(RDC.Sfx.pool).flat().every(a => a.readyState > 0 && !a.error)'), await js('return Object.keys(RDC.Sfx.pool).filter(n => !RDC.Sfx.pool[n][0].readyState)'));
    check('dice and the flight are heard', (await silent('dice_roll', 'cave_whoosh')).length === 0, await silent('dice_roll', 'cave_whoosh')); check('and really played', await js('return RDC.Sfx.unlocked && RDC.Sfx.pool.cave_whoosh[0].played.length > 0'));

    // --- Leave, continue, reload ---
    await js('e.s.hp = 71; v.draw();');
    await js('const s = [0, 1, 2, 3].find(d => e.passable(d)); e.beside(s).enemy = null; v.go(v.slotOf(s));'); await until('e.s.steps === 1 && !v.flight.busy'); 
    check('a step is heard', (await silent('step_stone')).length === 0);
    await tap('#ex [aria-label=Exit]'); await shot('3-leave');
    await tap('[data-do=close]'); check('stay', await js('return !!e && v.modal.hidden'));
    await tap('#ex [aria-label=Exit]'); await tap('[data-do=menu]'); await until('T.on');
    check('Continue with level, percent and health', /^Continue Level 1 · 40% explored · 71 health$/.test(await text('.tt-main')), await text('.tt-main'));
    check('My Deck is there', await text('.tt-deck') === 'My Deck'); await nap(1200); await shot('4-continue');
    await load(); check('a reload remembers it', /71 health/.test(await text('.tt-main')));
    await tap('.tt-main'); await until('e'); check('the same place', await js('return e.s.steps === 1 && e.s.hp === 71 && e.seenCount === 2'));
    await nap(800); await tap('#ex [aria-label=Exit]'); await tap('[data-do=sure]'); await shot('5-giveup'); await tap('[data-do=giveup]'); await until('T.on');
    check('gave up on level 1: Play again', /^Play /.test(await text('.tt-main')));

    // --- First-time hints ---
    const tip = (at) => text((at || '#ex') + ' .tip:not([hidden])');
    const soon = async (at) => { await nap(1700); return tip(at); };   // a hint comes after everything else
    const vis = 'const x = $("#ex .tip:not([hidden])"); return x ? getComputedStyle(x).visibility : null';
    await js('g.save.d.hints = {};'); await tap('.tt-main'); await until('e && !v.flight.busy'); await nap(500);
    check('hint: walking', /passage/.test(await soon()), await tip()); await shot('5-hint-move');
    await js('for (const c of e.s.lab.caves) { c.enemy = null; c.things = []; } const s = [0, 1, 2, 3].find(d => e.passable(d)); v.go(v.slotOf(s));'); await until('e.s.steps === 1 && !v.flight.busy');
    check('it goes after the first step', await js('return !!d.hints.move') && !/passage/.test(await tip() || ''));
    await js('d.hints.door = true; e.cave().things = [{ t: "gear", id: "dagger" }, { t: "key", color: "red" }]; v.dress(); v.draw();');
    const wait0 = await js(vis); check('a hint waits first', wait0 === 'hidden', wait0); check('hint: a key', /key/.test(await soon()), await tip()); await shot('5-hint-key');
    await js('v.take(1);'); check('then gear', /weapon/.test(await soon()), await tip());
    await tap('#ex .tip:not([hidden])'); check('a press closes a hint', await js('return !!d.hints.gear') && await tip() === null, await tip());
    await js('v.take(0); v.go(2);'); await until('e.s.steps === 2 && !v.flight.busy'); check('hint: the map', /map/.test(await soon()) && await js('return v.ui.classList.contains("tip-map")'), await tip());
    check('it stands beside the map', await js('const a = $(".tip.map").getBoundingClientRect(), m = $(".ex-mini").getBoundingClientRect(); return a.right <= m.left && m.left - a.right < 20 && a.top >= m.top && a.bottom <= m.bottom + 1')); await shot('5-hint-map');
    await tap('.ex-mini'); await tap('.ex-close'); check('the map was opened: no hint', await tip() === null);
    await js('delete d.hints.door; const c = e.cave(); c.side = c.side.map(x => x && x.startsWith("door:") ? "open" : x); v.draw();'); check('no door, no hint', await tip() === null);
    await js('const k = [0, 1, 2, 3].find(d => e.passable(d)); e.setSide(e.s.at, k, "door:blue"); v.rebuild();'); check('hint: a door', /locked door/.test(await soon()), await tip()); await shot('5-hint-door');
    await js('e.cave().enemy = { id: "slime", count: 1, elite: false }; v.enter(v.getView());'); await nap(300); check('no hint over a standoff', await tip() === null);
    await js('v.fight();'); await until('v.battle.pick'); check('hint: cards', /Base/.test(await soon('#bt')), await tip('#bt')); await shot('5-hint-cards');
    await js('v.battle.pick(0);'); await until('v.battle.b.s.player.strike.length === 1'); await nap(100); check('it goes after the first card', await tip('#bt') === null);
    for (const n of [1, 2]) { await until(`v.battle.pick && v.battle.b.s.player.strike.length === ${n}`); await js('v.battle.pick(v.battle.b.s.player.deck.findIndex((c, i) => v.battle.b.canPlace("player", i)));'); }
    await until('v.battle.placing'); await nap(400); check('hint: dice', /D6/.test(await soon('#bt')), await tip('#bt')); await shot('5-hint-dice');
    await js('v.battle.b.s.player.hp = v.battle.b.s.player.max = 999; for (const u of v.battle.b.s.foe.units) u.hp = u.max = 999; v.battle.place = [0, 1, 2]; v.battle.onGo();');
    await until('v.battle.pick && v.battle.b.s.round === 2'); check('hint: Block in round 2', /Block/.test(await soon('#bt')), await tip('#bt')); await shot('5-hint-block');
    const heard = ['hint_show', 'key_pickup', 'gear_equip', 'map_open', 'growl_small', 'battle_start', 'coin_toss', 'card_place', 'dice_roll', 'dice_place'];
    check('things and the battle are heard', (await silent(...heard)).length === 0, await silent(...heard));
    // Every button of the battle can be pressed, and the hint covers neither the monster nor its health.
    await js('v.battle.b.s.round = 1; v.battle.draw();'); check('and in round 1 once the dice are known', /Block/.test(await tip('#bt'))); await js('v.battle.b.s.round = 2; v.battle.draw();');
    const covered = 'return [...document.querySelectorAll("#bt .bt-top button")].filter(b => { const r = b.getBoundingClientRect(); return r.right > document.querySelector("#bt").getBoundingClientRect().right || document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest("button") !== b; }).map(b => b.getAttribute("aria-label") || b.textContent)';
    const over = 'return $("#bt .tip").getBoundingClientRect().bottom <= $(".foeHp .bar").getBoundingClientRect().top';
    check('no button is covered in a battle', (await js(covered)).length === 0, await js(covered)); check('the hint is above the monster', await js(over));
    await size(1366, 768); await nap(500); check('and in a wide window', (await js(covered)).length === 0 && await js(over)); await shot('5-hint-wide'); await size(W, H); await nap(300);
    await tap('#bt [aria-label=Exit]'); check('Exit asks in a battle too', /start over/.test(await text('.ex-modal'))); await shot('5-leave-battle');
    await tap('[data-do=close]'); check('keep fighting', await js('return v.fighting && v.modal.hidden && v.battle.b.s.round === 2'));
    await tap('#bt [aria-label=Exit]'); await tap('[data-do=menu]'); await until('T.on'); check('left from the battle', await js('return !v.battle.view && $("#bt").hidden && !!d.run') && /^Continue/.test(await text('.tt-main')));
    await tap('.tt-main'); await until('e && !v.flight.busy'); await nap(300); check('the monsters wait again, health as before', await js('return !v.fighting && !v.lock && e.enemy.id === "slime" && e.s.hp === 100'));
    await js('e.enemy.count = 3; v.enter(v.getView()); v.fight();'); await until('v.battle.pick');
    await js('v.battle.b.s.round = 12; v.battle.phase = "dice"; v.battle.draw();'); await nap(200); check('the battle bar fits with everything in it', (await js(covered)).length === 0, await js(covered)); await shot('5-battle-bar');
    await load(); check('a battle that was left is not lost', await js('return d.run.state.at === 0 && d.run.state.lab.caves[0].enemy.id === "slime" && d.run.state.hp === 100'));
    await tap('.tt-main'); await until('e && !v.flight.busy'); await js('g.home(); d.run = null; g.save.write(); T.show();'); await until('T.on');

    // --- A finished level, then the levels ---
    await tap('.tt-main'); await until('e'); await nap(600);
    await js('e.s.at = e.s.lab.treasure; e.cave().enemy = null; e.cave().things = []; for (const c of e.s.lab.caves) e.s.seen[c.id] = true; v.enter(v.getView()); window.__show = v.o.onWon; v.o.onWon = () => { window.__won = true; }; v.chest();');
    await until('window.__won'); await shot('6-open'); await js('v.o.onWon = window.__show; v.o.onWon();');
    check('the chest gives a choice of three', await js('return g.prize.on && d.prize.ids.length === 3 && !!d.prize.extra && d.done === 1 && d.run === null')); await nap(2600); await shot('6-treasure');
    check('level 1: two Bases, a Modifier, a rare bonus', await js('return d.prize.ids.map(id => RDC.CARDS[id].rarity + +RDC.isBase(id)).join() === "common1,common1,common0" && RDC.CARDS[d.prize.extra.id].rarity === "rare"'), await js('return d.prize'));
    check('no card yet, no button', await js('return $(".pz-go").disabled'));
    await load(); check('a reload keeps the treasure', await js('return g.prize.on && d.prize.ids.length === 3')); await nap(2500);
    await tap('.pz-three .pz-flip', 1); await nap(300); await shot('6-chosen');
    const got = await js('return g.prize.sel'); await tap('.pz-go'); await nap(500); await shot('6-taken');
    check('the card is in the collection', await js(`return d.prize === null && d.cards[${JSON.stringify(got)}] >= 1`), got);
    await tap('[data-pz=home]'); check('the ways open before the title screen', await until('g.fork.ready') && await js('return !T.on && !g.prize.on')); await shot('6-ways');
    await tap('.fk-way', 1); check('a way leads to the title screen', await until('T.on && !g.fork.on') && await js('return d.biome === "crystal"'));
    check('new cards on the button', /new$/.test(await text('.tt-deck')), await text('.tt-deck')); await nap(1500); await shot('6-badge');
    check('Next adventure', await text('.tt-main') === 'Next adventure Crystal Caves · level 2 or below', await text('.tt-main'));
    await js('d.done = 11; d.biome = null; g.save.write();'); await load(); await nap(1300); await shot('7-next');   // a save from before the ways
    await tap('.tt-main'); check('the next level is chosen', await js('return T.sel === 0') && /^Level 12 ?New Ember Depths$/.test(await text('.tt-level.on')), await text('.tt-level.on')); await shot('8-levels');
    check('nothing above it', await js('return document.querySelectorAll(".tt-level").length') === 12);
    const w = await at('.tt-wheel'); await drag({ x: w.x, y: w.y + 60 }, { x: w.x, y: w.y - 90 }); await nap(1200);
    const sel = await js('return T.sel'); check('a finger scrolls', sel > 0 && sel < 12, sel);
    check('it stops on a level', await js('return Math.abs(T.wheel.scrollTop / 84 - T.sel) < 0.05'), await js('return T.wheel.scrollTop'));
    await key('ArrowDown'); await nap(700); check('arrow keys work', await js('return T.sel') === Math.min(11, sel + 1));
    await js('T.spin(11)'); await nap(1200); check('down to level 1', /^Level 1 /.test(await text('.tt-level.on'))); await shot('9-level1');
    await tap('.tt-x'); check('the cross closes', await js('return T.modal.hidden'));
    await tap('.tt-main'); await js('T.spin(7)'); await nap(1200); await tap('.tt-go');
    check('Go! starts that level', await until('e && e.s.lab.level === 5'));
    const bar = await js('const was = e.s.seen; e.s.lab.level = 20; e.s.seen = {}; for (const c of e.s.lab.caves) e.s.seen[c.id] = true; v.draw(); window.__seen = was; const r = (s) => $(s).getBoundingClientRect(); return { gap: r("#ex .sound").left - r("#ex .seen").right, hp: r("#ex .ex-hp").width, text: r("#ex .ex-hp b").width, tall: r("#ex .seen").height, one: r("#ex .ex-hp").height };');
    check('the top bar fits with long numbers', bar.gap >= 0 && bar.hp >= 90 && bar.tall <= bar.one + 1, bar); await shot('9-full-bar'); await js('e.s.lab.level = 5; e.s.seen = window.__seen; v.draw();');
    await nap(700); await js('e.s.over = "lost"; v.finish(false);'); await shot('10-lost'); check('a defeat clears the labyrinth', await js('return d.run === null && d.done === 11'));
    await tap('[data-do=again]'); check('try again: same level, full health', await until('e && e.s.lab.level === 5 && e.s.hp === 100 && !e.s.over'));
    await js('g.home()'); await until('T.on'); await js('v.o.onChange; d.run = null; g.save.write(); T.show();');

    // --- The same save, the same slime: every battle must be different ---
    await tap('.tt-main'); await js('T.spin(11)'); await nap(1200); await tap('.tt-go'); await until('e');
    await js('e.cave().enemy = { id: "slime", count: 1, elite: false }; v.o.onChange(e);');
    const fights = [];
    for (let i = 0; i < 5; i++) {
      await load(); await tap('.tt-main'); await until('e && !v.lock && !v.flight.busy');
      await js('const was = v.battle.start; v.battle.start = function (o) { window.__o = o; return was.apply(this, arguments); }; v.fight();');
      await until('window.__o');
      fights.push(await js('const b = new RDC.Battle(window.__o); return b.s.first + " " + b.throw3().join("");'));
    }
    check('the same save gives different battles', new Set(fights).size >= 3, fights); console.log('     ' + fights.join(', '));
    await js('g.save.d.run = null; g.save.write();'); await load();

    // --- Deck and settings ---
    await js('d.deck = RDC.STARTER_DECK.slice(); d.cards = RDC.Collection.starter(); Object.assign(d.cards, { A05: 1, A07: 1, A10: 1, D05: 1, D09: 2, M18: 1, M20: 2, M29: 1, M33: 1, M37: 1, M13: 1, M03: 2, M31: 1 }); d.news = ["M37", "A10"]; d.dust = 15; g.save.write(); T.draw();');
    await tap('.tt-deck'); check('12 cards and the collection', await js('return document.querySelectorAll(".dk-part .card").length === 12 && document.querySelectorAll(".dk-all .card").length === 23'), await js('return document.querySelectorAll(".dk-all .card").length')); await shot('11-deck');
    await tap('.dk-part .card', 0); check('a deck card shows Bases only', await js('return [...document.querySelectorAll(".dk-all .card")].every(c => !c.classList.contains("modifier"))')); await shot('12-replace');
    await tap('.dk-all [data-dk="own:A10"]'); check('swapped', await js('return d.deck[0] === "A10" && JSON.parse(localStorage.getItem("rogue-dice-caves")).deck[0] === "A10"')); await shot('12-swapped');
    await tap('[data-dk="filter:modifier"]'); await tap('.dk-all [data-dk="own:M37"]'); await shot('12-other-way'); await tap('.dk-part .mods .card', 1);
    check('swapped the other way round', await js('return d.deck.includes("M37") && d.deck.filter(x => x === "M01").length === 1'), await js('return d.deck'));
    await tap('[data-dk="filter:all"]'); await tap('.dk-part .card', 0); await tap('.dk-all [data-dk="own:D09"]'); await tap('.dk-part .card', 1); await tap('.dk-all [data-dk="own:D09"]');
    check('the last attack stays', await js('return d.deck.includes("A02") && $(".dk-text").classList.contains("bad")')); await shot('12-refused');
    await tap('.dk-part .card', 1);
    await js('for (const id of RDC.CARD_IDS) d.cards[id] = Math.max(1, d.cards[id] || 0); T.cards.draw();');
    const list = await at('.dk-all'); await drag({ x: list.x, y: list.y + 60 }, { x: list.x, y: list.y - 60 }); await nap(500); check('the collection scrolls', await js('return $(".dk-all").scrollTop') > 20);
    await tap('.tt-x'); check('seen cards are no longer new', await js('return d.news.length === 0 && !$(".tt-badge")'));
    await tap('.tt-gear'); await shot('13-settings');
    await tap('[data-do=calm]'); check('reduced motion', await js('return g.cr.calm && v.glass.calm && document.body.classList.contains("calm") && d.settings.calm === true'));
    await tap('[data-arg=medium]'); check('quality is remembered', await js('return JSON.parse(localStorage.getItem("rogue-dice-caves")).settings.quality') === 'medium');
    await tap('[data-do=hints]'); check('hints off', await js('return d.settings.hints === false && !g.hints.on(1)'));
    await tap('[data-do=hints]'); check('hints on: all of them again', await js('return g.hints.on(1) && !g.hints.on(2) && Object.keys(d.hints).length === 0'));
    check('a button taps', (await silent('ui_tap', 'deck_swap', 'ui_error')).length === 0, await silent('ui_tap', 'deck_swap', 'ui_error'));
    await tap('[data-arg=musicoff]'); check('music off, sounds stay', await js('return RDC.Sfx.on && !RDC.Music.on && d.settings.sound === true && d.settings.music === false && $(".tt-fs .sound").dataset.mode === "musicoff"')); await shot('13-musicoff');
    await tap('[data-arg=off]'); check('sounds off', await js('return !RDC.Sfx.on && !RDC.Music.on && d.settings.sound === false && $(".tt-fs .sound").dataset.mode === "off" && Object.values(RDC.Sfx.pool).flat().every(a => a.paused)')); await shot('13-silent');
    await tap('.tt-x'); await load(); check('and it is remembered', await js('return !RDC.Sfx.on')); await shot('13-silent-title');
    await tap('.tt-fs .sound'); check('the button brings them back', await js('return RDC.Sfx.on && RDC.Music.on && d.settings.sound === true && d.settings.music === true')); await tap('.tt-gear');
    // The file with the progress.
    const files = path.join(profile, 'files'); fs.mkdirSync(files);
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: files });
    await tap('[data-do=export]'); let saved = null;
    for (let i = 0; i < 40 && !saved; i++) { await nap(250); saved = fs.readdirSync(files).find(f => f.endsWith('.txt')); }
    check('saved to a file', !!saved && JSON.parse(fs.readFileSync(path.join(files, saved), 'utf8')).save.done === 11, saved); await shot('13-exported');
    const give = async (file) => { const o = await send('Runtime.evaluate', { expression: 'window.__game.title.file' }); await send('DOM.setFileInputFiles', { objectId: o.result.objectId, files: [file] }); await nap(500); };
    await tap('[data-do=reset]'); await shot('14-reset'); check('nothing is lost yet', await js('return d.done') === 11);
    await tap('[data-do=resetYes]'); await until('T.on');
    check('reset: a new player', /^Play /.test(await text('.tt-main')) && await at('.tt-deck') === null && await js('return g.save.d.settings.quality') === 'medium');
    check('no tiny buttons', await js('return [...document.querySelectorAll("#tt button")].filter(b => b.getBoundingClientRect().height && b.getBoundingClientRect().height < 40).length') === 0);
    const wrong = path.join(files, 'wrong.txt'); fs.writeFileSync(wrong, 'shopping list');
    await tap('.tt-gear'); await give(wrong); check('another file is refused', /not a saved game/.test(await text('.tt-note')) && await js('return d.done') === 0);
    if (saved) {
      await give(path.join(files, saved)); check('a saved file asks first', await js('return d.done === 0') && await at('[data-do=importYes]') !== null); await shot('14-import');
      await tap('[data-do=importYes]'); await until('T.on'); check('the progress is back', await js('return d.done === 11 && d.deck.includes("M37") && T.modal.hidden && JSON.parse(localStorage.getItem("rogue-dice-caves")).done === 11'));
    }

    // --- Other biomes and windows ---
    await js('localStorage.clear(); d.done = 7; g.save.d.done = 7; g.save.d.played = true; g.save.d.settings.calm = false; g.save.write();'); await load(); await nap(1200); await shot('15-mushroom');
    await size(1366, 768); await nap(2500); await shot('16-wide');
    await js('RDC.Collection.award(d, { level: 12, seed: 4, all: true, stats: { n: 12, p: 100, wins: 9, steps: 80 } }); d.cards[d.prize.ids[0]] = 2; g.prize.show();'); await nap(2500); await shot('16-wide-treasure');
    await key('Digit1'); await key('Enter'); check('keys take a card, a third copy gives Stardust', await js('return d.prize === null && d.dust > 0')); await shot('16-wide-dust');
    await js('g.prize.act("home")'); await until('T.on'); await js('T.deck();'); await nap(600); await shot('16-wide-deck'); await key('Escape'); check('the dice come to rest', await until('T.dice.dice.player[0].t >= T.dice.dice.player[0].dur && T.dice.dice.player[2].t >= T.dice.dice.player[2].dur'));
    const free = 'const R = [...document.querySelectorAll(".tt-low button")].map(b => b.getBoundingClientRect()); const D = [0, 2].map(i => { const p = T.dice.dice.player[i].mesh.position.clone().project(g.cr.camera); return { x: (p.x * .5 + .5) * innerWidth, y: (-p.y * .5 + .5) * innerHeight }; }); return D.every(p => p.x > 20 && p.x < innerWidth - 20 && p.y < innerHeight - 20 && R.every(r => p.x < r.left - 25 || p.x > r.right + 25 || p.y < r.top - 20)) ? true : D;';
    const wide = await js(free); check('no button covers the dice on a wide window', wide === true, wide); await shot('16-wide-title');
    await key('Enter'); await shot('17-wide-levels'); await key('Escape');
    await js('g.save.d.done = 16; g.save.write();'); await size(768, 1024); await load(); await nap(1200); await shot('18-tablet-frozen');
    await until('T.dice.dice.player[2].t >= T.dice.dice.player[2].dur'); const tab = await js(free); check('nor on a tablet', tab === true, tab);
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
    // The best picture, with the eyes in the passage.
    await js('g.save.d.done = 0; g.save.d.played = false; g.save.write();'); await size(W, H);
    await send('Page.navigate', { url: pageUrl('../index.html', 'quality=high&eyes') }); await nap(600); await until('g && T.on'); await until('T.time > 5.2 && T.eyes.group.visible', 120); await js('T.update = () => {};'); await shot('19-high');
  } catch (e) { bad++; console.log('FAIL', e.message); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill();
    await nap(1200);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? `${bad} FAILED` : `all ${done} checks passed`, out);
  process.exit(bad ? 1 : 0);
})();
