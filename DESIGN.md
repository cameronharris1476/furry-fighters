# Furry Fighters — design

Cartoon mascot-suit horde mode. Nothing graphic: a kill is a pop, a puff of particles, and a coin. The Chud is a big round mascot in a too-small shirt and a red cap, not a gore set-piece.

## Loop

1. Pick Salt Shack, Bog Walk, or Klub Keller.
2. A short ready beat, then a wave spawns from the edges.
3. Clear the wave. You recover a quarter of missing health.
4. Fourteen seconds to walk to the case kiosk or just open the shop, then the next wave starts. The countdown pauses while the shop or a crate spin is open.
5. At 0 health the run ends and shows the wave you reached. Retry resets upgrades and coins. Best wave per map stays in `localStorage`.

## Waves

| Wave | Who shows up |
| --- | --- |
| 1 | Fox rushers only |
| 2 | Bears join |
| 3 | Raccoon chuckers (they throw coconuts) |
| 4 | Alley cats (they leap) |
| 5, 10, 20… | The Chud, plus a few minions |
| 15, 25… | Nyx, a tall club cat, plus minions |

Regular enemies gain about 20% health, 10% damage, and a little speed each wave, and the spawn list gets longer. The cap of 8 alive keeps the phone from filling with bodies; the rest wait in a queue. Boss health steps up each time that boss returns (wave 10's Chud is much fatter in hit points than wave 5's).

Foxes are fast and melee. Bears are slow, tough, and wind up a slap. Raccoons keep distance and lob a projectile. Cats leap. The Chud waddles, belly-slams a ring you can jump, and charges. Nyx screeches (you move slower), leaps, and swipes.

## Crates

Three crates, shared prize pool, different prices and odds:

| Crate | Price | Odds (common / rare / epic / legendary) |
| --- | --- | --- |
| Driftwood Crate | 100 | 70 / 22 / 7 / 1 |
| Neon Cache | 350 | 42 / 36 / 16 / 6 |
| Golden Belly | 800 | 22 / 34 / 28 / 16 |

A spin builds a horizontal reel, eases to a stop on a pre-rolled prize, and plays a tick per card. Skip lands on the same prize. Colors: blue common, purple rare, pink epic, gold legendary.

Prizes change the live build, not a cosmetic inventory:

- Body: max HP, move speed, regen. Jump height does not come from crates.
- Co-op only, and only while two or more players are in the match: faster revives, longer bleed-out, more health on revive, a team coin bonus, and a proximity damage aura. Those prizes never appear in a solo crate.

A run is Easy, Normal, Hard, or Nightmare. The host picks it and everyone sees it. Up to six players share a room. Enemy health, speed, damage, and how many spawn scale with that difficulty and with the party size. Players cannot stand in a barricade opening or in the spawn pocket behind it. Enemies still enter when the boards are down, and shots still pass through.
- Guns: damage, fire rate, magazine, reload, and unlocks for Spray (SMG), Scatter (shotgun), Marksman (rifle)
- Abilities: dash, grenade, slow-time, shockwave. A duplicate raises the ability's level (shorter cooldown, stronger effect, shown as ★2)
- A duplicate weapon unlock raises that gun's rank the same way (Scatter ★2) with more damage, fire rate, and magazine size

You start with a sidearm and a little out-of-combat regen. Unlocking a gun you already own adds damage instead. Magazines refill when a crate resolves so the new size is obvious. Wave 1 pays enough, if you clear it, for one Driftwood Crate.

## Guns and abilities

Sidearm is the starter. Spray is fast and loose. Scatter is twelve pellets in a tight cone, hard-hitting up close and weak at range. Marksman is the accurate high-damage rifle. Headshots deal 1.75×. Shots stop on walls and pillars. Grenades explode in a wide, high-damage blast. Guns reload themselves when the magazine is empty.

Dash is a short burst with a moment of safety. Grenades arc and pop. Slow-time drags enemies and their coconuts, not you. Shockwave knocks the crowd back.

## Maps

Each arena is a walkable yard with cover, a case kiosk (yellow stand, pink balloon), and spawn points around the rim.

- Salt Shack: sand, a wooden shack you can step into, palms, crates, and an ocean you cannot walk into.
- Bog Walk: a cross of boardwalks over murky water. Off the boards you move slower. Mangrove trunks block shots and paths.
- Klub Keller: a dark room, bar, DJ booth, pillars, speakers, neon strips, and a dance floor that cycles color. Strobes ease off when the OS asks for reduced motion.

## Phone

Touch is the main input. The stick and buttons are shown when the pointer is coarse or the short side of the window is 520px or less, which covers an iPhone in landscape (844×390). A portrait viewport shows a rotate gate instead of a broken layout. The page is a fullscreen web app: `apple-mobile-web-app-capable`, a manifest with `orientation: landscape`, and safe-area padding.

Rendering stays cheap on purpose. One merged Lambert mesh per map, shared low-poly parts on the mascots (about 8×6 spheres), a pixel ratio cap of 1.25 on small screens, no shadow maps, and a handful of lights. The club's color comes from a dance-floor shader and a few point lights, not a post stack.

Sound is WebAudio synthesis (shots, hits, coins, crate ticks, a small fanfare). The first tap unlocks the audio context. There is a mute toggle.

## Round flow

Clearing a round does not open a popup. A small NEXT countdown runs for 15 seconds, then the next round starts on its own. The shop button works during the countdown and during the fight; opening it pauses the clock. The round number is a chalk tally in the corner (a numeral after round 10).

Enemies arrive at boarded windows in the perimeter. They tear boards off one at a time. Stand inside a window and tap Rebuild +10 to put planks back for 10 coins each. While any boards remain, that gap is closed. Grid A* routes everyone around cover once they are inside.

Touch is twin-stick plus a swipe look. The left stick moves. A finger sliding on open screen turns the camera directly and does not fire. The aim stick is fixed in the bottom-right for fine aim and fires until you let go. Sticks, swipe, and buttons each keep their own finger. Aim turning uses a dead zone, a wide slow band, and a smoothed rate. Aim sensitivity and look (swipe) sensitivity live in the gear menu on the title screen and in the shop, and both are stored locally. Aim assist only tugs while a shot is being held. Desktop still uses the mouse and click-to-fire. Graphics stay on the high preset (bloom and vignette), with a lower pixel ratio on a phone.

The menu offers four cartoon shooters: Dale (trucker cap and flannel), Rusty (overalls, mullet, no shirt), Boone (camo and a beard), and Wyatt (cowboy hat and sunglasses). The choice is stored locally and sent with co-op movement, so each teammate is that person, name tag included. The first-person gun wears the same sleeve and hand colors.

## Known gaps

- Enemies steer and slide on boxes. They do not use a navmesh, so a tight corner can make them sidestep for a moment.
- A death wipes the run. Only the best wave is saved.
- Audio is synthesized, not recorded.
- The single-file build inlines the game. Add to Home Screen wants the manifest and icons that sit next to it in `dist/`.
- Nyx is the second boss and first appears on wave 15. Earlier boss waves are the Chud, scaled up.
