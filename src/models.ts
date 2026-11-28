import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { EnemyKind } from "./balance";
import type { FolkId } from "./folk";
import type { WeaponId } from "./balance";

const loader = new GLTFLoader();
const cache = new Map<string, GLTF>();

export const MODEL = {
  fox: "./assets/animals/fox.glb",
  bear: "./assets/animals/bull.glb",
  thrower: "./assets/animals/wolf.glb",
  cat: "./assets/animals/husky.glb",
  chud: "./assets/animals/bull.glb",
  nyx: "./assets/animals/wolf.glb",
  folk: "./assets/people/farmer.glb",
  sidearm: "./assets/guns/pistol.glb",
  smg: "./assets/guns/revolver.glb",
  shotgun: "./assets/guns/shotgun.glb",
  rifle: "./assets/guns/shotgun.glb",
  palm: "./assets/props/palm.glb",
  rock: "./assets/props/rock.glb",
  crate: "./assets/props/crate.glb",
  dead: "./assets/props/deadtree.glb",
  bush: "./assets/props/bush.glb",
} as const;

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
    roughnessMap: rough,
    color,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.12,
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
    const bar = surfaceMaterial("wood", 3, 1, 0x6a3a28);
    if (bar) {
      const booth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.1, 1.1), bar);
      booth.position.set(0, 0.55, -6);
      group.add(booth);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.05, 0.7), bar);
      counter.position.set(-6, 0.52, 2);
      group.add(counter);
    }
    const floor = surfaceMaterial("wood", 6, 6, 0x100c16);
    if (floor) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(36, 28), floor);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.08;
      group.add(mesh);
    }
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

export function takeEnemyModel(kind: EnemyKind, height: number): SkinnedEnemy | null {
  const gltf = cache.get(MODEL[kind]);
  if (!gltf) return null;
  const object = cloneSkinned(gltf.scene);
  fitHeight(object, height);
  object.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = true;
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
    mesh.frustumCulled = false;
  });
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
        name.includes("blue") || name.includes("red") || name === "beige"
          ? colors.shirt
          : name.includes("brown2")
            ? colors.hat
            : name.includes("brown")
              ? colors.pants
              : name.includes("skin")
                ? colors.skin
                : 0;
      if (!tint) continue;
      const next = std.clone();
      next.color = new THREE.Color(tint);
      mesh.material = next;
    }
  });
  object.userData.folk = _id;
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
  Hit: ["Idle_HitReact_Left", "Idle_HitReact_Right"],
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
    if (action !== next && action.isRunning()) action.fadeOut(0.15);
  }
  if (next.isRunning()) return;
  next.reset().fadeIn(0.15).play();
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
  next.clampWhenFinished = once;
}
