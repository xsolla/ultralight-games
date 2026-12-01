// ============================================================================
// constants.js — ALL balance and tuning for Aurora Canyon. No other file holds a gameplay number.
// Exceptions (kept next to the code that draws them): the shape of procedural models and the bodies of the
// GLSL shaders in glsl.js.
//
// Units: metres, seconds, radians unless a comment says degrees. Colours are sRGB hex strings; the custom
// shaders work directly in display space, so what is written here is what appears on screen.
// ============================================================================

const CONFIG = {
  DEBUG: { EXPOSE: true },                    // window.__dbg (main.js)

  SOUND_KEY: 'auroracanyon_sound',            // localStorage: sound button state
  RESULTS: { KEY: 'auroracanyon_results', KEPT: 3 },

  RENDER: {
    MAX_DPR: 2,                               // device pixel ratio cap
    MAX_PIXELS: 2560 * 1440,                  // total backing-store cap: a 4K screen renders below native
  },

  // The interface is laid out for 1280 x 720 and scaled by --u (one design pixel in CSS px)
  LAYOUT: { BASE_W: 1280, BASE_H: 720, U_MIN: 0.36, U_MAX: 2.6 },

  CAMERA: {
    FOV: 58,                                  // vertical, degrees, at BASE_ASPECT and wider
    BASE_ASPECT: 16 / 9, FOV_MAX: 84,         // narrower windows widen the vertical angle to keep the horizontal one
    NEAR: 0.5, FAR: 5000,
    BACK: 11.5,                               // metres behind the glider
    PITCH: 0.09,                              // looking slightly down
    SCREEN_X: 0.84, SCREEN_Y: 0.64,           // how far toward the screen edge the glider sits at full deflection
    DROP: 0.9,                                // the glider rides this far below the view axis
    LAG: 7,                                   // follow rate, 1/s
    ROLL: 0.15,                               // camera roll per radian of glider bank
    TURN_ROLL: 30,                            // camera roll from the canyon's curvature (radians per 1/m)
    ROLL_RATE: 4,
    BOOST_FOV: 10, FOV_RATE: 3.5,             // extra degrees while boosting
    SHAKE_DECAY: 4.5, SHAKE_FREQ: 31,
    // title screen: a slow drifting side view instead of the chase camera
    TITLE: { BACK: 11, SIDE: 9, UP: 3.6, SWAY: 0.3, LOOK_AHEAD: 34, LAG: 2.2 },
  },

  // Terrain is built in chunks along the canyon and recycled as the glider advances
  WORLD: {
    CHUNK_LEN: 80, ROWS: 16,                  // metres per chunk, quads along it
    AHEAD: 1280, BEHIND: 70,                  // built range around the glider
    X_FINE: 124, X_STEP: 4,                   // even 4 m columns across the canyon...
    X_FAR: [8, 12, 18, 26, 36, 48, 62],       // ...then widening steps out to the far peaks
    JITTER: 0.45,                             // vertex jitter as a fraction of the cell (hides the grid)
    WATER_HALF: 64,                           // half-width of the river sheet
    TREE_TRIES: 70, TREE_MAX: 40, TREE_SLOPE: 1.7,   // trees stand only on ledges
    TREE_SCALE: [0.8, 1.7],
    NOISE_LEN: 27,                            // strata wobble
  },

  // The canyon is straight for the rules. Turns are drawn by shearing everything sideways in the vertex
  // shader (bend.js): x += curve(s) - tangent at the glider. Three sine waves, phases random per run.
  BEND: {
    AMP: [86, 30, 8], LEN: [1350, 560, 240],
    SKY_TURN: 1.0,                            // how much the sky and sun swing with the canyon's heading
    LEAN: 9,                                  // glider roll into a turn (radians per 1/m of curvature)
  },

  CANYON: {
    WIDTH_START: 44, WIDTH_END: 33,           // floor half-width, early and late in a run
    WIDTH_NOISE: 6, WIDTH_LEN: 240, WIDTH_MIN: 24,
    PINCH: 9, PINCH_LEN: 700, PINCH_AT: 0.7,  // occasional narrows
    MEANDER: 15, MEANDER_LEN: 520, MEANDER_FROM: [150, 500],   // the floor wanders inside the flight range
    RIVER_FRAC: 0.5, RIVER_WOBBLE: 7, RIVER_DEPTH: 3.2, BANK_H: 1.5,
    WALL_RUN: 92,                             // horizontal run from the floor edge to the rim
    TERRACES: 4, RISER: 0.4, LEDGE_SLOPE: 0.16,
    WALL_WARP: 0.1, WARP_LEN: 52,             // ledge lines wobble
    RIM_H: 50, RIM_VAR: 13, RIM_LEN: 280,
    ROUGH: 2.2, ROUGH_LEN: 11,
    PLATEAU_VAR: 14, PLATEAU_LEN: 150,
    PEAK_H: 125, PEAK_LEN: 190, PEAK_FROM: [1.15, 2.4],        // far peaks, in wall-runs past the floor edge
    PROGRESS: 9000,                           // the canyon tightens as 1 - exp(-s / PROGRESS)
  },

  // The safe line. Rings and motes sit on it, obstacles keep clear of it, so a run is always flyable.
  // How far it swings and how sharply it weaves is per difficulty (DIFFICULTY.sway, weave, lenY, climb).
  GUIDE: {
    LEN_X: 260,                               // wavelength of its slow sideways drift
    MARGIN: 9,                                // stays this far from the walls
    Y: [5.5, 21],
    WEAVE_MIN: 0.55,                          // a slalom turn swings at least this share of the way out
  },

  FLIGHT: {
    X_RANGE: 56, Y_MIN: 2.6, Y_MAX: 28,       // the pointer maps onto this window
    SPRING: 6.2, MAX_V: 62,                   // critically damped chase of the pointer
    BANK: 0.034, BANK_MAX: 1.05, PITCH: 0.024, PITCH_MAX: 0.5, YAW: 0.007, LEAN_RATE: 9,
    RADIUS: 0.85,                             // body clearance for collisions
    WING: 2.1, WING_LIFT: 0.35,               // wing-tip probes: sideways offset, how much lower the ground may be
    KEY_RATE: 1.6,                            // keyboard: pointer units per second
    TOUCH_GAIN: 1.7,                          // touch: pointer units per screen half-width dragged
    BOB: 0.16, BOB_RATE: 1.7,
    SKIM_Y: 4.6,                              // below this over water the glider throws spray
  },

  // Tilt steering (tilt.js), switched on from the title screen: the phone is turned like a steering wheel
  // to go sideways and tipped away or toward the player to dive or climb. Angles in degrees.
  TILT: {
    KEY: 'auroracanyon_tilt',                 // localStorage: the switch
    RANGE_X: 26,                              // wheel turn for full sideways deflection (from level)
    RANGE_Y: 20,                              // tip for full climb or dive (from the angle held at the start of a run)
    DEAD: 1.5,                                // ignored around neutral, so a steady hand flies straight
    SMOOTH: 14,                               // 1/s: smoothing of the sensor
    INVERT_Y: false,                          // false: tipping the top away dives, like pushing a stick
  },

  DIFFICULTY: {
    ORDER: ['easy', 'normal', 'hard'], DEFAULT: 'normal',
    // v0..v1 cruise speed, ramp: metres to close 63% of the gap. ring: radius. clear: obstacle clearance from
    // the safe line. width: metres added to the floor half-width. spireGap: metres between spire rows, early..late.
    //
    // The line the rings sit on (track.js):
    //   ringGap  metres between rings, early..late in a run
    //   sway     share of the floor width the line uses, early..late
    //   weave    0..1: how much of the line is a slalom, one turn per ring on alternating sides, instead of a
    //            slow drift. With weave > 0 the two ringGap values must be equal: the turns sit on a fixed grid.
    //   lenY     wavelength of its rise and fall;  climb: 1 = gentle, above 1 pushes it to the top and bottom
    easy:   { label: 'Easy',   note: 'Three hull points, a wide canyon, a gentle pace.',
              hull: 3, v0: 40, v1: 75, ramp: 9000, ring: 6.2, clear: 13, width: 6,  spireGap: [220, 125], archGap: [1000, 640],
              ringGap: [150, 112], sway: [0.5, 0.92], weave: 0, lenY: 330, climb: 1 },
    normal: { label: 'Normal', note: 'Three hull points. The rings weave from side to side.',
              hull: 3, v0: 44, v1: 80, ramp: 8000, ring: 5.4, clear: 11, width: 0,  spireGap: [175, 92],  archGap: [880, 520],
              ringGap: [128, 128], sway: [0.62, 0.95], weave: 0.55, lenY: 250, climb: 1.5 },
    hard:   { label: 'Hard',   note: 'Three hull points, narrow walls, smaller rings, a tight slalom at real speed.',
              hull: 3, v0: 48, v1: 90, ramp: 7000, ring: 4.7, clear: 9,  width: -4, spireGap: [140, 72],  archGap: [760, 430],
              ringGap: [118, 118], sway: [0.85, 0.95], weave: 1, lenY: 180, climb: 2.2 },
  },

  HULL: {
    INVULN: 1.8,                              // seconds of ghosting after hitting rock (a ring missed meanwhile is forgiven)
    MISS_INVULN: 0.8,                         // ...and after a missed ring: shorter than the gap between rings, so every miss counts
    RECOVER: 0.75,                            // seconds the glider is pulled back to the safe line
    SLOW: 0.72, SLOW_TIME: 1.3,               // speed dip after a hit
    CRASH_TIME: 1.7,                          // the fall before the results appear
  },

  BOOST: {
    SPEED: 1.5,                               // speed multiplier at full boost
    RATE: 2.6,                                // how fast it kicks in and out, 1/s
    DRAIN: 0.21,                              // energy per second
    START_AT: 1,                              // the gauge must be this full to switch the boost on: completely
    START: 0.4,                               // energy at the start of a run
    MOTE: 0.04 / 3, RING: 0.08 / 3,           // energy from a mote, from a ring
    MOTE_BOOSTING: 0, RING_BOOSTING: 0,       // ...and while the boost is burning: nothing, so a boost always runs out
    SCORE: 2,                                 // every point is doubled while boosting
  },

  SCORE: {
    METRE: 1,
    RING: 100, PERFECT: 50, PERFECT_FRAC: 0.36,   // inside this share of the radius counts as perfect
    MOTE: 10, NEAR: 50, STAGE: 500, REPAIR: 150,
    STREAK_STEP: 3,                           // rings in a row per multiplier level
    MULT_MAX: 5,
  },

  RINGS: {
    FIRST: 150, JITTER: 18,                   // where the first ring is; each ring is shifted by up to JITTER (spacing: DIFFICULTY.ringGap)
    GRACE: 1.0,                               // a ring still counts this far outside its rim (a wing went through)
    TUBE: 0.24, SEGMENTS: 64,
    COLOR: '#ffd66b', NEXT: '#fff6d0', MISS: '#ff6b5c',
    HALO: 2.5,                                // halo quad size in ring radii
    PULSE: 0.05, PULSE_RATE: 3.2, SPIN: 0.5,
    POP_TIME: 0.42, POP_SCALE: 1.9,
    BURST: 34,
  },

  MOTES: {
    GAP: 11, EDGE: 20,                        // spacing, and the gap left before and after a ring
    WAVE: 1.1, WAVE_LEN: 46,                  // the line of motes weaves a little
    SIZE: 1.5, COLOR: '#9dfff0',
    MAGNET: 6.5, MAGNET_FROM: 30, PULL: 9,    // motes fly to the glider when it passes close
    COLLECT: 2.3,
    MAX: 260,
  },

  SPIRES: {
    FIRST: 430,
    R: [2.4, 5.2],
    TALL: [36, 62], SHORT: [8, 16], SHORT_CHANCE: 0.3,
    ROW: [1, 3],                              // spires per row, early..late
    SPREAD: 20,                               // a row is scattered this far along the canyon
    NEAR: 4.6,                                // passing this close without touching is a near miss
    VARIANTS: 6, SINK: 5,
    ARCH_KEEPOUT: 26,
  },

  ARCHES: {
    FIRST: 950,
    HIGH_CLEAR: 7.8, LOW_CLEAR: 6.2,          // gap between the safe line and the rock
    HIGH_MIN: 15, LOW_MAX: 11.5,
    THICK: [5, 7.5], DEPTH: [5, 8], SAG: 6, BULGE: 3, LOW_THICK: 4.5, SPLIT_Y: 14,
    EMBED: 30, SEGMENTS: 12,
  },

  REPAIR: { GAP: 850, SIDE: 7, RADIUS: 3.6, COLOR: '#69ffa0' },

  // A run is a chain of stages; each has its own palette, weather and music track
  STAGE: {
    LENGTH: 2400,
    FADE: 6,                                  // seconds to cross-fade the world between two themes
    INTRO: 1.1,                               // seconds of easing up to speed at the start of a run
  },

  // Title-screen autopilot
  ATTRACT: { SPEED: 30, LOOK: 0.3 },          // LOOK: seconds ahead on the safe line the autopilot aims (it cancels the flight lag)

  // --------------------------------------------------------------------------------------------------
  // THEMES. Every value is cross-faded, so a theme change repaints the world that is already built.
  //   sky*: zenith, band above the horizon, horizon. sunAz/sunEl: degrees, 0 = straight ahead.
  //   fog: metres at which the haze reaches 63%.  topSpread: how far "top" colour (grass, snow) creeps
  //   onto slopes.  amb*/sunLight light the terrain; hemi*/dir* light the glider (real three.js lights).
  // --------------------------------------------------------------------------------------------------
  THEMES: {
    ORDER: ['sunrise', 'midday', 'rain', 'night', 'winter'],
    TITLE: 'night',
    AUR_A: '#3dffa8', AUR_B: '#a45cff',       // aurora: lower edge, upper veil
    STREAK_AURORA: 0.85,                      // a full streak summons this much aurora in any theme

    sunrise: {
      name: 'Sunrise Gorge', accent: '#ffb35c',
      skyTop: '#24407e', skyMid: '#d9836a', skyHor: '#ffd89a',
      sunAz: 8, sunEl: 6.5, sunRad: 2.4, sunCol: '#fff2cc', glowCol: '#ff9648', glow: 1.0,
      stars: 0, aurora: 0, cloud: 0.42, cloudCol: '#ffdcae', cloudShade: '#b56a80',
      fog: 600,
      rockA: '#b0503a', rockB: '#d98656', rockC: '#7d3b3c', topLow: '#b99a4e', topHigh: '#d8bc72', shore: '#d9b384', topSpread: 0.15,
      ambSky: '#8388c0', ambGround: '#94614d', sunLight: '#ffb47c', sunPower: 1.1, aoMin: 0.6,
      waterDeep: '#1b4466', waterShallow: '#3f9f9a', foam: '#ffeedd', ripple: 0.45,
      leafA: '#55743a', leafB: '#8c8a3c', trunk: '#5b3b2c', trees: 0.7,
      hemiSky: '#aab0e6', hemiGround: '#b0705a', hemi: 1.6, dirCol: '#ffc490', dir: 2.2,
      snow: 0, rain: 0, dust: 0.35,
    },
    midday: {
      name: 'Sunlit Mesa', accent: '#ffd66b',
      skyTop: '#1c6bd2', skyMid: '#5aaaf0', skyHor: '#d3ecfc',
      sunAz: 28, sunEl: 50, sunRad: 1.8, sunCol: '#ffffff', glowCol: '#fff1c2', glow: 0.55,
      stars: 0, aurora: 0, cloud: 0.5, cloudCol: '#ffffff', cloudShade: '#a6c0e4',
      fog: 760,
      rockA: '#c4603a', rockB: '#e29a62', rockC: '#efd0a2', topLow: '#93aa55', topHigh: '#bfb468', shore: '#efd8a6', topSpread: 0.1,
      ambSky: '#86a8d6', ambGround: '#b98660', sunLight: '#fff0d8', sunPower: 0.95, aoMin: 0.66,
      waterDeep: '#0e6386', waterShallow: '#33c4bd', foam: '#ffffff', ripple: 0.4,
      leafA: '#4c873b', leafB: '#7ba646', trunk: '#6a4a34', trees: 0.45,
      hemiSky: '#cfe4ff', hemiGround: '#c9966a', hemi: 1.9, dirCol: '#fff4e0', dir: 2.4,
      snow: 0, rain: 0, dust: 0.15,
    },
    rain: {
      name: 'Storm Pass', accent: '#9fc4e8',
      skyTop: '#1b2331', skyMid: '#37475a', skyHor: '#77848f',
      sunAz: -22, sunEl: 8, sunRad: 2.0, sunCol: '#ffd8a0', glowCol: '#b9805a', glow: 0.45,
      stars: 0, aurora: 0, cloud: 0.97, cloudCol: '#56626f', cloudShade: '#28303b',
      fog: 400,
      rockA: '#4b505d', rockB: '#696873', rockC: '#383440', topLow: '#3d5846', topHigh: '#526d58', shore: '#5b5957', topSpread: 0.3,
      ambSky: '#70829a', ambGround: '#3b3c44', sunLight: '#bba88e', sunPower: 0.5, aoMin: 0.6,
      waterDeep: '#152430', waterShallow: '#2e5460', foam: '#c6d4da', ripple: 0.85,
      leafA: '#2e5a3c', leafB: '#3f6c4b', trunk: '#3a302a', trees: 0.8,
      hemiSky: '#8d9db3', hemiGround: '#4a4a52', hemi: 1.5, dirCol: '#d8c8b0', dir: 0.9,
      snow: 0, rain: 1, dust: 0,
    },
    night: {
      name: 'Aurora Night', accent: '#5ff5c8',
      skyTop: '#040919', skyMid: '#0a1a36', skyHor: '#163457',
      sunAz: -34, sunEl: 36, sunRad: 1.5, sunCol: '#e3ecff', glowCol: '#5c7fc4', glow: 0.45,
      stars: 1, aurora: 1, cloud: 0, cloudCol: '#1c2a48', cloudShade: '#0a1224',
      fog: 600,
      rockA: '#2a3d6b', rockB: '#3b5590', rockC: '#1e2c50', topLow: '#256060', topHigh: '#337a78', shore: '#33486c', topSpread: 0.2,
      ambSky: '#4f7fb4', ambGround: '#16223d', sunLight: '#8ba5e0', sunPower: 0.8, aoMin: 0.5,
      waterDeep: '#050d1b', waterShallow: '#0f3b4b', foam: '#9cd4de', ripple: 0.4,
      leafA: '#164646', leafB: '#1f5c58', trunk: '#141a2a', trees: 0.7,
      hemiSky: '#5f8fd0', hemiGround: '#16303a', hemi: 1.5, dirCol: '#a9c0ff', dir: 1.5,
      snow: 0, rain: 0, dust: 0.2,
    },
    winter: {
      name: 'Frozen Reach', accent: '#bfe4ff',
      skyTop: '#5a82c8', skyMid: '#a6c4ee', skyHor: '#f6e4ee',
      sunAz: 18, sunEl: 11, sunRad: 2.2, sunCol: '#fff7ec', glowCol: '#ffc4d4', glow: 0.8,
      stars: 0, aurora: 0, cloud: 0.45, cloudCol: '#ffffff', cloudShade: '#b6c2e2',
      fog: 520,
      rockA: '#6d7d9b', rockB: '#93a3be', rockC: '#4e5c7a', topLow: '#eef3fa', topHigh: '#ffffff', shore: '#dce7f4', topSpread: 0.8,
      ambSky: '#a3bbe6', ambGround: '#8891ae', sunLight: '#ffe2d0', sunPower: 0.7, aoMin: 0.7,
      waterDeep: '#174a72', waterShallow: '#6cc0d4', foam: '#ffffff', ripple: 0.35,
      leafA: '#2f5b50', leafB: '#cfe0ea', trunk: '#4a4038', trees: 0.75,
      hemiSky: '#dfeaff', hemiGround: '#9aa6c4', hemi: 1.9, dirCol: '#ffe8da', dir: 1.8,
      snow: 1, rain: 0, dust: 0,
    },
  },

  WEATHER: {
    FLAKES: 700, FLAKE_BOX: [70, 46, 170],    // half-width, height, depth of the box of flakes around the camera
    SNOW: { SIZE: 0.42, FALL: 3.2, DRIFT: 2.2, COLOR: '#ffffff', ALPHA: 0.9 },
    DUST: { SIZE: 0.3, FALL: 0.25, DRIFT: 0.8, COLOR: '#fff0cc', ALPHA: 0.5 },
    STREAKS: 360, STREAK_BOX: [46, 40, 150],
    RAIN: { FALL: 30, SLANT: 5, LEN: 0.055, COLOR: '#bcd2e6', ALPHA: 0.42 },    // LEN: seconds of travel drawn
    WIND: { LEN: 0.085, COLOR: '#ffffff', ALPHA: 0.5 },                        // speed lines while boosting
  },

  GLIDER: {
    BODY: '#eef4ff', WING: '#dcecf2', CANOPY: '#16314f', GLOW: '#5ff5e1', BOOST_GLOW: '#ffd66b',
    ENGINE: [1.3, 3.4],                       // engine glow size: cruising, boosting
    TIP: 0.9,
    SHADOW: { SIZE: 6.5, ALPHA: 0.42, FADE: 34 },
    BLINK: 14,                                // ghosting flicker after a hit, Hz
  },

  TRAIL: {
    POINTS: 40, STEP: 0.3,                    // stored samples, metres of travel between them
    LENGTH: [4.5, 8],                         // metres of ribbon behind each wing tip: cruising, boosting (it must end before the camera)
    WIDTH: 0.2, ALPHA: 0.5, BOOST_ALPHA: 1.0,
    TIP: [2.95, 0.36, 1.25],                  // wing tip in the glider's local space
  },

  FX: {
    MAX: 700,
    CARRY: 0.86,                              // bursts keep this share of the glider's speed, so they stay in view
    SPRAY_RATE: 70,                           // spray particles per second while skimming
    HIT_SHAKE: 1.0, MISS_SHAKE: 0.6, CRASH_SHAKE: 1.8,
  },

  MUSIC: {
    DIR: 'assets/bgm/',
    MENU: 'bgm_title.mp3',
    THEMES: {
      sunrise: 'bgm_sunrise.mp3',
      midday:  'bgm_midday.mp3',
      rain:    'bgm_rain.mp3',
      night:   'bgm_night.mp3',
      winter:  'bgm_winter.mp3',
    },
    VOLUME: 0.5, FADE: 1.6,
  },

  SFX: {
    DIR: 'assets/sfx/',
    VOLUME: 0.7,
    POOL: 3,
    SOUNDS: {
      uiClick:     { files: ['ui_click.mp3'], vol: 0.8 },
      uiHover:     { files: ['ui_hover.mp3'], vol: 0.45, gap: 0.05 },
      runStart:    { files: ['run_start.mp3'], vol: 0.8 },
      ringPass:    { files: ['ring_pass_v1.mp3', 'ring_pass_v2.mp3', 'ring_pass_v3.mp3'], vol: 0.8 },
      ringPerfect: { files: ['ring_perfect.mp3'], vol: 0.85 },
      ringMiss:    { files: ['ring_miss.mp3'], vol: 0.55 },
      mote:        { files: ['mote_pickup.mp3'], vol: 0.3, gap: 0.07 },
      streakUp:    { files: ['streak_up.mp3'], vol: 0.8 },
      streakLost:  { files: ['streak_lost.mp3'], vol: 0.7 },
      boostStart:  { files: ['boost_start.mp3'], vol: 0.75, gap: 0.3 },
      boostEnd:    { files: ['boost_end.mp3'], vol: 0.55, gap: 0.3 },
      wallHit:     { files: ['wall_hit_v1.mp3', 'wall_hit_v2.mp3', 'wall_hit_v3.mp3'], vol: 1 },
      rockHit:     { files: ['rock_hit.mp3'], vol: 1 },
      crash:       { files: ['crash.mp3'], vol: 1 },
      repair:      { files: ['repair_pickup.mp3'], vol: 0.8 },
      nearMiss:    { files: ['near_miss.mp3'], vol: 0.6, gap: 0.35 },
      stageEnter:  { files: ['stage_enter.mp3'], vol: 0.75 },
      newRecord:   { files: ['new_record.mp3'], vol: 0.9 },
      runOver:     { files: ['run_over.mp3'], vol: 0.8 },
    },
  },

  UI: {
    SCORE_ROLL: 9,                            // how fast the score counter catches up, 1/s
    HINT_TIME: 7,                             // seconds the controls hint stays up at the start of a run
    BANNER_TIME: 3.2,
    POPS: 7,                                  // floating labels alive at once
  },
};
