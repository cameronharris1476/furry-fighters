import { chromium } from "playwright";
import fs from "node:fs";

const url = process.env.GAME_URL;
if (!url) throw new Error("Set GAME_URL to the public preview");
const out = "/opt/cursor/artifacts";
fs.mkdirSync(out, { recursive: true });

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const browser = await chromium.launch({
  headless: true,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  deviceScaleFactor: 1,
});
const host = await context.newPage();
const errors = [];
host.on("pageerror", (err) => errors.push(`host: ${err.message}`));
await host.goto(url, { waitUntil: "networkidle" });
await host.waitForFunction(() => window.__game);
await host.evaluate(() => window.__game.hostCoop("Ada"));
await host.waitForFunction(() => window.__game.coop().code, { timeout: 15000 });
const room = await host.evaluate(() => window.__game.coop());
const origin = new URL(url).origin;
assert(room.link.startsWith(origin), `join link is not on the public origin: ${room.link}`);
assert(!room.link.includes("localhost") && !room.link.includes("127.0.0.1"), room.link);
assert(room.link.includes("join="), room.link);

const invite = await host.evaluate(() => {
  let href = "";
  const orig = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    href = this.getAttribute("href") || "";
  };
  document.getElementById("btn-text").click();
  HTMLAnchorElement.prototype.click = orig;
  return {
    href,
    label: document.getElementById("btn-text").textContent,
    copy: document.getElementById("btn-copy").textContent,
    share: document.getElementById("btn-share").textContent,
    info: window.__game.invite(),
  };
});
assert(invite.label.includes("Text"), invite.label);
assert(invite.copy.includes("Copy"), invite.copy);
assert(invite.href.startsWith("sms:&body="), invite.href);
const smsBody = decodeURIComponent(invite.href.slice("sms:&body=".length));
assert(smsBody.startsWith("Join my Furry Front game!"), smsBody);
assert(smsBody.includes(room.link), smsBody);
assert(smsBody.includes(room.code), smsBody);
const android = await host.evaluate((body) => window.__game.smsHref(body, "Mozilla/5.0 (Linux; Android 14)"), smsBody);
assert(android.startsWith("sms:?body="), android);
await host.screenshot({ path: `${out}/screenshot_v6_invite.png` });

await host.evaluate(() => window.__game.dropHost());
await host.waitForFunction((code) => {
  const coop = window.__game.coop();
  return coop.socket && coop.code === code && coop.role === "host";
}, room.code, { timeout: 8000 });

const guest = await context.newPage();
guest.on("pageerror", (err) => errors.push(`guest: ${err.message}`));
await guest.addInitScript(() => {
  localStorage.setItem("furry-front-folk", "wyatt");
  localStorage.setItem("furry-front-name", "Wyatt");
});
await guest.goto(room.link, { waitUntil: "networkidle" });
await guest.waitForFunction(() => window.__game && window.__game.coop().role === "client", { timeout: 20000 });
await host.waitForFunction(() => window.__game.coop().remotes >= 1, { timeout: 10000 });
await host.screenshot({ path: `${out}/screenshot_v3_invite.png` });

await host.evaluate(() => window.__game.start("beach", { wave: 1 }));
await guest.waitForFunction(() => window.__game.snapshot().map === "beach", { timeout: 15000 });
await host.evaluate(() => {
  window.__game.teleport(-1.7, -4.1, -1.05, -0.2);
  document.getElementById("banner")?.classList.remove("show");
});
await guest.evaluate(() => window.__game.teleport(0.15, -6.4, Math.PI, 0));
await host.waitForFunction(() => window.__game.coop().remotes >= 1, { timeout: 8000 });
await guest.keyboard.down("w");
await host.waitForTimeout(450);
await host.evaluate(() => {
  window.__game.teleport(-1.7, -4.1, -1.05, -0.2);
  window.__game.freeze(true);
  document.getElementById("banner")?.classList.remove("show");
});
await host.waitForTimeout(120);
await host.screenshot({ path: `${out}/screenshot_v4_teammate.png` });
await guest.keyboard.up("w");
await host.evaluate(() => window.__game.freeze(false));

