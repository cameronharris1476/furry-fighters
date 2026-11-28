import assert from "node:assert/strict";

const canvas = {
  width: 256,
  height: 256,
  getContext() {
    return new Proxy(
      { fillStyle: "", font: "", textAlign: "", globalAlpha: 1, measureText: () => ({ width: 12 }) },
      { get: (target, key) => (key in target ? target[key as keyof typeof target] : () => undefined) },
    );
  },
};
Object.assign(globalThis, { document: { createElement: () => canvas } });

const { buildMap, playerSeals } = await import("../src/maps.ts");
const { buildNav, findPath } = await import("../src/nav.ts");
const { createEnemy, updateEnemy } = await import("../src/actors.ts");
const { forActors, overlaps } = await import("../src/physics.ts");

for (const id of ["beach", "swamp", "club"] as const) {
  const map = buildMap(id, true);
  assert.equal(map.windows.length, 8, `${id} windows`);
  const bounds = map.bounds;
  for (const w of map.windows) {
    const ix = w.inX - w.x;
    const iz = w.inZ - w.z;
    const ilen = Math.hypot(ix, iz) || 1;
    const nx = ix / ilen;
    const nz = iz / ilen;
    const past = (x: number, z: number) => (x - w.x) * nx + (z - w.z) * nz;
    const boards = { n: w.maxBoards };
    const half = w.width / 2;
    const blocker =
      w.axis === "x"
        ? { type: "aabb" as const, minX: w.x - half, maxX: w.x + half, minY: 0, maxY: 2.4, minZ: w.z - 0.42, maxZ: w.z + 0.42 }
        : { type: "aabb" as const, minX: w.x - 0.42, maxX: w.x + 0.42, minY: 0, maxY: 2.4, minZ: w.z - half, maxZ: w.z + half };
    const seals = map.windows.flatMap(playerSeals);
    assert.ok(seals.every((s) => s.playerOnly), `${id} seal ${w.id} is not player-only`);
    assert.equal(forActors(seals).length, 0, `${id} actor filter kept a seal`);
    const enemy = createEnemy("fox", 1, w.outX, w.outZ);
    enemy.gateId = w.id;
    enemy.outX = w.outX;
    enemy.outZ = w.outZ;
    enemy.inX = w.inX;
    enemy.inZ = w.inZ;
    enemy.state = "breach";
    enemy.timer = 0;
    const world = {
      playerX: w.inX + nx * 8,
      playerY: 0,
      playerZ: w.inZ + nz * 8,
      time: 0,
      get colliders() {
        return boards.n > 0 ? [...map.colliders, blocker, ...seals] : [...map.colliders, ...seals];
      },
      gapColliders: map.colliders,
      damagePlayer() {},
      slowPlayer() {},
      throwProjectile() {},
      bossShock() {},
      findPath(x: number, z: number, tx: number, tz: number) {
        const cols = boards.n > 0 ? [...map.colliders, blocker] : map.colliders;
        return findPath(buildNav(cols, bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, 0.9, 0.46), x, z, tx, tz);
      },
      gateBoards: () => boards.n,
      ripBoard: () => {
        boards.n = Math.max(0, boards.n - 1);
      },
      gateBusy: () => false,
    };
    let entered = false;
    for (let step = 0; step < 900 && !entered; step++) {
      world.time += 0.05;
      updateEnemy(enemy, 0.05, world);
      entered = past(enemy.x, enemy.z) > 1.05 && !overlaps(enemy.x, enemy.z, enemy.radius * 0.7, seals);
    }
    assert.equal(boards.n, 0, `${id} window ${w.id} did not tear the boards`);
    assert.equal(entered, true, `${id} window ${w.id} never reached the interior (past ${past(enemy.x, enemy.z).toFixed(2)}, state ${enemy.state})`);

    const crowdBoards = { n: w.maxBoards };
    const px = -nz;
    const pz = nx;
    const crowd = [0, 1, -1].map((slot) => {
      const mob = createEnemy(slot === 0 ? "bear" : "fox", 2, w.outX + px * slot * 0.7, w.outZ + pz * slot * 0.7);
      mob.gateId = w.id;
      mob.outX = w.outX;
      mob.outZ = w.outZ;
      mob.inX = w.inX;
      mob.inZ = w.inZ;
      mob.state = "breach";
      mob.timer = 0;
      return mob;
    });
    const crowdWorld = {
      playerX: w.inX + nx * 8,
      playerY: 0,
      playerZ: w.inZ + nz * 8,
      time: 0,
      get colliders() {
        return crowdBoards.n > 0 ? [...map.colliders, blocker, ...seals] : [...map.colliders, ...seals];
      },
      gapColliders: [...map.colliders, ...seals],
      damagePlayer() {},
      slowPlayer() {},
      throwProjectile() {},
      bossShock() {},
      findPath(x: number, z: number, tx: number, tz: number) {
        const cols = forActors(crowdBoards.n > 0 ? [...map.colliders, blocker] : map.colliders);
        return findPath(buildNav(cols, bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, 0.9, 0.46), x, z, tx, tz);
      },
      gateBoards: () => crowdBoards.n,
      ripBoard: () => {
        crowdBoards.n = Math.max(0, crowdBoards.n - 1);
      },
      gateBusy: () => false,
    };
    const still = crowd.map(() => 0);
    for (let step = 0; step < 700; step++) {
      crowdWorld.time += 0.05;
      for (let i = 0; i < crowd.length; i++) {
        const before = past(crowd[i].x, crowd[i].z);
        const px0 = crowd[i].x;
        const pz0 = crowd[i].z;
        updateEnemy(crowd[i], 0.05, crowdWorld);
        const moved = Math.hypot(crowd[i].x - px0, crowd[i].z - pz0);
        if (crowdBoards.n === 0 && before < 0.45 && moved < 0.02) still[i] += 0.05;
        else still[i] = 0;
      }
    }
    crowd.forEach((mob, i) => {
      assert.ok(past(mob.x, mob.z) > 1, `${id} crowd window ${w.id} slot ${i} stuck at ${past(mob.x, mob.z).toFixed(2)} ${mob.state}`);
      assert.ok(still[i] < 2, `${id} crowd window ${w.id} slot ${i} sat still for ${still[i].toFixed(1)}s`);
    });
  }
}

console.log("window entry ok");
