import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { EnemyKind } from "./balance";
import { createAnthro } from "./anthro";
import { spawnTripo } from "./tripo";
import type { FolkId } from "./folk";
import type { WeaponId } from "./balance";

const loader = new GLTFLoader();
const cache = new Map<string, GLTF>();

export const TRIPO: Record<EnemyKind, string> = {
  fox: "./assets/characters/fox.glb",
  bear: "./assets/characters/bear.glb",
  thrower: "./assets/characters/raccoon.glb",
  cat: "./assets/characters/fox.glb",
  chud: "./assets/characters/chud.glb",
  nyx: "./assets/characters/fox.glb",
};

export const MODEL = {
  fox: TRIPO.fox,
  bear: TRIPO.bear,
  thrower: TRIPO.thrower,
  cat: TRIPO.cat,
  chud: TRIPO.chud,
  nyx: TRIPO.nyx,
  folk: "./assets/people/farmer.glb",
  sidearm: "./assets/guns/pistol.glb",
  smg: "./assets/guns/smg.glb",
  shotgun: "./assets/guns/shotgun.glb",
  rifle: "./assets/guns/rifle.glb",
  palm: "./assets/props/palm.glb",
  rock: "./assets/props/rock.glb",
  crate: "./assets/props/crate.glb",
  log: "./assets/props/log.glb",
  bags: "./assets/props/bags.glb",
  barrel: "./assets/props/barrel.glb",
  fence: "./assets/props/fence.glb",
  dead: "./assets/props/deadtree.glb",
  bush: "./assets/props/bush.glb",
} as const;

export type CoverId = "crate" | "rock" | "log" | "bags" | "barrel" | "fence";

const ALL = [...new Set(Object.values(MODEL))];

export async function preloadModels(onProgress?: (done: number, total: number) => void): Promise<void> {
  let done = 0;
  await Promise.all(
    ALL.map(async (url) => {
      try {
        cache.set(url, await loader.loadAsync(url));
      } catch {
        /* missing file falls back to the built-in mesh */
      } finally {
        done += 1;
        onProgress?.(done, ALL.length);
      }
    }),
  );
  await preloadTextures();
}

const textures: Record<string, THREE.Texture> = {};

async function preloadTextures(): Promise<void> {
  const texLoader = new THREE.TextureLoader();
  const files: [string, string, boolean][] = [
    ["sand", "./assets/textures/sand_color.jpg", true],
    ["sandN", "./assets/textures/sand_normal.jpg", false],
    ["sandR", "./assets/textures/sand_rough.jpg", false],
    ["wood", "./assets/textures/wood_color.jpg", true],
    ["woodN", "./assets/textures/wood_normal.jpg", false],
    ["woodR", "./assets/textures/wood_rough.jpg", false],
  ];
  await Promise.all(
    files.map(async ([key, url, srgb]) => {
      try {
        const tex = await texLoader.loadAsync(url);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        textures[key] = tex;
      } catch {
        /* generated fallback stays */
      }
    }),
  );
}

