import * as THREE from "three";
import { ENEMY_NAMES, scaleEnemy, type EnemyKind, type Tune } from "./balance";
import { forActors, moveCircle, VAULT_FEET, type Collider } from "./physics";
import { playClip, takeEnemyModel, type SkinnedEnemy } from "./models";

const geo = {
  sphere: new THREE.SphereGeometry(1, 14, 10),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 0.82, 1, 10),
  cone: new THREE.ConeGeometry(1, 1, 8),
  plane: new THREE.PlaneGeometry(1, 1),
  shadow: new THREE.CircleGeometry(1, 12),
};
geo.shadow.rotateX(-Math.PI / 2);

const matCache = new Map<number, THREE.MeshStandardMaterial>();
function shared(hex: number, emissive = 0): THREE.MeshStandardMaterial {
  const key = hex + emissive * 17;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: hex,
      roughness: emissive ? 0.35 : 0.68,
      metalness: 0.04,
      emissive,
      emissiveIntensity: emissive ? 0.85 : 0,
    });
    matCache.set(key, m);
  }
  return m;
}

const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
const barBgMat = new THREE.MeshBasicMaterial({ color: 0x140c12 });

export interface Hurtbox {
  x: number;
  y: number;
  z: number;
  r: number;
  head: boolean;
}

export interface Enemy {
  kind: EnemyKind;
  name: string;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
  height: number;
  speed: number;
  damage: number;
  melee: number;
  cooldown: number;
  windup: number;
  coins: number;
  boss: boolean;
  state: string;
  timer: number;
  attackCd: number;
  specialCd: number;
  specialCd2: number;
  hitFlash: number;
  alive: boolean;
  remove: boolean;
  deadTimer: number;
  didHit: boolean;
  chargeHit: boolean;
  leapT: number;
  leapDur: number;
  leapSX: number;
  leapSZ: number;
  leapEX: number;
  leapEZ: number;
  anim: number;
  stuckT: number;
  sidestep: number;
  path: { x: number; z: number }[];
  pathI: number;
  pathCd: number;
  gateId: number;
  nid: number;
  netPuppet: boolean;
  outX: number;
  outZ: number;
  inX: number;
  inZ: number;
  group: THREE.Group;
  bar: THREE.Group;
  barFg: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  barMat: THREE.MeshBasicMaterial;
  parts: {
    legL: THREE.Group;
    legR: THREE.Group;
    armL: THREE.Group;
    armR: THREE.Group;
    head?: THREE.Object3D;
    tail?: THREE.Object3D;
    body?: THREE.Object3D;
    belly?: THREE.Object3D;
  };
  owned: THREE.Material[];
  skinned?: SkinnedEnemy;
  clip?: string;
  headFrac?: number;
  limp?: boolean;
  knockX?: number;
  knockY?: number;
  knockZ?: number;
  pool?: THREE.Mesh;
}

export interface SimWorld {
  playerX: number;
  playerY: number;
  playerZ: number;
  time: number;
  colliders: Collider[];
  gapColliders: Collider[];
  damagePlayer: (amount: number, kx: number, kz: number) => void;
  slowPlayer: (seconds: number) => void;
  throwProjectile: (x: number, y: number, z: number, damage: number) => void;
  bossShock: (x: number, z: number, damage: number) => void;
  findPath: (x: number, z: number, tx: number, tz: number) => { x: number; z: number }[];
  gateBoards: (id: number) => number;
  ripBoard: (id: number) => void;
  gateBusy: (id: number, self: Enemy) => boolean;
}

