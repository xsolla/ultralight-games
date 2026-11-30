# Bubble Bopper

A vanilla HTML5 Canvas bubble-popping arcade game built for Xsolla. No frameworks, no build step — runs directly in the browser as static files and works inside an iframe.

---

## Tech Stack

| Concern | Solution |
|---|---|
| Rendering | HTML5 Canvas 2D API, 800×600 logical space, backing store sized to device pixels |
| Game loop | `requestAnimationFrame` + delta-time updates (dt capped at 0.1 s) |
| State | Single `Game` object; top level holds only constants, icon/logo data and the logo helper |
| Persistence | `localStorage` (key: `overlay-game1_scores`) |
| Audio | Web Audio API with pre-decoded buffers; `HTMLAudioElement` fallback |
| Deployment | Static files, no build step |

---

## File Structure

```
index.html            — Shell: canvas, HUD button column, script tag
game.js               — All game logic (~2400 lines)
style.css             — Responsive 4:3 frame + HUD button styling
iframe-test.html      — Test harness: 400×300 collapsed, 800×600 expanded on click
assets/
  sounds/             — WAV sound effects
  bgm/                — bgm.ogg background music
```

---

## Canvas & Rendering

- **Logical resolution:** 800×600 (fixed). All collision, positioning, spawn and drawing logic uses these coordinates only
- **CSS sizing:** the play field is a 4:3 box of `min(100vw − 92px, 133.33vh)` width, centered. The canvas spans the full window width at field height, so on landscape screens the game's background continues (dimmed) into the side areas while the field itself keeps its 4:3 shape
- **Sharpness:** `Game.resizeCanvas()` resizes the canvas backing store to the pixels it actually covers (devicePixelRatio capped at 2) and applies a base transform, so the game renders at native density instead of being upscaled. It runs on load, window resize and fullscreen change
- **HUD buttons** are DOM elements in a column just right of the frame, outside the field, so they can never eat a click meant for a bubble

---

## Game Modes

| Mode | Button label | End condition |
|---|---|---|
| `flash` | Flash Pop | 30-second countdown reaches zero (spawn rate speeds up over time) |
| `sniper` | Sniper Pop | 25 clicks used up (idle penalty: −1 click per 10 s without clicking); the run ends once the last chain finishes |
| `zen` | Zen Pop | More than 100 bubbles alive on the field |

Any mode can also be ended early with the power button; the score is still recorded.

---

## Bubble Types

All bubbles get a random depth (0.75–1.25) that scales size and speed, so bigger bubbles move faster. New bubbles scale in for 0.35 s and can't be hit while doing so.

### Blue (common)
- Direct click → pops immediately, triggers a small explosion around it
- Explosions chain-react to nearby bubbles, rippling outward with a short stagger
- Sometimes spawns as a packed cluster of 4–6

### Red (appears after 5 s)
- Direct click → pulses visually only, does **not** pop
- Only destroyed by a chain explosion from another bubble
- Produces a large explosion when it goes off

### Purple (appears after 10 s)
- Carries a direction arrow set randomly at spawn
- Direct click → launches it flying in the arrow direction, bouncing off walls
- Collides with another bubble → largest explosion in the game
- Hit by an explosion → arrow redirected randomly with a bounce animation, **not** destroyed and does not move
- Clicked again while flying → detonates on the spot with the full purple explosion

---

## Scoring

Each pop scores its current combo multiplier. Pops less than 1.2 s apart build a combo; the multiplier rises by 1 every 5 pops, up to ×5. Combos also raise the pop sound's pitch and add a glow around the cursor.

---

## Audio System

Sound effects are fetched once and decoded into Web Audio buffers, so playback has no load delay; if Web Audio is unavailable or a clip fails to decode, preloaded `HTMLAudioElement`s are cloned per play instead. The audio context is resumed on the first click.

| Event | Sound file |
|---|---|
| Blue bubble pop | `pop_sound1–5.wav` (random) |
| Red bubble explosion | `pop_bomb_sound.wav` |
| Purple bubble explosion | `pop_purple_sound.wav` |
| UI button click | `pop_sound1–5.wav` (random) |
| Background music | `bgm.ogg` (loops during play, 1.5 s fade on return to title) |

The HUD sound button cycles through three states: **on** → **music off** (pops still play) → **muted**.

---

## HUD Elements

| Element | Position | Shown |
|---|---|---|
| Score (rolling counter) | Top-right of the canvas | During play, all modes |
| Countdown ring | Top-left of the canvas | Flash Pop |
| Clicks remaining + idle gauge | Top-left of the canvas | Sniper Pop |
| Sound button | Column right of the frame, top | Always |
| End-run (power) button | Column right of the frame, middle | During play only |
| Fullscreen button | Column right of the frame, bottom | Always |

---

## Balance Configuration

All tunable values are constants at the top of `game.js`. Gameplay-relevant ones:

```js
// Bubble sizes (px radius, multiplied by depth 0.75–1.25)
BUBBLE_BLUE_RADIUS   = 28
BUBBLE_RED_RADIUS    = 24
BUBBLE_PURPLE_RADIUS = 20

// Drift speeds (px/s, multiplied by depth)
BUBBLE_BLUE_DRIFT_SPEED   = 60
BUBBLE_RED_DRIFT_SPEED    = 50
BUBBLE_PURPLE_DRIFT_SPEED = 60
BUBBLE_PURPLE_FLY_SPEED   = 120   // speed when launched by click
BUBBLE_SPEED_VARIANCE     = 0.2   // ±20 % randomisation at spawn
DEPTH_MIN = 0.75, DEPTH_MAX = 1.25

// Explosion radii (multiplier × bubble radius)
BLUE_EXPLODE_MULT   = 2.0
RED_EXPLODE_MULT    = 5.0
PURPLE_EXPLODE_MULT = 5.8
CHAIN_POP_DELAY     = 0.055       // base stagger between chained pops (s)

// Spawn timing
SPAWN_INITIAL           = 15     // bubbles pre-placed at game start
SPAWN_INTERVAL_BASE     = 750    // ms between spawns
SPAWN_INTERVAL_VARIANCE = 100    // ms random ±
SPAWN_ACCEL             = -10    // ms/s interval reduction (Flash mode only)

// Bubble type unlock times (seconds from game start)
RED_APPEAR_TIME    = 5
PURPLE_APPEAR_TIME = 10

// Spawn chances per event (once type is unlocked)
RED_SPAWN_CHANCE    = 0.15
PURPLE_SPAWN_CHANCE = 0.10
CLUSTER_CHANCE      = 0.22       // blue spawn becomes a cluster
CLUSTER_MIN = 4, CLUSTER_MAX = 6

// Combo scoring
COMBO_WINDOW   = 1.2   // seconds to chain the next pop
COMBO_STEP     = 5     // pops per +1 multiplier
COMBO_MAX_MULT = 5

// Mode limits
ZEN_BUBBLE_LIMIT    = 100  // Zen ends when alive count exceeds this
SNIPER_CLICK_LIMIT  = 25
SNIPER_IDLE_TIMEOUT = 10   // seconds before idle click penalty
```

The Flash Pop duration (30 s) is currently hardcoded in `startGame()` and `drawTimerRing()` rather than a constant.

---

## High Scores

Top 3 scores are stored per mode in `localStorage` under `overlay-game1_scores`. A newly set record is highlighted in red on the records screen. Scores persist across sessions in the same browser.

---

## iframe Embedding

The game is self-contained and has no `parent`/`postMessage` dependencies. Embed at any size — the CSS scaling keeps it playable. Add `allow="fullscreen"` if the fullscreen button should work inside the iframe.

```html
<iframe src="index.html" width="800" height="600" scrolling="no" allow="fullscreen"></iframe>
```

`iframe-test.html` demonstrates a collapsed 400×300 preview that expands to a centered 800×600 overlay on click (backdrop click collapses it back).

---

## Quest Ideas

The following quests can be implemented as in-game challenges or external achievement conditions. Each includes a measurable trigger suitable for tracking.

### Beginner Quests

| Quest | Task | Suggested reward |
|---|---|---|
| **First Pop** | Pop your first bubble | Unlock Flash Pop mode |
| **Chain Reaction** | Trigger a chain that pops 3 or more bubbles at once | +10 bonus score |
| **Bubble Buster** | Pop 50 bubbles across any number of games | Title: "Buster" |
| **Red Alert** | Destroy a red bubble for the first time | Unlock Sniper Pop mode |
| **Purple Rider** | Launch a purple bubble for the first time | Cosmetic trail colour change |

### Intermediate Quests

| Quest | Task | Suggested reward |
|---|---|---|
| **Sharpshooter** | Complete Sniper Pop without missing a single click (all 25 clicks hit a bubble) | Gold crosshair skin |
| **Demolition Derby** | Trigger a chain reaction that pops 8+ bubbles in one explosion | "Demolition" badge |
| **Speed Demon** | Score 30+ in Flash Pop | Leaderboard star |
| **Zen Master** | Survive 90 seconds in Zen Pop | Background colour theme unlock |
| **Purple Pinball** | Launch a purple bubble that bounces off 3 walls before hitting another bubble | Particle trail effect |

### Advanced Quests

| Quest | Task | Suggested reward |
|---|---|---|
| **Perfect Flash** | Score 60+ in a single Flash Pop game | Animated title screen effect |
| **No Touch** | Complete a Zen Pop session scoring 20+ without ever directly clicking a blue bubble (chain pops only) | Secret "Ghost" title |
| **Red Collector** | Destroy 10 red bubbles in a single game (any mode) | Red explosion colour variant |
| **Cascade King** | Trigger a single chain that pops 15+ bubbles at once | Crown icon on score HUD |
| **Clockwork** | Score 50+ in Flash Pop with 15+ seconds still remaining | Golden timer display |

### Social / Meta Quests

| Quest | Task | Suggested reward |
|---|---|---|
| **Top of the Charts** | Hold the #1 score in all three modes simultaneously | Trophy icon on title screen |
| **Triple Crown** | Complete all three modes and place in the top 3 on each leaderboard | Animated background on title |
| **Daily Pop** | Play at least one game on 5 different calendar days | Persistent streak counter |
| **Improvement Arc** | Beat your own previous high score 3 times in a row (same mode) | Score history chart unlock |

---

## Development Notes

- The game targets **60 FPS** on mid-range hardware; all movement uses `dt`-based updates
- Game logic always works in 800×600 coordinates; only the canvas backing store is resized, and drawing goes through a base transform. Keep every `ctx.translate/scale` inside a `save()/restore()` pair so that transform is never lost
- `index.html` must not contain both `<svg>` and `<script>` tags (mini-app validator); HUD icons are injected from `game.js`
- Collision detection uses circle–circle distance checks (no physics engine)
- All game state resets cleanly on each `startGame()` call, making the object safe to reuse across sessions
