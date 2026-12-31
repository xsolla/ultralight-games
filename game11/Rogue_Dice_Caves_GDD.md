# Rogue Dice Caves: Game Design Document

**Version:** 1.1
**Date:** 2026-12-23
**Genre:** roguelike, card battler, dice
**Platform:** web browser, phone first
**Technology:** HTML, JavaScript, three.js, local data only

---

## 1. Overview

### 1.1 Concept

The player is a traveller who enters a labyrinth of magical caves to find its treasure. Every labyrinth is a generated puzzle: locked doors, guarded keys and cracked walls stand between the entrance and the prize. The prize is always a card. Cards form the traveller's deck, and the deck, combined with dice, decides every battle.

### 1.2 Design pillars

1. **The labyrinth is a puzzle.** Monsters, gear and items are its pieces, and the card at the end is the prize.
2. **The deck is the plan, the dice are the risk.** Choosing three cards is tactics. Rolling and placing three dice is a small puzzle inside every round.
3. **Find it, use it, lose it.** Gear and items live for one labyrinth. Cards are permanent.
4. **Every cave is worth looking at.** Glowing crystals, mist and scattered stones make exploration a reward in itself.

### 1.3 Core loop

1. Choose an unlocked level and prepare a 12-card deck.
2. Explore the caves, open the map, collect gear and items.
3. Fight the monsters in the way, or slip past them with a smoke bomb.
4. Get through the chain of obstacles and reach the treasure.
5. Choose a new card, then one of three ways to the next caves. Improve the deck and go deeper.

---

## 2. Progression

### 2.1 Levels

- Labyrinths form an endless ladder: level 1, 2, 3 and so on.
- Finishing a level unlocks the next one.
- Any finished level can be replayed to earn more cards.
- Every attempt generates a new labyrinth, including a retry of the same level.
- The player chooses the biome of the next labyrinth after each treasure (3.7).

### 2.2 What is kept and what is lost

| Element | Lifetime |
|---|---|
| Card collection | Permanent. Cards already owned can never be lost |
| Cards from the treasure | Added to the collection when the labyrinth is completed |
| Stardust | Permanent |
| Highest unlocked level | Permanent |
| The chosen way (biome) | Until the next finished level. A defeat or giving up does not change it |
| Weapon, armor, items | One labyrinth only |
| Health | Carried from level to level, see below |

When the player dies, the attempt ends with no reward. The player returns to the level screen with the full collection intact.

Health rules:

- A new player has 100 health, which is also the maximum.
- The health left at the end of a finished level is kept. Before the next level the hero rests and gets 10 health, up to 100.
- After a defeat the hero has the health he entered that labyrinth with, but at least 50.
- Giving up a labyrinth gives back exactly the health he entered it with. There is no rest after a defeat or after giving up.

### 2.3 Difficulty by level

| Level | Caves | Battles | Obstacles |
|---|---|---|---|
| 1 | 5 | 2 | 1 |
| 2 | 7 | 3 | 1 |
| 3–5 | 9–13 | 3–4 | 2 |
| 6 | 15 | 5 | 2 |
| 7–10 | 17–23 | 5–7 | 3 |
| 11–15 | 25–33 | 7–9 | 4 |
| 16–20 | 35–43 | 10 | 5 |
| 21+ | 45 and more, up to 90 | 10 | 5 |

Level 1 is always in the Crystal Caves. From level 2 on, the player chooses the biome (3.7). The biome is not meant to change the difficulty: how tough monsters are depends on the level (8.1).

Formulas:

- **Caves:** `min(90, 5 + 2 × (level − 1))`
- **Battles:** `min(10, 2 + floor(level / 2))`
- **Enemy health:** health from 8.1 × `(1 + 0.04 × (level − 1))` up to level 20. After level 20, add 0.08 per level.

### 2.4 Level 1, the friendly one

Level 1 does not use the general generator. It is always the same short story; only the turns, the door color and the monsters are random:

1. The entrance. A locked door is on the left or on the right of the way on.
2. One monster. It guards the key and a healing potion.
3. Two monsters of another kind.
4. The treasure.
5. Behind the locked door by the entrance: armor, Common (70%) or Uncommon (30%). This cave may be skipped.

Special rules, on every visit to level 1:

- The player's dice show only 4, 5 or 6, with equal chances. Enemy dice are normal.
- The chest offers 2 different Common Bases and 1 Common Modifier.
- The bonus card for visiting all 5 caves is Rare the first time the player earns it. On later visits it is Common.
- There are no smoke bombs, so the first battle cannot be skipped.

---

## 3. The Labyrinth

### 3.1 Structure

- The field is always **10 × 10 cells**.
- A cell either holds one cave or is solid rock. The number of caves varies and does not have to fill the field.
- Neighboring caves are joined by a passage, separated by a wall, or separated by a locked door.
- There are no loops: until the player blasts extra walls, exactly one route joins any two caves.

### 3.2 The 80% rule

**Reaching the treasure requires visiting at least 80% of the caves.** The rule assumes that bombs are used only on cracked walls, where the puzzle requires them. A bomb used on any other wall may break the rule. If a player blasts a lucky shortcut, that is a reward, not a bug.

### 3.3 Obstacles

The labyrinth is divided into zones. Each zone ends with whatever is needed to enter the next one.

| Obstacle | How it works | From level |
|---|---|---|
| Locked door | A colored key lies at the end of the current zone and opens the door of the same color | 1 |
| Guarded key | An elite monster stands on the key. Win the battle to take it | 3 |
| Cracked wall | The next zone has no door at all. A bomb lies at the end of the current zone | 5 |

The treasure is in the last cave of the last zone.

### 3.4 Generation algorithm

1. Pick a random entrance cell.
2. Reserve 82% of the caves as the **core** and split them evenly into zones (obstacles + 1).
3. Carve zone 1 as a winding path from the entrance. Its last cave holds the key or bomb for zone 2.
4. Start each next zone from a cave in an already open zone, separated by its obstacle. Prefer the previous zone, and never start from its last cave.
5. Put the treasure at the end of the last zone.
6. Add the remaining 18% as optional side caves with gear, healing or extra bombs.
7. Place monsters, gear and items.
8. Validate: all caves are reachable, the obstacle chain can be solved in order, and mandatory caves make up at least 80%. If a check fails, generate again.

Every core cave lies on the way to a key, a bomb or the treasure, so the 80% rule holds by construction. A prototype of steps 1–6 passed this check in every generated labyrinth.

### 3.5 Protection from dead ends

- A dropped item stays in its cave forever, so a key cannot be lost.
- A key disappears once its door is open and frees its slot.
- Opening a door takes about three seconds: the key flies into the lock and turns, then the two stone leaves swing away from the player. The open door stays in the cave, on both sides of the passage.
- If the player spends a required bomb elsewhere and no bomb is left in the open zones, the cave where that bomb was found offers a **small charge**. It works only on cracked walls, so it cannot be farmed for shortcuts.

### 3.6 Cave contents

A cave may hold:

- an enemy group of 1–3 monsters;
- a weapon, an armor or an item;
- both, in which case the loot becomes available after the battle;
- nothing except scenery.

The number of gear pieces per labyrinth is 1 on level 1, 2 on levels 2–4, 3 on levels 5–10 and 4 from level 11. There is one healing potion on level 1, 2 on levels 2–4, 3 on levels 5–8, 4 on levels 9–10, 6 on levels 11–12 and 7 from level 13. There is no smoke bomb on level 1, one on levels 2–10 and two from level 11.

### 3.7 The three ways after the treasure

Taking the treasure does not end the level at once:

1. The player takes a card and presses Continue.
2. The chest vanishes in a flash of gold. The wall behind it crumbles, and three ways open.
3. The middle way leads to the same biome. The left and the right one lead to two different other biomes, picked at random.
4. Each way shows a glimpse of the real cave behind it, with its light and floating sparks, spores or snow. A label names the biome and its monsters.
5. The player presses a way or its label, or uses the keys 1–3 or the arrows, and walks into it.
6. The title screen opens in the cave that was seen through the way. The next labyrinth is in that biome.