function mesh(
  parent: THREE.Object3D,
  g: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.Mesh {
  const m = new THREE.Mesh(g, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

function limb(parent: THREE.Object3D, color: number, x: number, y: number, len: number, rad: number): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  mesh(pivot, geo.sphere, shared(color), 0, 0, 0, rad * 1.15, rad * 1.05, rad * 1.15);
  mesh(pivot, geo.cyl, shared(color), 0, -len * 0.48, 0, rad, len * 0.92, rad);
  mesh(pivot, geo.sphere, shared(color), 0, -len, 0.02, rad * 1.25, rad * 0.7, rad * 1.45);
  parent.add(pivot);
  return pivot;
}

interface Look {
  body: number;
  belly: number;
  limb: number;
  snout: number;
  nose: number;
  eye: number;
  pupil: number;
  ear: "point" | "round";
  earScale: number;
  bulk: number;
  tall: number;
  tail: number;
  mask?: number;
  emissiveEye?: number;
}

function humanoid(look: Look): { group: THREE.Group; parts: Enemy["parts"]; bodyMat: THREE.MeshStandardMaterial; height: number } {
  const group = new THREE.Group();
  const b = look.bulk;
  const h = look.tall;
  const bodyMat = new THREE.MeshStandardMaterial({ color: look.body, roughness: 0.62, metalness: 0.03 });
  const body = mesh(group, geo.sphere, bodyMat, 0, 0.92 * h, 0, 0.34 * b, 0.32 * h, 0.4 * b);
  mesh(group, geo.sphere, shared(look.belly), 0, 0.86 * h, 0.16 * b, 0.2 * b, 0.16 * h, 0.12 * b);
  const head = new THREE.Group();
  head.position.set(0, 1.28 * h, 0.02);
  group.add(head);
  mesh(head, geo.sphere, shared(look.body), 0, 0, 0, 0.24 * b, 0.22 * h, 0.24 * b);
  mesh(head, geo.sphere, shared(look.snout), 0, -0.02, 0.18, 0.1 * b, 0.08 * h, 0.14 * b);
  mesh(head, geo.sphere, shared(look.nose), 0, -0.02, 0.3, 0.04, 0.035, 0.04);
  mesh(head, geo.box, shared(0x241418), 0, -0.08, 0.28, 0.1, 0.025, 0.03);
  if (look.mask !== undefined) mesh(head, geo.sphere, shared(look.mask), 0, 0.02, 0.1, 0.22 * b, 0.08, 0.08);
  const eyeMat = look.emissiveEye ? shared(look.eye, look.emissiveEye) : shared(look.eye);
  for (const s of [-1, 1]) {
    const eye = mesh(head, geo.sphere, eyeMat, s * 0.1 * b, 0.05, 0.2, 0.08, 0.09, 0.06);
    mesh(eye, geo.sphere, shared(look.pupil), 0, 0, 0.55, 0.45, 0.45, 0.4);
    if (look.ear === "point") {
      mesh(head, geo.cone, shared(look.body), s * 0.12 * b, 0.2 * h, 0, look.earScale, look.earScale * 2.2, look.earScale);
    } else {
      mesh(head, geo.sphere, shared(look.body), s * 0.16 * b, 0.16, 0, look.earScale * 1.3, look.earScale * 1.3, look.earScale);
    }
  }
  const legL = limb(group, look.limb, -0.14 * b, 0.62 * h, 0.42 * h, 0.09 * b);
  const legR = limb(group, look.limb, 0.14 * b, 0.62 * h, 0.42 * h, 0.09 * b);
  const armL = limb(group, look.limb, -0.36 * b, 1.05 * h, 0.4 * h, 0.08 * b);
  const armR = limb(group, look.limb, 0.36 * b, 1.05 * h, 0.4 * h, 0.08 * b);
  let tail: THREE.Group | undefined;
  if (look.tail > 0) {
    tail = new THREE.Group();
    tail.position.set(0, 0.82 * h, -0.28 * b);
    tail.rotation.x = 0.9;
    mesh(tail, geo.cyl, shared(look.body), 0, look.tail * 0.45, 0, 0.07 * b, look.tail, 0.07 * b);
    if (look.mask !== undefined) {
      mesh(tail, geo.sphere, shared(look.mask), 0, look.tail * 0.7, 0, 0.09, 0.09, 0.09);
    }
    group.add(tail);
  }
  body.name = "body";
  body.userData.restY = body.position.y;
  return { group, parts: { legL, legR, armL, armR, head, tail, body }, bodyMat, height: 1.5 * h };
}

function makeChud(): { group: THREE.Group; parts: Enemy["parts"]; bodyMat: THREE.MeshStandardMaterial; height: number } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf2a27c, roughness: 0.7, metalness: 0.02 });
  const belly = mesh(group, geo.sphere, bodyMat, 0, 1.15, 0.08, 1.15, 0.72, 0.95);
  mesh(group, geo.sphere, shared(0xffd8c2), 0, 1.1, 0.72, 0.55, 0.42, 0.28);
  mesh(group, geo.box, shared(0xf7f4ef), 0, 1.28, 0.55, 1.35, 0.42, 0.55);
  const head = new THREE.Group();
  head.position.set(0, 2.15, 0.12);
  group.add(head);
  mesh(head, geo.sphere, shared(0xf2a27c), 0, 0, 0, 0.38, 0.34, 0.36);
  mesh(head, geo.sphere, shared(0xf6c2a8), 0, -0.22, 0.08, 0.28, 0.16, 0.22);
  mesh(head, geo.sphere, shared(0xd3223a), 0, 0.28, 0, 0.4, 0.16, 0.4);
  mesh(head, geo.box, shared(0xd3223a), 0, 0.18, 0.28, 0.46, 0.06, 0.28);
  for (const s of [-1, 1]) {
    mesh(head, geo.sphere, shared(0xfff6e8), s * 0.14, 0.04, 0.26, 0.07, 0.08, 0.05);
    mesh(head, geo.sphere, shared(0x241418), s * 0.14, 0.04, 0.32, 0.035, 0.04, 0.03);
    mesh(head, geo.sphere, shared(0xf2a27c), s * 0.22, 0.28, 0, 0.1, 0.1, 0.08);
    mesh(head, geo.sphere, shared(0xff8fab), s * 0.2, -0.02, 0.22, 0.06, 0.04, 0.04);
  }
  const legL = limb(group, 0xd98968, -0.42, 0.58, 0.48, 0.18);
  const legR = limb(group, 0xd98968, 0.42, 0.58, 0.48, 0.18);
  const armL = limb(group, 0xf2a27c, -1.05, 1.35, 0.55, 0.16);
  const armR = limb(group, 0xf2a27c, 1.05, 1.35, 0.55, 0.16);
  return { group, parts: { legL, legR, armL, armR, belly, head }, bodyMat, height: 3.05 };
}

