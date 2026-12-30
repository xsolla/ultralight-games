/* Rogue Dice Caves — labyrinth prototype (GDD 14.5): a whole labyrinth with real battles.
 * URL options: level=5 seed=123 deck=starter|strong|legendary reveal=1 (the whole map) quality=high start=1 (skip the setup) */
(function () {
  'use strict';
  const RDC = window.RDC, $ = (id) => document.getElementById(id), params = new URLSearchParams(location.search);
  let cr;
  try { cr = new RDC.CaveRenderer($('view')); } catch (e) { $('busy').textContent = 'WebGL is not available: ' + e.message; $('busy').classList.add('show'); return; }

  for (let n = 1; n <= 25; n++) { const o = document.createElement('option'); o.value = n; o.textContent = 'Level ' + n; $('level').append(o); }
  $('level').value = params.get('level') || 1;
  $('seed').value = params.get('seed') || '';
  if (RDC.LAB_DECKS[params.get('deck')]) $('deck').value = params.get('deck');
  $('reveal').checked = params.get('reveal') === '1';
  function info() {
    const p = RDC.Labyrinth.plan(+$('level').value), s = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
    $('info').textContent = [s(p.caves, 'cave'), s(p.battles, 'battle'), s(p.obstacles, 'obstacle'), p.biome ? RDC.BIOMES[p.biome].name : 'a random biome'].join(', ');
  }
  $('level').addEventListener('change', info); info();

  const view = new RDC.ExploreView({ frame: $('frame'), fade: $('fade'), cr,
    onNew: () => { $('seed').value = ''; $('setup').hidden = false; },
    onNext: () => { $('level').value = Math.min(25, +$('level').value + 1); $('seed').value = ''; info(); begin(); } });
  const fs = document.createElement('div');
  fs.className = 'ex-fs';
  view.ui.append(fs);
  RDC.Chrome.fullscreenButton(fs, layout);

  function layout() { const r = $('viewport').getBoundingClientRect(); cr.resize(Math.round(r.width), Math.round(r.height)); view.layout(); }
  window.addEventListener('resize', () => { layout(); requestAnimationFrame(layout); });
  function begin() {
    $('setup').hidden = true;
    view.start({ seed: +$('seed').value || 1 + Math.floor(Math.random() * 999999), level: +$('level').value, reveal: $('reveal').checked, deck: RDC.LAB_DECKS[$('deck').value] });
  }
  $('go').addEventListener('click', begin);

  cr.setQuality(params.get('quality') || (matchMedia('(pointer: coarse)').matches ? 'medium' : 'high'));
  layout();

  let last = performance.now(), slow = 0, frames = 0;
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (view.e) {
      view.update(dt);
      cr.render(dt);
      // Lower the quality if walking runs slowly. Frames that build a cave are not counted.
      if (!params.get('quality') && dt < 0.05) { slow += dt; frames++; if (slow > 5) { if (frames / slow < 38 && cr.quality !== 'low') { cr.setQuality(cr.quality === 'high' ? 'medium' : 'low'); layout(); } slow = frames = 0; } }
    }
    requestAnimationFrame(loop);
  }
  window.__explore = view;
  if (params.get('start') === '1') begin();
  requestAnimationFrame(loop);
})();
