import assert from "node:assert/strict";

const canvas = {
  width: 64,
  height: 64,
  getContext() {
    return new Proxy(
      { measureText: () => ({ width: 8 }) },
      { get: (target, key) => (key in target ? target[key as keyof typeof target] : () => undefined) },
    );
  },
};
Object.assign(globalThis, { document: { createElement: () => canvas } });

const { buildMap } = await import("../src/maps.ts");
const { nextGateIndex } = await import("../src/gates.ts");

for (const id of ["beach", "swamp", "club"] as const) {
  const map = buildMap(id, true);
  const n = map.windows.length;
  assert.equal(n, 8, `${id} windows`);
  for (const total of [8, 20, 24]) {
    const counts = Array.from({ length: n }, () => 0);
    let cursor = 0;
    const order: number[] = [];
    for (let i = 0; i < total; i++) {
      const pick = nextGateIndex(counts, cursor);
      counts[pick.index] += 1;
      cursor = pick.nextCursor;
      order.push(pick.index);
    }
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    assert.ok(max - min <= 1, `${id} wave of ${total} bunched ${counts.join(",")}`);
    assert.equal(new Set(order.slice(0, n)).size, n, `${id} first pass skipped a window ${order.slice(0, n).join(",")}`);
  }
}

console.log("gate distribution ok");
