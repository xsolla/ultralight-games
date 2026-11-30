# Bubble Bopper

## Stack

- Vanilla HTML5 Canvas 2D, no framework
- Three files: `index.html` (shell), `game.js` (all logic), `style.css` (layout), plus `assets/`. Deployable as static files
- Save records locally: top 3 scores per mode in `localStorage` (key `overlay-game1_scores`)
- Must work standalone inside an iframe (no parent-window dependencies)

## Constraints

- 60 FPS target on mid range PC or Mac
- All mutable game state lives in the single `Game` object. The only other top-level code is: balance constants, `HUD_ICONS` (SVG strings), the Xsolla logo path data with its `drawXsollaLogo()` helper and `xsollaLogoCache`, and the `DOMContentLoaded` entry point. Do not add more top-level state
- No build step — files run directly in the browser
- `index.html` must never contain both an `<svg>` and a `<script>` tag (the mini-app validator flags it as XSS). HUD icons are injected from `game.js`

## Canvas & Rendering

- Logical resolution: 800×600 (fixed, do not change). All game logic, collision, positioning and drawing use 800×600 coordinates only
- CSS sizing: the play field is a 4:3 box `--fw` = `min(100vw - 92px, (100vh - 2 × --fm) × 4/3)` wide (`--fh` = 0.75 × that), no size cap; the 46px reserved on each side leaves room for the HUD button column, and `--fm` (16px) above and below keeps the frame line fully on screen. The canvas is **full window width** and field height plus both margins (`.game-shell`), so on a landscape screen it fills the window; on a portrait one it is a full-width band, letterboxed above and below
- The field is centered in the canvas, at the `.game-frame` overlay's box: `resizeCanvas()` measures that element, so CSS is the single source of truth for where the field is. `Game.view = { x0, x1, y0, y1 }` is the visible logical range (e.g. `-175..975 × -23..623` on 16:9); the base `setTransform` puts logical (0, 0) on the field's top-left corner, so gameplay stays in 800×600 coordinates. The **field size never changes** — it drives gameplay
- Surroundings (side areas and the top/bottom margins): the field's own background layer (play: gradient, light shafts, bokeh, ambient bubbles; title/records: navy + vignette + title bubbles) is tiled into them at field-size steps by `drawSideTiles()` and darkened by `SIDE_DIM_ALPHA`. Field content is clipped to the field (`clipToField()`), and the `.game-frame` DOM overlay draws the frame line on the seam
- Pointer input goes through `clientToLogical()`; clicks outside the field are ignored and the reticle hides there (`isInField()`)
- Backing store: `Game.resizeCanvas()` sizes `canvas.width/height` to the real device pixels the element covers (devicePixelRatio capped at 2, total scale capped by `MAX_BACKING_SCALE` = 2) and applies `ctx.setTransform()` so drawing code stays in 800×600 space. Runs on load, window resize and fullscreen change
- Because of that: never reset the context transform outside a `save()/restore()` pair, never cache gradients across frames, and always map pointer coordinates through `getBoundingClientRect()`
- No `image-rendering` hint — the canvas is rendered at native pixel density, so nothing is upscaled
- HUD buttons (sound, exit, fullscreen) are DOM `<button>`s in a column just right of the frame, outside the field, so they never swallow a click meant for a bubble. Fullscreen targets `<html>`, not the canvas

## Game rules (as implemented)

- Three bubble types: blue-green (common), red and purple. At game start only 15 blue-green bubbles are on the field
- Bubbles drift in a random direction and reflect off the field edges. Each bubble gets a random depth (0.75–1.25) that scales both its radius and its speed (bigger = closer = faster), plus ±20% speed variance
- Newly spawned bubbles scale in over 0.35s; while spawning they cannot be clicked or caught in explosions
- Blue-green: pops when clicked, causing an explosion of radius × `BLUE_EXPLODE_MULT`
- Explosions pop every non-purple bubble within their radius (chain reaction). Chained pops are staggered by distance so the cascade ripples outward, and queued bubbles jitter/glow just before popping
- Red: clicking only makes it pulse. It pops only when reached by an explosion, producing a larger explosion (radius × `RED_EXPLODE_MULT`)
- Purple: has a direction arrow set randomly at spawn
  - Clicked while idle → launches in the arrow direction at `BUBBLE_PURPLE_FLY_SPEED`, bouncing off walls, until it touches another (non-spawning) bubble; then it pops with radius × `PURPLE_EXPLODE_MULT`
  - Caught in an explosion while idle → does not pop or move; its arrow is re-randomised and it plays a bounce animation
  - Clicked while already flying → detonates on the spot with the same explosion (radius × `PURPLE_EXPLODE_MULT`)
