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

const { buildMap, playerSeals, pushFromSeals } = await import("../src/maps.ts");
const { overlaps } = await import("../src/physics.ts");

for (const id of ["beach", "swamp", "club"] as const) {
  const map = buildMap(id, true);
  assert.ok(map.windows.length >= 8, `${id} windows ${map.windows.length}`);
  assert.ok(map.spawns.length >= 6, `${id} spawns ${map.spawns.length}`);
  for (const w of map.windows) {
    const seals = playerSeals(w);
    assert.equal(overlaps(w.x, w.z, 0.4, seals), true, `${id} opening ${w.id} is open`);
    assert.equal(overlaps(w.outX, w.outZ, 0.4, seals), true, `${id} pocket ${w.id} is open`);
    assert.equal(overlaps(w.inX, w.inZ, 0.4, seals), false, `${id} safe side ${w.id} is blocked`);
    const fromWall = pushFromSeals(w.x, w.z, map.windows);
    const fromOut = pushFromSeals(w.outX, w.outZ, map.windows);
    assert.equal(overlaps(fromWall.x, fromWall.z, 0.4, seals), false, `${id} stuck in opening ${w.id}`);
    assert.equal(overlaps(fromOut.x, fromOut.z, 0.4, seals), false, `${id} stuck in pocket ${w.id}`);
    const inward = Math.hypot(w.inX - w.x, w.inZ - w.z) || 1;
    const pushed = ((fromWall.x - w.x) * (w.inX - w.x) + (fromWall.z - w.z) * (w.inZ - w.z)) / inward;
    assert.ok(pushed > 0.2, `${id} pushed the wrong way ${w.id} ${JSON.stringify(fromWall)}`);
  }
}

console.log("seal tests ok");
