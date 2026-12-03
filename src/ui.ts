import {
  CASES,
  RARITY_COLOR,
  RARITY_LABEL,
  oddsLine,
  readDifficulty,
  type AbilityId,
  type MapId,
  type Rarity,
} from "./balance";

export interface ShopModel {
  coins: number;
  afford: Record<string, boolean>;
  owned: string[];
  loadout: string[];
  canSkip: boolean;
}

export interface HudState {
  hp: number;
  maxHp: number;
  wave: number;
  left: number;
  coins: number;
  mag: number;
  magSize: number;
  reload: number;
  gunName: string;
  guns: { name: string; active: boolean }[];
  boss: { name: string; hp: number; max: number } | null;
  abilities: { id: AbilityId; owned: boolean; level: number; pct: number }[];
  prompt: string;
  intermission: { seconds: number; wave: number } | null;
  breakLeft: number;
  autofire: boolean;
  repairLabel: string;
  reviveLabel: string;
  revivePct: number;
  bleedText: string;
  difficulty: string;
  mates: string;
  slow: boolean;
  score: { wave: number; rows: { name: string; folk: string; tag: string; kills: number; coins: number; downs: number; revives: number; you: boolean }[] };
}

export interface HudHooks {
  onMap: (id: MapId) => void;
  onBuy: (id: string) => void;
  onCloseShop: () => void;
  onShopNext: () => void;
  onRetry: () => void;
  onMenu: () => void;
  onLookSens: (v: number) => void;
  onFireSens: (v: number) => void;
  onAim: (patch: Partial<import("./aim").AimSettings>) => void;
  onMusic: (v: number) => void;
  onSfx: (v: number) => void;
  onMuteMenu: () => void;
  onSkipCase: () => void;
  onCaseOk: () => void;
  onHost: () => void;
  onShare: () => void;
  onText: () => void;
  onCopy: () => void;
  onRebuild: () => void;
  onReviveDown: () => void;
  onReviveUp: () => void;
  onFolk: (id: string) => void;
  onContinue: () => void;
  onChat: (text: string) => void;
  onChatToggle: () => void;
}

const ABILITY_LABEL: Record<AbilityId, string> = {
  dash: "DASH",
  grenade: "NADE",
  slow: "SLOW",
  shock: "WAVE",
};

function tapButton(id: string, action: () => void): void {
  const el = document.getElementById(id);
  if (!el) return;
  let startX = 0;
  let startY = 0;
  let armed = false;
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    armed = true;
    startX = e.clientX;
    startY = e.clientY;
  });
  const finish = (e: PointerEvent) => {
    if (!armed) return;
    armed = false;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 18) return;
    e.preventDefault();
    e.stopPropagation();
    action();
  };
  el.addEventListener("pointerup", finish);
  el.addEventListener("pointercancel", () => {
    armed = false;
  });
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}

export class Hud {
  private hooks: HudHooks;
  private toastTimer = 0;
  private caseTimer = 0;
  private caseSettled = false;
  private caseTarget = 0;
  private caseWin = 36;
  private caseOnDone: (() => void) | null = null;
  private caseOnTick: (() => void) | null = null;

