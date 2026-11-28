import * as THREE from "three";
import type { WeaponId } from "./balance";
import { sleeveColors, type FolkId } from "./folk";
import { takeGunModel } from "./models";

export interface Viewmodel {
  root: THREE.Group;
  flash: THREE.Mesh;
  dispose: () => void;
}

function box(parent: THREE.Group, mats: THREE.Material[], color: number, x: number, y: number, z: number, w: number, h: number, d: number): void {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: color === 0xffb703 || color === 0xff8bd2 ? 0.35 : 0.55, metalness: 0.22 });
  mats.push(mat);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

export function buildGun(id: WeaponId, folk: FolkId = "dale"): Viewmodel {
  const root = new THREE.Group();
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const remember = (mesh: THREE.Mesh) => {
    geos.push(mesh.geometry);
  };

  const model = takeGunModel(id);
  if (model) {
    root.add(model);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xfff1b0 });
    mats.push(flashMat);
    const flash = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), flashMat);
    geos.push(flash.geometry);
    flash.position.set(0, 0.02, -0.34);
    flash.visible = false;
    root.add(flash);
    root.position.set(0.24, -0.22, -0.42);
    return {
      root,
      flash,
      dispose: () => {
        flash.geometry.dispose();
        flashMat.dispose();
      },
    };
  }

  if (id === "sidearm") {
    box(root, mats, 0x2c2a28, 0, -0.05, 0.02, 0.055, 0.12, 0.06);
    box(root, mats, 0xe7e1d4, 0, 0.03, -0.05, 0.07, 0.08, 0.2);
    box(root, mats, 0x111111, 0, 0.035, -0.18, 0.03, 0.03, 0.1);
  } else if (id === "smg") {
    box(root, mats, 0x243038, 0, -0.04, 0.04, 0.06, 0.16, 0.07);
    box(root, mats, 0x8fd0ff, 0, 0.04, -0.06, 0.07, 0.08, 0.28);
    box(root, mats, 0x1b2830, 0, -0.06, -0.02, 0.045, 0.12, 0.05);
    box(root, mats, 0xd7f4ff, 0, 0.05, -0.22, 0.025, 0.025, 0.08);
  } else if (id === "shotgun") {
    box(root, mats, 0x8a5a32, 0, -0.02, 0.08, 0.06, 0.08, 0.22);
    box(root, mats, 0xffb703, 0.02, 0.04, -0.1, 0.035, 0.035, 0.32);
    box(root, mats, 0xffb703, -0.02, 0.04, -0.1, 0.035, 0.035, 0.32);
    box(root, mats, 0x3a2a22, 0, 0.01, -0.02, 0.08, 0.06, 0.1);
  } else {
    box(root, mats, 0x3a2430, 0, -0.02, 0.1, 0.055, 0.08, 0.24);
    box(root, mats, 0xff8bd2, 0, 0.045, -0.12, 0.045, 0.05, 0.42);
    box(root, mats, 0x1a1a1a, 0, 0.09, -0.02, 0.03, 0.045, 0.12);
    box(root, mats, 0xfff6e8, 0, 0.05, -0.32, 0.02, 0.02, 0.04);
  }

  const arms = sleeveColors(folk);
  box(root, mats, arms.sleeve, -0.22, -0.12, -0.08, 0.09, 0.28, 0.09);
  box(root, mats, arms.skin, -0.22, -0.28, -0.12, 0.07, 0.08, 0.08);
  box(root, mats, arms.sleeve, 0.05, -0.02, 0.02, 0.08, 0.22, 0.08);
  box(root, mats, arms.skin, 0.02, -0.08, -0.12, 0.08, 0.07, 0.1);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) remember(mesh);
  });

  const flashMat = new THREE.MeshBasicMaterial({ color: 0xfff1b0 });
  mats.push(flashMat);
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), flashMat);
  geos.push(flash.geometry);
  flash.position.set(0, 0.04, id === "rifle" ? -0.36 : id === "shotgun" ? -0.28 : -0.24);
  flash.visible = false;
  root.add(flash);
  root.position.set(0.32, -0.28, -0.52);

  return {
    root,
    flash,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
