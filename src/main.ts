import "./style.css";
import { Game } from "./game";
import { Input, wantsTouchUi } from "./input";
import { AudioBus } from "./audio";
import { Hud } from "./ui";
import type { MapId } from "./balance";
import { BUILD_ID } from "./buildid";
import { preloadModels } from "./models";

const canvas = document.querySelector<HTMLCanvasElement>("#view");
if (!canvas) throw new Error("missing canvas");

function syncTouch() {
  document.body.classList.toggle("touch-ui", wantsTouchUi());
}
syncTouch();
window.addEventListener("resize", syncTouch);

const input = new Input();
const audio = new AudioBus();
let game!: Game;

const hud = new Hud({
  onMap: (id: MapId) => {
    audio.unlock();
    game.startMap(id);
  },
  onBuy: (id) => game.buy(id),
  onCloseShop: () => game.closeShop(),
  onShopNext: () => game.shopNext(),
  onRetry: () => {
    audio.unlock();
    const snap = game.snapshot();
    game.startMap((snap.map ?? "beach") as MapId);
  },
  onMenu: () => game.startMenu(),
  onLookSens: (v) => {
    localStorage.setItem("furry-front-look", String(v));
    game.setLookSensitivity(v);
  },
  onFireSens: (v) => {
    localStorage.setItem("furry-front-fire", String(v));
    game.setFireSensitivity(v);
  },
  onAim: (patch) => game.setAim(patch),
  onMusic: (v) => {
    localStorage.setItem("furry-front-music", String(v));
    game.setMusicVolume(v);
  },
  onSfx: (v) => {
    localStorage.setItem("furry-front-sfx", String(v));
    game.setSfxVolume(v);
  },
  onMuteMenu: () => game.toggleMute(),
  onSkipCase: () => hud.skipCase(),
  onCaseOk: () => game.closeCase(),
  onHost: () => {
    const name = (document.getElementById("coop-name") as HTMLInputElement | null)?.value || "Host";
    audio.unlock();
    void game.hostCoop(name);
  },
  onText: () => game.textInvite(),
  onShare: () => {
    void game.shareLink();
  },
  onCopy: () => {
    void game.copyLink();
  },
  onRebuild: () => game.armRepair(),
  onReviveDown: () => game.setReviveHeld(true),
  onReviveUp: () => game.setReviveHeld(false),
  onFolk: (id) => game.setFolk(id),
  onContinue: () => {
    audio.unlock();
    void game.continueRun();
  },
  onChat: (text) => game.postChat(text),
  onChatToggle: () => game.toggleChat(),
});

try {
  game = new Game(canvas, input, audio, hud);
} catch (err) {
  const fail = document.getElementById("fail");
  if (fail) {
    fail.hidden = false;
    fail.textContent = "This browser could not start WebGL. Furry Fighters needs WebGL to draw the arena.";
  }
  throw err;
}

input.attach();
window.addEventListener("pointerdown", () => audio.unlock(), { once: false });

const params = new URLSearchParams(location.search);
const map = params.get("map");
const join = params.get("join");
const bootBar = document.getElementById("boot-bar");
void preloadModels((done, total) => {
  if (bootBar) bootBar.style.width = `${Math.round((done / total) * 220)}px`;
}).then(() => {
  document.getElementById("boot")?.classList.add("done");
  game.start();
  if (join) {
    const name = localStorage.getItem("furry-front-name") || "Guest";
    void game.joinCoop(join, name);
  } else if (map === "beach" || map === "swamp" || map === "club") {
    game.startMap(map, {
      wave: Number(params.get("wave") || "1"),
      coins: Number(params.get("coins") || "0"),
      instant: true,
    });
  } else {
    game.startMenu();
  }
  window.__game = game.api();
});

const seenBuild = localStorage.getItem("furry-front-build");
if (seenBuild && seenBuild !== BUILD_ID) hud.toast("Updated");
localStorage.setItem("furry-front-build", BUILD_ID);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const worker = new URL("sw.js", document.baseURI);
  navigator.serviceWorker.register(worker.href, { scope: "/furry-fighters/" }).catch(() => undefined);
}