The choice waits in the save: after a reload the player is back in front of the treasure or of the three ways.

---

## 4. Exploration

### 4.1 View and movement

The game is played in first person, one cave at a time. A cave can have passages **forward, left and right**, plus the way back. The player turns around to see the side passages. There are no arrows or buttons over the cave.

| Action | Touch or mouse | Keyboard |
|---|---|---|
| Turn left or right | Drag sideways | Left, Right or A, D |
| Walk into the passage in view | Tap the passage | Up or W |
| Go back | Back button or swipe down | Down or S |
| Open or close the map | Map button | M |
| Use an inventory slot | Tap the slot | 1–4 |

- The camera flies smoothly through the passage and ends up facing the direction of travel.
- The first transition into a cave takes about 1.2 seconds. Transitions into visited caves take about 0.5 seconds, which keeps backtracking quick.

### 4.2 Map

- Always available, including during battle.
- Shows only visited caves, as simple cells with marked passages.
- Marks the entrance, locked doors by color, cracked walls that the player has seen, and dropped items.
- North is always up. An arrow shows the player's position and direction.
- The map is for viewing only. It is not used for travel.
- A counter shows the percentage of caves visited.

### 4.3 Reading danger ahead

A passage that leads to enemies gives a warning before the player enters:

- one pair of glowing eyes per enemy;
- larger red eyes for an elite;
- a quiet growl.

This lets the player prepare a smoke bomb, heal, or choose another way first.

### 4.4 Inventory

- **4 slots for any items**, including keys. Always visible on screen.
- An item can be put down at any time outside battle. It stays in that cave and can be picked up later.
- If the inventory is full, the player must put something down to take a new item.
- The weapon and the armor have their own two slots.
- Replacing a weapon or armor leaves the old one in the cave.

### 4.5 Items

| Item | Effect | When |
|---|---|---|
| Bomb | Breaks a wall between the current cave and a neighboring cave | Outside battle |
| Key | Opens the locked door of the same color | Outside battle |
| Healing potion | Restores 25 health, up to 100 | Outside battle, also on meeting enemies |
| Smoke bomb | Avoids a battle, see 4.6 | On meeting enemies, before battle |

Bomb rules:

- There must be a cave behind the wall. A bomb never creates a new cave.
- It does not work on a locked door.
- It works on any other wall, including the walls of the treasure cave.
- When a bomb is selected, breakable walls show a faint glow, so a bomb cannot be wasted on solid rock.

What the player sees: the bomb flies to the wall with a burning fuse, lies there for a moment and swells. A flash and a shock wave follow, a ball of fire turns into black smoke, rocks and sparks fly into the cave and small stones fall from the ceiling. The smoke clears and shows the new opening with glowing edges. The bomb goes off about 1.2 seconds after the throw. A small charge looks the same but smaller, with blue fire.

### 4.6 Meeting enemies

Entering a cave with enemies does not start the battle. First comes a **standoff**:

- The camera stops farther back. The enemies wait and do not attack.
- The passages are closed. Keys, bombs and loot have to wait.
- The player can drink potions, use a smoke bomb, or press **Fight!**
- Fight! moves the camera close to the enemies, and the battle begins in the same cave.

**Elites skip the standoff** and start the battle at once. A smoke bomb does not work on them.

Without a smoke bomb the battle is mandatory: the passages stay closed until every enemy is defeated.

A **smoke bomb** used before the battle gives a choice:

- **Retreat** to the previous cave with no damage.
- **Break through** into any open passage. Each living enemy rolls one die and deals (die) + 1 damage. Block does not apply, armor does.

The enemies stay in the cave with full health and will be met again on the way back.

What the player sees: a pouch bursts on the floor, and a bright cloud in the colors of the biome grows until it fills the screen. When the player breaks through, the enemies strike blindly into the cloud. Some of the smoke follows into the next cave and drifts apart there.

With the calm screen setting there is no camera shake, no shock wave and a weaker flash.

---

## 5. Battle

### 5.1 Setup

- The player brings a deck of **12 cards: 4 Bases and 8 Modifiers**. At least one Base must be an attack, otherwise a battle may never end.
- An enemy group has **1–3 monsters sharing one deck** of 12 cards with the same proportions.
- A coin toss on entering the cave decides who goes first. The order stays the same for the whole battle.

### 5.2 The strike

Each round, each side builds one **strike** from three cards:

> **1 Base + 2 Modifiers**

The Base sets the purpose of the strike, attack or defense. The Modifiers change it or add to it. Every card has a slot for one die, and **D6** in the card text means the value of the die placed on that card. Twice that value is written "2 × D6", because "2D6" would mean two dice.

### 5.3 Round structure

1. **Placing cards.** The sides take turns placing one card at a time, starting with the side that goes first, until all 6 cards are on the table. Each side's first card is its Base, the other two are Modifiers.
2. **Rolling.** Each side rolls three dice, and both results are visible. The player's cards fade out while the player's dice roll, so nothing covers the throw, and fade back in once the dice stop.
3. **First side** uses its rerolls and places its dice on its cards. The result is shown.
4. **Second side** does the same, already knowing the first side's result.
5. **Block phase.** Both sides gain all Block from their cards. Defense always works before attacks, whoever goes first.
6. **Damage phase.** The first side deals its damage, then the second side.
7. **Shield clash.** If neither side played a card that deals damage, the shields clash instead (5.8).
8. **End of round.** Unused Block disappears.

The battle ends at once when the player reaches 0 health or the last enemy falls. If at least one enemy survives the player's strike, the enemy strike still works in full.

### 5.4 The deck cycle

- Played cards are unavailable until all 12 cards have been played.
- 12 cards make exactly 4 strikes. After the fourth round the whole deck returns.
- The player always sees all 12 cards, with played ones dimmed.
- Enemies follow the same cycle. Tapping the enemy deck shows the cards already played in this cycle and how many Bases and Modifiers remain.
- Every battle starts with full decks.

### 5.5 Enemy dice

Every living enemy has its own set of three dice, so the group gets **one throw per living enemy**.

| Living enemies | Throws available |
|---|---|
| 1 | 1 |
| 2 | Up to 2 |
| 3 | Up to 3 |

- A new throw always rerolls all three dice.
- The previous result is lost, even if the new one is worse.
- Only the last throw is placed on cards.

Killing one monster therefore weakens the whole group immediately.

### 5.6 Player dice

The player rolls three six-sided dice once. Rerolls come only from weapons and armor. On level 1 the player's dice are kinder (see 2.4).

### 5.7 Resolution order inside a strike

1. **Dice cards** change dice values, in the order the cards were placed. All later checks use the new values.
2. **Base value** = the Base formula + all "to the Base" bonuses. It is never lower than 1.
3. **Doubling** effects apply to the Base value.
4. **Weapon damage bonus** is added if the Base is an attack.
5. **Triggers.** The Base works once, plus any extra triggers. Extra triggers from several cards are added together, not multiplied.
6. **Side effects** (Block, damage to others) work once per strike.

Rules for reading cards:

- Division rounds down, with a minimum of 1.
- "Trigger the Base N times" means N times in total, which is N − 1 extra triggers.
- A Base that already hits or blocks twice counts as two triggers before extras are added.
- "Enemies not hit by this strike" means all enemies when the Base is a defense.
- On enemy cards, "enemy" means the player.

### 5.8 Damage and Block

- Block absorbs damage point for point.
- An enemy group shares one pool of Block.
- Armor reduces each incoming hit before Block, to a minimum of 1.
- There is no healing in battle.

**Shield clash.** When both Bases are defenses and none of the six cards deals damage, nobody would be hurt this round. So the shields ram each other:

