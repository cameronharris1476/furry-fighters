import assert from "node:assert/strict";
import {
  CASES,
  REWARDS,
  applyReward,
  computeGun,
  createBuild,
  planWave,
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
const before = build.guns.smg.dmg;
applyReward(build, rewardById("unlock-smg")!);
assert.ok(build.guns.smg.dmg > before);
applyReward(build, rewardById("unlock-dash")!);
assert.equal(build.abilities.dash, 1);
applyReward(build, rewardById("unlock-dash")!);
assert.equal(build.abilities.dash, 2);

const legendary = rollRarity(CASES[2].odds, () => 0.99);
assert.equal(legendary, "legendary");
const common = rollRarity(CASES[0].odds, () => 0);
assert.equal(common, "common");
const rolled = rollReward("driftwood", () => 0);
assert.equal(rolled.rarity, "common");

console.log("balance tests ok");
