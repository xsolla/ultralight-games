/* Rogue Dice Caves — Cave Lab (GDD 14.2).
 * Shows one generated cave at a time with every lab control, and lets you
 * fly between caves. Caves live on an endless grid built as you explore:
 * every cave has an absolute passage per compass direction, and the view
 * maps them to forward / right / back / left from the direction you face.
 *
 * URL options (handy for tests and shared links):
 *   seed=123 biome=crystal pass=FLR quality=high aspect=9:16 ui=0 fps=0
 *   door=red:F crack=L blast=R bomb=1 eyes=F:2[:e] item=key:blue chest=1 stage=1 */
(function () {
  'use strict';
  const RDC = window.RDC;
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);

  const SLOT_LETTER = { F: 0, R: 1, B: 2, L: 3 };
  const SLOT_LABEL = ['Forward', 'Right', 'Back', 'Left'];
  const EDIT_SLOTS = [[0, 'Forward'], [3, 'Left'], [1, 'Right']];

  const canvas = $('view'), frame = $('frame'), viewport = $('viewport');
  const panel = $('panel');

  // ---------------------------------------------------------------------------
  // Renderer

  let cr;
  try {
    cr = new RDC.CaveRenderer(canvas);
  } catch (e) {
    $('busy').textContent = 'WebGL is not available: ' + e.message;
    $('busy').classList.add('show');
    return;
  }
  const flight = new RDC.Flight(cr, $('fade'));
  if (params.get('ui') === '0') document.body.classList.add('no-ui');

  // ---------------------------------------------------------------------------
  // World: caves on an endless grid, created as you explore

  const world = { caves: new Map(), nextId: 1, rootSeed: 1, current: null, heading: 0, biome: 'crystal' };
  // The slot the camera faces while standing (0 F, 1 R, 2 B, 3 L). Turning never moves the camera.
  let facing = 0;
  const FACING_YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
  function turn(step) {
    if (flight.busy || !world.current) return;
    facing = (facing + step + 4) % 4;
    cr.targetYaw = cr.targetYaw + (step > 0 ? -Math.PI / 2 : Math.PI / 2) * Math.abs(step);
  }
  function resetFacing() { facing = 0; }

  function defaultStates() {
    return {
      door: { dir: 0, color: 'none' },     // dir = absolute compass direction 0..3
      bombGlow: false,
      eyes: { dir: -1, count: 2, elite: false },
      item: 'none', itemColor: 'red',
      chest: false, stage: false,
    };
  }

  function makeCave(seed, kinds) {
    const rec = { id: world.nextId++, seed: seed >>> 0, kinds: kinds.slice(), neighbors: [null, null, null, null],
      visited: false, version: 0, states: defaultStates() };
    world.caves.set(rec.id, rec);
    return rec;
  }

  function randomKinds(seed, keepOpen) {
    const rng = RDC.Rng.derive(seed, 'labkinds');
    const k = [];
    for (let d = 0; d < 4; d++) k.push(d === keepOpen ? 'passage' : (rng.chance(0.55) ? 'passage' : 'wall'));
    return k;
  }

  function neighbor(rec, dir) {
    if (rec.neighbors[dir]) return world.caves.get(rec.neighbors[dir]);
    const back = (dir + 2) % 4;
    const seed = RDC.hashSeed(world.rootSeed, world.nextId, 'cave');
    const n = makeCave(seed, randomKinds(seed, back));
    rec.neighbors[dir] = n.id;
    n.neighbors[back] = rec.id;
    return n;
  }

  // Slot i (0 F, 1 R, 2 B, 3 L) seen while facing `heading` is absolute dir (heading + i) % 4.
  function slotKinds(rec, heading) {
    return [0, 1, 2, 3].map(i => rec.kinds[(heading + i) % 4]);
  }

  function resetWorld(seed, kindsRel) {
    flight.active = null;
    for (const v of views.values()) v.dispose();
    views.clear();
    world.caves.clear();
    world.nextId = 1;
    world.rootSeed = seed >>> 0;
    world.heading = 0;
    // Heading 0: forward = dir 0, right = 1, back = 2, left = 3.
    const kinds = kindsRel ? kindsRel.slice() : randomKinds(seed, 2);
    kinds[2] = 'passage';
    const rec = makeCave(seed, kinds);
    show(rec, 0);
  }

  // ---------------------------------------------------------------------------
  // View cache: the current cave and its neighbours stay built (GDD 13.6)

  const views = new Map();
  let quality = 'high';

  function viewKey(rec, heading) { return rec.id + ':' + heading + ':' + rec.version + ':' + world.biome + ':' + quality; }

  function getView(rec, heading) {
    const key = viewKey(rec, heading);
    let v = views.get(key);
    if (!v) {
      v = RDC.CaveBuilder.build({
        seed: rec.seed, biome: world.biome, slots: slotKinds(rec, heading),
        states: statesForView(rec, heading), quality,
      });
      v.key = key;
      v.recId = rec.id;
      views.set(key, v);
    }
    return v;
  }

  // Game states are stored per cave in absolute directions; convert to slots.
  function statesForView(rec, heading) {
    const s = rec.states;
    const rel = (absDir) => (absDir - heading + 4) % 4;
    return {
      door: s.door.color !== 'none' ? { slot: rel(s.door.dir), color: s.door.color } : null,
      bombGlow: s.bombGlow,
      eyes: s.eyes.dir >= 0 ? { slot: rel(s.eyes.dir), count: s.eyes.count, elite: s.eyes.elite } : null,
      item: s.item, itemColor: s.itemColor, chest: s.chest, stage: s.stage,
    };
  }

  function evict() {
    const keep = new Set();
    const cur = world.current;
    if (!cur) return;
    keep.add(viewKey(cur, world.heading));
    for (let d = 0; d < 4; d++) {
      const id = cur.neighbors[d];
      if (id && world.caves.has(id)) keep.add(viewKey(world.caves.get(id), d));
    }
    for (const [k, v] of views) {
      if (!keep.has(k) && v !== cr.view) { v.dispose(); views.delete(k); }
    }
  }

  let prebuildTimer = 0;
  function schedulePrebuild() {
    clearTimeout(prebuildTimer);
    const cur = world.current;
    const queue = [];
    for (let i = 0; i < 4; i++) {
      const d = (world.heading + i) % 4;
      const k = cur.kinds[d];
      if (k === 'passage' || k === 'blasted') queue.push(d);
    }
    const step = () => {
      if (flight.busy || world.current !== cur) return;
      const d = queue.shift();
      if (d === undefined) return;
      const n = neighbor(cur, d);
      if (!views.has(viewKey(n, d))) {
        const v = getView(n, d);
        cr.warm(v);
      }
      prebuildTimer = setTimeout(step, 90);
    };
    prebuildTimer = setTimeout(step, 250);
  }

  function show(rec, heading) {
    const old = cr.view;
    world.current = rec; world.heading = heading; rec.visited = true;
    const v = getView(rec, heading);
    cr.setView(v);
    const keepYaw = cr.view === old ? cr.targetYaw : null;
    cr.resetPose();
    if (keepYaw !== null && old === v) { cr.pose.yaw = cr.targetYaw = FACING_YAW[facing]; } else resetFacing();
    if (old && old !== v && !views.has(old.key)) old.dispose();
    evict();
    refreshUI();
    schedulePrebuild();
    perf.reset();
  }

  function rebuildCurrent() {
    const rec = world.current;
    rec.version++;
    const f = facing;
    show(rec, world.heading);
    facing = f;
    cr.pose.yaw = cr.targetYaw = FACING_YAW[f];
  }

  // ---------------------------------------------------------------------------
  // Movement

  function move(slot) {
    if (flight.busy || !world.current) return;
    const rec = world.current, h = world.heading;
    const dir = (h + slot) % 4;
    const kind = rec.kinds[dir];
    if (kind === 'niche') return refuse('A cracked wall. It needs a bomb.');
    if (kind !== 'passage' && kind !== 'blasted') return refuse('No passage ' + (slot === 2 ? 'back' : 'that way'));
    if (rec.states.door.color !== 'none' && rec.states.door.dir === dir) {
      const name = (RDC.KEY_COLORS.find(c => c.id === rec.states.door.color) || {}).name || '';
      return refuse('Locked. It needs the ' + name + ' key.');
    }
    clearTimeout(prebuildTimer);
    const target = neighbor(rec, dir);
    const revisit = target.visited;
    let toView = views.get(viewKey(target, dir));
    if (!toView) toView = getView(target, dir);
    flight.start({
      slot, revisit, toView,
      onSwap(v) {
        world.current = target; world.heading = dir; target.visited = true;
        cr.setView(v);
      },
      onDone() {
        resetFacing();
        evict();
        refreshUI();
        schedulePrebuild();
        perf.reset();
      },
    });
  }

  function refuse(msg) {
    toast(msg);
    frame.classList.remove('shake');
    void frame.offsetWidth;
    frame.classList.add('shake');
  }

  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1600);
  }

  // Tap a passage: project the open mouths to the screen and take the nearest.
  const _v = new THREE.Vector3();
  function passageAt(clientX, clientY) {
    if (!cr.view || flight.busy) return -1;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    const shape = cr.view.shape;
    let best = -1, bestD = Infinity;
    const lim = Math.min(rect.width, rect.height) * 0.16 + 30;
    const fwd = new THREE.Vector3();
    cr.camera.getWorldDirection(fwd);
    for (const i of [0, 1, 2, 3]) {
      const s = shape.slots[i];
      if (!s.open) continue;
      _v.set(s.mouth.x - cr.camera.position.x, 0, s.mouth.z - cr.camera.position.z);
      if (_v.normalize().dot(fwd) < 0.3) continue;
      _v.set(s.mouth.x, shape.tunnel.y, s.mouth.z).project(cr.camera);
      if (_v.z > 1) continue;
      const px = (_v.x * 0.5 + 0.5) * rect.width, py = (-_v.y * 0.5 + 0.5) * rect.height;
      const d = Math.hypot(px - x, (py - y) * 0.7);
      if (d < lim && d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  // Drag sideways (touch or mouse) to look around; when you let go, the view
  // snaps to the nearest of forward, right, back and left.
  let down = null;
  function snapView() {
    const q = Math.PI / 2;
    const k = Math.round(cr.targetYaw / q);
    cr.targetYaw = k * q;
    facing = ((-k % 4) + 4) % 4;
  }
  frame.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') || flight.busy) return;
    down = { x: e.clientX, y: e.clientY, yaw: cr.targetYaw, drag: false, id: e.pointerId };
    try { frame.setPointerCapture(e.pointerId); } catch (err) { /* not fatal */ }
  });
  frame.addEventListener('pointermove', (e) => {
    if (down && e.pointerId === down.id) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!down.drag && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) down.drag = true;
      if (down.drag) {
        const rect = frame.getBoundingClientRect();
        cr.targetYaw = down.yaw + dx * (Math.PI * 0.9 / Math.max(240, rect.width));
        cr.pose.yaw = cr.targetYaw;
        frame.style.cursor = 'grabbing';
      }
      return;
    }
    if (e.pointerType === 'mouse') frame.style.cursor = passageAt(e.clientX, e.clientY) >= 0 ? 'pointer' : 'grab';
  });
  function endPointer(e) {
    if (!down || e.pointerId !== down.id) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    const dragged = down.drag;
    down = null;
    frame.style.cursor = 'default';
    if (dragged) { snapView(); return; }
    if (e.type === 'pointercancel') return;
    if (dy > 60 && Math.abs(dy) > Math.abs(dx) * 1.5) { move(2); return; }
    if (Math.hypot(dx, dy) < 14) {
      const s = passageAt(e.clientX, e.clientY);
      if (s >= 0) move(s);
    }
  }
  frame.addEventListener('pointerup', endPointer);
  frame.addEventListener('pointercancel', endPointer);
  $('backBtn').addEventListener('click', () => move(2));
  $('turnL').addEventListener('click', () => turn(-1));
  $('turnR').addEventListener('click', () => turn(1));
  document.querySelectorAll('[data-turn]').forEach(b => b.addEventListener('click', () => turn(+b.dataset.turn)));
  document.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', () => move(+b.dataset.move)));

  window.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const turns = { ArrowLeft: -1, KeyA: -1, KeyQ: -1, ArrowRight: 1, KeyD: 1, KeyE: 1 };
    if (e.code in turns) { e.preventDefault(); snapView(); turn(turns[e.code]); }
    else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); move(facing); }
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); move(2); }
    else if (e.code === 'KeyN') newRandom();
  });

  // ---------------------------------------------------------------------------
  // Panel controls

  function fillSelect(sel, options) {
    sel.innerHTML = '';
    for (const [value, label, disabled] of options) {
      const o = document.createElement('option');
      o.value = value; o.textContent = label; if (disabled) o.disabled = true;
      sel.appendChild(o);
    }
  }
  fillSelect($('biome'), RDC.BIOME_ORDER.map(id => {
    const b = RDC.BIOMES[id];
    return [id, b.name + (b.ready ? '' : ' (next)'), !b.ready];
  }));
  const keyOpts = RDC.KEY_COLORS.map(k => [k.id, k.name]);
  fillSelect($('doorColor'), [['none', 'None']].concat(keyOpts));
  fillSelect($('itemColor'), keyOpts);
  fillSelect($('doorSlot'), EDIT_SLOTS);
  fillSelect($('eyesSlot'), [[-1, 'None']].concat(EDIT_SLOTS));
  fillSelect($('crackSlot'), [[-1, 'None']].concat(EDIT_SLOTS));
  fillSelect($('blastSlot'), [[-1, 'None']].concat(EDIT_SLOTS));

  function absDir(slot) { return (world.heading + slot) % 4; }
  function relSlot(dir) { return (dir - world.heading + 4) % 4; }

  function setKind(slot, kind) {
    const rec = world.current, d = absDir(slot);
    rec.kinds[d] = kind;
    // Keep the neighbour on the other side consistent.
    const nid = rec.neighbors[d];
    if (nid && world.caves.has(nid)) {
      const n = world.caves.get(nid);
      n.kinds[(d + 2) % 4] = kind === 'niche' ? 'wall' : kind;
      n.version++;
    }
  }

  const passBoxes = [[0, $('passF')], [1, $('passR')], [3, $('passL')]];
  for (const [slot, box] of passBoxes) {
    box.addEventListener('change', () => {
      setKind(slot, box.checked ? 'passage' : 'wall');
      rebuildCurrent();
    });
  }

  function slotKindSelect(id, kind, otherwise) {
    $(id).addEventListener('change', () => {
      const rec = world.current;
      const want = +$(id).value;
      // Turn off this state on every slot first.
      for (const [slot] of EDIT_SLOTS) {
        if (rec.kinds[absDir(slot)] === kind) setKind(slot, otherwise);
      }
      if (want >= 0) {
        setKind(want, kind);
        if (kind === 'niche' && rec.states.door.dir === absDir(want)) rec.states.door.color = 'none';
      }
      rebuildCurrent();
    });
  }
  slotKindSelect('crackSlot', 'niche', 'wall');
  slotKindSelect('blastSlot', 'blasted', 'wall');

  function onDoorChange() {
    const rec = world.current;
    const color = $('doorColor').value, slot = +$('doorSlot').value;
    rec.states.door = { color, dir: absDir(slot) };
    // A door needs an open passage.
    if (color !== 'none') {
      const k = rec.kinds[absDir(slot)];
      if (k !== 'passage' && k !== 'blasted') setKind(slot, 'passage');
    }
    rebuildCurrent();
  }
  $('doorColor').addEventListener('change', onDoorChange);
  $('doorSlot').addEventListener('change', onDoorChange);

  function onEyesChange() {
    const rec = world.current;
    const slot = +$('eyesSlot').value;
    rec.states.eyes = { dir: slot >= 0 ? absDir(slot) : -1, count: +$('eyesCount').value, elite: $('eyesElite').checked };
    if (slot >= 0) {
      const k = rec.kinds[absDir(slot)];
      if (k !== 'passage' && k !== 'blasted') setKind(slot, 'passage');
    }
    rebuildCurrent();
  }
  $('eyesSlot').addEventListener('change', onEyesChange);
  $('eyesCount').addEventListener('change', onEyesChange);
  $('eyesElite').addEventListener('change', onEyesChange);

  for (const [id, key] of [['bombGlow', 'bombGlow'], ['chest', 'chest'], ['stage', 'stage']]) {
    $(id).addEventListener('change', () => { world.current.states[key] = $(id).checked; rebuildCurrent(); });
  }
  $('item').addEventListener('change', () => { world.current.states.item = $('item').value; rebuildCurrent(); });
  $('itemColor').addEventListener('change', () => { world.current.states.itemColor = $('itemColor').value; rebuildCurrent(); });

  $('biome').addEventListener('change', () => {
    world.biome = $('biome').value;
    for (const v of views.values()) if (v !== cr.view) v.dispose();
    views.clear();
    show(world.current, world.heading);
  });

  function currentRelKinds() {
    const rec = world.current;
    return rec ? slotKinds(rec, world.heading) : null;
  }

  function newRandom() {
    const seed = 1 + Math.floor(Math.random() * 999999);
    resetWorld(seed, null);
  }
  $('newCave').addEventListener('click', newRandom);
  function goSeed() {
    const s = parseInt($('seedInput').value, 10);
    if (!(s > 0)) return toast('Type a seed number');
    // Keep the passages that are open now, so one seed can be checked in every combination.
    const k = currentRelKinds();
    resetWorld(s, k ? k.map(x => (x === 'niche' || x === 'blasted') ? 'wall' : x) : null);
  }
  $('seedGo').addEventListener('click', goSeed);
  $('seedInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') goSeed(); });

  $('quality').addEventListener('change', () => setQualityMode($('quality').value));
  $('aspect').addEventListener('change', layout);
  $('showFps').addEventListener('change', () => { if (!$('showFps').checked) $('fps').textContent = ''; });
  $('shot').addEventListener('click', screenshot);
  $('panelOpen').addEventListener('click', () => panel.classList.add('open'));
  $('panelClose').addEventListener('click', () => panel.classList.remove('open'));

  function refreshUI() {
    const rec = world.current;
    if (!rec) return;
    const v = cr.view;
    const k = slotKinds(rec, world.heading);
    for (const [slot, box] of passBoxes) box.checked = k[slot] === 'passage' || k[slot] === 'blasted';
    const findSlot = (kind) => { for (const [slot] of EDIT_SLOTS) if (k[slot] === kind) return slot; return -1; };
    $('crackSlot').value = findSlot('niche');
    $('blastSlot').value = findSlot('blasted');
    const st = rec.states;
    $('doorColor').value = st.door.color;
    if (st.door.dir !== undefined) $('doorSlot').value = relSlot(st.door.dir);
    $('eyesSlot').value = st.eyes.dir >= 0 ? relSlot(st.eyes.dir) : -1;
    $('eyesCount').value = st.eyes.count;
    $('eyesElite').checked = st.eyes.elite;
    $('bombGlow').checked = st.bombGlow;
    $('item').value = st.item;
    $('itemColor').value = st.itemColor;
    $('chest').checked = st.chest;
    $('stage').checked = st.stage;
    $('seedInput').value = rec.seed;
    $('biome').value = world.biome;
    if (v) {
      const sh = v.shape;
      const passes = [3, 0, 1].filter(i => sh.slots[i].open).map(i => SLOT_LABEL[i][0]).join('') || '—';
      $('caveInfo').innerHTML =
        '<b>Seed ' + rec.seed + '</b> · ' + v.biome.name + '<br>' +
        'Crystal color: <b>' + v.theme.name + '</b> · landmark: <b>' + labelLandmark(v.landmark) + '</b>' +
        (sh.pool ? ' · pool' : '') + '<br>' +
        'Size ' + (sh.W * 2).toFixed(1) + ' × ' + (sh.D + sh.DB).toFixed(1) + ' × ' + sh.H.toFixed(1) + ' m<br>' +
        'Built in ' + v.stats.totalMs + ' ms (shape ' + v.stats.fieldMs + ', decor ' + v.stats.propsMs +
        ', rock ' + v.stats.rockMs + ') · ' + v.stats.vertices + ' rock vertices';
      $('caveTag').textContent = 'seed ' + rec.seed + ' · ' + passes + ' · cave #' + rec.id;
    }
  }
  function labelLandmark(l) {
    return { none: 'none', giantCrystal: 'giant crystal', waterfall: 'waterfall', ruins: 'ancient ruins' }[l] || l;
  }

  // ---------------------------------------------------------------------------
  // Layout and screen proportions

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
    if (cr.view && cr.view.dustMaterial) cr.view.dustMaterial.uniforms.uScale.value = cr.renderer.getPixelRatio() * h / 900;
  }
  window.addEventListener('resize', () => { layout(); requestAnimationFrame(layout); });
  RDC.Chrome.fullscreenButton($('hudChrome'), layout);

  // ---------------------------------------------------------------------------
  // Quality: fixed, or Auto (starts high on desktop, medium on touch devices,
  // and steps down when the frame rate stays low).

  let qualityMode = 'auto';
  const perf = {
    frames: 0, time: 0, fpsShown: 0, window: 0, samples: [],
    reset() { this.window = 0; this.samples.length = 0; },
  };
  function setQualityMode(mode) {
    qualityMode = mode;
    let q = mode;
    if (mode === 'auto') q = matchMedia('(pointer: coarse)').matches ? 'medium' : 'high';
    applyQuality(q);
  }
  function applyQuality(q) {
    if (q === quality && cr.quality === q) return;
    quality = q;
    cr.setQuality(q);
    $('qualityNow').textContent = qualityMode === 'auto' ? '(' + q + ')' : '';
    layout();
    if (world.current) {
      for (const v of views.values()) if (v !== cr.view) v.dispose();
      views.clear();
      show(world.current, world.heading);
    }
  }
  function autoQualityTick(dt) {
    if (qualityMode !== 'auto' || flight.busy) return;
    perf.window += dt;
    perf.samples.push(dt);
    if (perf.window < 4) return;
    const avg = perf.samples.reduce((a, b) => a + b, 0) / perf.samples.length;
    const fps = 1 / avg;
    perf.reset();
    if (fps < 40 && quality !== 'low') applyQuality(quality === 'high' ? 'medium' : 'low');
  }

  // ---------------------------------------------------------------------------
  // Screenshot with its seed

  function screenshot() {
    cr.render(0);
    const src = canvas;
    const c = document.createElement('canvas');
    c.width = src.width; c.height = src.height;
    const g = c.getContext('2d');
    g.drawImage(src, 0, 0);
    const rec = world.current, v = cr.view;
    const label = 'Rogue Dice Caves · ' + v.biome.name + ' · seed ' + rec.seed + ' · ' +
      [3, 0, 1].filter(i => v.shape.slots[i].open).map(i => SLOT_LABEL[i]).join(' ');
    const fs = Math.max(12, Math.round(c.height / 60));
    g.font = '600 ' + fs + 'px system-ui, sans-serif';
    g.fillStyle = 'rgba(0,0,0,0.55)';
    const tw = g.measureText(label).width;
    g.fillRect(fs * 0.6, c.height - fs * 2.4, tw + fs * 1.2, fs * 1.8);
    g.fillStyle = '#e6eeff';
    g.fillText(label, fs * 1.2, c.height - fs * 1.05);
    const a = document.createElement('a');
    a.download = 'rdc-cave-' + v.biome.id + '-' + rec.seed + '.png';
    a.href = c.toDataURL('image/png');
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('Screenshot saved');
  }

  // ---------------------------------------------------------------------------
  // Start

  function parseSlot(ch) { return ch && ch.toUpperCase() in SLOT_LETTER ? SLOT_LETTER[ch.toUpperCase()] : -1; }

  function startFromParams() {
    const q = params.get('quality');
    if (q) $('quality').value = q;
    setQualityMode($('quality').value);
    const asp = params.get('aspect');
    if (asp) $('aspect').value = asp;
    if (params.get('fps') === '0') $('showFps').checked = false;
    const b = params.get('biome');
    if (b && RDC.BIOMES[b] && RDC.BIOMES[b].ready) world.biome = b;
    layout();

    const seed = parseInt(params.get('seed'), 10) > 0 ? parseInt(params.get('seed'), 10) : 1 + Math.floor(Math.random() * 999999);
    let kinds = null;
    if (params.has('pass')) {
      const p = params.get('pass').toUpperCase();
      kinds = ['wall', 'wall', 'passage', 'wall'];
      for (const ch of p) { const s = parseSlot(ch); if (s >= 0) kinds[s] = 'passage'; }
    }
    const crack = parseSlot(params.get('crack'));
    const blast = parseSlot(params.get('blast'));
    if (crack >= 0 || blast >= 0) {
      kinds = kinds || randomKinds(seed, 2);
      if (crack >= 0) kinds[crack] = 'niche';
      if (blast >= 0) kinds[blast] = 'blasted';
    }
    resetWorld(seed, kinds);

    const rec = world.current, st = rec.states;
    let changed = false;
    const door = params.get('door');
    if (door) {
      const [color, sl] = door.split(':');
      const slot = parseSlot(sl || 'F');
      st.door = { color, dir: slot }; changed = true;
      if (rec.kinds[slot] !== 'passage' && rec.kinds[slot] !== 'blasted') rec.kinds[slot] = 'passage';
    }
    if (params.get('bomb') === '1') { st.bombGlow = true; changed = true; }
    const eyes = params.get('eyes');
    if (eyes) {
      const [sl, n, e] = eyes.split(':');
      const slot = parseSlot(sl);
      st.eyes = { dir: slot, count: parseInt(n || '2', 10), elite: e === 'e' }; changed = true;
      if (slot >= 0 && rec.kinds[slot] !== 'passage' && rec.kinds[slot] !== 'blasted') rec.kinds[slot] = 'passage';
    }
    const item = params.get('item');
    if (item) { const [t, c] = item.split(':'); st.item = t; if (c) st.itemColor = c; changed = true; }
    if (params.get('chest') === '1') { st.chest = true; changed = true; }
    if (params.get('stage') === '1') { st.stage = true; changed = true; }
    if (changed) rebuildCurrent();
    const face = parseSlot(params.get('face'));
    if (face > 0) { facing = face; cr.pose.yaw = cr.targetYaw = FACING_YAW[face]; }
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    flight.update(dt);
    cr.render(dt);
    perf.frames++; perf.time += dt;
    if (perf.time >= 0.5) {
      const fps = perf.frames / perf.time;
      if ($('showFps').checked) $('fps').textContent = fps.toFixed(0) + ' fps · ' + quality;
      perf.frames = 0; perf.time = 0;
    }
    autoQualityTick(dt);
    requestAnimationFrame(loop);
  }

  startFromParams();
  requestAnimationFrame(loop);
  window.__lab = { world, cr, move, turn, views };
})();