1. Each shield takes damage equal to the power of the other one. Power is all the Block that side has at that moment, Block kept by Sanctuary and Block lost to Piercing Shard included.
2. The weaker shield breaks. What is left of the stronger one hits the other side as one hit and is used up, so Sanctuary keeps nothing. Armor reduces this hit as usual. Equal shields both break, and nobody is hurt.
3. Against a group the player chooses who is hit, as with a card that says "chosen".

Example: 12 Block against 8. The enemy shield breaks, 4 is left of the player's shield, and an enemy takes 4 damage. Mirror Shield does not stop a clash, because it only answers an attack. Spiked Guard does: it deals damage. On autopilot with the first deck about one round in seven is a clash; rounds in which nobody is hurt fell from about a third to a fifth.

### 5.9 Example round

The player faces three slimes and plays **Stone Throw** (deal D6 + 2 to a random enemy), **Echo** (trigger the Base D6 / 2 times) and **Shrapnel** (deal D6 / 3 to every enemy not hit by this strike).

The roll is 3, 5, 6. The player places the 5 on Stone Throw, the 6 on Echo and the 3 on Shrapnel.

- Base value: 5 + 2 = 7
- Echo: 6 / 2 = 3 triggers, so three hits of 7 on random enemies
- Shrapnel: 3 / 3 = 1 damage to every slime that was not hit

With the 3 on Stone Throw and the 5 on Echo, the same roll would give only two hits of 5. Placing dice well matters as much as rolling well.

### 5.10 Enemy decision making

The enemy uses the same information as the player.

- **Choosing cards:** it scores available combinations by average damage plus useful Block, with a small random factor. It values damage more when the player can be finished off, and Block more when the player has already shown an attack Base.
- **Shield clash:** once the player has shown a defense and no damage, it also counts what a clash would bring or cost.
- **Rerolling:** it rerolls if the best placement of the current dice is worse than the average result for its cards.
- **Placing dice:** it checks all 6 possible placements and takes the best.

On levels 1–3 the random factor is larger, so enemies make visible mistakes while the player is learning.

---

## 6. Cards

### 6.1 Rules

- 60 cards: **20 Bases** (10 attack, 10 defense) and **40 Modifiers**.
- 4 rarities: Common 24, Uncommon 18, Rare 12, Legendary 6. A third of each rarity is Bases.
- The collection holds at most **2 copies** of each card. Both can go into one deck.
- A third copy turns into **Stardust**.
- The deck can be edited only between labyrinths.

### 6.2 Attack Bases

| ID | Name | Rarity | Effect |
|---|---|---|---|
| A01 | Stone Throw | Common | Deal D6 + 2 damage to a random enemy |
| A02 | Quick Stab | Common | Deal D6 + 1 damage to a chosen enemy |
| A03 | Heavy Swing | Common | Deal 2 × D6 − 1 damage to a random enemy |
| A04 | Steady Strike | Common | Deal D6 / 2 + 3 damage to a chosen enemy |
| A05 | Crystal Lance | Uncommon | Deal D6 + 4 damage to a chosen enemy |
| A06 | Sweeping Blade | Uncommon | Deal D6 + 1 damage to all enemies |
| A07 | Twin Fangs | Uncommon | Deal D6 damage to a random enemy, twice |
| A08 | Executioner's Edge | Rare | Deal 2 × D6 + 2 damage to the enemy with the least health |
| A09 | Avalanche | Rare | Deal D6 + 4 damage to all enemies |
| A10 | Heart of the Mountain | Legendary | Deal 3 × D6 damage to a chosen enemy, ignoring Block |

### 6.3 Defense Bases

| ID | Name | Rarity | Effect |
|---|---|---|---|
| D01 | Raised Shield | Common | Gain D6 + 2 Block |
| D02 | Brace | Common | Gain D6 / 2 + 4 Block |
| D03 | Desperate Guard | Common | Gain 2 × D6 − 1 Block |
| D04 | Low Stance | Common | Gain 8 − D6 Block |
| D05 | Tower Wall | Uncommon | Gain D6 + 5 Block |
| D06 | Spiked Guard | Uncommon | Gain D6 + 2 Block. Deal 3 damage to a random enemy |
| D07 | Layered Mail | Uncommon | Gain D6 Block, twice |
| D08 | Mirror Shield | Rare | Gain D6 + 4 Block. After the enemy strike, deal half of what it absorbed to a random enemy |
| D09 | Crystal Bastion | Rare | Gain 2 × D6 + 4 Block |
| D10 | Sanctuary | Legendary | Gain 3 × D6 + 3 Block. Unused Block stays for the next round |

### 6.4 Modifiers

**Common**

| ID | Name | Effect |
|---|---|---|
| M01 | Sharpen | +D6 / 2 to the Base |
| M02 | Added Weight | +1 to the Base, or +4 if D6 is 5 or 6 |
| M03 | Solid Footing | +4 to the Base if the Base die is 3 or lower. Gain 1 Block if D6 is 6 |
| M04 | Shrapnel | Deal D6 / 3 damage to every enemy not hit by this strike |
| M05 | Buckler | Gain D6 / 2 Block |
| M06 | Pebble | Deal D6 / 2 damage to a random enemy |
| M07 | Even Ground | If D6 is even, +3 to the Base |
| M08 | Odd Luck | If D6 is odd, gain 4 Block |
| M09 | Small Mercy | +(7 − D6) / 2 to the Base |
| M10 | Loaded Six | If D6 is 6, +6 to the Base |
| M11 | Follow-Through | If D6 is 5 or 6, trigger the Base one extra time |
| M12 | Pair Up | If D6 matches another die in this strike, +4 to the Base |
| M13 | Cave Dust | Gain 1 Block, or 5 Block if D6 is 1 or 2 |
| M14 | Loose Rocks | Deal 1 damage to every enemy, or 2 if D6 is 4 or more |
| M15 | Nudge | Dice: raise the Base die by 1, or by 2 if D6 is 4 or more (maximum 6) |
| M16 | Firm Grip | Dice: the Base die counts as D6 if D6 is higher |

**Uncommon**

| ID | Name | Effect |
|---|---|---|
| M17 | Echo | Trigger the Base D6 / 2 times |
| M18 | Whetstone | +D6 to the Base |
| M19 | Splinter Burst | Deal D6 / 2 + 1 damage to every enemy not hit by this strike |
| M20 | Iron Skin | Gain D6 + 1 Block |
| M21 | Hidden Knife | Deal D6 + 1 damage to a random enemy |
| M22 | Twin Spark | If D6 matches another die in this strike, trigger the Base one extra time |
| M23 | Stairway | If the three dice form a sequence, such as 2-3-4, +10 to the Base |
| M24 | Underdog | +(7 − D6) to the Base |
| M25 | High Tide | If the three dice total 12 or more, +8 to the Base |
| M26 | Low Tide | If the three dice total 9 or less, gain 8 Block |
| M27 | Turn the Stone | Dice: flip the Base die to its opposite face if that is higher. +D6 / 3 to the Base |
| M28 | Piercing Shard | Destroy D6 + 2 enemy Block before dealing damage. +1 to the Base |

**Rare**

| ID | Name | Effect |
|---|---|---|
| M29 | Resonance | Trigger the Base D6 / 3 + 1 times |
| M30 | Perfect Cut | If D6 is 6, double the Base value. Otherwise +3 to the Base |
| M31 | Triple Crown | If all three dice match, +20 to the Base. If exactly two match, +5 |
| M32 | Living Armor | Gain 2 × D6 Block |
| M33 | Chain Lightning | Deal D6 damage to every enemy |
| M34 | Alchemist's Die | Dice: the Base die becomes 6. +D6 / 2 to the Base |
| M35 | Gambler's Oath | If D6 is 4 or more, +10 to the Base. Otherwise −2 |
| M36 | Crushing Echo | Trigger the Base one extra time. That trigger gets +D6 |

**Legendary**

