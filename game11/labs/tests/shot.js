// Headless screenshot of a lab page with Microsoft Edge (Windows).
// node labs/tests/shot.js "<query>" <out.png> [width] [height] [budgetMs] [page]
// page defaults to cave-lab.html; pass monster-lab.html for the Monster Lab.
// Exits with code 1 when Edge did not write the picture.
'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

function shoot(url, out, w, h, budget) {
  out = path.resolve(out);
  fs.rmSync(out, { force: true });
  // Edge may hand over to a detached process and return at once, so wait for the
  // picture itself. A fresh profile each time keeps runs from blocking each other.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-edge-'));
  const logFile = path.join(profile, 'console.log');
  spawnSync(edge, [
    '--headless=new', '--no-first-run', '--disable-extensions', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-logging', '--log-file=' + logFile, '--v=0',
    '--allow-file-access-from-files', '--user-data-dir=' + profile,
    `--window-size=${w},${h}`, `--virtual-time-budget=${budget}`, `--screenshot=${out}`, url,
  ], { stdio: 'ignore', timeout: 120000 });
  const size = () => { try { return fs.statSync(out).size; } catch (e) { return 0; } };
  const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  for (let waited = 0, last = 0; waited < 90000; waited += 250) {
    const now = size();
    if (now > 0 && now === last) break;
    last = now;
    nap(250);
  }
  nap(300);
  let text = '';
  try { text = fs.readFileSync(logFile, 'utf8'); } catch (e) { /* no log written */ }
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { /* still locked; it is only a temp folder */ }
  const log = text.split(/\r?\n/)
    .filter(l => /CONSOLE/.test(l) && !/deprecated|GPU stall|ProtocolLaunch|chrome-extension/.test(l))
    .map(l => l.replace(/^.*?CONSOLE[^\]]*\]\s*/, ''));
  return { ok: size() > 0, out, log };
}

function pageUrl(file, query) {
  return 'file:///' + path.join(__dirname, '..', file).replace(/\\/g, '/') + '?' + query;
}

module.exports = { shoot, pageUrl };

if (require.main === module) {
  const [, , query = '', out = 'shot.png', w = '540', h = '960', budget = '9000', file = 'cave-lab.html'] = process.argv;
  const r = shoot(pageUrl(file, query), out, w, h, budget);
  for (const l of r.log) console.log(l);
  console.log(r.ok ? 'saved' : 'FAILED, no picture written:', r.out);
  if (!r.ok) process.exitCode = 1;
}
