/* Rogue Dice Caves — Monster Lab (GDD 14.3).
 * Shows monsters on the battle spots of an approved cave. Lab controls:
 * monster, group size, biome and cave seed, every animation, slow motion,
 * turning around the group, zoom, frame rate counter and screenshots.
 *
 * URL options: monster=slime n=3 biome=crystal seed=123 anim=attack speed=0.25
 *   orbit=90 (degrees) zoom=0.8 eyes=1 quality=high aspect=9:16 ui=0 fps=0
 *   t=1.3 (fast-forward) hold=1 (then freeze the monsters)
 *   crack=1 (the Deep Spirit always cracks the screen; crack=0 never) */
(function () {
  'use strict';
  const RDC = window.RDC;
  const M = RDC.Monsters;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const canvas = $('view'), frame = $('frame'), viewport = $('viewport'), panel = $('panel');

  let cr;
  try {
    cr = new RDC.CaveRenderer(canvas);
  } catch (e) {
    $('busy').textContent = 'WebGL is not available: ' + e.message;
    $('busy').classList.add('show');
    return;
  }
  if (params.get('ui') === '0') document.body.classList.add('no-ui');
  const glass = new RDC.ScreenGlass(cr);

  // Battle spots, as in the Cave Lab's monster area (GDD 4.6 / 11.4).
  const SPOTS = {
    1: [[0, -2.55]],
    2: [[-0.72, -2.4], [0.72, -2.4]],
    3: [[-1.05, -2.3], [0, -2.75], [1.05, -2.3]],
  };
  const CENTER = new THREE.Vector3(0, 0.45, -2.5);

  const state = {
    monster: 'slime', count: 2, biome: 'crystal', seed: 1, eyes: false,
    speed: 1, orbit: 0, orbitTarget: 0, zoom: 1, quality: 'high', anim: 'idle',
  };
  let view = null;
  let monsters = [];
  const timers = [];

  // ---------------------------------------------------------------------------
  // Cave and monsters

  function def() { return M.defs[state.monster]; }

  function buildCave() {
    const d = def();
    if (view) { cr.setView(null); view.dispose(); }
    const states = {};
    if (state.eyes) states.eyes = { slot: 0, count: state.count, elite: !!d.elite, style: d.eyes };
    view = RDC.CaveBuilder.build({
      seed: state.seed, biome: state.biome, slots: ['passage', 'wall', 'passage', 'wall'],
      states, quality: state.quality,
    });
    cr.setView(view);
    cr.resetPose();
    spawn();
    refreshInfo();
  }

  function envMapOf(v) {
    for (const m of v.envMaterials) if (m.envMap) return m.envMap;
    return null;
  }

  function spawn() {
    clearTimers();
    glass.clear();
    for (const m of monsters) m.dispose();
    monsters = [];
    const d = def();
    const n = Math.max(d.group[0], Math.min(d.group[1], state.count));
    const shape = view.shape;
    const env = envMapOf(view);
    SPOTS[n].forEach(([x, z], i) => {
      const fy = shape.floorAt(x, z);
      const m = M.create(state.monster, {
        parent: view.group, position: new THREE.Vector3(x, fy === null ? 0 : fy, z),
        faceTo: shape.cam, biome: view.biome, theme: view.theme, seed: state.seed, index: i, envMap: env, quality: cr.quality,
        floorAt: shape.floorAt, camera: cr.camera, onScreenHit: (hit) => glass.hit(hit), crackChance: crackChance(),
      });
      monsters.push(m);
    });
    playAll(state.anim === 'idle' ? 'appear' : state.anim);
  }

  function clearTimers() { timers.length = 0; }

  function crackChance() { return $('crackAlways').checked ? 1 : params.get('crack') === '0' ? 0 : undefined; }

  // Play on every monster; in a group, attacks and the like go one after another.
  function playAll(name) {
    clearTimers();
    state.anim = name;
    markAnim(name);
    const stagger = $('stagger').checked && name !== 'idle' && name !== 'appear';
    monsters.forEach((m, i) => {
      const delay = stagger ? i * 0.55 : (name === 'appear' ? i * 0.18 : 0);
      if (delay <= 0) m.play(name);
      else timers.push({ m, name, wait: delay });
    });
  }

  // Delayed starts run on the monster clock, so slow motion and pause apply to them too.
  function timersTick(mdt) {
    for (let i = timers.length - 1; i >= 0; i--) {
      const t = timers[i];
      t.wait -= mdt;
      if (t.wait <= 0) { t.m.play(t.name); timers.splice(i, 1); }
    }
  }

  // Repeat mode: start the animation again once every monster is back to idle.
  let repeatWait = 0;
  function repeatTick(dt) {
    if (!$('loopAnim').checked || state.anim === 'idle') return;
    const busy = monsters.some(m => m.anim !== 'idle' && m.anim !== 'dead') || timers.length && repeatWait < 0.1;
    if (busy) { repeatWait = 0; return; }
    repeatWait += dt;
    if (repeatWait > (state.anim === 'death' ? 1.2 : 0.6)) { repeatWait = 0; playAll(state.anim); }
  }

  function markAnim(name) {
    document.querySelectorAll('[data-anim]').forEach(b => b.classList.toggle('on', b.dataset.anim === name));
  }

  // ---------------------------------------------------------------------------
  // Camera: the battle view, or turned around the group

  function updateCamera(dt) {
    const shape = view.shape;
    let d = state.orbitTarget - state.orbit;
    state.orbit += d * (1 - Math.exp(-dt * 8));
    const a = state.orbit;
    const r0 = Math.hypot(shape.cam.x - CENTER.x, shape.cam.z - CENTER.z);
    // Come closer when looking from behind, so the camera stays inside the cave.
    const r = r0 * (1 - 0.38 * (1 - Math.cos(a)) / 2) * state.zoom;
    cr.pose.x = CENTER.x + Math.sin(a) * r;
    cr.pose.z = CENTER.z + Math.cos(a) * r;
    cr.pose.y = shape.cam.y - (1 - state.zoom) * 0.5;
    cr.pose.yaw = cr.targetYaw = a;
    cr.pose.pitch = Math.atan2(CENTER.y - cr.pose.y, r) * 0.75 + RDC.CaveRenderer.BASE_PITCH * 0.25;
  }

  function orbitBy(deg) { state.orbitTarget += deg * Math.PI / 180; }

  // ---------------------------------------------------------------------------
  // Input: tap a monster, drag to turn, wheel / pinch to zoom

  const _v = new THREE.Vector3();
  function monsterAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    let best = null, bestD = Infinity;
    for (const m of monsters) {
      if (m.anim === 'dead') continue;
      const c = m.tapCenter();
      _v.copy(c).project(cr.camera);
      if (_v.z > 1) continue;
      const px = (_v.x * 0.5 + 0.5) * rect.width, py = (-_v.y * 0.5 + 0.5) * rect.height;
      // Tap radius in pixels: the monster's size on screen, but never under 30 px (a 44+ px target).
      _v.copy(c).add(new THREE.Vector3(m.tapRadius, 0, 0).applyQuaternion(cr.camera.quaternion)).project(cr.camera);
      const rpx = Math.max(30, Math.abs((_v.x * 0.5 + 0.5) * rect.width - px) * 1.1);
      const dd = Math.hypot(px - x, py - y);
      if (dd < rpx && dd < bestD) { bestD = dd; best = m; }
    }
    return best;
  }

  const pointers = new Map();
  let down = null, pinch = null;
  frame.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { frame.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ }
    if (pointers.size === 2) {
      const [p1, p2] = [...pointers.values()];
      pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), zoom: state.zoom };
      down = null;
      return;
    }
    down = { x: e.clientX, y: e.clientY, orbit: state.orbitTarget, drag: false, id: e.pointerId };
  });
  frame.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [p1, p2] = [...pointers.values()];
      setZoom(pinch.zoom * pinch.d / Math.max(20, Math.hypot(p1.x - p2.x, p1.y - p2.y)));
      return;
    }
    if (down && e.pointerId === down.id) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!down.drag && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) down.drag = true;
      if (down.drag) {
        const rect = frame.getBoundingClientRect();
        state.orbitTarget = down.orbit - dx * (Math.PI * 1.2 / Math.max(240, rect.width));
        state.orbit = state.orbitTarget;
        frame.style.cursor = 'grabbing';
      }
      return;
    }
    if (e.pointerType === 'mouse') frame.style.cursor = monsterAt(e.clientX, e.clientY) ? 'pointer' : 'grab';
  });
  function endPointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!down || e.pointerId !== down.id) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y, dragged = down.drag;
    down = null;
    frame.style.cursor = 'default';
    if (dragged || e.type === 'pointercancel') return;
    if (Math.hypot(dx, dy) < 14) {
      const m = monsterAt(e.clientX, e.clientY);
      if (m) m.play('hit');
    }
  }
  frame.addEventListener('pointerup', endPointer);
  frame.addEventListener('pointercancel', endPointer);
  frame.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(state.zoom * (e.deltaY > 0 ? 1.06 : 1 / 1.06)); }, { passive: false });

  function setZoom(z) {
    state.zoom = Math.max(0.45, Math.min(1.15, z));
    $('zoom').value = state.zoom;
  }

  $('orbitL').addEventListener('click', () => orbitBy(45));
  $('orbitR').addEventListener('click', () => orbitBy(-45));
  $('frontBtn').addEventListener('click', () => {
    const k = Math.round(state.orbitTarget / (Math.PI * 2));
    state.orbitTarget = k * Math.PI * 2;
    setZoom(1);
  });

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT') return;
    const keys = { Digit1: 'appear', Digit2: 'idle', Digit3: 'attack', Digit4: 'block', Digit5: 'hit', Digit6: 'death' };
    if (keys[e.code]) playAll(keys[e.code]);
    else if (e.code === 'ArrowLeft') orbitBy(45);
    else if (e.code === 'ArrowRight') orbitBy(-45);
  });

  // ---------------------------------------------------------------------------
  // Panel

  function fillSelect(sel, options) {
    sel.innerHTML = '';
    for (const [value, label, disabled] of options) {
      const o = document.createElement('option');
      o.value = value; o.textContent = label; if (disabled) o.disabled = true;
      sel.appendChild(o);
    }
  }
  fillSelect($('monster'), M.ORDER.map((m, i) => [m.id, (i + 1) + '. ' + m.name + (M.defs[m.id] ? '' : ' (later)'), !M.defs[m.id]]));
  fillSelect($('biome'), RDC.BIOME_ORDER.map(id => [id, RDC.BIOMES[id].name]));

  function fillGroup() {
    const d = def();
    const opts = [];
    for (let n = d.group[0]; n <= d.group[1]; n++) opts.push([n, n === 1 ? '1 monster' : n + ' monsters']);
    fillSelect($('groupSize'), opts);
    state.count = Math.max(d.group[0], Math.min(d.group[1], state.count));
    $('groupSize').value = state.count;
  }

  function refreshInfo() {
    const d = def();
    const b = RDC.BIOMES[d.biome];
    $('monsterInfo').innerHTML = '<b>' + d.name + '</b> · ' + (d.elite ? 'elite, fits every biome' : 'home: ' + b.name) +
      '<br>Health on level 1: ' + [1, 2, 3].slice(0, d.group[1]).map(n => RDC.enemyHealth(state.monster, 1, n)).join(' / ') + ' · group ' + d.group[0] + '–' + d.group[1];
    $('seedInput').value = state.seed;
    $('crackRow').hidden = state.monster !== 'spirit';
    $('caveTag').textContent = d.name + ' ×' + monsters.length + ' · ' + view.biome.name + ' · seed ' + state.seed;
  }

  $('monster').addEventListener('change', () => {
    state.monster = $('monster').value;
    const d = def();
    state.biome = d.elite ? state.biome : d.biome;
    $('biome').value = state.biome;
    fillGroup();
    buildCave();
  });
  $('groupSize').addEventListener('change', () => { state.count = +$('groupSize').value; buildCave(); });
  $('biome').addEventListener('change', () => { state.biome = $('biome').value; buildCave(); });
  $('eyesShow').addEventListener('change', () => { state.eyes = $('eyesShow').checked; buildCave(); });
  $('newCave').addEventListener('click', () => { state.seed = 1 + Math.floor(Math.random() * 999999); buildCave(); });
  function goSeed() {
    const s = parseInt($('seedInput').value, 10);
    if (!(s > 0)) return toast('Type a seed number');
    state.seed = s; buildCave();
  }
  $('seedGo').addEventListener('click', goSeed);
  $('seedInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') goSeed(); });
  document.querySelectorAll('[data-anim]').forEach(b => b.addEventListener('click', () => playAll(b.dataset.anim)));
  $('crackAlways').addEventListener('change', () => { for (const m of monsters) m.opts.crackChance = crackChance(); });
  $('speed').addEventListener('change', () => { state.speed = +$('speed').value; });
  $('zoom').addEventListener('input', () => setZoom(+$('zoom').value));
  $('quality').addEventListener('change', () => setQualityMode($('quality').value));
  $('aspect').addEventListener('change', layout);
  $('showFps').addEventListener('change', () => { if (!$('showFps').checked) $('fps').textContent = ''; });
  $('shot').addEventListener('click', screenshot);
  $('panelOpen').addEventListener('click', () => panel.classList.add('open'));
  $('panelClose').addEventListener('click', () => panel.classList.remove('open'));

  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
  }

  // ---------------------------------------------------------------------------
  // Layout, quality, screenshot (same rules as the Cave Lab)

  function layout() {
    const mode = $('aspect').value;
    const r = viewport.getBoundingClientRect();
    let w = r.width, h = r.height;
    if (mode !== 'fill') {
      const [a, b] = mode.split(':').map(Number);
      const ar = a / b;
      if (w / h > ar) w = h * ar; else h = w / ar;
    }
    frame.style.width = Math.round(w) + 'px';
    frame.style.height = Math.round(h) + 'px';
    cr.resize(Math.round(w), Math.round(h));
    if (view && view.dustMaterial) view.dustMaterial.uniforms.uScale.value = cr.renderer.getPixelRatio() * h / 900;
  }
  window.addEventListener('resize', () => { layout(); requestAnimationFrame(layout); });
  RDC.Chrome.fullscreenButton($('hudChrome'), layout);

  let qualityMode = 'auto';
  const perf = { frames: 0, time: 0, window: 0, samples: [] };
  function setQualityMode(mode) {
    qualityMode = mode;
    applyQuality(mode === 'auto' ? (matchMedia('(pointer: coarse)').matches ? 'medium' : 'high') : mode);
  }
  function applyQuality(q) {
    if (q === state.quality && cr.quality === q && view) return;
    state.quality = q;
    cr.setQuality(q);
    $('qualityNow').textContent = qualityMode === 'auto' ? '(' + q + ')' : '';
    layout();
    if (view) { const anim = state.anim; buildCave(); playAll(anim); }
  }
  function autoQualityTick(dt) {
    if (qualityMode !== 'auto') return;
    perf.window += dt; perf.samples.push(dt);
    if (perf.window < 4) return;
    const fps = perf.samples.length / perf.window;
    perf.window = 0; perf.samples.length = 0;
    if (fps < 40 && state.quality !== 'low') applyQuality(state.quality === 'high' ? 'medium' : 'low');
  }

  function screenshot() {
    cr.render(0);
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    const g = c.getContext('2d');
    g.drawImage(canvas, 0, 0);
    const label = 'Rogue Dice Caves · ' + def().name + ' ×' + monsters.length + ' · ' + view.biome.name + ' · seed ' + state.seed;
    const fs = Math.max(12, Math.round(c.height / 60));
    g.font = '600 ' + fs + 'px system-ui, sans-serif';
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillRect(fs * 0.6, c.height - fs * 2.4, g.measureText(label).width + fs * 1.2, fs * 1.8);
    g.fillStyle = '#e6eeff';
    g.fillText(label, fs * 1.2, c.height - fs * 1.05);
    const a = document.createElement('a');
    a.download = 'rdc-monster-' + state.monster + '-' + state.seed + '.png';
    a.href = c.toDataURL('image/png');
    document.body.appendChild(a); a.click(); a.remove();
    toast('Screenshot saved');
  }

  // ---------------------------------------------------------------------------
  // Start

  function start() {
    const m = params.get('monster');
    if (m && M.defs[m]) state.monster = m;
    state.biome = def().biome;
    const b = params.get('biome');
    if (b && RDC.BIOMES[b]) state.biome = b;
    state.seed = parseInt(params.get('seed'), 10) > 0 ? parseInt(params.get('seed'), 10) : 1 + Math.floor(Math.random() * 999999);
    if (params.has('n')) state.count = parseInt(params.get('n'), 10) || 1;
    if (params.get('eyes') === '1') { state.eyes = true; $('eyesShow').checked = true; }
    if (params.has('speed')) { state.speed = parseFloat(params.get('speed')); $('speed').value = params.get('speed'); }
    if (params.has('orbit')) state.orbit = state.orbitTarget = parseFloat(params.get('orbit')) * Math.PI / 180;
    if (params.has('zoom')) setZoom(parseFloat(params.get('zoom')));
    if (params.get('fps') === '0') $('showFps').checked = false;
    if (params.get('crack') === '1') $('crackAlways').checked = true;
    if (params.get('aspect')) $('aspect').value = params.get('aspect');
    if (params.get('quality')) $('quality').value = params.get('quality');
    $('monster').value = state.monster;
    $('biome').value = state.biome;
    fillGroup();
    qualityMode = $('quality').value;
    const q = qualityMode === 'auto' ? (matchMedia('(pointer: coarse)').matches ? 'medium' : 'high') : qualityMode;
    state.quality = q; cr.setQuality(q);
    $('qualityNow').textContent = qualityMode === 'auto' ? '(' + q + ')' : '';
    layout();
    const anim = params.get('anim');
    state.anim = anim && M.ANIMS.indexOf(anim) >= 0 ? anim : 'idle';
    buildCave();
    // t=1.3 fast-forwards the scene (for screenshots of a given moment).
    const skip = parseFloat(params.get('t'));
    if (skip > 0) {
      const steps = Math.ceil(skip / (1 / 60));
      for (let i = 0; i < steps; i++) step(skip / steps, true);
    }
    if (params.get('hold') === '1') { state.speed = 0; $('speed').value = '0'; }
  }

  function step(dt, silent) {
    const mdt = dt * state.speed;
    timersTick(mdt);
    for (const m of monsters) m.update(mdt);
    glass.update(mdt);
    repeatTick(mdt);
    updateCamera(dt);
    if (!silent) cr.render(dt);
    else { cr.time += dt; RDC.Mat.shared.uTime.value = cr.time; cr.applyPose(); if (view) view.update(cr.time); }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    step(dt);
    perf.frames++; perf.time += dt;
    if (perf.time >= 0.5) {
      if ($('showFps').checked) $('fps').textContent = (perf.frames / perf.time).toFixed(0) + ' fps · ' + state.quality;
      perf.frames = 0; perf.time = 0;
    }
    autoQualityTick(dt);
    requestAnimationFrame(loop);
  }

  start();
  requestAnimationFrame(loop);
  window.__mlab = { state, monsters: () => monsters, playAll };
})();