| ID | Name | Effect |
|---|---|---|
| M37 | Thousand Crystals | Trigger the Base D6 times. Every trigger this card adds works at half value |
| M38 | Fate Rewritten | Dice: all dice in this strike become equal to the highest one. +D6 to the Base |
| M39 | Soul of the Cave | +D6 to the Base, gain D6 Block, deal D6 damage to a random enemy |
| M40 | Loaded Heavens | +3 to the Base. Trigger the Base one extra time for each 6 in this strike |

### 6.5 Starter deck

| Type | Cards |
|---|---|
| Attack Bases | A01 Stone Throw, A02 Quick Stab |
| Defense Bases | D01 Raised Shield, D02 Brace |
| Modifiers | M17 Echo, M01 Sharpen ×2, M04 Shrapnel, M05 Buckler ×2, M07 Even Ground, M11 Follow-Through |

Echo is the only Uncommon card in the starter deck. It is there so that the most exciting combination in the game is available from the first battle.

### 6.6 Treasure rewards

- The chest shows **3 cards, and the player takes 1**.
- The chest is a richly decorated lacquered box with metal bands and gems. The model is always the same, but the colors are one of 8 sets, picked at random for each labyrinth: walnut, ruby, sapphire, emerald, amethyst, obsidian, pearl or lagoon. The color says nothing about the prize.
- If the player has visited **100% of the caves**, the chest also gives **1 random bonus card**.
- Opening the chest completes the labyrinth, and the choice of the next way follows (3.7). The player may find it, leave it closed and go back to explore the remaining caves first.
- A card that would be a third copy is marked "Turns into Stardust" before the choice.

Rarity chances for each card offered (level 1 has its own rewards, see 2.4):

| Level | Common | Uncommon | Rare | Legendary |
|---|---|---|---|---|
| 1–5 | 70% | 25% | 5% | 0% |
| 6–10 | 50% | 35% | 13% | 2% |
| 11–15 | 35% | 38% | 22% | 5% |
| 16+ | 25% | 38% | 28% | 9% |

### 6.7 Stardust

A third copy gives 5 Stardust for a Common card, 10 for Uncommon, 25 for Rare and 100 for Legendary. In this version Stardust is only counted and shown. Its use will be designed later.

---

## 7. Weapons and Armor

Gear is a modifier, not a card. There are three kinds: gear that changes **numbers**, gear that changes **dice**, and the rarest gear that does **both**. The chances in 6.6 also apply to gear.

### 7.1 Weapons

| Name | Rarity | Kind | Effect |
|---|---|---|---|
| Dagger | Common | Numbers | +1 damage |
| Miner's Pick | Uncommon | Numbers | +2 damage |
| Weighted Hammer | Rare | Dice | When your Base is an attack, your 1s count as 3s |
| Dagger of Luck | Rare | Dice | Once per round, reroll all three dice |
| Lemurian Dagger | Legendary | Both | +1 damage. Once per round, reroll one die |
| Dragonglass Blade | Legendary | Both | +2 damage. Once per round, reroll all three dice |

The damage bonus applies to every trigger of an attack Base. It does not apply to side effects.

### 7.2 Armor

| Name | Rarity | Kind | Effect |
|---|---|---|---|
| Leather Vest | Common | Numbers | −1 damage from each hit |
| Crystal Mail | Uncommon | Numbers | −2 damage from each hit |
| Gambler's Coat | Rare | Dice | When your Base is a defense, your 1s count as 4s |
| Cloak of Chance | Rare | Dice | Once per round, reroll one die |
| Lemurian Cuirass | Legendary | Both | −1 damage from each hit. Once per round, reroll one die |
| Mantle of the Deep | Legendary | Both | −1 damage from each hit. Enemy groups lose one throw, but always keep at least one |

Rerolls from a weapon and an armor are separate, and both can be used in one round.

### 7.3 How gear looks

Every piece has a model of its own, so the player knows it by its shape. It floats and turns slowly over the floor, and the color of its rarity shines behind it. The surfaces look like real steel, leather, wood, cloth and chain mail, with wear, seams and rivets.

| Name | Look |
|---|---|
| Dagger | A plain steel blade with traces of rust, an iron cross, a leather grip |
| Miner's Pick | A forged head with one point and one chisel edge on a wooden haft |
| Weighted Hammer | A heavy eight-sided head bound in gold, with an orange stone |
| Dagger of Luck | A wavy blue blade, a four-leaf clover for a guard, a die for a pommel |
| Lemurian Dagger | A broad golden blade with turquoise stones, wings for a guard |
| Dragonglass Blade | Chipped violet glass with light in its veins, held by dark claws |
| Leather Vest | Brown leather with lacing, seams, a belt and shoulder caps |
| Crystal Mail | Chain mail with ice crystals on the chest and shoulders |
| Gambler's Coat | A long red coat with gold edges, a neckcloth and cards in the pocket |
| Cloak of Chance | A green hooded cloak with a gold hem, closed with a golden die |
| Lemurian Cuirass | A golden breastplate shaped like a hero's body, with turquoise stones |
| Mantle of the Deep | A dark blue mantle with glowing dots, fish scales and a collar of fins |

---

## 8. Enemies

Enemies use the same 60 cards as the player, so no separate card set is needed. The two-copy limit does not apply to them. All monsters in a group are of the same type.

### 8.1 Regular enemies

| Enemy | Biome | Kind | Health factor | Group | Character |
|---|---|---|---|---|---|
| Cave Slime | Crystal Caves | Light | 1.3 | 1–3 | Slow, long battles, teaches the rules |
| Crystal Spider | Crystal Caves | Heavy | 1.05 | 1–2 | Aggressive, likes even dice and pairs |
| Crystal Lizard | Crystal Caves | Heavy | 0.95 | 1–2 | Breaks Block, then hides behind its own |
| Spore Puff | Mushroom Grottoes | Light | 1.25 | 1–3 | Makes good use of low dice |
| Mushroom Shaman | Mushroom Grottoes | Heavy | 1.15 | 1–2 | Improves its own dice |
| Pale Witch | Mushroom Grottoes | Heavy | 1.2 | 1–2 | Dangerous with low dice, long battles |
| Ember Bat | Ember Depths | Light | 0.85 | 1–3 | Fragile, hits often |
| Magma Hound | Ember Depths | Heavy | 0.95 | 1–2 | Heavy single hits, breaks Block |
| Lava Cobra | Ember Depths | Heavy | 0.76 | 1–2 | Bites twice, short and dangerous battles |
| Frost Wisp | Frozen Hollows | Light | 0.75 | 1–3 | Fragile, repeats its strikes |
| Ice Crab | Frozen Hollows | Heavy | 0.85 | 1–2 | Blocks while attacking |
| Snow Gremlin | Frozen Hollows | Light | 1.35 | 1–3 | Many small hits besides the strike |

Every monster can be met on every level from 2 on, so its health depends on the level:

| Kind | Levels 1–5 | Levels 6–10 | Levels 11–15 | Level 16+ |
|---|---|---|---|---|
| Light | 15 / 9 / 7 | 20 / 12 / 9 | 30 / 18 / 13 | 34 / 21 / 15 |
| Heavy | 22 / 13 | 26 / 16 | 32 / 19 | 38 / 23 |

The numbers are for each monster when it is alone / in a pair / in a group of three. They are multiplied by the health factor and by the level bonus from 2.3. The factor evens out strong and weak enemy decks, so that the four biomes are about equally hard. A lone monster is tougher, so its battle is not over in one round.

On level 1 the first battle is always against one monster and the second against two.

### 8.2 Elites

Elites guard keys and always fight alone. They start the battle as soon as the player enters, so healing has to happen before that (see 4.3). There is one elite battle on levels 3–7 and two from level 8, included in the battle count in 2.3. From level 11 each elite is a Golem or a Spirit with equal chance. They take the colors of the current biome.

| Enemy | Levels | Health | Character |
|---|---|---|---|
| Stone Golem | 3+ | 32 | Slow, strong defense |
| Deep Spirit | 11+ | 34 | Repeats strikes, turns low dice into strength |

