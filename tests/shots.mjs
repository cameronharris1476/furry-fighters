import { chromium } from "playwright";
import fs from "node:fs";

const url = process.env.GAME_URL;
const out = "/opt/cursor/artifacts";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__game);

for (const map of ["beach", "swamp", "club"]) {
  await page.evaluate((id) => {
    window.__game.start(id, { wave: 1 });
    window.__game.pose("vista");
  }, map);
  await page.waitForTimeout(350);
  await page.evaluate(() => document.getElementById("banner")?.classList.remove("show"));
  await page.screenshot({ path: `${out}/v16-${map}-vista.png` });
}

await page.evaluate(() => {
  window.__game.start("beach", { wave: 1 });
  window.__game.quiet();
  window.__game.clearMobs();
  const kinds = ["fox", "bear", "thrower", "cat", "chud", "nyx"];
  kinds.forEach((kind, i) => window.__game.spawn(kind, -6 + i * 2.4, 2.2));
  window.__game.teleport(0, -2.4, 0, -0.12);
  window.__game.facePlayer();
  window.__game.lookAt();
  window.__game.freeze(true);
  document.getElementById("banner")?.classList.remove("show");
});
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/v16-enemies.png` });

await page.evaluate(() => window.__game.freeze(false));
await page.waitForTimeout(420);
await page.screenshot({ path: `${out}/v16-enemies-walk-a.png` });
await page.waitForTimeout(420);
await page.screenshot({ path: `${out}/v16-enemies-walk-b.png` });

for (const kind of ["fox", "bear", "thrower", "cat", "chud", "nyx"]) {
  await page.evaluate((id) => {
    window.__game.clearMobs();
    window.__game.spawn(id, 0, 2.4);
    window.__game.teleport(0, -1.2, 0, -0.08);
    window.__game.facePlayer();
    window.__game.lookAt(id);
    window.__game.freeze(true);
  }, kind);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/v16-${kind}.png` });
}

await page.evaluate(() => {
  window.__game.clearMobs();
  window.__game.pose("boss");
});
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/v16-boss.png` });

await page.evaluate(() => {
  window.__game.start("beach", { wave: 1 });
  window.__game.clearMobs();
  window.__game.teleport(0, -4, Math.PI, -0.08);
  const fire = document.getElementById("btn-fire");
  const r = fire.getBoundingClientRect();
  fire.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 3, pointerType: "touch", buttons: 1, clientX: r.left + 20, clientY: r.top + 20 }));
});
await page.waitForTimeout(120);
await page.screenshot({ path: `${out}/v16-fire.png` });
await page.evaluate(() => {
  const fire = document.getElementById("btn-fire");
  fire.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 3, pointerType: "touch", buttons: 0, clientX: 0, clientY: 0 }));
});

await page.evaluate(() => {
  window.__game.addCoins(800);
  window.__game.openShop();
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${out}/v16-shop.png` });

await page.evaluate(() => {
  window.__game.buy("driftwood");
});
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/v16-crate.png` });

await page.evaluate(() => {
  document.getElementById("case")?.classList.remove("on");
  document.getElementById("shop")?.classList.remove("on");
  window.__game.menu();
  document.getElementById("menu")?.classList.remove("on");
  document.getElementById("hud")?.style.setProperty("display", "none");
});
await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/v16-teammates.png` });

console.log(errors.length ? errors.join("\n") : "shots ok");
await browser.close();
