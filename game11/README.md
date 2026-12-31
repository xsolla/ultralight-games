# Rogue Dice Caves

Built stage by stage as described in `Rogue_Dice_Caves_GDD.md`, section 14.
A stage starts only after the author approves the previous one.

| Stage | Status |
|---|---|
| 1. Cave Lab | Approved (all four biomes) |
| 2. Monster Lab | 10 monsters approved, 4 newer ones (Crystal Lizard, Pale Witch, Lava Cobra, Snow Gremlin) to be approved |
| 3. Battle prototype | Approved; balance numbers tuned after Stage 4 |
| 4. Labyrinth prototype | Approved |
| 5. Full game | Approved (first set of sounds in place) |
| 6. Content and balance | In progress: the choice of the next biome is approved, music is connected, waiting for approval |
| 7. Polish and release | Not started |

## Run

Open `index.html` directly from disk to play the game. `tests.html` links to all lab pages
(it is not deployed). No server is needed.
three.js r160 is stored in `lib/` (classic script build).

## The game

`index.html` opens the title screen. The main button depends on the progress: Play (level 1),
Continue (an unfinished labyrinth) or Next adventure (choose the next level or a lower one).
Progress is saved in the browser after every change in the labyrinth. A battle is saved as
it was before the fight. The exit button in the labyrinth leads back to the title screen.
It works in a battle too; that battle then starts over.
`quality=low|medium|high` in the URL overrides the setting.

- `node labs/tests/game-ui-test.js <folder>` uses the title screen, levels, saving and settings in Edge by touch.
- `node labs/tests/title-cards-test.js <folder> [wide | small | tablet] [calm]` checks and pictures the four cards on the title screen.
- `node labs/tests/title-test.js <folder>` plays every scene of the monsters on the title screen with every monster.
  With a scene, monsters and seconds it only takes pictures: `duel spider,hound 1,3,5`.
- `node labs/tests/pixel-test.js [caves] [views] [soft]` draws many caves on the real graphics card and looks for
  broken pixels, which show up as glowing strings or spots. `soft` draws without a graphics card.
- `node labs/tests/collection-test.js` checks rarity chances, copies, Stardust, deck swaps and saving.
- `node labs/tests/health-test.js <folder> [wide]` checks health that lasts from level to level and pictures its animations.

The chest shows three cards. They are saved until one is taken, and the bonus card for visiting every
cave is added at once. In My Deck a card is always swapped for one of the same kind, so the deck
cannot become invalid. A labyrinth in progress keeps the deck it was started with.

After the treasure the wall behind the chest falls and three ways open: the middle one keeps the
biome, the other two lead to two random other biomes. The title screen comes after the choice, and the
next labyrinth is in the chosen biome. Level 1 is always in the Crystal Caves.

- `node labs/tests/fork-test.js <folder> [wide] [caves per biome]` checks the three ways, their saving and the
  memory of the graphics card, and pictures them in every biome.

Level 1 shows short hints, each once (`js/ui/hints.js`). The switch in the settings turns them off;
turning it on again shows them all from the start. The settings also save the progress to a text
file and load it back. The graphics quality and other settings are not taken from the file.

## Sounds

`assets/sfx/<name>.mp3`; the list with the moment each one plays is in section 12.2 of the design document.
To replace a sound, put another file under the same name. Volumes are in `js/audio/sfx.js`.

