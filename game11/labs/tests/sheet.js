// Contact sheet: several moments of a lab in one picture.
// node labs/tests/sheet.js <out.png> <columns> "<query>" "<query>" ...
// A query with "enemy=" opens the battle prototype, any other the Monster Lab:
//   "monster=bat&anim=attack&t=0.6"      "enemy=slime&n=2&seed=77&auto=1&t=8"
// The scene is fast-forwarded to t and frozen there, so every cell shows that exact moment.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { shoot, pageUrl } = require('./shot.js');

const [, , out, cols, ...queries] = process.argv;
const W = 540, H = 960;      // Edge opens no window narrower than about 500 px and crops the picture instead
const CW = 432, CH = 768;    // cell size in the sheet
const CAP = 34;              // the caption under each picture
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rdc-sheet-'));
let failed = 0;
const cells = queries.map((q, i) => {
  const battle = /(^|&)enemy=/.test(q);
  const url = battle ? pageUrl('battle-lab.html', 'start=1&quality=high&hold=1&' + q) : pageUrl('monster-lab.html', 'ui=0&fps=0&quality=high&hold=1&' + q);
  const r = shoot(url, path.join(dir, i + '.png'), W, H, battle ? 1500 : 400);
  for (const l of r.log) console.log(`[${q}] ${l}`);
  if (!r.ok) { failed++; console.log('FAILED', q); }
  return `<figure><img src="${i}.png"><figcaption>${q.replace(/&/g, ' ')}</figcaption></figure>`;
});
const n = +cols, rows = Math.ceil(queries.length / n);
fs.writeFileSync(path.join(dir, 'sheet.html'), `<style>*{margin:0}body{width:${CW * n}px;background:#000;font:13px sans-serif;color:#fff}
figure{float:left;width:${CW}px;height:${CH + CAP}px;overflow:hidden}img{display:block;width:${CW}px;height:${CH}px}figcaption{padding:1px 5px}</style>${cells.join('')}`);
const s = shoot('file:///' + path.join(dir, 'sheet.html').replace(/\\/g, '/'), out, CW * n, (CH + CAP) * rows, 1000);
fs.rmSync(dir, { recursive: true, force: true });
console.log(s.ok ? 'saved' : 'FAILED', s.out);
if (failed || !s.ok) process.exitCode = 1;
