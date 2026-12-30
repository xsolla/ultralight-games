// Looks for broken pixels: draws many caves in Edge at high quality and counts the ones that are not a number.
// A single one becomes a bright glowing spot, a row of them a glowing string across the cave.
// node labs/tests/pixel-test.js [caves per biome, default 8] [views per cave, default 8] [soft]      (Node 22 or newer)
// It uses the real graphics card, because cards differ here; soft draws without one.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pageUrl } = require('./shot.js');

const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const N = +process.argv[2] || 8, VIEWS = +process.argv[3] || 8, PORT = 9200 + process.pid % 150;
const nap = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-px-'));
  const proc = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', ...(process.argv[4] === 'soft' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), '--ignore-gpu-blocklist',
    '--allow-file-access-from-files', '--user-data-dir=' + profile, '--remote-debugging-port=' + PORT, 'about:blank'], { stdio: 'ignore' });
  let ws, bad = 0;
  try {
    let page = null;
    for (let i = 0; i < 60 && !page; i++) { await nap(500); try { page = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(p => p.type === 'page'); } catch (e) { /* not up yet */ } }
    if (!page) throw new Error('Edge did not start');
    ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = () => j(new Error('no connection to Edge')); });
    let id = 0;
    const waiting = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data), w = waiting.get(d.id); if (w) { waiting.delete(d.id); d.error ? w.j(new Error(d.error.message)) : w.r(d.result); } };
    const send = (method, params) => new Promise((r, j) => { waiting.set(++id, { r, j }); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    const js = async (code) => {
      const r = await send('Runtime.evaluate', { expression: '(() => { ' + code + ' })()', returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      return r.result.value;
    };
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 640, height: 400, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: pageUrl('labyrinth-lab.html', 'quality=high') });
    for (let i = 0; i < 100 && !(await js('return !!window.__explore')); i++) await nap(200);
    console.log(await js('const g = window.__explore.cr.renderer.getContext(), x = g.getExtension("WEBGL_debug_renderer_info"); return x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : "unknown card";'));
    for (const biome of ['crystal', 'mushroom', 'ember', 'frozen']) {
      let sum = 0, views = 0;
      const where = [];
      for (let seed = 1; seed <= N; seed++) {
        const r = await js(`
          const cr = window.__explore.cr, T = () => cr.bloom.targets;
          const view = RDC.CaveBuilder.build({ seed: ${seed * 7919}, biome: '${biome}', slots: ['passage', 'passage', 'passage', 'wall'], states: { door: null }, quality: 'high' });
          cr.setView(view); cr.resetPose();
          const out = [], why = {};
          const count = () => {
            const w = T().w, h = T().h, px = new Uint16Array(w * h * 4);
            cr.renderer.readRenderTargetPixels(T().scene, 0, 0, w, h, px);
            let n = 0;
            for (let i = 0; i < px.length; i++) if (i % 4 < 3 && (px[i] & 0x7c00) === 0x7c00) { n++; i |= 3; }
            return n;
          };
          for (let k = 0; k < ${VIEWS}; k++) {
            // The edge of a light shaft depends on where the camera stands, so it moves a little too.
            cr.pose.yaw = cr.targetYaw = (k % 4) * Math.PI / 2;
            cr.pose.x = Math.sin(k * 2.4) * 0.6; cr.pose.z = view.shape.cam.z + Math.cos(k * 1.7) * 0.5;
            cr.render(0.4);
            const n = count();
            out.push(n);
            // Hide the parts of the cave one by one to see whose pixels they are.
            if (n && !why.done) {
              why.done = true;
              const parts = [];
              view.group.traverse(o => { if (o.material && o.visible) parts.push(o); });
              for (const o of parts) {
                o.visible = false; cr.render(0); const left = count(); o.visible = true;
                if (left < n) why[[o.type, o.name, o.geometry && o.geometry.type, o.material.type, 'order ' + o.renderOrder, o.material.customProgramCacheKey ? String(o.material.customProgramCacheKey()).slice(0, 40) : '', 'env ' + !!o.material.envMap].join(' ')] = n - left;
              }
            }
          }
          cr.setView(null); view.dispose();
          return { out, why, samples: T().samples };`);
        delete r.why.done;
        if (Object.keys(r.why).length) console.log('     cave ' + seed * 7919 + ':', JSON.stringify(r.why));
        if (r.samples !== 4) throw new Error('edges are not smoothed, so this test proves nothing');
        r.out.forEach((n, k) => { views++; if (n) { sum += n; where.push(seed * 7919 + '/' + k + ':' + n); } });
      }
      if (sum) bad++;
      console.log(sum ? 'FAIL' : 'ok  ', biome, views + ' views,', sum + ' broken pixels in ' + where.length + ' views', where.slice(0, 8).join(' '));
    }
  } catch (e) { bad++; console.log('FAIL', e.message); } finally {
    if (ws) { try { ws.send('{"id":1000000,"method":"Browser.close"}'); } catch (e) { /* already gone */ } await nap(500); ws.close(); }
    proc.kill();
    await nap(1200);
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { /* only a temp folder */ }
  }
  process.exit(bad ? 1 : 0);
})();