- `node labs/tests/sound-test.js` checks that every sound has a file, a use in the code and a line in the document.
- `node labs/tests/make-sfx.js` makes the sounds that no other game has: an opening door, cards that shine, the wind that takes them and shields that clash (Windows only).
- `node labs/tests/door-test.js <folder> [level] [ahead|right|left] [wide] [gpu]` opens a door step by step and takes pictures.
- `node labs/tests/fx-test.js <folder> [bomb|charge|smoke|run] [ahead|right|left] [biome] [wide] [low] [calm] [soft]` sets off a bomb, a small charge or a smoke bomb (`smoke` goes back, `run` breaks through) step by step, checks that nothing is left of it and takes pictures.
- `node labs/tests/chest-test.js <folder> [level]` checks the treasure chest and pictures all its color sets, closed and open.
- `node labs/tests/stamp.js` gives every style sheet and script in `index.html` the code of its content (`?v=1a2b3c4d`).
  **Run it after changing anything in `css/`, `js/` or `lib/`, before publishing.** Without it a phone may keep an old
  style sheet and run new scripts with it. `battle-test.js` fails while a code is out of date.
- `node labs/tests/wind-test.js <folder> [wide] [calm] [low]` plays a round step by step and checks how the cards of both sides are used: shine, wind, then the effects. Takes pictures.
- `node labs/tests/gear-test.js <folder> [biome] [low] [id]` pictures all weapons and armor: on the floor as the player sees them, and from near on every side. With an id it shows that one large.
- `node labs/tests/sound-info.js <file or folder>` measures length, silence at the start and loudness.
- `node labs/tests/copy-sfx.js` copies the first set from the other games. Files already there stay, unless `again` is added.

## Music

`assets/bgm` has a title track, an exploring and a battle track for each biome, and the treasure track.
Section 12.1 of the design document says what plays where. Files, volumes and the length of the
cross-fade are at the top of `js/audio/music.js`. The sound button goes from everything to no music to silence.

- `node labs/tests/music-test.js` checks the files, the cross-fades, the kept place of the exploring music and the treasure in Edge.

## Cave Lab

Controls (GDD 14.2): new random cave, cave by seed, biome, passages on/off,
quality (auto/low/medium/high), screen proportions, frame rate counter,
screenshot with the seed. Game states: locked door in 5 key colors, cracked
wall, bomb glow, bomb opening, glowing eyes (regular and elite), floor items,
treasure chest, monster area.

Look around: drag sideways with a finger or the mouse to turn smoothly. When
you let go, the view snaps to the nearest of forward, right, back and left.
Left/Right, A/D, Q/E and the turn buttons turn by 90°. Walk with Up/W into the passage you face, or tap any visible
passage. Go back with Down/S, a swipe down or the Back button. First visits
fly in about 1.2 s, returns in about 0.5 s. Add `face=L` (or `R`, `B`) to the
URL to start turned.

URL options for shared links and tests, for example:
`labs/cave-lab.html?seed=777&pass=LR&door=amber:L&eyes=R:3&item=key:green&chest=1&crack=F&bomb=1`

Built biomes: Crystal Caves (the standard) and Mushroom Grottoes (`biome=mushroom`):
glowing mushrooms on the floor and walls, hanging roots with glowing tips,
rising spores, moss on the rock and a giant mushroom landmark. Ember Depths
(`biome=ember`): dark basalt, a lava pool, lava streams on the floor, lava
veins on the walls, hot glowing stones, rising sparks, heat haze near the
floor, fire crystals and a lava fall landmark. Frozen Hollows
(`biome=frozen`): polished blue ice walls with snow on the ledges and frost
glitter, glowing icicle clusters, falling snow dust, ice crystals in white,
pale blue and pink, a frozen pool and a frozen waterfall landmark.

## Monster Lab

`labs/monster-lab.html` shows monsters on the battle spots of a real cave
(GDD 14.3). Controls: monster, group size, biome, cave seed, the six
animations (appear, idle, attack, block, damage, death), one after another or
together, repeat, slow motion (×0.5, ×0.25, ×0.1, paused), turning around the
group (drag sideways or the ↶ ↷ buttons, Front to go back), zoom (scroll,
pinch or slider), the monster's eyes in the dark passage, quality,
proportions, frame rate counter and screenshots. Tap a monster to hit it.
Keys 1–6 play the animations.

