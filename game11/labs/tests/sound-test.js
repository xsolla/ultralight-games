// Checks the sound files against the code and the design document.
// node labs/tests/sound-test.js
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '../..'), dir = path.join(root, 'assets/sfx');
let bad = 0, done = 0;
const check = (what, ok) => { done++; if (!ok) { bad++; console.log('FAIL', what); } };

const player = fs.readFileSync(path.join(root, 'js/audio/sfx.js'), 'utf8');
const names = [...player.slice(player.indexOf('const SOUNDS'), player.indexOf('const Sfx')).matchAll(/(\w+): \{ vol/g)].map(m => m[1]);
const files = fs.readdirSync(dir).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4));
let code = '';
for (const sub of ['js/ui', 'js']) for (const f of fs.readdirSync(path.join(root, sub))) if (f.endsWith('.js')) code += fs.readFileSync(path.join(root, sub, f), 'utf8');
const doc = fs.readFileSync(path.join(root, 'Rogue_Dice_Caves_GDD.md'), 'utf8');
for (const n of names) {
  check('file for ' + n, files.includes(n));
  check('described in the design document: ' + n, doc.includes('`' + n + '.mp3`'));
  check('something plays ' + n, n === 'ui_tap' || code.includes("'" + n + "'"));
}
for (const f of files) check('a use for the file ' + f, names.includes(f));
for (const m of code.matchAll(/\bsfx\('(\w+)'/g)) check('known sound ' + m[1], names.includes(m[1]));
console.log(bad ? bad + ' FAILED' : names.length + ' sounds, all ' + done + ' checks passed');
process.exit(bad ? 1 : 0);