### 8.3 Enemy decks

| Enemy | Bases | Modifiers |
|---|---|---|
| Cave Slime | A02, A04, D01, D04 | M05, M05, M13, M14, M01, M06, M08, M09 |
| Crystal Spider | A01, A02, A03, D04 | M01, M02, M06, M06, M07, M10, M11, M12 |
| Crystal Lizard | A05, A01, D06, D04 | M28, M05, M05, M11, M09, M06, M02, M12 |
| Spore Puff | A02, A02, D02, D04 | M05, M13, M13, M14, M14, M08, M24, M09 |
| Mushroom Shaman | A04, A05, D01, D05 | M16, M15, M02, M20, M05, M27, M07, M01 |
| Pale Witch | A04, A02, D05, D04 | M24, M26, M13, M14, M09, M20, M01, M08 |
| Ember Bat | A01, A02, A07, D04 | M11, M12, M22, M10, M06, M02, M07, M14 |
| Magma Hound | A03, A05, A04, D02 | M18, M02, M15, M20, M06, M12, M01, M28 |
| Lava Cobra | A07, A03, A05, D02 | M11, M10, M01, M15, M05, M06, M02, M22 |
| Frost Wisp | A01, A07, D07, D04 | M17, M22, M26, M09, M05, M08, M13, M12 |
| Ice Crab | A04, A05, A03, D06 | M20, M05, M05, M18, M16, M25, M02, M28 |
| Snow Gremlin | A01, A02, D04, D06 | M06, M06, M14, M07, M05, M12, M09, M13 |
| Stone Golem | A03, A04, D05, D02 | M01, M02, M20, M05, M18, M11, M16, M13 |
| Deep Spirit | A05, A04, D07, D08 | M17, M05, M24, M28, M20, M27, M02, M22 |

---

## 9. Balance Targets

These numbers come from `labs/tests/balance-sim.js`, last measured when the third regular monster of each biome was added: 150 whole labyrinths per level in random biomes, with full health at the start, the real rules, gear, potions and smoke bombs, and both sides played by the enemy AI. They are a starting point for playtesting, not final balance.

| Level | First target | Win rate, growing deck | Win rate, starter deck only | Rounds per battle, growing deck |
|---|---|---|---|---|
| 1 | 100% | 100% | 100% | 1.9 |
| 5 | 98% | 99% | 97% | 2.9 |
| 7 | 94% | 100% | 71% | 3.2 |
| 10 | 97% | 99% | 19% | 2.5 |
| 12 | 77% | 89% | 4% | 2.8 |
| 15 | 76% | 97% | 1% | 2.5 |
| 20 | 63% | 91% | 0% | 2.7 |
| 25 | – | 77% | 0% | 3.2 |

The same level in different biomes (growing deck):

| Level | Crystal | Mushroom | Ember | Frozen |
|---|---|---|---|---|
| 8 | 97% | 97% | 98% | 96% |
| 13 | 97% | 97% | 96% | 97% |
| 18 | 88% | 93% | 88% | 89% |
| 25 | 78% | 83% | 70% | 81% |

With health carried from level to level (100 heroes playing levels 1–20 in a row), every level is won at the first try in 85–100% of cases, and nobody gets stuck.

The game is easier than the first targets: levels 12–20 are won 12–28% more often than planned. The numbers are tuned again at the end of Stage 6.

Simplifications to keep in mind:

- Bombs and the limit of 4 item slots were left out. The simulated player visits every cave.
- Decks grew by about one card per level at first and two later, which assumes some replaying.
- Battles from level 11 are shorter than the 3–6 round target. Tougher monsters made them longer but dropped the win rate to 30–50%, so the win rate was given priority.

Watch in playtests: battle length (target 3–6 rounds, while groups of three can take up to 10), repeated triggers combined with large Base bonuses, and any deck that wins without using defense.

---

## 10. Visual Design

### 10.1 Direction

Magical caves: beautiful and mysterious rather than dark and frightening. Monsters are dangerous but come from a fairy tale. All graphics are generated in code, with no image or model files.

### 10.2 Cave generation

Each cave is built from its own seed, so it always looks the same when revisited.

- **Shell:** a rounded chamber deformed with layered noise, with generated color and normal detail.
- **Passages:** dark tunnel mouths with a glimpse of what grows inside. In portrait format the horizontal field of view is narrow (about 47° at a 75° vertical field of view). Side passages therefore open in the far part of the side walls and turn toward the camera, so both stay visible at 9:16.
- **Crystals:** clusters of 3–12 prisms with an inner glow, a gentle pulse and colored light on nearby rock.
- **Floor:** scattered stones, gravel, stalagmites, and sometimes a shallow pool with reflections.
- **Ceiling:** stalactites and hanging roots or icicles, depending on the biome.
- **Air:** mist, floating dust and slow light rays.
- **Inside the passages:** crystals, mushrooms, lava cracks or ice and icicles along the tunnel walls, with thin mist between them. The mouth itself stays dark so a way out is easy to spot, the walls behind it are lit, and the far end is lost in the dark. The middle stays free for the flight and for the eyes of waiting monsters.
- **Small creatures:** moths circle the crystals (Crystal Caves); fireflies light up and go out, and glowing snails crawl over the mushroom caps (Mushroom Grottoes); two or three salamanders run and rest on the floor (Ember Depths); ice butterflies fly and settle with slowly opening wings (Frozen Hollows). They are decoration only. They flee when a battle begins, a bomb or smoke bomb goes off, or the treasure cave's wall falls; snails hide in their shells. They stay away during the battle and come back one after another 7–13 seconds later.
- **Variation:** size, height, crystal density, main color and one possible landmark, such as a giant crystal, a small waterfall or ancient ruins. A waterfall always lands in a pool with a shore of rounded stones; rings, foam and drops spread from the spot where it lands. In the Ember Depths it is a lava fall into a lava pool, in the Frozen Hollows a frozen fall on a sheet of ice.

### 10.3 Biomes

| Biome | Main colors | Features |
|---|---|---|
| Crystal Caves | Blue, violet, cyan | Large crystals, still pools |
| Mushroom Grottoes | Green, teal, warm yellow | Glowing mushrooms, floating spores, roots |
| Ember Depths | Orange, red, black | Lava streams, sparks, heat haze |
| Frozen Hollows | White, pale blue, pink | Ice walls, icicles, falling snow dust |

### 10.4 Monsters

Monsters are built from simple shapes with strong silhouettes, glowing details and procedural animation: breathing, attack, hit and death. A defeated monster breaks into glowing particles.

### 10.5 Cards and dice

- Cards have a stone frame, a rarity glow, a generated symbol, short text and a visible die slot.
- The color of a card is its rarity: gray for Common, green for Uncommon, gold for Rare, amethyst purple for Legendary. Found weapons and armor use the same colors.
- A small icon shows the purpose: a red sword for attack Bases, a blue shield for defense Bases, a yellow spark for Modifiers. The shapes differ, so color is never the only signal.
- Dice are 3D objects that roll on the cave floor. The result is decided by the game logic first, and the animation lands on it.

---

## 11. Interface

### 11.1 Layout and scaling

- Base layout is **portrait 9:16** (1080 × 1920 reference).
- The game scales to any size and proportion.
- On wide screens the cave fills the whole window and the interface stays in a centered portrait column.
- On very tall screens the extra space goes to the cave view.
- Touch targets are at least 44 × 44 CSS pixels, and safe areas on phones are respected.

### 11.2 Screens

