/* Rogue Dice Caves — battle prototype (GDD 14.4): one battle in one cave.
 * URL options: enemy=slime n=2 level=1 deck=starter|strong|legendary|random (or 12 card ids: A01,A02,...)
 *   weapon=dagger armor=vest seed=123 biome=ember quality=high start=1 (skip the setup)
 * For screenshots: auto=1 (cards are chosen), auto=2 (everything is), place=1 (dice are put on
 *   cards but not confirmed), first=player|enemy, t=6 (fast-forward), hold=1 (then freeze),
 *   light=duel (the light of the fight, a name from js/render/fightLight.js),
 *   shield=foe|me at=0.4 (stop earlier, 0.4 s after the first such shield appears) */
(function () {
  'use strict';
  const RDC = window.RDC, $ = (id) => document.getElementById(id), params = new URLSearchParams(location.search);
  const frame = $('frame');
  let cr;
  try { cr = new RDC.CaveRenderer($('view')); } catch (e) { $('busy').textContent = 'WebGL is not available: ' + e.message; $('busy').classList.add('show'); return; }

  const DECKS = RDC.LAB_DECKS;
  function deck(name) {
    if (DECKS[name]) return DECKS[name];
    if (name.includes(',')) {
      const own = name.split(','), bad = RDC.deckProblem(own);
      if (!bad) return own;
      console.warn('The deck in the URL breaks the rules (' + bad + '), so the starter deck is used');
      return DECKS.starter;
    }
    const some = (n, f) => { const l = RDC.CARD_IDS.filter(f), out = []; while (out.length < n) out.push(l.splice(Math.floor(Math.random() * l.length), 1)[0]); return out; };
    const type = (t) => (id) => RDC.CARDS[id].type === t;
    return some(2, type('attack')).concat(some(2, type('defense')), some(8, type('modifier')));
  }

  const fill = (id, list, v) => { $(id).innerHTML = ''; for (const [value, label] of list) { const o = document.createElement('option'); o.value = value; o.textContent = label; $(id).append(o); } if (v !== undefined && v !== null) $(id).value = v; };
  const gear = (slot) => [['', 'None']].concat(Object.values(RDC.GEAR).filter(g => g.slot === slot).map(g => [g.id, RDC.TEXT.gear[g.id][0]]));
  fill('enemy', Object.keys(RDC.ENEMIES).map(id => [id, RDC.t('enemy.' + id) + (RDC.ENEMIES[id].elite ? ' (elite)' : '')]), params.get('enemy') || 'slime');
  fill('level', [1, 2, 3, 5, 7, 10, 12, 15, 20, 25].map(n => [n, 'Level ' + n]), params.get('level') || 1);
  fill('deck', [['starter', 'Starter deck'], ['strong', 'Stronger deck'], ['legendary', 'Legendary deck'], ['random', 'Random cards']], DECKS[params.get('deck')] ? params.get('deck') : 'starter');
  fill('weapon', gear('weapon'), params.get('weapon') || '');
  fill('armor', gear('armor'), params.get('armor') || '');
  function groups(v) { const [a, b] = RDC.ENEMIES[$('enemy').value].group, l = []; for (let n = a; n <= b; n++) l.push([n, n === 1 ? '1 monster' : n + ' monsters']); fill('count', l, Math.min(b, v || Math.min(b, 2))); }
  function note() { $('gearNote').textContent = ['weapon', 'armor'].map(s => $(s).value).filter(Boolean).map(id => RDC.TEXT.gear[id].join(': ')).join('. '); }
  groups(+params.get('n')); note();
  $('enemy').addEventListener('change', () => groups());
  $('weapon').addEventListener('change', note); $('armor').addEventListener('change', note);

  const view = new RDC.BattleView({ frame, cr, onNew: () => { $('setup').hidden = false; } });
  view.auto = +params.get('auto') || 0;
  view.autoPlace = params.get('place') === '1';
  function layout() { const r = $('viewport').getBoundingClientRect(); cr.resize(Math.round(r.width), Math.round(r.height)); view.layout(); }
  window.addEventListener('resize', () => { layout(); requestAnimationFrame(layout); });

  function begin(seed) {
    $('setup').hidden = true;
    view.start({ seed: seed || 1 + Math.floor(Math.random() * 999999), enemy: $('enemy').value, count: +$('count').value, level: +$('level').value, biome: params.get('biome'), light: params.get('light'),
      deck: deck(params.get('deck') && !DECKS[params.get('deck')] && $('deck').value === 'starter' ? params.get('deck') : $('deck').value), gear: { weapon: $('weapon').value || null, armor: $('armor').value || null } });
  }
  $('go').addEventListener('click', () => begin());

  cr.setQuality(params.get('quality') || (matchMedia('(pointer: coarse)').matches ? 'medium' : 'high'));
  layout();

  let last = performance.now(), hold = false, slow = 0, frames = 0;
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (view.view) {
      if (!hold) view.update(dt);
      cr.render(hold ? 0 : dt);
      // Lower the quality once if the battle runs slowly (checked over 4 seconds).
      if (!params.get('quality') && !hold) { slow += dt; frames++; if (slow > 4) { if (frames / slow < 40 && cr.quality !== 'low') { cr.setQuality(cr.quality === 'high' ? 'medium' : 'low'); layout(); } slow = frames = 0; } }
    }
    requestAnimationFrame(loop);
  }

  async function boot() {
    if (params.get('start') === '1') {
      begin(+params.get('seed') || undefined);
      const first = params.get('first');
      if (first) view.b.s.first = first;
      const skip = parseFloat(params.get('t'));
      if (skip > 0) {
        const ch = new MessageChannel(), tick = () => new Promise((r) => { ch.port1.onmessage = r; ch.port2.postMessage(0); });
        const want = params.get('shield'), at = +params.get('at') || 0;
        const seen = () => want && Object.values(view.shields).some(s => (s.where === 'me') === (want === 'me') && s.age >= at);
        for (let i = 0; i < skip * 30 && !seen(); i++) { view.update(1 / 30); cr.time += 1 / 30; cr.fight.update(1 / 30); cr.applyPose(); cr.camera.updateMatrixWorld(); await tick(); }
        hold = params.get('hold') === '1';
      }
    }
    last = performance.now();
    requestAnimationFrame(loop);
  }
  window.__battle = view;
  boot();
})();