function makeNyx(): { group: THREE.Group; parts: Enemy["parts"]; bodyMat: THREE.MeshStandardMaterial; height: number } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x221824, roughness: 0.45, metalness: 0.08 });
  mesh(group, geo.sphere, bodyMat, 0, 1.35, 0, 0.42, 0.72, 0.36);
  const head = new THREE.Group();
  head.position.set(0, 2.15, 0);
  group.add(head);
  mesh(head, geo.sphere, shared(0x221824), 0, 0, 0, 0.28, 0.26, 0.26);
  mesh(head, geo.sphere, shared(0xff4fd8, 0xff4fd8), -0.1, 0.04, 0.18, 0.06, 0.08, 0.04);
  mesh(head, geo.sphere, shared(0xff4fd8, 0xff4fd8), 0.1, 0.04, 0.18, 0.06, 0.08, 0.04);
  mesh(head, geo.cone, shared(0x2a2030), -0.16, 0.28, 0, 0.12, 0.42, 0.08);
  mesh(head, geo.cone, shared(0x2a2030), 0.16, 0.28, 0, 0.12, 0.42, 0.08);
  mesh(head, geo.cone, shared(0xff4fd8), -0.16, 0.22, 0.02, 0.05, 0.2, 0.04);
  mesh(head, geo.cone, shared(0xff4fd8), 0.16, 0.22, 0.02, 0.05, 0.2, 0.04);
  const collar = mesh(group, geo.cyl, shared(0xff4fd8, 0xff4fd8), 0, 1.82, 0, 0.18, 0.08, 0.18);
  collar.scale.y = 0.08;
  const legL = limb(group, 0x1a121c, -0.16, 0.78, 0.7, 0.08);
  const legR = limb(group, 0x1a121c, 0.16, 0.78, 0.7, 0.08);
  const armL = limb(group, 0x221824, -0.4, 1.55, 0.62, 0.07);
  const armR = limb(group, 0x221824, 0.4, 1.55, 0.62, 0.07);
  const tail = new THREE.Group();
  tail.position.set(0, 1.15, -0.28);
  tail.rotation.x = 1.1;
  mesh(tail, geo.cyl, shared(0x221824), 0, 0.55, 0, 0.05, 0.9, 0.05);
  group.add(tail);
  return { group, parts: { legL, legR, armL, armR, head, tail }, bodyMat, height: 2.6 };
}

function buildMesh(kind: EnemyKind): { group: THREE.Group; parts: Enemy["parts"]; bodyMat: THREE.MeshStandardMaterial; height: number } {
  if (kind === "chud") return makeChud();
  if (kind === "nyx") return makeNyx();
  const looks: Record<"fox" | "bear" | "thrower" | "cat", Look> = {
    fox: { body: 0xf27d22, belly: 0xffe6cf, limb: 0xc45512, snout: 0xffe6cf, nose: 0x2b1d18, eye: 0xfff6e8, pupil: 0x1a120c, ear: "point", earScale: 0.08, bulk: 1, tall: 1, tail: 0.55 },
    bear: { body: 0x8d5a34, belly: 0xf0d2b0, limb: 0x6e4428, snout: 0xf0d2b0, nose: 0x2a1c14, eye: 0xfff6e8, pupil: 0x1a120c, ear: "round", earScale: 0.09, bulk: 1.38, tall: 1.16, tail: 0.12 },
    thrower: { body: 0x8b909c, belly: 0xd5d8e0, limb: 0x5c616c, snout: 0xd5d8e0, nose: 0x1c1c22, eye: 0xfff6e8, pupil: 0x111111, ear: "point", earScale: 0.06, bulk: 1.02, tall: 1.02, tail: 0.5, mask: 0x2a2d34 },
    cat: { body: 0x5c5368, belly: 0xf4f1f6, limb: 0x3a3344, snout: 0xf4f1f6, nose: 0xff8fab, eye: 0xffe14a, pupil: 0x1a1208, ear: "point", earScale: 0.09, bulk: 0.9, tall: 1.05, tail: 0.7, emissiveEye: 0xffe14a },
  };
  return humanoid(looks[kind]);
}