function tiled(src: THREE.Texture | undefined, repeatX: number, repeatY: number): THREE.Texture | undefined {
  if (!src) return undefined;
  const tex = src.clone();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export function surfaceMaterial(
  kind: "sand" | "wood",
  repeatX: number,
  repeatY: number,
  color = 0xffffff,
): THREE.MeshStandardMaterial | null {
  const map = tiled(textures[kind], repeatX, repeatY);
  if (!map) return null;
  const normal = tiled(textures[kind === "sand" ? "sandN" : "woodN"], repeatX, repeatY);
  const rough = tiled(textures[kind === "sand" ? "sandR" : "woodR"], repeatX, repeatY);
  return new THREE.MeshStandardMaterial({
    map,
    normalMap: normal,
    roughnessMap: kind === "sand" ? null : rough,
    color,
    roughness: kind === "sand" ? 0.97 : 0.88,
    metalness: 0,
    envMapIntensity: kind === "sand" ? 0.04 : 0.15,
  });
}

export function dressMap(id: string, group: THREE.Group): void {
  const add = (name: keyof typeof MODEL, x: number, z: number, height: number, rot = 0) => {
    const obj = takeProp(name, height);
    if (!obj) return;
    obj.position.set(x, 0, z);
    obj.rotation.y = rot;
    group.add(obj);
  };
  if (id === "beach") {
    for (const [x, z, h] of [
      [6, 9, 5.2],
      [13, 3, 4.4],
      [-1.5, 11, 5.6],
      [15, -6, 4],
      [-16, 8, 4.8],
      [9, -13, 4.6],
      [-24, -8, 4.4],
      [24, 12, 4.8],
      [-18, 16, 4],
    ] as const) {
      add("palm", x, z, h, x * 0.2);
    }
    add("rock", 4.2, 6.4, 0.7, 0.4);
    add("rock", 16.4, -4, 1.1, 1.2);
    add("rock", -12, 6, 0.85);
    add("crate", 3.4, -1.2, 0.72, 0.3);
    add("crate", -6.4, 2.4, 0.62, 1.1);
    add("rock", -2.2, -4.5, 0.55, 0.8);
    const boardMat = new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.45 });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 1.5), boardMat);
    board.position.set(7.2, 0.35, 5.4);
    board.rotation.z = 0.4;
    board.rotation.y = 0.6;
    group.add(board);
    const wood = surfaceMaterial("wood", 3, 1, 0xc49a62);
    if (wood) {
      const shack = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.4, 0.08), wood);
      shack.position.set(-8, 1.3, 3.72);
      group.add(shack);
      const span = (horizontal: boolean, gaps: number[], from: number, to: number, fixed: number) => {
        const cuts = [-1e9, ...gaps, 1e9];
        for (let i = 0; i < cuts.length - 1; i++) {
          const a = Math.max(from, cuts[i] + 1.8);
          const b = Math.min(to, cuts[i + 1] - 1.8);
          if (b - a < 0.4) continue;
          const len = b - a;
          const mid = (a + b) / 2;
          const panel = new THREE.Mesh(
            new THREE.BoxGeometry(horizontal ? len : 0.08, 2.2, horizontal ? 0.08 : len),
            wood,
          );
          panel.position.set(horizontal ? mid : fixed, 1.15, horizontal ? fixed : mid);
          group.add(panel);
        }
      };
      span(true, [-22, -8, 26], -30, 30, -27.3);
      span(false, [-16, 0, 16], -26, 20, -31.3);
      span(false, [-14, 18], -26, 20, 31.3);
    }
  } else if (id === "swamp") {
    const reedMat = new THREE.MeshStandardMaterial({ color: 0x3d6a3a, roughness: 0.8 });
    for (const [x, z] of [
      [3.2, 4],
      [4.1, 6.5],
      [-3.4, -5],
      [-4.2, 7],
      [7, -3],
      [-7.5, 2.5],
      [5.5, -8],
    ] as const) {
      for (let i = 0; i < 4; i++) {
        const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.1, 4), reedMat);
        reed.position.set(x + i * 0.18, 0.55, z + (i % 2) * 0.16);
        reed.rotation.z = (i - 1.5) * 0.08;
        group.add(reed);
      }
    }
    add("dead", 8, -6, 5.2, 0.4);
    add("dead", -10, 8, 4.6, 1.7);
    add("dead", 14, 4, 4.2);
    add("bush", 2, 6, 0.9, 0.2);
    add("bush", -4, -3, 0.7, 1);
    add("bush", 6, 12, 0.8);
    add("rock", -6, 4, 0.6);
  } else {
    add("crate", 4, -3, 0.7, 0.5);
    add("crate", -5, 2, 0.55, 1.4);
    const bar = surfaceMaterial("wood", 3, 1, 0x2a2034);
    if (bar) {
      bar.roughness = 1;
      bar.roughnessMap = null;
      bar.envMapIntensity = 0;
      bar.color.setHex(0x6a4888);
      const booth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 1.1), bar);
      booth.position.set(0, 0.55, -6);
      group.add(booth);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.05, 0.7), bar);
      counter.position.set(-6, 0.52, 2);
      group.add(counter);
    }
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#3a2868";
      ctx.fillRect(0, 0, 128, 128);
      ctx.strokeStyle = "#6a48a0";
      ctx.lineWidth = 3;
      ctx.strokeRect(2, 2, 124, 124);
    }
    const tiles = new THREE.CanvasTexture(canvas);
    tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping;
    tiles.repeat.set(10, 8);
    tiles.colorSpace = THREE.SRGBColorSpace;
    const tileMat = new THREE.MeshStandardMaterial({
      map: tiles,
      color: 0xffffff,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(40, 32), tileMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.05;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

function fitHeight(object: THREE.Object3D, height: number): void {
  object.updateMatrixWorld(true);
  object.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    const skinned = mesh as THREE.SkinnedMesh;
    skinned.skeleton?.update();
  });
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const h = Math.max(0.001, size.y);
  object.scale.multiplyScalar(height / h);
  object.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(object);
  object.position.y -= fitted.min.y;
}

