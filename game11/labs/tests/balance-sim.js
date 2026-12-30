// Balance: plays whole labyrinths without graphics (GDD 9). Here each one starts with full health; gear, potions
// and smoke bombs are used the way a sensible player would. Both sides of a battle are on autopilot.
// node labs/tests/balance-sim.js [labyrinths per level, default 60] [levels, default 1,3,5,7,10,12,15,20,25] [grow|starter|both]
//   grow     the deck a player would have by then: best of 3 cards per finished level, two cards from level 6;
//            level 1 gives two common Bases, a common Modifier and a rare card
//   starter  the first deck on every level
// node labs/tests/balance-sim.js battles [N]     length and cost of single battles with the growing deck, no gear
// node labs/tests/balance-sim.js career [N] [levels] [least]    N heroes play level after level with lasting health:
//   +10 after a finished level; after a defeat the health they came with, but not less than least (default as in the game)
// node labs/tests/balance-sim.js biomes [N] [levels]     whole labyrinths of every biome on the same level: the choice must be fair
// TUNE='{"slime":1.1}' in the environment tries another might without changing the game.
'use strict';
for (const f of ['core/rng', 'data/cards', 'data/gear', 'data/enemies', 'battle/strike', 'battle/battle', 'battle/ai', 'labyrinth/generator', 'labyrinth/explore']) require('../../js/' + f + '.js');
const RDC = globalThis.RDC, HEAL = 25;
const tune = JSON.parse(process.env.TUNE || '{}');
for (const id in tune) RDC.ENEMIES[id].might = tune[id];

// --- How good a card is on average, to pick rewards and build decks ---
const ROLLS = [[1, 2, 5], [2, 4, 6], [1, 3, 4], [3, 5, 6], [2, 2, 3], [4, 5, 5], [1, 1, 6], [3, 4, 5], [2, 3, 6], [1, 5, 6], [4, 4, 2], [6, 6, 3]];
const PERMS = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
function worth(cards) {
  let sum = 0;
  for (const d of ROLLS) sum += Math.max(...PERMS.map(p => {
    const r = RDC.Strike.resolve(cards, p.map(i => d[i]), null), many = (to) => (to === 'all' ? 1.6 : 1);
    return (r.type === 'attack' ? r.triggers.reduce((a, b) => a + b, 0) * many(r.target) : 0) + r.sides.reduce((a, s) => a + s.amount * many(s.to), 0) + r.block * 0.8 + r.pierce * 0.3;
  }));
  return sum / ROLLS.length;
}
const VALUE = {};
for (const id of RDC.CARD_IDS) VALUE[id] = RDC.isBase(id) ? worth([id, 'M01', 'M05']) : (worth(['A01', id, 'M01']) + worth(['D01', id, 'M01'])) / 2;
const best = (l, n) => l.slice().sort((a, b) => VALUE[b] - VALUE[a]).slice(0, n);
const build = (all) => ['attack', 'defense'].flatMap(k => best(all.filter(id => RDC.CARDS[id].type === k), 2)).concat(best(all.filter(id => !RDC.isBase(id)), 8));

function grown(level, seed) {
  const rng = new RDC.Rng(seed * 31 + 7), all = RDC.STARTER_DECK.slice();
  const offer = (l) => { const p = RDC.Labyrinth.plan(l), r = RDC.RARITIES[rng.weighted(p.rarity)]; return rng.pick(RDC.CARD_IDS.filter(id => RDC.CARDS[id].rarity === r)); };
  const add = (list) => { const l = best(list.filter(id => all.filter(x => x === id).length < 2), 1); if (l.length) all.push(l[0]); };
  const one = (rarity, base) => rng.pick(RDC.CARD_IDS.filter(id => RDC.CARDS[id].rarity === rarity && (base === undefined || RDC.isBase(id) === base)));
  for (let l = 1; l < level; l++) {
    if (l === 1) { add([one('common', true), one('common', true), one('common', false)]); add([one('rare')]); continue; }
    add([offer(l), offer(l), offer(l)]); if (l >= 6) add([offer(l)]);
  }
  return build(all);
}

// --- One labyrinth ---
const GEAR_ORDER = RDC.RARITIES;
// biome: the way the player chose; without it a random one, as after many choices.
function play(seed, level, deck, log, start, biome) {
  const lab = RDC.Labyrinth.generate(seed, level, biome || RDC.Rng.derive(seed, 'biome').pick(RDC.Labyrinth.BIOMES)), rng = new RDC.Rng(seed + 99), gear = { weapon: null, armor: null };
  let hp = start || 100, potions = 0, smoke = 0, n = 0;
  const drink = (at) => { while (potions && hp <= at) { hp = Math.min(100, hp + HEAL); potions--; } };
  // Zone by zone: side caves are looked into on the way, the end of the zone comes last.
  const end = new Map();
  for (const c of lab.caves) if (c.core) end.set(c.zone, c.id);
  const order = lab.caves.slice().sort((a, b) => a.zone - b.zone || (a.id === end.get(a.zone)) - (b.id === end.get(b.zone)) || rng.next() - 0.5);
  for (const c of order) {
    const en = c.enemy;
    if (en) {
      drink(en.elite ? 85 : 60);
      if (smoke && !en.elite && hp < 40) { smoke--; for (let i = 0; i < en.count; i++) hp -= Math.max(1, rng.int(2, 7) - ((gear.armor && RDC.GEAR[gear.armor].armor) || 0)); hp = Math.max(1, hp); continue; }
      const b = RDC.AI.playOut(new RDC.Battle({ seed: RDC.hashSeed(seed, level, c.id), enemy: en.id, count: en.count, level, deck, gear, hp }), 80);
      log.push({ id: en.id, count: en.count, rounds: b.s.round, lost: hp - b.s.player.hp });
      n++;
      hp = b.s.player.hp;
      if (b.s.over !== 'player') return { won: false, hp: 0, battles: n };
    }
    for (const t of c.things) {
      if (t.t === 'potion') potions++;
      if (t.t === 'smoke') smoke++;
      if (t.t === 'gear') { const g = RDC.GEAR[t.id], old = gear[g.slot]; if (!old || GEAR_ORDER.indexOf(g.rarity) > GEAR_ORDER.indexOf(RDC.GEAR[old].rarity)) gear[g.slot] = t.id; }
    }
    drink(75);
  }
  if (start) drink(90);   // what is left would be lost with the labyrinth
  return { won: true, hp, battles: n };
}

