/* Rogue Dice Caves — labyrinth generator and validator (GDD 2.3 and 3). No three.js.
 *
 *   const lab = RDC.Labyrinth.generate(seed, level, biome)    plain data, always valid; without a biome the usual one of
 *                                                             the level (lab pages, tests). Level 1 is always crystal.
 *   RDC.Labyrinth.ways(seed, biome)    the biomes behind the three ways after the treasure: [left, middle, right]
 * Directions: 0 north (y − 1), 1 east, 2 south, 3 west.
 * lab.caves[id] = { id, x, y, zone, core, side: [4], things: [], enemy, chest }
 *   side[d]: 'open' | 'door:<color>' | 'crack' | 'crackfar' (the far side of a crack) | null
 *   things:  { t: 'key', color } { t: 'bomb', need } { t: 'potion' } { t: 'gear', id } { t: 'smoke' }
 *   enemy:   { id, count, elite }
 * There are no loops, and every core cave lies on the way to a key, a needed bomb or the treasure. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});
  const SIZE = 10, DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  const COLORS = ['red', 'blue', 'green', 'violet', 'amber'];
  const RARITY = [[5, [70, 25, 5, 0]], [10, [50, 35, 13, 2]], [15, [35, 38, 22, 5]], [Infinity, [25, 38, 28, 9]]];
  const BIOMES = ['crystal', 'mushroom', 'ember', 'frozen'];

  // What a labyrinth of this level contains.
  function plan(level) {
    const by = (list) => list.find(([top]) => level <= top)[1];
    if (level === 1) return { caves: 5, battles: 2, obstacles: 1, elites: 0, gear: 1, extraBombs: 0, smoke: 0, potions: 1, rarity: by(RARITY), biome: 'crystal' };
    return {
      caves: Math.min(90, 5 + 2 * (level - 1)),
      battles: Math.min(10, 2 + Math.floor(level / 2)),
      obstacles: by([[2, 1], [6, 2], [10, 3], [15, 4], [Infinity, 5]]),
      elites: level < 3 ? 0 : level < 8 ? 1 : 2,
      gear: level < 5 ? 2 : level < 11 ? 3 : 4,
      extraBombs: level < 11 ? 1 : 2,
      smoke: level < 11 ? 1 : 2,
      potions: Math.min(5, 2 + Math.floor((level - 1) / 4)) + (level < 11 ? 0 : 2),
      rarity: by(RARITY),
      biome: level <= 5 ? 'crystal' : level <= 10 ? 'mushroom' : level <= 15 ? 'ember' : level <= 20 ? 'frozen' : null,
    };
  }

  function shuffle(rng, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rng.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // Which kind of obstacle ends each zone.
  function obstacles(rng, level, p) {
    const n = p.obstacles, kinds = [];
    for (let i = 0; i < p.elites && kinds.length < n; i++) kinds.push('guarded');
    if (level >= 5 && kinds.length < n) kinds.push('crack');
    if (level >= 11 && kinds.length < n && rng.chance(0.5)) kinds.push('crack');
    while (kinds.length < n) kinds.push('door');
    const colors = shuffle(rng, COLORS);
    return shuffle(rng, kinds).map(k => (k === 'crack' ? { kind: k } : { kind: k, color: colors.pop() }));
  }

  function attempt(seed, level, chosen) {
    if (level === 1) return firstLevel(seed);
    const rng = new RDC.Rng(seed), p = plan(level), caves = [], grid = new Array(SIZE * SIZE).fill(-1);
    const free = (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && grid[y * SIZE + x] < 0;
    const room = (x, y) => { let n = 0; for (let d = 0; d < 4; d++) if (free(x + DX[d], y + DY[d])) n++; return n; };
    const put = (x, y, zone, core) => { const c = { id: caves.length, x, y, zone, core, side: [null, null, null, null], things: [], enemy: null, chest: false }; grid[y * SIZE + x] = c.id; caves.push(c); return c; };
    const join = (a, d, kind, back) => { const b = caves[grid[(a.y + DY[d]) * SIZE + a.x + DX[d]]]; a.side[d] = kind; b.side[(d + 2) % 4] = back || kind; };

    // A winding path of n free cells starting at (x, y), or null. Full fields hug what is already carved, so later zones keep room.
    function walk(x, y, n) {
      const path = [[x, y]], hug = p.caves / 100 * 1.5;
      let budget = 300;
      grid[y * SIZE + x] = 999;
      const step = () => {
        if (path.length === n) return true;
        if (budget-- < 0) return false;
        const [cx, cy] = path[path.length - 1], next = [];
        for (let d = 0; d < 4; d++) { const nx = cx + DX[d], ny = cy + DY[d]; if (free(nx, ny)) next.push({ nx, ny, s: rng.next() * 2.5 + room(nx, ny) * hug }); }
        for (const { nx, ny } of next.sort((a, b) => a.s - b.s)) {
          path.push([nx, ny]); grid[ny * SIZE + nx] = 999;
          if (step()) return true;
          path.pop(); grid[ny * SIZE + nx] = -1;
        }
        return false;
      };
      const ok = step();
      for (const [a, b] of path) grid[b * SIZE + a] = -1;
      return ok ? path : null;
    }

    const core = Math.ceil(p.caves * 0.82), count = p.obstacles + 1, gates = obstacles(rng, level, p), zones = [], gated = new Set();
    for (let z = 0; z < count; z++) {
      const size = Math.floor(core / count) + (z < core % count ? 1 : 0);
      let path = null, from = null, dir = 0;
      if (z === 0) path = walk(rng.int(0, SIZE - 1), rng.int(0, SIZE - 1), size);
      else {
        // Start next to an open zone: never from its last cave, and at most one obstacle per cave.
        // A second cracked wall lies behind the first one, or the first bomb could open it and skip a part.
        const spots = [], beyond = gates[z - 1].kind === 'crack' ? gates.slice(0, z - 1).reduce((m, g, i) => (g.kind === 'crack' ? i : m), -1) : -1;
        for (const c of caves) {
          if (gated.has(c.id) || c.id === 0 || c.zone <= beyond || c === zones[c.zone][zones[c.zone].length - 1]) continue;
          for (let d = 0; d < 4; d++) if (free(c.x + DX[d], c.y + DY[d])) spots.push({ c, d, s: rng.next() + (c.zone === z - 1 ? 0 : 0.6) });
        }
        for (const o of spots.sort((a, b) => a.s - b.s).slice(0, 14)) {
          path = walk(o.c.x + DX[o.d], o.c.y + DY[o.d], size);
          if (path) { from = o.c; dir = o.d; break; }
        }
      }
      if (!path) return null;
      const zone = path.map(([x, y]) => put(x, y, z, true));
      zones.push(zone);
      for (let i = 1; i < zone.length; i++) join(zone[i - 1], [0, 1, 2, 3].find(d => zone[i - 1].x + DX[d] === zone[i].x && zone[i - 1].y + DY[d] === zone[i].y), 'open');
      if (from) {
        const g = gates[z - 1];
        if (g.kind === 'crack') join(from, dir, 'crack', 'crackfar'); else join(from, dir, 'door:' + g.color);
        gated.add(from.id); gated.add(zone[0].id);
      }
    }
    const last = zones.map(z => z[z.length - 1]), treasure = last[count - 1];
    treasure.chest = true;

    // Optional side caves: short dead ends.
    while (caves.length < p.caves) {
      const spots = [];
      for (const c of caves) {
        if (c.chest) continue;
        const used = c.side.filter(Boolean).length;
        for (let d = 0; d < 4; d++) if (free(c.x + DX[d], c.y + DY[d])) spots.push({ c, d, s: rng.next() + (used > 2 ? 1 : 0) + (c.core ? 0 : 0.5) });
      }
      if (!spots.length) return null;
      const o = spots.reduce((a, b) => (b.s < a.s ? b : a));
      put(o.c.x + DX[o.d], o.c.y + DY[o.d], o.c.zone, false);
      join(o.c, o.d, 'open');
    }

    // Keys and needed bombs at the ends of zones, some guarded by an elite.
    gates.forEach((g, i) => {
      last[i].things.push(g.kind === 'crack' ? { t: 'bomb', need: true } : { t: 'key', color: g.color });
      if (g.kind === 'guarded') last[i].enemy = { id: level >= 11 && rng.chance(0.5) ? 'spirit' : 'golem', count: 1, elite: true };
    });

    // Regular groups: spread over the zones, not next to each other while there is room.
    const biome = chosen || p.biome || rng.pick(BIOMES), types = Object.values(RDC.ENEMIES).filter(e => e.biome === biome && !e.elite);
    const near = (c) => c.side.some((s, d) => s && caves[grid[(c.y + DY[d]) * SIZE + c.x + DX[d]]].enemy);
    const special = new Set([0, ...last.map(c => c.id)]);
    for (let i = 0; i < p.battles - p.elites; i++) {
      const spots = caves.filter(c => !c.enemy && !special.has(c.id));
      const c = spots.map(c => ({ c, s: rng.next() * 0.9 + (c.zone === i % count ? 0 : 1) + (c.core ? 0 : 0.7) + (near(c) ? 1.5 : 0) + (c.id === 1 ? 2 : 0) })).reduce((a, b) => (b.s < a.s ? b : a)).c;
      const e = rng.pick(types);
      c.enemy = { id: e.id, count: rng.int(e.group[0], e.group[1]), elite: false };
    }

    // Gear, healing and extra bombs: side caves first, one thing per cave; two when every cave has one.
    const place = (thing, ok) => {
      const fit = (n) => caves.filter(c => c.things.length <= n && !special.has(c.id) && (!ok || ok(c)));
      const spots = fit(0).length ? fit(0) : fit(1);
      if (spots.length) spots.map(c => ({ c, s: rng.next() + (c.core ? (thing.t === 'potion' ? 0.3 : 0.8) : 0) })).reduce((a, b) => (b.s < a.s ? b : a)).c.things.push(thing);
    };
    const taken = new Set();
    for (let i = 0; i < p.gear; i++) {
      const rarity = RDC.RARITIES[rng.weighted(p.rarity)];
      let list = Object.values(RDC.GEAR).filter(g => g.rarity === rarity && !taken.has(g.id));
      if (!list.length) list = Object.values(RDC.GEAR).filter(g => !taken.has(g.id));
      const g = rng.pick(list);
      taken.add(g.id);
      place({ t: 'gear', id: g.id });
    }
    for (let i = 0; i < p.potions; i++) place({ t: 'potion' });
    // An extra bomb before a cracked wall would let the player skip the needed one and break the 80% rule.
    const lastCrack = gates.reduce((m, g, i) => (g.kind === 'crack' ? i : m), -1);
    for (let i = 0; i < p.extraBombs; i++) place({ t: 'bomb' }, c => c.zone > lastCrack);
    for (let i = 0; i < p.smoke; i++) place({ t: 'smoke' });

    return { seed, level, biome, size: SIZE, caves, treasure: treasure.id, battles: p.battles };
  }

  // The cave next to this one, joined or not; null for solid rock.
  function beside(lab, id, d) {
    const c = lab.caves[id], x = c.x + DX[d], y = c.y + DY[d];
    return lab.caves.find(o => o.x === x && o.y === y) || null;
  }

  // Level 1 is always the same friendly story (GDD 2.4); only its turns, colors and monsters are random:
  // 0 the entrance with a locked door beside the way on, 1 one monster with the key and a potion,
  // 2 two monsters, 3 the treasure, 4 armor behind the door. One route, so the battles always come in this order.
  function firstLevel(seed) {
    const rng = new RDC.Rng(seed), caves = [], at = (x, y) => caves.find(c => c.x === x && c.y === y);
    const put = (x, y, zone, core) => { const c = { id: caves.length, x, y, zone, core, side: [null, null, null, null], things: [], enemy: null, chest: false }; caves.push(c); return c; };
    // A new cave next to c in one of these directions, or null.
    const grow = (c, dirs, kind, zone, core) => {
      const ok = dirs.filter(d => { const x = c.x + DX[d], y = c.y + DY[d]; return x >= 0 && y >= 0 && x < SIZE && y < SIZE && !at(x, y); });
      if (!ok.length) return null;
      const d = rng.pick(ok), n = put(c.x + DX[d], c.y + DY[d], zone, core);
      c.side[d] = n.side[(d + 2) % 4] = kind;
      return n;
    };
    let c = put(rng.int(0, SIZE - 1), rng.int(0, SIZE - 1), 0, true);
    for (const zone of [0, 2, 2]) { c = grow(c, [0, 1, 2, 3], 'open', zone, true); if (!c) return null; }
    // The door is on the left or on the right of the first passage, never behind the player's back.
    const ahead = caves[0].side.indexOf('open'), color = rng.pick(COLORS), secret = grow(caves[0], [(ahead + 1) % 4, (ahead + 3) % 4], 'door:' + color, 1, false);
    if (!secret) return null;
    const types = shuffle(rng, Object.values(RDC.ENEMIES).filter(e => e.biome === 'crystal' && !e.elite));
    caves[1].enemy = { id: types[0].id, count: 1, elite: false };
    caves[2].enemy = { id: types[1].id, count: 2, elite: false };
    caves[1].things.push({ t: 'key', color }, { t: 'potion' });
    secret.things.push({ t: 'gear', id: rng.chance(0.7) ? 'vest' : 'crystalMail' });
    caves[3].chest = true;
    return { seed, level: 1, biome: 'crystal', size: SIZE, caves, treasure: 3, battles: 2 };
  }

  // Caves that cannot be skipped: the way to the treasure, and the way to whatever opens each obstacle on it.
  function mandatory(lab) {
    const from = new Map([[0, null]]), queue = [0], must = new Set();
    while (queue.length) { const id = queue.shift(); for (let d = 0; d < 4; d++) if (lab.caves[id].side[d]) { const n = beside(lab, id, d).id; if (!from.has(n)) { from.set(n, { id, side: lab.caves[id].side[d] }); queue.push(n); } } }
    const need = (goal) => {
      for (let id = goal; id !== null && id !== undefined && !must.has(id);) {
        must.add(id);
        const f = from.get(id);
        if (!f) return;
        if (f.side.startsWith('door:')) need(lab.caves.find(c => c.things.some(t => t.t === 'key' && 'door:' + t.color === f.side)).id);
        if (f.side === 'crack') need(lab.caves.find(c => c.zone === lab.caves[id].zone - 1 && c.things.some(t => t.need)).id);
        id = f.id;
      }
    };
    need(lab.treasure);
    return must;
  }

  // Returns a list of problems; empty means the labyrinth is good (GDD 3.4 step 8).
  function validate(lab) {
    const bad = [], p = plan(lab.level), n = lab.caves.length;
    if (n !== p.caves) bad.push('cave count');
    let joints = 0;
    for (const c of lab.caves) {
      for (let d = 0; d < 4; d++) {
        if (!c.side[d]) continue;
        joints++;
        const o = beside(lab, c.id, d), back = o && o.side[(d + 2) % 4];
        if (!o || !back || (c.side[d] === 'crack' ? back !== 'crackfar' : c.side[d] === 'crackfar' ? back !== 'crack' : back !== c.side[d])) bad.push('passage ' + c.id + ':' + d);
      }
      if (c.side.filter(s => s && s !== 'open').length > 1) bad.push('two obstacles in cave ' + c.id);
    }
    if (joints !== (n - 1) * 2) bad.push('loops or gaps');
    // Solve the chain in order: take keys and bombs as they become reachable.
    const open = new Set(), seen = new Set([0]);
    let bombs = 0;
    const got = new Set();
    for (let grew = true; grew;) {
      grew = false;
      for (const id of [...seen]) {
        const c = lab.caves[id];
        if (!got.has(id)) { got.add(id); grew = true; for (const t of c.things) { if (t.t === 'key') open.add('door:' + t.color); if (t.t === 'bomb' && t.need) bombs++; } }
        for (let d = 0; d < 4; d++) {
          const s = c.side[d];
          if (!s || seen.has(beside(lab, id, d).id)) continue;
          if (s === 'crack') { if (!bombs) continue; bombs--; } else if (s !== 'open' && !open.has(s)) continue;
          seen.add(beside(lab, id, d).id); grew = true;
        }
      }
    }
    if (seen.size !== n) bad.push('unreachable caves');
    if (!bad.length && mandatory(lab).size < n * 0.8) bad.push('80% rule');
    // Bombs are all alike, so no two cracked walls may be within reach at once.
    const cracks = lab.caves.filter(c => c.side.includes('crack')).map(c => ({ near: c.zone, far: beside(lab, c.id, c.side.indexOf('crack')).zone })).sort((a, b) => a.far - b.far);
    if (cracks.some((c, i) => i && c.near < cracks[i - 1].far)) bad.push('two cracks at once');
    if (lab.caves.filter(c => c.enemy).length !== p.battles) bad.push('battle count');
    if (lab.caves.reduce((k, c) => k + c.things.filter(t => t.t === 'gear').length, 0) !== p.gear) bad.push('gear count');
    return bad;
  }

  // The middle way stays in this biome, the other two lead to two different ones.
  function ways(seed, biome) {
    const other = shuffle(RDC.Rng.derive(seed, 'ways'), BIOMES.filter(b => b !== biome));
    return [other[0], biome, other[1]];
  }

  function generate(seed, level, biome) {
    for (let i = 0; i < 2000; i++) {
      const lab = attempt(RDC.hashSeed(seed, level, i), level, biome);
      if (lab && !validate(lab).length) { lab.seed = seed; lab.tries = i + 1; return lab; }
    }
    throw new Error('no labyrinth for seed ' + seed + ', level ' + level);
  }

  RDC.Labyrinth = { generate, ways, validate, mandatory, beside, plan, DX, DY, SIZE, COLORS, BIOMES };
})(typeof window !== 'undefined' ? window : globalThis);
