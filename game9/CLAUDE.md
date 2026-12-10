# Aurora Canyon

The game's name is "Aurora Canyon" (it is also the `<title>` in `index.html`, which is how the portal
lists it). An endless flight through a procedurally generated low-poly canyon, made for a **landscape**
screen. The glider flies itself forward; the player steers it across and up and down, must fly through every
ring of light and must not touch the rock: a missed ring and a touch each cost a hull point.

Vanilla HTML + CSS + JS, **no build step and no framework**. The only external dependency is three.js.
Every graphic is generated in code: there are no image assets.

---

## 1. The game

**Controls.**

| Input | Steer | Boost | Other |
|---|---|---|---|
| Mouse | the glider flies to where the pointer is | hold the left button (gauge full) | |
| Keyboard | arrows or WASD move the target | Space or Shift | P or Esc pauses, Enter starts a run |
| Touch | drag (relative to where the finger went down) | second finger, or the BOOST button | |
| Tilt (option) | turn the device like a steering wheel; tip the top away to dive, toward you to climb | any finger anywhere, or the BOOST button | |

**Tilt steering** (`tilt.js`, `CONFIG.TILT`) is a switch on the title screen, remembered in
`localStorage`. It appears on any touch device whose browser has to ask for motion access (iOS, and
recent Chromium, which includes handheld PCs with a gyroscope such as the GPD Win; turning the switch on
asks), and wherever real orientation readings arrive by themselves (Android). A touch screen without a
sensor shows the switch too; turning it on then finds no readings and steering stays on touch. Sideways is measured from level; up and down from the angle the device is held at when a run
starts or is resumed from pause. The readings are turned into a gravity vector in the screen's frame, so
either landscape works. They reach only secure pages (https or localhost), and a cross-origin iframe needs
`allow="accelerometer; gyroscope"`. While tilt steers, dragging does nothing. The geometry was checked
with simulated readings only; the feel on real phones still needs tuning (`RANGE_X`, `RANGE_Y`,
`INVERT_Y`).

A reticle marks the target point. The camera follows only part of the glider's motion, tuned so that the
glider ends up under the pointer at any window shape (`camera.js`).

**A run.**

- The glider cruises at a speed that grows with distance (`DIFFICULTY.v0`..`v1`), and the canyon
  tightens as it goes (`CANYON.PROGRESS`).
- **Rings** sit on the safe line. Each one flown through scores `RING` x multiplier; through the middle
  (`PERFECT_FRAC` of the radius) it is a "Perfect" and scores more. Every `STREAK_STEP` rings in a row
  raise the multiplier, up to `MULT_MAX`. **A ring that goes by untaken costs a hull point** and resets
  the multiplier. A ring counts if the glider passes within `RINGS.GRACE` of its rim.
- **Motes** are strung between the rings. They score a little and fill the **boost** meter. Motes close
  to the glider fly to it.
- **Boost**: the glider flies `BOOST.SPEED` times faster and **every point is doubled**.
  - It can be switched on **only from a completely full gauge** (`BOOST.START_AT`). A full gauge pulses
    and shows READY.
  - It burns while the button is held and ends when the button is let go or the gauge is empty. What is
    left in the gauge stays, but the gauge has to fill up completely again before the next boost.
  - Held down all the time, it therefore burns, waits for the gauge to fill, and fires again by itself.
  - **Nothing recharges it while it burns**: rings and motes taken on boost give `RING_BOOSTING` and
    `MOTE_BOOSTING` energy, both zero. (With only rings excluded the motes alone kept it burning 90 to
    100% of the time, which is why both are zero.)
  - A full gauge takes about 60 motes and 7 rings (`BOOST.MOTE`, `BOOST.RING`). Measured with an
    autopilot on Normal that takes everything and never lets go of the button: each burn lasts 4.8 s,
    the wait between burns is about 18 s early in a run and 13 s late, and it boosts a quarter of the
    time.
