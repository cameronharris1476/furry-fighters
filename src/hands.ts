import * as THREE from "three";

export function skinMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (g) {
    const shade = g.createLinearGradient(0, 0, 32, 64);
    shade.addColorStop(0, "#e7c2a4");
    shade.addColorStop(1, "#a67b58");
    g.fillStyle = shade;
    g.fillRect(0, 0, 32, 64);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map, color: 0xc9a07c, roughness: 0.74, metalness: 0 });
}

function box(skin: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(x, y, z), skin);
  mesh.frustumCulled = false;
  return mesh;
}

/** Fingers close around a handle on local Z. Palm sits on +Y. */
export function createHand(gripRadius = 0.014, opts: { arm?: boolean; sleeve?: boolean } = {}): THREE.Group {
  const skin = skinMaterial();
  const hand = new THREE.Group();
  const palm = box(skin, 0.048, 0.016, 0.052);
  palm.position.set(0, gripRadius + 0.016, 0);
  hand.add(palm);
  const dist = gripRadius + 0.011;
  for (let i = 0; i < 4; i++) {
    const z = -0.018 + i * 0.012;
    const angles = [0.45, 1.2, 2.05];
    const lengths = [0.02, 0.016, 0.013];
    angles.forEach((angle, s) => {
      const seg = box(skin, lengths[s], 0.009 - s * 0.001, 0.01);
      const r = dist + s * 0.001;
      seg.position.set(Math.sin(angle) * r, Math.cos(angle) * r, z);
      seg.rotation.z = -angle;
      hand.add(seg);
    });
  }
  const thumbA = box(skin, 0.02, 0.011, 0.013);
  thumbA.position.set(-gripRadius - 0.01, gripRadius * 0.3, 0.02);
  thumbA.rotation.z = 1.0;
  const thumbB = box(skin, 0.016, 0.01, 0.012);
  thumbB.position.set(-gripRadius * 0.15, gripRadius + 0.014, 0.006);
  thumbB.rotation.set(0.35, 0.7, 0.15);
  hand.add(thumbA, thumbB);
  if (opts.arm === false) return hand;
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.1, 8), skin);
  forearm.rotation.x = Math.PI / 2;
  forearm.position.set(0, gripRadius + 0.004, 0.068);
  forearm.scale.set(1.08, 0.86, 1);
  forearm.frustumCulled = false;
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.015, 0.026, 8), skin);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.set(0, gripRadius + 0.008, 0.026);
  wrist.scale.set(1.2, 0.68, 1);
  wrist.frustumCulled = false;
  hand.add(forearm, wrist);
  if (opts.sleeve) {
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.034, 0.03, 0.05, 8),
      new THREE.MeshStandardMaterial({ color: 0xc4452d, roughness: 0.72, metalness: 0 }),
    );
    sleeve.rotation.x = Math.PI / 2;
    sleeve.scale.set(1, 0.7, 0.55);
    sleeve.position.set(0, gripRadius + 0.004, 0.1);
    sleeve.frustumCulled = false;
    hand.add(sleeve);
  }
  return hand;
}