export function createEnemy(kind: EnemyKind, wave: number, x: number, z: number, tune?: Tune): Enemy {
  const stats = scaleEnemy(kind, wave, tune);
  const built = buildMesh(kind);
  const { group, parts, bodyMat } = built;
  const skinned = takeEnemyModel(kind, built.height);
  if (skinned) {
    for (const child of [...group.children]) group.remove(child);
    group.add(skinned.object);
  }
  const shadow = new THREE.Mesh(geo.shadow, shadowMat);
  shadow.position.y = 0.03;
  shadow.scale.setScalar(stats.radius * 1.35);
  group.add(shadow);
  if (kind === "thrower") {
    mesh(parts.armR, geo.sphere, shared(0xc47a3a), 0, -0.42, 0.08, 0.12, 0.12, 0.12);
  }

  const bar = new THREE.Group();
  const bg = new THREE.Mesh(geo.plane, barBgMat);
  bg.scale.set(0.86, 0.1, 1);
  const barMat = new THREE.MeshBasicMaterial({ color: 0x7dff6a });
  const barFg = new THREE.Mesh(geo.plane, barMat);
  barFg.scale.set(0.78, 0.06, 1);
  barFg.position.z = 0.01;
  bar.add(bg, barFg);

  group.position.set(x, 0, z);
  return {
    kind,
    name: ENEMY_NAMES[kind],
    hp: stats.hp,
    maxHp: stats.hp,
    x,
    y: 0,
    z,
    yaw: 0,
    radius: stats.radius,
    height: stats.height,
    speed: stats.speed,
    damage: stats.damage,
    melee: stats.melee,
    cooldown: stats.cooldown,
    windup: stats.windup,
    coins: stats.coins,
    boss: stats.boss,
    state: "spawn",
    timer: 0.35,
    attackCd: 0.2 + Math.random() * 0.4,
    specialCd: 1 + Math.random(),
    specialCd2: 1.4 + Math.random(),
    hitFlash: 0,
    alive: true,
    remove: false,
    deadTimer: 0,
    didHit: false,
    chargeHit: false,
    leapT: 0,
    leapDur: 0.58,
    leapSX: x,
    leapSZ: z,
    leapEX: x,
    leapEZ: z,
    anim: Math.random() * 6,
    stuckT: 0,
    sidestep: Math.random() > 0.5 ? 1 : -1,
    path: [],
    pathI: 0,
    pathCd: 0,
    gateId: -1,
    nid: 0,
    netPuppet: false,
    outX: x,
    outZ: z,
    inX: x,
    inZ: z,
    group,
    bar,
    barFg,
    bodyMat,
    barMat,
    parts,
    owned: [bodyMat, barMat],
    skinned: skinned ?? undefined,
    headFrac: skinned?.object.userData.headFrac as number | undefined,
  };
}

/** World position of the enemy's head bone, or the gameplay head when the rig has none. */
export function enemyHeadWorld(e: Enemy, out = new THREE.Vector3()): THREE.Vector3 {
  const bone = e.skinned?.object.getObjectByName("mixamorigHead") ?? e.parts.head ?? null;
  if (bone) {
    bone.updateWorldMatrix(true, false);
    bone.getWorldPosition(out);
    if (out.y > 0.2) return out;
  }
  const yaw = e.yaw;
  out.set(e.x + Math.sin(yaw) * 0.1, e.y + e.height * (e.headFrac ?? 0.86), e.z + Math.cos(yaw) * 0.1);
  return out;
}

export function hurtboxes(e: Enemy): Hurtbox[] {
  const yaw = e.yaw;
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  return [
    { x: e.x, y: e.y + e.height * 0.5, z: e.z, r: e.radius * 0.95, head: false },
    { x: e.x + fx * 0.12, y: e.y + e.height * (e.headFrac ?? 0.84), z: e.z + fz * 0.12, r: Math.max(0.18, e.radius * 0.42), head: true },
  ];
}

export function syncEnemy(e: Enemy, camera: THREE.Camera): void {
  e.group.position.set(e.x, e.y, e.z);
  e.group.rotation.order = "YXZ";
  e.group.rotation.y = e.yaw;
  e.group.rotation.z = 0;
  e.group.rotation.x = e.state === "dead" && !e.limp ? Math.min(1.35, e.deadTimer * 2.1) : 0;
  e.bar.visible = e.alive;
  e.bar.position.set(e.x, e.y + e.height + 0.32, e.z);
  e.bar.quaternion.copy(camera.quaternion);
  if (e.netPuppet && !e.alive) {
    const k = Math.max(0.05, 1 - e.deadTimer * 1.7);
    e.group.scale.setScalar(k);
  } else if (e.netPuppet && (e.state === "chase" || e.state === "breach" || e.state === "enter")) {
    const s = Math.sin(performance.now() / 140);
    e.parts.legL.rotation.x = s * 0.7;
    e.parts.legR.rotation.x = -s * 0.7;
    e.parts.armL.rotation.x = -s * 0.5;
    e.parts.armR.rotation.x = s * 0.5;
  }
  if (e.netPuppet && e.hitFlash > 0.4) {
    if (e.parts.body) e.parts.body.rotation.x = 0.28;
    if (e.parts.head) e.parts.head.rotation.x = 0.6;
  }
  const ratio = THREE.MathUtils.clamp(e.hp / e.maxHp, 0, 1);
  const w = 0.78 * ratio;
  e.barFg.scale.x = Math.max(0.001, w);
  e.barFg.position.x = -0.39 + w / 2;
  const hue = ratio * 0.33;
  e.barMat.color.setHSL(hue, 0.85, 0.48);
  const flash = e.alive && e.hitFlash > 0;
  const wind = e.state === "windup" || e.state === "pound" || e.state === "chargeWindup" || e.state === "screech";
  const paint = (mat: THREE.MeshStandardMaterial) => {
    if (mat.userData.baseEm === undefined) {
      mat.userData.baseEm = mat.emissive.getHex();
      mat.userData.baseEmI = mat.emissiveIntensity;
    }
    if (flash) {
      mat.emissive.setHex(0xffd0c4);
      mat.emissiveIntensity = Math.min(0.45, e.hitFlash);
    } else if (wind && e.alive) {
      mat.emissive.setHex(0xff4a1a);
      mat.emissiveIntensity = 0.35;
    } else {
      mat.emissive.setHex(mat.userData.baseEm as number);
      mat.emissiveIntensity = (mat.userData.baseEmI as number) || 0;
    }
  };
  if (e.skinned) {
    e.skinned.object.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || mesh.userData.eye) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) paint(mat as THREE.MeshStandardMaterial);
      }
    });
  } else paint(e.bodyMat);
}

