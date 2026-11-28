export type WeaponId = "sidearm" | "smg" | "shotgun" | "rifle";
export type AbilityId = "dash" | "grenade" | "slow" | "shock";
export type Difficulty = "easy" | "normal" | "hard" | "nightmare";
export type CoopId = "revive" | "bleed" | "reviveHp" | "teamCoins" | "aura";
export type Rarity = "common" | "rare" | "epic" | "legendary";
export type EnemyKind = "fox" | "bear" | "thrower" | "cat" | "chud" | "nyx";
export type MapId = "beach" | "swamp" | "club";

export interface WeaponDef {
  id: WeaponId;
  name: string;
  damage: number;
  pellets: number;
  spread: number;
  rpm: number;
  mag: number;
  reload: number;
  range: number;
  falloff: number;
  color: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  sidearm: {
    id: "sidearm",
    name: "Sidearm",
    damage: 22,
    pellets: 1,
    spread: 0.55,
    rpm: 300,
    mag: 12,
    reload: 1.2,
    range: 70,
    falloff: 0,
    color: 0xe7e1d4,
  },
  smg: {
    id: "smg",
    name: "Spray",
    damage: 10,
    pellets: 1,
    spread: 2.6,
    rpm: 760,
    mag: 32,
    reload: 1.45,
    range: 48,
    falloff: 0,
    color: 0x8fd0ff,
  },
  shotgun: {
    id: "shotgun",
    name: "Scatter",
    damage: 16,
    pellets: 12,
    spread: 4.2,
    rpm: 85,
    mag: 6,
    reload: 1.7,
    range: 22,
    falloff: 12,
    color: 0xffb703,
  },
  rifle: {
    id: "rifle",
    name: "Marksman",
    damage: 34,
    pellets: 1,
    spread: 0.22,
    rpm: 340,
    mag: 24,
    reload: 1.65,
    range: 90,
    falloff: 0,
    color: 0xff8bd2,
  },
};

export const WEAPON_ORDER: WeaponId[] = ["sidearm", "smg", "shotgun", "rifle"];

export interface EnemyBase {
  hp: number;
  speed: number;
  damage: number;
  melee: number;
  cooldown: number;
  windup: number;
  coins: number;
  radius: number;
  height: number;
  boss: boolean;
}

export const ENEMIES: Record<EnemyKind, EnemyBase> = {
  fox: { hp: 36, speed: 4.7, damage: 8, melee: 1.38, cooldown: 0.85, windup: 0.26, coins: 22, radius: 0.42, height: 1.5, boss: false },
  bear: { hp: 120, speed: 2.45, damage: 16, melee: 1.7, cooldown: 1.35, windup: 0.55, coins: 40, radius: 0.64, height: 1.9, boss: false },
  thrower: { hp: 54, speed: 3.15, damage: 12, melee: 1.25, cooldown: 2.15, windup: 0.42, coins: 32, radius: 0.46, height: 1.55, boss: false },
  cat: { hp: 48, speed: 4.35, damage: 14, melee: 1.3, cooldown: 2.3, windup: 0.2, coins: 30, radius: 0.4, height: 1.48, boss: false },
  chud: { hp: 980, speed: 1.65, damage: 24, melee: 2.35, cooldown: 2.8, windup: 0.9, coins: 250, radius: 1.55, height: 3.05, boss: true },
  nyx: { hp: 760, speed: 3.35, damage: 16, melee: 1.85, cooldown: 1.7, windup: 0.32, coins: 280, radius: 0.72, height: 2.6, boss: true },
};

export const ENEMY_NAMES: Record<EnemyKind, string> = {
  fox: "Fox Rusher",
  bear: "Bear Bruiser",
  thrower: "Raccoon Chucker",
  cat: "Alley Cat",
  chud: "The Chud",
  nyx: "Nyx",
};

export interface ScaledEnemy extends EnemyBase {
  kind: EnemyKind;
}

export interface Tune {
  hp: number;
  dmg: number;
  speed: number;
  coins: number;
}

