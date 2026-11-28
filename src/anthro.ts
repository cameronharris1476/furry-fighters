import * as THREE from "three";
import { surfaceNets } from "isosurface";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { EnemyKind } from "./balance";
import type { SkinnedEnemy } from "./models";

type Kind = EnemyKind | "human";
type RGB = [number, number, number];

interface Capsule {
  a: [number, number, number];
  b: [number, number, number];
  r: number;
  color: RGB;
  name: string;
}

interface Joint {
  name: string;
  parent: string | null;
  pos: [number, number, number];
}

interface Spec {
  bulk: number;
  hipY: number;
  chestY: number;
  headY: number;
  snout: number;
  ear: number;
  tail: number;
  belly: number;
  kneeBack: number;
  fur: RGB;
  bellyC: RGB;
  chestC: RGB;
  dark: RGB;
  accent: RGB;
}

const hex = (n: number): RGB => [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];

const SPECS: Record<Kind, Spec> = {
  fox: { bulk: 0.92, hipY: 0.92, chestY: 1.28, headY: 1.58, snout: 0.22, ear: 0.2, tail: 1, belly: 0.04, kneeBack: 1, fur: hex(0xf27d22), bellyC: hex(0xffe6cf), chestC: hex(0xfff3e4), dark: hex(0xc45512), accent: hex(0xfff6ea) },
  bear: { bulk: 1.35, hipY: 0.9, chestY: 1.32, headY: 1.58, snout: 0.1, ear: 0.1, tail: 0.25, belly: 0.1, kneeBack: 0.7, fur: hex(0x8d5a34), bellyC: hex(0xf0d2b0), chestC: hex(0xc4956a), dark: hex(0x5c3a22), accent: hex(0xf0d2b0) },
  thrower: { bulk: 0.95, hipY: 0.9, chestY: 1.26, headY: 1.55, snout: 0.14, ear: 0.12, tail: 1.05, belly: 0.05, kneeBack: 0.9, fur: hex(0x9aa0aa), bellyC: hex(0xf4f6f8), chestC: hex(0xd5d8e0), dark: hex(0x2a2d34), accent: hex(0xf7f7f8) },
  cat: { bulk: 0.84, hipY: 0.94, chestY: 1.28, headY: 1.58, snout: 0.1, ear: 0.22, tail: 1.15, belly: 0.03, kneeBack: 1, fur: hex(0x6a5c78), bellyC: hex(0xf4f1f6), chestC: hex(0x8a7a96), dark: hex(0x3a3344), accent: hex(0xff8fab) },
  chud: { bulk: 1.2, hipY: 0.7, chestY: 1.2, headY: 1.52, snout: 0.12, ear: 0.14, tail: 0.45, belly: 0.28, kneeBack: 0.45, fur: hex(0xe7b48a), bellyC: hex(0xf6d2b0), chestC: hex(0xf0c49a), dark: hex(0xc48464), accent: hex(0xffe0c4) },
  nyx: { bulk: 1.05, hipY: 0.98, chestY: 1.36, headY: 1.68, snout: 0.2, ear: 0.24, tail: 1.1, belly: 0.14, kneeBack: 1.05, fur: hex(0x2a2438), bellyC: hex(0x3a3450), chestC: hex(0x4a4068), dark: hex(0x161222), accent: hex(0xb388ff) },
  human: { bulk: 1, hipY: 0.96, chestY: 1.32, headY: 1.62, snout: 0, ear: 0.02, tail: 0, belly: 0.12, kneeBack: -0.7, fur: hex(0xc4452d), bellyC: hex(0xe0a070), chestC: hex(0xc4452d), dark: hex(0x2c4c7a), accent: hex(0xe0a070) },
};

