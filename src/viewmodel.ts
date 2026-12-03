import * as THREE from "three";
import type { WeaponId } from "./balance";
import { createHand, type HandOptions } from "./hands";
import { takeGunModel } from "./models";

export interface Viewmodel {
  root: THREE.Group;
  flash: THREE.Mesh;
  hold: THREE.Vector3;
  adsHold: THREE.Vector3;
  aimYaw: number;
  aimPitch: number;
  pose: (fraction: number, shotgun: boolean) => void;
  dispose: () => void;
}

interface Bag {
  geos: THREE.BufferGeometry[];
  mats: THREE.Material[];
}

function bag(): Bag {
  return { geos: [], mats: [] };
}

function addBox(root: THREE.Object3D, owned: Bag, color: number, w: number, h: number, d: number, x: number, y: number, z: number, rough = 0.58): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.06 });
  const geo = new THREE.BoxGeometry(w, h, d);
  owned.mats.push(material);
  owned.geos.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.frustumCulled = false;
  root.add(mesh);
  return mesh;
}

function addBarrel(root: THREE.Object3D, owned: Bag, color: number, radius: number, length: number, x: number, y: number, z: number): void {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.12 });
  const geo = new THREE.CylinderGeometry(radius, radius, length, 10);
  geo.rotateX(Math.PI / 2);
  owned.mats.push(material);
  owned.geos.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.frustumCulled = false;
  root.add(mesh);
}

function flashAt(root: THREE.Object3D, owned: Bag, muzzle: THREE.Vector3): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({ color: 0xfff1b0 });
  const geo = new THREE.SphereGeometry(0.032, 8, 6);
  owned.mats.push(material);
  owned.geos.push(geo);
  const flash = new THREE.Mesh(geo, material);
  flash.position.copy(muzzle);
  flash.visible = false;
  flash.frustumCulled = false;
  root.add(flash);
  return flash;
}

const _tip = new THREE.Vector3();

function endSpread(model: THREE.Object3D, end: "min" | "max"): number {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const span = Math.max(0.001, box.max.z - box.min.z);
  const limit = end === "min" ? box.min.z + span * 0.2 : box.max.z - span * 0.2;
  const cx = (box.min.x + box.max.x) / 2;
  const cy = (box.min.y + box.max.y) / 2;
  let sum = 0;
  let n = 0;
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    const pos = mesh.isMesh ? mesh.geometry?.getAttribute("position") : null;
    if (!mesh.isMesh || !pos) return;
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < pos.count; i += 3) {
      _tip.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(mesh.matrixWorld);
      const onEnd = end === "min" ? _tip.z <= limit : _tip.z >= limit;
      if (!onEnd) continue;
      sum += Math.hypot(_tip.x - cx, _tip.y - cy);
      n += 1;
    }
  });
  return n ? sum / n : 1;
}

/** Long axis down -Z, thin end (muzzle) forward, butt at z = 0. */
function mountGlb(root: THREE.Object3D, model: THREE.Object3D, length: number): THREE.Vector3 {
  model.position.set(0, 0, 0);
  model.rotation.set(0, 0, 0);
  model.scale.set(1, 1, 1);
  model.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
  if (size.x >= size.y && size.x >= size.z) model.rotateY(Math.PI / 2);
  else if (size.y >= size.z) model.rotateX(-Math.PI / 2);
  model.updateMatrixWorld(true);
  if (endSpread(model, "max") < endSpread(model, "min")) model.rotateY(Math.PI);
  model.updateMatrixWorld(true);
  const span = new THREE.Box3().setFromObject(model);
  const len = Math.max(0.001, span.max.z - span.min.z);
  model.scale.multiplyScalar(length / len);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  model.position.x -= (box.min.x + box.max.x) / 2;
  model.position.y -= box.min.y;
  model.position.z -= box.max.z;
  root.add(model);
  root.updateMatrixWorld(true);
  const laid = new THREE.Box3().setFromObject(model);
  const height = laid.max.y - laid.min.y;
  return new THREE.Vector3((laid.min.x + laid.max.x) / 2, laid.max.y - height * 0.28, laid.min.z);
}

function barrelTip(model: THREE.Object3D, space: THREE.Object3D): THREE.Vector3 {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(space.matrixWorld).invert();
  const pts: THREE.Vector3[] = [];
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    const pos = mesh.isMesh ? mesh.geometry?.getAttribute("position") : null;
    if (!mesh.isMesh || !pos) return;
    mesh.updateWorldMatrix(true, false);
    for (let i = 0; i < pos.count; i++) {
      pts.push(_tip.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv).clone());
    }
  });
  if (!pts.length) return new THREE.Vector3(0, 0.04, -0.2);
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const span = Math.max(0.001, maxZ - minZ);
  const cluster = (end: "min" | "max", frac: number) => {
    const sel = pts.filter((p) => (end === "min" ? p.z < minZ + span * frac : p.z > maxZ - span * frac));
    const c = new THREE.Vector3();
    let minY = Infinity;
    for (const p of sel) {
      c.add(p);
      if (p.y < minY) minY = p.y;
    }
    c.multiplyScalar(1 / Math.max(1, sel.length));
    return { c, minY };
  };
  const front = cluster("min", 0.16);
  const back = cluster("max", 0.16);
  const barrelAtMin = front.minY >= back.minY;
  const bore = cluster(barrelAtMin ? "min" : "max", 0.05).c;
  bore.z += barrelAtMin ? -0.012 : 0.012;
  return bore;
}

function woodMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = "#a56a32";
    g.fillRect(0, 0, 64, 128);
    for (let y = 0; y < 128; y += 3) {
      g.strokeStyle = y % 2 === 0 ? "rgba(70, 36, 12, 0.5)" : "rgba(220, 160, 90, 0.28)";
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(16, y + 2, 40, y - 3, 64, y + 1);
      g.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map, color: 0xc48a48, roughness: 0.62, metalness: 0 });
}

function buildShotgun(root: THREE.Object3D, owned: Bag): THREE.Vector3 {
  addBox(root, owned, 0x8a5a32, 0.055, 0.1, 0.2, 0, 0.02, 0.18);
  addBox(root, owned, 0x2a241c, 0.07, 0.075, 0.16, 0, 0.035, 0.02);
  addBarrel(root, owned, 0x1c1a18, 0.016, 0.4, 0, 0.05, -0.22);
  const pump = addBox(root, owned, 0xc4923a, 0.058, 0.05, 0.11, 0, 0.03, -0.08);
  pump.userData.pump = true;
  addBox(root, owned, 0x3a2a22, 0.03, 0.045, 0.02, 0, 0.08, 0.04);
  return new THREE.Vector3(0, 0.05, -0.43);
}

function buildPistolBoxes(root: THREE.Object3D, owned: Bag): THREE.Vector3 {
  addBox(root, owned, 0x2c2a28, 0.05, 0.11, 0.05, 0, -0.04, 0.04);
  addBox(root, owned, 0xd8d2c6, 0.055, 0.07, 0.16, 0, 0.02, -0.04);
  addBarrel(root, owned, 0x1a1a1a, 0.012, 0.08, 0, 0.03, -0.16);
  return new THREE.Vector3(0, 0.03, -0.21);
}

function hammerProp(): THREE.Group {
  const rig = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xc48a48, roughness: 0.62 });
  const steel = new THREE.MeshStandardMaterial({ color: 0xb7c0c8, roughness: 0.28, metalness: 0.72 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x6b3a22, roughness: 0.78 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.22, 10), wood);
  handle.rotation.x = Math.PI / 2;
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.06, 10), leather);
  wrap.rotation.x = Math.PI / 2;
  wrap.position.z = 0.02;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.11, 12), steel);
  head.rotation.z = Math.PI / 2;
  head.position.z = -0.1;
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 10), steel);
  face.rotation.z = Math.PI / 2;
  face.position.set(0.06, 0, -0.1);
  const hand = createHand(0.014, { arm: false, sleeve: false, fur: 0xe07a32, sleeveColor: 0xc4452d });
  hand.position.z = 0.02;
  rig.add(handle, wrap, head, face, hand);
  return rig;
}

function grenadeProp(): THREE.Group {
  const rig = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.046, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xb6ff5c, roughness: 0.42, emissive: 0x2a4a10, emissiveIntensity: 0.25 }),
  );
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.018, 0.03, 8),
    new THREE.MeshStandardMaterial({ color: 0xd9d4c8, roughness: 0.35, metalness: 0.45 }),
  );
  cap.position.y = 0.05;
  const pin = new THREE.Mesh(
    new THREE.TorusGeometry(0.016, 0.003, 6, 10),
    new THREE.MeshStandardMaterial({ color: 0xf2efe6, metalness: 0.5, roughness: 0.3 }),
  );
  pin.rotation.x = Math.PI / 2;
  pin.position.y = 0.07;
  const hand = createHand(0.042, { arm: false, sleeve: false, fur: 0xe07a32, sleeveColor: 0xc4452d });
  hand.rotation.set(0.9, 0.2, 0.15);
  rig.add(body, cap, pin, hand);
  return rig;
}

/** World-space prop. Barrel and hammer head point along local +Z. */
export function previewWeapon(id: WeaponId | "hammer" | "grenade"): THREE.Group {
  if (id === "hammer") return hammerProp();
  if (id === "grenade") return grenadeProp();
  const built = buildGun(id);
  built.root.position.set(0, 0, 0);
  built.root.rotation.set(0, Math.PI, 0);
  built.flash.visible = false;
  built.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.frustumCulled = false;
  });
  return built.root;
}

