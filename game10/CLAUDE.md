# Crystalline Choir

The game's name is "Crystalline Choir" (it is also the `<title>` in `index.html`, which is how the portal
lists it). A game of listening and repeating, made for a **portrait** screen. Every level is a
procedurally generated cave with a few crystals; each crystal has a colour and a voice. The cave plays a
melody on its crystals, and the player sings it back on a touch strip that works like a theremin, or,
with "Play with voice" switched on, with their own voice into the microphone.

Vanilla HTML + CSS + JS, **no build step and no framework**. The only external dependency is three.js.
Every graphic is generated in code and every musical sound is synthesised: the only asset files are the
two button sounds shared with the sibling games.

**Status: all five steps are built. What is left is tuning from playtests** (section 2). The build plan was:

1. **Skeleton** (done): title screen, the cave and its crystals in every state of light, the HUD shell,
   the scale strip, the shared buttons.
2. **Sound** (done): the synthesiser (crystal voices, the theremin, the cave's echo) and the melody
   generator. Tapping the cave plays the melody; the strip sings.
3. **Play** (done): the strip as an instrument, the hold and transition rules, crystals lighting, the
   dark on a mistake, the marks on the strip by difficulty.
4. **Finale and progression** (done): the shatter, the lights, breaking the wall, the flight into the
   next cave, the times that shorten from cave to cave, the record of the deepest cave.
5. **Finishing** (done): the buttons' sounds, the portal picture. Added on the designer's request after
   step 4: the notes (lives) and the end of a run, the hint stepping aside and the ? button.
6. **Voice** (done, on the designer's request): the "Play with voice" switch on the title screen, the
   microphone and the pitch finder (`mic.js`), the sung note on the strip.

What runs today: the title screen over a living cave that plays its melody quietly every few seconds;
Play starts a run in a new cave; pressing the cave plays the melody (each crystal shines and sounds);
the strip sings a tone whose pitch follows the finger; holding the melody's notes in order lights the
crystals and a mistake darkens them. When all are lit the cave opens: the crystals shatter, the lights
left in their places break the back wall, and the camera flies through the passage into the next cave,
where the times are a little shorter. Every lost melody costs one of the run's seven notes; with none
left the run is over and a card shows how many caves were opened. The deepest cave opened is remembered
per difficulty. Exit returns to the title.

**Checked by script, not by hand or ear.** The rules were run through scripted input (free search, a
note held, left and resumed, the clock, a wrong note, letting go, a whole melody, each difficulty's
marks), the finale was stepped through frame by frame and looked at in stills, and the sound went through
an analyser (pitches, levels, silence when off). How it feels under a finger, how the finale moves at
full speed and whether the voices are pleasant are for the designer.

**Voice: checked with a simulated microphone, never with a real one or a real voice.** The pitch finder
was run on generated tones (pure, voice-like, with a weak or missing fundamental, in noise, wavering) at
44.1 and 48 kHz; the whole path was run with a generated tone handed to the page as the microphone's
stream (switch, permission refused, a note held, a glide, falling silent, a melody won). Not checked: a
human voice, a real microphone, whether the browser's echo cancelling keeps the speaker out of it, and
anything on an iPhone.

---

## 1. The game (the designer's brief)

- A run is a **sequence of caves**. A cave has 4, 5 or 6 crystals, by difficulty (Easy, Normal, Hard).
- A cave is **dark when it appears, but beautiful**: edges glow slightly and impulses of light run along
  them.
- **A press on the cave** makes it play its melody: the crystals shine and sound one by one, each at its
  own resonating frequency, in the melody's order. A melody is every crystal once.
- **The scale** is a strip the player presses and slides along. It sounds for as long as it is held, and
  the pitch follows the place of the finger, like a theremin.
- **The task is to repeat the melody.** Each note has to be held for some time (2 s at first), then the
  player moves to the next one. The move has to be continuous (the finger or mouse button is not let go)
  and quick (1 s at most, at first).
- The right note held: its crystal lights up. A transition that takes too long, or a wrong next note:
  everything goes dark again.
- All crystals lit: they shine very bright and shatter. Lights appear where they stood and bombard the
  back wall of the cave, which opens the passage to the next cave. Then it all repeats.
- Melodies must sound **pleasant and harmonious**.
- Both the theremin and the crystals are synthesised. If the crystals sound bad, the designer will supply
  recorded notes instead.

**Decisions made while building, to be confirmed by the designer:**

- The scale is a **horizontal strip along the bottom**, low notes on the left, high on the right. The
  press is captured: once down, only the finger's x counts.
- **The lower the voice, the bigger the crystal** (`CRYSTALS.PLACE.SIZE_RANK`), like organ pipes. Colours
  say nothing about pitch: they are evenly spread hues from a random start. With ten different shapes the
  hint is a soft one: a thin shape is made longer and a bulky one shorter so they weigh about the same
  (`Crystals.REACH`), and only then scaled by voice.
- The crystal's light **rises from its root to its tip** while its note is held (`Crystals.charge`), so the
  player sees the two seconds pass.
- **The notes of a cave come from one five-note scale** (major or minor pentatonic, a suspended one,
  now and then hirajoshi), in a random key. Any of them sound well together, also while earlier ones
  still ring in the echo. The order prefers small moves, avoids plain runs and mostly ends on the key note.
- **The strip spans 16 semitones**, and its own pitch is drawn anew for every cave, so no place on it
  means the same note twice. Everything sounds between about 370 and 880 Hz, which a phone speaker carries.
  Crystals are at least 2 semitones apart and keep clear of the strip's ends.
- **A crystal sounds like struck glass that goes on singing**; the strip is a nearly pure tone with a
  slow waver once a note is held. Both go through a long cave echo.
- **The title screen's melody is audible**, at half loudness, once the player has pressed anything.

**The rules as built** (`Game.perform`, `CONFIG.RULES`; the designer approved the three marked *):

- A note counts while the strip's pitch is within `TOLERANCE` (half a semitone) of it. Held for the
  cave's hold time without a break, it is done: the crystal stays lit, answers with its note, and the
  next note of the melody is wanted.
- **The hold time is 1 s in the first cave** (the designer found 2 s too long), and so is the time to
  move. Both lose 0.04 s with every cave down to 0.6 s (`RULES.HOLD`, `TRANSIT`: `FIRST`, `STEP`, `LAST`;
  `Game.rule`). The designer approved this for the time to move; shortening the hold the same way is the
  builder's reading of "initially" and is one number to undo (`HOLD.STEP: 0`).
- **Before the first note is done nothing can go wrong**: the player searches the strip freely. No crystal
  but the wanted one ever reacts to the strip, or the notes would be given away.
- After that the finger must stay down. Resting on the note just done costs nothing. * From the moment
  the pitch leaves a note the player has the cave's transit time to reach the wanted one; a line along
  the top of the strip shows the time running out.
- * Leaving the wanted note before its time is up starts its time over, and the same clock.
- * A mistake is the clock running out, the pitch staying on some other crystal's note for `SETTLE`
  seconds (passing over one is fine), or the finger letting go. Everything goes dark, the notes that were
  lit sag and die, a line says which mistake it was, and the melody starts from its first note. The
  finger may stay down and go on.
- All crystals lit: the cave opens (`Game.win`, then `Game.finale`, section 5). The finger has to lift
  before it counts in the next cave (`perf.wait`), where the strip has a new pitch.
- **Notes are lives** (the designer's rule). A run begins with `DIFFICULTY.notes` of them, 7 on every
  difficulty for now, shown as note glyphs along the top: lit while the life is there, an empty outline
  once it is lost. Every lost melody costs one, and they are never given back. With none left the run is
  over (`Game.over`, mode `'over'`): the cave stays dark, every crystal's note sags and dies, and a card
  shows the caves opened, the record, "Sing again" and "Menu". A mistake before the first note is done
  does not exist, so searching for the first note never costs a note.
- **The hint steps aside** (the designer's rule). It shows during the first `UI.HINT_CAVES` (2) caves of
  a run. From the third cave on it is hidden and a ? button appears under the fullscreen button; pressing
  it shows or hides the hint. Messages about a mistake always show. This counts caves of the current run,
  so every new run shows the hint again for two caves.
- **The bonus bubble** (the designer's rule, `bubble.js`, `CONFIG.BUBBLE`). A soap bubble with one note
  and a number inside; the note is drawn beside the number in the glyph and gold of the notes along the
  top, so it reads as a life. Every time the cave plays its melody the number drops by one (`Bubble.listen`, from
  `Game.playMelody`, in a run only); at 0 it pops and the note is lost, so a bubble with 1 is lost on the
  first listen. If it is still there when the last crystal shatters, it pops in the finale and its note
  flies to the notes along the top (`Game.bonus`, `Hud.flyNote`), filling the first empty one; never past
  `DIFFICULTY.notes`. It drifts slowly, floating gently up and down; when a crystal lights up (its melody playing,
  its note held or done) it is drawn to it and rests in front of it, the crystal lit last winning. Lost
  with the run when the last note goes. There is none in the first two caves of a run
  (`BUBBLE.FROM_CAVE`, the designer's rule). From the third on, how often a cave has one and its starting
  number are set per difficulty (`DIFFICULTY.bubble`, the designer's numbers): Easy 50 %, 1 to 3; Normal 40 %, 2 to 3; Hard
  35 %, 2 to 4. *Builder's choice, to be confirmed:* it appears even when no note is missing.
- **Marks on the strip depend on the difficulty** (the designer's rule, `DIFFICULTY.marks`). Easy: the
  melody's first note is marked from the start, every other note once the player has sung it. Normal:
  every note once sung. Hard: no marks at all. A mark stays for the rest of the cave, also after a mistake.
- The light under the finger takes the crystal's colour while the wanted note is being held.

**Played with the voice** (the designer's rule: a switch on the title screen, the microphone asked for
when it is switched on, the sung pitch shown on the strip, the same rules; `mic.js`, `CONFIG.MIC`):

- **The switch** is on the title screen under the difficulty. Switching it on asks the browser for the
  microphone; while it listens the switch shows the loudness and turns gold on a clear note, so the
  player can try it before a run. The line under it says where things stand (listening, refused, no
  microphone). The choice is remembered; after a reload the microphone is asked for again only when Play
  is pressed (`Mic.wake`). Refused or lost in a run: the switch goes off and the strip takes over.
- **The same rules, the microphone in place of the strip** (`Game.update`). A voice heard is the finger
  down, the note sung is the place held, falling silent is letting go. Hold, transit, tolerance, wrong
  notes, marks and notes (lives) are untouched. The theremin is silent: the voice is the instrument.
- *Builder's choice, to be confirmed:* **a voice is heard in every octave.** People do not share a range
  and the strip sounds higher than most of them sing, so only the note counts: a sung A is every A on the
  strip (`Mic.fold`). The strip spans 16 semitones, so the notes of its lowest and highest 4 semitones lie
  on it twice and show **two lights**. Either light on the wanted note counts (`Game.heard`), so two
  crystals an octave apart are the same sung note. It also makes a pitch finder's commonest mistake,
  being an octave off, harmless.
- *Builder's choice:* a voice may drop out for `MIC.GRACE` (0.2 s) and still count as held. No pitch
  finder reads every frame of a voice, so without it "not letting go" could not be kept at all.
- *Builder's choice:* **the microphone is not heard while the cave plays its melody**, nor for
  `MIC.AFTER_MELODY` after it: it hears the cave too, and on Hard the strip would show where the notes
  are. For the same reason a tap on the cave does nothing while a voice is in the middle of the melody.
- The strip only shows: a microphone glyph while it listens, the lights of the sung note, the marks, the
  clock. It takes no presses; they pass through to the cave. The hint and the "let go" message change
  their words (`Hud.text`).

**Asked for by the designer after the first look (settled):**

- **The cave is a wide hall, not a passage.** It must feel like space; the back wall is the important
  part, and the sealed passage in it must always be in plain view.
- **Crystals are diverse.** Each crystal of a cave has a different shape: some slender clusters as at
  first, others thick, globular, pyramidal, diamond-shaped and so on, with proportions drawn at random.
- **The floor is rock.** Uneven, with ledges that stand out, loose stones here and there, boulders with
  smaller stones piled against them.

**Language.** All player-facing text is English (`<html lang="en">`).

## 2. Open decisions

Not settled: ask rather than assume.

- **What else should tighten with the caves.** Only the two times do. The tolerance, the distance between
  notes, the width of the strip and the number of crystals stay the same in every cave.
- **How long the finale may be.** It takes about 8 seconds in every cave (`CONFIG.FINALE`). It could be
  shortened for later caves, or made skippable with a tap.
- **How strict the pitch is.** `RULES.TOLERANCE` is half a semitone either side, about 11 px on a phone.
  It was chosen for fingers, not tested on one.
- **How strict the pitch is for a voice.** The same half semitone. A finger can rest; a voice wavers by
  about that much, and the smoothing (`MIC.SMOOTH`) only evens out part of it. If singing proves too hard,
  the candidates are a wider tolerance for the voice or more smoothing. Records are shared between voice
  and strip today.
- **Echo cancelling** (`MIC.ASK`). On: the browser removes the game's own sound from what the microphone
  hears, at some cost to the voice. Off would be cleaner on headphones and wrong on a speaker, where a
  ringing crystal next to the voice can hide it. Untested on real devices either way.
- **Records and scoring.** The record is the deepest cave opened per difficulty (`Results.reach`, written
  in `Game.win`). There is no score beyond that. Mistakes are also counted per cave (`state.fails`) but
  shown nowhere.
- **Whether notes ever come back**, for instance one per opened cave. Today they do not, so with the
  times shortening every run ends sooner or later.
- **Whether the hint should stay away for good** once a player has opened two caves in any run. Today it
  comes back at the start of every run.
- **Music.** A background track would fight the melodies. Proposal: none, or a quiet drone in the cave's
  key (which would also help the ear find the notes, so it is a difficulty decision too). Until this is
  settled there is no music, and the sound button's "music off" state sounds the same as "on".
- **Recorded crystal notes.** If the synthesised voice is not good enough the designer will supply
  recordings. They would replace the body of `Synth.ring` only: one note per semitone of the range, or a
  few notes repitched. Files would be played with plain `<audio>` or decoded; decoding needs http.

## 3. Hard rules

- **No build, bundler, transpiler or npm.** The files in the repo are the files that ship.
- **No `import`/`export` in our files.** Plain `<script defer src>` tags in dependency order; a module
  is a global `const` (`Game`, `Cave`, `CONFIG`...), as in the sibling games.
- **three.js is vendored** in `lib/three.module.min.js` (r170, MIT licence in `lib/three.LICENSE`) and loaded
  through one bridge in `index.html` (import map + a module that puts it on `window.THREE`), exactly as
  `../game8` and `../game9` do. No CDN. Since r160 three ships only as an ES module, so the page needs an
  http server, not `file://`. To upgrade, replace the file in `lib/` (the sibling games hold identical copies).
- **Balance and tuning live only in `js/constants.js`.** No gameplay number anywhere else. Exceptions:
  the proportions of the crystal shapes (`Crystals.TYPES`, next to the code that builds them) and the
  bodies of the GLSL shaders.
- **No `setTimeout` for game timing.** Time comes from the frame loop through `Tween`.
- The game sits in the portal's iframe (`../app.js`), found by its folder name and `<title>`.
  **No imports from sibling games.** Shared things (wordmark, buttons) are copied in per
  `../branding.md` and `../buttons.md`.
- `index.html` must not contain an `<svg>`: the mini-app validator flags `<svg>` next to `<script>` as
  XSS. The logo and icons are injected from `chrome.js`.
- **Sound is synthesised with the Web Audio API** (`synth.js`). This departs from the sibling games'
  "plain `<audio>` only" rule, and it has to: a pitch that follows the finger cannot be played from files.
  Synthesis fetches and decodes nothing, so the reason for that rule (decoding is blocked on `file://`)
  does not apply. Effect sounds that are files stay plain `<audio>`.
- **Musical numbers are tuning too**: scales, ranges and the recipe of each voice are in `constants.js`
  (`MELODY`, `SYNTH`, `VOICE`, `THEREMIN`). `VOICE` is the crystal's voice; the player's voice is `MIC`.
- **The microphone is only ever analysed.** Its stream ends in an `AnalyserNode` behind a silent gain:
  nothing of it is played back, stored or sent anywhere, and it is opened only by the player's switch
  (or by Play, once the switch has been on). It needs https or localhost, and inside someone else's page
  an `allow="microphone"` on the iframe; the portal is the same origin, so it needs nothing.

## 4. Files and load order

The order of the `<script>` tags in `index.html` matters. Files only declare things at the top level;
everything that touches THREE runs from `Main.boot()`.

| File | Module | What it owns |
|---|---|---|
| `constants.js` | `CONFIG` | ALL balance and tuning: layout, camera, difficulty, the cave's shape, the look of rock, crystals and dust |
| `util.js` | `Util` | maths, easing, seeded generator, value noise in 1 to 3 dimensions, colours, the glow texture |
| `tween.js` | `Tween` | a minimal tween engine on game time (the same file as `../game9`) |
| `glsl.js` | `GLSL` | shared shader uniforms, GLSL chunks and the material factories: rock, crystal, dust |
| `stage.js` | `Stage` | renderer, scene, camera, resize, the `--u` unit |
| `cave.js` | `Cave` | the cave's shape as functions; the walls, the floor, stalactites and stalagmites, loose stones; the plug that seals the passage, its cracking and bursting |
| `crystals.js` | `Crystals` | where the crystals grow, the ten shapes and the primitive they are built from, their glow, their shattering, the lights they leave, and the light they cast on everything |
| `fx.js` | `Fx` | the dust, the sparks of every burst, the wisp that leads through the passage, the camera shake, the full-screen flash |
| `bubble.js` | `Bubble` | the bonus bubble: its soap-film shader and number sprite, drifting and being drawn to lit crystals, its countdown and pop |
| `camera.js` | `Rig` | the camera: its rest pose with drift and mouse lean, the pose the finale gives it, the shake |
| `melody.js` | `Melody` | the music of a cave: the strip's pitch, one note per crystal, the order they sound in. No sound |
| `synth.js` | `Synth` | every sound of the cave, with Web Audio: crystal notes, the theremin, the sounds of a mistake and of the finale, the cave's echo, the master volume |
| `sfx.js` | `Sfx` | the interface's two sounds, hover and click, from files (`assets/sfx/`) with plain `<audio>` |
| `mic.js` | `Mic` | playing with the voice: the switch's state, the microphone, the pitch finder, a voice being "on", the sung note folded onto the strip |
| `game.js` | `Game` | the state of a run and the rules: mode, cave number, seed, the tune, the cave's times; playing the melody; what the player sounds (strip or voice); singing it back (hold, clock, mistakes); the finale's sequence |
| `hud.js` | `Hud` | cave number, the notes (lives), hint and messages and when the hint shows; on the strip: the lights under the finger or of the sung note, the marks, the clock, the microphone glyph; the dark between two caves; the end-of-run card |
| `results.js` | `Results` | the deepest cave per difficulty and the last difficulty, in `localStorage` |
| `chrome.js` | `Chrome` | Xsolla wordmark and the sound / exit / fullscreen buttons; every icon, the microphone's included |
| `title.js` | `Title` | the title screen, with the "Play with voice" switch |
| `input.js` | `Input` | the strip (`down`, `u`), the press on the cave, the mouse lean, Enter |
| `main.js` | `Main` | entry point, init order, main loop, `window.__dbg` |

## 5. How the picture is built

**The cave lies along -z**: a narrow entrance the camera stands in (z about 10, 5.6 m above the floor), a
wide hall (about 27 m across, 17 m high, z = 4 to -19) and a back wall (z = -19 to -23.5) with the passage
to the next cave in it. The camera looks slightly down across the floor at the back wall, about 31 m away.
The picture is, top to bottom: ceiling with stalactites, back wall, floor, the strip. The passage is sealed
by the **plug**, a separate mesh: that is the wall the finale will break. The entrance's arch shows at the
top of the picture and frames the hall.

**Shape first, mesh second.** `Cave.shape(z)`, `radius(theta, z)`, `floor(x, z)`, `point(theta, z)`,
`normal(theta, z)` and `inside(x, y, z)` describe the cave as pure functions of a seed. The cross-section
is an ellipse, blended along z between three of them (`CAVE.ENTRY`, `HALL`, `NECK`), with noise for relief
and alcoves and a wandering centre line that takes the passage off-centre. The meshes are those functions
sampled on jittered grids, and the crystals are placed against the same functions, so what is placed is
what is drawn. A cave is fully determined by its seed (`Game.state.seed`).

- **Spread by surface, not by z** (`Cave.zAt`, `kAt`). Where the cave closes, a lot of wall shares a
  little z. Rings of the wall mesh and candidate places for crystals are spread evenly along the surface,
  or the back wall would get a handful of long thin triangles and almost no crystals.
- **The back wall needs its own relief** (`CAVE.WALL_ROUGH`). The radial noise moves points within a wall
  that faces along the cave, so there the relief pushes along z instead.
- **The floor is its own mesh** (`Cave.ground`, `CAVE.FLOOR`): a finer grid than the walls, with slow
  swells, a noise cut into steps (flat-topped ledges with steep risers) and fine roughness. The walls
  continue under it out of sight.
- **Loose rock** (`Cave.stones`): icosahedra with every corner pushed in or out, stretched, flattened or
  stood on end, partly sunk. Boulders have smaller stones piled against them (`PILE`).

**Crystals are placed on screen.** `Crystals.place` tries several hundred random points of the rock seen
through a fixed "design" camera (the rest pose at 9:16). A candidate must be wholly in view (above the
strip and the hint, out of the buttons' corner), not pointing at the viewer, in clear sight, and clear of
the passage both in the cave and in the picture. The one farthest on screen from the crystals already
placed wins. So every cave shows all its crystals, apart from each other. A crystal grows along the rock's
own normal, tilted at random (`PLACE.TILT`; broad shapes less, `Crystals.UPRIGHT`). Stalactites and loose
rock that would stand in front of a crystal or of the passage are left out (`Crystals.hides`).

**Ten shapes, one primitive.** `Crystals.solid` builds a column with any number of sides whose outline is
a list of rings, closed at either end by a point or a flat cut, optionally squashed, twisted and skewed.
Every shape in `Crystals.TYPES` is a few of those: `cluster`, `spray`, `pillar`, `globes`, `pyramid`,
`diamond`, `scepter`, `cubes`, `twin`, `rose`. The types are shuffled per cave, so no two crystals of a
cave share a shape. A new shape is a new function there; `grow()` scales whatever it builds to the exact
height.

**Any screen keeps the 9:16 view.** In a window `#wrap` is a 9:16 box. In fullscreen on a portrait screen
it is the whole screen: a taller screen widens the camera's vertical angle so the horizontal one stays
(`Stage.fovFor`), a wider one simply shows more at the sides. Either way the 9:16 view the crystals were
placed for is inside the picture.

**The crystals are the only lights.** There are no three.js lights. `GLSL.U` holds every crystal's
position, colour and brightness; the rock, the dust and the crystals' own materials read those uniforms,
and `Crystals.update` writes them each frame. Lighting a crystal relights the cave by changing a number.

**Edges are drawn in the fragment shader** from barycentric coordinates (attribute `aBary`), not as
lines: even width in pixels on any screen, and an impulse can run along them.
- **Rock**: faceted (the normal is the triangle's own, from screen-space derivatives). Every edge has a
  faint sheen. Around each crystal's root the edges take its colour, and impulses run outward from it
  (`ROCK.WEB_*`, `WAVE_*`). That web is what the dark cave looks like. Facets only a few pixels across
  (the far floor, grazing views) lose their edges (`ROCK.EDGE_LOD`), or they would be all edge.
- **Crystal**: nearly black glass with a rim, glowing edges, an impulse running root to tip. The
  diagonals of the side faces are hidden (a component of `aBary` fixed at 1). Three numbers drive its
  light: `uLit` (lit for good), `uFill` (light rising while the note is held), `uFlash` (sounding now;
  it also trembles).
- **Dust**: points whose drift is computed in the vertex shader; they pick up the colour of the crystals
  near them.

**Shattering happens in the vertex shader** (`GLSL.BURST`, attributes from `GLSL.shards`). Every triangle
knows its own middle and a random direction; with a uniform counting the seconds since the shatter, each
one flies off on its own, tumbling, slowed by the air, falling and shrinking to nothing. Nothing is
rebuilt and there is no physics. Crystals use it (`uBurst` on their material), and so does the plug, which
has its own copy of the rock material for it (`GLSL.rock(true)`).

**The finale** (`Game.finale`, `CONFIG.FINALE`) is one `async` sequence on game time, about 8 seconds:

1. Every crystal shines its brightest while the choir's notes run up from the lowest.
2. They shatter one after another, in the melody's order. Where each stood a light is left: the
   crystal's slot among the cave's lights now follows `c.pos` and `c.power` (`Crystals.shatter`).
3. The lights fly at the back wall in the same order, each on a bowed path, trailing sparks. Each strike
   makes the plug's cracks glow further (`Cave.crack`) and sounds that crystal's note with a thump, so the
   wall is broken by the melody.
4. The plug bursts (`Cave.breakPlug`). One light gathers in front of the passage: the **wisp** (`Fx.wisp`),
   which has its own slot in the shaders so that it can outlive the cave.
5. The camera flies into the passage behind the wisp and the picture goes dark. The way is the line of
   sight from the rest pose to the passage, which `Crystals.hides` already keeps clear of rock, so
   nothing has to be steered around.
6. In the dark the next cave is made (`Game.newCave`). The camera drifts into place from a little back in
   the entrance, the wisp flies into the new hall, shows it for a moment and goes out.

Leaving the run is the only thing that interrupts it: `Game.stop` clears the tweens, so the sequence never
resumes, and every step also checks `Game.run`. A cave left in the middle of its opening is replaced by a
fresh one behind the title screen.

**No post-processing.** Glow is an additive sprite behind each crystal; the vignette is DOM. One render
pass per frame. Colours are in display space: the shaders write them out untouched.

**Interface.** All DOM over the canvas, sized in `--u` units: one design pixel of a 720 x 1280 layout, set
on `#wrap` by `stage.js`.

## 6. Frame order

`Main.update(dt)`: `Tween` (the finale's sequence moves things first) > `Mic.update` (what is sung, if the
microphone is listened to) > `Game.update` (the rules; it also
tells the synth whether the strip is held and at what pitch) > `Crystals.update` (glow, shards, the light
cast) > `Cave.update` (the plug) > `Bubble.update` (reads the crystals' glow) > `Fx.update` (sparks, the wisp, the shake) > `Rig` (camera) > `Hud` > `Title` (its switch shows what the microphone hears).
`Main.frame` then renders.

## 7. Music and sound

**The tune** (`melody.js`, `CONFIG.MELODY`). `Melody.make(n, rnd)` returns
`{ mode, low, tonic, notes, order }`: `low` is the pitch of the strip's left end, `notes[rank]` the note of
the crystal of that rank (lowest first), `order` the melody as ranks. Pitches are MIDI note numbers
(69 = 440 Hz, one unit = a semitone). `Game.newCave` gives every crystal its `midi` and turns `order` into
crystal indices (`Game.state.order`). The strip maps evenly in semitones: `Melody.midiAt(tune, u)`.

**The synthesiser** (`synth.js`). Everything the cave sounds is Web Audio nodes, not files.

```
crystal notes, theremin --> dry ----------------------------------> master --> compressor --> out
                        \-> send --> short delay --> cave echo --/
```

- **A crystal note** (`Synth.ring(midi, hold, level)`, `CONFIG.VOICE`): the strike is five sine partials at
  the uneven multiples of a wine glass (1, 2.32, 4.25, 6.63, 9.38), the higher ones dying sooner. Under
  it the pure note swells in, sung by two voices a few cents apart, held for `hold` seconds and then
  released. The nodes are made per note and free themselves.
- **The theremin** (`Synth.sing(on, midi)`, `CONFIG.THEREMIN`): one oscillator that always runs, with a
  few soft overtones. Pressing the strip opens its gain; the pitch glides after the finger; a waver fades
  in once a note is held. `Game.update` calls it every frame.
- **The cave echo** (`CONFIG.SYNTH.REVERB`): a convolution with a generated four-second burst of noise
  that fades and grows duller, after a few early echoes.
- **Sounds that are not notes** (`CONFIG.CUES`), all built from sine tones and filtered noise:
  a mistake (`Synth.droop`: the lit notes sag and die), a crystal shattering (`Synth.shatter`: a hiss and
  a scatter of tiny high notes), a strike on the wall and the wall bursting (`Synth.boom`: a low thump and
  a rumble), the flight (`Synth.whoosh`). The thumps are mostly below what a phone speaker carries; the
  rumble is what is heard there.
- **Timing of the melody** comes from the frame loop (`Tween.wait` in `Game.playMelody`), like everything
  else. Notes are a frame or so loose, which a slow melody does not show.

**The buttons** (`sfx.js`, `CONFIG.SFX`) are the one thing played from files: `assets/sfx/ui_click.mp3` and
`ui_hover.mp3`, copied unchanged from `../game9` (which took them from `../game8`), so the portal's games
answer a press alike. Plain `<audio>` with a small pool, caught by delegation on every `<button>`. They
follow the sound button like everything else.

**When it sounds.** Browsers give no sound before the first press, so the audio context is made on it
(`Synth.unlock`, which listens to every kind of press, since a touch only counts when it lifts). It
sounds while the sound button is not "off" and the page is visible; a hidden page suspends the context.
On an iPhone `navigator.audioSession.type = 'playback'` keeps the ring/silent switch from muting it.

**The microphone** (`mic.js`, `CONFIG.MIC`), only when "Play with voice" is on.

```
microphone --> high-pass --> low-pass --> analyser --> silent gain --> out
```

- It is read through the synthesiser's own audio context, which therefore keeps running while the
  microphone is listened to, also with the sound button "off" (`Synth.sync`).
- **The pitch** (`Mic.pitch`) is found by YIN: every frame the analyser's last 2048 samples are compared
  with themselves shifted by every lag, and the bottom of the first clear dip is the period. A sound
  that is too quiet (`LEVEL`) or agrees with itself nowhere (`CLEAR`, `LOOSE`) has no pitch. Under half
  a millisecond per frame.
- **A voice is "on"** (`Mic.hear`) once a pitch has lasted `ONSET`, and stays on through gaps under
  `GRACE`. Readings are compared within the octave, the middle one of the last three is taken, and the
  pitch shown follows it at `SMOOTH`.
- **Folding** (`Mic.fold`): the sung note at every place it has on the strip, one or two. `Game.heard`
  picks the one the rules read: the wanted note's place, else the place of the note just done, else
  another crystal's.
- **What the browser is asked for** (`MIC.ASK`): echo cancelling on, so the speaker is not heard back;
  noise suppression and automatic gain off, because they wear a held note down. On an iPhone the audio
  session is switched to `play-and-record` while the microphone is open and back to `playback` after.

**Checking it without ears.** Connect an `AnalyserNode` to `__dbg.Synth.master` and read the loudest
frequency after `__dbg.Synth.ring(69, 3)` (expect 440 Hz) or `__dbg.Synth.sing(true, 76)` (659 Hz; freeze
the loop first, or the next frame switches it off again). That shows pitch and level, not beauty.

## 8. Branding and buttons

`chrome.js`, with values copied from `../branding.md` and `../buttons.md`. The Xsolla wordmark is on the
title screen only, top left. The button column is top right: sound (three states, remembered) and
fullscreen everywhere, exit only in a run, with fullscreen moving up into its slot on the title screen.

Deviations, each for a reason:
- A fourth button of this game's own, the ? under fullscreen (`../game8` has one too, and the glyph is
  taken from it). It exists only in a run, from the third cave on, and toggles the hint.
- The sizes are in `--u` units so the buttons scale with the game: the spec's 30 px belongs to a 640-high
  portrait layout, so here the button is 56 design px, floored at 28 real px.
- In a run the column gets a dark backing (`#chrome.on-scene`), because a lit cave is bright behind it.

## 9. Running and debugging

three.js is local (`lib/`), so no internet is needed.

- From the repo root: `../.claude/launch.json` has `all-games` (python, port 8934) and `all-games-ps`
  (PowerShell, port 8935, sends `Cache-Control: no-store`). The game is at `/game10/index.html`.
- From this folder: `.claude/launch.json` has `game10` (python, port 8092) and `game10-ps` (PowerShell,
  port 8093).

The PowerShell servers serve one request at a time and have no range requests (see `../game9/CLAUDE.md`).

`index.html?fill` shows the fullscreen-on-a-portrait-screen layout without real fullscreen: open it in a
window taller than 9:16.

`window.__dbg` (switch off with `CONFIG.DEBUG.EXPOSE`):

| What | Why |
|---|---|
| `step(n)` | run n frames by hand (a preview pane may throttle `requestAnimationFrame`) |
| `freeze(true)` | the world stands still, frames are still drawn: for screenshots |
| `cave()` | build another cave in the current mode; returns its seed |
| `light(i, on)`, `all(on)`, `charge(i, v)` | light crystal i for good, light them all, set the rising light (0..1) |
| `open()` | in a run: open the cave now, as if its melody had been sung (the finale, without touching the records) |
| `S` | the run's state (`Game.state`): `S.seed`, `S.tune`, `S.order`, `S.cave`, `S.mode` |
| `Synth.ring(69, 1)`, `Melody.make(5, Math.random)` | one crystal note (after a press on the page); a fresh tune to read |
| `S.perf`, `S.marks`, `S.fails`, `S.won` | the player's progress through the melody (`Game.freshPerf` lists the fields) |
| `S.notes`, `Game.fail('slow')` | lives left; lose a melody now (seven times ends the run) |
| `bubble(n)`, `Bubble` | a bonus bubble with the number n in this cave; its state (`alive`, `count`, `pos`) |
| `voice(midi)`, `Mic` | play with a pretended voice, no microphone opened: a pitch as a MIDI number in any octave, `0` for silence, `null` to end it. `Mic.on`, `Mic.midi`, `Mic.state` |

`../title_pictures/game10.jpg` (the portal card, 1254 x 1254 like the others) is a render of the game
itself with the name drawn over it, not key art. It was made in the page: a six-crystal cave with every
crystal lit, the renderer set to a square at a 64 degree angle from the rest position looking a little
up, so the dark entrance arch is behind the name; the frame copied to a 2D canvas, the name drawn in the
title screen's gradient, and the JPEG posted to a throwaway local listener that wrote the file. The
portal crops the picture to 4:3, so the name sits below the top eighth.

To play a note without a finger, set the input and step the frames:
`Input.down = true; Input.u = Melody.uOf(S.tune, Crystals.list[S.order[0]].midi); step(125)` holds the
melody's first note for just over two seconds. `Input.u = 0` is never a crystal's note. Freeze the loop
first (`freeze(true)`), and set `Input.down = false` when done.

To sing a note without a voice: `voice(0); step(30)` (silence first: a voice already sounding when a cave
appears has to stop before it counts), then `voice(Crystals.list[S.order[0]].midi - 24); step(75)` holds
the first note two octaves down. To test the real path without a microphone, replace
`navigator.mediaDevices.getUserMedia` with a function that returns the stream of an oscillator connected
to `Synth.ctx.createMediaStreamDestination()`, then click the switch.

`step(n)` is synchronous, so an `async` sequence (the melody, the finale, `Game.bonus`) gets no further than
its first `await` until the script yields. To step through one, yield between frames:
`for (let i = 0; i < n; i++) { step(1); await new Promise(r => setTimeout(r, 0)); }`.
| `Game.start('hard')`, `Game.stop()` | a run without the title screen, back to it |
| `Cave`, `Crystals`, `GLSL`, `Stage`, `Rig`, `CONFIG`... | every module |

To try a look without reloading, change a material's uniform, for example
`__dbg.Cave.mat.uniforms.uWebR.value = 9`, then put the number into `constants.js`.