- **Spires** stand in the canyon and **arches** span it. A high arch is flown under, a low one over.
  Passing a spire closely without touching it is a "Close call" and scores.
- **Hull**: there are two ways to lose a hull point (`Game.damage`).
  - Touching the ground, a wall, a spire or an arch (`Game.hit`): the glider is knocked back to the safe
    line, loses speed, and ghosts for `HULL.INVULN` seconds.
  - Missing a ring (`Game.missed`): no knock-back, and only `HULL.MISS_INVULN` seconds of ghosting,
    which is shorter than the gap between rings, so every missed ring counts.

  While ghosting nothing hurts: a ring missed in the moment after a knock into the rock costs the streak
  but not a second hull point. Either kind of damage also resets the multiplier and cuts the boost. A
  green **repair cross** appears now and then while the hull is damaged. At zero the glider falls and
  the run ends.
- **Stages**: every `STAGE.LENGTH` metres the run enters the next stage. The world cross-fades to the
  next theme, the music changes, and a stage bonus is paid.
- **Score** = metres flown + rings + motes + close calls + stage bonuses. The three best runs per
  difficulty are kept in `localStorage` (`results.js`).

**Fairness: the safe line.** `Track.guide(s)` is a smooth path down the canyon. Rings and motes sit on
it, and every obstacle is placed against it (`level.js`): a spire keeps `DIFFICULTY.clear` metres to its
side, an arch leaves room exactly where the line passes. Following the lights is therefore always
possible at cruising speed; everything off the line is the player's own risk. An autopilot that follows
the line flies indefinitely without a scratch on every difficulty, which is also what flies the glider
behind the title screen.

**How much steering the line asks for** is the main difference between the difficulties
(`DIFFICULTY.sway`, `weave`, `ringGap`, `lenY`, `climb`; `Track.weave`).
- **Easy**: the line drifts slowly from side to side. Consecutive rings are about 6 to 9 m apart sideways.
- **Normal**: a slalom is mixed into the drift (`weave: 0.55`): the line turns at every ring, on
  alternating sides. About 18 m sideways between rings.
- **Hard**: a full slalom (`weave: 1`) across nearly the whole floor. About 27 to 35 m sideways between
  rings, every ring on the opposite side from the last.

The slalom's turning points and the rings share one grid (a step of `ringGap` from `RINGS.FIRST`), which
is what guarantees that each ring sits at a turn; that is why `ringGap` must be a constant pair when
`weave` is above zero. The line is only guaranteed flyable at cruising speed: on Hard, late in a run,
the slalom is too quick to hold on boost, so boosting there is a real gamble.

**Difficulty** (`CONFIG.DIFFICULTY`): every level has 3 hull points; they differ in everything else.
Easy (wide canyon, gentle pace, a drifting ring line), Normal (a weaving ring line), Hard (narrow canyon,
smaller rings, fast, a tight slalom). The choice is a segmented control on the title screen and is
remembered.

**Themes** (`CONFIG.THEMES`, `theme.js`). Five looks, each with its own palette, sky, weather and music
track. A run opens in a random one and then cycles in order.

| Theme | Name shown | Sky and weather | Music |
|---|---|---|---|
| `sunrise` | Sunrise Gorge | golden dawn, sun low ahead, dust in the light | `bgm_sunrise.mp3` |
| `midday` | Sunlit Mesa | blue sky, white clouds, red rock | `bgm_midday.mp3` |
| `rain` | Storm Pass | overcast, rain, thick haze | `bgm_rain.mp3` |
| `night` | Aurora Night | stars, moon, the aurora | `bgm_night.mp3` |
| `winter` | Frozen Reach | snow on every ledge, snowfall | `bgm_winter.mp3` |

The title screen is always `night`. The aurora belongs to the night theme, but **a ring streak summons
it in any theme**: the multiplier drives `Theme.streakGlow`, and at the top multiplier the curtains hang
over a midday sky too.