function face(e: Enemy, x: number, z: number): void {
  e.yaw = Math.atan2(x - e.x, z - e.z);
}

function distTo(e: Enemy, x: number, z: number): number {
  return Math.hypot(x - e.x, z - e.z);
}

function steer(e: Enemy, dirx: number, dirz: number, speed: number, dt: number, colliders: Collider[], sidestep = true): void {
  const len = Math.hypot(dirx, dirz) || 1;
  dirx /= len;
  dirz /= len;
  if (sidestep && e.stuckT > 0.35) {
    const sx = -dirz * e.sidestep;
    const sz = dirx * e.sidestep;
    dirx = dirx * 0.2 + sx;
    dirz = dirz * 0.2 + sz;
  }
  const step = speed * dt;
  const next = moveCircle(e.x, e.z, e.radius * 0.92, dirx * step, dirz * step, forActors(colliders), VAULT_FEET);
  const moved = Math.hypot(next.x - e.x, next.z - e.z);
  if (moved < step * 0.2) {
    e.stuckT += dt;
    if (e.stuckT > 0.8) e.sidestep *= -1;
  } else {
    e.stuckT = 0;
    e.x = next.x;
    e.z = next.z;
  }
}

function driveSkinned(e: Enemy, dt: number, moving: boolean): boolean {
  if (!e.skinned) return false;
  let key = "Idle";
  if (!e.alive || e.state === "dead") key = "Death";
  else if (e.hitFlash > 0.55) key = "Hit";
  else if (e.state === "windup" || e.state === "tearing" || e.state === "pound" || e.state === "screech") key = "Attack";
  else if (e.state === "charge" || e.state === "leap") key = "Gallop";
  else if (moving) key = "Walk";
  const live = e.skinned.actions[key];
  const stalled = e.clip === key && !!live && !live.isRunning() && e.alive && e.state !== "dead";
  if (e.clip !== key || stalled) {
    playClip(e.skinned.actions, key, key === "Death" || key === "Hit");
    e.clip = key;
  }
  return true;
}

function animateLimbs(e: Enemy, dt: number, moving: boolean): void {
  if (driveSkinned(e, dt, moving)) return;
  const tearing = e.state === "tearing";
  const rate = tearing ? 14 : moving ? 8 + e.speed * 1.3 : 2.2;
  e.anim += dt * rate;
  const amp = moving ? (e.kind === "fox" || e.kind === "cat" ? 0.95 : 0.72) : 0.06;
  const s = Math.sin(e.anim);
  const step = Math.sin(e.anim);
  if (e.state === "windup" || e.state === "pound" || e.state === "screech") {
    const rise = e.state === "pound" ? 1 - THREE.MathUtils.clamp(e.timer / 0.9, 0, 1) : 1;
    e.parts.armL.rotation.x = -1.5 * rise;
    e.parts.armR.rotation.x = -1.5 * rise;
    e.parts.legL.rotation.x = 0.25;
    e.parts.legR.rotation.x = -0.15;
  } else if (tearing) {
    e.parts.armL.rotation.x = -0.5 + Math.sin(e.anim) * 0.85;
    e.parts.armR.rotation.x = -0.3 + Math.sin(e.anim + 1.2) * 0.85;
    e.parts.legL.rotation.x = 0.15;
    e.parts.legR.rotation.x = -0.1;
  } else if (e.state === "charge") {
    e.parts.armL.rotation.x = 0.9;
    e.parts.armR.rotation.x = 0.9;
    e.parts.legL.rotation.x = step * 1.15;
    e.parts.legR.rotation.x = -step * 1.15;
  } else {
    e.parts.legL.rotation.x = step * amp;
    e.parts.legR.rotation.x = -step * amp;
    e.parts.armL.rotation.x = -step * amp * 0.9;
    e.parts.armR.rotation.x = step * amp * 0.9;
  }
  if (e.parts.body) {
    const rest = (e.parts.body.userData.restY as number) ?? e.parts.body.position.y;
    e.parts.body.userData.restY = rest;
    const bob = moving ? Math.abs(Math.sin(e.anim)) * 0.05 : 0;
    e.parts.body.position.y = rest + bob;
    e.parts.body.rotation.x = e.hitFlash > 0.4 ? 0.25 : 0;
  }
  if (e.parts.head) {
    e.parts.head.rotation.x = e.hitFlash > 0.4 ? 0.55 : tearing ? 0.2 : -step * (moving ? 0.08 : 0.02);
    e.parts.head.rotation.z = Math.sin(e.anim * 0.5) * (moving ? 0.06 : 0.02);
  }
  if (e.parts.tail) {
    e.parts.tail.rotation.y = Math.sin(e.anim * 0.75) * (moving ? 0.55 : 0.15);
  }
  if (e.parts.belly && e.kind === "chud") {
    const wind = e.state === "pound" ? 1 - THREE.MathUtils.clamp(e.timer / 0.9, 0, 1) : 0;
    e.parts.belly.scale.set(1.15 * (1 + wind * 0.16), 0.72 * (1 - wind * 0.38), 0.95 * (1 + wind * 0.12));
    if (e.state === "pound" && e.timer < 0.16) e.y = 0.22;
    else if (e.state !== "leap" && e.state !== "spawn" && e.state !== "dead") e.y = 0;
  }
}