export function scaleEnemy(kind: EnemyKind, wave: number, tune: Tune = { hp: 1, dmg: 1, speed: 1, coins: 1 }): ScaledEnemy {
  const b = ENEMIES[kind];
  if (b.boss) {
    const tier = Math.max(1, Math.floor(wave / 5));
    return {
      kind,
      ...b,
      hp: Math.max(1, Math.round(b.hp * (1 + (tier - 1) * 0.75) * tune.hp)),
      speed: +(b.speed * (1 + (tier - 1) * 0.06) * tune.speed).toFixed(3),
      damage: Math.max(1, Math.round(b.damage * (1 + (tier - 1) * 0.22) * tune.dmg)),
      coins: Math.max(1, Math.round(b.coins * (1 + (tier - 1) * 0.35) * tune.coins)),
    };
  }
  const w = Math.max(0, wave - 1);
  return {
    kind,
    ...b,
    hp: Math.max(1, Math.round(b.hp * (1 + w * 0.2) * tune.hp)),
    speed: +(b.speed * (1 + Math.min(0.38, w * 0.028)) * tune.speed).toFixed(3),
    damage: Math.max(1, Math.round(b.damage * (1 + w * 0.1) * tune.dmg)),
    coins: Math.max(1, Math.round(b.coins * (1 + w * 0.06) * tune.coins)),
  };
}

export function planWave(wave: number, countMul = 1): EnemyKind[] {
  const list: EnemyKind[] = [];
  const n = (count: number) => Math.max(0, Math.round(count * countMul));
  const push = (k: EnemyKind, count: number) => {
    for (let i = 0; i < count; i++) list.push(k);
  };
  if (wave % 5 === 0) {
    const tier = wave / 5;
    const boss: EnemyKind = tier >= 3 && tier % 2 === 1 ? "nyx" : "chud";
    push(boss, 1);
    push("fox", Math.max(1, n(Math.min(8, 3 + tier))));
    if (wave >= 10) push("bear", n(Math.min(4, tier)));
    if (wave >= 15) push("thrower", n(2));
    if (wave >= 20) push("cat", n(2));
    return list;
  }
  push("fox", Math.max(1, n(Math.min(12, 4 + wave))));
  if (wave >= 2) push("bear", n(Math.min(5, Math.floor(wave / 2))));
  if (wave >= 3) push("thrower", n(Math.min(5, Math.floor((wave - 1) / 2))));
  if (wave >= 4) push("cat", n(Math.min(5, Math.floor((wave - 2) / 2))));
  return list;
}

export function readDifficulty(): Difficulty {
  try {
    const raw = localStorage.getItem("furry-front-diff");
    if (raw === "easy" || raw === "normal" || raw === "hard" || raw === "nightmare") return raw;
  } catch {
    /* private mode */
  }
  return "normal";
}

export const DIFFICULTY: Record<Difficulty, { hp: number; dmg: number; speed: number; count: number; coins: number; label: string }> = {
  easy: { hp: 0.72, dmg: 0.75, speed: 0.9, count: 0.8, coins: 1.2, label: "Easy" },
  normal: { hp: 1, dmg: 1, speed: 1, count: 1, coins: 1, label: "Normal" },
  hard: { hp: 1.4, dmg: 1.28, speed: 1.08, count: 1.28, coins: 1.15, label: "Hard" },
  nightmare: { hp: 1.85, dmg: 1.55, speed: 1.16, count: 1.55, coins: 1.35, label: "Nightmare" },
};

export function threatScale(players: number): { hp: number; count: number; alive: number } {
  const n = Math.max(1, Math.min(6, Math.round(players) || 1));
  return { hp: 1 + (n - 1) * 0.14, count: 1 + (n - 1) * 0.1, alive: Math.min(10, 6 + n) };
}

export interface GunBonus {
  owned: boolean;
  rank: number;
  dmg: number;
  rpm: number;
  mag: number;
  reload: number;
}

export interface BuildState {
  maxHp: number;
  speed: number;
  regen: number;
  jump: number;
  allDmg: number;
  allRpm: number;
  allMag: number;
  allReload: number;
  guns: Record<WeaponId, GunBonus>;
  abilities: Record<AbilityId, number>;
  coop: Record<CoopId, number>;
  head: number;
  headRank: number;
}

