// The four cards on the title screen: they come, float and are taken by the wind. Moves the time by itself and takes pictures.
// node labs/tests/title-cards-test.js <folder for pictures> [wide | small | tablet] [calm]
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [, , folder, ...more] = process.argv, has = (k) => more.includes(k), size = ['wide', 'small', 'tablet'].find(has) || 'phone';
const [W, H] = { phone: [390, 844], wide: [1366, 768], small: [360, 600], tablet: [768, 1024] }[size];
const out = path.resolve(folder || 'title-cards-test'), PORT = 9600 + process.pid % 90, nap = (ms) => new Promise(r => setTimeout(r, ms));
let bad = 0, done = 0;
const check = (what, ok, info) => { done++; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', what, ok || info === undefined ? '' : JSON.stringify(info)); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-tc-'));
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
      const r = (await send('Runtime.evaluate', { expression: '(async () => { const g = window.__game, T = g && g.title, C = T && T.tease, V = T && T.guests; ' + code + ' })()', awaitPromise: true, returnByValue: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    const until = async (code) => { for (let i = 0; i < 150; i++) { if (await js('return !!(' + code + ')')) return true; await nap(100); } return false; };
    const run = (sec) => js(`for (let i = Math.round(${sec} * 60); i > 0; i--) window.__u.call(T, 1 / 60);`);
    const shot = async (name) => { await nap(120); const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 88 }); fs.writeFileSync(path.join(out, size + (has('calm') ? '-calm' : '') + '-' + name + '.jpg'), Buffer.from(r.result.data, 'base64')); };
    const boxes = () => js('return C.cards.map(c => { const r = c.e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, (r.left + r.right) / 2, (r.top + r.bottom) / 2].map(x => +x.toFixed(1)); });');

    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: size === 'wide' ? 1 : 2, mobile: size !== 'wide' });
    const load = async () => { await send('Page.navigate', { url: pageUrl('../index.html', 'quality=high&r=' + (++id)) }); await nap(600); await until('g && T.on'); await js('window.__u = T.update; T.update = () => {};'); };
    await load(); await js('localStorage.clear();'); await load();
    if (has('calm')) await js('g.save.d.settings.calm = true; g.save.write();'), await load();

    await js('T.show();'); await run(1.7);
    check('a new player sees the cards first', await js('return C.on && !V.busy && !V.gen'));
    check('one of every rarity', await js('return C.cards.map(c => RDC.CARDS[c.id].rarity).join()') === 'common,uncommon,rare,legendary');
    await run(0.3); await shot('0-come'); await run(2.2); await shot('1-float');
    const at = await boxes(), free = await js('const f = T.name.getBoundingClientRect().bottom, l = T.low.getBoundingClientRect().top; return [f, l];');
    check('all of them are in the window', at.every(b => b[0] >= 0 && b[2] <= W), at);
    check('between the name and the buttons', at.every(b => b[1] >= free[0] - 14 && b[3] <= free[1] + 14), [free, at]);
    check('they do not cover each other', at.every((a, i) => at.every((b, j) => i >= j || a[2] < b[0] + 12 || b[2] < a[0] + 12 || a[3] < b[1] + 12 || b[3] < a[1] + 12)), at);
    // Every card of the game in the place of the first one.
    const tight = await js('const box = C.cards[0].e, own = box.firstChild, out = []; for (const id of RDC.CARD_IDS) { const c = RDC.CardFace.card(id, "slot3"); c.append(RDC.CardFace.el("b", "tc-rare", "Legendary")); box.replaceChildren(c); const x = c.querySelector(".text"), r = c.querySelector(".tc-rare"); if (x.offsetTop + x.offsetHeight > r.offsetTop + 1) out.push([id, x.offsetTop + x.offsetHeight - r.offsetTop]); } box.replaceChildren(own); return out;');
    check('the text of every card fits', tight.length === 0, tight);
    const hit = await js(`return document.elementFromPoint(${at[0][4]}, ${at[0][5]}).closest('#tc') === null`); check('a tap goes through them', hit);
    check('monsters wait', await js('return !V.busy && V.pause > 0'));
    // Nothing jumps when the wind takes over.
    await js('while (C.t < 5.2 - 1 / 60) window.__u.call(T, 1 / 60);'); const a = await boxes(); await js('window.__u.call(T, 1 / 60); window.__u.call(T, 1 / 60);'); const b = await boxes();
    check('nothing jumps when the wind comes', await js('return C.blown') && a.every((p, i) => Math.hypot(p[4] - b[i][4], p[5] - b[i][5]) < 4), [a, b]);
    if (has('calm')) { await run(0.5); await shot('2-shine'); check('no wind in calm mode', await js('return C.wind.back.hidden && C.wind.front.hidden')); await run(1.5); }
    else {
      let t = 0; const way = [];
      for (const s of [0.4, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8]) { while (t < s) { await run(0.05); t += 0.05; way.push(await js('const e = C.cards[3], r = e && e.e.getBoundingClientRect(), k = C.k; return e ? [(r.left + r.right) / 2 - innerWidth / 2, (r.top + r.bottom) / 2 - C.cy * k] : null;')); } await shot('2-wind-' + s); }
      const w = way.filter(Boolean), last = w.filter(p => p[0] !== -W / 2); let turn = 0; for (let i = 1; i < last.length; i++) { const d = Math.atan2(last[i][1], last[i][0]) - Math.atan2(last[i - 1][1], last[i - 1][0]); turn += Math.atan2(Math.sin(d), Math.cos(d)); }
      check('a spiral of the wind', Math.abs(turn) > 4.5, turn); await run(1);
    }
    check('nothing is left', await js('return !C.on && C.el.hidden && C.wind.fly.children.length === 0 && C.el.querySelectorAll(".slot").length === 0'));
    await run(2.5); check('then the monsters come', await until('V.busy'));
    await js('V.dispose(); V.hold = true; T.teaseIn = 0;'); await run(1); check('the cards come again', await js('return C.on'));
    await js('T.settings(); T.teaseIn = 0; C.clear();'); await run(1); check('not over a dialog', await js('return !C.on')); await js('T.close();'); await run(0.2); check('but after it', await js('return C.on'));
    await run(1); await js('T.layout();'); check('a new size of the window clears them', await js('return !C.on'));
    await js('T.teaseIn = 0;'); await run(1); await js('T.play(1);'); await nap(400); check('Play fades them', await js('return getComputedStyle(C.el).opacity === "0"')); await run(1.2);
    check('and they are gone in the labyrinth', await until('g.game.e && !C.on && C.el.hidden'));
    check('no errors on the page', errors.length === 0, errors.slice(0, 5));
  } catch (e) { bad++; console.log('FAIL', e.message || e); } finally {
    if (ws) { ws.onmessage = null; try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill(); await nap(1000);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  console.log(bad ? bad + ' FAILED' : 'all ' + done + ' checks passed', out);
  process.exit(bad ? 1 : 0);
})();
