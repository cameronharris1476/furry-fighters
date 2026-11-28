import * as THREE from "three";
import type { WeaponId } from "./balance";
import { takeGunModel } from "./models";

export interface Viewmodel {
  root: THREE.Group;
  flash: THREE.Mesh;
  hold: THREE.Vector3;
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

function addBox(root: THREE.Object3D, owned: Bag, color: number, w: number, h: number, d: number, x: number, y: number, z: number, rough = 0.58): void {
  const material = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0.06 });
  const geo = new THREE.BoxGeometry(w, h, d);
  owned.mats.push(material);
  owned.geos.push(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.frustumCulled = false;
  root.add(mesh);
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

function mountGlb(root: THREE.Object3D, model: THREE.Object3D): THREE.Vector3 {
  root.add(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  model.position.x -= (box.min.x + box.max.x) * 0.5;
  model.position.y -= box.min.y + size.y * 0.28;
  model.position.z -= box.max.z;
  model.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(model);
  return new THREE.Vector3(0, fitted.min.y + (fitted.max.y - fitted.min.y) * 0.62, fitted.min.z - 0.02);
}

function buildSmg(root: THREE.Object3D, owned: Bag): THREE.Vector3 {
  addBox(root, owned, 0x2a3238, 0.058, 0.072, 0.16, 0, 0.02, -0.02);
  addBox(root, owned, 0x3c4650, 0.05, 0.04, 0.09, 0, 0.02, -0.1);
  addBarrel(root, owned, 0x1a2026, 0.014, 0.12, 0, 0.04, -0.17);
  addBarrel(root, owned, 0x101418, 0.02, 0.028, 0, 0.04, -0.24);
  addBox(root, owned, 0x14181c, 0.028, 0.13, 0.042, 0, -0.075, 0.01);
  addBox(root, owned, 0x242a30, 0.034, 0.09, 0.04, 0, -0.045, 0.07);
  addBox(root, owned, 0x3a424a, 0.038, 0.05, 0.11, 0, 0.03, 0.13);
  addBox(root, owned, 0x1c2228, 0.018, 0.012, 0.12, 0, 0.062, -0.04);
  return new THREE.Vector3(0, 0.04, -0.27);
}

function buildRifle(root: THREE.Object3D, owned: Bag): THREE.Vector3 {
  addBox(root, owned, 0x3d4a34, 0.062, 0.078, 0.22, 0, 0.02, 0.02);
  addBox(root, owned, 0x2c3828, 0.048, 0.046, 0.18, 0, 0.02, -0.16);
  addBarrel(root, owned, 0x1a1e18, 0.011, 0.26, 0, 0.034, -0.28);
  addBarrel(root, owned, 0x111410, 0.016, 0.03, 0, 0.034, -0.42);
  addBox(root, owned, 0x1a1e16, 0.03, 0.15, 0.05, 0, -0.08, 0.02);
  addBox(root, owned, 0x2a241c, 0.032, 0.1, 0.04, 0, -0.04, 0.1);
  addBox(root, owned, 0x3a3428, 0.04, 0.07, 0.16, 0, 0.02, 0.2);
  addBox(root, owned, 0x1c2218, 0.012, 0.04, 0.012, 0, 0.06, -0.38);
  addBox(root, owned, 0x1c2218, 0.02, 0.028, 0.03, 0, 0.07, 0.04);
  return new THREE.Vector3(0, 0.034, -0.45);
}

function buildPistolBoxes(root: THREE.Object3D, owned: Bag): THREE.Vector3 {
  addBox(root, owned, 0x2c2a28, 0.05, 0.11, 0.05, 0, -0.04, 0.04);
  addBox(root, owned, 0xd8d2c6, 0.055, 0.07, 0.16, 0, 0.02, -0.04);
  addBarrel(root, owned, 0x1a1a1a, 0.012, 0.08, 0, 0.03, -0.16);
  return new THREE.Vector3(0, 0.03, -0.21);
}

export function buildGun(id: WeaponId): Viewmodel {
  const root = new THREE.Group();
  const owned = bag();
  let muzzle = new THREE.Vector3(0, 0.04, -0.24);
  let hold = new THREE.Vector3(0.28, -0.24, -0.48);
  const glb = id === "sidearm" || id === "shotgun" ? takeGunModel(id) : null;
  if (glb) {
    muzzle = mountGlb(root, glb);
    hold = id === "shotgun" ? new THREE.Vector3(0.22, -0.22, -0.4) : new THREE.Vector3(0.26, -0.24, -0.46);
  } else if (id === "smg") {
    muzzle = buildSmg(root, owned);
    hold = new THREE.Vector3(0.24, -0.22, -0.4);
  } else if (id === "rifle") {
    muzzle = buildRifle(root, owned);
    hold = new THREE.Vector3(0.2, -0.2, -0.36);
  } else if (id === "shotgun") {
    addBox(root, owned, 0x8a5a32, 0.05, 0.07, 0.2, 0, 0, 0.06);
    addBarrel(root, owned, 0xc4923a, 0.016, 0.34, 0.018, 0.03, -0.14);
    addBarrel(root, owned, 0xc4923a, 0.016, 0.34, -0.018, 0.03, -0.14);
    muzzle = new THREE.Vector3(0, 0.03, -0.32);
    hold = new THREE.Vector3(0.22, -0.22, -0.4);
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
  const flash = flashAt(pivot, owned, muzzle);
  root.position.copy(hold);
  const pose = (fraction: number, shotgun: boolean) => {
    if (fraction <= 0.001) {
      pivot.rotation.set(0, 0, 0);
      pivot.position.set(0, 0, 0);
      mag.visible = false;
      mag.position.copy(magHome);
      mag.rotation.set(0, 0, 0);
      shell.visible = false;
      return;
    }
    const u = 1 - fraction;
    if (shotgun) {
      const phase = (u * 4) % 1;
      pivot.rotation.set(-0.45 - Math.sin(phase * Math.PI) * 0.2, 0.15, 0);
      pivot.position.set(0, -0.02, 0.04);
      mag.visible = false;
      shell.visible = phase < 0.72;
      shell.position.set(0.02, 0.06, -0.04 - (1 - phase) * 0.2);
      shell.rotation.x = phase * 1.4;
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
    pose,
    dispose: () => {
      owned.geos.forEach((geo) => geo.dispose());
      owned.mats.forEach((material) => material.dispose());
    },
  };
}