function follow(e: Enemy, tx: number, tz: number, speed: number, dt: number, w: SimWorld): void {
  e.pathCd -= dt;
  if (e.pathCd <= 0 || e.pathI >= e.path.length) {
    e.path = w.findPath(e.x, e.z, tx, tz);
    e.pathI = 0;
    e.pathCd = 0.55;
  }
  const wp = e.path[e.pathI];
  if (!wp) {
    steer(e, tx - e.x, tz - e.z, speed, dt, forActors(w.colliders));
    return;
  }
  if (Math.hypot(wp.x - e.x, wp.z - e.z) < 0.5) {
    e.pathI += 1;
    return;
  }
  steer(e, wp.x - e.x, wp.z - e.z, speed, dt, forActors(w.colliders));
  if (e.stuckT > 0.45) e.pathCd = 0;
}

function crossGate(e: Enemy, dt: number, w: SimWorld, goalX: number, goalZ: number): void {
  const ax = e.inX - e.outX;
  const az = e.inZ - e.outZ;
  const span = Math.hypot(ax, az) || 1;
  const ux = ax / span;
  const uz = az / span;
  const px = -uz;
  const pz = ux;
  const relx = e.x - e.outX;
  const relz = e.z - e.outZ;
  const lat = relx * px + relz * pz;
  const cols = forActors(w.gapColliders);
  if (Math.abs(lat) > 0.28) {
    steer(e, -px * lat, -pz * lat, e.speed, dt, cols, false);
    return;
  }
  steer(e, goalX - e.x, goalZ - e.z, e.speed, dt, cols, false);
}

function updateGate(e: Enemy, dt: number, w: SimWorld): void {
  const boards = w.gateBoards(e.gateId);
  face(e, e.inX, e.inZ);
  if (e.state === "breach") {
    const d = Math.hypot(e.outX - e.x, e.outZ - e.z);
    if (d > 0.55) crossGate(e, dt, w, e.outX, e.outZ);
    else if (boards <= 0) {
      e.state = "enter";
      e.pathCd = 0;
    } else if (!w.gateBusy(e.gateId, e)) {
      e.state = "tearing";
      e.timer = e.boss ? 0.45 : 1.05;
    }
    animateLimbs(e, dt, d > 0.55);
    return;
  }
  if (e.state === "tearing") {
    e.timer -= dt;
    if (e.timer <= 0) {
      if (e.boss) {
        while (w.gateBoards(e.gateId) > 0) w.ripBoard(e.gateId);
      } else {
        w.ripBoard(e.gateId);
      }
      if (w.gateBoards(e.gateId) <= 0) {
        e.state = "enter";
        e.pathCd = 0;
      } else {
        e.timer = e.boss ? 0.35 : 1.05;
      }
    }
    animateLimbs(e, dt, false);
    return;
  }
  const d = Math.hypot(e.inX - e.x, e.inZ - e.z);
  const span = Math.hypot(e.inX - e.outX, e.inZ - e.outZ) || 1;
  const along = ((e.x - e.outX) * (e.inX - e.outX) + (e.z - e.outZ) * (e.inZ - e.outZ)) / span;
  if (d > 0.7 && along < span * 0.82) crossGate(e, dt, w, e.inX, e.inZ);
  else if (d > 0.7) follow(e, e.inX, e.inZ, e.speed, dt, w);
  else {
    e.state = "chase";
    e.gateId = -1;
    e.pathCd = 0;
  }
  animateLimbs(e, dt, true);
}

function separatePlayer(e: Enemy, w: SimWorld): void {
  const dx = e.x - w.playerX;
  const dz = e.z - w.playerZ;
  const d = Math.hypot(dx, dz) || 0.0001;
  const min = e.radius + 0.55;
  if (d < min && e.state !== "leap") {
    e.x = w.playerX + (dx / d) * min;
    e.z = w.playerZ + (dz / d) * min;
  }
}

