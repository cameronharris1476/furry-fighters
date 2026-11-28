# Furry Front

A cartoon first-person wave shooter. Mascot-suit animals rush the arena, pop into smoke, and drop coins. Coins buy spinning loot crates that upgrade your guns, health, and abilities. Built for a phone in landscape, and it also plays with a mouse and keyboard.

Everything on screen is procedural low-poly geometry. There are no downloaded models, textures, or audio files.

## Play

```bash
npm install
npm run dev
```

Open the URL Vite prints (port **8737**). On a phone, use landscape. In portrait the game asks you to rotate.

The installed site is [https://cameronharris1476.github.io/furry-front/](https://cameronharris1476.github.io/furry-front/). Co-op invite links use the address of the page you opened, so hosting from that site texts a `github.io` join link.

```bash
npm run build
npm run preview
```

`npm run build` writes a single self-contained `dist/index.html` (JS and CSS inlined) plus `manifest.webmanifest`, `sw.js`, and icons. Paths are relative, so the folder can live at a subpath such as `https://<user>.github.io/furry-front/`. Add it to the home screen for a standalone icon. The app saves the run on this device, including when iOS suspends it, and the menu offers Continue. A service worker loads the newest `index.html` when you are online and falls back to the last copy when you are not. `.github/workflows/pages.yml` builds `dist/` and deploys it to GitHub Pages after the repo is on GitHub.

## Controls

Landscape touch:

- Left stick moves
- Swipe the open screen to look around. That turn is direct and does not fire. The aim stick stays fixed in the bottom-right for fine aim, and the gun fires the whole time it is held. The two work together. A light aim assist sticks to nearby mascots while you fire
- The gear on the menu and in the shop has Aim sensitivity and Look (swipe) sensitivity. Both save on this device and apply immediately
- JUMP, GUN, and SHOP sit above the aim stick. An empty gun reloads on its own
- Pick Dale, Rusty, Boone, or Wyatt on the menu. Co-op teammates use that character, with a walk, a jump, and a downed pose, and a name tag in that character's color. Your sleeves and hands match in first person
- Graphics stay on the high preset. On a phone the pixel ratio is capped so the bloom pass can still hold a high frame rate
- Host co-op, then Text invite. That opens Messages with the join link and room code filled in. Copy link and Share sheet are the backups. Switching to Messages keeps the same room; come back and the link still works. The free PeerJS broker has no TURN relay, and the host tab has to stay open
- Ability buttons appear when a crate unlocks them
- Stand at a boarded window and tap Rebuild +10. Boards go back on while you stay in range, 10 coins a plank

Desktop:

- Click the view to capture the mouse
- WASD move, R reload, Space jump, B or Tab shop, Esc closes the shop
- 1–4 select guns you own
- Shift dash, G grenade, Q slow-time, F shockwave (once unlocked)

The case kiosk on each map opens the shop during a fight. Between waves the shop opens from anywhere. Combat pauses while it is open.

## Maps

- **Salt Shack** — beach, palms, shack, ocean
- **Bog Walk** — swamp, mangroves, fog, boardwalks (water off the boards is slow)
- **Klub Keller** — Berlin basement club, dance floor, bar, DJ booth

## Debug

Add these query params to skip into a fight:

- `?map=beach&wave=5` starts on wave 5 (the Chud)
- `?map=club&wave=1&coins=2000` starts with coins for crates

`window.__game` exposes the same hooks in the console (`start`, `addCoins`, `apply`, `snapshot`).

## Checks

```bash
npm test
npm run typecheck
```

`tests/iphone.mjs` drives a headless browser at an iPhone landscape size (844×390) and checks maps, touch input, shooting, coins, the wave-5 boss, and a crate spin. Point it at a running server with `GAME_URL`.

See [DESIGN.md](DESIGN.md) for enemies, crates, and the performance notes.
