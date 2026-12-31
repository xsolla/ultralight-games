// Marks every style sheet and script in index.html with a short code made from its content: css/battle.css?v=1a2b3c4d.
// A changed file gets a new address, so a phone cannot keep an old copy of one file and take a new copy of another.
// node labs/tests/stamp.js          after changes in css/, js/ or lib/, before the game is published
// node labs/tests/stamp.js check    changes nothing; fails if a code is out of date (battle-test.js does this too)
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '../..'), page = path.join(root, 'index.html');

function stamp(write) {
  const old = [], was = fs.readFileSync(page, 'utf8');
  const now = was.replace(/((?:href|src)=")((?:css|js|lib)\/[^"?]+)(\?v=\w+)?"/g, (all, a, file, v) => {
    // Git may change the line ends; that is not a change.
    const code = '?v=' + crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file), 'latin1').replace(/\r/g, ''), 'latin1').digest('hex').slice(0, 8);
    if (code !== v) old.push(file);
    return a + file + code + '"';
  });
  if (write && now !== was) fs.writeFileSync(page, now);
  return old;
}
module.exports = { stamp };

if (require.main === module) {
  const check = process.argv[2] === 'check', old = stamp(!check);
  console.log(old.length ? (check ? 'out of date: ' : 'new codes: ') + old.join(', ') : 'all codes are up to date');
  if (check && old.length) process.exitCode = 1;
}
