# Credits

## Music

Both tracks are CC0. No attribution is required. The names are still shown on the main menu.

- Menu: "Racing Game Menu" by MintoDog. https://opengameart.org/content/racing-game-menu
- Gameplay: "Heavy Battle 1" by MintoDog. https://opengameart.org/content/heavy-battle-1

`public/music/*.m4a` is the same audio as AAC so iPhone can decode it. Playback is a single looping audio element, not layered copies.

## Graphics

CC0 models and textures, downloaded into `public/assets` and loaded at runtime (not inlined into the page):

Enemy bodies are textured characters generated with Tripo AI (https://tripo3d.ai): fox, bear, raccoon, and the obese Chud bull. They ship in `public/assets/characters/` resized to 1024 WebP and simplified to about 11k triangles. Cat is the fox tinted lilac and narrowed. Nyx is the fox tinted dark violet with glowing cyan eyes. Walk, run, attack, hit, death, and the Chud waddle are procedural clips on the Mixamo skeleton. The older generated meshes and CC0 animals remain as fallbacks.

- Quaternius, CC0, via the 2022 copies in https://github.com/trebeljahr/quaternius-showcase (do not mix with newer Quaternius packs that use the Quaternius Asset License):
  - Ultimate Animated Animals: Fox, Bull (used as the bear and the Chud boss), Wolf (thrower and Nyx), Husky (cat stand-in; that pack has no cat or raccoon).
  - Modular Men: Farmer, recolored per teammate (flannel, overalls, camo) and posed on the skeleton. The platformer pack's animated character is a mascot, not a person, and the only walking human in that CC0 set is the knight, so teammates stay the farmer.
  - Kenney Animal Pack Remastered was checked and is 2D sprites, so it is not in the game. Poly Pizza's search API refused unauthenticated downloads. The 2022 CC0 animal pack still has no cat, raccoon, bear, or pig, so those enemies stay the husky, wolf, and bull. The Chud is that bull with a separate round belly, a backwards cap, and a waddle.
  - Survival Kit: Pistol, Revolver, Shotgun viewmodels.
  - Nature / Simple Nature / Platformer: palm, dead birch, rock, bush, crate.
- ambientCG, CC0: Wood049 planks, resized to 512 JPG.
- Poly Haven, CC0: aerial beach sand (`aerial_beach_01`), resized to 512 JPG. Roughness is forced high so the sand does not specular-blow out.

The animal clips (Walk, Gallop, Attack, Hit, Death) play through Three.js AnimationMixer. Teammate walk cycles swing the farmer skeleton. Barricade boards, shack walls, swamp ground, and the club floor use the PBR maps. Tone mapping is ACES Filmic with a low exposure so the sand stays sand. One shadow-casting sun per map. If a file fails to load, the older procedural mesh is still there as a fallback.