export function createBuild(): BuildState {
  const gun = (owned: boolean): GunBonus => ({ owned, rank: owned ? 1 : 0, dmg: 0, rpm: 0, mag: 0, reload: 0 });
  return {
    maxHp: 100,
    speed: 0,
    regen: 0.4,
    jump: 0,
    allDmg: 0,
    allRpm: 0,
    allMag: 0,
    allReload: 0,
    guns: {
      sidearm: gun(true),
      smg: gun(false),
      shotgun: gun(false),
      rifle: gun(false),
    },
    abilities: { dash: 0, grenade: 0, slow: 0, shock: 0 },
    coop: { revive: 0, bleed: 0, reviveHp: 0, teamCoins: 0, aura: 0 },
    head: 0,
    headRank: 0,
  };
}

export interface GunStats {
  id: WeaponId;
  name: string;
  damage: number;
  pellets: number;
  spread: number;
  rpm: number;
  mag: number;
  reload: number;
  range: number;
  falloff: number;
  color: number;
}

export function computeGun(build: BuildState, id: WeaponId): GunStats {
  const def = WEAPONS[id];
  const g = build.guns[id];
  const rank = Math.max(g.owned ? 1 : 0, g.rank || 0);
  const rpmMul = Math.min(2.4, 1 + g.rpm + build.allRpm);
  const dmgMul = 1 + g.dmg + build.allDmg;
  const magMul = 1 + g.mag + build.allMag;
  const reloadCut = Math.min(0.62, g.reload + build.allReload);
  return {
    id,
    name: rank > 1 ? `${def.name} ★${rank}` : def.name,
    damage: def.damage * dmgMul,
    pellets: def.pellets,
    spread: def.spread,
    rpm: def.rpm * rpmMul,
    mag: Math.max(1, Math.round(def.mag * magMul)),
    reload: Math.max(0.34, def.reload * (1 - reloadCut)),
    range: def.range,
    falloff: def.falloff,
    color: def.color,
  };
}

const ABILITY_CD: Record<AbilityId, number> = { dash: 6, grenade: 10, slow: 16, shock: 13 };

export function abilityCooldown(build: BuildState, id: AbilityId): number {
  const lvl = build.abilities[id];
  if (lvl <= 0) return Infinity;
  return ABILITY_CD[id] * Math.pow(0.78, lvl - 1);
}

export function grenadeDamage(build: BuildState): number {
  return 160 * (1 + 0.28 * Math.max(0, build.abilities.grenade - 1) + build.allDmg);
}

export function grenadeRadius(build: BuildState): number {
  return 8.4 * (1 + 0.12 * Math.max(0, build.abilities.grenade - 1));
}

export function shockDamage(build: BuildState): number {
  return 130 * (1 + 0.55 * Math.max(0, build.abilities.shock - 1) + build.allDmg);
}

export function shockRadius(build: BuildState): number {
  return 8.8 * (1 + 0.18 * Math.max(0, build.abilities.shock - 1));
}

export function shockPush(build: BuildState): number {
  return 9.5 * (1 + 0.42 * Math.max(0, build.abilities.shock - 1));
}

export function headshotMul(build: BuildState): number {
  return 2.6 * (1 + Math.min(2.4, Math.max(0, build.head)));
}

export function slowDuration(build: BuildState): number {
  return 3.2 + 0.55 * Math.max(0, build.abilities.slow - 1);
}

export function moveSpeed(build: BuildState): number {
  return 6.4 * (1 + Math.min(0.85, build.speed));
}

export function jumpVelocity(_build: BuildState): number {
  return 7.5;
}

export function coopActive(players: number): boolean {
  return players >= 2;
}

export function reviveSeconds(build: BuildState, players: number, rank = build.coop.revive): number {
  if (!coopActive(players) || rank <= 0) return 3;
  return Math.max(1.45, 3 * Math.pow(0.84, rank - 1));
}

export function bleedSeconds(build: BuildState, players: number, bestRank = build.coop.bleed): number {
  if (!coopActive(players) || bestRank <= 0) return 30;
  return 30 + bestRank * 8;
}

