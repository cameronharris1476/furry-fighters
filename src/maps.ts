import * as THREE from "three";
import { surfaceMaterial } from "./models";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { MapId } from "./balance";
import { overlaps, type Collider } from "./physics";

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

type PropTheme = "beach" | "swamp" | "club";
let propTheme: PropTheme = "beach";

function paintTex(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 128, h = 128): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (g) draw(g, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function dressedMat(kind: "crate" | "rock" | "log" | "bag" | "berm"): THREE.MeshStandardMaterial {
  if (kind === "berm") {
    const sand = propTheme === "beach";
    const mat = surfaceMaterial(sand ? "sand" : "wood", 1.4, 0.6, sand ? 0xe6c78a : propTheme === "swamp" ? 0x6a5a40 : 0x3a2848);
    if (mat) return mat;
  }
  const tex = paintTex((g, w, h) => {
    if (kind === "rock") {
      g.fillStyle = "#8d8680";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = i % 2 ? "rgba(40,36,32,0.45)" : "rgba(220,210,200,0.28)";
        g.beginPath();
        g.ellipse((i * 37) % w, (i * 53) % h, 8 + (i % 5) * 3, 5 + (i % 3) * 2, i, 0, Math.PI * 2);
        g.fill();
      }
      return;
    }
    if (kind === "log") {
      g.fillStyle = "#6a4a2c";
      g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 3) {
        g.strokeStyle = x % 2 ? "rgba(40,22,10,0.45)" : "rgba(180,130,70,0.25)";
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x + 4, h);
        g.stroke();
      }
      return;
    }
    if (kind === "bag") {
      g.fillStyle = "#c4a574";
      g.fillRect(0, 0, w, h);
      g.strokeStyle = "#6a5030";
      g.lineWidth = 3;
      g.strokeRect(8, 8, w - 16, h - 16);
      g.beginPath();
      g.moveTo(8, h / 2);
      g.lineTo(w - 8, h / 2);
      g.stroke();
      return;
    }
    g.fillStyle = propTheme === "club" ? "#4a3428" : "#a56a32";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(50,28,12,0.55)";
    g.lineWidth = 2;
    for (let y = 10; y < h; y += 16) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y + 2);
      g.stroke();
    }
    g.strokeStyle = "rgba(30,16,8,0.8)";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(12, 12);
    g.lineTo(w - 12, h - 12);
    g.moveTo(w - 12, 12);
    g.lineTo(12, h - 12);
    g.stroke();
  });
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    color: 0xffffff,
    roughness: kind === "rock" ? 0.94 : 0.82,
    metalness: 0,
  });
  disposables.push(tex, mat);
  return mat;
}

function addMesh(d: Draft, mesh: THREE.Mesh): void {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  d.group.add(mesh);
  disposables.push(mesh.geometry);
}

function addDressed(d: Draft, color: number, x: number, y: number, z: number, w: number, h: number, depth: number): void {
  const tint = new THREE.Color(color);
  const gray = Math.abs(tint.r - tint.g) < 0.08 && Math.abs(tint.g - tint.b) < 0.08;
  const long = Math.max(w, depth);
  const short = Math.min(w, depth);
  const alongX = w >= depth;
  if (long > 8) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), dressedMat("berm"));
    mesh.position.set(x, y, z);
    addMesh(d, mesh);
    return;
  }
  if (gray) {
    const geo = new THREE.DodecahedronGeometry(0.5, 0);
    geo.scale(w, h, depth);
    const mesh = new THREE.Mesh(geo, dressedMat("rock"));
    mesh.position.set(x, h * 0.42, z);
    mesh.rotation.y = (x + z) * 0.4;
    addMesh(d, mesh);
    if (short > 1.2) {
      const pebble = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), dressedMat("rock"));
      pebble.position.set(x + w * 0.28, 0.16, z + depth * 0.2);
      pebble.castShadow = true;
      d.group.add(pebble);
      disposables.push(pebble.geometry);
    }
    return;
  }
  if (long > short * 1.45 && h <= 1.15) {
    const geo = new THREE.CylinderGeometry(h * 0.42, h * 0.46, long * 0.96, 8);
    if (alongX) geo.rotateZ(Math.PI / 2);
    else geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, dressedMat("log"));
    mesh.position.set(x, h * 0.42, z);
    addMesh(d, mesh);
    return;
  }
  if (propTheme !== "club" && h <= 0.8 && short >= 0.6) {
    const bag = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.46, depth * 0.92), dressedMat("bag"));
    bag.position.set(x, h * 0.23, z);
    addMesh(d, bag);
    if (h > 0.5) {
      const top = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, h * 0.4, depth * 0.78), dressedMat("bag"));
      top.position.set(x + 0.04, h * 0.66, z - 0.04);
      top.rotation.y = 0.15;
      addMesh(d, top);
    }
    return;
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), dressedMat("crate"));
  mesh.position.set(x, y, z);
  addMesh(d, mesh);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, 0.04, depth * 1.04), dressedMat("crate"));
  lip.position.set(x, y + h * 0.48, z);
  addMesh(d, lip);
}