URL options, for example:
`labs/monster-lab.html?monster=slime&n=3&seed=4242&anim=attack&speed=0.25&orbit=90&zoom=0.6&eyes=1`
(`t=1.2` fast-forwards the scene and `hold=1` freezes it there, for screenshots).
`crack=1` makes the Deep Spirit crack the screen on every attack.

Built so far: **Cave Slime**, a see-through
glowing jelly with a heart, a swallowed crystal shard, rising bubbles, big
glossy eyes and a small mouth. **Crystal Spider** (`monster=spider`): dark
glossy chitin with glowing crystals on its back and knees; eight legs move by
inverse kinematics, so the feet stay planted and step in two alternating
groups of four. **Stone Golem** (`monster=golem`), the first elite: boulders
held together by glowing cracks, in the colors of the current biome; it falls
apart into loose stones. **Spore Puff** (`monster=puff`): a floating puffball
inside a cloud of glowing spores. **Mushroom Shaman** (`monster=shaman`): draws
a sigil, throws a bolt from its staff and blocks with a glowing shell.
**Ember Bat** (`monster=bat`): wings with smouldering edges, rebuilt every frame
from their bones; it dives to attack and blocks by wrapping itself in its wings.
**Magma Hound** (`monster=hound`): cooled lava with glowing cracks and a burning
mane; its paws stay planted and step in diagonal pairs. **Frost Wisp**
(`monster=wisp`): a ghost in a waving see-through shroud; its ice shards fly as
three quick strikes and lock into a shield. **Ice Crab** (`monster=crab`):
shuffles sideways, guards with the small claw and punches with the big one.
**Deep Spirit** (`monster=spirit`), the second elite: a masked, antlered spirit
in a cloak of stars with floating hands and a turning halo, in the colors of the
current biome. Its two balls of light fly out of the scene and hit the player's
screen; in 20% of attacks the second one cracks it, and the crack closes again
after about 2.7 s. **Crystal Lizard** (`monster=lizard`): a scaly beast with a
sail of crystals; five of them lift off, take aim and fly at the player's screen,
then grow again. **Pale Witch** (`monster=witch`): three death caps on one root,
the tall one with eyes; she tears slices off her caps and throws them, and lays
the caps together as a shield. **Lava Cobra** (`monster=cobra`): coils of
obsidian scales with melt between them and a burning hood; it bites. **Snow
Gremlin** (`monster=gremlin`): fur made of thin shells, huge eyes, a smile drawn
tooth by tooth; it packs a snowball and throws it at the screen.

`node labs/tests/monster-test.js <out.jpg> <monster> [columns=6] [n=1] [orbit=0] [zoom=1] [idle:2 attack:0.4 ...]`
plays every animation of one monster on the real graphics card, looks for errors and puts
the chosen moments into one picture.

## Battle prototype

`labs/battle-lab.html` plays one battle (GDD 5 and 14.4). Choose the enemy, group
size, level, deck, weapon and armor, then start. Tap or drag a card to play it,
hold it to read the full text. After the roll, tap a card to put the lit die on
it, or drag dice; the expected result updates at once. Tap a monster to choose
the target. Tap the cave to speed up what is playing.

URL options: `enemy=slime n=2 level=1 deck=starter|strong|legendary|random`
(or 12 card ids: `deck=A01,A02,…`) `weapon=dagger armor=vest seed=123 biome=ember
quality=high start=1`. For screenshots: `auto=1` (cards are chosen), `auto=2`
(everything is), `place=1` (dice are placed), `first=player|enemy`, `t=6`, `hold=1`,
`light=spot|duel|back|torch|orbit|floor|storm|heart|golem|spirit` (the light of the fight).

Tests:
- `node labs/tests/battle-test.js` checks every card, every piece of gear, the
  round flow and 400 random battles; add `sim` for battle length and win rates.
