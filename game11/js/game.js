/* Rogue Dice Caves — the game itself: joins the title screen, the labyrinth and the saved progress. */
(function () {
  'use strict';
  const RDC = window.RDC, $ = (id) => document.getElementById(id), t = RDC.t, params = new URLSearchParams(location.search);
  let cr;
  try { cr = new RDC.CaveRenderer($('view')); } catch (e) { $('busy').textContent = t('game.noWebgl'); $('busy').classList.add('show'); return; }
  const save = new RDC.Save(), hints = new RDC.Hints(save), fade = $('fade');
  let fadeIn = 0;

  // --- The labyrinth ---

  const game = new RDC.ExploreView({ frame: $('frame'), fade, cr, hints,
    onNew: home, onNext: home, onMenu: home,
    onAgain: () => begin(game.e.s.lab.level),
    wake: () => save.d.hp,
    onFight: (on) => { const b = game.e.s.lab.biome; if (on) RDC.Music.fight(b); else RDC.Music.travel(b); },
    onChest: () => RDC.Music.treasure(),
    onChange: (e) => {
      const d = save.d, s = e.s;
      if (!s.over) d.run = { state: s, deck: game.last.deck };
      else {
        d.run = null;
        if (s.over === 'won' && !s.paid) {
          s.paid = true;
          d.done = Math.max(d.done, s.lab.level);
          d.hp = s.hp; d.rest = true;
          // The way on is chosen after the treasure.
          const p = game.plan(s.at, s.heading);
          d.fork = { cave: game.caveSeed(s.at), biome: s.lab.biome, slots: p.slots, doors: p.doors, ways: RDC.Labyrinth.ways(s.lab.seed, s.lab.biome) };
          RDC.Collection.award(d, { level: s.lab.level, seed: s.lab.seed, all: e.seenCount === s.lab.caves.length, stats: { n: s.lab.level, p: e.percent, wins: s.wins, steps: s.steps } });
        } else if (s.over === 'lost') d.hp = Math.max(d.hp, RDC.Explore.WAKE);   // giving up changes nothing: d.hp is what he came with
      }
      d.played = true;
      save.write();
    },
    onWon: () => { game.ui.hidden = true; prize.show(); fork.prepare(2.4); } });
  game.ui.classList.add('game'); game.ui.hidden = true;
  const chrome = document.createElement('div');
  chrome.className = 'ex-fs';
  game.ui.append(chrome);
  const sound = (mode) => { Object.assign(save.d.settings, { sound: mode !== 'off', music: mode === 'on' }); save.write(); settings(); };
  RDC.Chrome.soundButton(chrome, sound);
  RDC.Chrome.exitButton(chrome, () => game.askLeave());
  RDC.Chrome.fullscreenButton(chrome, layout);

  const title = new RDC.TitleView({ frame: $('frame'), fade, cr, save, onSettings: settings, onResize: layout, onLoad: open,
    onSound: sound, onPlay: (level) => (level === null ? enter(save.d.run) : begin(level)) });
  const prize = new RDC.PrizeView({ frame: $('frame'), save, onDone: () => { if (save.d.fork) fork.go(); else home(); } });
  const fork = new RDC.ForkView({ frame: $('frame'), fade, cr, glass: game.glass, save, onStart: () => { game.leave(); title.hide(); }, onChosen: home });

  function begin(level) {
    const d = save.d, rest = d.rest ? Math.min(RDC.Explore.REST, 100 - d.hp) : 0;
    d.hp += rest; d.rest = false;
    enter({ seed: RDC.randomSeed(), level, biome: save.biomeFor(level), deck: d.deck.slice(), hp: d.hp, rest });
  }
  function enter(o) {
    game.ui.hidden = false;
    game.start(o);
    if (!game.fighting) RDC.Music.travel(game.e.s.lab.biome);   // a saved place beside an elite: the battle and its music have begun
    title.hide();
    fade.style.opacity = '1'; fadeIn = 0.45;
  }
  function home() { game.leave(); game.ui.hidden = true; fade.style.opacity = '1'; fadeIn = 0.45; title.show(); fork.hide(); RDC.Music.title(); }
  // The title screen, or what was left open when the page was closed: the treasure and the choice of the way.
  function open() {
    const d = save.d;
    if (d.fork) RDC.Music.travel(d.fork.biome); else RDC.Music.title();
    if (d.fork) { fork.prepare(); fork.show(); if (d.prize) prize.show(); else fork.go(); return; }
    title.show();
    if (d.prize) { title.ui.hidden = title.corner.hidden = true; prize.show(); }
  }

  // --- Settings, size, frames ---

  const auto = () => save.d.settings.quality === 'auto';
  function settings() {
    const s = save.d.settings, calm = s.calm === null ? matchMedia('(prefers-reduced-motion: reduce)').matches : s.calm;
    cr.calm = game.glass.calm = calm;
    document.body.classList.toggle('calm', calm);
    RDC.Sfx.set(s.sound !== false); RDC.Music.set(s.sound !== false && s.music !== false); RDC.Chrome.syncSound();
    cr.setQuality(params.get('quality') || (auto() ? (matchMedia('(pointer: coarse)').matches ? 'medium' : 'high') : s.quality));
    layout();
  }
  function layout() { const r = $('viewport').getBoundingClientRect(); cr.resize(Math.round(r.width), Math.round(r.height)); game.layout(); title.layout(); prize.layout(); fork.layout(); }
  window.addEventListener('resize', () => { layout(); requestAnimationFrame(layout); });

  let last = performance.now(), slow = 0, frames = 0;
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (game.e) game.update(dt); else if (!fork.on) title.update(dt);
    fork.update(dt);
    if (fadeIn > 0) { fadeIn = Math.max(0, fadeIn - dt); if (!game.flight.busy) fade.style.opacity = fadeIn / 0.45; }
    if (cr.view) cr.render(dt);
    // Lower the quality if the game runs slowly. Frames that build a cave are not counted.
    if (auto() && !params.get('quality') && dt < 0.05) { slow += dt; frames++; if (slow > 5) { if (frames / slow < 38 && cr.quality !== 'low') { cr.setQuality(cr.quality === 'high' ? 'medium' : 'low'); layout(); } slow = frames = 0; } }
    requestAnimationFrame(loop);
  }

  window.__game = { cr, save, game, title, prize, fork, hints, home };
  window.__explore = game;
  settings();
  open();
  requestAnimationFrame(loop);
})();