export function updateEnemy(e: Enemy, dt: number, w: SimWorld): void {
  if (e.state === "dead") {
    e.hitFlash = 0;
    e.deadTimer += dt;
    if (e.limp || driveSkinned(e, dt, false)) {
      if (e.deadTimer > (e.skinned ? 12 : 1.05)) e.remove = true;
      return;
    }
    const k = Math.max(0.01, 1 - e.deadTimer * 1.7);
    e.group.scale.setScalar(k * (1 + Math.sin(e.deadTimer * 28) * 0.08));
    e.y += dt * 1.6;
    e.yaw += dt * 9;
    e.parts.armL.rotation.x = -2.2;
    e.parts.armR.rotation.x = -1.4;
    e.parts.legL.rotation.x = 1.1;
    e.parts.legR.rotation.x = -0.8;
    if (e.deadTimer > 0.55) e.remove = true;
    return;
  }
  if (!e.alive) return;
  e.hitFlash = Math.max(0, e.hitFlash - dt * 4);
  e.attackCd = Math.max(0, e.attackCd - dt);
  e.specialCd = Math.max(0, e.specialCd - dt);
  e.specialCd2 = Math.max(0, e.specialCd2 - dt);

  if (e.state === "spawn") {
    e.timer -= dt;
    e.y = Math.max(0, e.timer / 0.35) * 1.4;
    e.group.scale.setScalar(THREE.MathUtils.clamp(1 - e.timer, 0.2, 1));
    if (e.timer <= 0) {
      e.y = 0;
      e.state = e.gateId >= 0 ? "breach" : "chase";
      e.group.scale.setScalar(1);
    }
    return;
  }
  if (e.gateId >= 0 && (e.state === "breach" || e.state === "tearing" || e.state === "enter")) {
    updateGate(e, dt, w);
    return;
  }

  const px = w.playerX;
  const pz = w.playerZ;
  const dist = distTo(e, px, pz);
  face(e, px, pz);
  let moving = false;

  if (e.state === "leap") {
    e.leapT += dt;
    const t = Math.min(1, e.leapT / e.leapDur);
    e.x = e.leapSX + (e.leapEX - e.leapSX) * t;
    e.z = e.leapSZ + (e.leapEZ - e.leapSZ) * t;
    e.y = Math.sin(Math.PI * t) * (e.kind === "nyx" ? 2.8 : 2.05);
    if (t >= 1) {
      e.y = 0;
      if (distTo(e, px, pz) < e.radius + 0.85) w.damagePlayer(e.damage, Math.sin(e.yaw) * 7, Math.cos(e.yaw) * 7);
      e.state = "recover";
      e.timer = 0.32;
      e.attackCd = e.cooldown;
    }
    animateLimbs(e, dt, true);
    return;
  }

  if (e.state === "recover") {
    e.timer -= dt;
    if (e.timer <= 0) e.state = "chase";
    animateLimbs(e, dt, false);
    return;
  }

  if (e.kind === "chud") {
    updateChud(e, dt, w, dist, px, pz);
    return;
  }
  if (e.kind === "nyx") {
    updateNyx(e, dt, w, dist, px, pz);
    return;
  }

  if (e.state === "windup") {
    e.timer -= dt;
    moving = true;
    steer(e, px - e.x, pz - e.z, e.speed * (e.kind === "bear" ? 0.15 : 0.35), dt, w.colliders);
    if (e.timer <= 0) {
      const d2 = distTo(e, px, pz);
      if (e.kind === "thrower") {
        w.throwProjectile(e.x, e.height * 0.7, e.z, e.damage);
      } else if (d2 < e.melee + 0.55) {
        w.damagePlayer(e.damage, Math.sin(e.yaw) * 4, Math.cos(e.yaw) * 4);
      }
      e.state = "recover";
      e.timer = e.kind === "bear" ? 0.45 : 0.22;
      e.attackCd = e.cooldown;
    }
    animateLimbs(e, dt, moving);
    separatePlayer(e, w);
    return;
  }

  let dirx = px - e.x;
  let dirz = pz - e.z;
  if (e.kind === "thrower") {
    if (dist < 6.2) {
      dirx = -dirx;
      dirz = -dirz;
    } else if (dist < 12.5) {
      const sign = Math.sin(w.time * 0.8 + e.anim) > 0 ? 1 : -1;
      const fx = px - e.x;
      const fz = pz - e.z;
      const fl = Math.hypot(fx, fz) || 1;
      dirx = (-fz / fl) * sign;
      dirz = (fx / fl) * sign;
    }
    if (e.attackCd <= 0 && dist > 4 && dist < 16) {
      e.state = "windup";
      e.timer = e.windup;
      animateLimbs(e, dt, true);
      return;
    }
  } else if (e.kind === "cat" && e.attackCd <= 0 && dist > 2.4 && dist < 11) {
    e.state = "leap";
    e.leapT = 0;
    e.leapDur = 0.56;
    e.leapSX = e.x;
    e.leapSZ = e.z;
    e.leapEX = px;
    e.leapEZ = pz;
    return;
  } else if (e.attackCd <= 0 && dist < e.melee + 0.15) {
    e.state = "windup";
    e.timer = e.windup;
    animateLimbs(e, dt, false);
    return;
  }

  moving = true;
  if (e.kind === "thrower" && dist < 12.5) steer(e, dirx, dirz, e.speed, dt, w.colliders);
  else follow(e, px, pz, e.speed, dt, w);
  separatePlayer(e, w);
  animateLimbs(e, dt, moving);
}

