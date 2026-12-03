import type { AbilityId } from "./balance";

export interface InputEdges {
  jump: boolean;
  reload: boolean;
  dash: boolean;
  shop: boolean;
  next: boolean;
  mute: boolean;
  close: boolean;
  auto: boolean;
  quality: boolean;
  sens: number;
  ability: AbilityId | null;
  slot: number | null;
}

export class Input {
  keys = new Set<string>();
  moveX = 0;
  moveY = 0;
  lookX = 0;
  lookY = 0;
  lookFromTouch = false;
  lookDown = false;
  fireLookX = 0;
  fireLookY = 0;
  fireHeld = false;
  repairHeld = false;
  interactHeld = false;
  locked = false;
  adsMode: "toggle" | "hold" = "toggle";
  private adsHeld = false;
  private adsLatched = false;
  edges: InputEdges = {
    jump: false,
    reload: false,
    dash: false,
    shop: false,
    next: false,
    mute: false,
    close: false,
    auto: false,
    quality: false,
    sens: 0,
    ability: null,
    slot: null,
  };

  attach(): void {
    window.addEventListener("keydown", (e) => {
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea");
      if (typing) return;
      this.keys.add(e.code);
      if (e.code === "Space" || e.code === "Tab" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.repeat) return;
      if (e.code === "Space") this.edges.jump = true;
      if (e.code === "KeyR") this.edges.reload = true;
      if (e.code === "KeyB" || e.code === "Tab") this.edges.shop = true;
      if (e.code === "Enter") this.edges.next = true;
      if ((e.code === "KeyE" || e.code === "KeyF") && !document.body.classList.contains("touch-ui")) this.interactHeld = true;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.edges.dash = true;
      if (e.code === "KeyG") this.edges.ability = "grenade";
      if (e.code === "KeyQ") this.edges.ability = "slow";
      if (e.code === "KeyV") this.edges.ability = "shock";
      if (e.code === "KeyF" && document.body.classList.contains("touch-ui")) this.edges.ability = "shock";
      if (e.code === "Escape") this.edges.close = true;
      if (e.code === "Digit1") this.edges.slot = 1;
      if (e.code === "Digit2") this.edges.slot = 2;
      if (e.code === "Digit3") this.edges.slot = 3;
      if (e.code === "Digit4") this.edges.slot = 4;
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
      this.interactHeld = this.keys.has("KeyE") || this.keys.has("KeyF");
    });
    window.addEventListener("wheel", (e) => {
      if (document.body.classList.contains("touch-ui")) return;
      const typing = (e.target as HTMLElement | null)?.closest?.("input, textarea, #shop, #settings, #menu, #case-modal");
      if (typing) return;
      this.edges.slot = e.deltaY > 0 ? -1 : -2;
    }, { passive: true });
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.fireHeld = false;
      this.lookDown = false;
      this.fireLookX = 0;
      this.fireLookY = 0;
      this.hideStick();
      this.repairHeld = false;
      this.interactHeld = false;
      this.moveX = 0;
      this.moveY = 0;
    });

    const canvas = document.getElementById("view");
    canvas?.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas?.addEventListener("mousedown", (e) => {
      if (e.button === 2) {
        if (!document.body.classList.contains("touch-ui")) this.noteAds(true);
        e.preventDefault();
        return;
      }
      if (e.button !== 0) return;
      if (document.body.classList.contains("touch-ui")) return;
      this.fireHeld = true;
      canvas.requestPointerLock();
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 2) this.noteAds(false);
      if (e.button === 0 && !document.body.classList.contains("touch-ui")) this.fireHeld = false;
    });
    const ads = document.getElementById("btn-ads");
    const adsDown = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
      if (this.adsMode === "hold") this.adsHeld = true;
      else this.adsLatched = !this.adsLatched;
      ads?.classList.toggle("on", this.aiming());
    };
    ads?.addEventListener("pointerdown", adsDown);
    ads?.addEventListener("pointerup", () => {
      if (this.adsMode === "hold") this.adsHeld = false;
      ads?.classList.toggle("on", this.aiming());
    });
    ads?.addEventListener("pointercancel", () => {
      this.adsHeld = false;
      ads?.classList.toggle("on", this.aiming());
    });
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === canvas;
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.locked) return;
      this.lookX += e.movementX;
      this.lookY += e.movementY;
      this.lookFromTouch = false;
    });

    let moveId: number | null = null;
    let lookId: number | null = null;
    let moveOriginX = 0;
    let moveOriginY = 0;
    let lookLastX = 0;
    let lookLastY = 0;
    let fireId: number | null = null;
    let fireX = 0;
    let fireY = 0;
    const stickMax = 54;
    const uiBlocked = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !!el?.closest?.("button, a, input, textarea, select, label, #settings, #shop, #menu, #coop, #case-modal, #over, #chat, #rebuild, #revive");
    };
    window.addEventListener("pointerdown", (e) => {
      if (!document.body.classList.contains("touch-ui")) return;
      if (e.pointerType === "mouse") return;
      if (uiBlocked(e.target)) return;
      if (e.clientX < window.innerWidth * 0.46 && moveId === null) {
        moveId = e.pointerId;
        moveOriginX = e.clientX;
        moveOriginY = e.clientY;
        this.showStick(e.clientX, e.clientY);
        this.dragStick(e.clientX, e.clientY, moveOriginX, moveOriginY, stickMax);
        return;
      }
      if (lookId === null) {
        lookId = e.pointerId;
        lookLastX = e.clientX;
        lookLastY = e.clientY;
      }
    });
    window.addEventListener("pointermove", (e) => {
      if (e.pointerId === moveId) {
        this.dragStick(e.clientX, e.clientY, moveOriginX, moveOriginY, stickMax);
        return;
      }
      if (e.pointerId === lookId) {
        this.lookX += e.clientX - lookLastX;
        this.lookY += e.clientY - lookLastY;
        this.lookFromTouch = true;
        lookLastX = e.clientX;
        lookLastY = e.clientY;
        return;
      }
      if (e.pointerId === fireId) {
        this.fireLookX += e.clientX - fireX;
        this.fireLookY += e.clientY - fireY;
        fireX = e.clientX;
        fireY = e.clientY;
      }
    });
    const endPointer = (e: PointerEvent) => {
      if (e.pointerId === moveId) {
        moveId = null;
        this.moveX = 0;
        this.moveY = 0;
        this.hideStick();
      }
      if (e.pointerId === lookId) lookId = null;
      if (e.pointerId === fireId) {
        fireId = null;
        this.fireHeld = false;
      }
    };
    window.addEventListener("pointerup", endPointer);
    window.addEventListener("pointercancel", endPointer);

    const fire = document.getElementById("btn-fire");
    fire?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      fireId = e.pointerId;
      fireX = e.clientX;
      fireY = e.clientY;
      this.fireHeld = true;
      try {
        fire.setPointerCapture(e.pointerId);
      } catch {
        /* synthetic events */
      }
    });
    fire?.addEventListener("pointermove", (e) => {
      if (fireId !== e.pointerId) return;
      this.fireLookX += e.clientX - fireX;
      this.fireLookY += e.clientY - fireY;
      fireX = e.clientX;
      fireY = e.clientY;
    });
    const endFire = (e: PointerEvent) => {
      if (fireId !== e.pointerId) return;
      fireId = null;
      this.fireHeld = false;
    };
    fire?.addEventListener("pointerup", endFire);
    fire?.addEventListener("pointercancel", endFire);

    const hold = (id: string, down: () => void, up?: () => void) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        down();
      });
      if (up) {
        const stop = (e: Event) => {
          e.preventDefault();
          up();
        };
        el.addEventListener("pointerup", stop);
        el.addEventListener("pointercancel", stop);
      }
    };
    hold("btn-reload", () => {
      this.edges.reload = true;
    });
    hold("btn-jump", () => {
      this.edges.jump = true;
    });
    hold("btn-shop", () => {
      this.edges.shop = true;
    });
    hold("btn-quality", () => {
      this.edges.quality = true;
    });
    hold("btn-repair", () => {
      this.repairHeld = true;
    }, () => {
      this.repairHeld = false;
    });
    hold("btn-switch", () => {
      this.edges.slot = -1;
    });
    hold("btn-next", () => {
      this.edges.next = true;
    });
    document.querySelectorAll<HTMLButtonElement>("[data-ability]").forEach((btn) => {
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.edges.ability = btn.dataset.ability as AbilityId;
      });
    });

    document.body.addEventListener(
      "touchmove",
      (e) => {
        const t = e.target as HTMLElement;
        if (t.closest("button, a, input, textarea, select, label, #settings, #shop, #case-modal, #menu, #over, #chat, #scoreboard")) return;
        e.preventDefault();
      },
      { passive: false },
    );
    window.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  private showStick(x: number, y: number): void {
    const stick = document.getElementById("stick");
    const knob = document.getElementById("knob");
    if (!stick) return;
    stick.classList.add("on");
    stick.style.left = `${x}px`;
    stick.style.top = `${y}px`;
    if (knob) knob.style.transform = "translate(0px, 0px)";
  }

  private hideStick(): void {
    document.getElementById("stick")?.classList.remove("on");
    const knob = document.getElementById("knob");
    if (knob) knob.style.transform = "translate(0px, 0px)";
  }

  private dragStick(x: number, y: number, originX: number, originY: number, max: number): void {
    const dx = x - originX;
    const dy = y - originY;
    const len = Math.hypot(dx, dy) || 1;
    const cl = Math.min(len, max);
    const nx = (dx / len) * cl;
    const ny = (dy / len) * cl;
    const knob = document.getElementById("knob");
    if (knob) knob.style.transform = `translate(${nx}px, ${ny}px)`;
    const dead = 0.08;
    let mx = nx / max;
    let my = -ny / max;
    const mag = Math.hypot(mx, my);
    if (mag < dead) {
      mx = 0;
      my = 0;
    } else {
      const scaled = (mag - dead) / (1 - dead);
      mx = (mx / mag) * scaled;
      my = (my / mag) * scaled;
    }
    this.moveX = mx;
    this.moveY = my;
  }

  setAdsMode(mode: "toggle" | "hold"): void {
    this.adsMode = mode;
    if (mode === "hold") this.adsLatched = false;
    document.getElementById("btn-ads")?.classList.toggle("on", this.aiming());
  }

  noteAds(down: boolean): void {
    if (this.adsMode === "hold") this.adsHeld = down;
    else if (down) this.adsLatched = !this.adsLatched;
    document.getElementById("btn-ads")?.classList.toggle("on", this.aiming());
  }

  aiming(): boolean {
    return this.adsMode === "hold" ? this.adsHeld : this.adsLatched;
  }

  forceAim(on: boolean): void {
    this.adsMode = "toggle";
    this.adsLatched = on;
    document.getElementById("btn-ads")?.classList.toggle("on", on);
  }

  pollMove(): { x: number; y: number } {
    let x = this.moveX;
    let y = this.moveY;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  consumeLook(): { x: number; y: number; touch: boolean } {
    const v = { x: this.lookX, y: this.lookY, touch: this.lookFromTouch };
    this.lookX = 0;
    this.lookY = 0;
    this.lookFromTouch = false;
    return v;
  }

  consumeFireLook(): { x: number; y: number } {
    const v = { x: this.fireLookX, y: this.fireLookY };
    this.fireLookX = 0;
    this.fireLookY = 0;
    return v;
  }

  consumeEdges(): InputEdges {
    const e = { ...this.edges };
    this.edges.jump = false;
    this.edges.reload = false;
    this.edges.dash = false;
    this.edges.shop = false;
    this.edges.next = false;
    this.edges.mute = false;
    this.edges.close = false;
    this.edges.auto = false;
    this.edges.quality = false;
    this.edges.sens = 0;
    this.edges.ability = null;
    this.edges.slot = null;
    return e;
  }
}

export function wantsTouchUi(): boolean {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  return coarse || shortSide <= 520;
}