export interface SkinnedEnemy {
  object: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
}

const FUR: Record<EnemyKind, Record<string, number>> = {
  fox: { main: 0xf27d22, main_light: 0xffe6cf, grey: 0xd08a45, black: 0x2a1c14, eyes: 0x1a120c },
  bear: { main: 0x8d5a34, muzzle: 0xf0d2b0, hooves: 0x3a2418, main_light: 0xc4956a, horns: 0x6b5344, eye_white: 0xfff8ee, eye_black: 0x1a120c },
  thrower: { main: 0x9aa0aa, main_light: 0xf2f3f6, eyes_black: 0x111111, nose: 0x1c1c22 },
  cat: { material: 0x6a5c78, "material.001": 0xf4f1f6, "material.003": 0xf7f4f8, "material.006": 0x3a3344, "material.002": 0x1a120c },
  chud: { main: 0xe7b48a, muzzle: 0xffe0c4, hooves: 0x6a4030, main_light: 0xf0c8a4, horns: 0x5c4034, eye_white: 0xfff8ee, eye_black: 0x1a120c },
  nyx: { main: 0x2a2438, main_light: 0x4a4060, eyes_black: 0xb388ff, nose: 0x1a1424 },
};

function furTint(kind: EnemyKind, name: string): number | undefined {
  const table = FUR[kind];
  const key = name.toLowerCase();
  if (table[key]) return table[key];
  if (key.includes("eye") && key.includes("white")) return table.eye_white;
  if (key.includes("eye")) return table.eyes ?? table.eyes_black ?? table.eye_black;
  if (key.includes("muzzle")) return table.muzzle ?? table.main_light;
  if (key.includes("hoof") || key.includes("horn")) return table.hooves ?? table.horns;
  if (key.includes("light")) return table.main_light;
  if (key.includes("grey") || key.includes("gray")) return table.grey;
  if (key.includes("black") || key.includes("nose")) return table.black ?? table.nose;
  return table.main;
}

function cloth(mat: THREE.Material, kind: EnemyKind): void {
  const std = mat as THREE.MeshStandardMaterial;
  if (!std.isMeshStandardMaterial || !std.color) return;
  std.metalness = 0;
  std.roughness = 0.78;
  std.envMapIntensity = 0.22;
  const tint = furTint(kind, std.name || "");
  if (tint) std.color.setHex(tint);
  if (kind === "nyx" && (std.name || "").toLowerCase().includes("eye")) {
    std.emissive.setHex(0xb388ff);
    std.emissiveIntensity = 0.9;
  }
}

