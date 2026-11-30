// ============================================================================
// theme.js — the five looks of the canyon (CONFIG.THEMES) and the cross-fade between them.
//
// A theme is only numbers and colours. Nothing is rebuilt on a change: every frame the current blend is
// written into the shared shader uniforms (GLSL.U), the two real lights (they light the glider) and the
// weather amounts, so the canyon that is already on screen repaints itself over STAGE.FADE seconds.
//
// The sun's direction and the sky's rotation also follow the canyon's heading (bend.js): when the canyon
// turns, the sun, the clouds and the aurora swing across the view, which is most of what sells the turn.
//
// The aurora belongs to the night theme, but a ring streak summons it anywhere (Theme.streakGlow, set by
// game.js from the score multiplier).
//
//   Theme.init()
//   Theme.set(id, instant)   start a cross-fade to a theme (or jump to it)
//   Theme.update(dt)         once per frame, after Bend.update
//   Theme.name(id)           player-facing name
// ============================================================================

const Theme = {
  COLORS: ['skyTop', 'skyMid', 'skyHor', 'sunCol', 'glowCol', 'cloudCol', 'cloudShade', 'rockA', 'rockB', 'rockC', 'topLow', 'topHigh',
    'shore', 'ambSky', 'ambGround', 'sunLight', 'waterDeep', 'waterShallow', 'foam', 'leafA', 'leafB', 'trunk', 'hemiSky', 'hemiGround', 'dirCol', 'accent'],
  NUMBERS: ['sunAz', 'sunEl', 'sunRad', 'glow', 'stars', 'aurora', 'cloud', 'fog', 'topSpread', 'sunPower', 'aoMin', 'ripple', 'trees',
    'hemi', 'dir', 'snow', 'rain', 'dust'],

  parsed: {},        // id -> the same fields with colours as [r, g, b]
  from: null, to: null, k: 1,
  current: null,     // id of the theme being faded to
  v: {},             // the blend used this frame
  streakGlow: 0, glow: 0,

  init() {
    const T = CONFIG.THEMES;
    for (const id of T.ORDER) {
      const src = T[id], out = {};
      for (const key of Theme.COLORS) out[key] = Util.rgb(src[key]);
      for (const key of Theme.NUMBERS) out[key] = src[key];
      Theme.parsed[id] = out;
    }
    const [a, b] = [Util.rgb(T.AUR_A), Util.rgb(T.AUR_B)];
    GLSL.U.uAurA.value.set(a[0], a[1], a[2]);
    GLSL.U.uAurB.value.set(b[0], b[1], b[2]);
    Theme.set(T.TITLE, true);
    Theme.update(0);
  },

  name: id => CONFIG.THEMES[id].name,

  set(id, instant) {
    const target = Theme.parsed[id];
    if (instant || !Theme.to) { Theme.from = Theme.to = target; Theme.k = 1; }
    else { Theme.from = Theme.snapshot(); Theme.to = target; Theme.k = 0; }
    Theme.current = id;
  },

  // A frozen copy of the current blend: the starting point of the next fade
  snapshot() {
    const out = {};
    for (const key of Theme.COLORS) out[key] = Theme.v[key].slice();
    for (const key of Theme.NUMBERS) out[key] = Theme.v[key];
    return out;
  },

  update(dt) {
    if (Theme.k < 1) Theme.k = Math.min(1, Theme.k + dt / CONFIG.STAGE.FADE);
    const a = Theme.from, b = Theme.to, k = Util.smoothstep(0, 1, Theme.k), v = Theme.v;
    for (const key of Theme.COLORS) {
      const ca = a[key], cb = b[key], out = v[key] || (v[key] = [0, 0, 0]);
      out[0] = ca[0] + (cb[0] - ca[0]) * k; out[1] = ca[1] + (cb[1] - ca[1]) * k; out[2] = ca[2] + (cb[2] - ca[2]) * k;
    }
    for (const key of Theme.NUMBERS) v[key] = a[key] + (b[key] - a[key]) * k;
    Theme.glow = Util.damp(Theme.glow, Theme.streakGlow, 1.5, dt);
    Theme.apply();
  },

  apply() {
    const U = GLSL.U, v = Theme.v, T = CONFIG.THEMES;
    const set = (u, c, m = 1) => u.value.set(c[0] * m, c[1] * m, c[2] * m);

    set(U.uSkyTop, v.skyTop); set(U.uSkyMid, v.skyMid); set(U.uSkyHor, v.skyHor);
    set(U.uSunCol, v.sunCol); set(U.uGlowCol, v.glowCol);
    U.uGlow.value = v.glow;
    U.uSunCos.value = Math.cos(v.sunRad * Util.RAD);
    U.uFogDensity.value = 1 / v.fog;
    U.uStars.value = v.stars;
    U.uAurora.value = v.aurora + (1 - v.aurora) * Theme.glow * T.STREAK_AURORA;
    U.uCloud.value = v.cloud; set(U.uCloudCol, v.cloudCol); set(U.uCloudShade, v.cloudShade);
    set(U.uRockA, v.rockA); set(U.uRockB, v.rockB); set(U.uRockC, v.rockC);
    set(U.uTopLow, v.topLow); set(U.uTopHigh, v.topHigh); set(U.uShore, v.shore);
    U.uTopSpread.value = v.topSpread;
    set(U.uAmbSky, v.ambSky); set(U.uAmbGround, v.ambGround); set(U.uSunLight, v.sunLight, v.sunPower);
    U.uAoMin.value = v.aoMin;
    set(U.uWaterDeep, v.waterDeep); set(U.uWaterShallow, v.waterShallow); set(U.uFoam, v.foam);
    U.uRipple.value = v.ripple;
    set(U.uLeafA, v.leafA); set(U.uLeafB, v.leafB); set(U.uTrunk, v.trunk);
    U.uTreeDensity.value = v.trees;

    // the sky is fixed to the land, so it turns against the canyon's heading
    const turn = Bend.heading * CONFIG.BEND.SKY_TURN;
    const az = v.sunAz * Util.RAD - turn, el = v.sunEl * Util.RAD;
    U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    U.uSkyRot.value = turn;

    const S = THREE.SRGBColorSpace;
    Stage.hemi.color.setRGB(v.hemiSky[0], v.hemiSky[1], v.hemiSky[2], S);
    Stage.hemi.groundColor.setRGB(v.hemiGround[0], v.hemiGround[1], v.hemiGround[2], S);
    Stage.hemi.intensity = v.hemi;
    Stage.sun.color.setRGB(v.dirCol[0], v.dirCol[1], v.dirCol[2], S);
    Stage.sun.intensity = v.dir;
    Stage.sun.position.copy(U.uSunDir.value).multiplyScalar(100);

    Weather.set(v.snow, v.rain, v.dust);
  },
};