| Screen | Contents |
|---|---|
| Title screen | A live cave in the biome of the next labyrinth, two dice to roll for fun, monsters that come by at random, one main button that names the biome and the level, My Deck (after the first visit), Settings. The monsters come alone or in pairs, stroll, show off, kick the dice, dance, chase each other or quarrel. A tap pokes a monster; the third tap defeats it. Any monster can come, those of the biome more often. Between the monsters, every 30 to 55 seconds, four random cards float in below the buttons' layer, one of every rarity with its name on it; after about 5 seconds the wind of the battle takes them. A new player sees them first |
| Level choice | A dialog with a scrolling list: the next level is chosen, any lower one can be picked, Go! starts it |
| Deck | 4 Base slots, 8 Modifier slots, collection with filters |
| Exploration | See 11.3 |
| Battle | See 11.4 |
| Map | Full-screen overlay |
| Treasure | Three cards, bonus card, Stardust, one button: Continue |
| The three ways | The treasure cave with three openings in the back wall, a label with the biome and its monsters under each one (3.7) |
| Defeat | Level reached, caves visited, enemies defeated, Retry, Menu |
| Settings | Sound: all, no music or off (also a button on the title screen and in the labyrinth), language, graphics quality, reduced motion, hints, save to a file, load from a file, reset progress |

### 11.3 Exploration screen, top to bottom

1. Health, level number, percentage of caves visited, map button
2. The cave with its passages and objects
3. Weapon and armor
4. Four inventory slots and the back button

Every change of health is shown:

- **After a won battle** the battle health bar breaks into red particles. They fly into the health bar at the top, which goes down to the new value little by little.
- **At the start of a level after a rest** the words "You had a good rest" appear, turn into red particles and fill the bar. With full health nothing is shown.
- **A healing potion** turns into particles that fly from its slot into the bar.
- **Damage** makes the lost part break out of the bar as red drops, for monsters too.
- The player never has to wait for these animations. With reduced motion the bars change smoothly, without particles.

### 11.4 Battle screen, top to bottom

1. Enemies with health, shared Block and remaining throws
2. The enemy strike: three card slots with dice
3. Center: dice roll and turn order
4. The player strike: three card slots with dice
5. Player health, Block, weapon, armor and reroll buttons
6. The 12 deck cards in two rows of six, with played ones dimmed

Battle controls:

- Tap or drag a card to play it. A long press shows the full text.
- Tap a die and then a card, or drag the die onto the card. Dice can be moved until the player confirms.
- The expected result updates live while dice are being placed.
- Animations can be sped up with a tap.

How the cards of a strike are used, for the player and the enemy alike, right before the first thing that side's cards do (Block or damage):

1. **They shine.** The three cards light up from left to right, 0.6 s.
2. **The wind takes them.** One after another they lift off and fly along a spiral of streaming air into the center of the screen, smaller and smaller, and disappear there with a soft flare. The player's wind turns clockwise and is golden, the enemy's turns the other way and is reddish. The cards are gone 1.9 s after the start.
3. **Their effects happen.** The line with the totals stays, so the numbers can still be read.

A side with Block uses its cards in the Block phase, because that is when they first act. A side that falls before its cards act never uses them. With reduced motion the cards shine and fade where they lie, 1.1 s.

**Shield clash** (`js/ui/shieldClash.js`), once the cards are gone, 2.8 s: the player's blue steel shield and the enemy's red one appear on their own sides with their power on them, draw back and ram each other with a flash, sparks and a ring of light. Both numbers run down, both shields crack, the weaker one bursts into pieces. The stronger one stands for a moment with what is left, then spins into a monster or into the player and bursts there. While the dice are being placed, a line under the player's cards already shows the damage the clash will deal, and the heart shows the damage it will cost. With reduced motion the shields stand side by side, the numbers change and what is broken fades.

**The light of a fight** (`js/render/fightLight.js`): when a battle starts, the cave dims within 1.5 s and its lamps come up again at the monsters, in one of eight schemes. The last four schemes are not used again, so battles in a row look different. Afterwards the light of the cave returns in about a second.

| Scheme | What the player sees |
|---|---|
| Spotlight | One pale light from above, the rest of the cave in the dark |
| Two colors | A light from each side: the cave's color, and one that is rare in this biome |
| Backlight | A strong light behind the monsters and a glowing back wall |
| Torch | Warm, flickering light from the player's side |
| Circling lights | Two colored lights go around the monsters |
| Light from the floor | Light from below, shadows point up |
| Storm | Cold and grey, with soft lightning every few seconds |
| Heartbeat | A red light beats, faster when one side has little health left |

- **Bosses have their own:** the Stone Golem turns the cave to glowing orange, the Deep Spirit to violet and sea green. The color grows stronger as the boss loses health.
- **Hits flash on the walls:** gold or pink for the player's damage, red for damage to the player, blue for Block, white for a defeated monster and for the shield clash. A stronger hit is brighter and lasts longer.
- **Pale monsters get less light**, so they do not turn white, and each biome has its own strength of light.
- With reduced motion the lights stand still, do not flicker, and flashes are much softer.

### 11.5 Teaching the player

Level 1 introduces rules through short hints, each shown once: movement, map, first battle, dice placement, block, shield clash, gear, key and door. There is no separate tutorial. Hints can be switched off in the settings. A hint appears about a second after the rest of the interface, with a short jump and glow, so that the player notices it. The map hint stands beside the small map and points at it.

---

## 12. Audio

All sounds and music are **MP3 files** stored with the game. Audio starts after the first tap, as browsers require.

### 12.1 Music

The files are in `assets/bgm`. Which file plays where, and the volumes, are in `js/audio/music.js`.

| Place | File |
|---|---|
| Title screen | `Rogue Caves Title Screen.mp3` |
| Crystal Caves, exploring | `Rogue Caves Crystal Travel.mp3` |
| Crystal Caves, battle | `Rogue Caves Crystal Fight.mp3` |
| Mushroom Grottoes, exploring | `Rogue Caves Mushroom Walk.mp3` |
| Mushroom Grottoes, battle | `Rogue Caves Mushroom Fight.mp3` |
| Ember Depths, exploring | `Rogue Caves Fire Travel.mp3` |
| Ember Depths, battle | `Rogue Caves Fire Fight.mp3` |
| Frozen Hollows, exploring | `Rogue Caves Ice Travel.mp3` |
| Frozen Hollows, battle | `Rogue Caves Ice Fight.mp3` |
| The chest is open | `Rogue Caves Treasure Opened.mp3` |

- Tracks change with a short cross-fade (0.8 seconds), and every track repeats when it ends.
- The exploring music keeps its place during a battle and goes on from there. It starts anew in a new labyrinth.
- Battle music starts from the beginning when a battle starts, elites included, also when a restored labyrinth begins beside an elite. The standoff keeps the exploring music.
- The treasure music is the exception: it starts at full volume at once and plays one time. If nothing else has started when it ends, the exploring music of the same caves goes on, also at the three ways.

### 12.2 Sound effects

Each sound is one file in `assets/sfx`. To replace a sound, put another file there under the same name. Volumes are in `js/audio/sfx.js`. The first set comes from the other games of the series; the last column names the game and its file.

