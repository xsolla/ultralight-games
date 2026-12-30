// Automatic test of the labyrinths: thousands of generated fields, the 80% rule,
// and players who waste bombs and scatter keys, and still have to reach the treasure.
// node labs/tests/labyrinth-test.js [labyrinths per level, default 200]
// node labs/tests/labyrinth-test.js show <seed> <level>      draws one labyrinth
'use strict';
for (const f of ['core/rng', 'data/cards', 'data/gear', 'data/enemies', 'labyrinth/generator', 'labyrinth/explore']) require('../../js/' + f + '.js');
const RDC = globalThis.RDC, L = RDC.Labyrinth;
let done = 0, bad = 0;
const check = (what, ok, info) => { done++; if (!ok) { bad++; if (bad < 20) console.log('FAIL', what, info === undefined ? '' : JSON.stringify(info)); } };

function draw(lab) {
  const must = L.mandatory(lab), rows = [];
  for (let y = 0; y < 10; y++) {
    let a = '', b = '';
    for (let x = 0; x < 10; x++) {
      const c = lab.caves.find(o => o.x === x && o.y === y);
      if (!c) { a += '  ·   '; b += '      '; continue; }
      const t = c.things[0], mark = c.chest ? '$$' : c.id === 0 ? '@@' : (c.enemy ? (c.enemy.elite ? 'E' : c.enemy.count) : c.zone === undefined ? ' ' : '.') + (t ? { key: 'K', bomb: t.need ? 'B' : 'b', potion: 'p', gear: 'g', smoke: 's' }[t.t] : must.has(c.id) ? ' ' : '-');
      const link = (s, open) => (!s ? ' ' : s === 'open' ? open : s.startsWith('door') ? s[5].toUpperCase() : 'x');
      a += '[' + mark + ']' + link(c.side[1], '-') + link(c.side[1], '-'); b += ' ' + link(c.side[2], '|') + '    ';
    }
    rows.push(a, b);
  }
  console.log(rows.join('\n'));
  console.log(`level ${lab.level}, ${lab.caves.length} caves, ${must.size} cannot be skipped, found on try ${lab.tries}`);
}
if (process.argv[2] === 'show') { draw(L.generate(+process.argv[3] || 1, +process.argv[4] || 1)); process.exit(); }

// Walks to a cave with real moves, winning every battle on the way.
function go(e, goal) {
  const from = new Map([[e.s.at, null]]), queue = [e.s.at];
  while (queue.length && !from.has(goal)) { const id = queue.shift(); for (let d = 0; d < 4; d++) if (e.passable(d, id)) { const n = e.beside(d, id).id; if (!from.has(n)) { from.set(n, { id, d }); queue.push(n); } } }
  if (!from.has(goal)) return false;
  const way = [];
  for (let id = goal; from.get(id); id = from.get(id).id) way.unshift(from.get(id).d);
  if (e.enemy) e.fight(true, 5);
  for (const d of way) { if (!e.move(d).ok) return false; if (e.enemy) e.fight(true, 5); }
  return true;
}
const slotOf = (e, f) => e.s.slots.findIndex(t => t && f(t));

// A careless player: wanders, takes things, drops them anywhere, blasts any wall, runs through smoke.
function mess(e, rng, n) {
  for (let i = 0; i < n; i++) {
    if (e.enemy) { const s = slotOf(e, t => t.t === 'smoke'); if (s >= 0 && !e.enemy.elite) e.smoke(s, rng.pick(e.exits()).dir); else e.fight(true, rng.int(0, 10)); }
    const r = rng.next(), slot = rng.int(0, 3);
    if (r < 0.62) e.move(rng.int(0, 3));
    else if (r < 0.82) e.take(0);
    else if (r < 0.9) e.drop(slot);
    else if (r < 0.95) { const t = e.targets(slot); if (t.length) e.bomb(slot, rng.pick(t)); }
    else e.use(slot);
  }
}

