import { overlaps, VAULT_FEET, type Collider } from "./physics";

export interface NavGrid {
  originX: number;
  originZ: number;
  cell: number;
  cols: number;
  rows: number;
  blocked: Uint8Array;
}

export interface NavPoint {
  x: number;
  z: number;
}

export function buildNav(
  colliders: Collider[],
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  cell = 0.9,
  radius = 0.48,
): NavGrid {
  const cols = Math.max(2, Math.ceil((maxX - minX) / cell));
  const rows = Math.max(2, Math.ceil((maxZ - minZ) / cell));
  const blocked = new Uint8Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = minX + (c + 0.5) * cell;
      const z = minZ + (r + 0.5) * cell;
      if (overlaps(x, z, radius, colliders, VAULT_FEET)) blocked[r * cols + c] = 1;
    }
  }
  return { originX: minX, originZ: minZ, cell, cols, rows, blocked };
}

function toCell(grid: NavGrid, x: number, z: number): { c: number; r: number } {
  return {
    c: Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.originX) / grid.cell))),
    r: Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.originZ) / grid.cell))),
  };
}

function nearestOpen(grid: NavGrid, c: number, r: number): { c: number; r: number } {
  if (!grid.blocked[r * grid.cols + c]) return { c, r };
  for (let rad = 1; rad < 8; rad++) {
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const cc = c + dx;
        const rr = r + dz;
        if (cc < 0 || rr < 0 || cc >= grid.cols || rr >= grid.rows) continue;
        if (!grid.blocked[rr * grid.cols + cc]) return { c: cc, r: rr };
      }
    }
  }
  return { c, r };
}

function center(grid: NavGrid, c: number, r: number): NavPoint {
  return { x: grid.originX + (c + 0.5) * grid.cell, z: grid.originZ + (r + 0.5) * grid.cell };
}

export function findPath(grid: NavGrid, sx: number, sz: number, tx: number, tz: number): NavPoint[] {
  const start = nearestOpen(grid, toCell(grid, sx, sz).c, toCell(grid, sx, sz).r);
  const goal = nearestOpen(grid, toCell(grid, tx, tz).c, toCell(grid, tx, tz).r);
  const cols = grid.cols;
  const key = (c: number, r: number) => r * cols + c;
  const sk = key(start.c, start.r);
  const gk = key(goal.c, goal.r);
  if (sk === gk) return [center(grid, goal.c, goal.r)];

  const open: number[] = [sk];
  const gScore = new Float32Array(grid.blocked.length);
  const fScore = new Float32Array(grid.blocked.length);
  const came = new Int32Array(grid.blocked.length);
  gScore.fill(Infinity);
  fScore.fill(Infinity);
  came.fill(-1);
  gScore[sk] = 0;
  const heuristic = (c: number, r: number) => Math.hypot(c - goal.c, r - goal.r);
  fScore[sk] = heuristic(start.c, start.r);
  const inOpen = new Uint8Array(grid.blocked.length);
  inOpen[sk] = 1;

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  while (open.length) {
    let bestI = 0;
    let bestF = fScore[open[0]];
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < bestF) {
        bestF = fScore[open[i]];
        bestI = i;
      }
    }
    const current = open[bestI];
    open.splice(bestI, 1);
    inOpen[current] = 0;
    if (current === gk) break;
    const cr = Math.floor(current / cols);
    const cc = current - cr * cols;
    for (const [dx, dz] of dirs) {
      const nc = cc + dx;
      const nr = cr + dz;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= grid.rows) continue;
      const nk = key(nc, nr);
      if (grid.blocked[nk]) continue;
      if (dx !== 0 && dz !== 0) {
        if (grid.blocked[key(cc + dx, cr)] || grid.blocked[key(cc, cr + dz)]) continue;
      }
      const step = dx !== 0 && dz !== 0 ? 1.414 : 1;
      const tentative = gScore[current] + step;
      if (tentative < gScore[nk]) {
        came[nk] = current;
        gScore[nk] = tentative;
        fScore[nk] = tentative + heuristic(nc, nr);
        if (!inOpen[nk]) {
          open.push(nk);
          inOpen[nk] = 1;
        }
      }
    }
  }

  if (came[gk] < 0 && sk !== gk) {
    let best = sk;
    let bestH = Infinity;
    for (let i = 0; i < gScore.length; i++) {
      if (!Number.isFinite(gScore[i])) continue;
      const r = Math.floor(i / cols);
      const c = i - r * cols;
      const h = heuristic(c, r);
      if (h < bestH) {
        bestH = h;
        best = i;
      }
    }
    const cells: { c: number; r: number }[] = [];
    let cur = best;
    cells.push({ c: cur - Math.floor(cur / cols) * cols, r: Math.floor(cur / cols) });
    let guard = 0;
    while (cur !== sk && came[cur] >= 0 && guard++ < 4000) {
      cur = came[cur];
      cells.push({ c: cur - Math.floor(cur / cols) * cols, r: Math.floor(cur / cols) });
    }
    cells.reverse();
    const end = cells[cells.length - 1];
    return end ? [center(grid, end.c, end.r)] : [{ x: tx, z: tz }];
  }
  const cells: { c: number; r: number }[] = [];
  let cur = gk;
  cells.push({ c: goal.c, r: goal.r });
  let guard = 0;
  while (cur !== sk && came[cur] >= 0 && guard++ < 4000) {
    cur = came[cur];
    cells.push({ c: cur - Math.floor(cur / cols) * cols, r: Math.floor(cur / cols) });
  }
  cells.reverse();
  const points = cells.map((p) => center(grid, p.c, p.r));
  const simple: NavPoint[] = [];
  for (const p of points) {
    const prev = simple[simple.length - 2];
    const last = simple[simple.length - 1];
    if (prev && last) {
      const c1 = Math.abs(last.x - prev.x) < 0.01 || Math.abs(last.z - prev.z) < 0.01;
      const c2 = Math.abs(p.x - last.x) < 0.01 === Math.abs(last.x - prev.x) < 0.01 && Math.abs(p.z - last.z) < 0.01 === Math.abs(last.z - prev.z) < 0.01;
      if (c1 && c2) {
        simple[simple.length - 1] = p;
        continue;
      }
    }
    simple.push(p);
  }
  return simple.length ? simple : [{ x: tx, z: tz }];
}
