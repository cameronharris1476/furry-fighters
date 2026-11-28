import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { MapId } from "./balance";
import type { Collider } from "./physics";

export interface WindowDef {
  id: number;
  x: number;
  z: number;
  outX: number;
  outZ: number;
  inX: number;
  inZ: number;
  axis: "x" | "z";
  width: number;
  maxBoards: number;
}

export interface MapRuntime {
  id: MapId;
  group: THREE.Group;
  colliders: Collider[];
  spawns: { x: number; z: number }[];
  windows: WindowDef[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  bossSpawn: { x: number; z: number };
  shop: { x: number; z: number };
  start: { x: number; z: number; yaw: number };
  slowAt: (x: number, z: number) => boolean;
  update: (t: number) => void;
  background: number;
  fog: THREE.Fog | THREE.FogExp2;
}

const disposables: { dispose: () => void }[] = [];

function paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  return g;
}

interface Draft {
  parts: THREE.BufferGeometry[];
  colliders: Collider[];
  group: THREE.Group;
}

function addBox(d: Draft, color: number, x: number, y: number, z: number, w: number, h: number, depth: number): void {
  const g = new THREE.BoxGeometry(w, h, depth);
  g.translate(x, y, z);
  d.parts.push(paint(g, color));
}

function solid(d: Draft, color: number, x: number, z: number, w: number, depth: number, h: number): void {
  addBox(d, color, x, h / 2, z, w, h, depth);
  d.colliders.push({ type: "aabb", minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: h, minZ: z - depth / 2, maxZ: z + depth / 2 });
}

let windowSerial = 0;

function wallRunX(d: Draft, color: number, z: number, x0: number, x1: number, thick: number, height: number, gaps: number[], gapW: number): void {
  const marks = [...gaps].sort((a, b) => a - b);
  let cursor = Math.min(x0, x1);
  const end = Math.max(x0, x1);
  for (const center of marks) {
    const a = center - gapW / 2;
    const b = center + gapW / 2;
    if (a - cursor > 0.35) solid(d, color, (cursor + a) / 2, z, a - cursor, thick, height);
    cursor = b;
  }
  if (end - cursor > 0.35) solid(d, color, (cursor + end) / 2, z, end - cursor, thick, height);
}

function wallRunZ(d: Draft, color: number, x: number, z0: number, z1: number, thick: number, height: number, gaps: number[], gapW: number): void {
  const marks = [...gaps].sort((a, b) => a - b);
  let cursor = Math.min(z0, z1);
  const end = Math.max(z0, z1);
  for (const center of marks) {
    const a = center - gapW / 2;
    const b = center + gapW / 2;
    if (a - cursor > 0.35) solid(d, color, x, (cursor + a) / 2, thick, a - cursor, height);
    cursor = b;
  }
  if (end - cursor > 0.35) solid(d, color, x, (cursor + end) / 2, thick, end - cursor, height);
}

function makeWindow(x: number, z: number, outX: number, outZ: number, inX: number, inZ: number, axis: "x" | "z", width: number): WindowDef {
  return { id: windowSerial++, x, z, outX, outZ, inX, inZ, axis, width, maxBoards: 5 };
}

function skyDome(top: number, bottom: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(top) },
      uBot: { value: new THREE.Color(bottom) },
    },
    vertexShader: `
      varying vec3 vP;
      void main() {
        vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vP;
      uniform vec3 uTop;
      uniform vec3 uBot;
      void main() {
        float h = clamp(normalize(vP).y * 0.55 + 0.45, 0.0, 1.0);
        gl_FragColor = vec4(mix(uBot, uTop, h), 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(80, 18, 12), mat);
  mesh.frustumCulled = false;
  disposables.push(mat, mesh.geometry);
  return mesh;
}

function groundSheet(color: number, accent: number, w: number, d: number, y: number): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
  g.fillRect(0, 0, 256, 256);
  const accentCss = `#${accent.toString(16).padStart(6, "0")}`;
  for (let i = 0; i < 90; i++) {
    g.fillStyle = accentCss;
    g.globalAlpha = 0.18 + (i % 5) * 0.04;
    g.fillRect((i * 47) % 256, (i * 91) % 256, 6 + (i % 4) * 3, 2 + (i % 3));
  }
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(w / 6, d / 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = y;
  disposables.push(tex, mat, mesh.geometry);
  return mesh;
}

