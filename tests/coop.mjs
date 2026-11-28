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
assert(smsBody.startsWith("Join my Furry Fighters game!"), smsBody);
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
await host.evaluate(() => window.__game.postChat("hello <b>pack</b>"));
await guest.waitForFunction(() => (document.getElementById("chat-blip")?.textContent || "").includes("hello"), undefined, { timeout: 4000 });
const guestChat = await guest.evaluate(() => ({
  blip: document.getElementById("chat-blip")?.textContent || "",
  badge: document.getElementById("chat-badge")?.textContent || "",
  html: document.getElementById("chat-log")?.innerHTML || "",
}));
assert(guestChat.blip.includes("hello") && !guestChat.blip.includes("<"), `chat leaked markup ${JSON.stringify(guestChat)}`);
assert(Number(guestChat.badge) >= 1, `chat badge missing ${JSON.stringify(guestChat)}`);
await guest.waitForFunction(() => document.getElementById("btn-chat")?.hidden === false, undefined, { timeout: 4000 });
await guest.evaluate(() => window.__game.toggleChat());
await guest.evaluate(() => window.__game.postChat("copy"));
await host.waitForFunction(() => (document.getElementById("chat-log")?.textContent || "").includes("copy"), undefined, { timeout: 4000 });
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
  const look = document.getElementById("btn-fire");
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

assert((await guest.evaluate(() => document.getElementById("btn-reload"))) === null, "reload button should be gone");
const target = await host.evaluate(() => {
  window.__game.quiet();
  window.__game.clearMobs();
  window.__game.spawn("bear", 18, 14);
  window.__game.spawn("fox", -2, -11);
  window.__game.pinMobs();
  const fox = window.__game.snapshot().enemies.find((e) => Math.hypot(e.x + 2, e.z + 11) < 1.2);
  return { id: fox.id, hp: fox.hp, hits: window.__game.fx().hits };
});
assert(target.hp > 30 && Math.abs(target.id) > 0, `fox not spawned off origin ${JSON.stringify(target)}`);
await guest.evaluate(() => window.__game.teleport(-2, -14, Math.PI, -0.05));
await host.waitForFunction(() => {
  const coop = window.__game.coop();
  return coop.remotes >= 1;
}, { timeout: 4000 });
await host.waitForTimeout(350);
const guestCoins = await guest.evaluate(() => window.__game.snapshot().coins);
const guestShotsBefore = await guest.evaluate(() => window.__game.fx().shots);
await guest.evaluate(async () => {
  const look = document.getElementById("btn-fire");
  const rect = look.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  for (let i = 0; i < 10; i++) {
    look.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 7, pointerType: "touch", clientX: cx, clientY: cy, buttons: 1 }));
    await new Promise((r) => setTimeout(r, 180));
  }
  look.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 7, pointerType: "touch", clientX: cx, clientY: cy, buttons: 0 }));
});
const guestFx = await guest.evaluate(() => window.__game.fx());
assert(guestFx.shots > guestShotsBefore, `aim stick did not fire on the guest ${JSON.stringify(guestFx)}`);
const struck = await host.evaluate((id) => {
  const snap = window.__game.snapshot();
  const fox = snap.enemies.find((e) => e.id === id);
  return { hp: fox ? fox.hp : 0, alive: !!fox, hits: window.__game.fx().hits, seen: window.__game.fx().seen };
}, target.id);
assert(struck.hits >= 1, `host never applied a guest hit ${JSON.stringify({ target, struck, guestFx })}`);
const marks = await guest.evaluate(() => ({
  hitmark: !!document.getElementById("hitmark"),
  blood: window.__game.fx().blood,
  gear: !!document.getElementById("btn-settings-hud"),
  music: !!document.getElementById("music-vol"),
}));
assert(marks.hitmark === false && marks.blood > 0 && marks.gear && marks.music, `blood or settings missing ${JSON.stringify(marks)}`);
assert(!struck.alive || struck.hp === 0, `guest aim-stick shots did not kill the off-origin fox ${JSON.stringify({ target, struck, guestFx })}`);
await host.waitForTimeout(400);
const money = {
  host: await host.evaluate(() => window.__game.coop()),
  guest: await guest.evaluate(() => ({ coins: window.__game.snapshot().coins, id: window.__game.coop().localId, fx: window.__game.fx() })),
};
assert(money.guest.coins > guestCoins, `kill did not pay the guest ${JSON.stringify({ guestCoins, money, struck })}`);
await host.waitForTimeout(250);
const bang = await guest.evaluate(() => window.__game.fx());
const hostShots = await host.evaluate(() => window.__game.fx().shots);
assert(hostShots > 0, `host never fired during the barricade check ${hostShots}`);
assert(bang.seen > 0, `guest missed host tracers ${JSON.stringify({ bang, hostShots })}`);

const hpBefore = await guest.evaluate(() => window.__game.snapshot().hp);
await host.evaluate(() => window.__game.spawn("bear", 0.2, -1.8));
await guest.evaluate(() => window.__game.teleport(0, -2.2, Math.PI, 0));
await guest.waitForFunction((before) => window.__game.snapshot().hp < before, hpBefore, { timeout: 8000 });

