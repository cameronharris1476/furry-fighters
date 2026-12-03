import * as THREE from "three";
import { playClip, takeFolkModel } from "./models";
import { previewWeapon } from "./viewmodel";
import type { WeaponId } from "./balance";

export type FolkId = "dale" | "rusty" | "boone" | "wyatt" | "juniper" | "cinder";

export interface FolkLook {
  id: FolkId;
  name: string;
  blurb: string;
  tag: string;
  skin: number;
  hair: number;
  shirt: number;
  pants: number;
  boots: number;
  hat: number;
  extra: number;
  ears: "point" | "floppy" | "round" | "long";
  tail: "bush" | "short" | "stub" | "puff";
  build: number;
}

export const FOLK: FolkLook[] = [
  { id: "dale", name: "Dale", blurb: "Fox, cap, flannel", tag: "#ffb703", skin: 0xe07a32, hair: 0xf2efe6, shirt: 0xc4452d, pants: 0x2c4c7a, boots: 0x5a3a24, hat: 0xb4332a, extra: 0xf4efe6, ears: "point", tail: "bush", build: 1 },
  { id: "rusty", name: "Rusty", blurb: "Hound, overalls", tag: "#7dff6a", skin: 0x8a5a32, hair: 0x4a2c18, shirt: 0x3a6ea5, pants: 0x24558f, boots: 0x4a3424, hat: 0x6a3e22, extra: 0xf4efe4, ears: "floppy", tail: "short", build: 0.98 },
  { id: "boone", name: "Boone", blurb: "Bear, camo, beard", tag: "#c4a35a", skin: 0x6b4632, hair: 0x3a2418, shirt: 0x4f6b3a, pants: 0x3d4a2e, boots: 0x2a241c, hat: 0x556b3c, extra: 0x3a2418, ears: "round", tail: "stub", build: 1.14 },
  { id: "wyatt", name: "Wyatt", blurb: "Coyote, hat, shades", tag: "#5ec8ff", skin: 0xc4a06a, hair: 0x2a1c14, shirt: 0x3d5f8a, pants: 0x6b4a32, boots: 0x3a2418, hat: 0xc4a574, extra: 0x1a1a1a, ears: "point", tail: "short", build: 1.02 },
  { id: "juniper", name: "Juniper", blurb: "Rabbit, long ears, vest", tag: "#ff8ad4", skin: 0xf3e6d4, hair: 0xffd0dc, shirt: 0x3e8f6a, pants: 0x6b4a62, boots: 0x8a5a6a, hat: 0xffb7c8, extra: 0xfff6ea, ears: "long", tail: "puff", build: 0.86 },
  { id: "cinder", name: "Cinder", blurb: "Wolf, bandana, gold eyes", tag: "#ff5a3c", skin: 0x4a4a52, hair: 0x1c1c22, shirt: 0x8a2430, pants: 0x2a2a30, boots: 0x141418, hat: 0xc9a227, extra: 0xf0c14a, ears: "point", tail: "bush", build: 1 },
];

export function folkById(id: string | null | undefined): FolkLook {
  return FOLK.find((f) => f.id === id) ?? FOLK[0];
}

const box = new THREE.BoxGeometry(1, 1, 1);
const sphere = new THREE.SphereGeometry(1, 8, 6);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 7);
const cone = new THREE.ConeGeometry(1, 1, 6);

function mat(hex: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.66, metalness: 0.03 });
}

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

export interface FolkRig {
  group: THREE.Group;
  bob: THREE.Group;
  hipL: THREE.Group;
  hipR: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  head: THREE.Group;
  torso: THREE.Object3D;
  muzzle: THREE.Mesh;
  folk: FolkId;
  bones?: {
    legL?: THREE.Object3D;
    legR?: THREE.Object3D;
    armL?: THREE.Object3D;
    armR?: THREE.Object3D;
    foreL?: THREE.Object3D;
    foreR?: THREE.Object3D;
    shinL?: THREE.Object3D;
    shinR?: THREE.Object3D;
    head?: THREE.Object3D;
  };
}

function boneUnit(bone: THREE.Object3D): number {
  bone.updateWorldMatrix(true, false);
  const scale = new THREE.Vector3();
  bone.getWorldScale(scale);
  return 1 / (Math.abs(scale.y) || 1);
}

