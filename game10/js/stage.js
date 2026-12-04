// ============================================================================
// stage.js — the empty three.js stage: renderer, scene, camera and the resize logic. There are no three.js
// lights: the crystals light the cave through the shaders in glsl.js.
//
// Layout: #wrap is a 9:16 portrait box fitted into the window (css); in fullscreen on a portrait screen it
// is the whole screen. The camera takes its shape. Taller than 9:16, the vertical angle of view is widened
// so the horizontal one stays the same and nothing is cropped at the sides: the crystals are placed for the
// 9:16 view (crystals.js) and stay in view on any taller or wider one.
//
// The interface is drawn in --u units: one design pixel of a 720 x 1280 layout, set here on #wrap.
// ============================================================================

const Stage = {
  renderer: null, scene: null, camera: null,
  view: null, wrap: null,
  w: 1, h: 1, u: 1,

  init(view) {
    const C = CONFIG.CAMERA, fog = Util.rgb(CONFIG.ROCK.FOG);
    Stage.view = view;
    Stage.wrap = document.getElementById('wrap');

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setClearColor(Util.color(fog), 1);
    view.appendChild(renderer.domElement);
    Stage.renderer = renderer;

    Stage.scene = new THREE.Scene();
    Stage.camera = new THREE.PerspectiveCamera(C.FOV, C.BASE_ASPECT, C.NEAR, C.FAR);

    new ResizeObserver(Stage.resize).observe(Stage.wrap);
    Stage.resize();
  },

  // The vertical angle that keeps the horizontal angle of the 9:16 design on a view of this shape
  fovFor(aspect) {
    const C = CONFIG.CAMERA;
    if (aspect >= C.BASE_ASPECT) return C.FOV;
    return Math.min(C.FOV_MAX, 2 * Math.atan(Math.tan(C.FOV * Util.RAD / 2) * C.BASE_ASPECT / aspect) / Util.RAD);
  },

  resize() {
    const L = CONFIG.LAYOUT, R = CONFIG.RENDER;
    const w = Stage.wrap.clientWidth, h = Stage.wrap.clientHeight;
    if (!w || !h) return;
    Stage.w = w; Stage.h = h;

    Stage.u = Util.clamp(Math.min(w / L.BASE_W, h / L.BASE_H), L.U_MIN, L.U_MAX);
    Stage.wrap.style.setProperty('--u', Stage.u + 'px');

    const dpr = Math.min(window.devicePixelRatio || 1, R.MAX_DPR, Math.sqrt(R.MAX_PIXELS / (w * h)));
    Stage.renderer.setPixelRatio(dpr);
    Stage.renderer.setSize(w, h, false);

    const cam = Stage.camera;
    cam.aspect = w / h;
    cam.fov = Stage.fovFor(cam.aspect);
    cam.updateProjectionMatrix();
    // the point-sprite scale depends on the angle of view and the buffer height
    GLSL.U.uPointScale.value = Stage.renderer.domElement.height / (2 * Math.tan(cam.fov * Util.RAD / 2));
  },

  render() { Stage.renderer.render(Stage.scene, Stage.camera); },
};
