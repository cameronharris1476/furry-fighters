import assert from "node:assert/strict";
import {
  CASES,
  REWARDS,
  abilityCooldown,
  applyReward,
  computeGun,
  createBuild,
  grenadeDamage,
  grenadeRadius,
  headshotMul,
  shockDamage,
  shockPush,
  shockRadius,
  jumpVelocity,
  planWave,
  reviveSeconds,
  rewardById,
  rollRarity,
  rollReward,
  scaleEnemy,
} from "./balance.ts";

for (const crate of CASES) {
  const sum = crate.odds.common + crate.odds.rare + crate.odds.epic + crate.odds.legendary;
  assert.ok(Math.abs(sum - 1) < 1e-9, crate.id);
  assert.ok(crate.price > 0);
}

for (const rarity of ["common", "rare", "epic", "legendary"] as const) {
  assert.ok(REWARDS.some((r) => r.rarity === rarity), rarity);
}

const wave1 = planWave(1);
assert.ok(wave1.length >= 4);
assert.ok(wave1.every((k) => k === "fox"));
assert.ok(planWave(2).includes("bear"));
assert.ok(!planWave(2).includes("thrower"));
assert.ok(planWave(3).includes("thrower"));
assert.ok(planWave(4).includes("cat"));
assert.equal(planWave(5).filter((k) => k === "chud").length, 1);
assert.ok(!planWave(5).includes("nyx"));
assert.equal(planWave(10).filter((k) => k === "chud").length, 1);
assert.equal(planWave(15).filter((k) => k === "nyx").length, 1);

const fox1 = scaleEnemy("fox", 1);
const fox8 = scaleEnemy("fox", 8);
assert.ok(fox8.hp > fox1.hp);
assert.ok(fox8.speed > fox1.speed);
assert.ok(fox8.damage > fox1.damage);
assert.ok(fox8.coins >= fox1.coins);
const chud5 = scaleEnemy("chud", 5);
const chud10 = scaleEnemy("chud", 10);
assert.ok(chud10.hp > chud5.hp);

const build = createBuild();
const base = computeGun(build, "sidearm");
assert.equal(base.damage, 22);
assert.equal(base.mag, 12);
applyReward(build, rewardById("hot-barrel")!);
const hotter = computeGun(build, "sidearm");
assert.ok(hotter.damage > base.damage);
assert.equal(build.maxHp, 100);

applyReward(build, rewardById("vitamins")!);
assert.equal(build.maxHp, 120);
applyReward(build, rewardById("unlock-smg")!);
assert.equal(build.guns.smg.owned, true);
assert.equal(build.guns.smg.rank, 1);
const before = computeGun(build, "smg");
applyReward(build, rewardById("unlock-smg")!);
const ranked = computeGun(build, "smg");
assert.equal(build.guns.smg.rank, 2);
assert.ok(ranked.damage > before.damage);
assert.ok(ranked.rpm > before.rpm);
assert.ok(ranked.mag > before.mag);
assert.equal(ranked.name, "Spray ★2");
applyReward(build, rewardById("unlock-dash")!);
assert.equal(build.abilities.dash, 1);
const dash1 = abilityCooldown(build, "dash");
applyReward(build, rewardById("unlock-dash")!);
assert.equal(build.abilities.dash, 2);
assert.ok(abilityCooldown(build, "dash") < dash1);

const scatter = computeGun(createBuild(), "shotgun");
assert.equal(scatter.pellets, 12);
assert.equal(scatter.damage, 16);
assert.ok(scatter.spread < 5);
const nade = createBuild();
nade.abilities.grenade = 1;
assert.ok(grenadeDamage(nade) >= 160);
assert.ok(grenadeRadius(nade) >= 8);
nade.abilities.grenade = 2;
assert.ok(grenadeDamage(nade) > 160);
assert.ok(grenadeRadius(nade) > 8.4);
assert.ok(!REWARDS.some((r) => r.effect.type === "jump" || r.id === "springs" || r.id === "bunnies"));
const springy = createBuild();
springy.jump = 3;
assert.equal(jumpVelocity(springy), 7.5);
for (let i = 0; i < 40; i++) {
  const rolledSolo = rollReward("neon", () => i / 40, false);
  assert.equal(rolledSolo.coop, undefined);
}
const coopRoll = rollReward("golden", () => 0.99, true);
assert.equal(coopRoll.coop, true);
const medic = createBuild();
applyReward(medic, rewardById("coop-medic")!);
applyReward(medic, rewardById("coop-medic")!);
assert.equal(medic.coop.revive, 2);
assert.equal(reviveSeconds(medic, 1), 3);
assert.ok(reviveSeconds(medic, 2) < 3);

const heads = createBuild();
assert.ok(headshotMul(heads) >= 2.5);
applyReward(heads, rewardById("keen-eye")!);
const oneHead = headshotMul(heads);
applyReward(heads, rewardById("keen-eye")!);
assert.equal(heads.headRank, 2);
assert.ok(headshotMul(heads) > oneHead);
const commonGun = computeGun(createBuild(), "sidearm");
const epicBuild = createBuild();
applyReward(epicBuild, rewardById("powder")!);
const legendBuild = createBuild();
applyReward(legendBuild, rewardById("mythic")!);
assert.ok(computeGun(epicBuild, "sidearm").damage > commonGun.damage * 1.3);
assert.ok(computeGun(legendBuild, "sidearm").damage > computeGun(epicBuild, "sidearm").damage * 1.15);
const shock = createBuild();
shock.abilities.shock = 1;
assert.ok(shockDamage(shock) >= 120);
assert.ok(shockRadius(shock) >= 8);
assert.ok(shockPush(shock) >= 8);
shock.abilities.shock = 2;
assert.ok(shockDamage(shock) > 180);
assert.ok(shockPush(shock) > shockPush({ ...shock, abilities: { ...shock.abilities, shock: 1 } }));

const legendary = rollRarity(CASES[2].odds, () => 0.99);
assert.equal(legendary, "legendary");
const common = rollRarity(CASES[0].odds, () => 0);
assert.equal(common, "common");
const rolled = rollReward("driftwood", () => 0);
assert.equal(rolled.rarity, "common");

console.log("balance tests ok");