export function reviveFraction(build: BuildState, players: number, rank = build.coop.reviveHp): number {
  if (!coopActive(players) || rank <= 0) return 0.5;
  return Math.min(0.9, 0.5 + rank * 0.12);
}

export function teamCoinMul(players: number, rank: number): number {
  if (!coopActive(players) || rank <= 0) return 1;
  return 1 + rank * 0.1;
}

export function auraDamageMul(players: number, rank: number, near: boolean): number {
  if (!near || !coopActive(players) || rank <= 0) return 1;
  return 1 + rank * 0.08;
}

export type RewardEffect =
  | { type: "hp"; amount: number }
  | { type: "speed"; amount: number }
  | { type: "regen"; amount: number }
  | { type: "jump"; amount: number }
  | { type: "dmg"; gun: WeaponId | "all"; amount: number }
  | { type: "rpm"; gun: WeaponId | "all"; amount: number }
  | { type: "mag"; gun: WeaponId | "all"; amount: number }
  | { type: "reload"; gun: WeaponId | "all"; amount: number }
  | { type: "unlock"; gun: WeaponId }
  | { type: "ability"; ability: AbilityId }
  | { type: "coop"; id: CoopId }
  | { type: "head"; amount: number };

export interface RewardTemplate {
  id: string;
  name: string;
  rarity: Rarity;
  blurb: string;
  effect: RewardEffect;
  coop?: boolean;
}

export const RARITY_COLOR: Record<Rarity, string> = {
  common: "#3d8bff",
  rare: "#c06bff",
  epic: "#ff4fa3",
  legendary: "#ffc14d",
};