- Spawning: one new bubble every `SPAWN_INTERVAL_BASE` ± `SPAWN_INTERVAL_VARIANCE` ms. In Flash Pop the interval shrinks by 10 ms per elapsed second (floor 200 ms before variance, 150 ms after); in Sniper and Zen it stays constant
- Spawn type: after 10s, 10% chance purple; otherwise after 5s, 15% chance red; otherwise blue. A blue spawn has a 22% chance to be a packed cluster of 4–6 blues instead
- Scoring: every pop scores its combo multiplier. A pop within 1.2s of the previous one extends the combo; multiplier = 1 + floor((combo − 1) / 5), capped at 5
- Modes:
  - **Flash Pop** — 30s countdown (hardcoded in `startGame()` and `drawTimerRing()`, not a constant); spawn rate accelerates
  - **Sniper Pop** — 25 clicks, no time limit. Every click on a bubble (including red pulses and purple launches) costs one; clicks on empty space are free. 10s without a click costs one click. After the last click, the game waits for any chain/flying purple to finish (max 6s) before ending
  - **Zen Pop** — no timer or click limit; ends when more than 100 bubbles are alive (checked on each spawn)
- The exit (power) HUD button ends the run immediately and still records the score

## Conventions

- Use `requestAnimationFrame`, delta-time updates (dt capped at 0.1s)
- Collision: simple circle-circle distance checks
- Keep all balance numbers tunable via constants at the top of `game.js`

## Current Balance (constants in game.js)

| Constant | Value | Meaning |
|---|---|---|
| `SPAWN_INITIAL` | 15 | Bubbles on game start |
| `SPAWN_INTERVAL_BASE` | 750 ms | Base time between spawns |
| `SPAWN_INTERVAL_VARIANCE` | 100 ms | ± random added to each interval |
| `SPAWN_ACCEL` | −10 ms/s | Interval change per second (Flash Pop only) |
| `RED_APPEAR_TIME` | 5 s | Red bubbles start spawning |
| `PURPLE_APPEAR_TIME` | 10 s | Purple bubbles start spawning |
| `RED_SPAWN_CHANCE` | 0.15 | Per spawn event once unlocked |
| `PURPLE_SPAWN_CHANCE` | 0.10 | Per spawn event once unlocked |
| `CLUSTER_CHANCE` | 0.22 | Blue spawn becomes a cluster |
| `CLUSTER_MIN` / `CLUSTER_MAX` | 4 / 6 | Cluster size |
| `BUBBLE_BLUE_RADIUS` | 28 px | Base radius (× depth) |
| `BUBBLE_RED_RADIUS` | 24 px | Base radius (× depth) |
| `BUBBLE_PURPLE_RADIUS` | 20 px | Base radius (× depth) |
| `BUBBLE_BLUE_DRIFT_SPEED` | 60 px/s | Base speed (× depth) |
| `BUBBLE_RED_DRIFT_SPEED` | 50 px/s | Base speed (× depth) |
| `BUBBLE_PURPLE_DRIFT_SPEED` | 60 px/s | Base speed (× depth) |
| `BUBBLE_PURPLE_FLY_SPEED` | 120 px/s | Launched purple speed (2× drift) |
| `BUBBLE_SPEED_VARIANCE` | 0.2 | ±20% speed at spawn |
| `DEPTH_MIN` / `DEPTH_MAX` | 0.75 / 1.25 | Size/speed depth range |
| `BLUE_EXPLODE_MULT` | 2.0 | Explosion radius × bubble radius |
| `RED_EXPLODE_MULT` | 5.0 | Explosion radius × bubble radius |
| `PURPLE_EXPLODE_MULT` | 5.8 | Explosion radius × bubble radius |
| `CHAIN_POP_DELAY` | 0.055 s | Base stagger between chained pops |
| `COMBO_WINDOW` | 1.2 s | Time to chain the next pop |
| `COMBO_STEP` | 5 | Pops per +1 multiplier |
| `COMBO_MAX_MULT` | 5 | Multiplier cap |
| `SNIPER_CLICK_LIMIT` | 25 | Sniper Pop clicks |
| `SNIPER_IDLE_TIMEOUT` | 10 s | Idle time before losing a click |
| `ZEN_BUBBLE_LIMIT` | 100 | Zen Pop ends above this many bubbles |

The rest of the constants block (`EXPLOSION_DURATION`, `TRAIL_*`, `SHAKE_DECAY`, `BOKEH_COUNT`, `COLOR_BLEED_*`, etc.) is visual tuning only.
