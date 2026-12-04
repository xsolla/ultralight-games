// ============================================================================
// bubble.js — the bonus: one of the run's notes sealed in a soap bubble, with a number in it.
//
// A cave of a run may have one (BUBBLE.CHANCE). Every time the cave plays its melody the number drops by
// one (Game.playMelody calls Bubble.listen); at 0 the bubble pops and its note is lost. If it is still
// there when the crystals shatter, the finale pops it and its note flies to the notes along the top
// (Game.bonus, Hud.flyNote).
//
// It drifts slowly through the hall, rising and sinking gently. Its drifting aim is a slow noise in screen space
// (the design camera's view), so it never leaves the picture. When a crystal lights up (its melody
// playing, its note being held, its note done) the bubble is drawn to it and comes to rest in front of it;
// of several lit crystals the one lit last wins.
//
// The film is a shader: thin-film colours that swirl and shift with the angle, brightest at the rim, two
// window highlights, and glints of the crystals' own light in their colours. Additive, so it is a glow in
// the dark cave. The number is a canvas sprite inside it.
//
//   Bubble.init()
//   Bubble.spawn(count)       a new bubble with this number (the cave has just been made)
//   Bubble.clear()            gone at once, no pop
//   Bubble.listen()           the cave played its melody: the number drops, at 0 it pops
//   Bubble.pop(freed)         it bursts; freed: its note goes on to the notes (the finale), or is lost
//   Bubble.alive              there is a bubble and it has not popped
//   Bubble.screen()           where it is on screen, in px of #wrap
//   Bubble.update(dt)
// ============================================================================

