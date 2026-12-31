// The music in the real game page, in Edge: which track plays where, the cross-fade, the kept place of the travel
// music, the treasure music and what comes after it, the sound button. Also checks the files.
// node labs/tests/music-test.js      (Node 22 or newer)
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9800 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-mt-'));
  // The browser's own rule stays on: no sound before the first press.
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', '--mute-audio', '--autoplay-policy=document-user-activation-required', '--allow-file-access-from-files', '--ignore-gpu-blocklist',
    '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { await nap(500); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(p => p.type === 'page'); } catch (e) { /* not up yet */ } }
    if (!page) throw new Error('Edge did not start');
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
      const r = (await send('Runtime.evaluate', { expression: '(async () => { const g = window.__game, M = window.RDC && RDC.Music, v = g && g.game, e = v && v.e, d = g && g.save.d, T = g && g.title, F = g && g.fork, P = g && g.prize; ' + code + ' })()', awaitPromise: true, returnByValue: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const until = async (code, sec) => { for (let i = 0; i < (sec || 20) * 10; i++) { if (await js('return !!(' + code + ')')) return true; await nap(100); } return false; };
    const load = async () => { await send('Page.navigate', { url: pageUrl('../index.html', 'quality=low&r=' + (++id)) }); await nap(600); await until('g && (T.on || F.on)'); await js('if (T.guests) T.guests.hold = true;'); };
    // What is heard now: { name: [volume, seconds] }
    const heard = () => js('const o = {}; for (const n in M.live) { const a = M.live[n].a; if (!a.paused) o[n] = [+a.volume.toFixed(3), +a.currentTime.toFixed(2)]; } return o;');
    const only = async (name) => { const ok = await until(`Object.keys(M.live).every(n => (n === "${name}") === !M.live[n].a.paused) && M.live["${name}"].k === 1`, 8); check('only this plays: ' + name, ok, await heard()); };
    const press = async (sel) => { const [x, y] = await js(`const r = document.querySelector('${sel}').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];`); for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await nap(60); };
    const place = (name) => js(`return M.live["${name}"].a.currentTime`);

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await load(); await js('localStorage.clear()'); await load();

    // --- The files ---
    const dir = path.join(__dirname, '../../assets/bgm'), want = await js('return Object.values(M.TRACKS).map(t => t.file + ".mp3")');
    check('every track has its file and every file a track', want.slice().sort().join() === fs.readdirSync(dir).sort().join(), want);
    check('every biome has its two tracks', await js('return RDC.Labyrinth.BIOMES.every(b => M.TRACKS[b + ".travel"] && M.TRACKS[b + ".fight"])'));
    check('every file can be played', await js('const l = await Promise.all(Object.values(M.TRACKS).map(t => new Promise(r => { const a = new Audio(M.DIR + encodeURIComponent(t.file) + ".mp3"); a.onloadedmetadata = () => r(a.duration > 10); a.onerror = () => r(false); }))); return l.every(Boolean);'));

    // --- The title screen ---
    check('silence before the first press', Object.keys(await heard()).length === 0 && await js('return M.now') === 'title', await heard());
    await press('.tt-gear'); await only('title');
    check('it repeats', await js('const a = M.live.title.a; a.currentTime = a.duration - 0.4; await new Promise(r => setTimeout(r, 1200)); return !a.paused && a.currentTime < 5;'), await heard());
    await press('.tt-x');

    // --- Into the labyrinth, a fight, back ---
    await press('.tt-main'); await until('e');
    const mix = []; for (let i = 0; i < 12; i++) { mix.push(await heard()); await nap(60); }
    check('a cross-fade: both are heard for a moment', mix.some(m => m.title && m['crystal.travel'] && m.title[0] > 0.05 && m['crystal.travel'][0] > 0.05), mix);
    await only('crystal.travel'); await js('M.live["crystal.travel"].a.currentTime = 60;');
    const meet = 'e.cave().enemy = { id: "slime", count: 1, elite: false }; v.enter(v.getView()); v.draw(); v.fight();';
    await js(meet); await until('v.fighting'); check('Fight! brings the fight music', await js('return M.now') === 'crystal.fight'); await only('crystal.fight');
    const kept = await place('crystal.travel'); await nap(1500); check('the travel music waits', kept >= 60 && kept < 64 && await place('crystal.travel') === kept, kept);
    await js('const b = v.battle; b.close(); b.last.onEnd({ won: true, hp: 88, rounds: 1, bar: b.blood.rect(b.hpEl) });'); await only('crystal.travel');
    const back = await place('crystal.travel'); check('and goes on from the same place', back >= kept && back < kept + 4, [kept, back]);
    await js(meet); await until('M.now === "crystal.fight" && !M.live["crystal.fight"].a.paused'); check('the next fight starts its music anew', await place('crystal.fight') < 1.5, await place('crystal.fight')); await only('crystal.fight');
    await js('v.o.onMenu();'); await only('title');
    await js('T.o.onPlay(1);'); await nap(300); check('a new labyrinth starts the travel music anew', await place('crystal.travel') < 2, await place('crystal.travel')); await only('crystal.travel');

    // --- A saved place in the cave of an elite: it attacks at once ---
    await js('e.cave().enemy = { id: "golem", count: 1, elite: true }; v.o.onChange(e); v.o.onMenu();'); await only('title');
    await load(); await press('.tt-main'); await until('v.fighting'); check('an elite in a restored labyrinth brings the fight music', await js('return M.now') === 'crystal.fight', await js('return M.now')); await only('crystal.fight');
    await js('const b = v.battle; b.close(); b.last.onEnd({ won: true, hp: 88, rounds: 1, bar: b.blood.rect(b.hpEl) });'); await only('crystal.travel');

    // --- The treasure ---
    await js('M.live["crystal.travel"].a.currentTime = 80;');
    const chest = 'window.__first = null; const pl = M.treasure; M.treasure = () => { const r = pl(); window.__first = M.live.treasure.a.volume; M.treasure = pl; return r; }; e.s.at = e.s.lab.treasure; e.cave().enemy = null; e.cave().things = []; for (const c of e.s.lab.caves) e.s.seen[c.id] = true; v.enter(v.getView()); v.draw(); v.chest();';
    await js(chest); await until('M.now === "treasure"'); check('the treasure music is at full volume at once', await js('return window.__first === M.live.treasure.a.volume && window.__first > 0.45'), await js('return window.__first'));
    check('without the short fanfare', await js('return !RDC.Sfx.log.includes("sting_treasure")')); await only('treasure'); await until('P.on');
    const wait = await place('crystal.travel');
    await js('const a = M.live.treasure.a; a.currentTime = a.duration - 0.5;'); await only('crystal.travel');
    const on = await place('crystal.travel'); check('it plays once, then travel goes on', wait >= 80 && on >= wait && on < wait + 4, [wait, on]);
    await js('P.pick(P.prize.ids[0]);'); await until('document.querySelector(".pz-three .up")'); await nap(1500);
    await js('P.pick(P.prize.ids[0]); P.take(); P.act("home");'); await until('F.on'); check('still travel at the three ways', await js('return M.now') === 'crystal.travel');
    await load(); check('after a reload there too', await js('return F.on && M.now') === 'crystal.travel'); await until('F.ready'); await js('F.choose(2);'); await until('T.on'); check('then the title', await js('return M.now') === 'title');
    await press('.tt-gear'); await only('title'); await press('.tt-x');

    // New music may come before the treasure music ends.
    await js('T.o.onPlay(2);'); await until('e'); const biome = await js('return e.s.lab.biome'); check('the chosen caves have their own music', biome !== 'crystal' && await js('return M.now') === biome + '.travel');
    await js(chest); await until('M.now === "treasure" && P.on'); await js('v.o.onMenu(); P.hide();'); await only('title'); await nap(500); check('the title stays', await js('return M.now') === 'title');

    // --- The button ---
    const mode = () => js('return document.querySelector(".tt-fs .sound").dataset.mode');
    await js('d.prize = d.fork = null; T.show();'); await press('.tt-fs .sound'); check('first press: no music, sounds stay', await mode() === 'musicoff' && await js('return RDC.Sfx.on && !M.on')); await nap(1300);
    check('silence', Object.keys(await heard()).length === 0, await heard());
    check('without music the chest has its fanfare', await js('return M.treasure()') === false && await js('return M.now') === 'title');
    await press('.tt-fs .sound'); check('second press: nothing at all', await mode() === 'off' && await js('return !RDC.Sfx.on && !M.on'));
    await load(); check('it is remembered', await mode() === 'off');
    await press('.tt-fs .sound'); check('third press: everything', await mode() === 'on' && await js('return RDC.Sfx.on && M.on')); await only('title');
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed');
  process.exit(bad ? 1 : 0);
})();