**Screens.** Title (name, difficulty, Play, best result; the canyon keeps flying behind it), the run
with its HUD, Pause, and the results card (score, distance, rings, perfects, best streak, stage, the
top three). All of it is DOM over the 3D canvas, sized in `--u` units (one design pixel of a 1280 x 720
layout, set by `stage.js`).

**Layout.** On a landscape screen the game fills the whole window and the camera takes its shape. On a
portrait or nearly square screen it is a 4:3 box, letterboxed above and below. Narrower than 16:9, the
vertical angle of view widens so the horizontal one is kept and the canyon is never cropped at the sides.

**Language.** All player-facing text is English (`<html lang="en">`).

---

## 2. Hard rules

- **No build, bundler, transpiler or npm.** The files in the repo are the files that ship.
- **No `import`/`export` in our files.** Plain `<script defer src>` tags in dependency order; a module
  is a global `const` (`Game`, `Track`, `CONFIG`...), as in the sibling games.
- **three.js is vendored** in `lib/three.module.min.js` (r170, MIT licence in `lib/three.LICENSE`) and loaded
  through one bridge in `index.html` (import map + a module that puts it on `window.THREE`), exactly as
  `../game8` does. No CDN. Since r160 three ships only as an ES module, so the page needs an http server,
  not `file://`. To upgrade, replace the file in `lib/` (`../game8` and `../game10` hold identical copies).
- **Balance and tuning live only in `js/constants.js`.** No gameplay number anywhere else. Exceptions:
  the shape of procedural models and the bodies of the GLSL shaders.
- **The rules never see a curve.** They work in straight canyon coordinates (section 4); the turns are
  drawn by the shaders.
- **No `setTimeout` for game timing.** Time comes from the frame loop and stops with the pause.
- The game sits in the portal's iframe (`../app.js`), found by its folder name and `<title>`.
  **No imports from sibling games.** Shared things (wordmark, buttons) are copied in per
  `../branding.md` and `../buttons.md`.
- `index.html` must not contain an `<svg>`: the mini-app validator flags `<svg>` next to `<script>` as
  XSS. The logo and icons are injected from `chrome.js`.

## 3. Files and load order

The order of the `<script>` tags in `index.html` matters. Files only declare things at the top level;
everything that touches THREE runs from `Main.boot()`.

| File | Module | What it owns |
|---|---|---|
| `constants.js` | `CONFIG` | ALL balance and tuning: camera, world, canyon shape, flight, difficulty, scoring, obstacles, pickups, stages, the five themes, weather, effects, music, sounds |
| `util.js` | `Util` | maths, easing, seeded generator, value noise, colour parsing, canvas-drawn glow textures |
| `tween.js` | `Tween` | a minimal tween engine on game time |
| `glsl.js` | `GLSL` | shared shader uniforms, GLSL chunks and the material factories: rock, water, trees, sky, soft points, trail |
| `stage.js` | `Stage` | renderer, scene, camera, the two real lights, resize, the `--u` unit |
| `bend.js` | `Bend` | the canyon's turns as a shear (shader uniforms and the JS twin), heading and curvature |
| `track.js` | `Track` | the canyon as pure functions of distance: centre, width, ground height, the safe line |
| `sky.js` | `Sky` | the sky dome mesh |
| `terrain.js` | `Terrain` | the pool of terrain chunks: rock mesh, river sheet, instanced trees |
| `theme.js` | `Theme` | the five themes and the cross-fade between them |
| `obstacles.js` | `Obstacles` | spires and arches: meshes and collision maths |
| `pickups.js` | `Pickups` | rings, motes, repair crosses: meshes and animation |
| `glider.js` | `Glider` | the glider model, the flight model, glows, shadow, wing-tip ribbons |
| `fx.js` | `Fx` | particle bursts, spray, smoke, screen flash, camera shake amount |
| `weather.js` | `Weather` | snow or dust flakes, rain streaks, boost speed lines |
| `camera.js` | `Rig` | chase camera and the title-screen drift |
| `level.js` | `Level` | the streaming generator that fills the canyon |
| `game.js` | `Game` | the state of a run and the rules |
| `hud.js` | `Hud` | HUD, pop-ups, banner, pause and results windows |
| `results.js` | `Results` | best results in `localStorage` |
| `chrome.js` | `Chrome` | Xsolla wordmark and the sound / exit / fullscreen buttons |
| `title.js` | `Title` | the title screen |
| `music.js` | `Music` | background music with cross-fades |
| `sfx.js` | `Sfx` | sound effects |
| `tilt.js` | `Tilt` | tilt steering: the title switch, motion permission, device angles to `nx`, `ny` |
| `input.js` | `Input` | mouse, keyboard, touch and tilt reduced to `nx`, `ny`, `boost` |
| `main.js` | `Main` | entry point, init order, main loop, `window.__dbg` |

