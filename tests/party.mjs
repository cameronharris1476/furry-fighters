import { chromium } from "playwright";

const url = process.env.GAME_URL;
if (!url) throw new Error("Set GAME_URL");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const host = await context.newPage();
await host.goto(url, { waitUntil: "networkidle" });
await host.waitForFunction(() => window.__game);
await host.evaluate(() => window.__game.hostCoop("Ada"));
await host.waitForFunction(() => window.__game.coop().code, { timeout: 15000 });
const link = await host.evaluate(() => window.__game.coop().link);

const guests = await Promise.all(
  Array.from({ length: 5 }, async (_, i) => {
    const page = await context.newPage();
    await page.addInitScript((name) => localStorage.setItem("furry-front-name", name), `G${i + 1}`);
    await page.goto(link, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__game && window.__game.coop().role === "client", { timeout: 25000 });
    return page;
  }),
);
await host.waitForFunction(() => window.__game.coop().remotes === 5, { timeout: 10000 });
const roster = await host.evaluate(() => window.__game.coop().peers);
assert(roster.length === 6, `party ${roster.join(",")}`);

const sixth = await context.newPage();
await sixth.goto(link, { waitUntil: "domcontentloaded" });
await sixth.waitForTimeout(2500);
const size = await host.evaluate(() => window.__game.coop().remotes);
assert(size === 5, `seventh player joined ${size}`);

await host.evaluate(() => {
  localStorage.setItem("furry-front-diff", "hard");
  window.__game.start("beach", { wave: 1 });
});
await guests[0].waitForFunction(() => (document.getElementById("wave-label")?.textContent || "").includes("Hard"), { timeout: 8000 });
const mates = await host.evaluate(() => document.getElementById("mates")?.textContent || "");
assert(mates.split("·").filter((part) => part.trim()).length === 6, mates);
assert(mates.includes("Ada"), mates);

const seals = await host.evaluate(() => {
  const windows = window.__game.snapshot().windows;
  const stuck = [];
  for (const w of windows) {
    window.__game.teleport(w.x, w.z, 0, 0);
    const wall = window.__game.unstick();
    const outX = w.x + (w.x - w.inX);
    const outZ = w.z + (w.z - w.inZ);
    window.__game.teleport(outX, outZ, 0, 0);
    const pocket = window.__game.unstick();
    const wallMoved = Math.hypot(wall.x - w.x, wall.z - w.z) > 0.3;
    const pocketMoved = Math.hypot(pocket.x - outX, pocket.z - outZ) > 0.3;
    if (!wallMoved || !pocketMoved) stuck.push({ id: w.id, wall, pocket, w });
  }
  return { count: windows.length, stuck };
});
assert(seals.count >= 8, `beach windows ${seals.count}`);
assert(seals.stuck.length === 0, `beach seals ${JSON.stringify(seals.stuck)}`);

await browser.close();
console.log("party ok", roster.join(","));