function column(d: Draft, color: number, x: number, z: number, r: number, h: number): void {
  const g = new THREE.CylinderGeometry(r, r * 1.05, h, 6);
  g.translate(x, h / 2, z);
  d.parts.push(paint(g, color));
  d.colliders.push({ type: "circle", x, z, r, minY: 0, maxY: h });
}

function palm(d: Draft, x: number, z: number, h = 3.4): void {
  const trunk = new THREE.CylinderGeometry(0.16, 0.26, h, 6);
  trunk.translate(x, h / 2, z);
  d.parts.push(paint(trunk, 0x8a5a32));
  d.colliders.push({ type: "circle", x, z, r: 0.28, minY: 0, maxY: h });
  for (let i = 0; i < 5; i++) {
    const frond = new THREE.ConeGeometry(0.16, 1.5, 5);
    frond.translate(0, 0.65, 0);
    frond.rotateZ(Math.PI / 2.5);
    frond.rotateY((i / 5) * Math.PI * 2);
    frond.translate(x, h, z);
    d.parts.push(paint(frond, i % 2 ? 0x2f9e4a : 0x3fbf5a));
  }
  const nut = new THREE.SphereGeometry(0.28, 7, 5);
  nut.translate(x, h - 0.1, z);
  d.parts.push(paint(nut, 0x2a7a38));
}

function mangrove(d: Draft, x: number, z: number, s = 1): void {
  const h = 2.6 * s;
  const trunk = new THREE.CylinderGeometry(0.12 * s, 0.28 * s, h, 6);
  trunk.translate(x, h / 2, z);
  d.parts.push(paint(trunk, 0x4e463c));
  d.colliders.push({ type: "circle", x, z, r: 0.36 * s, minY: 0, maxY: h });
  for (let i = 0; i < 4; i++) {
    const root = new THREE.CylinderGeometry(0.05, 0.08, 1.1 * s, 5);
    root.translate(0, 0.45 * s, 0);
    root.rotateZ(0.8);
    root.rotateY((i / 4) * Math.PI * 2);
    root.translate(x, 0.1, z);
    d.parts.push(paint(root, 0x3e3830));
  }
  const canopy = new THREE.SphereGeometry(1.05 * s, 7, 5);
  canopy.translate(x, h + 0.2, z);
  d.parts.push(paint(canopy, 0x245c38));
}

function sign(text: string, sub: string, bg: string, fg: string, w: number, h: number): THREE.Mesh {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = fg;
  g.lineWidth = 16;
  g.strokeRect(12, 12, 488, 232);
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 78px sans-serif";
  g.fillText(text, 256, 108);
  g.font = "500 36px sans-serif";
  g.fillText(sub, 256, 176);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  disposables.push(tex, mat, mesh.geometry);
  return mesh;
}

function neon(parent: THREE.Group, color: number, x: number, y: number, z: number, w: number, h: number, d: number): void {
  const mat = new THREE.MeshBasicMaterial({ color });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  disposables.push(mat, mesh.geometry);
}

function kiosk(d: Draft, x: number, z: number, yaw: number): void {
  solid(d, 0xffb703, x, z, 1.1, 1.1, 1.35);
  addBox(d, 0x2a2030, x, 1.7, z, 1.3, 0.35, 0.2);
  const balloon = new THREE.SphereGeometry(0.28, 8, 6);
  balloon.translate(x, 2.25, z);
  d.parts.push(paint(balloon, 0xff3d8a));
  const label = sign("CASES", "OPEN", "#ffb703", "#1a1020", 1.15, 0.42);
  label.position.set(x, 1.72, z + 0.18);
  label.rotation.y = yaw;
  d.group.add(label);
}

function finish(d: Draft): THREE.Mesh {
  const merged = mergeGeometries(d.parts, false);
  if (!merged) throw new Error("map merge failed");
  d.parts.forEach((g) => g.dispose());
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(merged, mat);
  d.group.add(mesh);
  disposables.push(merged, mat);
  return mesh;
}