// Then finishes the labyrinth properly. Returns null, or what got stuck.
function solve(e) {
  const lab = e.s.lab;
  for (let turn = 0; turn < 60; turn++) {
    if (e.enemy) e.fight(true, 5);
    const open = e.reach();
    if (open.has(lab.treasure)) { go(e, lab.treasure); return e.openChest().ok ? null : 'chest does not open'; }
    let acted = false;
    for (const id of open) {
      for (let d = 0; d < 4 && !acted; d++) {
        const k = e.kind(d, id);
        if (k === 'door') { const s = slotOf(e, t => t.t === 'key' && t.color === e.color(d, id)); if (s >= 0) { go(e, id); acted = e.use(s).ok; if (!acted) return 'key does not work'; } }
        if (k === 'crack' && !open.has(e.beside(d, id).id)) { const s = slotOf(e, t => t.t === 'bomb' || t.t === 'charge'); if (s >= 0) { go(e, id); acted = e.bomb(s, d).ok; if (!acted) return 'bomb does not work'; } }
      }
      if (acted) break;
    }
    if (acted) continue;
    // Nothing to open yet: fetch a key that fits a reachable door, or any bomb.
    const doors = new Set();
    for (const id of open) for (let d = 0; d < 4; d++) if (e.kind(d, id) === 'door') doors.add(e.color(d, id));
    const want = (t) => (t.t === 'key' && doors.has(t.color)) || t.t === 'bomb' || t.t === 'charge';
    const id = [...open].find(i => e.cave(i).things.some(want));
    if (id === undefined) return 'nothing left to do';
    go(e, id);
    if (e.freeSlot() < 0) e.drop(Math.max(0, slotOf(e, t => !want(t))));
    if (!e.take(e.cave().things.findIndex(want)).ok) return 'cannot take';
  }
  return 'too many turns';
}

const N = +process.argv[2] || 200, copy = (o) => JSON.parse(JSON.stringify(o));
console.log('level caves  must visit (min)  tries avg/max  ms avg  charges given');
for (let level = 1; level <= 25; level++) {
  let min = 1, tries = 0, most = 0, ms = 0, charges = 0;
  for (let i = 0; i < N; i++) {
    const seed = i * 7919 + level, t0 = performance.now(), lab = L.generate(seed, level);
    ms += performance.now() - t0; tries += lab.tries; most = Math.max(most, lab.tries);
    check(`valid ${seed}/${level}`, !L.validate(lab).length, L.validate(lab));
    min = Math.min(min, L.mandatory(lab).size / lab.caves.length);
    const rare = lab.caves.filter(c => c.enemy && c.enemy.elite).length;
    check(`elites ${seed}/${level}`, rare === L.plan(level).elites, rare);
    const p = L.plan(level), loot = lab.caves.reduce((n, c) => n + c.things.filter(t => t.t !== 'key' && !t.need).length, 0);
    check(`nothing is left out ${seed}/${level}`, loot === p.gear + p.potions + p.smoke + p.extraBombs, loot);
    if (level === 1) {
      const [a, b, c, d, x] = lab.caves, to = (p, q) => p.side.findIndex((s, i) => s && L.beside(lab, p.id, i) === q), key = b.things.find(t => t.t === 'key'), door = to(a, x), way = to(a, b);
      check('level 1: five caves in one line and a locked one', lab.caves.length === 5 && way >= 0 && to(b, c) >= 0 && to(c, d) >= 0 && d.chest && a.side.filter(Boolean).length === 2, lab);
      check('level 1: one monster, then two', b.enemy.count === 1 && c.enemy.count === 2 && b.enemy.id !== c.enemy.id && !d.enemy && !x.enemy, lab);
      check('level 1: armor behind the door, its key at the first monster', key && a.side[door] === 'door:' + key.color && x.things.length === 1 && RDC.GEAR[x.things[0].id].slot === 'armor' && RDC.GEAR[x.things[0].id].armor > 0, lab);
      check('level 1: the player faces the way on, the door is to the side', new RDC.Explore({ lab: copy(lab) }).s.heading === way && (door - way + 4) % 2 === 1);
      check('level 1: no way around the first battle', lab.caves.every(q => q.things.every(t => t.t !== 'smoke' && t.t !== 'bomb')));
    }
    check(`nothing stands in the first cave`, !lab.caves[0].enemy && !lab.caves[0].things.length);

    const clean = new RDC.Explore({ lab: copy(lab) }), why = solve(clean);
    check(`careful player ${seed}/${level}`, why === null, why);
    check(`80% walked ${seed}/${level}`, clean.seenCount >= lab.caves.length * 0.8, clean.seenCount);

    const rng = new RDC.Rng(seed + 5), wild = new RDC.Explore({ lab: copy(lab) });
    for (let k = 0; k < 4 && !wild.s.over; k++) mess(wild, rng, 150);
    const add = wild.offerCharge;
    wild.offerCharge = function () { const r = add.call(this); if (r !== null) charges++; return r; };
    const stuck = solve(new RDC.Explore({ state: copy(wild.s) }));
    check(`careless player ${seed}/${level}`, stuck === null, stuck);
    if (wild.s.lab.caves.some(c => c.things.some(t => t.t === 'charge')) || wild.s.slots.some(t => t && t.t === 'charge')) charges++;
  }
  console.log(String(level).padEnd(6) + String(L.plan(level).caves).padEnd(7) + (min * 100).toFixed(0).padStart(4) + '%'.padEnd(13) + ((tries / N).toFixed(1) + ' / ' + most).padEnd(15) + (ms / N).toFixed(1).padEnd(8) + charges);
}
check('the same seed gives the same labyrinth', JSON.stringify(L.generate(42, 9)) === JSON.stringify(L.generate(42, 9)));