- `node labs/tests/critter-test.js [caves]` checks the small creatures (never in the rock, flee, come back) and that nothing blocks the way through the tunnels.
- `node labs/tests/fight-light-test.js [caves]` checks the light of a fight: every scheme in every biome, the change there and back, the flashes of hits, reduced motion.
- `node labs/tests/clash-test.js <folder> [wide] [calm]` checks and pictures the shield clash: stronger, weaker, equal, and a kill.
- `node labs/tests/battle-ui-test.js <folder>` plays a battle in Edge by touch.
- `node labs/tests/balance-sim.js [N] [levels] [grow|starter|both]` plays N whole labyrinths per level
  without graphics and prints win rates and battle length; `battles [N]` does single battles.
  `career [N] [levels] [least]` plays level after level with lasting health.
  `biomes [N] [levels]` compares the four biomes on the same levels.
- `labs/tests/cards.html` shows every card in every size and marks text that does not fit.

How unclear rules were read: "not hit by this strike" means not hit by the Base;
if the chosen target dies, the remaining triggers go to the weakest enemy; the
weapon bonus is added before Thousand Crystals halves; armor applies to every
hit before Block, and a hit never drops below 1.

## Labyrinth prototype

`labs/labyrinth-lab.html` plays a whole labyrinth (GDD 3, 4 and 14.5) with real battles
and the deck chosen at the start. Drag sideways to turn, tap the
passage in front of you to walk, swipe down or press Back to return. Tap a slot to
use or put down what is in it. The small map opens the whole one.
Keys: Left/Right or A/D turn, Up or W walks, Down or S goes back, F fight, M map, 1–4 slots, Esc.

Meeting monsters is a standoff first: potions and smoke bombs work, and Fight! moves the
camera up and starts the battle in the same cave. Elites start it themselves.

URL options: `level=5 seed=123 deck=starter|strong|legendary reveal=1` (the whole map) `quality=high start=1`.

Tests:
- `node labs/tests/labyrinth-test.js [N]` generates N labyrinths for each of 25 levels
  (default 200), checks the 80% rule, and finishes each one twice: as a careful player
  and as one who wastes bombs and scatters keys. `show <seed> <level>` draws one.
- `node labs/tests/labyrinth-ui-test.js <folder> [controls|battle|deep]` walks labyrinths in Edge by touch.

How unclear rules were read: extra bombs (1 from level 2, 2 from level 11) lie only
behind the last cracked wall, or they would break the 80% rule; a cave has at most one
obstacle; a second cracked wall is always behind the first; the small charge appears
after any bomb or key is used, if the way on is closed by a cracked wall and no bomb is
left within reach. Slipping past monsters with a smoke bomb never takes the last health point.

## Code