const Bubble = {
  mesh: null, mat: null, digit: null, canvas: null, tex: null,
  alive: false,      // there is a bubble, whole
  count: 0,
  pos: null, vel: null, home: null, _v: null,
  t: 0, grow: 0, kick: 0,
  popT: -1,          // seconds since it popped, or -1
  since: [],         // per crystal: when it last lit up (-1: dark), so the last one lit wins
  phase: 0,

  init() {
    const B = CONFIG.BUBBLE, L = B.LOOK;
    Bubble.pos = new THREE.Vector3(); Bubble.vel = new THREE.Vector3(); Bubble.home = new THREE.Vector3(); Bubble._v = new THREE.Vector3();
    Bubble.mat = new THREE.ShaderMaterial({
      uniforms: GLSL.uniforms({
        uWob: { value: B.WOBBLE }, uPhase: { value: 0 }, uPop: { value: 0 },
        uRim: { value: L.RIM }, uBody: { value: L.BODY }, uSpec: { value: L.SPEC }, uCrys: { value: L.CRYSTAL },
        uThick: { value: L.THICK }, uSwirl: { value: L.SWIRL }, uAlpha: { value: L.ALPHA },
      }),
      vertexShader: Bubble.VERT, fragmentShader: Bubble.FRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    Bubble.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), Bubble.mat);
    Bubble.mesh.renderOrder = 14; Bubble.mesh.visible = false; Bubble.mesh.frustumCulled = false;
    Stage.scene.add(Bubble.mesh);

    const c = Bubble.canvas = document.createElement('canvas');
    c.width = c.height = 128;
    Bubble.tex = new THREE.CanvasTexture(c);
    Bubble.tex.colorSpace = THREE.SRGBColorSpace;
    Bubble.digit = new THREE.Sprite(new THREE.SpriteMaterial({ map: Bubble.tex, transparent: true, depthWrite: false }));
    Bubble.digit.renderOrder = 15; Bubble.digit.visible = false;
    Stage.scene.add(Bubble.digit);
  },

  // The number, white with a soft glow, and beside it the note the bubble holds, on the sprite's canvas.
  // The note is the glyph of the notes along the top (Hud.NOTE, a 24 x 24 box), in their gold, so it reads
  // as "a note, for this many listens".
  NOTE_STEM: new Path2D('M12.3 16.9 V4.3 c0.5 2.5 2.2 3.5 3.9 4.8 c1.7 1.3 2.3 3 1.5 5'),
  draw() {
    const D = CONFIG.BUBBLE.DIGIT, c = Bubble.canvas, g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    g.font = '800 92px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = D.COLOR; g.shadowColor = D.GLOW;
    for (const blur of [16, 0]) { g.shadowBlur = blur; g.fillText(String(Bubble.count), 46, 70); }
    // the note: up and to the right of the number
    g.save();
    g.translate(74, 26); g.scale(2.1, 2.1);
    g.fillStyle = g.strokeStyle = D.NOTE; g.shadowColor = D.NOTE_GLOW;
    g.lineWidth = 2.2; g.lineCap = g.lineJoin = 'round';
    for (const blur of [10, 0]) {
      g.shadowBlur = blur;
      g.beginPath(); g.ellipse(8.6, 17.7, 4, 2.9, -22 * Util.RAD, 0, Util.TAU); g.fill();
      g.stroke(Bubble.NOTE_STEM);
    }
    g.restore();
    Bubble.tex.needsUpdate = true;
  },

  // A point the design camera sees at (sx, sy) on screen, this far away
  atScreen(sx, sy, dist, out) {
    const cam = Crystals.cam;
    out.set(sx, sy, 0.5).unproject(cam).sub(cam.position).normalize().multiplyScalar(dist).add(cam.position);
    return out;
  },

  // Its drifting aim at time t: slow noise across the view and in depth
  aim(t, out) {
    const B = CONFIG.BUBBLE, w = t * B.WANDER, s = B.WANDER_SEED + Bubble.phase * 1000 | 0, n = k => Util.noise1(w + k * 17.3, s + k);
    return Bubble.atScreen((n(0) * 2 - 1) * B.SCREEN_X, Util.lerp(B.SCREEN_Y[0], B.SCREEN_Y[1], n(1)), Util.lerp(B.DEPTH[0], B.DEPTH[1], n(2)), out);
  },

  spawn(count) {
    Bubble.clear();
    Bubble.alive = true; Bubble.count = count;
    Bubble.phase = Math.random();
    Bubble.t = Math.random() * 100; Bubble.grow = 0; Bubble.kick = 0; Bubble.popT = -1;
    Bubble.aim(Bubble.t, Bubble.pos); Bubble.vel.set(0, 0, 0);
    Bubble.pos.y = Math.max(Bubble.pos.y, CONFIG.BUBBLE.FLOOR);
    Bubble.mat.uniforms.uPhase.value = Bubble.phase * 10;
    Bubble.mesh.visible = Bubble.digit.visible = true;
    Bubble.since = Crystals.list.map(() => -1);
    Bubble.draw();
    Bubble.place();
  },

  clear() {
    Bubble.alive = false; Bubble.popT = -1;
    Bubble.mesh.visible = Bubble.digit.visible = false;
  },

  listen() {
    if (!Bubble.alive) return;
    Bubble.count = Math.max(0, Bubble.count - 1);
    Bubble.kick = 1;
    Bubble.draw();
    if (Bubble.count <= 0) Bubble.pop(false);
  },

  pop(freed) {
    const B = CONFIG.BUBBLE;
    if (!Bubble.alive) return;
    Bubble.alive = false; Bubble.popT = 0;
    const at = Bubble.mesh.position;
    for (let k = 0; k < B.POP_HUES; k++) Fx.burst('pop', at, Util.hsl((Bubble.phase + k / B.POP_HUES) % 1, 0.9, 0.7));
    Synth.pop();
  },

  screen() {
    const v = Bubble._v.copy(Bubble.mesh.position).project(Stage.camera);
    return { x: (v.x + 1) / 2 * Stage.w, y: (1 - v.y) / 2 * Stage.h };
  },

  // The crystal it is drawn to: of those lit now, the one lit last (-1: none)
  focus() {
    const M = CONFIG.BUBBLE.ATTRACT.MIN;
    let best = -1, bestT = -Infinity;
    for (const c of Crystals.list) {
      const glow = c.orb ? 0 : Math.max(c.lit, c.flash, c.fill);
      if (glow < M) { Bubble.since[c.i] = -1; continue; }
      if (Bubble.since[c.i] < 0) Bubble.since[c.i] = Bubble.t;
      if (Bubble.since[c.i] >= bestT) { bestT = Bubble.since[c.i]; best = c.i; }
    }
    return best;
  },

  update(dt) {
    const B = CONFIG.BUBBLE, A = B.ATTRACT, u = Bubble.mat.uniforms;
    if (!Bubble.mesh.visible) return;
    Bubble.t += dt;
    Bubble.kick = Math.max(0, Bubble.kick - B.KICK_DECAY * dt * Math.max(0.3, Bubble.kick));

    if (Bubble.popT >= 0) {
      // the film tears and is gone; the number goes with it
      const k = Math.min(1, (Bubble.popT += dt) / B.POP);
      u.uPop.value = k;
      Bubble.digit.material.opacity = 1 - k;
      Bubble.mesh.scale.multiplyScalar(1 + dt * 2.5);
      if (k >= 1) Bubble.clear();
      return;
    }
    u.uPop.value = 0; Bubble.digit.material.opacity = 1;
    if (!Game.state.intro) Bubble.grow = Math.min(1, Bubble.grow + dt / B.APPEAR);

    // drift after its aim, or after the crystal lit last
    const f = Bubble.focus(), aim = Bubble.home;
    let pull = B.PULL, top = B.SPEED;
    if (f >= 0) {
      const c = Crystals.list[f], cam = Crystals.cam.position;
      aim.copy(cam).sub(c.mid).normalize().multiplyScalar(A.STANDOFF).add(c.mid);
      pull = A.PULL; top = A.SPEED;
    } else Bubble.aim(Bubble.t, aim);
    aim.y = Math.max(aim.y, B.FLOOR);
    const v = Bubble.vel, p = Bubble.pos;
    v.addScaledVector(Bubble._v.copy(aim).sub(p), pull * dt).multiplyScalar(Math.exp(-B.DRAG * dt));
    if (v.length() > top) v.setLength(top);
    p.addScaledVector(v, dt);
    Bubble.place();
  },

  // Mesh and number where the bubble is, rising and sinking gently
  place() {
    const B = CONFIG.BUBBLE, O = B.FLOAT, u = Bubble.mat.uniforms;
    const r = B.RADIUS * Util.easeOut(Bubble.grow);
    Bubble.mesh.position.copy(Bubble.pos); Bubble.mesh.position.y += O.HEIGHT * Math.sin(Util.TAU * Bubble.t * O.RATE);
    Bubble.mesh.scale.setScalar(r);
    u.uWob.value = B.WOBBLE + B.KICK * Bubble.kick;
    const d = r * B.DIGIT.SIZE * (1 + B.DIGIT.PULSE * Bubble.kick);
    Bubble.digit.position.copy(Bubble.mesh.position);
    Bubble.digit.scale.set(d, d, 1);
  },

  VERT: `
    uniform float uTime; uniform float uWob; uniform float uPhase;
    varying vec3 vWorld; varying vec3 vNormal; varying vec3 vObj;
    void main() {
      vec3 n = normalize(position);
      // a slow jelly wobble of the film
      float w = sin(dot(n, vec3(3.1, 1.7, 2.3)) + uTime * 2.3 + uPhase) * 0.6
              + sin(dot(n, vec3(-1.9, 2.9, 1.1)) * 1.6 + uTime * 3.4 + uPhase * 1.7) * 0.4;
      vec4 wp = modelMatrix * vec4(position * (1.0 + w * uWob), 1.0);
      vWorld = wp.xyz; vObj = n;
      vNormal = normalize(mat3(modelMatrix) * n);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,

  get FRAG() {
    return `
    ${GLSL.LIGHTS}
    uniform float uRim, uBody, uSpec, uCrys, uThick, uSwirl, uAlpha, uPhase, uPop;
    varying vec3 vWorld; varying vec3 vNormal; varying vec3 vObj;
    float wave(vec3 p) { return sin(p.x) * sin(p.y * 1.3 + 1.0) * sin(p.z * 0.9 + 2.0); }
    void main() {
      // the film tears open as it pops
      if (uPop > 0.0 && wave(vObj * 7.0 + 3.0) * 0.5 + 0.5 < uPop * 1.3) discard;
      vec3 V = normalize(cameraPosition - vWorld), N = normalize(vNormal);
      float facing = dot(N, V);
      N *= sign(facing);                                 // the far side of the film is seen from inside
      float ndv = clamp(abs(facing), 0.0, 1.0), fres = pow(1.0 - ndv, 3.0);
      // thin-film colours: the film is thinner at the top (it drains) and swirls; the colour shifts with the angle
      vec3 q = vObj * 3.0 + vec3(uTime * 0.35, uTime * 0.21, -uTime * 0.27) + uPhase;
      float th = uThick - vObj.y * 0.25 + uSwirl * (wave(q) + 0.6 * wave(vObj * 6.0 - vec3(uTime * 0.5, 0.0, uTime * 0.4)));
      vec3 film = 0.5 + 0.5 * cos(6.2831 * (th * (2.8 - 1.2 * ndv) + vec3(0.0, 0.33, 0.67)));
      film = mix(vec3(dot(film, vec3(0.333))), film, 1.3);
      vec3 col = film * (uBody + uRim * fres);
      // two window highlights
      vec3 R = reflect(-V, N);
      col += uSpec * (pow(max(dot(R, normalize(vec3(-0.45, 0.75, 0.5))), 0.0), 90.0)
                    + 0.35 * pow(max(dot(R, normalize(vec3(0.6, -0.3, 0.7))), 0.0), 40.0));
      // the crystals' light glints on it in their colours, and so does the wisp
      for (int i = 0; i < MAX_CRYSTALS; i++) {
        if (i >= uCount) break;
        vec3 L = uCrysPos[i] - vWorld; float d2 = dot(L, L); L *= inversesqrt(d2);
        float k = uCrysLit[i] / (1.0 + d2 * 0.02);
        col += uCrysCol[i] * k * uCrys * (0.35 * fres + pow(max(dot(R, L), 0.0), 24.0)) * (0.6 + 0.4 * film);
      }
      vec3 W = uWispPos - vWorld; float w2 = dot(W, W);
      col += uWispCol * uWispLit / (1.0 + w2 * 0.02) * uCrys * (0.35 * fres + pow(max(dot(R, W * inversesqrt(w2)), 0.0), 24.0));
      float fog = exp(-length(cameraPosition - vWorld) / uFogDist);
      gl_FragColor = vec4(col * fog, uAlpha * (1.0 - uPop));
    }
  `;
  },
};