function capsule(px: number, py: number, pz: number, part: Capsule): number {
  const abx = part.b[0] - part.a[0];
  const aby = part.b[1] - part.a[1];
  const abz = part.b[2] - part.a[2];
  const apx = px - part.a[0];
  const apy = py - part.a[1];
  const apz = pz - part.a[2];
  const ab2 = abx * abx + aby * aby + abz * abz || 1e-8;
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / ab2));
  const dx = px - (part.a[0] + abx * t);
  const dy = py - (part.a[1] + aby * t);
  const dz = pz - (part.a[2] + abz * t);
  return Math.hypot(dx, dy, dz) - part.r;
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function partsFor(kind: Kind, colors?: { shirt: number; pants: number; skin: number; hat: number }): { parts: Capsule[]; joints: Joint[] } {
  const s = { ...SPECS[kind] };
  if (kind === "human" && colors) {
    s.fur = hex(colors.shirt);
    s.chestC = hex(colors.shirt);
    s.dark = hex(colors.pants);
    s.bellyC = hex(colors.skin);
    s.accent = hex(colors.hat);
  }
  const b = s.bulk;
  const hip: [number, number, number] = [0, s.hipY, 0];
  const chest: [number, number, number] = [0, s.chestY, 0.02];
  const head: [number, number, number] = [0, s.headY, 0.02];
  const side = 0.12 * b;
  const knee = (sign: number): [number, number, number] => [sign * side, s.hipY * 0.48, -0.1 * s.kneeBack];
  const ankle = (sign: number): [number, number, number] => [sign * side, 0.08, 0.06];
  const toe = (sign: number): [number, number, number] => [sign * side, 0.02, 0.18];
  const shoulder = (sign: number): [number, number, number] => [sign * 0.2 * b, s.chestY + 0.04, 0];
  const elbow = (sign: number): [number, number, number] => [sign * 0.28 * b, s.chestY - 0.28, 0.04];
  const hand = (sign: number): [number, number, number] => [sign * 0.3 * b, s.chestY - 0.58, 0.1];
  const snout: [number, number, number] = [0, s.headY - 0.02, 0.08 + s.snout];
  const tail1: [number, number, number] = [0, s.hipY + 0.02, -0.12];
  const tail2: [number, number, number] = [0, s.hipY + 0.18, -0.28 * s.tail];
  const tail3: [number, number, number] = [0, s.hipY + 0.34, -0.48 * s.tail];
  const rLeg = 0.07 * b;
  const rArm = 0.055 * b;
  const parts: Capsule[] = [
    { a: hip, b: chest, r: 0.16 * b + s.belly * 0.15, color: s.fur, name: "torso" },
    { a: [0, (s.hipY + s.chestY) / 2, 0.06 + s.belly * 0.6], b: [0, s.hipY + 0.02, 0.08 + s.belly * 0.6], r: 0.1 * b + s.belly, color: s.fur, name: "belly" },
    { a: chest, b: [0, s.headY - 0.08, 0.02], r: 0.07 * b, color: s.chestC, name: "neck" },
    { a: head, b: head, r: 0.15 * b, color: s.fur, name: "head" },
    { a: [0, s.headY - 0.04, 0.08], b: snout, r: 0.055 * b + s.snout * 0.08, color: s.bellyC, name: "snout" },
    { a: [-0.06 * b, s.headY + 0.08, 0], b: [-0.1 * b, s.headY + 0.08 + s.ear, -0.02], r: 0.035 * b, color: s.fur, name: "ear" },
    { a: [0.06 * b, s.headY + 0.08, 0], b: [0.1 * b, s.headY + 0.08 + s.ear, -0.02], r: 0.035 * b, color: s.fur, name: "ear" },
  ];
  if (s.snout < 0.02) parts.splice(4, 1);
  for (const sign of [-1, 1] as const) {
    parts.push(
      { a: [sign * side, s.hipY, 0], b: knee(sign), r: rLeg, color: kind === "human" ? s.dark : s.fur, name: "leg" },
      { a: knee(sign), b: ankle(sign), r: rLeg * 0.85, color: kind === "human" ? s.dark : s.fur, name: "leg" },
      { a: ankle(sign), b: toe(sign), r: rLeg * 0.7, color: s.dark, name: "foot" },
      { a: shoulder(sign), b: elbow(sign), r: rArm, color: kind === "human" ? s.fur : s.fur, name: "arm" },
      { a: elbow(sign), b: hand(sign), r: rArm * 0.85, color: kind === "human" ? s.bellyC : s.fur, name: "arm" },
    );
  }
  if (s.tail > 0.05) {
    parts.push(
      { a: tail1, b: tail2, r: 0.06 * b * (kind === "fox" || kind === "nyx" ? 1.3 : 0.8), color: s.fur, name: "tail" },
      { a: tail2, b: tail3, r: 0.045 * b, color: kind === "fox" || kind === "nyx" ? s.accent : s.dark, name: "tailTip" },
    );
    if (kind === "thrower") {
      parts.push(
        { a: tail2, b: [(tail2[0] + tail3[0]) / 2, (tail2[1] + tail3[1]) / 2, (tail2[2] + tail3[2]) / 2], r: 0.05, color: s.accent, name: "ring" },
      );
    }
  }
  const joints: Joint[] = [
    { name: "Hips", parent: null, pos: hip },
    { name: "Spine", parent: "Hips", pos: [0, (s.hipY + s.chestY) * 0.5, 0.01] },
    { name: "Chest", parent: "Spine", pos: chest },
    { name: "Neck", parent: "Chest", pos: [0, s.headY - 0.1, 0.02] },
    { name: "Head", parent: "Neck", pos: head },
    { name: "UpperLegL", parent: "Hips", pos: [side, s.hipY, 0] },
    { name: "LowerLegL", parent: "UpperLegL", pos: knee(1) },
    { name: "FootL", parent: "LowerLegL", pos: ankle(1) },
    { name: "UpperLegR", parent: "Hips", pos: [-side, s.hipY, 0] },
    { name: "LowerLegR", parent: "UpperLegR", pos: knee(-1) },
    { name: "FootR", parent: "LowerLegR", pos: ankle(-1) },
    { name: "UpperArmL", parent: "Chest", pos: shoulder(1) },
    { name: "LowerArmL", parent: "UpperArmL", pos: elbow(1) },
    { name: "UpperArmR", parent: "Chest", pos: shoulder(-1) },
    { name: "LowerArmR", parent: "UpperArmR", pos: elbow(-1) },
    { name: "Tail", parent: "Hips", pos: tail1 },
  ];
  return { parts, joints };
}