- `js/game.js` — joins the title screen, the labyrinth and the saved progress
- `js/core/save.js` — progress in the browser's local storage
- `js/audio/sfx.js` — sound effects and their volumes
- `js/audio/music.js` — music, cross-fades and volumes
- `js/core/collection.js` — treasure, copies, Stardust and deck swaps (no three.js)
- `js/ui/prizeView.js`, `deckView.js`, `css/cards.css` — the treasure screen and the deck editor
- `js/ui/titleView.js`, `stoneText.js`, `css/title.css` — the title screen and its carved letters
- `js/ui/titleGuests.js` — the monsters that visit the title screen
- `js/ui/titleCards.js` — the four cards, one of every rarity, that the wind takes there
- `js/ui/blood.js` — the red particles that carry health to a bar or break out of it
- `js/ui/cardWind.js` — the used cards shine and a wind carries them to the center of the screen
- `js/ui/shieldClash.js` — two shields ram each other when nobody attacked
- `js/render/chest.js` — the treasure chest: one model, eight color sets
- `js/render/crossroads.js` — the treasure cave with the falling wall and a glimpse of a real cave in each way
- `js/ui/forkView.js` — the choice of the next way: labels, taps and keys
- `js/core` — seeded random numbers and noise (no three.js)
- `js/data` — cards, gear and enemies as plain data
- `js/i18n/en.js` — all texts
- `js/battle` — strike result, round rules and enemy decisions (no three.js)
- `js/render/caveShape.js` — cave layout as a distance field (no three.js)
- `js/render/surfaceNets.js` — field to mesh (no three.js)
- `js/render` — materials, decoration, atmosphere, game states, bloom, renderer, flight
- `js/render/tunnels.js` — what grows and glows inside the open passages, and their mist
- `js/render/critters.js` — small creatures: moths, fireflies, snails, salamanders and ice butterflies; `view.critters.scare(from, hold)` and `calm()`
- `js/render/fightLight.js` — the light of a fight: eight schemes, two more for the bosses, and flashes of hits; `cr.fight.begin()`, `flash()`, `end()`
- `js/render/flora.js` — mushrooms, roots and spores for the Mushroom Grottoes
- `js/render/props.js` — crystals, stones, stalagmites, pools, and the landmarks: giant crystal, ruins, and the waterfall with its pool of round stones (`poolStones`, used by the lava fall and the frozen fall too)
- `js/render/ember.js` — lava pool, lava streams, lava veins on the walls, hot glowing stones and sparks for the Ember Depths
- `js/render/frozen.js` — icicles, snow dust, frozen pool and frozen waterfall for the Frozen Hollows
- `js/render/screenGlass.js` — the "glass" of the screen: light splashes, camera shake and cracks when an attack hits it
- `js/render/caveFx.js` — the explosion of a bomb and the cloud of a smoke bomb: fire, smoke, sparks, flying rocks, light. The shock wave and hot air are drawn in `postfx.js`, and only with bloom (not at low quality)
- `js/monsters/monsterKit.js` — shared monster parts: animation clock, floor shadow and glow, droplets, glowing death particles, rings, smooth bodies (`Tube`), painted skins, fur, crystals, registry
- `js/monsters/caveSlime.js` — the Cave Slime
- `js/monsters/crystalSpider.js` — the Crystal Spider
- `js/monsters/stoneGolem.js`, `sporePuff.js`, `mushroomShaman.js`, `emberBat.js` — monsters 3–6
- `js/monsters/magmaHound.js`, `frostWisp.js`, `iceCrab.js`, `deepSpirit.js` — monsters 7–10
- `js/monsters/crystalLizard.js`, `paleWitch.js`, `lavaCobra.js`, `snowGremlin.js` — monsters 11–14
- `js/render/dice3d.js` — dice that roll on the cave floor
- `js/ui/chrome.js` — sound, exit and fullscreen buttons from `../branding.md`
- `js/ui/cardFace.js`, `battleView.js`, `css/battle.css` — cards, icons and the battle screen
- `js/labyrinth/generator.js`, `explore.js` — labyrinths and the rules of exploring them (no three.js)
- `js/render/caveThings.js` — items, chest, eyes and glowing walls as a layer over a finished cave
- `js/render/gearModels.js` — the models of all weapons and armor, and their surfaces: steel, gold, leather, wood, cloth, chain mail, scales, glass
- `js/ui/exploreView.js`, `css/explore.css` — the exploration screen and the map
- `labs/` — lab pages; `labs/tests/` — Node shape test, headless Edge screenshot script (`shot.js`) and a contact sheet of several monster moments (`sheet.js`)
- `labs/decks.js` — ready decks for the battle and labyrinth pages

## Approval checklist (per biome, GDD 14.2)

- [ ] 50 random caves in a row contain no ugly or broken ones
- [ ] Neighboring caves look clearly different from each other
- [ ] All 8 combinations of passages work and are readable at 9:16
- [ ] The scene looks good on portrait, square and wide screens
- [ ] There is a clear place for monsters and items, and they are easy to see
- [ ] The same seed always gives the same cave
- [ ] Performance targets from 13.6 are met on a mid-range phone