function put(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  unit: number,
): THREE.Mesh {
  const piece = new THREE.Mesh(geo, mat(color));
  piece.position.set(x * unit, y * unit, z * unit);
  piece.scale.set(Math.max(0.001, sx) * unit, Math.max(0.001, sy) * unit, Math.max(0.001, sz) * unit);
  piece.castShadow = true;
  piece.frustumCulled = false;
  parent.add(piece);
  return piece;
}

function adorn(model: THREE.Object3D, look: FolkLook): void {
  model.traverse((obj) => {
    if (obj.name === "Farmer_Head") obj.visible = false;
  });
  const head = model.getObjectByName("Head");
  const hips = model.getObjectByName("Hips");
  const chest = model.getObjectByName("Chest") ?? model.getObjectByName("Torso");
  const neck = model.getObjectByName("Neck");
  if (head) {
    const u = boneUnit(head);
    const fur = look.skin;
    const pale = look.id === "juniper" ? 0xfff6ea : look.id === "rusty" ? 0xf4efe4 : 0xf7f1e8;
    const snout =
      look.id === "boone" ? 0.07 : look.id === "juniper" ? 0.05 : look.id === "cinder" ? 0.15 : look.id === "wyatt" ? 0.145 : 0.13;
    const skull = look.id === "boone" ? 0.135 : look.id === "juniper" ? 0.09 : look.id === "cinder" ? 0.115 : 0.105;
    put(head, sphere, fur, 0, 0.04, 0, skull, skull * 0.92, skull * 0.9, u);
    put(head, sphere, pale, 0, -0.01, snout * 0.55, skull * 0.62, skull * 0.42, snout, u);
    put(head, sphere, look.id === "juniper" ? 0xff8ad4 : 0x2a1814, 0, -0.005, snout + skull * 0.15, 0.028, 0.022, 0.03, u);
    const eye = look.id === "cinder" ? look.extra : 0x1a120c;
    put(head, sphere, 0xf7f3ea, -0.045, 0.045, skull * 0.55, 0.028, 0.026, 0.018, u);
    put(head, sphere, 0xf7f3ea, 0.045, 0.045, skull * 0.55, 0.028, 0.026, 0.018, u);
    put(head, sphere, eye, -0.045, 0.045, skull * 0.68, 0.014, 0.014, 0.012, u);
    put(head, sphere, eye, 0.045, 0.045, skull * 0.68, 0.014, 0.014, 0.012, u);
    const ear = (x: number, flip: number) => {
      if (look.ears === "round") {
        put(head, sphere, fur, x, 0.12, 0, 0.055, 0.05, 0.04, u);
        put(head, sphere, pale, x * 0.95, 0.12, 0.012, 0.028, 0.026, 0.016, u);
        return;
      }
      if (look.ears === "floppy") {
        const hang = put(head, sphere, fur, x * 1.35, -0.02, 0.01, 0.04, 0.11, 0.028, u);
        hang.rotation.z = flip * 0.35;
        return;
      }
      const tall = look.ears === "long";
      const height = tall ? 0.4 : look.id === "cinder" ? 0.16 : 0.15;
      const width = tall ? 0.028 : 0.04;
      const tip = put(head, cone, fur, x, 0.08 + height * 0.45, tall ? -0.01 : 0, width, height, width * 0.7, u);
      tip.rotation.z = flip * (tall ? 0.08 : 0.28);
      const inner = put(head, cone, tall ? 0xffb7c8 : pale, x * 0.92, 0.08 + height * 0.4, 0.012, width * 0.45, height * 0.62, width * 0.3, u);
      inner.rotation.z = tip.rotation.z;
    };
    ear(-0.07, -1);
    ear(0.07, 1);
    if (look.id === "dale") {
      put(head, box, look.hat, 0, 0.16, 0.01, 0.15, 0.055, 0.15, u);
      put(head, box, look.hat, 0, 0.125, 0.09, 0.16, 0.016, 0.07, u);
    }
    if (look.id === "rusty") {
      put(head, sphere, look.hair, 0, 0.02, -0.08, 0.07, 0.06, 0.07, u);
      put(head, sphere, look.hair, -0.04, -0.04, -0.07, 0.045, 0.08, 0.04, u);
      put(head, sphere, look.hair, 0.04, -0.05, -0.06, 0.04, 0.09, 0.035, u);
    }
    if (look.id === "boone") put(head, sphere, look.extra, 0, -0.06, 0.06, 0.09, 0.07, 0.06, u);
    if (look.id === "wyatt") {
      put(head, cyl, look.hat, 0, 0.18, 0, 0.075, 0.08, 0.075, u);
      put(head, cyl, look.hat, 0, 0.13, 0, 0.15, 0.012, 0.15, u);
      put(head, box, look.extra, 0, 0.05, 0.09, 0.12, 0.02, 0.012, u);
    }
  }
  if (hips) {
    const u = boneUnit(hips);
    const fur = look.id === "cinder" ? look.hair : look.id === "juniper" ? 0xfff6ea : look.skin;
    if (look.tail === "bush") {
      put(hips, sphere, fur, -0.08, 0.12, -0.18, 0.07, 0.07, 0.09, u);
      put(hips, sphere, fur, -0.14, 0.2, -0.28, 0.1, 0.1, 0.12, u);
      const tip = look.id === "dale" ? 0xf4efe6 : fur;
      put(hips, sphere, tip, -0.16, 0.28, -0.38, 0.08, 0.08, 0.09, u);
    } else if (look.tail === "puff") {
      put(hips, sphere, fur, -0.06, 0.12, -0.16, 0.07, 0.07, 0.07, u);
    } else if (look.tail === "stub") {
      put(hips, sphere, fur, -0.05, 0.1, -0.14, 0.045, 0.04, 0.045, u);
    } else {
      const short = put(hips, cone, fur, -0.06, 0.12, -0.18, 0.04, 0.14, 0.04, u);
      short.rotation.x = 1.2;
      short.rotation.z = 0.4;
    }
  }
  if (chest && look.id === "rusty") {
    const u = boneUnit(chest);
    put(chest, box, look.shirt, -0.06, 0.08, 0.08, 0.025, 0.22, 0.02, u);
    put(chest, box, look.shirt, 0.06, 0.08, 0.08, 0.025, 0.22, 0.02, u);
  }
  if (chest && look.id === "juniper") {
    const u = boneUnit(chest);
    put(chest, box, look.shirt, 0, 0.05, 0.09, 0.16, 0.16, 0.03, u);
  }
  if (neck && look.id === "cinder") {
    const u = boneUnit(neck);
    put(neck, box, look.shirt, 0, -0.02, 0.04, 0.12, 0.035, 0.04, u);
  }
}