function solid(d: Draft, color: number, x: number, z: number, w: number, depth: number, h: number): void {
  d.colliders.push({ type: "aabb", minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: h, minZ: z - depth / 2, maxZ: z + depth / 2 });
  if (h >= 1.7) {
    addBox(d, color, x, h / 2, z, w, h, depth);
    return;
  }
  addDressed(d, color, x, h / 2, z, w, h, depth);
}

function timber(d: Draft, x: number, z: number, w: number, depth: number, h: number, y = 0): void {
  d.colliders.push({ type: "aabb", minX: x - w / 2, maxX: x + w / 2, minY: y, maxY: y + h, minZ: z - depth / 2, maxZ: z + depth / 2 });
  const mat = surfaceMaterial("wood", Math.max(1, w * 0.45), Math.max(1, h * 0.45), 0xd7b07a) ?? new THREE.MeshStandardMaterial({ color: 0xc48945, roughness: 0.86 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), mat);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  d.group.add(mesh);
  disposables.push(mesh.geometry);
}

function deck(d: Draft, x: number, z: number, w: number, depth: number): void {
  const mat = surfaceMaterial("wood", Math.max(1, w * 0.35), Math.max(1, depth * 0.35), 0xc4a06a) ?? new THREE.MeshStandardMaterial({ color: 0x8d6a42, roughness: 1 });
  mat.roughness = 1;
  mat.roughnessMap = null;
  mat.envMapIntensity = 0.05;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, depth), mat);
  mesh.position.set(x, 0.3, z);
  mesh.receiveShadow = true;
  d.group.add(mesh);
  disposables.push(mesh.geometry);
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
  const pbr =
    color === 0xe6c78a
      ? surfaceMaterial("sand", w / 7, d / 7, 0xfff4e4)
      : color === 0x4a5840
        ? surfaceMaterial("sand", w / 10, d / 10, 0x6d7348)
        : surfaceMaterial("wood", w / 6, d / 6, 0x2a2438);
  if (pbr) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), pbr);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = y;
    mesh.receiveShadow = true;
    disposables.push(pbr, mesh.geometry);
    return mesh;
  }
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.fillStyle = `#${color.toString(16).padStart(6, "0")}`;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "rgba(0,0,0,0.14)";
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
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0 });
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
  d.colliders.push({ type: "circle", x, z, r: 0.28, minY: 0, maxY: h });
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
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02 });
  const mesh = new THREE.Mesh(merged, mat);
  mesh.receiveShadow = true;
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
      uniform float uTime;
      out vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.z += sin(position.x * 0.45 + uTime * 1.3) * 0.22 + sin(position.y * 0.62 - uTime * 0.9) * 0.14;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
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
  propTheme = "beach";
  const d: Draft = { parts: [], colliders: [], group: new THREE.Group() };
  addBox(d, 0xb08958, 0, -0.25, -2, 78, 0.5, 64);
  addBox(d, 0x8a6840, 0, 0.05, 20, 70, 0.12, 10);
  d.group.add(groundSheet(0xe6c78a, 0xc4a06a, 68, 52, 0.03));
  const gapW = 3.4;
  wallRunX(d, 0xc9a56a, -28, -32, 32, 1.05, 2.5, [-22, -8, 26], gapW);
  wallRunZ(d, 0xc9a56a, -32, -28, 22, 1.05, 2.5, [-16, 0, 16], gapW);
  wallRunZ(d, 0xc9a56a, 32, -28, 22, 1.05, 2.5, [-14, 18], gapW);
  solid(d, 0xc9a56a, 0, -31.4, 68, 0.8, 2.6);
  solid(d, 0xc9a56a, -35.2, -3, 0.8, 56, 2.6);
  solid(d, 0xc9a56a, 35.2, -3, 0.8, 56, 2.6);
  solid(d, 0xecd7a4, 0, 24.2, 66, 0.8, 0.7);
  d.colliders.push({ type: "aabb", minX: -42, maxX: 42, minY: 0, maxY: 1.6, minZ: 26.3, maxZ: 28.4 });
  d.colliders.push({ type: "aabb", minX: 32.4, maxX: 36.4, minY: 0, maxY: 2.6, minZ: 22.6, maxZ: 28.4 });
  d.colliders.push({ type: "aabb", minX: -36.4, maxX: -32.4, minY: 0, maxY: 2.6, minZ: 22.6, maxZ: 28.4 });
  d.colliders.push({ type: "aabb", minX: 33.2, maxX: 36.4, minY: 0, maxY: 2.6, minZ: -33.2, maxZ: -30.2 });
  d.colliders.push({ type: "aabb", minX: -36.4, maxX: -33.2, minY: 0, maxY: 2.6, minZ: -33.2, maxZ: -30.2 });
  for (let x = -32; x <= 32; x += 3.6) {
    const geo = new THREE.DodecahedronGeometry(0.42 + (Math.abs(x) % 5) * 0.05, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8d8680, roughness: 0.92, metalness: 0 });
    const rock = new THREE.Mesh(geo, mat);
    rock.position.set(x, 0.32, 26.7 + (Math.abs(x) % 2) * 0.18);
    rock.castShadow = true;
    d.group.add(rock);
    disposables.push(geo, mat);
  }
  timber(d, 5, 3.4, 5.2, 0.45, 1.15);
  timber(d, 8.4, 0.6, 0.45, 4.2, 1.15);
  timber(d, 5, -2.1, 5.2, 0.45, 1.05);
  timber(d, 1.6, 0.6, 0.45, 4.2, 1.05);
  solid(d, 0x9a8f88, -14, -6, 1.6, 1.6, 0.9);
  solid(d, 0x8d9398, 0, 8.5, 2.4, 0.7, 1.2);
  solid(d, 0xb98143, -6, -8, 1.3, 1.3, 0.85);
  solid(d, 0xa88870, 15, 2, 1.2, 2.2, 1.1);
  const beachWindows = [
    makeWindow(-22, -28, -22, -29.7, -22, -26, "x", gapW),
    makeWindow(-8, -28, -8, -29.7, -8, -26, "x", gapW),
    makeWindow(26, -28, 26, -29.7, 26, -26, "x", gapW),
    makeWindow(-32, -16, -33.7, -16, -30, -16, "z", gapW),
    makeWindow(-32, 0, -33.7, 0, -30, 0, "z", gapW),
    makeWindow(-32, 16, -33.7, 16, -30, 16, "z", gapW),
    makeWindow(32, -14, 33.7, -14, 30, -14, "z", gapW),
    makeWindow(32, 18, 33.7, 18, 30, 18, "z", gapW),
  ];

  timber(d, -8, -1.7, 6.4, 0.22, 2.4);
  timber(d, -11.15, 1, 0.22, 5.5, 2.4);
  timber(d, -4.85, 1, 0.22, 5.5, 2.4);
  timber(d, -10.05, 3.6, 2.15, 0.22, 2.4);
  timber(d, -5.95, 3.6, 2.15, 0.22, 2.4);
  timber(d, -8, 1, 6.6, 5.6, 0.16, 2.45);
  timber(d, -8, 0.2, 2.4, 1.3, 0.12, 0.02);
  timber(d, -9.4, 0.2, 0.16, 0.16, 0.9);
  timber(d, -6.6, 0.2, 0.16, 0.16, 0.9);
  const roofMat = surfaceMaterial("wood", 2, 2, 0x8d3a28) ?? new THREE.MeshStandardMaterial({ color: 0xd4533a, roughness: 0.8 });
  const roof = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.16, 6.2), roofMat);
  roof.position.set(-8, 2.7, 1);
  roof.castShadow = true;
  d.group.add(roof);
  disposables.push(roof.geometry);

  palm(d, 6, 9, 3.6);
  palm(d, 13, 3, 3.1);
  palm(d, -1.5, 11, 4);
  palm(d, 15, -6, 2.8);
  palm(d, -16, 8, 3.4);
  palm(d, 9, -13, 3.2);
  palm(d, -24, -8, 3.2);
  palm(d, 24, 12, 3.4);
  palm(d, -18, 16, 2.8);
  solid(d, 0xb98143, -22, -12, 2.6, 1.4, 1.1);
  solid(d, 0xa88870, 22, 8, 1.5, 3.4, 1.2);
  solid(d, 0x9a8f88, -20, 12, 3.2, 1.2, 1);
  solid(d, 0x8d9398, 18, -20, 1.3, 2.8, 1.05);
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
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(90, 28), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, -0.08, 40);
  d.group.add(ocean);
  disposables.push(ocean.geometry);

  finish(d);
  d.group.add(skyDome(0x7ec8ff, 0xf6d7a4));
  const hemi = new THREE.HemisphereLight(0xfff4dc, 0xc4a36e, 0.72);
  const sun = new THREE.DirectionalLight(0xfff7ea, 0.82);
  sun.position.set(22, 30, 10);
  d.group.add(hemi, sun);
  return {
    id: "beach",
    group: d.group,
    colliders: d.colliders,
    windows: beachWindows,
    bounds: { minX: -36, maxX: 36, minZ: -32.2, maxZ: 25.2 },
    spawns: [
      { x: 24, z: 14 },
      { x: -24, z: 14 },
      { x: 26, z: -16 },
      { x: -26, z: -10 },
      { x: 0, z: 18 },
      { x: 8, z: -20 },
    ],
    bossSpawn: { x: 2, z: 4 },
    shop: { x: 8.2, z: -8.2 },
    start: { x: 0, z: -12, yaw: Math.PI },
    slowAt: () => false,
    update: (t) => {
      oceanMat.uniforms.uTime.value = t;
    },
    background: 0x8ecfff,
    fog: new THREE.Fog(0xb7d4ea, 24, 72),
  };
}