  constructor(hooks: HudHooks) {
    this.hooks = hooks;
    document.querySelectorAll<HTMLButtonElement>("[data-map]").forEach((btn) => {
      btn.addEventListener("click", () => this.hooks.onMap(btn.dataset.map as MapId));
    });
    const savedDiff = readDifficulty();
    document.querySelectorAll<HTMLButtonElement>("[data-diff]").forEach((btn) => {
      btn.classList.toggle("on", btn.dataset.diff === savedDiff);
      btn.addEventListener("click", () => {
        const id = btn.dataset.diff || "normal";
        localStorage.setItem("furry-front-diff", id);
        document.querySelectorAll<HTMLButtonElement>("[data-diff]").forEach((other) => other.classList.toggle("on", other === btn));
      });
    });
    document.getElementById("case-list")?.addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-case]");
      if (!btn || btn.disabled) return;
      this.hooks.onBuy(btn.dataset.case || "");
    });
    document.getElementById("btn-shop-close")?.addEventListener("click", () => this.hooks.onCloseShop());
    document.getElementById("btn-shop-next")?.addEventListener("click", () => this.hooks.onShopNext());
    document.getElementById("btn-retry")?.addEventListener("click", () => this.hooks.onRetry());
    document.getElementById("btn-menu")?.addEventListener("click", () => this.hooks.onMenu());
    document.getElementById("btn-case-skip")?.addEventListener("click", () => this.hooks.onSkipCase());
    document.getElementById("btn-case-ok")?.addEventListener("click", () => this.hooks.onCaseOk());
    document.getElementById("btn-mute-menu")?.addEventListener("click", () => this.hooks.onMuteMenu());
    document.getElementById("btn-host")?.addEventListener("click", () => this.hooks.onHost());
    document.getElementById("btn-continue")?.addEventListener("click", () => this.hooks.onContinue());
    document.querySelectorAll<HTMLButtonElement>("[data-folk]").forEach((btn) => {
      btn.addEventListener("click", () => this.hooks.onFolk(btn.dataset.folk || "dale"));
    });
    document.getElementById("btn-text")?.addEventListener("click", () => this.hooks.onText());
    document.getElementById("btn-share")?.addEventListener("click", () => this.hooks.onShare());
    document.getElementById("btn-copy")?.addEventListener("click", () => this.hooks.onCopy());
    document.getElementById("btn-coop-close")?.addEventListener("click", () => this.hideCoop());
    document.getElementById("rebuild")?.addEventListener("click", () => this.hooks.onRebuild());
    const revive = document.getElementById("revive");
    if (revive) this.bindRevive(revive);
    const look = document.getElementById("look-sens") as HTMLInputElement | null;
    look?.addEventListener("input", () => this.hooks.onLookSens(Number(look.value)));
    const fire = document.getElementById("fire-sens") as HTMLInputElement | null;
    fire?.addEventListener("input", () => this.hooks.onFireSens(Number(fire.value)));
    const bindRange = (id: string, key: "strength" | "hip" | "deadzone" | "curve" | "adsSens" | "mouse" | "fov") => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      el?.addEventListener("input", () => {
        const read = document.getElementById(`${id}-value`);
        if (read) read.textContent = key === "strength" || key === "hip" ? `${Math.round(Number(el.value))}` : Number(el.value).toFixed(key === "fov" ? 0 : 2);
        this.hooks.onAim({ [key]: Number(el.value) });
      });
    };
    bindRange("aim-strength", "strength");
    bindRange("aim-hip", "hip");
    bindRange("aim-dead", "deadzone");
    bindRange("aim-curve", "curve");
    bindRange("ads-sens", "adsSens");
    bindRange("mouse-sens", "mouse");
    bindRange("fov", "fov");
    const aimMode = document.getElementById("aim-mode") as HTMLSelectElement | null;
    aimMode?.addEventListener("change", () => this.hooks.onAim({ assistMode: aimMode.value as "auto" | "on" | "off" }));
    const adsMode = document.getElementById("ads-mode") as HTMLSelectElement | null;
    adsMode?.addEventListener("change", () => this.hooks.onAim({ adsMode: adsMode.value as "toggle" | "hold" }));
    const invert = document.getElementById("invert-y") as HTMLInputElement | null;
    invert?.addEventListener("change", () => this.hooks.onAim({ invertY: invert.checked }));
    const cross = document.getElementById("cross-style") as HTMLSelectElement | null;
    cross?.addEventListener("change", () => this.hooks.onAim({ cross: cross.value as "cross" | "dot" | "circle" }));
    const crossColor = document.getElementById("cross-color") as HTMLInputElement | null;
    crossColor?.addEventListener("input", () => this.hooks.onAim({ crossColor: crossColor.value }));
    const music = document.getElementById("music-vol") as HTMLInputElement | null;
    music?.addEventListener("input", () => this.hooks.onMusic(Number(music.value)));
    const sfx = document.getElementById("sfx-vol") as HTMLInputElement | null;
    sfx?.addEventListener("input", () => this.hooks.onSfx(Number(sfx.value)));
    const openSettings = () => document.getElementById("settings")?.classList.add("on");
    const closeSettings = () => document.getElementById("settings")?.classList.remove("on");
    tapButton("btn-settings", openSettings);
    tapButton("btn-settings-shop", openSettings);
    tapButton("btn-settings-hud", openSettings);
    tapButton("btn-settings-close", closeSettings);
    tapButton("btn-score", () => {
      const panel = document.getElementById("scoreboard");
      if (!panel) return;
      panel.hidden = !panel.hidden;
      this.scoreKey = "";
    });
    document.getElementById("btn-chat")?.addEventListener("click", () => this.hooks.onChatToggle());
    document.getElementById("chat-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("chat-input") as HTMLInputElement | null;
      const text = input?.value || "";
      if (input) input.value = "";
      this.hooks.onChat(text);
    });
  }

  private bindRevive(el: HTMLElement): void {
    const down = (e: Event) => {
      if (e.cancelable) e.preventDefault();
      document.getElementById("revive-arc")?.style.setProperty("--p", "0");
      this.hooks.onReviveDown();
    };
    const up = () => this.hooks.onReviveUp();
    el.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") return;
      down(e);
    });
    el.addEventListener("pointerup", (e) => {
      if (e.pointerType === "touch") return;
      up();
    });
    el.addEventListener("pointercancel", (e) => {
      if (e.pointerType === "touch") return;
      up();
    });
    el.addEventListener("touchstart", (e) => down(e), { passive: false });
    el.addEventListener("touchend", (e) => {
      if (e.touches.length === 0) up();
    });
    el.addEventListener("touchcancel", (e) => {
      if (e.touches.length === 0) up();
    });
  }

  sensitivity(): number {
    const sens = document.getElementById("sens") as HTMLInputElement | null;
    return Number(sens?.value || "1") || 1;
  }

  markFolk(id: string): void {
    document.querySelectorAll<HTMLButtonElement>("[data-folk]").forEach((btn) => {
      btn.classList.toggle("on", btn.dataset.folk === id);
    });
  }

  setLookSensitivity(v: number): void {
    const sens = document.getElementById("look-sens") as HTMLInputElement | null;
    if (sens) sens.value = String(v);
    const read = document.getElementById("look-sens-value");
    if (read) read.textContent = (Number.isFinite(v) ? v : 1.15).toFixed(2);
  }

  setFireSensitivity(v: number): void {
    const sens = document.getElementById("fire-sens") as HTMLInputElement | null;
    if (sens) sens.value = String(v);
    const read = document.getElementById("fire-sens-value");
    if (read) read.textContent = (Number.isFinite(v) ? v : 0.9).toFixed(2);
  }

  setAds(on: boolean): void {
    document.getElementById("btn-ads")?.classList.toggle("on", on);
  }

  syncAim(aim: import("./aim").AimSettings): void {
    const setRange = (id: string, value: number, digits = 2) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el && document.activeElement !== el) el.value = String(value);
      const read = document.getElementById(`${id}-value`);
      if (read) read.textContent = digits === 0 ? `${Math.round(value)}` : value.toFixed(digits);
    };
    setRange("aim-strength", aim.strength, 0);
    setRange("aim-hip", aim.hip, 0);
    setRange("aim-dead", aim.deadzone, 0);
    setRange("aim-curve", aim.curve);
    setRange("ads-sens", aim.adsSens);
    setRange("mouse-sens", aim.mouse);
    setRange("fov", aim.fov, 0);
    setRange("look-sens", aim.look);
    setRange("fire-sens", aim.fire);
    const aimMode = document.getElementById("aim-mode") as HTMLSelectElement | null;
    if (aimMode) aimMode.value = aim.assistMode;
    const adsMode = document.getElementById("ads-mode") as HTMLSelectElement | null;
    if (adsMode) adsMode.value = aim.adsMode;
    const invert = document.getElementById("invert-y") as HTMLInputElement | null;
    if (invert) invert.checked = aim.invertY;
    const cross = document.getElementById("cross-style") as HTMLSelectElement | null;
    if (cross) cross.value = aim.cross;
    const color = document.getElementById("cross-color") as HTMLInputElement | null;
    if (color) color.value = aim.crossColor;
    const effective = document.getElementById("aim-effective");
    if (effective) {
      const on = aim.assistMode === "on" || (aim.assistMode === "auto" && (document.body.classList.contains("touch-ui") || !window.matchMedia("(pointer: fine)").matches));
      effective.textContent = aim.assistMode === "auto" ? (on ? "Auto on" : "Auto off") : on ? "On" : "Off";
    }
  }

  setChatVisible(on: boolean): void {
    const btn = document.getElementById("btn-chat");
    if (btn) btn.hidden = !on;
    if (!on) this.closeChat();
  }

  toggleChat(): boolean {
    const panel = document.getElementById("chat");
    const open = !!panel && panel.hidden;
    if (panel) panel.hidden = !open;
    const badge = document.getElementById("chat-badge");
    if (open && badge) {
      badge.hidden = true;
      badge.textContent = "";
    }
    if (open) {
      const input = document.getElementById("chat-input") as HTMLInputElement | null;
      input?.focus();
    }
    return open;
  }

  closeChat(): void {
    const panel = document.getElementById("chat");
    if (panel) panel.hidden = true;
  }

  pushChat(row: { name: string; folk: string; text: string }, open: boolean): void {
    const log = document.getElementById("chat-log");
    if (log) {
      const line = document.createElement("div");
      const who = document.createElement("b");
      who.textContent = `${row.name} · ${row.folk}`;
      line.append(who, document.createTextNode(` ${row.text}`));
      log.append(line);
      while (log.children.length > 24) log.firstChild?.remove();
      log.scrollTop = log.scrollHeight;
    }
    if (open) return;
    const badge = document.getElementById("chat-badge");
    if (badge) {
      const n = Number(badge.textContent || "0") + 1;
      badge.textContent = String(Math.min(9, n));
      badge.hidden = false;
    }
    const blip = document.getElementById("chat-blip");
    if (blip) {
      blip.hidden = false;
      blip.textContent = `${row.name}: ${row.text}`;
      blip.style.animation = "none";
      void blip.offsetWidth;
      blip.style.animation = "";
      window.setTimeout(() => {
        if (blip.textContent === `${row.name}: ${row.text}`) blip.hidden = true;
      }, 3200);
    }
  }

  setMusicVolume(v: number): void {
    const sens = document.getElementById("music-vol") as HTMLInputElement | null;
    if (sens) sens.value = String(v);
    const read = document.getElementById("music-value");
    if (read) read.textContent = (Number.isFinite(v) ? v : 0.5).toFixed(2);
  }

  setSfxVolume(v: number): void {
    const sens = document.getElementById("sfx-vol") as HTMLInputElement | null;
    if (sens) sens.value = String(v);
    const read = document.getElementById("sfx-value");
    if (read) read.textContent = (Number.isFinite(v) ? v : 0.5).toFixed(2);
  }

  setMuteLabel(muted: boolean): void {
    const a = document.getElementById("btn-mute-menu");
    const b = document.getElementById("btn-mute");
    const text = muted ? "Sound off" : "Sound on";
    if (a) a.textContent = text;
    if (b) b.textContent = muted ? "SND" : "SND";
    b?.classList.toggle("off", muted);
  }

  showMenu(bests: Record<MapId, number>, continueLabel: string | null = null): void {
    document.getElementById("menu")?.classList.add("on");
    (["beach", "swamp", "club"] as MapId[]).forEach((id) => {
      const el = document.getElementById(`best-${id}`);
      if (el) el.textContent = bests[id] ? `Best wave ${bests[id]}` : "No clears yet";
    });
    const cont = document.getElementById("btn-continue");
    if (cont) {
      cont.hidden = !continueLabel;
      if (continueLabel) {
        const parts = continueLabel.split(" · ");
        const rest = parts.slice(1).join(" · ");
        cont.innerHTML = rest ? `<b>${esc(parts[0] || "Continue")}</b><small>${esc(rest)}</small>` : esc(continueLabel);
      }
    }
  }

  hideMenu(): void {
    document.getElementById("menu")?.classList.remove("on");
  }

  showHud(): void {
    document.getElementById("hud")?.classList.add("on");
  }

  hideHud(): void {
    document.getElementById("hud")?.classList.remove("on");
  }

  sync(s: HudState): void {
    const hp = document.getElementById("hp-fill");
    if (hp) hp.style.width = `${Math.max(0, Math.min(100, (s.hp / Math.max(1, s.maxHp)) * 100))}%`;
    this.text("hp-text", `${Math.ceil(s.hp)}`);
    this.text("wave-label", s.difficulty ? `W${s.wave} ${s.difficulty}` : `W${s.wave}`);
    const mates = document.getElementById("mates");
    if (mates) {
      mates.hidden = !s.mates;
      mates.textContent = s.mates;
    }
    this.text("left-label", `${s.left} left`);
    this.text("coin-label", `${s.coins}`);
    this.text("gun-label", s.reload > 0 ? "Reloading" : s.gunName);
    this.text("ammo-label", s.reload > 0 ? `${Math.ceil(s.reload * 100)}%` : `${s.mag}`);
    const ammo = document.getElementById("ammo-label");
    ammo?.classList.toggle("low", s.mag <= 3 && s.reload <= 0);
    const boss = document.getElementById("bossbar");
    if (boss) boss.hidden = !s.boss;
    if (s.boss) {
      this.text("boss-name", s.boss.name);
      const fill = document.getElementById("boss-fill");
      if (fill) fill.style.width = `${Math.max(0, (s.boss.hp / s.boss.max) * 100)}%`;
    }
    const prompt = document.getElementById("prompt");
    if (prompt) {
      prompt.textContent = s.prompt;
      prompt.classList.toggle("on", !!s.prompt);
    }
    const inter = document.getElementById("intermission");
    if (inter) inter.classList.remove("on");
    const next = document.getElementById("next-round");
    if (next) {
      next.classList.toggle("on", s.breakLeft > 0);
      if (s.breakLeft > 0) next.textContent = `NEXT ${Math.ceil(s.breakLeft)}`;
    }
    const rebuild = document.getElementById("rebuild");
    if (rebuild) {
      rebuild.hidden = !s.repairLabel;
      rebuild.textContent = s.repairLabel;
    }
    const revive = document.getElementById("revive");
    if (revive) {
      revive.hidden = !s.reviveLabel;
      const label = document.getElementById("revive-label");
      if (label) label.textContent = s.reviveLabel || "Revive";
      const arc = document.getElementById("revive-arc");
      if (arc) {
        const pct = s.reviveLabel ? Math.max(0, Math.min(1, s.revivePct)) : 0;
        arc.style.setProperty("--p", pct.toFixed(4));
      }
    }
    const low = document.getElementById("lowhp");
    if (low) {
      const ratio = s.maxHp > 0 ? s.hp / s.maxHp : 1;
      const bleed = ratio >= 0.45 ? 0 : (0.45 - ratio) / 0.45;
      low.style.setProperty("--v", bleed.toFixed(3));
    }
    const bleed = document.getElementById("bleed");
    if (bleed) {
      bleed.hidden = !s.bleedText;
      bleed.textContent = s.bleedText;
    }
    this.paintScore(s.score);
    document.getElementById("slowtint")?.classList.toggle("on", s.slow);
    const pips = document.getElementById("gun-pips");
    if (pips) {
      pips.innerHTML = s.guns.map((g) => `<i class="${g.active ? "on" : ""}">${esc(g.name)}</i>`).join("");
    }
    const abilityName: Record<AbilityId, string> = { dash: "DASH", grenade: "NADE", slow: "SLOW", shock: "WAVE" };
    for (const a of s.abilities) {
      const btn = document.getElementById(`ab-${a.id}`);
      if (!btn) continue;
      btn.classList.toggle("locked", !a.owned);
      btn.toggleAttribute("hidden", !a.owned);
      const label = btn.querySelector<HTMLElement>(".ab-label");
      if (label) label.textContent = a.level > 1 ? `${abilityName[a.id]} ★${a.level}` : abilityName[a.id];
      const veil = btn.querySelector<HTMLElement>(".veil");
      if (veil) veil.style.height = `${Math.max(0, Math.min(1, a.pct)) * 100}%`;
    }
  }

  banner(text: string): void {
    const el = document.getElementById("banner");
    if (!el) return;
    el.textContent = text;
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
  }

  clearToasts(): void {
    const wrap = document.getElementById("toasts");
    if (wrap) wrap.replaceChildren();
  }

  toast(text: string): void {
    const wrap = document.getElementById("toasts");
    if (!wrap) return;
    const div = document.createElement("div");
    div.className = "toast";
    div.textContent = text;
    wrap.appendChild(div);
    while (wrap.children.length > 3) wrap.firstChild?.remove();
    window.setTimeout(() => div.remove(), 2400);
    this.toastTimer++;
  }

  hurt(angle = 0): void {
    const el = document.getElementById("hurt");
    el?.classList.add("on");
    window.setTimeout(() => el?.classList.remove("on"), 180);
    const dir = document.getElementById("hurt-dir");
    if (!dir) return;
    dir.style.transform = `rotate(${angle}rad)`;
    dir.classList.add("on");
    window.setTimeout(() => dir.classList.remove("on"), 280);
  }

  openShop(model: ShopModel): void {
    this.renderShop(model);
    document.getElementById("shop")?.classList.add("on");
  }

  refreshShop(model: ShopModel): void {
    if (document.getElementById("shop")?.classList.contains("on")) this.renderShop(model);
  }

  closeShop(): void {
    document.getElementById("shop")?.classList.remove("on");
  }

  private renderShop(model: ShopModel): void {
    this.text("shop-coins", `${model.coins}`);
    const list = document.getElementById("case-list");
    if (list) {
      list.innerHTML = CASES.map((c) => {
        const afford = model.afford[c.id];
        return `<article class="case">
          <h3>${esc(c.name)}</h3>
          <p>${esc(c.tagline)}</p>
          <p class="odds">${esc(oddsLine(c))}</p>
          <button type="button" data-case="${c.id}" ${afford ? "" : "disabled"}>Open · ${c.price}</button>
        </article>`;
      }).join("");
    }
    const owned = document.getElementById("owned-list");
    if (owned) {
      owned.innerHTML = model.owned.map((line) => `<li>${esc(line)}</li>`).join("") || "<li>Stock loadout. Crack a crate.</li>";
    }
    const loadout = document.getElementById("loadout-list");
    if (loadout) loadout.innerHTML = model.loadout.map((line) => `<li>${esc(line)}</li>`).join("");
    const next = document.getElementById("btn-shop-next");
    if (next) next.hidden = !model.canSkip;
  }

  playCase(opts: { title: string; cards: { name: string; rarity: Rarity; blurb: string }[]; winIndex: number; onTick: () => void; onDone: () => void }): void {
    this.caseSettled = false;
    this.caseWin = opts.winIndex;
    this.caseOnDone = opts.onDone;
    this.caseOnTick = opts.onTick;
    this.text("case-title", opts.title);
    const result = document.getElementById("case-result");
    if (result) {
      result.hidden = true;
      result.textContent = "";
    }
    const skip = document.getElementById("btn-case-skip");
    const ok = document.getElementById("btn-case-ok");
    if (skip) skip.hidden = false;
    if (ok) ok.hidden = true;
    const strip = document.getElementById("case-strip");
    if (strip) {
      strip.style.transform = "translate3d(0,0,0)";
      strip.innerHTML = opts.cards
        .map(
          (c) => `<div class="crate-card" style="--r:${RARITY_COLOR[c.rarity]}">
            <b>${esc(RARITY_LABEL[c.rarity])}</b>
            <strong>${esc(c.name)}</strong>
            <em>${esc(c.blurb)}</em>
          </div>`,
        )
        .join("");
    }
    document.getElementById("case-modal")?.classList.add("on");
    const reel = document.getElementById("case-reel");
    const viewW = reel?.clientWidth || 640;
    const stride = 120;
    const cardCenter = opts.winIndex * stride + 56;
    this.caseTarget = -(cardCenter - viewW / 2);
    const dur = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 420 : 4600;
    const t0 = performance.now();
    let last = -1;
    const step = (now: number) => {
      if (this.caseSettled) return;
      const t = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - t, 4);
      const x = this.caseTarget * eased;
      if (strip) strip.style.transform = `translate3d(${x}px,0,0)`;
      const idx = Math.max(0, Math.floor((-x + viewW / 2) / stride));
      if (idx !== last) {
        last = idx;
        this.caseOnTick?.();
      }
      if (t < 1) this.caseTimer = requestAnimationFrame(step);
      else this.settleCase();
    };
    this.caseTimer = requestAnimationFrame(step);
  }

  skipCase(): void {
    this.settleCase();
  }

  private settleCase(): void {
    if (this.caseSettled) return;
    this.caseSettled = true;
    cancelAnimationFrame(this.caseTimer);
    const strip = document.getElementById("case-strip");
    if (strip) strip.style.transform = `translate3d(${this.caseTarget}px,0,0)`;
    const card = strip?.children[this.caseWin] as HTMLElement | undefined;
    card?.classList.add("winner");
    const done = this.caseOnDone;
    this.caseOnDone = null;
    done?.();
  }

  showCaseResult(text: string, rarity: Rarity): void {
    const result = document.getElementById("case-result");
    if (result) {
      result.hidden = false;
      result.textContent = text;
      result.style.color = RARITY_COLOR[rarity];
    }
    const skip = document.getElementById("btn-case-skip");
    const ok = document.getElementById("btn-case-ok");
    if (skip) skip.hidden = true;
    if (ok) ok.hidden = false;
  }

  closeCase(): void {
    this.caseSettled = true;
    cancelAnimationFrame(this.caseTimer);
    document.getElementById("case-modal")?.classList.remove("on");
  }

  showOver(stats: { wave: number; kills: number; coins: number; best: number; fresh: boolean }): void {
    document.getElementById("over")?.classList.add("on");
    this.text("over-title", stats.fresh ? "New best wave" : "Down");
    const el = document.getElementById("over-stats");
    if (el) {
      el.innerHTML = `<li>Reached wave ${stats.wave}</li><li>${stats.kills} mascots poofed</li><li>${stats.coins} coins left in your pockets</li><li>Best wave ${stats.best}</li>`;
    }
  }

  hideOver(): void {
    document.getElementById("over")?.classList.remove("on");
  }

  paintCoop(view: { open: boolean; title: string; status: string; link: string; peers: string[] }): void {
    const panel = document.getElementById("coop");
    if (!panel) return;
    panel.hidden = !view.open;
    panel.classList.toggle("on", view.open);
    this.text("coop-title", view.title);
    this.text("coop-status", view.status);
    this.text("coop-link", view.link);
    const text = document.getElementById("btn-text") as HTMLButtonElement | null;
    const share = document.getElementById("btn-share") as HTMLButtonElement | null;
    const copy = document.getElementById("btn-copy") as HTMLButtonElement | null;
    if (text) text.hidden = !view.link;
    if (share) share.hidden = !view.link;
    if (copy) copy.hidden = !view.link;
    const list = document.getElementById("coop-peers");
    if (list) list.innerHTML = view.peers.map((name) => `<li>${esc(name)}</li>`).join("");
  }

  hideCoop(): void {
    const panel = document.getElementById("coop");
    if (panel) {
      panel.hidden = true;
      panel.classList.remove("on");
    }
  }

  syncTally(wave: number): void {
    const waveEl = document.getElementById("score-wave");
    if (waveEl) waveEl.textContent = `Wave ${wave}`;
  }

  layout(): void {
    const hud = document.getElementById("hud");
    if (!hud) return;
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0;
    const left = vv ? vv.offsetLeft : 0;
    const width = vv ? vv.width : window.innerWidth;
    const height = vv ? vv.height : window.innerHeight;
    hud.style.top = `${top}px`;
    hud.style.left = `${left}px`;
    hud.style.width = `${Math.max(1, width)}px`;
    hud.style.height = `${Math.max(1, height)}px`;
    hud.style.right = "auto";
    hud.style.bottom = "auto";
  }

  private scoreKey = "";

  private paintScore(score: HudState["score"]): void {
    const panel = document.getElementById("scoreboard");
    if (!panel || panel.hidden) {
      this.scoreKey = "";
      return;
    }
    const key = `${score.wave}|${score.rows.map((row) => `${row.name}:${row.folk}:${row.kills}:${row.coins}:${row.downs}:${row.revives}`).join(";")}`;
    if (key === this.scoreKey) return;
    this.scoreKey = key;
    const waveEl = document.getElementById("score-wave");
    if (waveEl) waveEl.textContent = `Wave ${score.wave}`;
    const body = document.querySelector("#score-table tbody");
    if (!body) return;
    body.innerHTML = score.rows
      .map(
        (row) =>
          `<tr class="${row.you ? "you" : ""}"><td><i class="who" style="background:${row.tag}"></i>${esc(row.name)} <em>${esc(row.folk)}</em></td><td>${row.kills}</td><td>${row.coins}</td><td>${row.downs}</td><td>${row.revives}</td></tr>`,
      )
      .join("");
  }

  private text(id: string, value: string): void {
    const el = document.getElementById(id);
    if (el && el.textContent !== value) el.textContent = value;
  }
}