const args = process.argv.slice(2), avg = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);
if (args[0] === 'battles') {
  const N = +args[1] || 100, LEVELS = { golem: [3, 10], spirit: [11, 20] };
  for (const id in RDC.ENEMIES) if (!RDC.ENEMIES[id].elite) LEVELS[id] = [3, 8, 13, 18];
  console.log('enemy    group level  rounds   won   health lost');
  for (const id in LEVELS) for (let c = 1; c <= RDC.ENEMIES[id].group[1]; c++) for (const level of LEVELS[id]) {
    const rounds = [], lost = []; let won = 0;
    for (let i = 0; i < N; i++) { const b = RDC.AI.playOut(new RDC.Battle({ seed: i * 17 + c, enemy: id, count: c, level, deck: grown(level, i % 20 + 1) }), 80); rounds.push(b.s.round); lost.push(100 - b.s.player.hp); if (b.s.over === 'player') won++; }
    console.log(id.padEnd(9) + String(c).padEnd(6) + String(level).padEnd(7) + avg(rounds).toFixed(1).padEnd(7) + String(Math.round(won / N * 100) + '%').padStart(5) + avg(lost).toFixed(0).padStart(8));
  }
} else if (args[0] === 'biomes') {
  const N = +args[1] || 100, levels = (args[2] || '3,8,13,18').split(',').map(Number);
  console.log('level  biome     labyrinths won  health lost per battle  rounds per battle');
  for (const level of levels) for (const biome of RDC.Labyrinth.BIOMES) {
    const log = []; let won = 0;
    for (let i = 1; i <= N; i++) if (play(i * 101 + level, level, grown(level, i), log, 0, biome).won) won++;
    const foes = log.filter(x => !RDC.ENEMIES[x.id].elite);
    console.log(String(level).padEnd(7) + biome.padEnd(10) + (Math.round(won / N * 100) + '%').padStart(14) + avg(foes.map(x => x.lost)).toFixed(1).padStart(24) + avg(foes.map(x => x.rounds)).toFixed(1).padStart(19));
  }
} else if (args[0] === 'career') {
  const N = +args[1] || 100, top = +args[2] || 20, least = args[3] === undefined ? RDC.Explore.WAKE : +args[3], rows = [];
  for (let l = 1; l <= top; l++) rows.push({ came: [], first: 0, tries: [], stuck: 0 });
  for (let i = 1; i <= N; i++) {
    let hp = 100;
    for (let l = 1; l <= top; l++) {
      const row = rows[l - 1], deck = grown(l, i);
      row.came.push(hp);
      for (let a = 1; ; a++) {
        const r = play(i * 101 + l + a * 7919, l, deck, [], hp);
        if (r.won) { if (a === 1) row.first++; row.tries.push(a); hp = Math.min(100, r.hp + 10); break; }
        hp = Math.max(hp, least);
        if (a === 25) { row.stuck++; row.tries.push(a); hp = 100; break; }
      }
    }
  }
  console.log('Lasting health, at least ' + least + ' after a defeat\nlevel  health at the start  won at the first try  attempts  gave up after 25');
  rows.forEach((r, i) => console.log(String(i + 1).padEnd(7) + avg(r.came).toFixed(0).padStart(19) + (Math.round(r.first / N * 100) + '%').padStart(22) + avg(r.tries).toFixed(1).padStart(10) + String(r.stuck).padStart(18)));
} else {
  const N = +args[0] || 60, levels = (args[1] || '1,3,5,7,10,12,15,20,25').split(',').map(Number), which = args[2] || 'both';
  for (const kind of which === 'both' ? ['grow', 'starter'] : [which]) {
    console.log('\n' + (kind === 'grow' ? 'Growing deck' : 'Starter deck') + '\nlevel  labyrinths won  health left  rounds per battle  health lost per battle  battles of 3-6 rounds');
    for (const level of levels) {
      const log = [], left = []; let won = 0;
      for (let i = 1; i <= N; i++) { const r = play(i * 101 + level, level, kind === 'grow' ? grown(level, i) : RDC.STARTER_DECK, log); if (r.won) { won++; left.push(r.hp); } }
      console.log(String(level).padEnd(7) + (Math.round(won / N * 100) + '%').padStart(8) + avg(left).toFixed(0).padStart(16) + avg(log.map(x => x.rounds)).toFixed(1).padStart(15) + avg(log.map(x => x.lost)).toFixed(0).padStart(20) + (Math.round(log.filter(x => x.rounds >= 3 && x.rounds <= 6).length / log.length * 100) + '%').padStart(22));
    }
  }
}