function limb(parent: THREE.Object3D, color: number, x: number, y: number, len: number, rad: number): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, 0);
  mesh(pivot, cyl, color, 0, -len / 2, 0, rad, len, rad);
  parent.add(pivot);
  return pivot;
}

function boneOf(root: THREE.Object3D, name: string): THREE.Object3D | undefined {
  const bone = root.getObjectByName(name);
  if (bone) bone.userData.restX = bone.rotation.x;
  return bone;
}

const PREVIEW_HOLD: Record<FolkId, WeaponId | "hammer" | "grenade"> = {
  dale: "sidearm",
  rusty: "smg",
  boone: "shotgun",
  wyatt: "rifle",
  juniper: "hammer",
  cinder: "grenade",
};

function twist(bone: THREE.Object3D | undefined, x: number, y: number, z: number): void {
  if (!bone) return;
  const rest = (bone.userData.restQ as THREE.Quaternion | undefined) ?? (bone.userData.restQ = bone.quaternion.clone());
  bone.quaternion.copy(rest).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z)));
}

function holdPreview(bob: THREE.Object3D, model: THREE.Object3D, id: FolkId): void {
  const kind = PREVIEW_HOLD[id];
  if (kind === "hammer") {
    twist(model.getObjectByName("UpperArmR"), 0.45, 0, 0.55);
    twist(model.getObjectByName("LowerArmR"), 0, 0, -0.85);
    twist(model.getObjectByName("UpperArmL"), 0.55, 0, 0.2);
    twist(model.getObjectByName("LowerArmL"), 0, 0, 0.25);
  } else {
    twist(model.getObjectByName("UpperArmR"), -1.6, 0, 1.3);
    twist(model.getObjectByName("LowerArmR"), 0, 0, -0.9);
    twist(model.getObjectByName("UpperArmL"), -1.6, 0, -1.1);
    twist(model.getObjectByName("LowerArmL"), 0, 0, 0.8);
  }
  model.updateMatrixWorld(true);
  const prop = previewWeapon(kind);
  const length = kind === "sidearm" ? 0.58 : kind === "smg" ? 0.78 : kind === "shotgun" ? 0.92 : kind === "rifle" ? 0.98 : kind === "hammer" ? 0.7 : 0.32;
  prop.rotation.set(0, 0, 0);
  prop.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(prop).getSize(new THREE.Vector3());
  if (size.y > size.z && size.y > size.x) prop.rotateX(Math.PI / 2);
  else if (size.x > size.z && size.x > size.y) prop.rotateY(-Math.PI / 2);
  prop.rotateX(kind === "hammer" ? -0.25 : 0.32);
  prop.updateMatrixWorld(true);
  const laid = new THREE.Box3().setFromObject(prop).getSize(new THREE.Vector3());
  prop.scale.multiplyScalar(length / Math.max(laid.x, laid.y, laid.z, 0.05));
  const hand = model.getObjectByName("HandR");
  const at = new THREE.Vector3();
  if (hand) hand.getWorldPosition(at);
  else at.set(0, 1.02, 0.4);
  bob.worldToLocal(at);
  if (kind === "hammer") {
    prop.position.set(at.x, at.y + 0.12, at.z);
  } else {
    prop.position.set(0, 1.0, 0.46);
  }
  prop.userData.holster = true;
  bob.add(prop);
}