function updateChud(e: Enemy, dt: number, w: SimWorld, dist: number, px: number, pz: number): void {
  if (e.state === "pound") {
    e.timer -= dt;
    if (e.timer <= 0) {
      w.bossShock(e.x, e.z, Math.round(e.damage * 1.25));
      e.state = "recover";
      e.timer = 0.7;
      e.specialCd = e.cooldown;
    }
    animateLimbs(e, dt, false);
    return;
  }
  if (e.state === "chargeWindup") {
    e.timer -= dt;
    if (e.timer <= 0) {
      e.state = "charge";
      e.timer = 1.05;
      e.chargeHit = false;
    }
    animateLimbs(e, dt, false);
    return;
  }
  if (e.state === "charge") {
    e.timer -= dt;
    const beforeX = e.x;
    const beforeZ = e.z;
    steer(e, Math.sin(e.yaw), Math.cos(e.yaw), 11.5, dt, w.colliders);
    const moved = Math.hypot(e.x - beforeX, e.z - beforeZ);
    if (!e.chargeHit && distTo(e, px, pz) < e.radius + 0.7) {
      e.chargeHit = true;
      w.damagePlayer(Math.round(e.damage * 1.45), Math.sin(e.yaw) * 10, Math.cos(e.yaw) * 10);
    }
    if (e.timer <= 0 || moved < 11.5 * dt * 0.25) {
      e.state = "recover";
      e.timer = 0.65;
      e.specialCd2 = e.cooldown * 1.35;
    }
    animateLimbs(e, dt, true);
    return;
  }
  if (e.state === "windup") {
    e.timer -= dt;
    if (e.timer <= 0) {
      if (dist < e.melee + 0.4) w.damagePlayer(e.damage, Math.sin(e.yaw) * 6, Math.cos(e.yaw) * 6);
      e.state = "recover";
      e.timer = 0.4;
      e.attackCd = e.cooldown * 0.8;
    }
    animateLimbs(e, dt, false);
    return;
  }
  if (e.specialCd <= 0 && dist < 8.5) {
    e.state = "pound";
    e.timer = 0.92;
    return;
  }
  if (e.specialCd2 <= 0 && dist > 5.5 && dist < 18) {
    e.state = "chargeWindup";
    e.timer = 0.55;
    face(e, px, pz);
    return;
  }
  if (e.attackCd <= 0 && dist < e.melee) {
    e.state = "windup";
    e.timer = 0.45;
    return;
  }
  follow(e, px, pz, e.speed, dt, w);
  separatePlayer(e, w);
  animateLimbs(e, dt, true);
}

function updateNyx(e: Enemy, dt: number, w: SimWorld, dist: number, px: number, pz: number): void {
  if (e.state === "screech") {
    e.timer -= dt;
    if (e.timer <= 0) {
      if (dist < 11) w.slowPlayer(2.3);
      e.state = "recover";
      e.timer = 0.35;
      e.specialCd = e.cooldown * 1.6;
    }
    animateLimbs(e, dt, false);
    return;
  }
  if (e.state === "windup") {
    e.timer -= dt;
    if (e.timer <= 0) {
      if (dist < e.melee + 0.45) w.damagePlayer(e.damage, Math.sin(e.yaw) * 5, Math.cos(e.yaw) * 5);
      e.state = "recover";
      e.timer = 0.22;
      e.attackCd = 0.7;
    }
    animateLimbs(e, dt, false);
    return;
  }
  if (e.specialCd <= 0 && dist < 10) {
    e.state = "screech";
    e.timer = 0.62;
    return;
  }
  if (e.specialCd2 <= 0 && dist > 2.2 && dist < 12) {
    e.state = "leap";
    e.leapT = 0;
    e.leapDur = 0.48;
    e.leapSX = e.x;
    e.leapSZ = e.z;
    e.leapEX = px;
    e.leapEZ = pz;
    e.specialCd2 = 1.5;
    return;
  }
  if (e.attackCd <= 0 && dist < e.melee) {
    e.state = "windup";
    e.timer = 0.22;
    return;
  }
  follow(e, px, pz, e.speed, dt, w);
  separatePlayer(e, w);
  animateLimbs(e, dt, true);
}

export function disposeEnemy(e: Enemy): void {
  e.group.removeFromParent();
  e.bar.removeFromParent();
  e.owned.forEach((m) => m.dispose());
}