await guest.evaluate(() => window.__game.teleport(10, -12, 0, 0));
await host.waitForTimeout(250);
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
await host.evaluate(() => {
  window.__game.quiet();
  window.__game.clearMobs();
  window.__game.spawn("thrower", 0, -14);
  window.__game.teleport(0, -6, Math.PI, 0);
});
await guest.evaluate(() => window.__game.teleport(0.4, -6.2, Math.PI, 0));
await guest.waitForFunction(() => window.__game.fx().throws > 0, undefined, { timeout: 7000 });
await host.evaluate(() => document.getElementById("settings")?.classList.add("on"));
const duringSettings = await guest.evaluate(() => window.__game.snapshot().enemies.map((e) => `${e.x.toFixed(2)},${e.z.toFixed(2)}`).join("|"));
await guest.waitForTimeout(700);
const afterSettings = await guest.evaluate(() => window.__game.snapshot().enemies.map((e) => `${e.x.toFixed(2)},${e.z.toFixed(2)}`).join("|"));
assert(afterSettings !== duringSettings, "guest froze while host had settings open");
await host.evaluate(() => document.getElementById("settings")?.classList.remove("on"));

await host.evaluate(() => window.__game.slayAll());
await host.waitForFunction(() => window.__game.snapshot().coins >= 125, { timeout: 5000 });
await guest.waitForFunction(() => window.__game.snapshot().coins >= 125, { timeout: 5000 });

async function holdRevive(page) {
  const started = await page.evaluate(() => {
    const btn = document.getElementById("revive");
    if (!btn || btn.hidden) return { ok: false, hidden: !btn || btn.hidden };
    const rect = btn.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const touch = new Touch({ identifier: 4, target: btn, clientX: x, clientY: y, radiusX: 2, radiusY: 2, rotationAngle: 0, force: 0.5 });
    btn.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, cancelable: true, touches: [touch], targetTouches: [touch], changedTouches: [touch] }));
    const arc = document.getElementById("revive-arc");
    return { ok: true, w: rect.width, h: rect.height, p: Number.parseFloat(arc?.style.getPropertyValue("--p") || "1") };
  });
  assert(started.ok && started.w > 8 && started.h > 8, `revive button missing ${JSON.stringify(started)}`);
  assert(started.p < 0.08, `revive ring started full ${JSON.stringify(started)}`);
  await page.waitForTimeout(90);
  const early = await page.evaluate(() => Number.parseFloat(document.getElementById("revive-arc")?.style.getPropertyValue("--p") || "1"));
  assert(early < 0.2, `revive ring jumped to full ${early}`);
  await page.waitForTimeout(1000);
  const mid = await page.evaluate(() => {
    const arc = document.getElementById("revive-arc");
    return {
      p: arc ? Number.parseFloat(arc.style.getPropertyValue("--p") || "0") : 0,
      label: document.getElementById("revive-label")?.textContent || "",
      shown: !document.getElementById("revive")?.hidden,
    };
  });
  assert(mid.shown && mid.label.includes("Revive"), `revive prompt ${JSON.stringify(mid)}`);
  assert(mid.p > 0.15 && mid.p < 0.8, `revive ring did not fill from empty ${JSON.stringify(mid)}`);
  await page.waitForFunction(() => document.getElementById("revive")?.hidden === true, undefined, { timeout: 8000 });
  await page.evaluate(() => {
    const btn = document.getElementById("revive");
    const rect = btn.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const touch = new Touch({ identifier: 4, target: btn, clientX: x, clientY: y, radiusX: 2, radiusY: 2, rotationAngle: 0, force: 0.5 });
    btn.dispatchEvent(new TouchEvent("touchend", { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [touch] }));
  });
}

await host.evaluate(() => {
  window.__game.quiet();
  window.__game.clearMobs();
  window.__game.teleport(0, -6, 0, 0);
});
await guest.evaluate(() => window.__game.teleport(0.3, -6.3, 0, 0));
await host.waitForFunction(() => {
  const place = window.__game.coop().places.find((p) => Math.hypot(p.x, p.z + 6) < 2);
  return !!place;
}, { timeout: 4000 });

await host.evaluate(() => window.__game.debugDown("guest"));
await guest.waitForFunction(() => {
  const snap = window.__game.snapshot();
  const banner = document.getElementById("bleed")?.textContent || "";
  return snap.down === true && snap.bleed > 25 && /Down \d+s/.test(banner);
}, { timeout: 4000 });
await host.waitForFunction(() => {
  const btn = document.getElementById("revive");
  const banner = document.getElementById("bleed")?.textContent || "";
  return btn && !btn.hidden && (document.getElementById("revive-label")?.textContent || "").includes("Revive") && /\d+s/.test(banner);
}, { timeout: 4000 });
await holdRevive(host);
await guest.waitForFunction(() => {
  const snap = window.__game.snapshot();
  return snap.down === false && snap.hp >= 45 && snap.bleed === 0;
}, undefined, { timeout: 4000 });

await host.evaluate(() => {
  window.__game.teleport(0, -6, 0, 0);
  return window.__game.debugDown("host");
});
await host.waitForFunction(() => {
  const snap = window.__game.snapshot();
  return snap.down === true && snap.bleed > 20;
}, { timeout: 3000 });
await guest.evaluate(() => window.__game.teleport(0.2, -5.8, Math.PI, 0));
await guest.waitForFunction(() => {
  const btn = document.getElementById("revive");
  const banner = document.getElementById("bleed")?.textContent || "";
  return btn && !btn.hidden && (document.getElementById("revive-label")?.textContent || "").includes("Revive") && /\d+s/.test(banner);
}, { timeout: 4000 });
await holdRevive(guest);
await host.waitForFunction(() => {
  const snap = window.__game.snapshot();
  return snap.down === false && snap.hp >= 45 && snap.bleed === 0;
}, { timeout: 4000 });

if (errors.length) throw new Error(errors.join("\n"));
console.log("coop ok", room.link);
await browser.close();
