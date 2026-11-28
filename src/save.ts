import type { AbilityId, BuildState, CoopId, Difficulty, MapId, WeaponId } from "./balance";
import { createBuild } from "./balance";
import type { FolkId } from "./folk";
import { folkById } from "./folk";

export const SAVE_VERSION = 4;
const KEY = "furry-front-run";

export interface RunSettings {
  aim: number;
  look: number;
  muted: boolean;
  music: number;
  sfx: number;
  fire: number;
  vol50?: boolean;
}

export interface RunSave {
  v: number;
  map: MapId | null;
  wave: number;
  coins: number;
  kills: number;
  between: boolean;
  breakLeft: number;
  build: BuildState;
  hp: number;
  maxHp: number;
  weapon: WeaponId;
  mags: Partial<Record<WeaponId, number>>;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  windows: { id: number; boards: number }[];
  folk: FolkId;
  name: string;
  room: string | null;
  settings: RunSettings;
  difficulty: Difficulty;
  savedAt: number;
}

const MAPS: MapId[] = ["beach", "swamp", "club"];
const WEAPONS: WeaponId[] = ["sidearm", "smg", "shotgun", "rifle"];

export function continueLabel(save: RunSave | null): string | null {
  if (!save) return null;
  if (save.room && !save.map) return `Continue · room ${save.room}`;
  if (!save.map) return null;
  const place = save.map === "beach" ? "Salt Shack" : save.map === "swamp" ? "Bog Walk" : "Klub Keller";
  const round = save.between ? `after round ${save.wave}` : `round ${save.wave}`;
  return save.room ? `Continue · ${place} · ${round} · host` : `Continue · ${place} · ${round}`;
}

export function loadSave(): RunSave | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return migrate(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function storeSave(save: RunSave): void {
  const json = JSON.stringify(save);
  localStorage.setItem(KEY, json);
  void idbPut(save);
}

export function clearSave(): void {
  localStorage.removeItem(KEY);
  void idbClear();
}

export function migrate(raw: unknown): RunSave | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<RunSave> & { v?: number };
  const v = row.v ?? 0;
  if (v > SAVE_VERSION) return null;
  if (v === 0 || v === 1 || v === 2 || v === 3 || v === 4) return normalize(row);
  return null;
}

function normalize(row: Partial<RunSave>): RunSave | null {
  const map = MAPS.includes(row.map as MapId) ? (row.map as MapId) : null;
  const room = typeof row.room === "string" && row.room ? row.room : null;
  if (!map && !room) return null;
  const build = mergeBuild(row.build);
  const weapon = WEAPONS.includes(row.weapon as WeaponId) ? (row.weapon as WeaponId) : "sidearm";
  return {
    v: SAVE_VERSION,
    map,
    wave: Math.max(1, Math.round(row.wave || 1)),
    coins: Math.max(0, Math.round(row.coins || 0)),
    kills: Math.max(0, Math.round(row.kills || 0)),
    between: !!row.between,
    breakLeft: Math.max(0, Number(row.breakLeft) || 0),
    build,
    hp: Math.max(1, Number(row.hp) || build.maxHp),
    maxHp: build.maxHp,
    weapon,
    mags: row.mags && typeof row.mags === "object" ? row.mags : {},
    x: Number(row.x) || 0,
    y: Number(row.y) || 0,
    z: Number(row.z) || 0,
    yaw: Number(row.yaw) || 0,
    pitch: Number(row.pitch) || -0.1,
    windows: Array.isArray(row.windows) ? row.windows.filter((w) => w && typeof w.id === "number") : [],
    folk: folkById(row.folk).id,
    name: (row.name || "Host").slice(0, 16),
    room,
    settings: {
      aim: clamp(row.settings?.aim, 0.3, 1.8, 0.65),
      look: clamp(row.settings?.look, 0.35, 2.4, 1),
      muted: !!row.settings?.muted,
      music: savedVolume(row.settings?.music, 0.75, !!row.settings?.vol50),
      sfx: savedVolume(row.settings?.sfx, 1, !!row.settings?.vol50),
      vol50: true,
      fire: clamp(row.settings?.fire, 0.35, 2.2, Number.isFinite(Number(row.settings?.aim)) ? (Number(row.settings?.aim) / 0.65) * 0.9 : 0.9),
    },
    difficulty: row.difficulty === "easy" || row.difficulty === "hard" || row.difficulty === "nightmare" ? row.difficulty : "normal",
    savedAt: Number(row.savedAt) || Date.now(),
  };
}

function mergeBuild(raw: Partial<BuildState> | undefined): BuildState {
  const base = createBuild();
  if (!raw) return base;
  base.maxHp = Math.max(1, Number(raw.maxHp) || base.maxHp);
  base.speed = Number(raw.speed) || 0;
  base.regen = Number(raw.regen) || base.regen;
  base.jump = 0;
  base.allDmg = Number(raw.allDmg) || 0;
  base.allRpm = Number(raw.allRpm) || 0;
  base.allMag = Number(raw.allMag) || 0;
  base.allReload = Number(raw.allReload) || 0;
  for (const id of WEAPONS) {
    const gun = raw.guns?.[id];
    if (!gun) continue;
    const owned = !!gun.owned || id === "sidearm";
    base.guns[id] = {
      owned,
      rank: Math.max(owned ? 1 : 0, Math.round(Number(gun.rank) || 0)),
      dmg: Number(gun.dmg) || 0,
      rpm: Number(gun.rpm) || 0,
      mag: Number(gun.mag) || 0,
      reload: Number(gun.reload) || 0,
    };
  }
  const abilities: AbilityId[] = ["dash", "grenade", "slow", "shock"];
  for (const id of abilities) base.abilities[id] = Math.max(0, Math.round(raw.abilities?.[id] || 0));
  const coop: CoopId[] = ["revive", "bleed", "reviveHp", "teamCoins", "aura"];
  for (const id of coop) base.coop[id] = Math.max(0, Math.round(raw.coop?.[id] || 0));
  base.head = Math.max(0, Number(raw.head) || 0);
  base.headRank = Math.max(0, Math.round(Number(raw.headRank) || 0));
  return base;
}

function savedVolume(value: unknown, oldDefault: number, migrated: boolean): number {
  if (value == null || value === "") return 0.5;
  const n = Number(value);
  if (!Number.isFinite(n)) return 0.5;
  const clamped = Math.max(0, Math.min(1, n));
  if (!migrated && Math.abs(clamped - oldDefault) < 0.001) return 0.5;
  return clamped;
}

function clamp(v: number | undefined, min: number, max: number, fallback: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function idbPut(save: RunSave): Promise<void> {
  return idb((store) => store.put(save, "run"));
}

function idbClear(): Promise<void> {
  return idb((store) => store.delete("run"));
}

function idb(write: (store: IDBObjectStore) => IDBRequest): Promise<void> {
  return new Promise((resolve) => {
    if (!("indexedDB" in window)) {
      resolve();
      return;
    }
    const open = indexedDB.open("furry-front", 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains("saves")) open.result.createObjectStore("saves");
    };
    open.onerror = () => resolve();
    open.onsuccess = () => {
      try {
        const tx = open.result.transaction("saves", "readwrite");
        write(tx.objectStore("saves"));
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    };
  });
}
