import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { EnemyKind } from "./balance";
import type { SkinnedEnemy } from "./models";

const B = {
  hips: "mixamorigHips",
  spine: "mixamorigSpine",
  spine1: "mixamorigSpine1",
  head: "mixamorigHead",
  upL: "mixamorigLeftUpLeg",
  upR: "mixamorigRightUpLeg",
  legL: "mixamorigLeftLeg",
  legR: "mixamorigRightLeg",
  armL: "mixamorigLeftArm",
  armR: "mixamorigRightArm",
  foreL: "mixamorigLeftForeArm",
  foreR: "mixamorigRightForeArm",
} as const;

function renameBones(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) obj.name = obj.name.replace(/[:./[\]]/g, "");
  });
}

const clipCache = new Map<string, THREE.AnimationClip[]>();

function restMap(root: THREE.Object3D): Map<string, THREE.Quaternion> {
  const rests = new Map<string, THREE.Quaternion>();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const bone = obj as THREE.Bone;
    if (bone.isBone) rests.set(bone.name, bone.quaternion.clone());
  });
  return rests;
}

function track(rests: Map<string, THREE.Quaternion>, bone: string, times: number[], eulers: [number, number, number][]): THREE.QuaternionKeyframeTrack | null {
  const rest = rests.get(bone);
  if (!rest) return null;
  const q = new THREE.Quaternion();
  const delta = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const values: number[] = [];
  for (const [x, y, z] of eulers) {
    euler.set(x, y, z);
    delta.setFromEuler(euler);
    q.copy(rest).multiply(delta);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
}

function quatTrack(bone: string, times: number[], quats: THREE.Quaternion[]): THREE.QuaternionKeyframeTrack {
  const values: number[] = [];
  for (const q of quats) values.push(q.x, q.y, q.z, q.w);
  return new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, values);
}

const _wq = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _arm = new THREE.Vector3();
const _target = new THREE.Vector3();
const _drop = new THREE.Quaternion();
const _extra = new THREE.Quaternion();
const _yaw = new THREE.Quaternion();
const _worldX = new THREE.Vector3(1, 0, 0);
const _worldY = new THREE.Vector3(0, 1, 0);

function armLocal(bone: THREE.Bone, swing: number, outward = 0.32, yaw = 0): THREE.Quaternion {
  bone.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(_wq);
  bone.parent!.getWorldQuaternion(_pq);
  _arm.set(0, 1, 0).applyQuaternion(_wq);
  _target.set(0, -1, 0).addScaledVector(_arm, outward).normalize();
  _drop.setFromUnitVectors(_arm, _target);
  _extra.setFromAxisAngle(_worldX, swing);
  if (yaw !== 0) {
    _yaw.setFromAxisAngle(_worldY, yaw);
    _extra.premultiply(_yaw);
  }
  return _pq.invert().multiply(_extra).multiply(_drop).multiply(_wq).clone();
}

function armTrack(root: THREE.Object3D, name: string, times: number[], swings: number[], yaws?: number[]): THREE.QuaternionKeyframeTrack | null {
  const bone = root.getObjectByName(name) as THREE.Bone | undefined;
  if (!bone?.isBone) return null;
  return quatTrack(name, times, swings.map((swing, i) => armLocal(bone, swing, 0.32, yaws?.[i] ?? 0)));
}

