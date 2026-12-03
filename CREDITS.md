# Credits

## Music

Both tracks are CC0. No attribution is required. The names are still shown on the main menu.

- Menu: "Racing Game Menu" by MintoDog. https://opengameart.org/content/racing-game-menu
- Gameplay: "Heavy Battle 1" by MintoDog. https://opengameart.org/content/heavy-battle-1

`public/music/*.m4a` is the same audio as AAC so iPhone can decode it. Playback is a single looping audio element, not layered copies.

## Graphics

CC0 models and textures, downloaded into `public/assets` and loaded at runtime (not inlined into the page):

Enemy bodies are textured characters generated with Tripo AI (https://tripo3d.ai): fox, bear, raccoon, and the obese Chud bull. They ship in `public/assets/characters/` resized to 1024 WebP and simplified to about 11k triangles. Cat is the fox tinted lilac and narrowed. Nyx is the fox tinted dark violet with glowing cyan eyes. Walk, run, attack, hit, death, and the Chud waddle are procedural clips on the Mixamo skeleton. The older generated meshes and CC0 animals remain as fallbacks.

- Quaternius, CC0, via the 2022 copies in https://github.com/trebeljahr/quaternius-showcase (newer Quaternius packs use the Quaternius Asset License, which is not CC0, so they are not in the game). Pack pages that still link the CC0 deed: https://creativecommons.org/publicdomain/zero/1.0/
  - Ultimate Animated Animals: Fox, Bull (used as the bear and the Chud boss), Wolf (thrower and Nyx), Husky (cat stand-in; that pack has no cat or raccoon).
  - Modular Men: Farmer, recolored per teammate. https://quaternius.com/packs/ultimatemodularcharacters.html The farmer skeleton's rest pose did not survive a first-person cutout (the arms aimed straight up), so the viewmodel hands are small gloved meshes in the shirt color instead.
  - Survival Kit: Pistol and Shotgun viewmodels. https://quaternius.com/packs/survival.html
  - Sci-fi Modular Guns: SMG_1 (`public/assets/guns/smg.glb`) and AR_3 (`public/assets/guns/rifle.glb`). https://quaternius.com/packs/scifimodularguns.html
  - Medieval Village: crate, barrel, fence, bags (sandbag stacks). https://quaternius.com/packs/medievalvillage.html
  - Nature: wood log (driftwood). https://quaternius.com/packs/stylizednaturemegakit.html
  - Ultimate Fantasy RTS: rock cluster. https://quaternius.com/packs/ultimatefantasyrts.html
  - Nature / Simple Nature / Platformer: palm, dead birch, bush.
  - Kenney's site blocked a direct zip download from this environment. Poly Pizza's API requires a key. The Universal Animation Library is CC0 on its pack page but is only offered as an itch.io button, so it was not downloaded. Enemy walks stay procedural clips on the existing rigs: one leg drags, the torso hunches, the arms reach, and each enemy starts at a different phase. Mixamo was not used.
- ambientCG, CC0: Wood049 planks, resized to 512 JPG.
- Poly Haven, CC0: aerial beach sand (`aerial_beach_01`), resized to 512 JPG. Roughness is forced high so the sand does not specular-blow out.

The animal clips (Walk, Gallop, Attack, Hit, Death) play through Three.js AnimationMixer. Teammate walk cycles swing the farmer skeleton. Barricade boards, shack walls, swamp ground, and the club floor use the PBR maps. Tone mapping is ACES Filmic with a low exposure so the sand stays sand. One shadow-casting sun per map. If a file fails to load, the older procedural mesh is still there as a fallback.
