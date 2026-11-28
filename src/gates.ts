export function nextGateIndex(counts: number[], cursor: number): { index: number; nextCursor: number } {
  const n = counts.length;
  if (!n) return { index: 0, nextCursor: 0 };
  const start = ((cursor % n) + n) % n;
  let bestI = start;
  let bestN = Infinity;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    if (counts[i] < bestN) {
      bestN = counts[i];
      bestI = i;
    }
  }
  return { index: bestI, nextCursor: bestI + 1 };
}
