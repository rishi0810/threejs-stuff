# Game plan

A soulslike in the browser. A knight is betrayed, wakes lost in the wilderness, and fights boss
after boss until the betrayer is found.

## Decided

| Topic | Decision |
| --- | --- |
| Goal | Playable demo from a browser link, growing into the full game |
| Full vision | Large open world, 12-15 bosses, many mobs |
| Build order | Region by region. Region 1 is the current map and is the demo |
| Combat | Dodge and stamina, in the Dark Souls / Elden Ring style |
| Death | Respawn at the last bonfire, nothing lost |
| Survival | Theme only: no hunger or thirst meters |
| Progression | Spend XP on stats; find 4-6 distinct weapons, upgrades and charms |
| Hero | Human knight, about 1.8 m |
| Art | Custom models |
| Time | 5-10 hours a week |

## Assumptions (change any of these)

- Mobs come back when you rest or die. A boss returns to full health if you die; once beaten it stays dead.
- With nothing lost on death, difficulty comes from the bosses and from limited healing per rest.
- Regions load one at a time through passes and gates, so there is no streaming system to build.
- Keyboard and mouse first, gamepad before the demo ships. No mobile.

## Core loop

Explore from a bonfire -> fight mobs for XP -> find chests and shortcuts -> rest and level up ->
beat a boss -> gain a weapon, a story clue and a way forward.

## Phases

A phase is finished when its test passes, not when its list is ticked.

### 1. Knight and one good fight
- Put the project in git
- Resize the hero to 1.8 m and retune walk, attacks, jump and climb; plain knight stand-in body
- Health, stamina, hit detection, hit reactions
- Dodge roll with a safe window, lock-on camera, healing flask
- One mob: notices, approaches, telegraphs, attacks, staggers, dies
- Death and respawn

**Test:** fighting the same mob ten times in a row is still fun.

### 2. First boss
- Boss arena, health bar, 5-6 attacks, second stage at half health
- Attacks described as data, so later bosses are mostly new data

**Test:** a new player loses several times, knows why each time, and wants another go.

### 3. The loop
- Bonfires, XP, levelling (health, stamina, strength, dexterity)
- Chests, pickups, second weapon with its own moves, weapon upgrades, charms
- Inventory and level-up screens, saving in the browser

**Test:** you can play, close the tab, come back and carry on stronger.

### 4. Region 1 content
- 4 mob types placed across the map
- 3 bosses: forest/lake, cathedral, castle. The castle opens once the other two are beaten
- Chests, shortcuts, bonfires, opening scene, one story clue per boss

**Test:** start to finish in roughly 1-2 hours, all in greybox.

### 5. Demo
- Final models replace the stand-ins
- Sound, music, effects, title and settings screens, gamepad, performance
- Put it online and watch people play

**Test:** strangers finish it, or quit for reasons we can name.

### 6+. Further regions
Same recipe each time: map, 2-4 new mobs, bosses, one or two weapons, story.

| Region | Bosses | Running total |
| --- | --- | --- |
| 1. The plains (current map) | 3 | 3 |
| 2. To be decided | 4 | 7 |
| 3. To be decided | 4 | 11 |
| 4. The betrayer | 3 | 14 |

## Biggest risk: custom models

Custom art for 14 bosses and many mobs is more work than all the code. To keep it possible:

- One shared human skeleton for the hero, most mobs and most bosses. Bosses differ by size, armour, weapon and moves.
- Animate in code, as now, so models need a skeleton but no hand-made animation.
- At most one non-human boss per region.
- Greybox stand-ins until phase 5. Nothing is modelled before its fight is fun.

## Not in scope

Multiplayer, magic, armour sets, crafting, hunger, mounts, mobile, dialogue choices.

## Open

- Who the betrayer is. Needed before phase 4, when the first clues are written.
- Who makes the models, and in what style. Needed before phase 5; a test model during phase 3 would expose problems early.
- Names: game, hero, regions.
- Themes for regions 2 and 3.
