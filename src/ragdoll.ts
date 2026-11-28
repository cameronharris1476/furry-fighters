import * as THREE from "three";

const NAMES = [
  "mixamorigHips",
  "mixamorigSpine",
  "mixamorigSpine1",
  "mixamorigHead",
  "mixamorigLeftUpLeg",
  "mixamorigLeftLeg",
  "mixamorigRightUpLeg",
  "mixamorigRightLeg",
  "mixamorigLeftArm",
  "mixamorigLeftForeArm",
  "mixamorigRightArm",
  "mixamorigRightForeArm",
];

interface Node {
  bone: THREE.Bone;
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  parent: number;
  aim: number;
  radius: number;
}

export interface Ragdoll {
  nodes: Node[];
  age: number;
  sim: boolean;
}

const _local = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _inv = new THREE.Matrix4();

export function createRagdoll(root: THREE.Object3D, ix: number, iy: number, iz: number): Ragdoll | null {
  root.updateMatrixWorld(true);
  const bones: THREE.Bone[] = [];
  for (const name of NAMES) {
    const bone = root.getObjectByName(name);
    if (bone && (bone as THREE.Bone).isBone) bones.push(bone as THREE.Bone);
  }
  if (bones.length < 4) return null;
  const nodes: Node[] = bones.map((bone) => {
    const pos = new THREE.Vector3();
    bone.getWorldPosition(pos);
    let parent = -1;
    let up: THREE.Object3D | null = bone.parent;
    while (up) {
      const found = bones.indexOf(up as THREE.Bone);
      if (found >= 0) {
        parent = found;
        break;
      }
      up = up.parent;
    }
    return { bone, pos, prev: pos.clone(), parent, aim: -1, radius: parent < 0 ? 0.16 : 0.07 };
  });
  nodes.forEach((node, index) => {
    const child = nodes.findIndex((other) => other.parent === index);
    node.aim = child;
  });
  const kick = new THREE.Vector3(ix, iy, iz);
  if (kick.lengthSq() < 0.01) kick.set(0, 0.2, 1);
  kick.normalize().multiplyScalar(2.4);
  kick.y += 1.1;
  for (const node of nodes) {
    const weight = node.parent < 0 ? 0.35 : node.bone.name.includes("Head") || node.bone.name.includes("Spine") ? 1 : 0.55;
    node.prev.copy(node.pos).addScaledVector(kick, -weight / 50);
    if (node.bone.name.includes("Arm")) node.prev.x += (Math.random() - 0.5) * 0.04;
  }
  for (const node of nodes) {
    if (node.parent < 0) continue;
    node.bone.userData.boneLen = node.pos.distanceTo(nodes[node.parent].pos);
  }
  return { nodes, age: 0, sim: true };
}

export function stepRagdoll(doll: Ragdoll, dt: number): void {
  if (!doll.sim) return;
  const step = Math.min(0.033, Math.max(0.008, dt));
  doll.age += step;
  const nodes = doll.nodes;
  for (const node of nodes) {
    const vx = (node.pos.x - node.prev.x) * 0.94;
    const vy = (node.pos.y - node.prev.y) * 0.94;
    const vz = (node.pos.z - node.prev.z) * 0.94;
    node.prev.copy(node.pos);
    node.pos.x += vx;
    node.pos.y += vy - 16 * step * step;
    node.pos.z += vz;
    if (node.pos.y < node.radius) {
      node.pos.y = node.radius;
      if (node.prev.y > node.pos.y) node.prev.y = node.pos.y;
    }
  }
  for (let iter = 0; iter < 4; iter++) {
    for (const node of nodes) {
      if (node.parent < 0) continue;
      const parent = nodes[node.parent];
      const dx = node.pos.x - parent.pos.x;
      const dy = node.pos.y - parent.pos.y;
      const dz = node.pos.z - parent.pos.z;
      const dist = Math.hypot(dx, dy, dz) || 0.0001;
      const len = (node.bone.userData.boneLen as number) || dist;
      const diff = (dist - len) / dist;
      const cx = dx * diff * 0.5;
      const cy = dy * diff * 0.5;
      const cz = dz * diff * 0.5;
      parent.pos.x += cx;
      parent.pos.y += cy;
      parent.pos.z += cz;
      node.pos.x -= cx;
      node.pos.y -= cy;
      node.pos.z -= cz;
      if (parent.pos.y < parent.radius) parent.pos.y = parent.radius;
      if (node.pos.y < node.radius) node.pos.y = node.radius;
    }
  }
  for (const node of nodes) {
    const parentObj = node.bone.parent;
    if (!parentObj) continue;
    parentObj.updateWorldMatrix(true, false);
    _local.copy(node.pos);
    parentObj.worldToLocal(_local);
    node.bone.position.copy(_local);
    if (node.aim >= 0) {
      const aim = nodes[node.aim];
      _dir.copy(aim.pos).sub(node.pos);
      _inv.copy(parentObj.matrixWorld).invert();
      _dir.transformDirection(_inv);
      if (_dir.lengthSq() > 1e-6) {
        _dir.normalize();
        node.bone.quaternion.setFromUnitVectors(_up, _dir);
      }
    }
    node.bone.updateMatrixWorld(true);
  }
  let energy = 0;
  for (const node of nodes) energy += node.pos.distanceToSquared(node.prev);
  if (doll.age > 1.7 || energy < 0.00008) doll.sim = false;
}