function makeClips(kind: EnemyKind, root: THREE.Object3D, rests: Map<string, THREE.Quaternion>): THREE.AnimationClip[] {
  const heavy = kind === "chud";
  const leg = heavy ? 0.42 : 0.7;
  const tracks = (...items: (THREE.KeyframeTrack | null)[]) => items.filter((item): item is THREE.KeyframeTrack => !!item);
  const limpTimes = [0, 0.28, 0.55, 0.78, 1];
  const drag = (t: number) => Math.sin(t * Math.PI * 2) * 0.22;
  const step = (t: number) => Math.sin(t * Math.PI * 2);
  const walk = new THREE.AnimationClip("Walk", 1, tracks(
    track(rests, B.hips, limpTimes, limpTimes.map((t) => [step(t) * 0.04, 0, 0.12])),
    track(rests, B.spine, limpTimes, limpTimes.map((t) => [0.42, step(t) * 0.05, 0.06])),
    track(rests, B.head, limpTimes, limpTimes.map((t) => [-0.2, step(t) * 0.08, 0.04])),
    track(rests, B.upL, limpTimes, limpTimes.map((t) => [0, 0, step(t) * 0.9])),
    track(rests, B.upR, limpTimes, limpTimes.map((t) => [0, 0.15, -0.35 + drag(t)])),
    track(rests, B.legL, limpTimes, limpTimes.map((t) => [0, 0, Math.max(0, -step(t)) * 1.05])),
    track(rests, B.legR, limpTimes, limpTimes.map((t) => [0, 0, 0.55])),
    track(rests, B.foreL, limpTimes, limpTimes.map((t) => [0.85 + step(t) * 0.12, 0, 0])),
    track(rests, B.foreR, limpTimes, limpTimes.map((t) => [0.7, 0, 0])),
    armTrack(root, B.armL, limpTimes, limpTimes.map((t) => 0.42 + step(t) * 0.48), limpTimes.map((t) => -0.35 + step(t) * 0.12)),
    armTrack(root, B.armR, limpTimes, limpTimes.map((t) => 0.2 + drag(t)), limpTimes.map(() => 0.42)),
  ));
  const runT = [0, 0.15, 0.3, 0.45, 0.6];
  const rs = (t: number, amp: number, phase = 1) => Math.sin((t / 0.6) * Math.PI * 2) * amp * phase;
  const gallop = new THREE.AnimationClip("Gallop", 0.6, tracks(
    track(rests, B.hips, runT, runT.map((t) => [rs(t, heavy ? 0.16 : 0.05), 0, 0.16])),
    track(rests, B.upL, runT, runT.map((t) => [0, 0, rs(t, leg * 1.25, 1)])),
    track(rests, B.upR, runT, runT.map((t) => [0, 0, rs(t, leg * 1.25, -1)])),
    armTrack(root, B.armL, runT, runT.map((t) => rs(t, 0.85, -1))),
    armTrack(root, B.armR, runT, runT.map((t) => rs(t, 0.85, 1))),
  ));
  const attack = kind === "thrower"
    ? new THREE.AnimationClip("Attack", 0.8, tracks(
        armTrack(root, B.armR, [0, 0.24, 0.42, 0.8], [0.1, 2.35, 0.55, 0], [0, -0.15, 0.2, 0]),
        track(rests, B.spine, [0, 0.26, 0.46, 0.8], [[0, 0, 0], [0, -0.2, -0.2], [0, 0.25, 0.18], [0, 0, 0]]),
      ))
    : new THREE.AnimationClip("Attack", 0.7, tracks(
        armTrack(root, B.armR, [0, 0.16, 0.34, 0.7], [0.1, -0.55, 0.85, 0], [0.15, 0.95, -1.25, 0]),
        armTrack(root, B.armL, [0, 0.34, 0.7], [0, -0.35, 0], [0, 0.35, 0]),
        track(rests, B.spine, [0, 0.16, 0.34, 0.7], [[0, 0, 0], [0, -0.4, 0.04], [0, 0.55, 0.16], [0, 0, 0]]),
      ));
  const hit = new THREE.AnimationClip("Hit", 0.4, tracks(
    track(rests, B.spine, [0, 0.1, 0.4], [[0, 0, 0], [0, 0, -0.4], [0, 0, 0]]),
    track(rests, B.spine1, [0, 0.1, 0.4], [[0, 0, 0], [0, 0, -0.2], [0, 0, 0]]),
    track(rests, B.head, [0, 0.1, 0.4], [[0, 0, 0], [0, 0, -0.35], [0, 0, 0]]),
    armTrack(root, B.armL, [0, 0.4], [0, 0]),
    armTrack(root, B.armR, [0, 0.4], [0, 0]),
  ));
  const death = new THREE.AnimationClip("Death", 1.1, tracks(
    track(rests, B.head, [0, 0.35, 1.1], [[0, 0, 0], [0, 0, -0.4], [0, 0, -0.55]]),
    track(rests, B.spine, [0, 1.1], [[0, 0, 0], [0, 0, -0.18]]),
    armTrack(root, B.armL, [0, 0.35, 1.1], [0.05, 0.4, 0.65]),
    armTrack(root, B.armR, [0, 0.35, 1.1], [-0.05, -0.3, -0.5]),
  ));
  const idle = new THREE.AnimationClip("Idle", 2.4, tracks(
    armTrack(root, B.armL, [0, 1.2, 2.4], [0.05, -0.05, 0.05]),
    armTrack(root, B.armR, [0, 1.2, 2.4], [-0.05, 0.05, -0.05]),
    track(rests, B.spine, [0, 1.2, 2.4], [[0, 0, 0], [0, 0, 0.04], [0, 0, 0]]),
    track(rests, B.hips, [0, 1.2, 2.4], [[heavy ? 0.1 : 0, 0, 0], [heavy ? -0.1 : 0, 0, 0], [heavy ? 0.1 : 0, 0, 0]]),
  ));
  return [walk, gallop, attack, hit, death, idle];
}