function wear(kind: EnemyKind, object: THREE.Object3D): void {
  const head = object.getObjectByName("Head") ?? object.getObjectByName("Neck3") ?? object.getObjectByName("Neck2");
  if (!head) return;
  head.updateWorldMatrix(true, false);
  const scale = new THREE.Vector3();
  head.getWorldScale(scale);
  const unit = 0.16 / (scale.x || 1);
  const bit = (color: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.02 }),
    );
    mesh.scale.set(sx * unit, sy * unit, sz * unit);
    mesh.position.set(x * unit, y * unit, z * unit);
    mesh.castShadow = true;
    head.add(mesh);
  };
  if (kind === "fox") bit(0xc4452d, 0, -0.35, 0.15, 1.3, 0.28, 1.2);
  else if (kind === "bear") bit(0x5c3a24, 0, -0.45, 0.1, 1.5, 0.32, 1.4);
  else if (kind === "thrower") {
    bit(0x1c1e24, 0, 0.05, 0.55, 1.15, 0.28, 0.2);
    bit(0x3a6b3a, 0, -0.4, 0.2, 1.2, 0.22, 1.1);
  } else if (kind === "cat") bit(0xff8fab, 0, -0.25, 0.35, 0.9, 0.18, 0.9);
  else if (kind === "chud") {
    bit(0xc23b4a, 0, 0.95, -0.15, 1.5, 0.38, 1.45);
    bit(0xc23b4a, 0, 0.78, -0.55, 1.15, 0.16, 0.7);
    bit(0xe7b48a, -0.7, 0.35, 0, 0.45, 0.7, 0.28);
    bit(0xe7b48a, 0.7, 0.35, 0, 0.45, 0.7, 0.28);
  } else bit(0x241830, 0, -0.2, 0.2, 1.25, 0.2, 1.15);
}

export function takeEnemyModel(kind: EnemyKind, height: number): SkinnedEnemy | null {
  const tripo = cache.get(TRIPO[kind]);
  if (tripo) return spawnTripo(kind, tripo, height);
  try {
    const custom = createAnthro(kind);
    fitHeight(custom.object, height);
    return custom;
  } catch {
    /* generated mesh failed; the CC0 animal remains */
  }
  const gltf = cache.get(MODEL[kind]);
  if (!gltf) return null;
  const object = cloneSkinned(gltf.scene);
  fitHeight(object, height);
  if (kind === "chud") {
    const s = object.scale.x || 1;
    const belly = new THREE.Mesh(
      new THREE.SphereGeometry(1, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0xf0c49a, roughness: 0.72, metalness: 0 }),
    );
    belly.scale.set(1.35 / s, 1.15 / s, 1.25 / s);
    belly.position.set(0, 0.95 / s, 0.42 / s);
    const tank = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.7 }),
    );
    tank.scale.set(1.15 / s, 0.7 / s, 0.55 / s);
    tank.position.set(0, 1.25 / s, 0.15 / s);
    object.add(tank);
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(1, 1, 6),
      new THREE.MeshStandardMaterial({ color: 0xe7b48a, roughness: 0.75 }),
    );
    tail.scale.set(0.22 / s, 0.55 / s, 0.22 / s);
    tail.position.set(0, 0.7 / s, -0.7 / s);
    tail.rotation.x = Math.PI / 2.4;
    object.add(tail);
    belly.castShadow = true;
    object.add(belly);
  }
  object.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = mats.map((m) => {
      const next = m.clone();
      cloth(next, kind);
      return next;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  });
  wear(kind, object);
  const mixer = new THREE.AnimationMixer(object);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const clip of gltf.animations) {
    const short = clip.name.split("|").pop() || clip.name;
    actions[short] = mixer.clipAction(clip);
  }
  return { object, mixer, actions };
}