| File | Plays when | Taken from |
|---|---|---|
| **Movement** | | |
| `cave_whoosh.mp3` | Flying through a passage, quieter on the way back; walking into one of the three ways | game8 car_flies_away_v1 |
| `step_stone.mp3` | Arriving in a cave | game8 cascade_tile_gets_filled_v3 |
| **Ambience**, one short sound every 5 to 14 seconds | | |
| `amb_drips.mp3` | Crystal Caves | game3 click_on_bubble |
| `amb_spores.mp3` | Mushroom Grottoes | game3 convert_to_bubbles |
| `amb_lava.mp3` | Ember Depths | game8 tiles_expode_v5 |
| `amb_wind.mp3` | Frozen Hollows | game8 car_flies_away_v2 |
| **Warning** | | |
| `growl_small.mp3` | Regular monsters in this cave; quietly when they are in the next one | game8 engine_roar_enemy_forward_v1 |
| `growl_elite.mp3` | The same for an elite | game6 boss_wave_start_large |
| **Items** | | |
| `item_pickup.mp3` | Taking a potion, bomb or smoke bomb | game6 bonus_taken_var1 |
| `key_pickup.mp3` | Taking a key | game3 convert_to_crystal |
| `item_drop.mp3` | Putting a thing down | game8 cascade_tile_gets_filled_v2 |
| `gear_equip.mp3` | Putting on a weapon or armor | game6 weapon_dagger |
| `potion.mp3` | Drinking a potion | game2 gate_positive |
| `smoke.mp3` | Using a smoke bomb | game6 afterburners_activated |
| `bomb.mp3` | A bomb breaks a wall; quietly, the wall behind the chest falls | game2 fight_explosion |
| **Doors** | | |
| `door_locked.mp3` | Pressing a door without its key | game2 gate_negative |
| `door_unlock.mp3` | The key goes into the lock and turns | Made by labs/tests/make-sfx.js |
| `door_open.mp3` | The stone leaves grind open and stop with a thud; 1.6 s from the start to the thud. Also when the wall behind the chest starts to fall | Made by labs/tests/make-sfx.js |
| **Cards** | | |
| `card_place.mp3` | A card is played; quieter for the enemy | game4 order_change |
| `card_shine.mp3` | The three cards of a strike light up; quieter for the enemy and on the title screen | Made by labs/tests/make-sfx.js |
| `card_wind.mp3` | The wind carries them to the center of the screen; it swallows them 1.45 s after the start. Quieter on the title screen | Made by labs/tests/make-sfx.js |
| `card_trigger.mp3` | The strike flies at a monster | game6 weapon_plasma |
| `deck_return.mp3` | The played cards come back to the deck | game3 token_clone |
| `deck_swap.mp3` | Two cards are swapped in My Deck | game8 tiles_echange_places_v2 |
| **Dice** | | |
| `coin_toss.mp3` | Deciding who goes first | game3 coin_flip_start |
| `dice_roll.mp3` | The dice are thrown, also on the title screen; quieter when a monster kicks them there | game6 collision_asteroid |
| `dice_place.mp3` | A die is put on a card; quieter for the enemy | game4 tile_stop |
| `dice_reroll.mp3` | A reroll from a weapon or armor is used | game3 coin_flip_result |
| **Battle** | | |
| `battle_start.mp3` | Fight! is pressed; elites use their growl instead | game6 boss_wave_start_small |
| `monster_attack.mp3` | Each monster swings, just before the hit | game6 weapon_fury |
| `hit_light.mp3` | A monster takes less than 10 damage, or is poked or hit on the title screen | game6 collision_var1 |
| `hit_heavy.mp3` | A monster takes 10 damage or more | game8 two_cars_crash_v2 |
| `block_gain.mp3` | Block is gained; quieter for the enemy | game6 bonus_taken_var3 |
| `block_hit.mp3` | An attack hits Block and some is left; also when monsters quarrel on the title screen | game6 collision_var3 |
| `shield_break.mp3` | An attack uses up the last Block | game8 tiles_expode_v1 |
| `shield_clash.mp3` | Two shields ram each other | Made by labs/tests/make-sfx.js |
| `player_hurt.mp3` | The player loses health | game6 player_ship_hit |
| `glass_crack.mp3` | The Deep Spirit cracks the screen | game8 two_cars_crash_v1 |
| `monster_death.mp3` | A monster dies, also on the title screen | game6 enemy explosion |
| **Results and rewards** | | |
| `sting_victory.mp3` | Battle won | game6 weapon_new_level_reached |
| `sting_defeat.mp3` | Death | game8 you_lost |
| `chest_open.mp3` | The chest opens | game6 ship_changed |
| `sting_treasure.mp3` | The gold burst right after it, only when the music is off: otherwise the treasure music starts there | game8 you_won |
| `card_reveal.mp3` | Each treasure card turns over; quietly when a card floats in on the title screen | game8 tiles_echange_places_v3 |
| `card_legendary.mp3` | Added when that card is legendary | game8 reveal_two_tiles_v2 |
| `card_take.mp3` | The chosen card joins the collection | game6 bonus_taken_var2 |
| `stardust.mp3` | The chosen card turns into Stardust; the chest vanishes before the three ways open | game3 click_on_crystal |
| **Interface** | | |
| `ui_tap.mp3` | Any button without a sound of its own | game6 ui_click |
| `ui_error.mp3` | Something is not possible | game6 weapon_level_down |
| `map_open.mp3` | The map opens | game2 button_click |
| `hint_show.mp3` | A hint appears on level 1 | game8 cascade_tile_gets_filled_v1 |

---

## 13. Technical Design

### 13.1 Principles

- Plain HTML, CSS and JavaScript with three.js. No server, accounts or network requests.
- three.js is stored with the game, not loaded from the internet.
- The release build is a single classic script, so the game also runs when `index.html` is opened directly from disk. Browsers block JavaScript modules and `fetch` in that mode, so game data and texts are JavaScript files rather than JSON.

### 13.2 Structure

```text
rogue-dice-caves/
  index.html
  css/style.css
  lib/three.min.js
  src/
    core/      game state, seeded random, save, events
    labyrinth/ generator, validator, map
    battle/    round flow, strike resolver, enemy AI
    data/      cards, gear, enemies, items, levels
    render/    cave builder, monsters, dice, effects, camera
    ui/        screens, deck editor, inventory, input
    audio/     music and sound playback
    i18n/      en.js
  labs/        cave lab, monster lab, battle and labyrinth test pages
  audio/       MP3 files
```

Game logic does not depend on three.js. This lets battles and labyrinths be tested and simulated without graphics.

### 13.3 Data example

```js
{
  id: "M17",
  type: "modifier",
  rarity: "uncommon",
  nameKey: "card.M17.name",
  textKey: "card.M17.text",
  effects: [{ kind: "triggerTotal", formula: { div: 2, add: 0, min: 1 } }]
}
```

### 13.4 Saving

- Progress is saved automatically in the browser's local storage, after every cave, every finished battle and every deck change.
- Closing the page and returning continues from the same place.
- Every battle starts with fresh random numbers: fighting the same battle again from the same save gives a different first turn and different dice.
- A battle in progress is not saved. The save remembers the labyrinth, its state and the last cave; a battle that was left starts again with the health the player had before it.
- The three ways are saved when the chest opens, so a reload never changes them. The chosen biome is saved too. A save from before the ways has no chosen biome: until the first choice, levels 2–5 are Crystal Caves, 6–10 Mushroom Grottoes, 11–15 Ember Depths, 16–20 Frozen Hollows, and later levels are random.
- The save has a version number for future updates.
- Settings offer export and import of the save as a text file, because clearing browser data would delete it.

### 13.5 Localization

The first version is in English. All text is stored in `src/i18n/en.js`. A new language is added as one more file without changing game code, and the layout allows for text up to 40% longer than English.

### 13.6 Performance

- Target: 60 frames per second on a mid-range phone, never below 30.
- Only the current cave and its neighbors are kept in memory.
- Stones, crystals and mushrooms use instancing.
- No more than 4 dynamic lights per cave. The rest of the glow comes from emissive materials. A fight borrows the cave's three lamps instead of adding its own.
- Three quality levels control resolution, particles, shadows and bloom. The game lowers quality automatically if the frame rate drops.
- Every style sheet and script in `index.html` is linked with a code of its content, so a phone never runs new scripts with an old style sheet from its memory. `labs/tests/stamp.js` writes the codes.
- A style sheet that a weak connection loses is asked for again until it is here (`index.html`).

---

## 14. Roadmap

### 14.1 Approach

The look of the caves and the monsters carries the game, so both are built and approved **before** the game itself. Each gets its own test page, a **lab**, that runs without any game rules. The game later uses the same code that was approved in the labs, not a copy.

Rules for every stage:

- A stage starts only after the previous one is approved.
- Approval is given by the game's author, looking at the result on a real phone and on a computer.
- If something is not good enough, it is reworked inside its stage and not postponed to the final polish.