function tintFur(mat: THREE.MeshStandardMaterial, tint: THREE.Color, desat: number): void {
  mat.color.setHex(0xffffff);
  const prev = mat.onBeforeCompile;
  const rgb = `${tint.r.toFixed(3)}, ${tint.g.toFixed(3)}, ${tint.b.toFixed(3)}`;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
       {
         float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
         diffuseColor.rgb = mix(diffuseColor.rgb, vec3(luma), ${desat.toFixed(2)}) * vec3(${rgb});
       }`,
    );
  };
  mat.customProgramCacheKey = () => `fur-${rgb}-${desat}`;
  mat.needsUpdate = true;
}

function dress(root: THREE.Object3D, kind: EnemyKind): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = list.map((mat) => {
      const std = (mat as THREE.MeshStandardMaterial).clone();
      std.metalness = 0;
      std.metalnessMap = null;
      std.roughness = kind === "nyx" ? 0.62 : 0.72;
      std.roughnessMap = null;
      std.envMapIntensity = 0.28;
      if (kind === "cat") tintFur(std, new THREE.Color(0xc9a4ff), 0.82);
      if (kind === "nyx") {
        tintFur(std, new THREE.Color(0x5c348c), 0.62);
        std.emissive.setHex(0x241040);
        std.emissiveIntensity = 0.4;
      }
      return std;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0];
  });
  if (kind !== "nyx") return;
  const head = root.getObjectByName(B.head);
  if (!head) return;
  const eye = new THREE.MeshStandardMaterial({ color: 0x14f6ff, emissive: 0x14f6ff, emissiveIntensity: 1.8, roughness: 0.15, metalness: 0 });
  const left = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), eye);
  const right = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), eye);
  left.position.set(0.055, 0.075, 0.032);
  right.position.set(0.055, 0.075, -0.032);
  left.userData.eye = true;
  right.userData.eye = true;
  head.add(left, right);
}

function fit(object: THREE.Object3D, height: number): void {
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const h = Math.max(0.001, box.getSize(new THREE.Vector3()).y);
  object.scale.multiplyScalar(height / h);
  object.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(object);
  object.position.y -= fitted.min.y;
}

function headFrac(object: THREE.Object3D, gameplayHeight: number): number {
  const head = object.getObjectByName(B.head);
  if (!head) return 0.82;
  object.updateMatrixWorld(true);
  const neck = new THREE.Vector3();
  const crown = new THREE.Vector3();
  head.getWorldPosition(neck);
  const top = object.getObjectByName("mixamorigHeadTop_End");
  if (top) top.getWorldPosition(crown);
  else crown.copy(neck);
  const y = neck.y * 0.42 + crown.y * 0.58;
  return THREE.MathUtils.clamp(y / Math.max(0.001, gameplayHeight), 0.66, 0.96);
}

export function spawnTripo(kind: EnemyKind, gltf: GLTF, height: number): SkinnedEnemy {
  const object = cloneSkinned(gltf.scene);
  renameBones(object);
  dress(object, kind);
  const target = kind === "cat" ? height * 0.96 : kind === "nyx" ? height * 1.08 : height;
  fit(object, target);
  if (kind === "cat") {
    object.scale.x *= 0.88;
    object.scale.z *= 0.88;
  }
  object.userData.headFrac = headFrac(object, height);
  let clips = clipCache.get(kind);
  if (!clips) {
    clips = makeClips(kind, object, restMap(object));
    clipCache.set(kind, clips);
  }
  const mixer = new THREE.AnimationMixer(object);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const clip of clips) actions[clip.name] = mixer.clipAction(clip);
  const phase = Math.random();
  for (const action of Object.values(actions)) action.time = phase * action.getClip().duration;
  if (actions.Walk) actions.Walk.timeScale = 0.62 + phase * 0.38;
  if (actions.Idle) actions.Idle.timeScale = 0.8 + (1 - phase) * 0.35;
  actions.Idle?.play();
  object.traverse((obj) => {
    obj.frustumCulled = false;
  });
  return { object, mixer, actions };
}
