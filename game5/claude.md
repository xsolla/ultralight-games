# HELIX FALL — Game Design & Tech Architecture

## Concept
An endless arcade game where a glowing ball falls down an infinitely rotating helix tower. The player spins the tower left or right to guide the ball through gaps in the helix rings, avoid deadly red segments, collect power-ups, and survive as long as possible. Speed increases over time, creating escalating tension.

## Core Loop
1. Ball falls at constant (escalating) speed
2. Player rotates tower left/right (keyboard arrows / touch swipe / mouse drag)
3. Helix rings scroll upward as ball falls
4. Ball passes through gaps (safe segments) — score increases
5. Ball hits a red/deadly segment — game over
6. Power-ups appear occasionally on rings for bonus effects

## Game Modes
Single player, no AI needed. Three difficulty modes on title screen:
- **Easy**: Slower speed escalation, wider gaps, more power-ups
- **Normal**: Balanced
- **Hard**: Fast escalation, narrow gaps, fewer power-ups, red segments can move

## Screens
1. **Title Screen** — Logo lockup over an animated helix preview, atmospheric god rays
   and bokeh, best-score pill, segmented difficulty selector, Play button
2. **Gameplay Screen** — Helix tower, falling ball, HUD overlay
3. **Game Over Screen** — Score, best score, Play Again / Quit buttons (overlaid on gameplay screen)

## Visual Identity
- Dark background with subtle radial gradient (deep navy to black)
- Ball: bright white/gold with glowing trail (canvas shadow blur)
- Helix rings: colored arcs drawn with canvas arc(), color shifts as score increases (hue rotation over time)
- Safe segments: vibrant cyan/teal with glow
- Deadly segments: deep red/crimson with glow
- Power-up segments: gold/yellow pulse
- Particle burst on passing through a ring
- Screen shake on near-miss
- Score counter: large, clean, glowing font

## HUD Elements (always visible during gameplay)
- Score (top center)
- Fullscreen toggle button (top right)
- Sound button: cycles On → Music Off → Off (top right)
- Quit button: returns to title screen (top right)

## Tech Architecture

### Files
```
index.html          — Entry point, canvas setup, screen routing
js/
  constants.js      — All tunable game settings
  game.js           — Main game loop, state machine
  helix.js          — Helix tower: ring generation, rotation, rendering
  ball.js           — Ball physics, trail, collision detection
  particles.js      — Particle system for visual effects
  hud.js            — HUD rendering and button logic
  title.js          — Title screen rendering and logic
  atmos.js          — Title-screen atmosphere: god rays, bokeh
  ui.js             — Shared UI primitives: rounded rects, tracked text, glyphs
  input.js          — Keyboard, touch, mouse input handling
  audio.js          — Web Audio API sound/music generation
```

### Scaling
- Designed logical space: `C.BASE_W` × `C.BASE_H` = 405 × 720 (9:16). The canvas
  backing store is always exactly the current logical size (no devicePixelRatio
  scaling); CSS `transform: scale()` maps it to the screen. All done in
  `Game.setupCanvasScale()`, run on `resize` and `(webkit)fullscreenchange`.
- **Letterbox mode** (default — any window, any orientation, and fullscreen on a
  landscape screen): logical size is 405 × 720, uniformly scaled and centred, so
  the game is always a 9:16 box.
- **Fill mode** (fullscreen AND viewport height ≥ width): the logical size takes
  the screen's shape and the canvas covers the whole screen (per-axis scale, so
  rounding never leaves a sliver). Taller than 9:16 → width stays 405, height =
  round(405 · screenH / screenW); wider than 9:16 (e.g. 3:4 tablet) → height stays
  720, width = round(720 · screenW / screenH). The world keeps its scale, so the
  player sees more of it: extra height opens up below the ball (more of the
  upcoming tower; ball Y, ring horizon and all gameplay values are unchanged),
  extra width shows more space either side of the re-centred tower.
- `C.CANVAS_W` / `C.CANVAS_H` hold the **current** logical size and must be read at
  draw time, never cached at load. `Game.applyLogicalSize()` is the one place that
  changes them; it also keeps `C.TOWER_CX` and `C.RAY_ORIGIN_X` at `CANVAS_W / 2`,
  resizes the backing store, and invalidates everything derived from the size:
  game background/vignette gradients, the baked star layer (stars re-scattered),
  `Title.onResize()` (layout bounds, stars, atmosphere, logo/caption/note bakes,
  gradients), `Ball.relayout()` (position, trail, specular gradient),
  `Particles.shift()` / `Debris.shift()` (follow the re-centred tower),
  `Brand.reset()` (Path2D cache, per branding.md's canvas.width gotcha).
  Switching mid-run keeps the run going; only a small visual jump.
- HUD (score, button column, power-up badges, speed bar) is anchored to the actual
  canvas edges. The title screen is composed as a 720-tall block centred vertically
  (`Title.contentOffsetY()`); backdrop, atmosphere, Xsolla wordmark and the button
  column span the real canvas. The game-over panel centres on the canvas.
- Test hook: `?fill` in the URL or `Game.debugFill(true)` treats the page as
  fullscreen (orientation is still read from the viewport), so fill mode can be
  checked in a portrait-sized window/iframe without the Fullscreen API.
- Fullscreen toggles `<html>` via the Fullscreen API (fails silently in an iframe
  without `allow="fullscreen"`).

### Rendering
- Single `<canvas>` element
- requestAnimationFrame loop
- Delta-time based physics for consistent speed across framerates

### State Machine
States: `TITLE` → `PLAYING` → `GAMEOVER` → `TITLE`

### Helix Geometry
- Tower is centered on canvas horizontally
- Rings are drawn as ellipses (top-down perspective foreshortening)
- Each ring has N segments; some are gaps, one or more are deadly, optionally one is power-up
- Tower rotation angle is shared state — all rings rotate together
- Rings scroll upward in screen space as ball falls (ball is fixed vertically near center)
- Ring Y positions wrap/recycle from bottom to top (object pooling)

### Collision Detection
- Ball occupies a fixed X,Y point (center-bottom of screen area)
- Each ring is checked when its Y crosses the ball's Y
- Angular position of ball relative to tower determines which segment it hits
- Segment type determines outcome: pass / die / power-up

### Difficulty Scaling
- Speed starts at INITIAL_FALL_SPEED, increases by SPEED_INCREMENT every SPEED_INTERVAL ms
- Capped at MAX_FALL_SPEED
- Gap width decreases every N rings passed (floored at MIN_GAP_SIZE)
- Hard mode: deadly segments slowly rotate independently

### Power-ups
- **Shield**: Next deadly hit is blocked (ball flashes)
- **Slow**: Speed temporarily reduced
- **Multiplier**: 2x score for 5 seconds

## Tuning (see constants.js)
All speeds, sizes, colors, timing values live in constants.js for easy finetuning.