function waterMaterial(shallow: number, deep: number): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    glslVersion: THREE.GLSL3,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(shallow) },
      uDeep: { value: new THREE.Color(deep) },
    },
    vertexShader: `
      out vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      in vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      uniform vec3 uDeep;
      out vec4 outColor;
      void main() {
        float w = sin(vUv.x * 46.0 + uTime * 1.5) * sin(vUv.y * 28.0 - uTime * 0.8);
        vec3 col = mix(uDeep, uColor, 0.55 + 0.45 * w);
        outColor = vec4(col, 0.86);
      }
    `,
  });
  disposables.push(mat);
  return mat;
}

function beach(): MapRuntime {
  const d: Draft = { parts: [], colliders: [], group: new THREE.Group() };
  addBox(d, 0xe4c88a, 0, -0.25, 0, 60, 0.5, 56);
  addBox(d, 0xd7b56e, 0, 0.05, 14.2, 56, 0.12, 8);
  d.group.add(groundSheet(0xe6c78a, 0xc4a06a, 46, 34, 0.03));
  const gapW = 2.8;
  wallRunX(d, 0xc9a56a, -18.6, -22, 22, 1.05, 2.5, [-10, 8], gapW);
  wallRunZ(d, 0xc9a56a, -22.2, -18.6, 15.5, 1.05, 2.5, [-8, 6], gapW);
  wallRunZ(d, 0xc9a56a, 22.2, -18.6, 15.5, 1.05, 2.5, [-6, 8], gapW);
  solid(d, 0xc9a56a, 0, -21.4, 48, 0.8, 2.6);
  solid(d, 0xc9a56a, -24.4, -1, 0.8, 40, 2.6);
  solid(d, 0xc9a56a, 24.4, -1, 0.8, 40, 2.6);
  solid(d, 0xecd7a4, 0, 16.6, 46, 0.7, 0.55);
  solid(d, 0xd7b56a, 5, 3.4, 5.2, 0.45, 1.15);
  solid(d, 0xd7b56a, 8.4, 0.6, 0.45, 4.2, 1.15);
  solid(d, 0xc9a56a, 5, -2.1, 5.2, 0.45, 1.05);
  solid(d, 0xc9a56a, 1.6, 0.6, 0.45, 4.2, 1.05);
  solid(d, 0x9a8f88, -14, -6, 1.6, 1.6, 0.9);
  solid(d, 0x8d9398, 0, 8.5, 2.4, 0.7, 1.2);
  solid(d, 0xb98143, -6, -8, 1.3, 1.3, 0.85);
  solid(d, 0xa88870, 15, 2, 1.2, 2.2, 1.1);
  const beachWindows = [
    makeWindow(-10, -18.6, -10, -20.2, -10, -16.6, "x", gapW),
    makeWindow(8, -18.6, 8, -20.2, 8, -16.6, "x", gapW),
    makeWindow(-22.2, -8, -23.4, -8, -20.2, -8, "z", gapW),
    makeWindow(-22.2, 6, -23.4, 6, -20.2, 6, "z", gapW),
    makeWindow(22.2, -6, 23.4, -6, 20.2, -6, "z", gapW),
    makeWindow(22.2, 8, 23.4, 8, 20.2, 8, "z", gapW),
  ];

  const wood = 0xc48945;
  const dark = 0x8d5a32;
  solid(d, dark, -8, -1.7, 6.4, 0.28, 2.55);
  solid(d, dark, -11.15, 1, 0.28, 5.5, 2.55);
  solid(d, dark, -4.85, 1, 0.28, 5.5, 2.55);
  solid(d, wood, -10.05, 3.6, 2.15, 0.28, 2.55);
  solid(d, wood, -5.95, 3.6, 2.15, 0.28, 2.55);
  addBox(d, 0xd4533a, -8, 2.72, 1, 6.8, 0.22, 6);
  addBox(d, 0xf2efe6, -11.2, 1.4, 1, 0.08, 0.7, 1.1);

  palm(d, 6, 9, 3.6);
  palm(d, 13, 3, 3.1);
  palm(d, -1.5, 11, 4);
  palm(d, 15, -6, 2.8);
  palm(d, -16, 8, 3.4);
  palm(d, 9, -13, 3.2);
  solid(d, 0xb98143, 3.2, -1.5, 0.9, 0.9, 0.7);
  solid(d, 0xa87438, 4.3, -2.2, 0.7, 0.7, 0.55);
  solid(d, 0x9aa8b2, 11.5, 7.2, 0.9, 0.9, 1.5);
  addBox(d, 0x4aa3d8, 11.5, 2.15, 7.2, 0.15, 0.7, 0.9);
  solid(d, 0x8d8f93, 14, 11, 1.4, 1.1, 0.7);

  kiosk(d, 8.2, -8.2, 0);
  const shackSign = sign("SALT SHACK", "BAIT  ·  AMMO", "#d4533a", "#fff6e8", 3.2, 0.8);
  shackSign.position.set(-8, 2.15, 3.85);
  d.group.add(shackSign);

  const oceanMat = waterMaterial(0x3ec6ea, 0x1a6fbf);
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(70, 36), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, -0.08, 34);
  d.group.add(ocean);
  disposables.push(ocean.geometry);

  finish(d);
  d.group.add(skyDome(0x7ec8ff, 0xf6d7a4));
  const hemi = new THREE.HemisphereLight(0xfff4dc, 0xc4a36e, 1.45);
  const sun = new THREE.DirectionalLight(0xfff7ea, 2.8);
  sun.position.set(22, 30, 10);
  d.group.add(hemi, sun);
  return {
    id: "beach",
    group: d.group,
    colliders: d.colliders,
    windows: beachWindows,
    bounds: { minX: -25.2, maxX: 25.2, minZ: -22.2, maxZ: 18 },
    spawns: [
      { x: 18, z: 12 },
      { x: -18, z: 12 },
      { x: 18, z: -12 },
      { x: -18, z: -4 },
      { x: 0, z: 13 },
      { x: 12, z: -14 },
    ],
    bossSpawn: { x: 2, z: 4 },
    shop: { x: 8.2, z: -8.2 },
    start: { x: 0, z: -12, yaw: Math.PI },
    slowAt: () => false,
    update: (t) => {
      oceanMat.uniforms.uTime.value = t;
    },
    background: 0x8ecfff,
    fog: new THREE.Fog(0xc5e7ff, 32, 78),
  };
}

