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
  aimHeld = false;
  aimX = 0;
  aimY = 0;
  fireHeld = false;
  repairHeld = false;
  locked = false;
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
      this.keys.add(e.code);
      if (e.code === "Space" || e.code === "Tab" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.repeat) return;
      if (e.code === "Space") this.edges.jump = true;
      if (e.code === "KeyR") this.edges.reload = true;
      if (e.code === "KeyB" || e.code === "Tab") this.edges.shop = true;
      if (e.code === "KeyE" || e.code === "Enter") this.edges.next = true;
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.edges.dash = true;
      if (e.code === "KeyG") this.edges.ability = "grenade";
      if (e.code === "KeyQ") this.edges.ability = "slow";
      if (e.code === "KeyF") this.edges.ability = "shock";
      if (e.code === "Escape") this.edges.close = true;
      if (e.code === "Digit1") this.edges.slot = 1;
      if (e.code === "Digit2") this.edges.slot = 2;
      if (e.code === "Digit3") this.edges.slot = 3;
      if (e.code === "Digit4") this.edges.slot = 4;
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.fireHeld = false;
      this.lookDown = false;
      this.aimHeld = false;
      this.aimX = 0;
      this.aimY = 0;
      const aimKnob = document.getElementById("aimknob");
      if (aimKnob) aimKnob.style.transform = "translate(0px, 0px)";
      this.repairHeld = false;
      this.moveX = 0;
      this.moveY = 0;
    });

    const canvas = document.getElementById("view");
    canvas?.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (document.body.classList.contains("touch-ui")) return;
      this.fireHeld = true;
      canvas.requestPointerLock();
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0 && !document.body.classList.contains("touch-ui")) this.fireHeld = false;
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

    const stick = document.getElementById("stick");
    const knob = document.getElementById("knob");
    if (stick && knob) {
      let sid: number | null = null;
      const max = 46;
      const move = (e: PointerEvent) => {
        const rect = stick.getBoundingClientRect();
        let dx = e.clientX - (rect.left + rect.width / 2);
        let dy = e.clientY - (rect.top + rect.height / 2);
        const len = Math.hypot(dx, dy) || 1;
        const cl = Math.min(len, max);
        dx = (dx / len) * cl;
        dy = (dy / len) * cl;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.moveX = dx / max;
        this.moveY = -dy / max;
      };
      stick.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        sid = e.pointerId;
        try {
          stick.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic events */
        }
        move(e);
      });
      stick.addEventListener("pointermove", (e) => {
        if (sid !== e.pointerId) return;
        move(e);
      });
      const end = (e: PointerEvent) => {
        if (sid !== e.pointerId) return;
        sid = null;
        this.moveX = 0;
        this.moveY = 0;
        knob.style.transform = "translate(0px, 0px)";
      };
      stick.addEventListener("pointerup", end);
      stick.addEventListener("pointercancel", end);
    }

    const aim = document.getElementById("aimstick");
    const aimKnob = document.getElementById("aimknob");
    if (aim && aimKnob) {
      let lid: number | null = null;
      const max = 46;
      const place = (clientX: number, clientY: number) => {
        const rect = aim.getBoundingClientRect();
        let dx = clientX - (rect.left + rect.width / 2);
        let dy = clientY - (rect.top + rect.height / 2);
        const len = Math.hypot(dx, dy) || 1;
        const cl = Math.min(len, max);
        dx = (dx / len) * cl;
        dy = (dy / len) * cl;
        aimKnob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.aimX = dx / max;
        this.aimY = dy / max;
      };
      const release = () => {
        lid = null;
        this.aimHeld = false;
        this.aimX = 0;
        this.aimY = 0;
        aimKnob.style.transform = "translate(0px, 0px)";
      };
      aim.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        lid = e.pointerId;
        this.aimHeld = true;
        try {
          aim.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic events */
        }
        place(e.clientX, e.clientY);
      });
      aim.addEventListener("pointermove", (e) => {
        if (lid !== e.pointerId) return;
        place(e.clientX, e.clientY);
      });
      const end = (e: PointerEvent) => {
        if (lid !== e.pointerId) return;
        release();
      };
      aim.addEventListener("pointerup", end);
      aim.addEventListener("pointercancel", end);
      aim.addEventListener(
        "touchstart",
        (e) => {
          if (e.cancelable) e.preventDefault();
          const t = e.changedTouches[0];
          if (!t) return;
          this.aimHeld = true;
          place(t.clientX, t.clientY);
        },
        { passive: false },
      );
      aim.addEventListener(
        "touchmove",
        (e) => {
          if (e.cancelable) e.preventDefault();
          const t = e.changedTouches[0];
          if (t) place(t.clientX, t.clientY);
        },
        { passive: false },
      );
      const endTouch = (e: TouchEvent) => {
        if (e.touches.length > 0) return;
        release();
      };
      aim.addEventListener("touchend", endTouch);
      aim.addEventListener("touchcancel", endTouch);
    }

    let lookId: number | null = null;
    let lastX = 0;
    let lastY = 0;
    const lookBlocked = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return !!el?.closest?.("button, a, input, textarea, select, label, #stick, #aimstick, #settings, #shop, #menu, #coop, #case-modal, #over, #rebuild, #revive");
    };
    window.addEventListener("pointerdown", (e) => {
      if (!document.body.classList.contains("touch-ui")) return;
      if (e.pointerType === "mouse") return;
      if (lookBlocked(e.target)) return;
      lookId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      const cap = e.target as HTMLElement | null;
      try {
        cap?.setPointerCapture?.(e.pointerId);
      } catch {
        /* synthetic events */
      }
    });
    window.addEventListener("pointermove", (e) => {
      if (lookId !== e.pointerId) return;
      this.lookX += e.clientX - lastX;
      this.lookY += e.clientY - lastY;
      this.lookFromTouch = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    const endLook = (e: PointerEvent) => {
      if (lookId === e.pointerId) lookId = null;
    };
    window.addEventListener("pointerup", endLook);
    window.addEventListener("pointercancel", endLook);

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
    hold("btn-mute", () => {
      this.edges.mute = true;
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
        if (t.closest("input, textarea, #shop, #case-modal, #menu, #over")) return;
        e.preventDefault();
      },
      { passive: false },
    );
    window.addEventListener("contextmenu", (e) => e.preventDefault());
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