## 4. How the picture is built

**Canyon coordinates.** Everything has a position `x` across the canyon, `y` up, and `s` along it
(`s` only grows). `Game.state.dist` is the glider's `s`. The glider never moves along the canyon: it
sits at world `z = 0` and the world slides past, so an object's world position is
`(x, y, -(s - dist))`. Nothing drifts far from the origin, so precision never degrades on a long run.

**Turns are a shear.** `Bend` adds a sideways offset in the vertex shader:
`x_screen = x + c(s) - c(dist) - (s - dist) * c'(dist)`, the curve minus its tangent at the glider. At
the glider the canyon is always straight and centred; it winds away in the distance. Objects with
built-in three.js materials (rings, repair crosses) get the same offset from JS (`Bend.x`, `Bend.dx`).
The canyon's heading `c'(dist)` rotates the sun and the sky, and its curvature leans the glider and
rolls the camera. Because of the shear, frustum culling is off for the landscape. Turn it all off with
`CONFIG.BEND.AMP = [0, 0, 0]`.

**One height function.** `Track.heightAt(x, s, row)` is the ground: river bed, sand banks, terraced
walls, rim, plateau, far peaks. The terrain mesh, the collisions and the tree placement all call it, so
what is drawn is what you hit.

**Chunks.** `Terrain` keeps a pool of strips `WORLD.CHUNK_LEN` long. One that falls behind is rebuilt
ahead (one per frame). Vertices are jittered by a hash of their global column and row, which hides the
grid and makes neighbouring chunks share their seam exactly.

**Custom shaders, shared uniforms.** The landscape is drawn by small `ShaderMaterial`s in `glsl.js`, not
by built-in materials, and they all read one set of uniforms (`GLSL.U`). That is what makes a theme
change a cross-fade of numbers: `Theme.update` writes the blend every frame and the world that is
already built repaints itself.
- **Rock** (terrain, spires, arches): faceted normals from screen-space derivatives (no vertex normals),
  a colour per band of height for the strata, "top" colour on flat places (grass, snow).
- **Water**: reflects the sky function, including the aurora, through fine ripples that smear
  reflections vertically; foam where it is shallow.
- **Haze**: its colour is the sky in the direction you look, so distance melts into the sky.
- **Sky**: gradient, sun or moon, clouds, stars, aurora, all in one fragment shader on a box drawn at
  the far plane after the opaque landscape.
- Colours are in display space: the shaders write them out untouched, which is why `theme.js` feeds plain
  sRGB triples and not `THREE.Color`. Built-in materials (glider, rings) go through three's own colour
  pipeline and the two real lights in `Stage`.

**No post-processing.** Glow is additive sprites and halos; the vignette and the hit flash are DOM.
One render pass per frame.

## 5. Frame order

`Main.update(dt)`: `Input` > `Tween` > `Game.update` (distance, generator, flight, collisions, score)
> `Bend.update` (the turn at the new distance) > `Theme.update` (palette, sun, sky) > `Terrain` >
`Obstacles` > `Pickups` > `Glider.update` (pose, glows, ribbons) > `Rig` (camera) > `Fx` > `Weather`
> `Hud`. Order matters: the game moves the glider along, then everything is placed for the new
distance, then it is filmed. `Main.frame` also runs `Music.update` (in real time, also while paused)
and renders.

## 6. Audio

Plain `<audio>` only, no fetch and no Web Audio, like the sibling games. Nothing was synthesised: every
file was copied from another game in this repo and renamed for its role here.

**Music** (`music.js`, `CONFIG.MUSIC`), from `../game8/assets/bgm`: the title track on the title screen,
the track of the current stage's theme in a run and on its results, cross-faded on every change.
A theme track that fades out is paused, not rewound: when its world comes round again it carries on from
there, so a long run gets to hear whole tracks. A new run puts every theme track back to the start
(`Music.newRun`); the title track starts from the top each time.

| File | Was (`game8`) |
|---|---|
| `bgm_title.mp3` | `puzzle_and_racing_title_screen.mp3` |
| `bgm_sunrise.mp3` | `puzzle_and_racing_sunrise_morning_race.mp3` |
| `bgm_midday.mp3` | `puzzle_and_racing_midday_hot_race.mp3` |
| `bgm_rain.mp3` | `puzzle_and_racing_rainy_evening_race.mp3` |
| `bgm_night.mp3` | `puzzle_and_racing_deep_night_race.mp3` |
| `bgm_winter.mp3` | `puzzle_and_racing_freezing_race.mp3` |

`puzzle_and_races_come_back_home_to_me.mp3` (game8's hidden song) was not copied: nothing here uses it.

**Sound effects** (`sfx.js`, `CONFIG.SFX.SOUNDS`).

| Sound | File(s) | Copied from | Plays when |
|---|---|---|---|
| `uiClick`, `uiHover` | `ui_click`, `ui_hover` | game8 `ui_click`, `ui_mouseover` | any button |
| `runStart` | `run_start` | game6 `ship_changed` | a run begins |
| `ringPass` | `ring_pass_v1..v3` | game6 `bonus_taken_var1..3` | a ring is flown through |
| `ringPerfect` | `ring_perfect` | game2 `gate_positive` | through the middle of a ring |
| `ringMiss` | `ring_miss` | game2 `gate_negative` | a ring is missed with no streak to lose |
| `mote` | `mote_pickup` | game3 `click_on_bubble` | a mote is collected |
| `streakUp` | `streak_up` | game6 `weapon_new_level_reached` | the multiplier goes up |
| `streakLost` | `streak_lost` | game6 `weapon_level_down` | a ring is missed and a streak is lost |
| `boostStart`, `boostEnd` | `boost_start`, `boost_end` | game6 `afterburners_activated`, `_deactivated` | boost on and off |
| `wallHit` | `wall_hit_v1..v3` | game6 `collision_var1..3` | the ground or a wall is hit |
| `rockHit` | `rock_hit` | game6 `collision_asteroid` | a spire or an arch is hit |
| `crash` | `crash` | game6 `player_explosion` | the hull is gone |
| `repair` | `repair_pickup` | game6 `wingmen_appear` | a repair cross is taken |
| `nearMiss` | `near_miss` | game3 `token_jump` | a close call |
| `stageEnter` | `stage_enter` | game8 `reveal_two_tiles_v1` | a new stage |
| `newRecord`, `runOver` | `new_record`, `run_over` | game8 `you_won`, `you_lost` | the results appear |

The files were chosen by name and length, not by ear. To change one, replace the file or edit its row in
`CONFIG.SFX.SOUNDS` (`files`, `vol`, `gap`).

## 7. Branding and buttons

`chrome.js`, with values copied from `../branding.md` and `../buttons.md`. The Xsolla wordmark is on the
title screen only, top left. The button column is top right: sound (three states, remembered) and
fullscreen everywhere, exit only in a run, with fullscreen moving up into its slot on the title screen.

Deviations, both for a reason:
- The sizes are in `--u` units so the buttons scale with the game. The spec's 30 px belongs to a
  600-high layout; this game's layout is 720 high, so the button is 36 design px, and the margins scale
  the same way.
- In a run the column sits over a bright sky and gets a dark backing (`#chrome.on-scene`), as in
  `../game8`. The buttons themselves are as specified.