function buildGeometry(kind: Kind, colors?: { shirt: number; pants: number; skin: number; hat: number }): { geometry: THREE.BufferGeometry; joints: Joint[] } {
  const { parts, joints } = partsFor(kind, colors);
  const dims: [number, number, number] = [42, 58, 40];
  const min: [number, number, number] = [-0.9, -0.08, -1.2];
  const max: [number, number, number] = [0.9, 2.25, 0.9];
  const mesh = surfaceNets(dims, (ix, iy, iz) => {
    const px = min[0] + (ix / (dims[0] - 1)) * (max[0] - min[0]);
    const py = min[1] + (iy / (dims[1] - 1)) * (max[1] - min[1]);
    const pz = min[2] + (iz / (dims[2] - 1)) * (max[2] - min[2]);
    let d = 8;
    for (const part of parts) d = smin(d, capsule(px, py, pz, part), 0.1);
    return d;
  });
  const pos = mesh.positions as number[][];
  const cells = mesh.cells as number[][];
  const position = new Float32Array(pos.length * 3);
  const color = new Float32Array(pos.length * 3);
  for (let i = 0; i < pos.length; i++) {
    const p = pos[i];
    const px = min[0] + (p[0] / (dims[0] - 1)) * (max[0] - min[0]);
    const py = min[1] + (p[1] / (dims[1] - 1)) * (max[1] - min[1]);
    const pz = min[2] + (p[2] / (dims[2] - 1)) * (max[2] - min[2]);
    position[i * 3] = px;
    position[i * 3 + 1] = py;
    position[i * 3 + 2] = pz;
    let best = parts[0];
    let bestD = 1e9;
    for (const part of parts) {
      const dist = capsule(px, py, pz, part);
      if (dist < bestD) {
        bestD = dist;
        best = part;
      }
    }
    let c = best.color;
    if (kind === "cat" && best.name === "torso" && Math.sin(py * 22) > 0.35) c = SPECS.cat.dark;
    if (kind === "thrower" && py > 1.35 && pz > 0.02 && Math.abs(px) < 0.1) c = SPECS.thrower.dark;
    if (kind === "fox" && py > 1.12 && py < 1.38 && pz > 0.06 && Math.abs(px) < 0.07) c = SPECS.fox.chestC;
    const n = ((Math.sin(px * 37 + py * 17) + Math.sin(pz * 29)) * 0.5) * 0.04;
    color[i * 3] = Math.min(1, c[0] + n);
    color[i * 3 + 1] = Math.min(1, c[1] + n * 0.8);
    color[i * 3 + 2] = Math.min(1, c[2] + n * 0.6);
  }
  const index: number[] = [];
  for (const cell of cells) {
    if (cell.length === 3) index.push(cell[0], cell[1], cell[2]);
    else if (cell.length === 4) index.push(cell[0], cell[1], cell[2], cell[0], cell[2], cell[3]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  paintSkin(geometry, joints);
  return { geometry, joints };
}

function paintSkin(geometry: THREE.BufferGeometry, joints: Joint[]): void {
  const position = geometry.getAttribute("position");
  const abs = new Map(joints.map((j) => [j.name, j.pos]));
  const boneOf = new Map(joints.map((j, i) => [j.name, i]));
  const segs = joints.filter((j) => j.parent && abs.has(j.parent)).map((j) => ({
    bone: boneOf.get(j.name) ?? 0,
    a: abs.get(j.parent!)!,
    b: j.pos,
  }));
  const skinIndex = new Float32Array(position.count * 4);
  const skinWeight = new Float32Array(position.count * 4);
  const v = new THREE.Vector3();
  for (let n = 0; n < position.count; n++) {
    v.fromBufferAttribute(position, n);
    const scored = segs.map((seg) => ({ i: seg.bone, w: 1 / (distPointSeg(v.x, v.y, v.z, seg.a, seg.b) + 0.02) }));
    scored.sort((a, b) => b.w - a.w);
    const top = scored.slice(0, 4);
    const sum = top.reduce((s, t) => s + t.w, 0) || 1;
    for (let k = 0; k < 4; k++) {
      skinIndex[n * 4 + k] = top[k]?.i ?? 0;
      skinWeight[n * 4 + k] = (top[k]?.w ?? 0) / sum;
    }
  }
  geometry.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
  geometry.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
}

function distPointSeg(px: number, py: number, pz: number, a: [number, number, number], b: [number, number, number]): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const ab2 = abx * abx + aby * aby + abz * abz || 1e-8;
  const t = Math.max(0, Math.min(1, ((px - a[0]) * abx + (py - a[1]) * aby + (pz - a[2]) * abz) / ab2));
  return Math.hypot(px - (a[0] + abx * t), py - (a[1] + aby * t), pz - (a[2] + abz * t));
}

function furMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.68,
    metalness: 0,
    envMapIntensity: 0.18,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
      float furRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.1);
      gl_FragColor.rgb += diffuseColor.rgb * furRim * 0.42;`,
    );
  };
  return mat;
}

function buildSkeleton(joints: Joint[]): THREE.Bone[] {
  const bones = new Map<string, THREE.Bone>();
  const list: THREE.Bone[] = [];
  for (const joint of joints) {
    const bone = new THREE.Bone();
    bone.name = joint.name;
    const parent = joint.parent ? bones.get(joint.parent) : undefined;
    if (parent) {
      bone.position.set(joint.pos[0] - parent.position.x, joint.pos[1] - parent.position.y, joint.pos[2] - parent.position.z);
      // Parent position is local. Convert using accumulated world later.
      parent.add(bone);
    } else {
      bone.position.set(joint.pos[0], joint.pos[1], joint.pos[2]);
    }
    bones.set(joint.name, bone);
    list.push(bone);
  }
  // Recompute local positions from world targets so children are correct.
  const world = new Map<string, THREE.Vector3>();
  for (const joint of joints) world.set(joint.name, new THREE.Vector3(...joint.pos));
  for (const joint of joints) {
    const bone = bones.get(joint.name)!;
    const target = world.get(joint.name)!;
    if (!joint.parent) bone.position.copy(target);
    else {
      const pw = world.get(joint.parent)!;
      bone.position.set(target.x - pw.x, target.y - pw.y, target.z - pw.z);
    }
  }
  return list;
}

function quatTrack(name: string, times: number[], eulers: [number, number, number][]): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [x, y, z] of eulers) {
    e.set(x, y, z);
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values);
}

function clipsFor(kind: Kind): THREE.AnimationClip[] {
  const times = [0, 0.25, 0.5, 0.75, 1];
  const wave = (amp: number, phase = 1): [number, number, number][] =>
    times.map((t) => [Math.sin(t * Math.PI * 2) * amp * phase, 0, 0]);
  const chud = kind === "chud";
  const leg = chud ? 0.35 : 0.7;
  const hipRoll = times.map((t) => [0, 0, Math.sin(t * Math.PI * 2) * (chud ? 0.28 : 0.04)] as [number, number, number]);
  const walk = new THREE.AnimationClip("Walk", 1, [
    quatTrack("Hips", times, hipRoll),
    quatTrack("UpperLegL", times, wave(leg, 1)),
    quatTrack("UpperLegR", times, wave(leg, -1)),
    quatTrack("UpperArmL", times, wave(0.55, -1)),
    quatTrack("UpperArmR", times, wave(0.55, 1)),
    quatTrack("Tail", times, times.map((t) => [0, Math.sin(t * Math.PI * 2) * 0.35, 0])),
  ]);
  const gallop = new THREE.AnimationClip("Gallop", 0.62, [
    quatTrack("Hips", [0, 0.31, 0.62], [[0.2, 0, chud ? 0.2 : 0], [0.05, 0, chud ? -0.2 : 0], [0.2, 0, chud ? 0.2 : 0]]),
    quatTrack("UpperLegL", [0, 0.31, 0.62], [[leg * 1.3, 0, 0], [-leg * 1.1, 0, 0], [leg * 1.3, 0, 0]]),
    quatTrack("UpperLegR", [0, 0.31, 0.62], [[-leg * 1.1, 0, 0], [leg * 1.3, 0, 0], [-leg * 1.1, 0, 0]]),
    quatTrack("UpperArmL", [0, 0.31, 0.62], [[-1.1, 0, 0], [0.4, 0, 0], [-1.1, 0, 0]]),
    quatTrack("UpperArmR", [0, 0.31, 0.62], [[0.4, 0, 0], [-1.1, 0, 0], [0.4, 0, 0]]),
  ]);
  const attack = new THREE.AnimationClip("Attack", 0.7, [
    quatTrack("UpperArmR", [0, 0.25, 0.45, 0.7], [[0, 0, 0], [-1.6, 0, -0.4], [0.8, 0, 0.2], [0, 0, 0]]),
    quatTrack("Spine", [0, 0.25, 0.45, 0.7], [[0, 0, 0], [-0.25, 0.3, 0], [0.35, -0.2, 0], [0, 0, 0]]),
    quatTrack("Head", [0, 0.3, 0.7], [[0, 0, 0], [0.3, 0, 0], [0, 0, 0]]),
  ]);
  const hit = new THREE.AnimationClip("Hit", 0.45, [
    quatTrack("Spine", [0, 0.12, 0.45], [[0, 0, 0], [0.45, 0, 0.2], [0, 0, 0]]),
    quatTrack("Head", [0, 0.12, 0.45], [[0, 0, 0], [0.5, 0, 0], [0, 0, 0]]),
  ]);
  const death = new THREE.AnimationClip("Death", 1, [
    quatTrack("Hips", [0, 0.45, 1], [[0, 0, 0], [1.1, 0, 0.2], [1.4, 0, 0.4]]),
    quatTrack("Spine", [0, 0.5, 1], [[0, 0, 0], [0.4, 0, 0], [0.2, 0, 0]]),
    quatTrack("UpperArmL", [0, 1], [[0, 0, 0], [0.4, 0, 0.8]]),
    quatTrack("UpperArmR", [0, 1], [[0, 0, 0], [0.3, 0, -0.8]]),
  ]);
  const idle = new THREE.AnimationClip("Idle", 2, [
    quatTrack("Spine", [0, 1, 2], [[0, 0, 0], [0.06, 0, 0], [0, 0, 0]]),
    quatTrack("Tail", [0, 1, 2], [[0, 0.15, 0], [0, -0.15, 0], [0, 0.15, 0]]),
  ]);
  return [walk, gallop, attack, hit, death, idle];
}

interface Template {
  object: THREE.Object3D;
  clips: THREE.AnimationClip[];
}

const templates = new Map<string, Template>();

function templateKey(kind: Kind, colors?: { shirt: number; pants: number; skin: number; hat: number }): string {
  return kind === "human" && colors ? `human-${colors.shirt}-${colors.pants}-${colors.skin}` : kind;
}

function buildTemplate(kind: Kind, colors?: { shirt: number; pants: number; skin: number; hat: number }): Template {
  const key = templateKey(kind, colors);
  const cached = templates.get(key);
  if (cached) return cached;
  const { geometry, joints } = buildGeometry(kind, colors);
  const bones = buildSkeleton(joints);
  const root = new THREE.Group();
  root.name = `${kind}-rig`;
  const mesh = new THREE.SkinnedMesh(geometry, furMaterial());
  mesh.name = kind;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.add(bones[0]);
  const skeleton = new THREE.Skeleton(bones);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(skeleton);
  if (kind === "chud") {
    const head = bones.find((b) => b.name === "Head");
    if (head) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.28), new THREE.MeshStandardMaterial({ color: 0xc23b4a, roughness: 0.6, metalness: 0 }));
      cap.position.set(0, 0.16, -0.04);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.16), new THREE.MeshStandardMaterial({ color: 0xc23b4a, roughness: 0.6, metalness: 0 }));
      brim.position.set(0, 0.1, -0.16);
      head.add(cap, brim);
    }
  }
  if (kind === "nyx") {
    const head = bones.find((b) => b.name === "Head");
    if (head) {
      const eye = new THREE.MeshStandardMaterial({ color: 0xb388ff, emissive: 0xb388ff, emissiveIntensity: 0.8, roughness: 0.3, metalness: 0 });
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eye);
      const r = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eye);
      l.position.set(-0.06, 0.02, 0.12);
      r.position.set(0.06, 0.02, 0.12);
      head.add(l, r);
    }
  }
  if (kind === "human" && colors) {
    const head = bones.find((b) => b.name === "Head");
    if (head) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.22), new THREE.MeshStandardMaterial({ color: colors.hat, roughness: 0.6, metalness: 0 }));
      cap.position.set(0, 0.16, 0.02);
      head.add(cap);
    }
  }
  const built = { object: root, clips: clipsFor(kind) };
  templates.set(key, built);
  return built;
}

export function createAnthro(kind: Kind, colors?: { shirt: number; pants: number; skin: number; hat: number }): SkinnedEnemy {
  const src = buildTemplate(kind, colors);
  const object = cloneSkinned(src.object);
  const mixer = new THREE.AnimationMixer(object);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const clip of src.clips) actions[clip.name] = mixer.clipAction(clip);
  return { object, mixer, actions };
}
