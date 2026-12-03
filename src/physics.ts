export type Collider =
  | { type: "aabb"; minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; playerOnly?: boolean }
  | { type: "circle"; x: number; z: number; r: number; minY: number; maxY: number; playerOnly?: boolean };

export function forActors(colliders: Collider[]): Collider[] {
  return colliders.filter((c) => !c.playerOnly);
}

function hitsXZ(c: Collider, x: number, z: number, rad: number): boolean {
  if (c.type === "circle") {
    const dx = x - c.x;
    const dz = z - c.z;
    const rr = rad + c.r;
    return dx * dx + dz * dz < rr * rr;
  }
  const cx = Math.max(c.minX, Math.min(x, c.maxX));
  const cz = Math.max(c.minZ, Math.min(z, c.maxZ));
  const dx = x - cx;
  const dz = z - cz;
  return dx * dx + dz * dz < rad * rad;
}

/** Enemies step over rails and fence lines at or below this. Taller walls still block them. */
export const VAULT_FEET = 0.95;

/** Feet above a collider's top clear it, so a jump can pass a low crate. Omit feet to block every column. */
export function overlaps(x: number, z: number, rad: number, colliders: Collider[], feet?: number): boolean {
  for (const c of colliders) {
    if (feet != null && c.maxY <= feet + 0.06) continue;
    if (hitsXZ(c, x, z, rad)) return true;
  }
  return false;
}

/** Highest surface the feet can land on. Ignores tops that are still above the body. */
export function standHeight(x: number, z: number, rad: number, colliders: Collider[], feet: number): number {
  let floor = 0;
  const probe = Math.max(0.12, rad * 0.42);
  for (const c of colliders) {
    if (c.maxY <= 0.02 || c.maxY > feet + 0.28) continue;
    if (!hitsXZ(c, x, z, probe)) continue;
    if (c.maxY > floor) floor = c.maxY;
  }
  return floor;
}

export function moveCircle(
  x: number,
  z: number,
  rad: number,
  dx: number,
  dz: number,
  colliders: Collider[],
  feet?: number,
): { x: number; z: number } {
  let nx = x + dx;
  if (overlaps(nx, z, rad, colliders, feet)) nx = x;
  let nz = z + dz;
  if (overlaps(nx, nz, rad, colliders, feet)) nz = z;
  return { x: nx, z: nz };
}

export function rayAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
): number | null {
  let tmin = 0;
  let tmax = 1e9;
  const slab = (o: number, d: number, min: number, max: number): boolean => {
    if (Math.abs(d) < 1e-8) return o >= min && o <= max;
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    if (t1 > t2) {
      const s = t1;
      t1 = t2;
      t2 = s;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    return tmin <= tmax;
  };
  if (!slab(ox, dx, minX, maxX)) return null;
  if (!slab(oy, dy, minY, maxY)) return null;
  if (!slab(oz, dz, minZ, maxZ)) return null;
  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : null;
}

export function rayCircleColumn(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cz: number,
  r: number,
  minY: number,
  maxY: number,
): number | null {
  const fx = ox - cx;
  const fz = oz - cz;
  const a = dx * dx + dz * dz;
  if (a < 1e-8) return null;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  if (t < 0) return null;
  const y = oy + dy * t;
  if (y < minY || y > maxY) return null;
  return t;
}

export function firstWall(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  colliders: Collider[],
  maxT: number,
): number {
  let best = maxT;
  for (const c of colliders) {
    const t =
      c.type === "aabb"
        ? rayAABB(ox, oy, oz, dx, dy, dz, c.minX, c.maxX, c.minY, c.maxY, c.minZ, c.maxZ)
        : rayCircleColumn(ox, oy, oz, dx, dy, dz, c.x, c.z, c.r, c.minY, c.maxY);
    if (t !== null && t > 0.05 && t < best) best = t;
  }
  return best;
}

export function raySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  r: number,
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const fz = oz - cz;
  const b = fx * dx + fy * dy + fz * dz;
  const c = fx * fx + fy * fy + fz * fz - r * r;
  const h = b * b - c;
  if (h < 0) return null;
  const t = -b - Math.sqrt(h);
  return t > 0 ? t : null;
}
