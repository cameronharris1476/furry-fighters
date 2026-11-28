import { chromium } from "playwright";
import fs from "node:fs";

const url = process.env.GAME_URL || "http://127.0.0.1:8737/";
const out = "/opt/cursor/artifacts";
fs.mkdirSync(out, { recursive: true });

const errors = [];
const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 2,
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
});
const page = await context.newPage();
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
});

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

await page.goto(url, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__game && document.body.classList.contains("touch-ui"));
await page.waitForTimeout(700);
await page.evaluate(() => document.querySelector("[data-folk='wyatt']")?.click());
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/screenshot_v4_characters.png` });
await page.click("#btn-settings");
await page.waitForSelector("#settings.on");
const sens = await page.evaluate(() => ({
  value: document.getElementById("sens").value,
  read: document.getElementById("sens-value").textContent,
  look: document.getElementById("look-sens").value,
  lookRead: document.getElementById("look-sens-value").textContent,
}));
assert(Number(sens.value) <= 0.7, `default aim sensitivity too high ${sens.value}`);
assert(Math.abs(Number(sens.look) - 1) < 0.02, `default look sensitivity ${sens.look}`);
await page.screenshot({ path: `${out}/screenshot_v6_settings.png` });
await page.evaluate(() => {
  const slider = document.getElementById("sens");
  slider.value = "0.4";
  slider.dispatchEvent(new Event("input", { bubbles: true }));
});
const saved = await page.evaluate(() => localStorage.getItem("furry-front-sens"));
assert(saved === "0.4", `sensitivity did not save (${saved})`);
await page.evaluate(() => {
  const slider = document.getElementById("look-sens");
  slider.value = "1.4";
  slider.dispatchEvent(new Event("input", { bubbles: true }));
});
const lookSaved = await page.evaluate(() => localStorage.getItem("furry-front-look"));
assert(lookSaved === "1.4", `look sensitivity did not save (${lookSaved})`);
await page.evaluate(() => {
  const slider = document.getElementById("look-sens");
  slider.value = "1";
  slider.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.click("#btn-settings-close");
await page.evaluate(() => {
  const slider = document.getElementById("sens");
  slider.value = "0.65";
  slider.dispatchEvent(new Event("input", { bubbles: true }));
});
await page.screenshot({ path: `${out}/screenshot_menu.png` });

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(200);
const rotateVisible = await page.locator("#rotate").isVisible();
assert(rotateVisible, "portrait should show the rotate prompt");
await page.screenshot({ path: `${out}/screenshot_rotate_prompt.png` });
await page.setViewportSize({ width: 844, height: 390 });
await page.waitForTimeout(200);
assert(!(await page.locator("#rotate").isVisible()), "landscape should hide the rotate prompt");

const backgrounds = {};
for (const id of ["beach", "swamp", "club"]) {
  await page.evaluate((map) => window.__game.start(map, { wave: 1 }), id);
  await page.waitForTimeout(400);
  const snap = await page.evaluate(() => window.__game.snapshot());
  assert(snap.map === id, `map ${id} did not load (${snap.map})`);
  assert(snap.phase === "playing", `${id} phase ${snap.phase}`);
  assert(snap.windows.length >= 4, `${id} missing barricades`);
  backgrounds[id] = snap.background;
  await page.evaluate(() => window.__game.pose("vista"));
  await page.waitForTimeout(250);
  await page.evaluate(() => document.getElementById("banner")?.classList.remove("show"));
  await page.screenshot({ path: `${out}/screenshot_v3_${id}.png` });
  const touchUi = await page.evaluate(() => {
    const stick = document.getElementById("stick").getBoundingClientRect();
    const aim = document.getElementById("aimstick").getBoundingClientRect();
    const cluster = document.getElementById("cluster").getBoundingClientRect();
    const overlap = !(aim.right < cluster.left || aim.left > cluster.right || aim.bottom < cluster.top || aim.top > cluster.bottom);
    return {
      stick: getComputedStyle(document.getElementById("stick")).display,
      aim: getComputedStyle(document.getElementById("aimstick")).display,
      fire: document.getElementById("btn-fire"),
      auto: document.getElementById("btn-auto"),
      aimRight: aim.right,
      aimBottom: aim.bottom,
      overlap,
      width: window.innerWidth,
      height: window.innerHeight,
      stickLeft: stick.left,
    };
  });
  assert(touchUi.stick !== "none", "joystick hidden");
  assert(touchUi.aim !== "none", "aim stick hidden");
  assert(!touchUi.fire && !touchUi.auto, "fire and auto buttons should be gone");
  assert(touchUi.aimRight > touchUi.width - 24 && touchUi.aimBottom > touchUi.height - 24, `aim stick is not bottom-right ${JSON.stringify(touchUi)}`);
  assert(touchUi.overlap === false, `aim stick overlaps the buttons ${JSON.stringify(touchUi)}`);
}
assert(backgrounds.beach !== backgrounds.swamp && backgrounds.swamp !== backgrounds.club, JSON.stringify(backgrounds));

await page.evaluate(() => window.__game.start("beach", { wave: 1 }));
await page.waitForTimeout(200);
const moved = await page.evaluate(async () => {
  const before = window.__game.player();
  const stick = document.getElementById("stick");
  const rect = stick.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const ev = (type, x, y) =>
    stick.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 7,
        pointerType: "touch",
        isPrimary: true,
        buttons: 1,
        clientX: x,
        clientY: y,
      }),
    );
  ev("pointerdown", cx, cy - 42);
  ev("pointermove", cx, cy - 42);
  await new Promise((r) => setTimeout(r, 450));
  const after = window.__game.player();
  ev("pointerup", cx, cy);
  return { before, after, rect };
});
const dz = moved.after.z - moved.before.z;
const dx = moved.after.x - moved.before.x;
assert(Math.hypot(dx, dz) > 0.35, `joystick did not move player ${JSON.stringify(moved)}`);

const looked = await page.evaluate(async () => {
  const before = window.__game.player().yaw;
  const look = document.getElementById("aimstick");
  const rect = look.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const ev = (type, x, y) =>
    look.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 8,
        pointerType: "touch",
        isPrimary: true,
        buttons: 1,
        clientX: x,
        clientY: y,
      }),
    );
  ev("pointerdown", cx + 40, cy);
  ev("pointermove", cx + 40, cy);
  await new Promise((r) => setTimeout(r, 450));
  const after = window.__game.player().yaw;
  ev("pointerup", cx, cy);
  return { before, after };
});
assert(Math.abs(looked.after - looked.before) > 0.05, `aim stick did not yaw ${JSON.stringify(looked)}`);

const swiped = await page.evaluate(async () => {
  window.__game.clearMobs();
  window.__game.spawn("fox", 0, 2);
  const beforeYaw = window.__game.player().yaw;
  const beforeKills = window.__game.snapshot().kills;
  const canvas = document.getElementById("view");
  const rect = canvas.getBoundingClientRect();
  const x = rect.left + rect.width * 0.42;
  const y = rect.top + rect.height * 0.48;
  const ev = (type, cx, cy) =>
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 21,
        pointerType: "touch",
        isPrimary: true,
        buttons: 1,
        clientX: cx,
        clientY: cy,
      }),
    );
  ev("pointerdown", x, y);
  ev("pointermove", x + 180, y);
  await new Promise((r) => setTimeout(r, 300));
  const after = window.__game.snapshot();
  ev("pointerup", x + 180, y);
  const jump = document.getElementById("btn-jump");
  const jr = jump.getBoundingClientRect();
  const yawBeforeButton = window.__game.player().yaw;
  jump.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 22, pointerType: "touch", buttons: 1, clientX: jr.left + 8, clientY: jr.top + 8 }));
  jump.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: 22, pointerType: "touch", buttons: 1, clientX: jr.left + 40, clientY: jr.top + 8 }));
  jump.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 22, pointerType: "touch", buttons: 0, clientX: jr.left + 8, clientY: jr.top + 8 }));
  return { beforeYaw, afterYaw: window.__game.player().yaw, beforeKills, afterKills: after.kills, buttonYaw: window.__game.player().yaw - yawBeforeButton };
});
assert(Math.abs(swiped.afterYaw - swiped.beforeYaw) > 0.45, `swipe look too small ${JSON.stringify(swiped)}`);
assert(swiped.afterKills === swiped.beforeKills, `swipe look fired ${JSON.stringify(swiped)}`);
assert(Math.abs(swiped.buttonYaw) < 0.05, `button drag turned the camera ${swiped.buttonYaw}`);

await page.evaluate(() => {
  const look = document.getElementById("aimstick");
  const rect = look.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  look.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 11, pointerType: "touch", isPrimary: true, buttons: 1, clientX: cx + 28, clientY: cy - 16 }));
  look.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, cancelable: true, pointerId: 11, pointerType: "touch", isPrimary: true, buttons: 1, clientX: cx + 28, clientY: cy - 16 }));
});
await page.waitForTimeout(80);
await page.screenshot({ path: `${out}/screenshot_v6_hud.png` });
await page.evaluate(() => {
  const look = document.getElementById("aimstick");
  const rect = look.getBoundingClientRect();
  look.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 11, pointerType: "touch", buttons: 0, clientX: rect.left, clientY: rect.top }));
});

const shot = await page.evaluate(async () => {
  window.__game.teleport(0, -4, Math.PI, -0.12);
  window.__game.spawn("fox", 0, 2);
  await new Promise((r) => setTimeout(r, 400));
  const before = window.__game.snapshot();
  const look = document.getElementById("aimstick");
  const rect = look.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  look.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId: 4, pointerType: "touch", isPrimary: true, buttons: 1, clientX: cx, clientY: cy }));
  await new Promise((r) => setTimeout(r, 500));
  look.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true, pointerId: 4, pointerType: "touch", buttons: 0, clientX: cx, clientY: cy }));
  const after = window.__game.snapshot();
  return { before, after };
});
const ahead = (list) => {
  const fox = list.find((e) => Math.abs(e.x) < 1.6 && e.z > 0 && e.z < 3.5);
  return fox ? fox.hp : 0;
};
const beforeHp = ahead(shot.before.enemies);
const afterHp = ahead(shot.after.enemies);
assert(beforeHp > 0 && (afterHp < beforeHp || shot.after.kills > shot.before.kills), `shots missed ${JSON.stringify({ before: shot.before.enemies, after: shot.after.enemies })}`);

const economy = await page.evaluate(async () => {
  window.__game.spawn("bear", 3, 3);
  const coins = window.__game.snapshot().coins;
  window.__game.slayAll();
  await new Promise((r) => setTimeout(r, 1200));
  return { coins, after: window.__game.snapshot() };
});
assert(economy.after.coins > economy.coins, `coins did not increase ${JSON.stringify(economy)}`);
assert(economy.after.between === true, `wave did not enter the break ${JSON.stringify(economy.after.phase)}`);
assert(economy.after.breakLeft > 8 && economy.after.breakLeft <= 15, `countdown ${economy.after.breakLeft}`);
assert((await page.locator("#intermission").isVisible()) === false, "old wave popup is visible");
assert(await page.locator("#next-round").isVisible(), "countdown hidden");

const boards = await page.evaluate(async () => {
  window.__game.start("beach", { wave: 1 });
  window.__game.slayAll();
  const snap = window.__game.snapshot();
  const gate = snap.windows[0];
  const states = snap.enemies.map((e) => e.kind);
  window.__game.rip(gate.id);
  const ripped = window.__game.snapshot().windows[0].boards;
  const side = snap.windows.find((w) => Math.abs(w.x) > 15) || gate;
  window.__game.teleport(side.x, side.z, 0, 0);
  const pushed = window.__game.unstick();
  const trapped = Math.hypot(pushed.x - side.x, pushed.z - side.z) < 0.25;
  window.__game.slayAll();
  window.__game.teleport(gate.inX, gate.inZ, 0, 0);
  const coins = window.__game.snapshot().coins;
  window.__game.holdRepair(true);
  let after = window.__game.snapshot();
  for (let i = 0; i < 24 && after.windows[0].boards < gate.max; i++) {
    await new Promise((r) => setTimeout(r, 100));
    after = window.__game.snapshot();
  }
  window.__game.holdRepair(false);
  const here = window.__game.player();
  const path = window.__game.path(5, -5, 5, 6);
  return { count: snap.windows.length, max: gate.max, ripped, boards: after.windows[0].boards, coins, afterCoins: after.coins, states, path, trapped, phase: after.phase, hp: after.hp, here, inn: { x: gate.inX, z: gate.inZ } };
});
assert(boards.count >= 4, "not enough barricades");
assert(boards.max >= 4, "boards missing");
assert(boards.ripped === boards.max - 1, `rip failed ${boards.ripped}`);
assert(boards.boards === boards.max, `repair failed ${JSON.stringify({ boards: boards.boards, coins: boards.coins, after: boards.afterCoins, trapped: boards.trapped })}`);
assert(boards.afterCoins >= boards.coins + 10, "repair did not pay coins");
assert(boards.trapped === false, "player stayed inside a barricade");
assert(boards.path.length >= 2, `path too short ${JSON.stringify(boards.path)}`);
const detour = boards.path.some((p) => Math.abs(p.x - 5) > 1.1);
assert(detour, `path did not route around cover ${JSON.stringify(boards.path)}`);

const idle = await page.evaluate(async () => {
  window.__game.teleport(0, -4, Math.PI, -0.12);
  window.__game.clearMobs();
  window.__game.spawn("fox", 0, 2);
  const front = (list) => list.filter((e) => e.z > -8).reduce((sum, e) => sum + e.hp, 0);
  const before = front(window.__game.snapshot().enemies);
  await new Promise((r) => setTimeout(r, 600));
  const after = window.__game.snapshot();
  return { before, hp: front(after.enemies), kills: after.kills };
});
assert(idle.hp === idle.before && idle.kills === 0, `gun fired without the aim stick ${JSON.stringify(idle)}`);

await page.evaluate(() => window.__game.pose("barricade"));
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/screenshot_v3_barricade.png` });
await page.evaluate(() => {
  const w = window.__game.snapshot().windows.find((item) => Math.abs(item.x) > 15) || window.__game.snapshot().windows[0];
  window.__game.rip(w.id);
  window.__game.teleport(w.inX, w.inZ, 0, 0);
  window.__game.freeze(false);
});
await page.waitForTimeout(300);
assert(await page.locator("#rebuild").isVisible(), "rebuild prompt hidden");
await page.screenshot({ path: `${out}/screenshot_v3_rebuild.png` });
await page.evaluate(() => window.__game.showBreak(6, 12));
await page.waitForTimeout(150);
await page.screenshot({ path: `${out}/screenshot_v3_tally.png` });
const tally = await page.evaluate(() => {
  const c = document.getElementById("tally");
  const round = document.getElementById("next-round");
  return { visible: round && round.classList.contains("on"), text: round ? round.textContent : "", pixels: c.toDataURL().length };
});
assert(tally.visible && tally.text.includes("12"), `tally countdown ${tally.text}`);
assert(tally.pixels > 1000, "tally canvas empty");