function swamp(): MapRuntime {
  propTheme = "swamp";
  const d: Draft = { parts: [], colliders: [], group: new THREE.Group() };
  addBox(d, 0x3a4634, 0, -0.3, 0, 68, 0.5, 68);
  const pier = 0x7d6248;
  const plank = (x: number, z: number, w: number, depth: number) => addBox(d, pier, x, 0.16, z, w, 0.22, depth);
  plank(0, 0, 4.2, 52);
  plank(0, 0, 52, 4.2);
  deck(d, 0, 0, 4, 52);
  deck(d, 0, 0, 52, 4);
  deck(d, 0, 16, 40, 3.2);
  deck(d, 0, -16, 40, 3.2);
  deck(d, 16, 0, 3.2, 30);
  deck(d, -16, 0, 3.2, 30);
  plank(11, 10.5, 6.5, 5.5);
  plank(-11.2, -10, 6.2, 5.2);
  plank(-20, 8, 4.2, 18);
  plank(20, -8, 4.2, 16);
  plank(-20, 16, 14, 4.2);
  plank(20, -16, 12, 4.2);
  plank(0, 16, 40, 3.4);
  plank(0, -16, 40, 3.4);
  plank(16, 0, 3.4, 30);
  plank(-16, 0, 3.4, 30);
  addBox(d, 0x6d5a3c, 11, 0.07, -6.4, 9, 0.1, 2.4);
  addBox(d, 0x6d5a3c, -11, 0.07, 7.2, 9, 0.1, 2.4);
  addBox(d, 0x5c4a32, 12, 0.07, 8.6, 7, 0.1, 2.2);
  addBox(d, 0x5c4a32, -12, 0.07, -7.6, 7, 0.1, 2.2);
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

  const swampGap = 3.3;
  wallRunX(d, 0x2c3828, -28, -26, 26, 1, 1.8, [-18, 12], swampGap);
  wallRunX(d, 0x2c3828, 28, -26, 26, 1, 1.8, [-14, 16], swampGap);
  wallRunZ(d, 0x2c3828, -28, -28, 28, 1, 1.8, [-12, 8], swampGap);
  wallRunZ(d, 0x2c3828, 28, -28, 28, 1, 1.8, [-8, 14], swampGap);
  solid(d, 0x243028, 0, -31.2, 60, 0.7, 1.8);
  solid(d, 0x243028, 0, 31.2, 60, 0.7, 1.8);
  solid(d, 0x243028, -31.2, 0, 0.7, 64, 1.8);
  solid(d, 0x243028, 31.2, 0, 0.7, 64, 1.8);
  const deep = (x: number, z: number, w: number, depth: number) => {
    d.colliders.push({ type: "aabb", minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: 1.1, minZ: z - depth / 2, maxZ: z + depth / 2 });
    addBox(d, 0x102820, x, 0.03, z, w, 0.05, depth);
  };
  deep(11, -10, 7.2, 5.4);
  deep(-11, 11, 7.2, 5.2);
  deep(13, 13, 5.4, 4.6);
  deep(-13, -12, 5.6, 4.8);
  solid(d, 0x6a5340, -14, 4, 2.4, 0.6, 0.45);
  solid(d, 0x6d5842, 6, -6, 2.6, 0.55, 0.85);
  solid(d, 0x5c4a38, -6, 7, 0.55, 2.8, 0.85);
  solid(d, 0x4a4034, 7, -8, 2.2, 2.2, 1.3);
  solid(d, 0x3e4a34, -8, -8, 1.4, 2.4, 0.7);
  const swampWindows = [
    makeWindow(-18, -28, -18, -29.6, -18, -26, "x", swampGap),
    makeWindow(12, -28, 12, -29.6, 12, -26, "x", swampGap),
    makeWindow(-14, 28, -14, 29.6, -14, 26, "x", swampGap),
    makeWindow(16, 28, 16, 29.6, 16, 26, "x", swampGap),
    makeWindow(-28, -12, -29.6, -12, -26, -12, "z", swampGap),
    makeWindow(-28, 8, -29.6, 8, -26, 8, "z", swampGap),
    makeWindow(28, -8, 29.6, -8, 26, -8, "z", swampGap),
    makeWindow(28, 14, 29.6, 14, 26, 14, "z", swampGap),
  ];

  kiosk(d, 11, 10.5, Math.PI);
  const board = sign("BOG WALK", "WATCH YOUR STEP", "#1e3328", "#d7e7c8", 2.6, 0.7);
  board.position.set(0, 1.5, -15.5);
  d.group.add(board);

  const waterMat = waterMaterial(0x3f7a58, 0x173028);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(66, 66), waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.02;
  d.group.add(water);
  disposables.push(water.geometry);

  d.group.add(groundSheet(0x4a5840, 0x2f3b2c, 60, 60, 0.015));
  finish(d);
  d.group.add(skyDome(0x6d8a74, 0x1c2820));
  const hemi = new THREE.HemisphereLight(0xd5e7cf, 0x3a4a34, 0.62);
  const sun = new THREE.DirectionalLight(0xe7f0dc, 0.7);
  sun.position.set(-12, 18, 8);
  const lamp = new THREE.PointLight(0xffb703, 18, 9, 2);
  lamp.position.set(11, 2.2, 10.5);
  d.group.add(hemi, sun, lamp);
  const onPier = (x: number, z: number) => Math.abs(x) < 2.15 && Math.abs(z) < 26.2;
  const onCross = (x: number, z: number) => Math.abs(z) < 2.15 && Math.abs(x) < 26.2;
  const onA = (x: number, z: number) => x > 7.6 && x < 14.4 && z > 7.6 && z < 13.4;
  const onB = (x: number, z: number) => x > -14.4 && x < -8 && z > -12.7 && z < -7.3;
  const onWest = (x: number, z: number) => x > -22.2 && x < -17.8 && z > -1.2 && z < 17.2;
  const onEast = (x: number, z: number) => x > 17.8 && x < 22.2 && z > -16.2 && z < -0.2;
  const onLoop = (x: number, z: number) =>
    (Math.abs(z - 16) < 1.9 && Math.abs(x) < 21) ||
    (Math.abs(z + 16) < 1.9 && Math.abs(x) < 21) ||
    (Math.abs(x - 16) < 1.9 && Math.abs(z) < 16) ||
    (Math.abs(x + 16) < 1.9 && Math.abs(z) < 16);
  const nearWall = (x: number, z: number) =>
    (Math.abs(x) > 21 && Math.abs(x) < 27.4 && Math.abs(z) < 26.6) ||
    (Math.abs(z) > 21 && Math.abs(z) < 27.4 && Math.abs(x) < 26.6);
  return {
    id: "swamp",
    group: d.group,
    colliders: d.colliders,
    windows: swampWindows,
    bounds: { minX: -32, maxX: 32, minZ: -32, maxZ: 32 },
    spawns: [
      { x: 22, z: 22 },
      { x: -22, z: 22 },
      { x: 22, z: -22 },
      { x: -22, z: -22 },
      { x: 24, z: 0 },
      { x: -24, z: 4 },
    ],
    bossSpawn: { x: 0, z: 0 },
    shop: { x: 11, z: 10.5 },
    start: { x: 0, z: -6, yaw: Math.PI },
    slowAt: (x, z) => !(onPier(x, z) || onCross(x, z) || onA(x, z) || onB(x, z) || onWest(x, z) || onEast(x, z) || onLoop(x, z) || nearWall(x, z)),
    update: (t) => {
      waterMat.uniforms.uTime.value = t;
    },
    background: 0x24362c,
    fog: new THREE.FogExp2(0x1a2820, 0.028),
  };
}