export function buildGun(id: WeaponId, colors?: HandOptions): Viewmodel {
  const root = new THREE.Group();
  const owned = bag();
  let muzzle = new THREE.Vector3(0, 0.04, -0.24);
  let hold = new THREE.Vector3(0.28, -0.24, -0.48);
  const length = id === "rifle" ? 0.58 : id === "shotgun" ? 0.5 : id === "smg" ? 0.42 : 0.3;
  const glb = takeGunModel(id);
  if (glb) {
    muzzle = mountGlb(root, glb, length);
    hold = id === "rifle"
      ? new THREE.Vector3(0.2, -0.2, -0.36)
      : id === "shotgun"
        ? new THREE.Vector3(0.2, -0.18, -0.34)
        : id === "smg"
          ? new THREE.Vector3(0.22, -0.2, -0.38)
          : new THREE.Vector3(0.24, -0.2, -0.4);
  } else {
    muzzle = buildPistolBoxes(root, owned);
  }
  const pivot = new THREE.Group();
  while (root.children.length) pivot.add(root.children[0]);
  root.add(pivot);
  const magMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.5, metalness: 0.08 });
  const magGeo = new THREE.BoxGeometry(0.03, 0.11, 0.04);
  owned.mats.push(magMat);
  owned.geos.push(magGeo);
  const mag = new THREE.Mesh(magGeo, magMat);
  const magHome = new THREE.Vector3(0, -0.08, 0.02);
  mag.position.copy(magHome);
  mag.visible = false;
  mag.frustumCulled = false;
  pivot.add(mag);
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xd7a441, roughness: 0.35, metalness: 0.2 });
  const shellGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8);
  shellGeo.rotateX(Math.PI / 2);
  owned.mats.push(shellMat);
  owned.geos.push(shellGeo);
  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.visible = false;
  shell.frustumCulled = false;
  pivot.add(shell);
  const muzzleEmpty = new THREE.Object3D();
  muzzleEmpty.name = "muzzle";
  muzzleEmpty.position.copy(muzzle);
  pivot.add(muzzleEmpty);
  const flash = flashAt(muzzleEmpty, owned, new THREE.Vector3());
  const sleeve = new THREE.Color(colors?.sleeveColor ?? 0x6a3a32).multiplyScalar(0.38).getHex();
  const fur = new THREE.Color(colors?.fur ?? 0x8a5a3a).multiplyScalar(0.7).getHex();
  const grip = createHand(0.011, { sleeve: true, arm: true, fur, sleeveColor: sleeve });
  grip.scale.setScalar(0.7);
  grip.rotation.set(Math.PI / 2, 0.15, 0.2);
  grip.position.set(0.01, 0.16, -0.015);
  pivot.add(grip);
  if (id !== "sidearm") {
    const support = createHand(0.01, { sleeve: true, arm: true, fur, sleeveColor: sleeve });
    support.scale.setScalar(0.62);
    support.rotation.set(0.15, Math.PI, 0.35);
    support.position.set(-0.01, 0.09, muzzle.z * 0.38);
    pivot.add(support);
  }
  root.position.copy(hold);
  const adsHold = new THREE.Vector3(-muzzle.x, -muzzle.y - 0.006, -0.48);
  const aimDist = 2.4;
  const aimYaw = Math.atan2(hold.x + muzzle.x, aimDist);
  const aimPitch = Math.atan2(-(hold.y + muzzle.y), aimDist);
  const pose = (fraction: number, shotgun: boolean) => {
    const pump = pivot.children.find((child) => child.userData.pump) as THREE.Mesh | undefined;
    if (fraction <= 0.001) {
      pivot.rotation.set(0, 0, 0);
      pivot.position.set(0, 0, 0);
      mag.visible = false;
      mag.position.copy(magHome);
      mag.rotation.set(0, 0, 0);
      shell.visible = false;
      if (pump) pump.position.z = Number(pump.userData.restZ ?? pump.position.z);
      return;
    }
    const u = 1 - fraction;
    if (shotgun) {
      const phase = (u * 4) % 1;
      pivot.rotation.set(-0.12, 0.04, 0);
      mag.visible = false;
      shell.visible = phase > 0.35 && phase < 0.85;
      shell.position.set(muzzle.x, muzzle.y + 0.04, muzzle.z * 0.2);
      const restZ = Number(pump?.userData.restZ ?? -0.08);
      if (pump) pump.position.z = restZ - Math.sin(phase * Math.PI) * 0.06;
      return;
    }
    pivot.rotation.set(Math.sin(u * Math.PI) * 0.7, 0, Math.sin(u * Math.PI) * 0.4);
    pivot.position.set(0, Math.sin(u * Math.PI) * -0.04, 0.03);
    shell.visible = false;
    if (u < 0.4) {
      mag.visible = true;
      mag.position.set(magHome.x, magHome.y - u * 0.5, magHome.z);
      mag.rotation.x = u * 1.4;
    } else if (u < 0.55) {
      mag.visible = false;
    } else {
      const k = (u - 0.55) / 0.45;
      mag.visible = true;
      mag.position.set(magHome.x, magHome.y - (1 - k) * 0.32, magHome.z);
      mag.rotation.x = (1 - k) * 0.5;
    }
  };
  return {
    root,
    flash,
    hold,
    adsHold,
    aimYaw,
    aimPitch,
    pose,
    dispose: () => {
      owned.geos.forEach((geo) => geo.dispose());
      owned.mats.forEach((material) => material.dispose());
    },
  };
}