function swingBone(bone: THREE.Object3D | undefined, x: number, hang = 0): void {
  if (!bone) return;
  const rest = (bone.userData.restQ as THREE.Quaternion | undefined) ?? (bone.userData.restQ = bone.quaternion.clone());
  const extra = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, hang, 0));
  bone.quaternion.copy(rest).multiply(extra);
}

export function buildFolk(id: FolkId, name?: string): FolkRig {
  const look = folkById(id);
  const group = new THREE.Group();
  const bob = new THREE.Group();
  group.add(bob);
  const model = takeFolkModel(id, look);
  if (model) {
    bob.add(model);
    model.scale.multiplyScalar(look.build);
    adorn(model, look);
    holdPreview(bob, model, id);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff1b0 }));
    muzzle.position.set(0.2, 1.08, 0.48);
    muzzle.visible = false;
    bob.add(muzzle);
    if (name) bob.add(nameTag(name, look.tag));
    const dummy = new THREE.Group();
    return {
      group,
      bob,
      hipL: dummy,
      hipR: dummy,
      armL: dummy,
      armR: dummy,
      head: dummy,
      torso: model,
      muzzle,
      folk: id,
      bones: {
        legL: boneOf(model, "UpperLegL"),
        legR: boneOf(model, "UpperLegR"),
        shinL: boneOf(model, "LowerLegL"),
        shinR: boneOf(model, "LowerLegR"),
        armL: boneOf(model, "UpperArmL"),
        armR: boneOf(model, "UpperArmR"),
        foreL: boneOf(model, "LowerArmL"),
        foreR: boneOf(model, "LowerArmR"),
        head: boneOf(model, "Head"),
      },
    };
  }
  const shirtless = id === "rusty";
  const torsoColor = shirtless ? look.skin : look.shirt;
  const armColor = shirtless ? look.skin : look.shirt;
  const torso = mesh(bob, box, torsoColor, 0, 1.15, 0, 0.46, 0.48, 0.26);
  if (id === "rusty") {
    mesh(bob, box, look.shirt, -0.12, 1.22, 0.02, 0.08, 0.42, 0.08);
    mesh(bob, box, look.shirt, 0.12, 1.22, 0.02, 0.08, 0.42, 0.08);
    mesh(bob, box, look.pants, 0, 0.95, 0, 0.5, 0.12, 0.3);
  }
  if (id === "dale") mesh(bob, box, look.extra, 0, 1.22, 0.12, 0.16, 0.16, 0.04);
  const head = new THREE.Group();
  head.position.set(0, 1.52, 0);
  bob.add(head);
  mesh(head, sphere, look.skin, 0, 0.16, 0, 0.2, 0.22, 0.2);
  mesh(head, sphere, 0xf4efe6, -0.07, 0.18, 0.16, 0.045, 0.03, 0.02);
  mesh(head, sphere, 0xf4efe6, 0.07, 0.18, 0.16, 0.045, 0.03, 0.02);
  mesh(head, sphere, 0x1a120c, -0.07, 0.18, 0.175, 0.02, 0.02, 0.015);
  mesh(head, sphere, 0x1a120c, 0.07, 0.18, 0.175, 0.02, 0.02, 0.015);
  if (id === "boone") mesh(head, sphere, look.hair, 0, 0.02, 0.1, 0.16, 0.12, 0.12);
  if (id === "rusty") mesh(head, sphere, look.hair, 0, 0.12, -0.12, 0.16, 0.2, 0.16);
  if (id === "dale") {
    mesh(head, box, look.hat, 0, 0.36, 0.02, 0.24, 0.1, 0.24);
    mesh(head, box, look.hat, 0, 0.3, 0.16, 0.26, 0.04, 0.12);
  } else if (id === "boone") {
    mesh(head, box, look.hat, 0, 0.36, 0, 0.24, 0.1, 0.24);
  } else if (id === "wyatt") {
    mesh(head, cyl, look.hat, 0, 0.4, 0, 0.16, 0.14, 0.16);
    mesh(head, cyl, look.hat, 0, 0.32, 0, 0.34, 0.04, 0.34);
    mesh(head, box, look.extra, 0, 0.16, 0.16, 0.2, 0.05, 0.04);
  } else {
    mesh(head, sphere, look.hair, 0, 0.28, 0, 0.18, 0.1, 0.18);
  }
  const hipL = limb(bob, look.pants, -0.12, 0.92, 0.42, 0.09);
  const hipR = limb(bob, look.pants, 0.12, 0.92, 0.42, 0.09);
  mesh(hipL, box, look.boots, 0, -0.46, 0.04, 0.12, 0.1, 0.18);
  mesh(hipR, box, look.boots, 0, -0.46, 0.04, 0.12, 0.1, 0.18);
  const armL = limb(bob, armColor, -0.32, 1.32, 0.4, 0.07);
  const armR = limb(bob, armColor, 0.32, 1.32, 0.4, 0.07);
  mesh(armR, box, 0x2a2a28, 0, -0.48, 0.16, 0.08, 0.08, 0.28);
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff1b0 }));
  muzzle.position.set(0, -0.62, 0.28);
  muzzle.visible = false;
  armR.add(muzzle);
  if (name) bob.add(nameTag(name, look.tag));
  return { group, bob, hipL, hipR, armL, armR, head, torso, muzzle, folk: id };
}

