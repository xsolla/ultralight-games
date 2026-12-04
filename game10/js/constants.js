// ============================================================================
// constants.js — ALL balance and tuning for Crystalline Choir. No other file holds a gameplay number.
// Exceptions (kept next to the code that draws them): the proportions of the crystal shapes in crystals.js
// and the bodies of the GLSL shaders in glsl.js.
//
// Units: metres, seconds, radians unless a comment says degrees. Colours are sRGB hex strings; the custom
// shaders work directly in display space, so what is written here is what appears on screen.
//
// The cave lies along -z. The camera stands in a narrow entrance (z > 4) and looks into a wide hall
// (z = 4 .. -19). The hall ends in a back wall (z = -19 .. -23.5) with the passage to the next cave in it,
// sealed by the plug.
// ============================================================================

const CONFIG = {
  DEBUG: { EXPOSE: true },                    // window.__dbg (main.js)

  SOUND_KEY: 'crystallinechoir_sound',        // localStorage: sound button state
  RESULTS: { KEY: 'crystallinechoir_results' },

  RENDER: {
    MAX_DPR: 2,                               // device pixel ratio cap
    MAX_PIXELS: 1440 * 2560,                  // total backing-store cap
  },

  // The interface is laid out for a 720 x 1280 portrait screen and scaled by --u (one design pixel in CSS px)
  LAYOUT: { BASE_W: 720, BASE_H: 1280, U_MIN: 0.3, U_MAX: 2.4 },

  CAMERA: {
    FOV: 74,                                  // vertical, degrees, at BASE_ASPECT and wider
    BASE_ASPECT: 9 / 16, FOV_MAX: 106,        // a taller screen widens the vertical angle to keep the horizontal one
    NEAR: 0.2, FAR: 200,
    POS: [0, 5.6, 10], LOOK: [0, 2.9, -21],   // the rest pose: high in the entrance, looking across the floor at the back wall
    SWAY: [0.2, 0.12], SWAY_RATE: [0.21, 0.17],    // slow idle drift: metres, 1/s
    PARALLAX: [0.6, 0.3], PARALLAX_RATE: 2.5,      // the mouse shifts the camera: metres at the edge of the view, 1/s
    SETTLE: 5,                                // 1/s: how fast it comes back to rest after the finale let go of it
  },

  // marks: which notes are marked on the strip, at their place and in their crystal's colour.
  //   'first'   the melody's first note from the start, every other note once the player has sung it
  //   'earned'  every note once the player has sung it
  //   'none'    never: by ear alone
  // A mark, once there, stays for the rest of the cave, also after a mistake.
  // notes: the player's lives for the whole run, shown as notes along the top. Every lost melody costs one;
  // with none left the run is over.
  // bubble: the bonus bubble (BUBBLE): the share of caves that have one, and the range its number is drawn
  // from, evenly, ends included.
  DIFFICULTY: {
    ORDER: ['easy', 'normal', 'hard'], DEFAULT: 'normal',
    easy:   { label: 'Easy',   note: 'Four crystals. The first note is marked, the rest as you find them.', crystals: 4, marks: 'first',  notes: 7, bubble: { chance: 0.5,  count: [1, 3] } },
    normal: { label: 'Normal', note: 'Five crystals. Notes are marked as you find them.',                   crystals: 5, marks: 'earned', notes: 7, bubble: { chance: 0.4,  count: [2, 3] } },
    hard:   { label: 'Hard',   note: 'Six crystals and no marks: by ear alone.',                            crystals: 6, marks: 'none',   notes: 7, bubble: { chance: 0.35, count: [2, 4] } },
  },

  // Singing the melody back (game.js)
  RULES: {
    // The two times get shorter from cave to cave: FIRST in cave 1, STEP less in each next one, never under LAST
    HOLD:    { FIRST: 1.0, STEP: 0.04, LAST: 0.6 },    // seconds a note has to be held before its crystal stays lit
    TRANSIT: { FIRST: 1.0, STEP: 0.04, LAST: 0.6 },    // seconds allowed from leaving a note to reaching the next one
    TOLERANCE: 0.5,                           // semitones either side of a note that still count as that note
    SLACK: 0.12,                              // semitones more before a note being held counts as left (no flicker at its edge)
    SETTLE: 0.4,                              // seconds on some other crystal's note that make it a wrong note
    LOCK_RING: 0.5, LOCK_LEVEL: 0.7,          // the crystal answers when its note is done: seconds, loudness
    WIN_STEP: 0.1, WIN_RING: 1.6, WIN_LEVEL: 0.75,     // the whole choir answers: seconds between its notes, their length, loudness
  },

  // The opening of a cave (Game.finale). Times in seconds, in the order things happen.
  FINALE: {
    FLARE: 0.9,                               // every crystal shines at its brightest
    SHATTER_GAP: 0.12,                        // then they shatter one after another, in the melody's order, this far apart
    HOVER: 0.45,                              // the lights left in their places hang for a moment
    VOLLEY_GAP: 0.2, FLY: 0.75,               // they leave for the wall this far apart; each takes FLY to get there
    ARC: 0.22,                                // how high their path bows, as a share of its length
    SPREAD: 0.5,                              // they strike within this share of the wall's width around its middle
    CRACK: 0.25,                              // the cracked wall holds for a breath
    BREAK: 0.6,                               // it bursts; the way stands open before the camera moves
    WISP_AT: [0.8, 3.5],                      // the light that gathers there hangs this far above and in front of the passage
    FLIGHT: 2.1,                              // the camera flies through the hall and into the passage
    FLY_Y: 0.8, DEPTH: 4.5,                   // where it ends: this far above the middle of the passage, this far into it
    FADE_AT: 0.72,                            // the picture goes dark over the last part of the flight, from this share on
    DARK: 0.25,                               // black, while the next cave is made
    ARRIVE: 1.5, ARRIVE_FROM: [-0.5, 3.6],    // the camera drifts to its place from this far below and behind it
    WISP_IN: [0, 5.2, 7], WISP_OUT: [0, 8.5, -9],     // the light that came along flies into the new hall and goes out
    SHAKE: { shatter: 0.25, hit: 0.5, wall: 1.3 },
    SHARDS: { THROW: 1.5, SPIN: 9, LIFE: 1.5, GRAVITY: 9 },         // pieces of a crystal: throw in its lengths, radians/s, seconds, m/s2
    RUBBLE: { THROW: 9, SPIN: 5, LIFE: 1.9, GRAVITY: 14, FROM: 5 }, // pieces of the wall: metres; FROM: thrown from this far behind it
    CRACK_COLOR: '#fff1d0',                   // the wall's edges glow as it cracks, tinted by the lights that hit it
  },

  // A light where a crystal stood
  ORB: { SIZE: 3.4, CORE: 0.9, ALPHA: 0.9, LIGHT: 1.6, WEB: 1.4, PULSE: 0.12, PULSE_RATE: 9, RATE: 9 },
  // The light that leads through the passage: all of them together
  WISP: { SIZE: 5, CORE: 1.3, COLOR: '#fff3dc', LIGHT: 2.4, TRAIL: 2 },

  // The bubble (bubble.js): a bonus note sealed in a soap bubble. It may appear in any cave of a run with a
  // number in it; every time the cave plays its melody the number drops by one, and at 0 the bubble pops and
  // the note is lost. If it is still there when the crystals shatter, it pops in the finale and its note
  // flies to the notes along the top (never past DIFFICULTY.notes).
  // How often a cave has one and the number it starts with depend on the difficulty (DIFFICULTY.bubble).
  BUBBLE: {
    FROM_CAVE: 3,                             // no bubble in the caves of a run before this one
    RADIUS: 1.5,                              // metres
    // where it drifts, as the design camera sees it: across the view (-1..1), up the view (-1..1, clear of
    // the strip and the buttons' corner), and metres from the camera
    SCREEN_X: 0.55, SCREEN_Y: [-0.3, 0.5], DEPTH: [13, 24],
    FLOOR: 2.6,                               // never lower than this (m), also when drawn to a crystal on the floor
    WANDER: 0.07, WANDER_SEED: 0x5b0b,        // how fast its drifting aim moves (cycles per second)
    PULL: 0.55, DRAG: 1.1, SPEED: 1.3,        // follows its aim: spring 1/s2, drag 1/s, top speed m/s (slow)
    // drawn to a lit crystal: it comes to rest STANDOFF metres in front of it, toward the viewer, faster
    ATTRACT: { PULL: 1.6, SPEED: 3.2, STANDOFF: 2.4, MIN: 0.25 },     // MIN: glow from which a crystal draws it
    FLOAT: { RATE: 0.22, HEIGHT: 0.18 },      // it rises and sinks gently in the air: cycles per second, metres either way
    WOBBLE: 0.035, KICK: 0.16, KICK_DECAY: 3,               // the film's jelly wobble: share of radius; a tap of the count adds KICK
    LOOK: { RIM: 1.5, BODY: 0.12, SPEC: 1.3, CRYSTAL: 1.6, THICK: 0.9, SWIRL: 0.18, ALPHA: 0.85 },
    // the number and, beside it, the note it holds (the same glyph and gold as the notes along the top).
    // SIZE: the picture's height in radii; PULSE: a tap swells it this much
    DIGIT: { SIZE: 1.15, COLOR: '#ffffff', GLOW: '#bfe4ff', PULSE: 0.45, NOTE: '#ffe9a8', NOTE_GLOW: '#ffd66b' },
    APPEAR: 0.9,                              // seconds to blow up when the cave appears
    POP: 0.14,                                // seconds the film takes to burst
    POP_HUES: 6,                              // sparks of this many colours fly from the pop
    NOTE_FLY: 1.1, NOTE_ARC: 0.22,            // the freed note flies to the notes along the top: seconds, bow (share of screen height)
  },

  // Sparks (fx.js): [from, to] ranges. SPEED m/s, LIFE s, SIZE m across, GRAVITY m/s2, DRAG 1/s, WHITE: share that is white
  FX: {
    MAX: 900,
    SHAKE: 0.35, SHAKE_DECAY: 3.2,            // camera shake: metres at strength 1; how fast it dies, 1/s
    shatter: { COUNT: 46, SPEED: [2, 12], LIFE: [0.5, 1.3], SIZE: [0.22, 0.6], GRAVITY: -6, DRAG: 1.6, WHITE: 0.35 },
    hit:     { COUNT: 60, SPEED: [3, 16], LIFE: [0.4, 1.1], SIZE: [0.25, 0.7], GRAVITY: -9, DRAG: 1.4, WHITE: 0.5 },
    wall:    { COUNT: 220, SPEED: [4, 22], LIFE: [0.7, 1.9], SIZE: [0.3, 0.9], GRAVITY: -8, DRAG: 1.1, WHITE: 0.7 },
    pop:     { COUNT: 10, SPEED: [1.5, 6], LIFE: [0.3, 0.8], SIZE: [0.12, 0.32], GRAVITY: -3, DRAG: 2.6, WHITE: 0.3 },
    trail:   { COUNT: 1, SPEED: [0, 1.2], LIFE: [0.25, 0.6], SIZE: [0.2, 0.45], GRAVITY: 0, DRAG: 2, WHITE: 0.2 },
  },

  UI: {
    SAY_TIME: 2.6,                            // seconds a message stays in place of the hint
    HINT_CAVES: 2,                            // the hint is shown until this many caves are opened; then the ? button brings it back
    OVER_DELAY: 1.5,                          // seconds of dark between the last note lost and the end-of-run card
  },

  // The music of a cave (melody.js). Pitches are MIDI note numbers: 60 is middle C, 69 is 440 Hz, one unit is
  // a semitone; fractions are allowed.
  MELODY: {
    NOTE: 0.75, GAP: 0.15,                    // the cave shows its melody: each crystal sounds for NOTE seconds, GAP seconds apart
    RANGE: 16,                                // semitones from the left end of the strip to the right end
    LOW: [63.5, 67.5],                        // pitch of the strip's left end, drawn anew for every cave (about 320 to 400 Hz)
    EDGE: 1.5,                                // no crystal sings this close to either end of the strip
    MIN_GAP: 2,                               // semitones between any two crystals of a cave: closer ones cannot be told apart by hand
    TONIC_ROOM: 5,                            // the key note sits within this many semitones of the low end, so melodies have room above it
    PICKS: 60,                                // candidates tried for the set of notes, and again for their order
    SPREAD_NOISE: 4,                          // wide sets of notes win; this much randomness keeps caves different
    // Scales, as semitones above the key note. All are five-note scales with no harsh neighbours, so any
    // of their notes sound well together and in any order. weight: how often each is drawn.
    MODES: {
      major:     { steps: [0, 2, 4, 7, 9],  weight: 3 },
      minor:     { steps: [0, 3, 5, 7, 10], weight: 3 },
      suspended: { steps: [0, 2, 5, 7, 10], weight: 2 },
      hirajoshi: { steps: [0, 2, 3, 7, 8],  weight: 1 },
    },
    // What makes one order of the notes a better melody than another
    ORDER: {
      STEP: 5, STEP_GAIN: 1,                  // a move of up to STEP semitones is good
      LEAP: 9, LEAP_COST: 2,                  // a jump of more than LEAP is not
      RUN_COST: 3,                            // nor is a plain run straight up or straight down
      END_TONIC: 2, END_FIFTH: 1.2,           // ending on the key note, or a fifth above it, sounds finished
      NOISE: 2.5,                             // randomness on top, so not every melody is the single best one
    },
  },

  // Title screen: the cave plays its melody by itself, FIRST seconds in and then every EVERY seconds, at
  // VOLUME of its usual loudness
  ATTRACT: { FIRST: 2.2, EVERY: 9, VOLUME: 0.5 },

  // The interface's two sounds (sfx.js): files copied from ../game9, played with plain <audio>.
  // vol: its own loudness; gap: seconds within which it will not sound again.
  SFX: {
    DIR: 'assets/sfx/',
    VOLUME: 0.6,
    POOL: 3,                                  // copies of a file that may sound at once
    SOUNDS: {
      uiClick: { file: 'ui_click.mp3', vol: 0.8 },
      uiHover: { file: 'ui_hover.mp3', vol: 0.45, gap: 0.05 },
    },
  },

  // The synthesiser (synth.js). Everything else that sounds is made with the Web Audio API.
  SYNTH: {
    VOLUME: 0.8,
    // The cave's echo: seconds of tail, how fast it dies (seconds to fall to 37%), delay before it starts,
    // its loudness, how bright it is at its start and at its end (0..1), and a few early echoes [ms, loudness]
    REVERB: { LENGTH: 4, DECAY: 0.62, PRE: 0.028, WET: 0.5, BRIGHT: [0.55, 0.06], EARLY: [[11, 0.5], [19, 0.36], [31, 0.28], [47, 0.2]] },
  },

  // The voice of a crystal: struck glass that goes on singing
  VOICE: {
    VOLUME: 0.17, REVERB: 0.75,               // loudness, and how much of it goes into the cave's echo
    STRIKE: 0.006,                            // seconds for the strike to reach full loudness
    // the strike: [frequency as a multiple of the note, loudness, seconds to fall to 37%]. The multiples are
    // those of a wine glass, which is why it sounds like glass and not like a string
    PARTIALS: [[1, 1, 0.9], [2.32, 0.34, 0.42], [4.25, 0.17, 0.22], [6.63, 0.08, 0.12], [9.38, 0.04, 0.07]],
    SING: 0.55, SWELL: 0.14,                  // the song: the pure note swelling after the strike, held while the crystal shines
    DETUNE: 5,                                // cents: it is sung by two voices this far either side of the note, which beat slowly
    RELEASE: 0.5,                             // seconds for the song to fall to 37% once the crystal goes dark
  },

  // The player's voice: a theremin. One steady tone whose pitch follows the finger.
  THEREMIN: {
    VOLUME: 0.2, REVERB: 0.5,
    HARMONICS: [1, 0.3, 0.1, 0.05, 0.02],     // loudness of the note and its overtones: nearly pure, a little warm
    LOWPASS: 2600,                            // Hz: everything above is softened
    ATTACK: 0.025, RELEASE: 0.07,             // seconds to reach 63% when pressed, to fall to 37% when let go
    GLIDE: 0.018,                             // seconds: smooths the pitch between two readings of the finger
    VIBRATO_RATE: 5.3, VIBRATO_CENTS: 9, VIBRATO_DELAY: 0.35,     // a slow waver that comes in once a note is held
  },

  // Playing with the voice (mic.js): the microphone in place of the strip. The rules (RULES) are the same.
  MIC: {
    KEY: 'crystallinechoir_voice',            // localStorage: the title screen's switch
    // What the browser is asked for. Echo cancelling keeps the game's own sound, coming back from the
    // speaker, out of what is heard. Noise suppression and automatic gain are made for speech and wear a
    // held note down. A browser may ignore any of the three.
    ASK: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
    FFT: 2048, WINDOW: 1024,                  // samples read each frame; how many of them are compared with themselves shifted
    HZ: [70, 1100],                           // a voice is looked for between these pitches
    BAND: [60, 2000],                         // Hz let through to the listening: below is rumble, above only overtones
    LEVEL: 0.008, KEEP: 0.5,                  // loudness (rms, 0..1) from which a sound may be a voice; one already heard may fall to this share of it
    LOUD: 0.12, METER: 14,                    // the title screen's switch: loudness at which its ring is full; how fast it follows (1/s)
    CLEAR: 0.15,                              // a sound disagreeing with itself less than this, one period on, has that pitch
    LOOSE: 0.35, NEAR: 0.04,                  // failing that: its best agreement still counts under LOOSE; the first dip within NEAR of the deepest wins
    ONSET: 0.06,                              // seconds a pitch has to last before it is a voice
    GRACE: 0.2,                               // seconds a voice may drop out and still count as held: this is the finger not letting go
    SMOOTH: 20,                               // 1/s: how fast the pitch shown follows the pitch heard (lower is steadier and later)
    AFTER_MELODY: 0.3,                        // the cave has played its melody: seconds more that the microphone is not heard
  },

  // Sounds that are not notes (synth.js)
  CUES: {
    // a mistake: the notes of the crystals that were lit sag by FALL cents over TIME seconds and die
    DARK: { VOLUME: 0.3, REVERB: 0.6, TIME: 0.7, FALL: 500 },
    // the last note is lost: every crystal's note sags, lower and longer
    OVER: { VOLUME: 0.4, REVERB: 0.8, TIME: 1.6, FALL: 1200 },
    REVERB: 0.7,                              // how much of the sounds below goes into the cave's echo
    // a crystal shatters: a hiss of high noise and a scatter of tiny high notes
    SHATTER: { NOISE: 0.16, TIME: 0.3, TINKLES: 8, TINKLE: 0.07, SPREAD: 0.12 },
    // a light strikes the wall, and the wall bursts: a low thump falling from FROM to TO Hz, and a rumble of low noise
    HIT:  { THUMP: 0.5, FROM: 160, TO: 55, TIME: 0.35, RUMBLE: 0.22 },
    WALL: { THUMP: 0.8, FROM: 140, TO: 40, TIME: 0.9, RUMBLE: 0.42 },
    // the bubble pops: a soft click of noise and a quick falling blip; the freed note arrives: a high ring
    POP: { NOISE: 0.12, BLIP: 0.18, FROM: 1900, TO: 650, TIME: 0.06, RING: 0.55, UP: 24 },   // UP: the ring's pitch, semitones above the cave's key note
    WHOOSH: 0.45,                           // the flight: rushing air (most of the noise is filtered away, so the number is large)
  },

  CAVE: {
    Z: [14, -30],                             // the walls are built from behind the camera to past the plug
    RINGS: 56, SEGMENTS: 40,                  // quads along and around
    JITTER: 0.42,                             // vertex jitter as a fraction of the cell (hides the grid)
    // Three cross-sections, each an ellipse (half-width, half-height, height of its centre), blended along z.
    // In the hall the ellipse dips below the floor, which cuts it into a flat floor about 20 m wide.
    HALL:  { HALF_W: 13.5, HALF_H: 10.5, CY: 6.5, MID_Z: -9,
             TAPER: 0.7, TAPER_Z: [-5, -19] },        // toward the back wall the hall narrows to this share of its width
    ENTRY: { HALF_W: 3.2, HALF_H: 4.0, CY: 4.6, Z: [-4, 4.5] },     // Z: fully the hall .. fully the entrance
    NECK:  { HALF_W: 2.8, HALF_H: 3.8, CY: 2.4, Z: [-19, -23.5] },  // Z: fully the hall .. fully the passage (between: the back wall)
    ROUGH: 0.16, ROUGH_FREQ: [1.5, 0.2],      // relief: share of the radius; frequency around, along (1/m)
    BULGE: 0.22, BULGE_FREQ: [0.8, 0.07],     // alcoves and pinches
    WALL_ROUGH: 1.5, WALL_FREQ: 0.2,          // relief of the back wall, which faces along the cave: metres, 1/m
    MEANDER: 2.6, MEANDER_LEN: 14,            // the centre line wanders sideways, and takes the passage with it

    // The floor is its own surface: slow swells, flat-topped ledges that stand out, fine roughness
    FLOOR: {
      HALF_W: 20, Z_BACK: -27, CELL: 1.15,    // the grid it is built on
      MARGIN: 1.4,                            // built this far past the hall's half-width (the walls hide the rest)
      MOUND: 0.9, MOUND_LEN: 9,
      LEDGES: 3, LEDGE_H: 2.5, LEDGE_LEN: 10, LEDGE_EDGE: 0.06,     // steps, total height, size, sharpness of the risers
      ROUGH: 0.22, ROUGH_LEN: 1.7,
      SINK: 1.4,                              // the walls continue this far under it
    },
    STALACTITES: { COUNT: 46, LEN: [1.2, 6.5], RAD: [0.11, 0.19], SIDES: 5, Z: [0, -19], SPREAD: 72, EMBED: 1.0, LEAN: 0.1 },
    STALAGMITES: { COUNT: 22, LEN: [0.7, 3.4], RAD: [0.18, 0.28], SIDES: 5, Z: [1, -21], EMBED: 0.6, LEAN: 0.1 },
    // Loose rock on the floor. SIZE: radius, small ones far more common. SQUASH: height as a share of the width.
    // PILE: how many smaller stones lie against each one.
    STONES:   { COUNT: 80, SIZE: [0.16, 0.8], SQUASH: [0.45, 0.9], Z: [3, -21], SINK: 0.3 },
    BOULDERS: { COUNT: 10, SIZE: [1.0, 2.4], SQUASH: [0.6, 1.7], Z: [0, -20], SINK: 0.35, PILE: [1, 4] },
    LUMPY: 0.8,                               // how uneven a stone is: its corners sit at 1 - LUMPY/2 .. 1 + LUMPY/2 radii
    KEEP_CLEAR: 0.17,                         // loose rock and stalactites may not pass this close in front of a crystal or the passage (screen heights)
    PLUG: { Z: -24.3, RINGS: 4, SEGMENTS: 11, OVER: 1.35, BULGE: 1.2, ROUGH: 0.6 },   // the rock sealing the passage
  },

  // The look of the rock. Every facet edge glows a little; around each crystal the edges take its colour and
  // carry impulses away from it.
  ROCK: {
    COLOR_A: '#5a6079', COLOR_B: '#7f7a98',
    AMBIENT: '#232f58',                       // the light of a dark cave
    FOG: '#02030a', FOG_DIST: 80,             // metres at which the dark swallows 63%
    LIGHT: 1.35, FALLOFF: 0.02, WRAP: 0.15,   // light cast by a lit crystal: strength, 1 / (1 + d2 x FALLOFF), wrap around facets
    EDGE_W: 1.25,                             // facet edge width, pixels
    EDGE_LOD: [0.1, 0.34],                    // facets smaller than 1 / these pixels lose their edges (far floor, grazing views)
    SHEEN: '#0b1124',                         // glow of every edge, crystals or not
    WEB_R: 8.5,                               // metres: how far a crystal's colour reaches along the edges (it is 37% there)
    WEB_BASE: 0.3, WEB_PULSE: 1.1,            // steady glow, and the impulse on top
    WAVE_LEN: 9, WAVE_SPEED: 0.22,            // metres between impulses; wavelengths per second
  },

  CRYSTALS: {
    MAX: 6,                                   // the shaders' light count
    SAT: 0.88, LIGHTNESS: 0.62, HUE_JITTER: 0.03,     // colours: evenly spread hues from a random start
    PLACE: {
      TRIES: 800,
      Z: [0, -23],                            // anywhere in the hall, the back wall included
      FRAME_X: 0.8, BASE_X: 0.94,             // the crystal must sit inside this share of the view (its root may be nearer the edge)
      FRAME_Y: [-0.5, 0.84],                  // ...and above the scale strip and the hint
      CORNER: [0.62, 0.56],                   // ...and out of the top right corner past this point: the buttons are there
      SIZE: 0.19, MAX_LEN: 7.5,               // length as a share of the distance from the camera, and its limit
      SIZE_RANK: [1.28, 0.8],                 // the lowest voice is the biggest crystal, the highest the smallest
      TILT: 46,                               // degrees: it grows out of the rock at up to this angle from straight
      FACING: 0.8,                            // rejects crystals pointing at the camera (seen end-on)
      EMBED: 0.14,                            // share of its length sunk into the rock
      SIGHT: 0.25,                            // clearance of the line of sight from the walls
      GATE_CLEAR: 6.5, GATE_VIEW: 0.2,        // kept free around the sealed passage: metres in the cave, screen heights in the picture
    },
    LOOK: {
      BODY: 0.03, BODY_FACET: 0.05, RIM: 0.24,        // the unlit body: nearly black glass with a faint rim
      EDGE_W: 1.5,                            // pixels
      EDGE: 0.5, EDGE_PULSE: 1.5,             // glow of the edges, and the impulse running along them
      EDGE_SOFT: 0.13, EDGE_SOFT_K: 16,       // a soft glow inside each facet, next to its edges
      PULSE_N: 1.5, PULSE_SPEED: 0.34,        // impulses per crystal length; lengths per second
      TREMBLE: 0.012,                         // share of its length the tip moves while the crystal sounds
    },
    GLOW: { ATTACK: 14, RELEASE: 2.6, LIT_RATE: 5, DARK_RATE: 7 },   // 1/s
    LIGHT: { IDLE: 0.1, LIT: 1 },             // light cast on the cave: unlit, per unit of glow
    WEB: { IDLE: 1, LIT: 0.8 },               // strength of the crystal's colour in the rock's edges
    HALO: { SIZE: [1.5, 3.2], ALPHA: [0.07, 0.5] },    // the soft glow around a crystal: lengths, opacity; unlit..lit
  },

  DUST: {
    COUNT: 420,
    BOX: [13, 0.3, 17, -24, 8],               // half-width, y from, y to, z from, z to
    SIZE: [0.08, 0.26],
    DRIFT: 1.0,                               // metres
    COLOR: '#9fc4ff', BASE: 0.55,             // its own faint light
    IDLE: 0.05, LIT: 1.5,                     // light picked up from crystals: unlit, lit
  },
};