const sync = await host.evaluate(() => {
  const snap = window.__game.snapshot();
  return { peers: window.__game.coop().peers, windows: snap.windows.length, map: snap.map };
});
const guestMap = await guest.evaluate(() => window.__game.snapshot().map);
assert(sync.peers.length >= 2, `roster ${sync.peers.join(",")}`);
assert(guestMap === "beach", guestMap);
assert(sync.windows >= 4, "guest host map has no barricades");

const boards = await host.evaluate(() => window.__game.snapshot().windows[0].boards);
await host.evaluate(() => window.__game.rip(0));
await guest.waitForFunction((before) => window.__game.snapshot().windows[0].boards < before, boards, { timeout: 5000 });

const through = await host.evaluate(async () => {
  const gate = window.__game.snapshot().windows.find((w) => w.boards > 0) || window.__game.snapshot().windows[0];
  window.__game.spawn("fox", gate.x, gate.z < 0 ? gate.z - 1.6 : gate.z + 1.6);
  const yaw = gate.z < gate.inZ ? 0 : Math.PI;
  window.__game.teleport(gate.inX, gate.inZ, yaw, -0.05);
  const before = window.__game.snapshot().enemies.filter((e) => Math.abs(e.x - gate.x) < 1.2).reduce((s, e) => s + e.hp, 0);
  const look = document.getElementById("aimstick");
  const rect = look.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  look.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 5, pointerType: "touch", buttons: 1, clientX: cx, clientY: cy }));
  await new Promise((r) => setTimeout(r, 900));
  look.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 5, pointerType: "touch", buttons: 0, clientX: cx, clientY: cy }));
  const after = window.__game.snapshot().enemies.filter((e) => Math.abs(e.x - gate.x) < 1.2).reduce((s, e) => s + e.hp, 0);
  return { before, after, boards: gate.boards };
});
assert(through.boards > 0 && through.before > 0 && through.after < through.before, `shot blocked by barricade ${JSON.stringify(through)}`);

await host.evaluate(() => window.__game.spawn("fox", 0, 1.2));
await guest.evaluate(() => window.__game.teleport(0, -2.2, Math.PI, 0));
const guestCoins = await guest.evaluate(() => window.__game.snapshot().coins);
await guest.evaluate(async () => {
  const look = document.getElementById("aimstick");
  const rect = look.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  look.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 3, pointerType: "touch", buttons: 1, clientX: cx, clientY: cy }));
  await new Promise((r) => setTimeout(r, 2200));
  look.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 3, pointerType: "touch", buttons: 0, clientX: cx, clientY: cy }));
});
await guest.waitForFunction((before) => window.__game.snapshot().coins > before, guestCoins, { timeout: 8000 });

const hpBefore = await guest.evaluate(() => window.__game.snapshot().hp);
await host.evaluate(() => window.__game.spawn("bear", 0.2, -1.8));
await guest.evaluate(() => window.__game.teleport(0, -2.2, Math.PI, 0));
await guest.waitForFunction((before) => window.__game.snapshot().hp < before, hpBefore, { timeout: 8000 });

await host.evaluate(() => window.__game.openShop());
const hostShop = await host.evaluate(() => window.__game.snapshot());
assert(hostShop.overlay === "shop", "host shop did not open");
const movedAt = await guest.evaluate(() => window.__game.snapshot().enemies.map((e) => `${e.x.toFixed(2)},${e.z.toFixed(2)}`).join("|"));
await guest.waitForTimeout(800);
const movedAfter = await guest.evaluate(() => ({
  phase: window.__game.snapshot().phase,
  pos: window.__game.snapshot().enemies.map((e) => `${e.x.toFixed(2)},${e.z.toFixed(2)}`).join("|"),
}));
assert(movedAfter.phase === "playing", `guest paused while host shopped (${movedAfter.phase})`);
assert(movedAfter.pos !== movedAt, `enemies froze while the host shopped ${movedAt} -> ${movedAfter.pos}`);
await host.evaluate(() => window.__game.closeShop());

await host.evaluate(() => window.__game.slayAll());
await host.waitForFunction(() => window.__game.snapshot().coins >= 125, { timeout: 5000 });
await guest.waitForFunction(() => window.__game.snapshot().coins >= 125, { timeout: 5000 });

if (errors.length) throw new Error(errors.join("\n"));
console.log("coop ok", room.link);
await browser.close();
