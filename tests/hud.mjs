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
const page = await browser.newPage({ viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true });
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForFunction(() => window.__game);
await page.evaluate(() => window.__game.start("beach", { wave: 1 }));
await page.waitForFunction(() => document.body.classList.contains("touch-ui") && document.getElementById("hud").classList.contains("on"));

async function measure(label, insets) {
  return page.evaluate((pad) => {
    const probe = document.getElementById("safe-probe");
    probe.style.padding = pad;
    window.dispatchEvent(new Event("resize"));
    const hud = document.getElementById("hud").getBoundingClientRect();
    const ids = ["topbar", "btn-fire", "btn-score", "btn-settings-hud", "btn-chat", "cluster", "scoreboard"];
    const boxes = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      if (!el || el.hidden || getComputedStyle(el).display === "none") continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      boxes[id] = { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height };
    }
    document.getElementById("chat").hidden = false;
    const input = document.getElementById("chat-input").getBoundingClientRect();
    const log = document.getElementById("chat-log").getBoundingClientRect();
    boxes.chatInput = { x: input.x, y: input.y, r: input.right, b: input.bottom };
    boxes.chatLog = { y: log.y, b: log.bottom };
    document.getElementById("chat").hidden = true;
    return { hud: { x: hud.x, y: hud.y, r: hud.right, b: hud.bottom, w: hud.width, h: hud.height }, boxes };
  }, insets).then((data) => ({ label, ...data }));
}

function inside(box, hud, name) {
  assert(box.x >= hud.x - 1 && box.y >= hud.y - 1 && box.r <= hud.r + 1 && box.b <= hud.b + 1, `${name} outside hud ${JSON.stringify({ box, hud })}`);
}

const landscape = await measure("landscape", "47px 21px 34px 59px");
inside(landscape.boxes["btn-fire"], landscape.hud, "fire landscape");
const fire = landscape.boxes["btn-fire"];
const fireMid = (fire.y + fire.b) / 2;
const fromBottom = landscape.hud.b - fireMid;
assert(fromBottom > landscape.hud.h * 0.38 && fromBottom < landscape.hud.h * 0.68, `fire not at thumb height ${JSON.stringify(fire)}`);
assert(fire.w >= 96 && fire.h >= 96, `fire too small ${JSON.stringify(fire)}`);
const cluster = landscape.boxes.cluster;
const overlap = !(fire.r < cluster.x || fire.x > cluster.r || fire.b < cluster.y || fire.y > cluster.b);
assert(!overlap, `fire overlaps the other buttons ${JSON.stringify({ fire, cluster })}`);
inside(landscape.boxes["topbar"], landscape.hud, "topbar landscape");
inside(landscape.boxes["cluster"], landscape.hud, "cluster landscape");
inside(landscape.boxes.chatInput, landscape.hud, "chat input landscape");
assert(landscape.boxes.chatLog.b <= landscape.boxes.chatInput.y + 2, "chat log is not above the input");
assert(landscape.hud.w < 860 && landscape.hud.h < 400, `hud not sized to the viewport ${JSON.stringify(landscape.hud)}`);

await page.setViewportSize({ width: 393, height: 852 });
await page.waitForTimeout(200);
const portrait = await measure("portrait", "59px 0px 34px 0px");
inside(portrait.boxes["btn-fire"], portrait.hud, "fire portrait");
inside(portrait.boxes["topbar"], portrait.hud, "topbar portrait");
inside(portrait.boxes.chatInput, portrait.hud, "chat input portrait");

await page.setViewportSize({ width: 852, height: 280 });
await page.waitForTimeout(100);
const keyboard = await measure("keyboard", "0px 0px 0px 0px");
inside(keyboard.boxes["btn-fire"], keyboard.hud, "fire above keyboard");
inside(keyboard.boxes.chatInput, keyboard.hud, "chat above keyboard");
assert(keyboard.boxes.chatInput.b <= keyboard.hud.b + 1, "chat input fell below the visible viewport");

console.log("hud layout ok", { landscape: landscape.hud, portrait: portrait.hud, keyboard: keyboard.hud });
await browser.close();