export function takeFolkModel(_id: FolkId, colors: { shirt: number; pants: number; skin: number; hat: number }): THREE.Object3D | null {
  const gltf = cache.get(MODEL.folk);
  if (!gltf) return null;
  const object = cloneSkinned(gltf.scene);
  fitHeight(object, 1.75);
  object.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std.color) continue;
      const name = (std.name || "").toLowerCase();
      const tint =
        name === "main2" || name.includes("brown")
          ? colors.pants
          : name.includes("light") || name.includes("skin")
            ? colors.skin
            : name === "main" || name.includes("blue") || name.includes("red") || name === "beige"
              ? colors.shirt
              : name.includes("eye")
                ? 0x1a120c
                : 0;
      const next = std.clone();
      next.metalness = 0;
      next.roughness = 0.62;
      next.envMapIntensity = 0.25;
      if (tint) next.color = new THREE.Color(tint);
      mesh.material = next;
    }
  });
  const mixer = new THREE.AnimationMixer(object);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const clip of gltf.animations) {
    const short = clip.name.split("|").pop() || "";
    if (["Idle", "Walk", "Run", "Death"].includes(short)) actions[short] = mixer.clipAction(clip);
  }
  if (Object.keys(actions).length) {
    object.userData.mixer = mixer;
    object.userData.actions = actions;
  }
  object.userData.folk = _id;
  return object;
}

function armBone(name: string, side: "R" | "L"): boolean {
  return (name.endsWith(`.${side}`) || name.endsWith(side)) && /Arm|Hand/.test(name);
}

function clipArmGeometry(mesh: THREE.SkinnedMesh, side: "R" | "L"): THREE.BufferGeometry | null {
  const geo = mesh.geometry;
  const index = geo.getIndex();
  const skinIndex = geo.getAttribute("skinIndex");
  const skinWeight = geo.getAttribute("skinWeight");
  if (!index || !skinIndex || !skinWeight) return null;
  const bones = mesh.skeleton.bones;
  const weightOnArm = (vertex: number) => {
    let sum = 0;
    for (let k = 0; k < skinIndex.itemSize; k++) {
      const bone = skinIndex.getComponent(vertex, k);
      if (armBone(bones[bone]?.name ?? "", side)) sum += skinWeight.getComponent(vertex, k);
    }
    return sum;
  };
  const groups = geo.groups.length ? geo.groups : [{ start: 0, count: index.count, materialIndex: 0 }];
  const kept: { a: number; b: number; c: number; mat: number }[] = [];
  for (const group of groups) {
    for (let i = group.start; i < group.start + group.count; i += 3) {
      const a = index.getX(i);
      const b = index.getX(i + 1);
      const c = index.getX(i + 2);
      const onArm = [weightOnArm(a), weightOnArm(b), weightOnArm(c)].filter((w) => w > 0.55).length;
      if (onArm >= 2) {
        kept.push({ a, b, c, mat: group.materialIndex ?? 0 });
      }
    }
  }
  if (!kept.length) return null;
  const remap = new Map<number, number>();
  const order: number[] = [];
  const indices: number[] = [];
  const mats: number[] = [];
  for (const tri of kept) {
    for (const vertex of [tri.a, tri.b, tri.c]) {
      let next = remap.get(vertex);
      if (next == null) {
        next = order.length;
        remap.set(vertex, next);
        order.push(vertex);
      }
      indices.push(next);
    }
    mats.push(tri.mat);
  }
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv", "skinIndex", "skinWeight"]) {
    const attr = geo.getAttribute(name);
    if (!attr) continue;
    const Ctor = attr.array.constructor as new (length: number) => typeof attr.array;
    const arr = new Ctor(order.length * attr.itemSize);
    for (let i = 0; i < order.length; i++) {
      for (let k = 0; k < attr.itemSize; k++) arr[i * attr.itemSize + k] = attr.getComponent(order[i], k);
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, attr.itemSize, attr.normalized));
  }
  out.setIndex(indices);
  let cursor = 0;
  for (let i = 0; i < mats.length; ) {
    const mat = mats[i];
    let j = i;
    while (j < mats.length && mats[j] === mat) j += 1;
    out.addGroup(cursor, (j - i) * 3, mat);
    cursor += (j - i) * 3;
    i = j;
  }
  return out;
}