export function poseFolk(rig: FolkRig, time: number, opts: { moving: boolean; airborne: boolean; down: boolean; firing?: boolean; reviving?: boolean; hold?: boolean }): void {
  rig.muzzle.visible = !!opts.firing && !opts.down && !opts.reviving;
  if (opts.reviving) {
    rig.bob.rotation.x = 1.15;
    rig.bob.position.y = -0.55;
    rig.armL.rotation.x = 1.15;
    rig.armR.rotation.x = 1.25;
    rig.armL.rotation.z = 0.3;
    rig.armR.rotation.z = -0.3;
    return;
  }
  if (opts.down) {
    rig.bob.rotation.set(0, 0, 0);
    rig.bob.position.y = 0;
    rig.bob.traverse((obj) => {
      if (obj.userData.holster) obj.visible = false;
    });
    swingBone(rig.bones?.armL, -1.25);
    swingBone(rig.bones?.armR, 0.55);
    swingBone(rig.bones?.foreL, -1.15);
    swingBone(rig.bones?.foreR, 0.25);
    swingBone(rig.bones?.legL, 0.45);
    swingBone(rig.bones?.legR, 0.7);
    swingBone(rig.bones?.shinL, 1.05);
    swingBone(rig.bones?.shinR, 1.15);
    swingBone(rig.bones?.head, 0.35);
    rig.hipL.rotation.x = 0.55;
    rig.hipR.rotation.x = 0.8;
    rig.armL.rotation.set(-0.9, 0, 0.15);
    rig.armR.rotation.set(0.35, 0, -0.2);
    return;
  }
  rig.bob.traverse((obj) => {
    if (obj.userData.holster) obj.visible = true;
  });
  if (opts.hold) {
    rig.bob.rotation.set(0, 0, 0);
    rig.bob.position.y = 0;
    return;
  }
  const mixer = rig.torso.userData.mixer as THREE.AnimationMixer | undefined;
  const actions = rig.torso.userData.actions as Record<string, THREE.AnimationAction> | undefined;
  if (mixer && actions) {
    const key = opts.down ? "Death" : opts.moving ? "Walk" : "Idle";
    playClip(actions, key, key === "Death");
    const prev = (rig.group.userData.t as number) ?? time;
    mixer.update(Math.min(0.05, Math.max(0, time - prev)));
    rig.group.userData.t = time;
    rig.bob.rotation.x = 0;
    rig.bob.position.y = opts.down ? 0.05 : 0;
    return;
  }
  if (rig.bones) {
    if (opts.down) {
      rig.bob.position.y = 0.15;
      rig.bob.rotation.x = 1.15;
      swingBone(rig.bones.legL, 0.2);
      swingBone(rig.bones.legR, -0.2);
      swingBone(rig.bones.armL, -0.4);
      swingBone(rig.bones.armR, 0.5);
      return;
    }
    rig.bob.rotation.x = opts.moving ? 0.08 : 0;
    const swing = opts.airborne ? -0.7 : opts.moving ? Math.sin(time * 9) * 0.7 : Math.sin(time * 1.6) * 0.05;
    rig.bob.position.y = opts.moving ? Math.abs(Math.sin(time * 9)) * 0.06 : 0;
    swingBone(rig.bones.legL, swing * 0.35);
    swingBone(rig.bones.legR, -swing * 0.35);
    swingBone(rig.bones.armL, -1.5 + swing * 0.4);
    swingBone(rig.bones.armR, -1.5 - swing * 0.4);
    swingBone(rig.bones.head, -swing * 0.08);
    return;
  }
  if (opts.down) {
    rig.bob.rotation.x = 0;
    rig.bob.position.y = 0;
    rig.hipL.rotation.x = 0.4;
    rig.hipR.rotation.x = -0.2;
    rig.armL.rotation.x = -0.6;
    rig.armR.rotation.x = 0.4;
    rig.armR.rotation.z = 0.4;
    rig.head.rotation.x = 0.4;
    return;
  }
  rig.armR.rotation.z = 0;
  const breathe = 1 + Math.sin(time * 2.2) * 0.015;
  rig.torso.scale.y = (opts.moving ? 0.48 : 0.48) * breathe;
  if (opts.airborne) {
    rig.bob.rotation.x = 0;
    rig.bob.position.y = 0;
    rig.hipL.rotation.x = -0.8;
    rig.hipR.rotation.x = -0.7;
    rig.armL.rotation.x = -0.4;
    rig.armR.rotation.x = opts.firing ? -1.55 : -1.05;
    rig.armR.rotation.z = opts.firing ? -0.18 : 0;
    rig.head.rotation.x = -0.15;
    return;
  }
  const swing = opts.moving ? Math.sin(time * 9) * 0.95 : Math.sin(time * 1.6) * 0.05;
  rig.bob.position.y = opts.moving ? Math.abs(Math.sin(time * 9)) * 0.08 : 0;
  rig.bob.rotation.x = opts.moving ? 0.12 : 0;
  rig.hipL.rotation.x = swing;
  rig.hipR.rotation.x = -swing;
  rig.armL.rotation.x = -swing * 0.8;
  rig.armR.rotation.x = -1.05 + Math.sin(time * (opts.moving ? 9 : 1.6)) * 0.04;
  rig.head.rotation.x = -swing * 0.08;
  if (opts.firing) {
    rig.armR.rotation.x = -1.55;
    rig.armR.rotation.z = -0.18;
    rig.head.rotation.x = -0.08;
  }
}

function nameTag(name: string, css: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (g) {
    g.fillStyle = "rgba(12,8,16,0.72)";
    g.fillRect(16, 8, 224, 48);
    g.fillStyle = css;
    g.fillRect(16, 8, 8, 48);
    g.fillStyle = "#fff3df";
    g.font = "700 28px sans-serif";
    g.textAlign = "center";
    g.fillText(name, 136, 42);
  }
  const tex = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.position.y = 2.15;
  sprite.scale.set(1.5, 0.38, 1);
  return sprite;
}

export function disposeFolk(rig: FolkRig): void {
  rig.muzzle.geometry.dispose();
  rig.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) (mesh.material as THREE.Material).dispose();
    const sprite = obj as THREE.Sprite;
    if (sprite.isSprite) {
      sprite.material.map?.dispose();
      sprite.material.dispose();
    }
  });
}

export function sleeveColors(id: FolkId): { sleeve: number; skin: number } {
  const look = folkById(id);
  return { sleeve: id === "rusty" ? look.skin : look.shirt, skin: look.skin };
}