## 8. How to extend

- **Balance.** Only `constants.js`: speeds and hull (`DIFFICULTY`), how much steering the rings ask for
  (`DIFFICULTY.sway` / `weave` / `ringGap` / `lenY` / `climb`), the canyon's shape (`CANYON`), the
  flight feel (`FLIGHT`), scoring (`SCORE`), the boost (`BOOST`), how dense the obstacles are
  (`SPIRES`, `ARCHES`, `DIFFICULTY.spireGap` / `archGap`), camera (`CAMERA`), tilt steering (`TILT`).
- **A new theme.** Add a block to `CONFIG.THEMES` with every field of an existing one, its id to
  `THEMES.ORDER`, a track to `MUSIC.THEMES`. Nothing else: `theme.js` blends whatever is listed in
  `Theme.COLORS` and `Theme.NUMBERS`.
- **A new obstacle.** A mesh and a collision test in `obstacles.js` (add it to `Obstacles.test`), and a
  placement rule in `Level.extend` that keeps it clear of `Track.guide`.
- **A new pickup.** Mesh and animation in `pickups.js`, placement in `Level.extend`, the effect in
  `Game.collect`.
- **A new sound.** A file in `assets/sfx`, a row in `CONFIG.SFX.SOUNDS`, and `Sfx.play('name')` where
  the event happens.