export const RARITY_LABEL: Record<Rarity, string> = {
  common: "Common",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

export const REWARDS: RewardTemplate[] = [
  { id: "vitamins", name: "Gummy Vitamins", rarity: "common", blurb: "+20 max HP", effect: { type: "hp", amount: 20 } },
  { id: "soles", name: "Squeaky Soles", rarity: "common", blurb: "+6% move speed", effect: { type: "speed", amount: 0.06 } },
  { id: "juice", name: "Juice Box", rarity: "common", blurb: "+0.6 regen", effect: { type: "regen", amount: 0.6 } },
  { id: "hot-barrel", name: "Hot Barrel", rarity: "common", blurb: "+12% sidearm damage", effect: { type: "dmg", gun: "sidearm", amount: 0.12 } },
  { id: "keen-eye", name: "Keen Eye", rarity: "common", blurb: "Headshots hit harder", effect: { type: "head", amount: 0.18 } },
  { id: "quick-mag", name: "Quick Mag", rarity: "common", blurb: "+25% sidearm mag", effect: { type: "mag", gun: "sidearm", amount: 0.25 } },
  { id: "oiled-slide", name: "Oiled Slide", rarity: "common", blurb: "Sidearm reloads faster", effect: { type: "reload", gun: "sidearm", amount: 0.12 } },
  { id: "hair-trigger", name: "Hair Trigger", rarity: "common", blurb: "+10% sidearm fire rate", effect: { type: "rpm", gun: "sidearm", amount: 0.1 } },

  { id: "onesie", name: "Kevlar Onesie", rarity: "rare", blurb: "+40 max HP", effect: { type: "hp", amount: 40 } },
  { id: "unlock-smg", name: "Spray SMG", rarity: "rare", blurb: "Unlock the Spray", effect: { type: "unlock", gun: "smg" } },
  { id: "unlock-shotgun", name: "Scattergun", rarity: "rare", blurb: "Unlock the Scatter", effect: { type: "unlock", gun: "shotgun" } },
  { id: "spikes", name: "Track Spikes", rarity: "rare", blurb: "+8% move speed", effect: { type: "speed", amount: 0.08 } },
  { id: "spray-oil", name: "Spray Oil", rarity: "rare", blurb: "+12% SMG fire rate", effect: { type: "rpm", gun: "smg", amount: 0.12 } },
  { id: "scatter-shot", name: "Buck Bundle", rarity: "rare", blurb: "+34% scatter damage", effect: { type: "dmg", gun: "shotgun", amount: 0.34 } },
  { id: "skull-notch", name: "Skull Notch", rarity: "rare", blurb: "Headshots hit much harder", effect: { type: "head", amount: 0.4 } },
  { id: "bandages", name: "Field Bandages", rarity: "rare", blurb: "+0.8 regen", effect: { type: "regen", amount: 0.8 } },

  { id: "unlock-rifle", name: "Marksman Rifle", rarity: "epic", blurb: "Unlock the Marksman", effect: { type: "unlock", gun: "rifle" } },
  { id: "unlock-dash", name: "Dash Sneakers", rarity: "epic", blurb: "Unlock dash", effect: { type: "ability", ability: "dash" } },
  { id: "unlock-grenade", name: "Party Grenade", rarity: "epic", blurb: "Unlock grenades", effect: { type: "ability", ability: "grenade" } },
  { id: "unlock-slow", name: "Slow-Mo Gum", rarity: "epic", blurb: "Unlock slow-time", effect: { type: "ability", ability: "slow" } },
  { id: "powder", name: "Hot Powder", rarity: "epic", blurb: "+50% all damage", effect: { type: "dmg", gun: "all", amount: 0.5 } },
  { id: "deadeye", name: "Deadeye", rarity: "epic", blurb: "Headshots hit way harder", effect: { type: "head", amount: 0.7 } },
  { id: "mega-vitamins", name: "Mega Vitamins", rarity: "epic", blurb: "+60 max HP", effect: { type: "hp", amount: 60 } },
  { id: "quick-hands", name: "Quick Hands", rarity: "epic", blurb: "All reloads faster", effect: { type: "reload", gun: "all", amount: 0.1 } },
  { id: "drum-mag", name: "Drum Mag", rarity: "epic", blurb: "+20% all mags", effect: { type: "mag", gun: "all", amount: 0.2 } },

  { id: "unlock-shock", name: "Belly Drum", rarity: "legendary", blurb: "Unlock shockwave", effect: { type: "ability", ability: "shock" } },
  { id: "golden-meta", name: "Golden Metabolism", rarity: "legendary", blurb: "+80 HP and +8% speed", effect: { type: "hp", amount: 80 } },
  { id: "overclock", name: "Overclock", rarity: "legendary", blurb: "+18% all fire rate", effect: { type: "rpm", gun: "all", amount: 0.18 } },
  { id: "mythic", name: "Mythic Powder", rarity: "legendary", blurb: "+90% all damage", effect: { type: "dmg", gun: "all", amount: 0.9 } },
  { id: "crown-crack", name: "Crown Crack", rarity: "legendary", blurb: "Headshots hit enormously harder", effect: { type: "head", amount: 1.05 } },
  { id: "second-heart", name: "Second Heart", rarity: "legendary", blurb: "+30 HP and +1.4 regen", effect: { type: "regen", amount: 1.4 } },
  { id: "coop-medic", name: "Field Medic", rarity: "rare", blurb: "Co-op: faster revives", coop: true, effect: { type: "coop", id: "revive" } },
  { id: "coop-bleed", name: "Tourniquet", rarity: "rare", blurb: "Co-op: longer bleed-out", coop: true, effect: { type: "coop", id: "bleed" } },
  { id: "coop-breath", name: "Second Wind", rarity: "epic", blurb: "Co-op: revive with more HP", coop: true, effect: { type: "coop", id: "reviveHp" } },
  { id: "coop-tips", name: "Tip Jar", rarity: "epic", blurb: "Co-op: team coin bonus", coop: true, effect: { type: "coop", id: "teamCoins" } },
  { id: "coop-howl", name: "Pack Howl", rarity: "legendary", blurb: "Co-op: aura near teammates", coop: true, effect: { type: "coop", id: "aura" } },
];

const COOP_PRETTY: Record<CoopId, string> = {
  revive: "Field Medic",
  bleed: "Tourniquet",
  reviveHp: "Second Wind",
  teamCoins: "Tip Jar",
  aura: "Pack Howl",
};

const ABILITY_PRETTY: Record<AbilityId, string> = {
  dash: "Dash",
  grenade: "Grenade",
  slow: "Slow-Time",
  shock: "Shockwave",
};

export interface ApplyResult {
  detail: string;
  hpGain: number;
  unlock?: WeaponId;
}

function bumpGun(
  build: BuildState,
  gun: WeaponId | "all",
  key: "dmg" | "rpm" | "mag" | "reload",
  amount: number,
): void {
  if (gun === "all") {
    if (key === "dmg") build.allDmg += amount;
    if (key === "rpm") build.allRpm += amount;
    if (key === "mag") build.allMag += amount;
    if (key === "reload") build.allReload += amount;
    return;
  }
  build.guns[gun][key] += amount;
}

export function applyReward(build: BuildState, reward: RewardTemplate): ApplyResult {
  const result = applyRewardCore(build, reward);
  if (reward.id === "golden-meta") {
    build.speed += 0.08;
    result.detail += " and +8% speed";
  }
  if (reward.id === "second-heart") {
    build.maxHp += 30;
    result.hpGain += 30;
    result.detail += " and +30 HP";
  }
  return result;
}

function applyRewardCore(build: BuildState, reward: RewardTemplate): ApplyResult {
  const e = reward.effect;
  switch (e.type) {
    case "hp":
      build.maxHp += e.amount;
      return { detail: `${reward.name}: max HP +${e.amount}`, hpGain: e.amount };
    case "speed":
      build.speed += e.amount;
      return { detail: `${reward.name}: move speed +${Math.round(e.amount * 100)}%`, hpGain: 0 };
    case "regen":
      build.regen += e.amount;
      return { detail: `${reward.name}: regen +${e.amount.toFixed(1)}`, hpGain: 0 };
    case "jump":
      build.jump = 0;
      return { detail: "Jump stays the same", hpGain: 0 };
    case "dmg":
      bumpGun(build, e.gun, "dmg", e.amount);
      return { detail: `${reward.name}: damage +${Math.round(e.amount * 100)}%`, hpGain: 0 };
    case "rpm":
      bumpGun(build, e.gun, "rpm", e.amount);
      return { detail: `${reward.name}: fire rate +${Math.round(e.amount * 100)}%`, hpGain: 0 };
    case "mag":
      bumpGun(build, e.gun, "mag", e.amount);
      return { detail: `${reward.name}: magazine +${Math.round(e.amount * 100)}%`, hpGain: 0 };
    case "reload":
      bumpGun(build, e.gun, "reload", e.amount);
      return { detail: `${reward.name}: reload speed up`, hpGain: 0 };
    case "unlock": {
      const g = build.guns[e.gun];
      const name = WEAPONS[e.gun].name;
      if (!g.owned) {
        g.owned = true;
        g.rank = 1;
        return { detail: `${name} unlocked`, hpGain: 0, unlock: e.gun };
      }
      g.rank = Math.max(1, g.rank || 1) + 1;
      g.dmg += 0.16;
      g.rpm += 0.1;
      g.mag += 0.18;
      return { detail: `${name} ★${g.rank}: damage, fire rate, and magazine up`, hpGain: 0 };
    }
    case "ability": {
      const lvl = build.abilities[e.ability];
      build.abilities[e.ability] = lvl + 1;
      const label = ABILITY_PRETTY[e.ability];
      if (lvl === 0) return { detail: `${label} unlocked`, hpGain: 0 };
      return { detail: `${label} ★${lvl + 1}: stronger, shorter cooldown`, hpGain: 0 };
    }
    case "coop": {
      const rank = build.coop[e.id] || 0;
      build.coop[e.id] = rank + 1;
      const label = COOP_PRETTY[e.id];
      if (rank === 0) return { detail: `${label} unlocked`, hpGain: 0 };
      return { detail: `${label} ★${rank + 1}`, hpGain: 0 };
    }
    case "head": {
      build.head += e.amount;
      build.headRank += 1;
      const star = build.headRank > 1 ? ` ★${build.headRank}` : "";
      return { detail: `${reward.name}${star}: headshots ${headshotMul(build).toFixed(1)}x`, hpGain: 0 };
    }
  }
}

export function rewardById(id: string): RewardTemplate | undefined {
  return REWARDS.find((r) => r.id === id);
}

export interface CaseDef {
  id: string;
  name: string;
  price: number;
  tagline: string;
  odds: Record<Rarity, number>;
}

export const CASES: CaseDef[] = [
  {
    id: "driftwood",
    name: "Driftwood Crate",
    price: 100,
    tagline: "Beach junk. Mostly blues, sometimes better.",
    odds: { common: 0.7, rare: 0.22, epic: 0.07, legendary: 0.01 },
  },
  {
    id: "neon",
    name: "Neon Cache",
    price: 350,
    tagline: "Club stock. Fatter purple and pink odds.",
    odds: { common: 0.42, rare: 0.36, epic: 0.16, legendary: 0.06 },
  },
  {
    id: "golden",
    name: "Golden Belly",
    price: 800,
    tagline: "The chud's private stash. Best gold odds.",
    odds: { common: 0.22, rare: 0.34, epic: 0.28, legendary: 0.16 },
  },
];

const RARITY_ORDER: Rarity[] = ["common", "rare", "epic", "legendary"];

export function rollRarity(odds: Record<Rarity, number>, rng: () => number): Rarity {
  const x = rng();
  let acc = 0;
  for (const r of RARITY_ORDER) {
    acc += odds[r];
    if (x < acc) return r;
  }
  return "legendary";
}

export function rollReward(caseId: string, rng: () => number = Math.random, allowCoop = false): RewardTemplate {
  const crate = CASES.find((c) => c.id === caseId) ?? CASES[0];
  const rarity = rollRarity(crate.odds, rng);
  let pool = REWARDS.filter((r) => r.rarity === rarity && (allowCoop || !r.coop));
  if (!pool.length) pool = REWARDS.filter((r) => r.rarity === rarity && !r.coop);
  const i = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
  return pool[i];
}

export function rollStrip(caseId: string, win: RewardTemplate, winIndex = 36, length = 48, rng: () => number = Math.random, allowCoop = false): RewardTemplate[] {
  const strip: RewardTemplate[] = [];
  for (let i = 0; i < length; i++) strip.push(i === winIndex ? win : rollReward(caseId, rng, allowCoop));
  return strip;
}

export function oddsLine(c: CaseDef): string {
  return RARITY_ORDER.map((r) => `${RARITY_LABEL[r]} ${Math.round(c.odds[r] * 100)}%`).join("  ·  ");
}

export function describeBuild(build: BuildState): string[] {
  const lines: string[] = [];
  lines.push(`Max HP ${Math.round(build.maxHp)}`);
  if (build.speed > 0) lines.push(`Move speed +${Math.round(build.speed * 100)}%`);
  lines.push(`Regen ${build.regen.toFixed(1)} /s`);
  if (build.allDmg > 0) lines.push(`All damage +${Math.round(build.allDmg * 100)}%`);
  if (build.allRpm > 0) lines.push(`All fire rate +${Math.round(build.allRpm * 100)}%`);
  if (build.allMag > 0) lines.push(`All magazines +${Math.round(build.allMag * 100)}%`);
  if (build.allReload > 0) lines.push(`All reloads +${Math.round(build.allReload * 100)}%`);
  if (build.headRank > 0) lines.push(`Headshots ★${build.headRank} · ${headshotMul(build).toFixed(1)}x`);
  for (const id of WEAPON_ORDER) {
    const g = build.guns[id];
    if (!g.owned) continue;
    const stats = computeGun(build, id);
    const extra =
      g.dmg + g.rpm + g.mag + g.reload > 0 ? " · tuned" : "";
    lines.push(`${stats.name}: ${stats.damage.toFixed(0)} dmg, ${Math.round(stats.rpm)} rpm, mag ${stats.mag}${extra}`);
  }
  (Object.keys(build.abilities) as AbilityId[]).forEach((id) => {
    const lvl = build.abilities[id];
    if (lvl > 0) lines.push(`${ABILITY_PRETTY[id]} · level ${lvl}`);
  });
  (Object.keys(build.coop) as CoopId[]).forEach((id) => {
    const lvl = build.coop[id];
    if (lvl > 0) lines.push(`${COOP_PRETTY[id]} · co-op ★${lvl}`);
  });
  return lines;
}