await page.evaluate(() => window.__game.start("beach", { wave: 5 }));
await page.waitForFunction(() => window.__game.snapshot().bosses.some((b) => b.kind === "chud" && b.hp > 500), { timeout: 4000 });
const bossSnap = await page.evaluate(() => window.__game.snapshot());
assert(bossSnap.wave === 5, `expected wave 5, got ${bossSnap.wave}`);
await page.evaluate(() => window.__game.pose("boss"));
await page.waitForTimeout(250);
await page.evaluate(() => document.getElementById("banner")?.classList.remove("show"));
const bossBar = await page.locator("#bossbar").isVisible();
assert(bossBar, "boss health bar hidden");
await page.screenshot({ path: `${out}/screenshot_v3_boss.png` });

const upgrade = await page.evaluate(() => {
  window.__game.forceReward("hot-barrel");
  window.__game.addCoins(500);
  window.__game.openShop();
  return window.__game.gun().damage;
});
await page.click("#btn-settings-shop");
await page.waitForSelector("#settings.on");
await page.click("#btn-settings-close");
await page.click("[data-case='driftwood']");
await page.waitForSelector("#case-modal.on");
const cardCount = await page.locator("#case-strip .crate-card").count();
assert(cardCount >= 40, `reel only had ${cardCount} cards`);
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/screenshot_case_opening.png` });
await page.click("#btn-case-skip");
await page.waitForFunction((before) => window.__game.gun().damage > before, upgrade);
const afterGun = await page.evaluate(() => ({ gun: window.__game.gun(), snap: window.__game.snapshot() }));
assert(afterGun.snap.detail.toLowerCase().includes("damage"), afterGun.snap.detail);
assert(await page.locator("#case-result").isVisible(), "case result hidden");

await page.evaluate(() => {
  window.__game.apply("unlock-smg");
  window.__game.apply("unlock-dash");
});
const owned = await page.evaluate(() => window.__game.snapshot());
assert(owned.weapons.includes("smg"), "smg unlock did not stick");
assert(owned.abilities.dash >= 1, "dash unlock did not stick");

const hpWave = await page.evaluate(() => {
  window.__game.start("swamp", { wave: 1 });
  window.__game.spawn("fox", 4, 4);
  const low = window.__game.snapshot().enemies.find((e) => e.kind === "fox").hp;
  window.__game.start("swamp", { wave: 8 });
  window.__game.spawn("fox", 4, 4);
  const high = window.__game.snapshot().enemies.find((e) => e.kind === "fox").hp;
  return { low, high };
});
assert(hpWave.high > hpWave.low, `wave scaling failed ${JSON.stringify(hpWave)}`);

const home = await page.evaluate(async () => {
  const manifest = document.querySelector('link[rel="manifest"]').getAttribute("href");
  const icon = document.querySelector('link[rel="apple-touch-icon"]').getAttribute("href");
  const capable = document.querySelector('meta[name="apple-mobile-web-app-capable"]').getAttribute("content");
  const res = await fetch(manifest);
  const json = await res.json();
  const iconRes = await fetch(icon);
  return { manifest, icon, capable, display: json.display, start: json.start_url, scope: json.scope, manifestStatus: res.status, iconStatus: iconRes.status };
});
assert(home.capable === "yes", "apple web app capable missing");
assert(home.display === "standalone", home.display);
assert(home.start === "./" && home.scope === "./", JSON.stringify(home));
assert(!home.manifest.startsWith("/") && !home.icon.startsWith("/"), JSON.stringify(home));
assert(home.manifestStatus === 200 && home.iconStatus === 200, JSON.stringify(home));

await page.evaluate(() => {
  localStorage.setItem("furry-front-run", JSON.stringify({ v: 0, map: "club", wave: 2, coins: 33, windows: [{ id: 0, boards: 1 }] }));
  window.__game.menu();
});
await page.reload({ waitUntil: "networkidle" });
await page.waitForFunction(() => window.__game);
const label = await page.locator("#btn-continue").textContent();
assert(label.includes("Klub Keller") && label.includes("round 2"), label);
await page.click("#btn-continue");
await page.waitForFunction(() => window.__game.snapshot().map === "club");
const resumed = await page.evaluate(() => {
  const snap = window.__game.snapshot();
  window.__game.addCoins(4);
  window.dispatchEvent(new Event("pagehide"));
  const saved = JSON.parse(localStorage.getItem("furry-front-run"));
  return { wave: snap.wave, coins: snap.coins, boards: snap.windows[0].boards, saved: saved.coins, version: saved.v };
});
assert(resumed.wave === 2, `resumed wave ${resumed.wave}`);
assert(resumed.coins === 33, `resumed coins ${resumed.coins}`);
assert(resumed.boards === 1, `boards not restored ${resumed.boards}`);
assert(resumed.saved === 37 && resumed.version === 3, JSON.stringify(resumed));

if (errors.length) {
  console.error(errors.join("\n"));
  throw new Error(`browser errors:\n${errors.join("\n")}`);
}

console.log("iphone playthrough ok");
await browser.close();