/** First-person arm cut from the CC0 farmer, posed so the hand sits at the group origin. */
export function takeViewArm(side: "R" | "L", colors: { skin: number; shirt: number }): THREE.Group | null {
  const gltf = cache.get(MODEL.folk);
  if (!gltf) return null;
  const object = cloneSkinned(gltf.scene);
  const sign = side === "R" ? 1 : -1;
  const upper = object.getObjectByName(`UpperArm.${side}`);
  const lower = object.getObjectByName(`LowerArm.${side}`);
  const hand = object.getObjectByName(`Hand.${side}`);
  if (upper) upper.rotation.set(-0.9, 0.15 * sign, 1.15 * sign);
  if (lower) lower.rotation.set(0, 0, -0.85 * sign);
  if (hand) hand.rotation.set(0.35, 0.2 * sign, 0.15 * sign);
  object.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh) mesh.skeleton.update();
  });
  object.updateMatrixWorld(true);
  const drop: THREE.Object3D[] = [];
  object.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !/Body/.test(mesh.name)) drop.push(mesh);
  });
  drop.forEach((obj) => obj.removeFromParent());
  object.traverse((obj) => {
    const mesh = obj as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const next = clipArmGeometry(mesh, side);
    if (!next) {
      mesh.visible = false;
      return;
    }
    mesh.geometry = next;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const tinted = list.map((mat) => {
      const std = (mat as THREE.MeshStandardMaterial).clone();
      const name = (std.name || "").toLowerCase();
      std.metalness = 0;
      std.roughness = name.includes("skin") || name.includes("beige") ? 0.72 : 0.62;
      std.envMapIntensity = 0.2;
      if (name.includes("skin") || name.includes("beige")) std.color = new THREE.Color(colors.skin);
      else if (!name.includes("eye")) std.color = new THREE.Color(colors.shirt);
      return std;
    });
    mesh.material = Array.isArray(mesh.material) ? tinted : tinted[0];
  });
  object.updateMatrixWorld(true);
  object.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) skinned.skeleton.update();
  });
  const handAt = new THREE.Vector3();
  if (hand) hand.getWorldPosition(handAt);
  const wrap = new THREE.Group();
  object.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh;
    if (!skinned.isSkinnedMesh || !skinned.visible) return;
    const baked = bakeArm(skinned, handAt);
    if (!baked) return;
    baked.computeBoundingBox();
    const center = baked.boundingBox?.getCenter(new THREE.Vector3()) ?? new THREE.Vector3();
    baked.translate(-center.x, -center.y, -center.z);
    const list = Array.isArray(skinned.material) ? skinned.material : [skinned.material];
    const mesh = new THREE.Mesh(baked, list.length > 1 ? list : list[0]);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    wrap.add(mesh);
  });
  wrap.rotation.set(0.4, 0.6 * sign, 1.2 * sign);
  wrap.scale.setScalar(0.55);
  return wrap.children.length ? wrap : null;
}

function bakeArm(mesh: THREE.SkinnedMesh, origin: THREE.Vector3): THREE.BufferGeometry | null {
  const src = mesh.geometry;
  const pos = src.getAttribute("position");
  const normal = src.getAttribute("normal");
  const uv = src.getAttribute("uv");
  const skinIndex = src.getAttribute("skinIndex");
  const skinWeight = src.getAttribute("skinWeight");
  if (!pos || !skinIndex || !skinWeight) return null;
  mesh.skeleton.update();
  const bones = mesh.skeleton.boneMatrices;
  const bind = mesh.bindMatrix;
  const bindInv = mesh.bindMatrixInverse;
  const world = mesh.matrixWorld;
  const outPos = new Float32Array(pos.count * 3);
  const outN = normal ? new Float32Array(pos.count * 3) : null;
  const v = new THREE.Vector3();
  const acc = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const accN = new THREE.Vector3();
  const m = new THREE.Matrix4();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(bind);
    acc.set(0, 0, 0);
    accN.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = skinWeight.getComponent(i, k);
      if (w === 0) continue;
      m.fromArray(bones, skinIndex.getComponent(i, k) * 16);
      acc.add(tmp.copy(v).applyMatrix4(m).multiplyScalar(w));
      if (normal) accN.add(tmp.copy(nrm.fromBufferAttribute(normal as THREE.BufferAttribute, i)).transformDirection(m).multiplyScalar(w));
    }
    acc.applyMatrix4(bindInv).applyMatrix4(world).sub(origin);
    outPos[i * 3] = acc.x;
    outPos[i * 3 + 1] = acc.y;
    outPos[i * 3 + 2] = acc.z;
    if (outN) {
      accN.normalize();
      outN[i * 3] = accN.x;
      outN[i * 3 + 1] = accN.y;
      outN[i * 3 + 2] = accN.z;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(outPos, 3));
  if (outN) geo.setAttribute("normal", new THREE.BufferAttribute(outN, 3));
  if (uv) geo.setAttribute("uv", uv.clone());
  if (src.index) geo.setIndex(src.index.clone());
  for (const group of src.groups) geo.addGroup(group.start, group.count, group.materialIndex ?? 0);
  return geo;
}