## 9. Running and debugging

From the repo root, the portal's server (`.claude/launch.json` there, port 8934) serves this game at
`/game9/index.html`. From this folder, `.claude/launch.json` has `game9` (python, port 8090) and
`game9-ps` (PowerShell, port 8091, sends `Cache-Control: no-store`). three.js is local (`lib/`),
so no internet is needed.

`python -m http.server` sends no `Cache-Control`, and the browser may keep old scripts. Hard-reload
(Ctrl+F5), use the `-ps` server, or refresh the cache from the console:
`fetch('js/game.js', { cache: 'reload' })`.

The `-ps` server serves one request at a time and writes each file in a single call. A browser that
stops reading a music file halfway (normal for preloaded media) blocks it for good, and then nothing
loads: restart it. It also has no range requests, so the music cannot be seeked to an arbitrary point
there (rewinding to 0 works).

`window.__dbg` (switch off with `CONFIG.DEBUG.EXPOSE`):

| What | Why |
|---|---|
| `step(n)` | run n frames by hand (a preview pane may stop `requestAnimationFrame`) |
| `freeze(true)` | the world stands still, frames are still drawn: for screenshots |
| `theme('night')` | jump to a theme; `theme('rain', false)` cross-fades to it |
| `S` | the run's state (`Game.state`): `S.dist`, `S.hull`, `S.mult`, `S.energy`, `S.invuln`... |
| `Game.start('hard')`, `Game.stop()` | a run without the title screen, back to it |
| `Track`, `Level`, `Obstacles`, `Pickups`, `Glider`, `Rig`, `Theme`, `CONFIG`... | every module |

An autopilot for testing: each frame set `Input.nx`, `Input.ny` from
`Track.guide(S.dist + S.speed * 0.32)` (aiming a third of a second ahead cancels the flight lag) and call
`step(1)`. It should fly forever with no hits; if it does not, the generator has broken the safe-line
rule.

`../title_pictures/game9.jpg` (the portal card) is a render of the game itself with the name drawn over
it, not key art like the other games' pictures.