// --- Rules one by one, on a small hand-made labyrinth: 0 → 1 → 2, a door to 3, a crack to 4 ---
function small() {
  const c = (id, x, y, zone, side, things) => ({ id, x, y, zone, core: true, side, things: things || [], enemy: null, chest: id === 4 });
  return new RDC.Explore({ lab: { level: 1, biome: 'crystal', treasure: 4, caves: [
    c(0, 0, 1, 0, [null, 'open', null, null]), c(1, 1, 1, 0, [null, 'open', 'crack', 'open'], [{ t: 'potion' }]),
    c(2, 2, 1, 0, ['door:red', null, null, 'open'], [{ t: 'key', color: 'red' }, { t: 'bomb', need: true }]),
    c(3, 2, 0, 1, [null, null, 'door:red', null], [{ t: 'gear', id: 'vest' }, { t: 'gear', id: 'crystalMail' }]),
    c(4, 1, 2, 1, ['crackfar', null, null, null]) ] } });
}
{
  const e = small();
  check('faces the passage', e.s.heading === 1);
  check('rock is rock', e.kind(0) === 'rock' && e.move(0).why === 'rock');
  e.move(1); check('crack stops the player', e.move(2).why === 'crack');
  check('potion is refused at full health', (e.take(0), e.use(0).why === 'healthy'));
  e.s.hp = 90; check('potion heals up to 100', e.use(0).healed === 10 && e.s.hp === 100 && !e.s.slots[0]);
  e.move(1); check('door is locked', e.move(0).why === 'door');
  e.take(0); e.take(0); check('two things taken', e.s.slots.filter(Boolean).length === 2);
  check('a bomb does not work on a door', !e.targets(1).includes(0));
  check('a bomb does not work on rock', e.targets(1).length === 0 && e.use(1).why === 'nowall');
  check('the key opens the door and is gone', e.use(0).opened === 0 && !e.s.slots[0]);
  check('the door is open from both sides', e.kind(0) === 'open' && e.kind(2, 3) === 'open');
  e.move(0); e.take(0); check('armor is put on', e.s.armor === 'vest');
  check('the old armor stays in the cave', e.take(0).old === 'vest' && e.cave().things[0].id === 'vest' && e.s.armor === 'crystalMail');
  e.cave(4).enemy = { id: 'slime', count: 2, elite: false };
  e.move(2); e.move(3);
  check('no warning through a closed wall', e.danger().length === 0);
  check('the bomb opens the crack', e.bomb(1, 2).ok && e.kind(2) === 'blasted' && e.kind(0, 4) === 'blasted');
  check('eyes warn about the group', e.danger().length === 1 && e.danger()[0].count === 2);
  e.move(2); check('enemies close the passages', e.move(0).why === 'enemy' && e.openChest().why === 'enemy');
  e.fight(true, 500); check('a win never kills', e.s.hp === 1);
  check('100% gives the bonus', e.openChest().bonus === true && e.s.over === 'won');
}
{
  const e = small();
  e.move(1); e.move(1); e.take(1); e.s.lab.caves.push({ id: 5, x: 2, y: 2, zone: 0, core: false, side: [null, null, null, null], things: [], enemy: null });
  check('wasting the needed bomb brings a small charge', e.bomb(0, 2).charge === 2 && e.cave(2).things.some(t => t.t === 'charge'));
  e.take(e.cave().things.findIndex(t => t.t === 'charge'));
  check('the charge does not work on a plain wall', e.use(0).why === 'nocrack');
  e.move(3); check('the charge breaks the crack', e.bomb(0, 2).ok);
  check('no second charge once the way is open', e.offerCharge() === null);
}
{
  const e = small();
  e.s.slots = [{ t: 'potion' }, { t: 'potion' }, { t: 'potion' }, { t: 'potion' }];
  e.move(1); check('full pockets', e.take(0).why === 'full');
  e.drop(2); check('dropped things stay', e.cave().things.length === 2 && e.s.slots[2] === null);
}
{
  // Meeting monsters is not a battle yet: 0 → 1 → 2.
  const slimes = (n, elite) => ({ id: elite ? 'golem' : 'slime', count: n, elite: !!elite });
  let e = small();
  e.s.slots = [{ t: 'potion' }, { t: 'key', color: 'red' }, { t: 'bomb' }, { t: 'smoke' }]; e.s.hp = 50;
  e.move(1); check('smoke is for monsters only', e.use(3).why === 'nosmoke');
  e.cave(2).enemy = slimes(2); e.move(1);
  check('a potion works before the battle', e.use(0).healed === 25 && e.s.hp === 75);
  check('keys, bombs and loot wait', [e.use(1), e.use(2), e.bomb(2, 2), e.take(0), e.drop(1)].every(r => r.why === 'enemy'));
  check('smoke shows the ways out', JSON.stringify(e.use(3).smoke) === '[{"dir":3,"back":true}]');
  check('no way through a door', e.smoke(3, 0).ok === false && !!e.s.slots[3]);
  const r = e.smoke(3, 3);
  check('retreat is free', r.ok && r.back && r.hurt === 0 && e.s.at === 1 && e.s.hp === 75 && !e.s.slots[3]);
  check('the monsters stay', e.cave(2).enemy.count === 2 && e.s.wins === 0);
  const run = (armor, hp, elite) => { const x = small(); x.s.slots[0] = { t: 'smoke' }; x.s.armor = armor; x.s.hp = hp; x.cave(1).enemy = slimes(elite ? 1 : 3, elite); x.move(1); return x; };
  for (let i = 0; i < 50; i++) {
    e = run(null, 100); e.s.lab.seed = i + 1; let q = e.smoke(0, 1);
    check('slipping past three costs 6 to 21', q.hurt >= 6 && q.hurt <= 21 && e.s.hp === 100 - q.hurt && e.s.at === 2 && !q.back, q);
    e = run('crystalMail', 100); e.s.lab.seed = i + 1; q = e.smoke(0, 1); check('armor softens it', q.hurt >= 3 && q.hurt <= 15, q);
    e = run(null, 3); e.s.lab.seed = i + 1; e.smoke(0, 1); check('it never kills', e.s.hp === 1);
  }
  e.move(3); check('they wait on the way back', e.s.at === 1 && e.enemy.count === 3 && e.move(3).why === 'enemy');
  e = run(null, 100, true); check('smoke does not work on an elite', e.use(0).why === 'boss' && e.smoke(0, 3).why === 'boss' && !!e.s.slots[0]);
}
console.log(bad ? `${bad} of ${done} checks FAILED` : `all ${done} checks passed`);
if (bad) process.exitCode = 1;