| Stage | Result | Approved when |
|---|---|---|
| 1. Cave Lab | Beautiful generated caves | Any random cave looks good |
| 2. Monster Lab | 14 finished monsters | Each monster is approved separately |
| 3. Battle prototype | Playable battle | Battles are fun and clear |
| 4. Labyrinth prototype | Playable exploration | The puzzle works from entrance to treasure |
| 5. Full game | All systems together | Levels 1–5 can be played from start to finish |
| 6. Content and balance | All levels, cards, gear and audio | Difficulty matches the targets in section 9 |
| 7. Polish and release | Version 1.0 | No known blocking bugs, performance targets met |

### 14.2 Stage 1: Cave Lab

A separate page that shows one cave at a time.

**Lab controls:** new random cave, cave by seed number, biome, passages on or off (forward, left, right), quality level, screen proportions, frame rate counter, save a screenshot with its seed.

**Order of work:**

1. **Shape.** Chamber, walls, floor, ceiling and passages, with no decoration. The space must feel deep and natural.
2. **Light and air.** Glow, mist, dust and light rays.
3. **Crystal Caves.** Crystals, stones and pools. This biome is brought to final quality first and becomes the standard for the others.
4. **Movement.** Flight through a passage into the next cave, and the way back.
5. **Game states.** Locked door in every key color, cracked wall, bomb glow, an opening made by a bomb, glowing eyes in a passage, an item on the floor, the treasure chest.
6. **Other biomes, one at a time:** Mushroom Grottoes, Ember Depths, Frozen Hollows.

**Approval checklist, for each biome:**

- [ ] 50 random caves in a row contain no ugly or broken ones
- [ ] Neighboring caves look clearly different from each other
- [ ] All 8 combinations of passages work and are readable at 9:16
- [ ] The scene looks good on portrait, square and wide screens
- [ ] There is a clear place for monsters and items, and they are easy to see
- [ ] The same seed always gives the same cave
- [ ] Performance targets from 13.6 are met on a mid-range phone

### 14.3 Stage 2: Monster Lab

A separate page that shows monsters inside approved caves.

**Lab controls:** choose the monster, group size, biome and cave seed, play any animation, slow motion, turn around the monster, frame rate counter.

**Monsters are made strictly one at a time.** The next one starts only after the current one is approved.

| Order | Monster | Main challenge |
|---|---|---|
| 1 | Cave Slime | Soft body, transparency, character with very few details |
| 2 | Crystal Spider | Convincing leg movement |
| 3 | Stone Golem | Weight and size, first elite |
| 4 | Spore Puff | Floating, spore cloud |
| 5 | Mushroom Shaman | Gestures and magic |
| 6 | Ember Bat | Flight, wings, sparks |
| 7 | Magma Hound | Four-legged movement, glowing cracks |
| 8 | Frost Wisp | Ghostly body made of light and ice |
| 9 | Ice Crab | Shell, claws, side movement |
| 10 | Deep Spirit | The most impressive monster, second elite |
| 11 | Crystal Lizard | One smooth body with a sail of crystals that it also throws |
| 12 | Pale Witch | Three death caps that move like dancers; throws slices of her own caps |
| 13 | Lava Cobra | Coils and a dancing neck in one body, a bite across the whole distance |
| 14 | Snow Gremlin | Real-looking fur, a face that is cute and creepy at once |

Monsters 11–14 were added after the full game was built: one more regular monster for each biome, made together at the author's request.

**Steps for each monster:** silhouette, then shape and materials, then idle movement, then the other animations, then effects and sounds.

**Animations for each monster:** appearing, idle, attack, block, taking damage, death.

**Approval checklist, for each monster:**

- [ ] Recognizable by its silhouette alone
- [ ] Looks alive even when standing still
- [ ] Fits the style of its biome. Elites fit all four biomes
- [ ] Attack, block and damage are clear without reading any text
- [ ] The largest allowed group fits the 9:16 screen, and each monster can be tapped
- [ ] Its glowing eyes are readable in a dark passage
- [ ] Performance targets are met with a full group in the cave

At the end of the stage, all monsters are viewed together to check that they belong to one world.

### 14.4 Stage 3: Battle prototype

One battle in one approved cave, started directly from a test page.

1. Round flow, card placement, dice and strike resolution, first with simple graphics
2. Enemy decisions, throws and group behavior
3. Starter deck against Cave Slime, then against every other monster
4. Final cards, 3D dice, effects and battle interface
5. All 60 cards and 12 pieces of gear, each checked by an automatic test

**Approved when:** a new player understands a round without help, regular battles last 3–6 rounds, and placing dice feels like a real choice.

### 14.5 Stage 4: Labyrinth prototype

1. Generator and validator, with automatic checks of the 80% rule on thousands of labyrinths
2. Movement between approved caves, and the map
3. Inventory, bombs, keys, healing, dropped items
4. Obstacle chain and protection from dead ends

Battles are replaced by a simple "win or lose" button, so the puzzle is tested on its own.

**Approved when:** every generated labyrinth can be completed, the player always understands where they are, and returning through visited caves is not boring.

### 14.6 Stage 5: Full game

1. Join exploration and battle, including smoke bombs and lasting health
2. Treasure, collection, deck editor and Stardust
3. Level ladder, saving, menus and settings
4. First-time hints on level 1

**Approved when:** levels 1–5 can be played from start to finish, and closing the page at any moment loses nothing except the battle in progress.

### 14.7 Stage 6: Content and balance

1. All levels and biomes, with the choice of the next biome after each treasure (3.7)
2. Music (done) and the remaining sounds
3. Balance simulation repeated with the real game code, including gear and items
4. Playtests with people who have not seen the game

### 14.8 Stage 7: Polish and release

1. Transitions, effects and small interface details
2. Testing on different phones, computers and browsers
3. Performance and loading time
4. Bug fixing and the release build

### 14.9 After version 1.0

- **Status effects:** poison, burning, stun, vulnerability, with new cards that use them.
- **Stardust:** a use for it, for example crafting or upgrading cards.
- **Ideas for later:** more items, enemies, biomes and landmarks, dice with more than six faces, additional languages. New caves and monsters go through the same labs.

---

## 15. Decision Log

### Confirmed by the game's author

- Portrait game that scales in all directions, first-person view, local data only, generated graphics, MP3 audio
- 10 × 10 field with a varying number of caves, 80% rule, map always available
- Obstacle chain of doors, guarded keys and cracked walls. Bomb shortcuts are allowed
- 100 health, 12-card deck, 3-card strikes with 1 Base and 2 Modifiers
- Full deck cycle, cards placed one at a time, dice rolled after all six cards are placed
- Attack and defense Bases only, healing from items only
- Up to 3 enemies with one shared deck and one throw per living enemy
- Two gear slots. Gear and items last one labyrinth
- Health is carried from level to level, with 10 more after a finished one
- Level ladder with replay. Cards come only from the treasure
- Level 1 is a friendly one with its own rules (2.4)
- After the treasure three ways open in the wall: the middle one keeps the biome, the other two lead to random other biomes. The title screen comes after the choice
- Choice of 1 from 3 cards, bonus card for 100% exploration, 4 rarities, 2-copy limit, Stardust
- 4 inventory slots for any items, smoke bomb rules
- Magical cave style with changing biomes
- Tap and keyboard controls, English first with localization support
- Caves are perfected first, then monsters one at a time, and only then the full game is built

### Proposed in this document, to be checked in playtests

- All card, gear, enemy and level numbers
- Defense works before attacks
- Enemies use the same card set as the player
- An enemy group shares one pool of Block
- The coin toss order lasts for the whole battle
- The small charge that prevents dead ends
- The order of monsters and the approval checklists in the roadmap
- Breakable walls glow when a bomb is selected
- Glowing eyes and growls warn about enemies
- Damage from enemies when breaking through with a smoke bomb
- Healing potions restore 25 health and work only outside battle
- After a defeat the hero has at least 50 health
- Difficulty depends on the level and not on the biome; health factors even out the monsters (8.1)
- The chosen biome stays after a defeat or giving up; level 1 is always in the Crystal Caves