function club(reducedMotion: boolean): MapRuntime {
  propTheme = "club";
  const d: Draft = { parts: [], colliders: [], group: new THREE.Group() };
  addBox(d, 0x16141e, 0, -0.2, 0, 56, 0.4, 56);
  const clubGap = 3.2;
  wallRunX(d, 0x5a3878, -24, -22, 22, 0.9, 4.2, [-16, 10], clubGap);
  wallRunX(d, 0x5a3878, 24, -22, 22, 0.9, 4.2, [-12, 14], clubGap);
  wallRunZ(d, 0x5a3878, -24, -24, 24, 0.9, 4.2, [-10, 8], clubGap);
  wallRunZ(d, 0x5a3878, 24, -24, 24, 0.9, 4.2, [-6, 12], clubGap);
  solid(d, 0x3a2458, 0, -26.6, 50, 0.6, 4.4);
  solid(d, 0x3a2458, 0, 26.6, 50, 0.6, 4.4);
  solid(d, 0x3a2458, -26.6, 0, 0.6, 54, 4.4);
  solid(d, 0x3a2458, 26.6, 0, 0.6, 54, 4.4);
  addBox(d, 0x241830, 0, 4.35, 0, 44, 0.2, 44);
  solid(d, 0x2a2030, -3, 0.5, 2.4, 0.7, 0.75);
  solid(d, 0x2a2030, 4, -2.5, 2.6, 0.75, 0.7);
  solid(d, 0x141018, 0, 6.2, 0.7, 2.2, 1.4);
  solid(d, 0x241820, -5, -6, 1.8, 0.7, 0.65);
  const clubWindows = [
    makeWindow(-16, -24, -16, -25.6, -16, -22.2, "x", clubGap),
    makeWindow(10, -24, 10, -25.6, 10, -22.2, "x", clubGap),
    makeWindow(-12, 24, -12, 25.6, -12, 22.2, "x", clubGap),
    makeWindow(14, 24, 14, 25.6, 14, 22.2, "x", clubGap),
    makeWindow(-24, -10, -25.6, -10, -22.2, -10, "z", clubGap),
    makeWindow(-24, 8, -25.6, 8, -22.2, 8, "z", clubGap),
    makeWindow(24, -6, 25.6, -6, 22.2, -6, "z", clubGap),
    makeWindow(24, 12, 25.6, 12, 22.2, 12, "z", clubGap),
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
  column(d, 0x2a2834, 16, 0, 0.4, 4.2);
  column(d, 0x2a2834, -16, 0, 0.4, 4.2);
  column(d, 0x2a2834, 0, 16, 0.4, 4.2);
  solid(d, 0x241820, -16, -16, 2.4, 1.2, 0.8);
  solid(d, 0x241820, 16, 16, 1.2, 2.6, 0.8);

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
        vec3 col = n > 0.35 ? vec3(0.42, 0.05, 0.2) : n > -0.25 ? vec3(0.04, 0.22, 0.38) : vec3(0.12, 0.22, 0.06);
        outColor = vec4(col, 1.0);
      }
    `,
  });
  disposables.push(floorMat);
  const dance = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), floorMat);
  dance.rotation.x = -Math.PI / 2;
  dance.position.y = 0.12;
  d.group.add(dance);
  disposables.push(dance.geometry);

  neon(d.group, 0xff3d8a, 0, 2.4, -15.9, 8, 0.12, 0.12);
  neon(d.group, 0x39e7ff, -15.9, 2.2, 0, 0.12, 0.12, 8);
  neon(d.group, 0xd6ff4a, 15.9, 1.8, -2, 0.12, 0.12, 6);
  neon(d.group, 0xffc14d, 0, 3.4, 15.9, 6, 0.1, 0.1);
  neon(d.group, 0xff3d8a, -8, 3.6, -8, 3.2, 0.08, 0.08);
  neon(d.group, 0x39e7ff, 8, 3.5, 8, 0.08, 0.08, 3.2);
  neon(d.group, 0xd6ff4a, 0, 3.8, 0, 2.4, 0.08, 0.08);

  finish(d);
  d.group.add(skyDome(0x2a1848, 0x07060e));
  const hemi = new THREE.HemisphereLight(0xd2a0e8, 0x3a2048, 1.35);
  const dim = new THREE.DirectionalLight(0xc8c4ff, 0.55);
  dim.position.set(4, 10, -6);
  const pink = new THREE.PointLight(0xff2bd6, 8, 18, 2);
  pink.position.set(-6, 2.6, -4);
  const cyan = new THREE.PointLight(0x33e7ff, 7, 18, 2);
  cyan.position.set(6, 2.4, 4);
  const amber = new THREE.PointLight(0xffb703, 5, 12, 2);
  amber.position.set(12.2, 2.2, -11.2);
  const lime = new THREE.PointLight(0xb6ff4a, 4, 12, 2);
  lime.position.set(0, 3.2, 8);
  const strobe = new THREE.PointLight(0xfff1c2, 0, 14, 2);
  strobe.position.set(0, 4.2, 0);
  const sweepA = new THREE.SpotLight(0xff4fa3, 6, 22, 0.7, 0.5, 1);
  sweepA.position.set(-4, 4.4, -2);
  sweepA.target.position.set(0, 0, 0);
  const sweepB = new THREE.SpotLight(0x3de7ff, 5, 22, 0.7, 0.5, 1);
  sweepB.position.set(4, 4.4, 2);
  sweepB.target.position.set(0, 0, 2);
  d.group.add(hemi, dim, pink, cyan, amber, lime, strobe, sweepA, sweepA.target, sweepB, sweepB.target);
  neon(d.group, 0xff4fa3, -4, 3.9, 6, 6, 0.08, 0.08);
  neon(d.group, 0x39e7ff, 4, 3.9, -2, 5, 0.08, 0.08);
  neon(d.group, 0xff4fa3, -6, 1.35, 2, 3.6, 0.08, 0.12);
  for (const x of [-1.2, 1.2]) {
    const stack = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 1.6, 0.55),
      new THREE.MeshStandardMaterial({ color: 0x141018, roughness: 0.6 }),
    );
    stack.position.set(x * 3.2, 0.8, 11.2);
    d.group.add(stack);
    neon(d.group, 0xff4fa3, x * 3.2, 1.35, 11.5, 0.45, 0.28, 0.08);
  }

  return {
    id: "club",
    group: d.group,
    colliders: d.colliders,
    windows: clubWindows,
    bounds: { minX: -27.2, maxX: 27.2, minZ: -27.2, maxZ: 27.2 },
    spawns: [
      { x: 18, z: 18 },
      { x: -18, z: 18 },
      { x: 18, z: -14 },
      { x: -18, z: -14 },
      { x: 0, z: 16 },
      { x: 14, z: 0 },
    ],
    bossSpawn: { x: 0, z: 2 },
    shop: { x: 12.2, z: -11.2 },
    start: { x: 0, z: -8, yaw: Math.PI },
    slowAt: () => false,
    update: (t) => {
      floorMat.uniforms.uTime.value = reducedMotion ? 0 : t;
      if (!reducedMotion) {
        const pulse = Math.sin(t * 8);
        strobe.intensity = pulse > 0.9 ? 1.2 : 0;
        pink.intensity = 7 + Math.sin(t * 2.1) * 1.4;
        cyan.intensity = 6 + Math.sin(t * 1.7 + 1) * 1.2;
        const a = t * 0.7;
        sweepA.target.position.set(Math.cos(a) * 6, 0, Math.sin(a) * 6);
        sweepB.target.position.set(Math.cos(a + 2) * 6, 0, Math.sin(a + 1.4) * 5);
        sweepA.position.set(Math.cos(a) * 3, 4.4, Math.sin(a) * 3);
        sweepB.position.set(Math.cos(a + 2.2) * 3, 4.2, Math.sin(a + 2.2) * 3);
      }
    },
    background: 0x120818,
    fog: new THREE.Fog(0x1a1028, 22, 70),
  };
}

function dressLights(group: THREE.Group): void {
  group.traverse((obj) => {
    const light = obj as THREE.DirectionalLight;
    if (!light.isDirectionalLight || light.castShadow) return;
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.5;
    light.shadow.camera.far = 90;
    light.shadow.camera.left = -36;
    light.shadow.camera.right = 36;
    light.shadow.camera.top = 36;
    light.shadow.camera.bottom = -36;
    light.shadow.bias = -0.0004;
  });
}

export function buildMap(id: MapId, reducedMotion: boolean): MapRuntime {
  disposables.length = 0;
  windowSerial = 0;
  const map = id === "beach" ? beach() : id === "swamp" ? swamp() : club(reducedMotion);
  dressLights(map.group);
  return map;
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

function sealBox(x: number, z: number, w: number, depth: number): Collider {
  return { type: "aabb", playerOnly: true, minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: 2.8, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

export function playerSeals(w: WindowDef): Collider[] {
  const ix = w.inX - w.x;
  const iz = w.inZ - w.z;
  const len = Math.hypot(ix, iz) || 1;
  const nx = ix / len;
  const nz = iz / len;
  const thick = 1.12;
  const span = w.width + 0.15;
  const outDist = Math.hypot(w.outX - w.x, w.outZ - w.z);
  const pocket = outDist + 2.4;
  const opening = w.axis === "x" ? sealBox(w.x, w.z, span, thick) : sealBox(w.x, w.z, thick, span);
  const cx = w.x - nx * (thick / 2 + pocket / 2);
  const cz = w.z - nz * (thick / 2 + pocket / 2);
  const yard = w.axis === "x" ? sealBox(w.x, cz, span + 1.8, pocket) : sealBox(cx, w.z, pocket, span + 1.8);
  return [opening, yard];
}

export function pushFromSeals(x: number, z: number, windows: WindowDef[]): { x: number; z: number } {
  const seals = windows.flatMap(playerSeals);
  const rad = 0.4;
  if (!overlaps(x, z, rad, seals)) return { x, z };
  let best = windows[0];
  let bestD = Infinity;
  for (const w of windows) {
    if (!overlaps(x, z, rad, playerSeals(w))) continue;
    const d = Math.hypot(w.x - x, w.z - z);
    if (d < bestD) {
      best = w;
      bestD = d;
    }
  }
  if (!best) return { x, z };
  const ix = best.inX - best.x;
  const iz = best.inZ - best.z;
  const len = Math.hypot(ix, iz) || 1;
  const nx = ix / len;
  const nz = iz / len;
  for (let step = 1; step <= 28; step++) {
    const px = x + nx * 0.32 * step;
    const pz = z + nz * 0.32 * step;
    if (!overlaps(px, pz, rad, seals)) return { x: px, z: pz };
  }
  if (!overlaps(best.inX, best.inZ, rad, seals)) return { x: best.inX, z: best.inZ };
  for (let ring = 1; ring <= 8; ring++) {
    for (let a = 0; a < 8; a++) {
      const ang = (a / 8) * Math.PI * 2;
      const px = best.inX + Math.cos(ang) * ring * 0.5;
      const pz = best.inZ + Math.sin(ang) * ring * 0.5;
      if (!overlaps(px, pz, rad, seals)) return { x: px, z: pz };
    }
  }
  return { x: best.inX, z: best.inZ };
}

export const MAP_BLURBS: Record<MapId, { title: string; place: string; text: string }> = {
  beach: { title: "Salt Shack", place: "Beach", text: "Noon sun, palms, and a bait shop that sells bad ideas." },
  swamp: { title: "Bog Walk", place: "Swamp", text: "Fog, mangroves, and boardwalks over slow water." },
  club: { title: "Klub Keller", place: "Berlin", text: "A basement techno club. Strobes, a sticky bar, one DJ." },
};
