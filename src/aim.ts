export type AssistMode = "auto" | "on" | "off";
export type AdsMode = "toggle" | "hold";
export type CrossStyle = "cross" | "dot" | "circle";

export interface AimSettings {
  assistMode: AssistMode;
  strength: number;
  hip: number;
  deadzone: number;
  curve: number;
  adsMode: AdsMode;
  look: number;
  adsSens: number;
  mouse: number;
  fire: number;
  invertY: boolean;
  fov: number;
  cross: CrossStyle;
  crossColor: string;
}

export const AIM_KEY = "furry-aim";

export function defaultAim(): AimSettings {
  return {
    assistMode: "auto",
    strength: 70,
    hip: 40,
    deadzone: 6,
    curve: 1.6,
    adsMode: "toggle",
    look: 1.15,
    adsSens: 0.55,
    mouse: 1,
    fire: 0.9,
    invertY: false,
    fov: 78,
    cross: "cross",
    crossColor: "#ffffff",
  };
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function sanitizeAim(value: Partial<AimSettings>): AimSettings {
  const base = defaultAim();
  const assistMode = value.assistMode === "on" || value.assistMode === "off" ? value.assistMode : "auto";
  const cross = value.cross === "dot" || value.cross === "circle" ? value.cross : "cross";
  const color = typeof value.crossColor === "string" && /^#[0-9a-fA-F]{6}$/.test(value.crossColor) ? value.crossColor : "#ffffff";
  return {
    assistMode,
    strength: clamp(value.strength ?? base.strength, 0, 100, base.strength),
    hip: clamp(value.hip ?? base.hip, 0, 100, base.hip),
    deadzone: clamp(value.deadzone ?? base.deadzone, 0, 24, base.deadzone),
    curve: clamp(value.curve ?? base.curve, 1, 2.6, base.curve),
    adsMode: value.adsMode === "hold" ? "hold" : "toggle",
    look: clamp(value.look ?? base.look, 0.45, 2.4, base.look),
    adsSens: clamp(value.adsSens ?? base.adsSens, 0.25, 1.2, base.adsSens),
    mouse: clamp(value.mouse ?? base.mouse, 0.4, 2.4, base.mouse),
    fire: clamp(value.fire ?? base.fire, 0.35, 2.2, base.fire),
    invertY: !!value.invertY,
    fov: clamp(value.fov ?? base.fov, 60, 100, base.fov),
    cross,
    crossColor: color,
  };
}

export function loadAim(): AimSettings {
  const stored = localStorage.getItem(AIM_KEY);
  let parsed: Partial<AimSettings> = {};
  if (stored) {
    try {
      parsed = JSON.parse(stored) as Partial<AimSettings>;
    } catch {
      parsed = {};
    }
  } else {
    const look = Number(localStorage.getItem("furry-front-look"));
    const fire = Number(localStorage.getItem("furry-front-fire"));
    if (Number.isFinite(look) && look > 0) parsed.look = look;
    if (Number.isFinite(fire) && fire > 0) parsed.fire = fire;
  }
  return sanitizeAim(parsed);
}

export function saveAim(value: AimSettings): AimSettings {
  const next = sanitizeAim(value);
  localStorage.setItem(AIM_KEY, JSON.stringify(next));
  localStorage.setItem("furry-front-look", String(next.look));
  localStorage.setItem("furry-front-fire", String(next.fire));
  return next;
}

/** Touch and coarse pointers get aim assist. A mouse with a fine pointer does not, unless the player overrides it. */
export function assistEnabled(mode: AssistMode): boolean {
  if (mode === "on") return true;
  if (mode === "off") return false;
  const fine = window.matchMedia("(pointer: fine)").matches;
  const touch = document.body.classList.contains("touch-ui");
  return touch || !fine;
}