function swamp(): MapRuntime {
  const d: Draft = { parts: [], colliders: [], group: new THREE.Group() };
  addBox(d, 0x3a4634, 0, -0.3, 0, 52, 0.5, 52);
  const pier = 0x7d6248;
  const plank = (x: number, z: number, w: number, depth: number) => addBox(d, pier, x, 0.16, z, w, 0.22, depth);
  plank(0, 0, 4.2, 36);
  plank(0, 0, 36, 4.2);
  plank(11, 10.5, 6.5, 5.5);
  plank(-11.2, -10, 6.2, 5.2);
  for (let i = -8; i <= 8; i += 4) {
    if (Math.abs(i) < 2) continue;
    addBox(d, 0x5c4a38, i, 0.45, 2.15, 0.12, 0.55, 0.12);
    addBox(d, 0x5c4a38, i, 0.45, -2.15, 0.12, 0.55, 0.12);
    addBox(d, 0x5c4a38, 2.15, 0.45, i, 0.12, 0.55, 0.12);
    addBox(d, 0x5c4a38, -2.15, 0.45, i, 0.12, 0.55, 0.12);
  }

  mangrove(d, 8, -2, 1.1);
  mangrove(d, -9, 6, 1.25);
  mangrove(d, 16, 8, 0.9);
  mangrove(d, -16, -6, 1);
  mangrove(d, 6, -16, 0.85);
  mangrove(d, -6, 16, 1.05);
  mangrove(d, 14, -14, 0.8);
  mangrove(d, -15, 14, 0.95);

  const swampGap = 2.7;
  wallRunX(d, 0x2c3828, -18.4, -18, 18, 1, 1.8, [-8, 9], swampGap);
  wallRunX(d, 0x2c3828, 18.4, -18, 18, 1, 1.8, [-7, 8], swampGap);
  wallRunZ(d, 0x2c3828, -18.4, -18.4, 18.4, 1, 1.8, [0], swampGap);
  wallRunZ(d, 0x2c3828, 18.4, -18.4, 18.4, 1, 1.8, [2], swampGap);
  solid(d, 0x243028, 0, -21.2, 42, 0.7, 1.8);
  solid(d, 0x243028, 0, 21.2, 42, 0.7, 1.8);
  solid(d, 0x243028, -21.2, 0, 0.7, 44, 1.8);
  solid(d, 0x243028, 21.2, 0, 0.7, 44, 1.8);
  solid(d, 0x6a5340, -14, 4, 2.4, 0.6, 0.45);
  solid(d, 0x6d5842, 6, -6, 2.6, 0.55, 0.85);
  solid(d, 0x5c4a38, -6, 7, 0.55, 2.8, 0.85);
  solid(d, 0x4a4034, 7, -8, 2.2, 2.2, 1.3);
  solid(d, 0x3e4a34, -8, -8, 1.4, 2.4, 0.7);
  const swampWindows = [
    makeWindow(-8, -18.4, -8, -19.9, -8, -16.6, "x", swampGap),
    makeWindow(9, -18.4, 9, -19.9, 9, -16.6, "x", swampGap),
    makeWindow(-7, 18.4, -7, 19.9, -7, 16.6, "x", swampGap),
    makeWindow(8, 18.4, 8, 19.9, 8, 16.6, "x", swampGap),
    makeWindow(-18.4, 0, -19.9, 0, -16.6, 0, "z", swampGap),
    makeWindow(18.4, 2, 19.9, 2, 16.6, 2, "z", swampGap),
  ];

  kiosk(d, 11, 10.5, Math.PI);
  const board = sign("BOG WALK", "WATCH YOUR STEP", "#1e3328", "#d7e7c8", 2.6, 0.7);
  board.position.set(0, 1.5, -15.5);
  d.group.add(board);

  const waterMat = waterMaterial(0x3f7a58, 0x173028);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(48, 48), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.02;
  d.group.add(water);
  disposables.push(water.geometry);

  d.group.add(groundSheet(0x4a5840, 0x2f3b2c, 40, 40, 0.015));
  finish(d);
  d.group.add(skyDome(0x6d8a74, 0x1c2820));
  const hemi = new THREE.HemisphereLight(0xd5e7cf, 0x3a4a34, 1.45);
  const sun = new THREE.DirectionalLight(0xe7f0dc, 2.05);
  sun.position.set(-12, 18, 8);
  const lamp = new THREE.PointLight(0xffb703, 18, 9, 2);
  lamp.position.set(11, 2.2, 10.5);
  d.group.add(hemi, sun, lamp);
  const onPier = (x: number, z: number) => Math.abs(x) < 2.15 && Math.abs(z) < 18.2;
  const onCross = (x: number, z: number) => Math.abs(z) < 2.15 && Math.abs(x) < 18.2;
  const onA = (x: number, z: number) => x > 7.6 && x < 14.4 && z > 7.6 && z < 13.4;
  const onB = (x: number, z: number) => x > -14.4 && x < -8 && z > -12.7 && z < -7.3;
  return {
    id: "swamp",
    group: d.group,
    colliders: d.colliders,
    windows: swampWindows,
    bounds: { minX: -22, maxX: 22, minZ: -22, maxZ: 22 },
    spawns: [
      { x: 16, z: 16 },
      { x: -16, z: 16 },
      { x: 16, z: -16 },
      { x: -16, z: -16 },
      { x: 18, z: 0 },
      { x: -18, z: 2 },
    ],
    bossSpawn: { x: 0, z: 0 },
    shop: { x: 11, z: 10.5 },
    start: { x: 0, z: -6, yaw: Math.PI },
    slowAt: (x, z) => !(onPier(x, z) || onCross(x, z) || onA(x, z) || onB(x, z)),
    update: (t) => {
      waterMat.uniforms.uTime.value = t;
    },
    background: 0x24362c,
    fog: new THREE.FogExp2(0x2c4036, 0.02),
  };
}

