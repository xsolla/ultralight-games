// ============================================================================
// weather.js — what fills the air: flakes (snow, or sunlit dust) and streaks (rain, and the white speed
// lines of a boost). Both are a fixed box of particles around the camera that wrap as they leave it, so
// they cost the same however far you fly.
//
// Everything streams toward the camera at the glider's speed, which is the cheapest way there is to make
// 40 metres a second feel like 40 metres a second.
//
//   Weather.init()
//   Weather.set(snow, rain, dust)        amounts 0..1, from the current theme blend (theme.js)
//   Weather.update(dt, speed, boostK)
// ============================================================================

const Weather = {
  snow: 0, rain: 0, dust: 0,
  flakes: null, fPos: null, fCol: null, fSize: null, fSeed: null,
  rainLines: null, windLines: null, rPos: null, wPos: null, rBase: null, wBase: null,
  colors: {},

  init() {
    const W = CONFIG.WEATHER, rnd = Math.random;
    Weather.colors = { snow: Util.rgb(W.SNOW.COLOR), dust: Util.rgb(W.DUST.COLOR) };

    // flakes
    const n = W.FLAKES, [bx, by, bz] = W.FLAKE_BOX;
    Weather.fPos = new Float32Array(n * 3); Weather.fCol = new Float32Array(n * 4); Weather.fSize = new Float32Array(n); Weather.fSeed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      Weather.fPos[i * 3] = (rnd() * 2 - 1) * bx; Weather.fPos[i * 3 + 1] = rnd() * by; Weather.fPos[i * 3 + 2] = 14 - rnd() * bz;
      Weather.fSeed[i] = rnd();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(Weather.fPos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(Weather.fCol, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(Weather.fSize, 1));
    Weather.flakes = new THREE.Points(geo, GLSL.points({ additive: false }));
    Weather.flakes.frustumCulled = false; Weather.flakes.renderOrder = 35;
    Stage.scene.add(Weather.flakes);

    // streaks: two sets of line segments sharing one layout
    const make = (color, alpha) => {
      const m = W.STREAKS, [sx, sy, sz] = W.STREAK_BOX;
      const base = new Float32Array(m * 3), pos = new Float32Array(m * 6);
      for (let i = 0; i < m; i++) { base[i * 3] = (rnd() * 2 - 1) * sx; base[i * 3 + 1] = rnd() * sy; base[i * 3 + 2] = 10 - rnd() * sz; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: alpha, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending }));
      lines.frustumCulled = false; lines.renderOrder = 36; lines.visible = false;
      Stage.scene.add(lines);
      return { lines, base, pos };
    };
    const r = make(W.RAIN.COLOR, W.RAIN.ALPHA), w = make(W.WIND.COLOR, W.WIND.ALPHA);
    Weather.rainLines = r.lines; Weather.rBase = r.base; Weather.rPos = r.pos;
    Weather.windLines = w.lines; Weather.wBase = w.base; Weather.wPos = w.pos;
  },

  set(snow, rain, dust) { Weather.snow = snow; Weather.rain = rain; Weather.dust = dust; },

  update(dt, speed, boostK) {
    const W = CONFIG.WEATHER, cam = Stage.camera.position;

    // ---- flakes: snow wins over dust when both are fading
    const amount = Math.max(Weather.snow, Weather.dust);
    Weather.flakes.visible = amount > 0.01;
    if (Weather.flakes.visible) {
      const snowy = Weather.snow >= Weather.dust, K = snowy ? W.SNOW : W.DUST, c = snowy ? Weather.colors.snow : Weather.colors.dust;
      const [bx, by, bz] = W.FLAKE_BOX, pos = Weather.fPos, col = Weather.fCol, size = Weather.fSize, seed = Weather.fSeed, n = W.FLAKES;
      const shown = Math.ceil(n * amount * (snowy ? 1 : 0.4));
      for (let i = 0; i < shown; i++) {
        const sd = seed[i];
        let x = pos[i * 3] + (sd - 0.5) * K.DRIFT * 2 * dt, y = pos[i * 3 + 1] - K.FALL * (0.6 + sd * 0.8) * dt, z = pos[i * 3 + 2] + speed * dt;
        // wrap inside a box that follows the camera sideways
        if (z > 14) { z -= bz; x = cam.x + (Math.random() * 2 - 1) * bx; y = Math.random() * by; }
        if (y < 0) y += by;
        if (x - cam.x > bx) x -= bx * 2; else if (x - cam.x < -bx) x += bx * 2;
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        col[i * 4] = c[0]; col[i * 4 + 1] = c[1]; col[i * 4 + 2] = c[2]; col[i * 4 + 3] = K.ALPHA * amount * (0.5 + sd * 0.5);
        size[i] = K.SIZE * (0.6 + sd * 0.8);
      }
      const geo = Weather.flakes.geometry;
      geo.setDrawRange(0, shown);
      geo.attributes.position.needsUpdate = true; geo.attributes.aColor.needsUpdate = true; geo.attributes.aSize.needsUpdate = true;
    }

    Weather.streak(Weather.rainLines, Weather.rBase, Weather.rPos, Weather.rain, W.RAIN.ALPHA, speed, W.RAIN.FALL, W.RAIN.SLANT, W.RAIN.LEN, dt);
    Weather.streak(Weather.windLines, Weather.wBase, Weather.wPos, boostK, W.WIND.ALPHA, speed, 0, 0, W.WIND.LEN, dt);
  },

  // Each streak is a short segment along its own velocity: (slant, -fall, +speed toward the camera)
  streak(lines, base, pos, amount, alpha, speed, fall, slant, len, dt) {
    lines.visible = amount > 0.02;
    if (!lines.visible) return;
    const W = CONFIG.WEATHER, [sx, sy, sz] = W.STREAK_BOX, cam = Stage.camera.position, n = W.STREAKS;
    const shown = Math.ceil(n * Math.min(1, amount));
    const lx = slant * len, ly = -fall * len, lz = speed * len;
    for (let i = 0; i < shown; i++) {
      let x = base[i * 3] + slant * dt, y = base[i * 3 + 1] - fall * dt, z = base[i * 3 + 2] + speed * dt;
      if (z > 10) { z -= sz; x = cam.x + (Math.random() * 2 - 1) * sx; y = Math.random() * sy; }
      if (y < 0) y += sy;
      if (x - cam.x > sx) x -= sx * 2; else if (x - cam.x < -sx) x += sx * 2;
      base[i * 3] = x; base[i * 3 + 1] = y; base[i * 3 + 2] = z;
      pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x - lx; pos[i * 6 + 4] = y - ly; pos[i * 6 + 5] = z - lz;
    }
    lines.material.opacity = alpha * Math.min(1, amount);
    lines.geometry.setDrawRange(0, shown * 2);
    lines.geometry.attributes.position.needsUpdate = true;
  },
};