/** Cover mesh scaled to `height`, centered on x/z, sitting on y = 0. Collider should use its bounds. */
export function takeCover(id: CoverId, w: number, h: number, d: number): THREE.Object3D | null {
  const gltf = cache.get(MODEL[id]);
  if (!gltf) return null;
  const object = gltf.scene.clone(true);
  object.rotation.set(0, 0, 0);
  object.position.set(0, 0, 0);
  object.scale.set(1, 1, 1);
  object.updateMatrixWorld(true);
  const raw = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
  if ((raw.x >= raw.z) !== (w >= d)) object.rotation.y = Math.PI / 2;
  object.updateMatrixWorld(true);
  const turned = new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3());
  const fit = Math.min(w / Math.max(0.001, turned.x), h / Math.max(0.001, turned.y), d / Math.max(0.001, turned.z));
  object.scale.setScalar(fit);
  object.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(object);
  object.position.x -= (fitted.min.x + fitted.max.x) / 2;
  object.position.z -= (fitted.min.z + fitted.max.z) / 2;
  object.position.y -= fitted.min.y;
  object.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  });
  return object;
}

export function takeGunModel(id: WeaponId): THREE.Object3D | null {
  const gltf = cache.get(MODEL[id]);
  if (!gltf) return null;
  const object = gltf.scene.clone(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const longest = Math.max(size.x, size.y, size.z) || 1;
  object.scale.multiplyScalar(0.42 / longest);
  object.rotation.y = Math.PI / 2;
  object.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.frustumCulled = false;
  });
  return object;
}

export function takeProp(name: keyof typeof MODEL, height: number): THREE.Object3D | null {
  const gltf = cache.get(MODEL[name]);
  if (!gltf) return null;
  const object = gltf.scene.clone(true);
  fitHeight(object, height);
  object.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) mesh.castShadow = true;
  });
  return object;
}

const CLIP: Record<string, string[]> = {
  Death: ["Death"],
  Hit: ["Hit", "Idle_HitReact_Left", "Idle_HitReact_Right"],
  Attack: ["Attack"],
  Gallop: ["Gallop", "Run"],
  Walk: ["Walk", "Walking"],
  Idle: ["Idle", "Idle_2"],
};

export function playClip(actions: Record<string, THREE.AnimationAction>, key: string, once = false): void {
  const names = CLIP[key] ?? [key];
  const next = names.map((name) => actions[name]).find(Boolean);
  if (!next) return;
  for (const action of Object.values(actions)) {
    if (action !== next && action.isRunning()) action.fadeOut(0.12);
  }
  // A clip that is still "running" while it fades out used to be ignored. The
  // caller then stored that clip name and never asked again, so the weight hit
  // zero and the Mixamo bind pose (a T-pose) showed through.
  if (next.isRunning() && next.getEffectiveWeight() > 0.35) return;
  next.enabled = true;
  next.reset().setEffectiveWeight(1).play();
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
  next.clampWhenFinished = once;
}