function club(reducedMotion: boolean): MapRuntime {
  const d: Draft = { parts: [], colliders: [], group: new THREE.Group() };
  addBox(d, 0x16141e, 0, -0.2, 0, 42, 0.4, 42);
  const clubGap = 2.6;
  wallRunX(d, 0x1a1424, -15.2, -15, 15, 0.9, 4.2, [-8, 7], clubGap);
  wallRunX(d, 0x1a1424, 15.2, -15, 15, 0.9, 4.2, [-6, 8], clubGap);
  wallRunZ(d, 0x1a1424, -15.2, -15.2, 15.2, 0.9, 4.2, [-2, 9], clubGap);
  wallRunZ(d, 0x1a1424, 15.2, -15.2, 15.2, 0.9, 4.2, [0, 10], clubGap);
  solid(d, 0x100c16, 0, -17.6, 36, 0.6, 4.4);
  solid(d, 0x100c16, 0, 17.6, 36, 0.6, 4.4);
  solid(d, 0x100c16, -17.6, 0, 0.6, 36, 4.4);
  solid(d, 0x100c16, 17.6, 0, 0.6, 36, 4.4);
  addBox(d, 0x0e0c14, 0, 4.35, 0, 30, 0.2, 30);
  solid(d, 0x2a2030, -3, 0.5, 2.4, 0.7, 0.75);
  solid(d, 0x2a2030, 4, -2.5, 2.6, 0.75, 0.7);
  solid(d, 0x141018, 0, 6.2, 0.7, 2.2, 1.4);
  solid(d, 0x241820, -5, -6, 1.8, 0.7, 0.65);
  const clubWindows = [
    makeWindow(-8, -15.2, -8, -16.6, -8, -13.6, "x", clubGap),
    makeWindow(7, -15.2, 7, -16.6, 7, -13.6, "x", clubGap),
    makeWindow(-6, 15.2, -6, 16.6, -6, 13.6, "x", clubGap),
    makeWindow(8, 15.2, 8, 16.6, 8, 13.6, "x", clubGap),
    makeWindow(-15.2, -2, -16.6, -2, -13.6, -2, "z", clubGap),
    makeWindow(15.2, 0, 16.6, 0, 13.6, 0, "z", clubGap),
  ];

  solid(d, 0x3a2a28, 0, -13.4, 12, 1.3, 1.15);
  for (const x of [-5, -2.5, 0, 2.5, 5]) {
    addBox(d, 0x6a4038, x, 0.45, -12.2, 0.35, 0.7, 0.35);
  }
  const bottleColors = [0xff4f8a, 0x49e0ff, 0xffd15c, 0xb6ff5c];
  bottleColors.forEach((c, i) => {
    addBox(d, c, -4 + i * 1.3, 1.35, -13.4, 0.16, 0.42, 0.16);
  });

  solid(d, 0x241820, 0, 12.6, 8, 3.2, 1.05);
  addBox(d, 0x111014, -1.2, 1.25, 12.4, 0.8, 0.25, 0.5);
  addBox(d, 0x111014, 1.2, 1.25, 12.4, 0.8, 0.25, 0.5);
  solid(d, 0x1a1a1a, -12, 8, 1.1, 0.8, 1.8);
  solid(d, 0x1a1a1a, 12, 8, 1.1, 0.8, 1.8);
  solid(d, 0x1a1a1a, -12, -8, 1.1, 0.8, 1.4);
  solid(d, 0x1a1a1a, 12, -8, 1.1, 0.8, 1.4);
  column(d, 0x2a2834, 8, 4, 0.45, 4.2);
  column(d, 0x2a2834, -8, 4, 0.45, 4.2);
  column(d, 0x2a2834, 8, -5, 0.45, 4.2);
  column(d, 0x2a2834, -8, -5, 0.45, 4.2);

  kiosk(d, 12.2, -11.2, -Math.PI / 2);
  const clubSign = sign("KLUB KELLER", "DJ PUMPKIN", "#ff3d8a", "#fff6e8", 4.2, 0.9);
  clubSign.position.set(0, 3.1, 14.55);
  clubSign.rotation.y = Math.PI;
  d.group.add(clubSign);

  const floorMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      out vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      precision highp float;
      in vec2 vUv;
      uniform float uTime;
      out vec4 outColor;
      void main() {
        vec2 cell = floor(vUv * 8.0);
        float n = sin(cell.x * 1.7 + cell.y * 0.9 + uTime * 1.6);
        vec3 a = vec3(1.0, 0.18, 0.55);
        vec3 b = vec3(0.15, 0.85, 1.0);
        vec3 c = vec3(0.65, 1.0, 0.25);
        vec3 col = n > 0.35 ? a : n > -0.25 ? b : c;
        col *= 0.45 + 0.55 * (0.5 + 0.5 * sin(uTime * 2.2 + cell.x));
        outColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(floorMat);
  const dance = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), floorMat);
  dance.rotation.x = -Math.PI / 2;
  dance.position.y = 0.04;
  d.group.add(dance);
  disposables.push(dance.geometry);

  neon(d.group, 0xff3d8a, 0, 2.4, -15.9, 8, 0.12, 0.12);
  neon(d.group, 0x39e7ff, -15.9, 2.2, 0, 0.12, 0.12, 8);
  neon(d.group, 0xd6ff4a, 15.9, 1.8, -2, 0.12, 0.12, 6);
  neon(d.group, 0xffc14d, 0, 3.4, 15.9, 6, 0.1, 0.1);

  finish(d);
  d.group.add(skyDome(0x2a1848, 0x07060e));
  const hemi = new THREE.HemisphereLight(0x8a4aaa, 0x1a1020, 1.05);
  const dim = new THREE.DirectionalLight(0xb0b8ff, 0.85);
  dim.position.set(4, 10, -6);
  const pink = new THREE.PointLight(0xff2bd6, 36, 16, 2);
  pink.position.set(-6, 2.4, -4);
  const cyan = new THREE.PointLight(0x33e7ff, 32, 16, 2);
  cyan.position.set(6, 2.2, 4);
  const amber = new THREE.PointLight(0xffb703, 22, 10, 2);
  amber.position.set(12.2, 2, -11.2);
  const strobe = new THREE.PointLight(0xffffff, 8, 20, 2);
  strobe.position.set(0, 3.6, 0);
  d.group.add(hemi, dim, pink, cyan, amber, strobe);

  return {
    id: "club",
    group: d.group,
    colliders: d.colliders,
    windows: clubWindows,
    bounds: { minX: -18.2, maxX: 18.2, minZ: -18.2, maxZ: 18.2 },
    spawns: [
      { x: 13, z: 13 },
      { x: -13, z: 13 },
      { x: 13, z: -9 },
      { x: -13, z: -9 },
      { x: 0, z: 9 },
      { x: 10, z: 0 },
    ],
    bossSpawn: { x: 0, z: 2 },
    shop: { x: 12.2, z: -11.2 },
    start: { x: 0, z: -8, yaw: Math.PI },
    slowAt: () => false,
    update: (t) => {
      floorMat.uniforms.uTime.value = reducedMotion ? 0 : t;
      if (!reducedMotion) {
        const pulse = Math.sin(t * 8);
        strobe.intensity = pulse > 0.82 ? 48 : 6;
        pink.intensity = 28 + Math.sin(t * 2.1) * 10;
        cyan.intensity = 26 + Math.sin(t * 1.7 + 1) * 8;
      }
    },
    background: 0x120818,
    fog: new THREE.Fog(0x1a1028, 18, 52),
  };
}

export function buildMap(id: MapId, reducedMotion: boolean): MapRuntime {
  disposables.length = 0;
  windowSerial = 0;
  if (id === "beach") return beach();
  if (id === "swamp") return swamp();
  return club(reducedMotion);
}

export function disposeMap(map: MapRuntime): void {
  map.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mat = mesh.material;
    const list = Array.isArray(mat) ? mat : [mat];
    list.forEach((m) => {
      const mapped = m as THREE.MeshBasicMaterial;
      mapped.map?.dispose();
      m.dispose();
    });
  });
  map.group.removeFromParent();
}

export const MAP_BLURBS: Record<MapId, { title: string; place: string; text: string }> = {
  beach: { title: "Salt Shack", place: "Beach", text: "Noon sun, palms, and a bait shop that sells bad ideas." },
  swamp: { title: "Bog Walk", place: "Swamp", text: "Fog, mangroves, and boardwalks over slow water." },
  club: { title: "Klub Keller", place: "Berlin", text: "A basement techno club. Strobes, a sticky bar, one DJ." },
};
