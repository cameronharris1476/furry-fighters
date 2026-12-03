import * as THREE from "three";

export interface HandOptions {
  arm?: boolean;
  sleeve?: boolean;
  fur?: number;
  sleeveColor?: number;
}

function canvasMat(paint: (g: CanvasRenderingContext2D) => void, color: number, rough: number): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (g) paint(g);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map, color, roughness: rough, metalness: 0 });
}

function furMaterial(hex: number): THREE.MeshStandardMaterial {
  const tint = new THREE.Color(hex);
  return canvasMat((g) => {
    g.fillStyle = `#${tint.getHexString()}`;
    g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 80; i++) {
      const x = (i * 17) % 64;
      const y = (i * 29) % 64;
      g.fillStyle = i % 3 === 0 ? "rgba(0,0,0,0.28)" : "rgba(255,255,255,0.16)";
      g.fillRect(x, y, 2, 5);
    }
  }, 0xffffff, 0.78);
}

function leatherMaterial(): THREE.MeshStandardMaterial {
  return canvasMat((g) => {
    g.fillStyle = "#3a2c22";
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = "rgba(20,12,8,0.55)";
    for (let y = 8; y < 64; y += 14) {
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(16, y + 3, 40, y - 2, 64, y + 1);
      g.stroke();
    }
    g.strokeStyle = "rgba(210,170,120,0.35)";
    g.strokeRect(4, 4, 56, 56);
  }, 0xffffff, 0.62);
}

function piece(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  return mesh;
}

/** Fingers close around a handle that runs along local Z. The palm faces +Y. */
export function createHand(gripRadius = 0.014, opts: HandOptions = {}): THREE.Group {
  const furHex = opts.fur ?? 0xe07a32;
  const sleeveHex = opts.sleeveColor ?? 0xc4452d;
  const fur = furMaterial(furHex);
  const leather = leatherMaterial();
  const hand = new THREE.Group();
  const palm = piece(new THREE.BoxGeometry(0.07, 0.022, 0.062), leather);
  palm.position.set(0, gripRadius + 0.018, -0.004);
  const roll = piece(new THREE.CylinderGeometry(0.009, 0.009, 0.062, 8), leather);
  roll.rotation.x = Math.PI / 2;
  roll.position.set(0.016, gripRadius + 0.03, -0.006);
  hand.add(palm, roll);
  const dist = gripRadius + 0.016;
  for (let i = 0; i < 4; i++) {
    const z = -0.024 + i * 0.015;
    const angles = [0.55, 1.35, 2.15];
    const lengths = [0.028, 0.022, 0.016];
    const knuckle = piece(new THREE.SphereGeometry(0.01, 8, 6), leather);
    knuckle.position.set(0.02, gripRadius + 0.028, z);
    hand.add(knuckle);
    angles.forEach((angle, s) => {
      const rad = 0.008 - s * 0.001;
      const geo = new THREE.CapsuleGeometry(rad, Math.max(0.006, lengths[s] - rad), 3, 6);
      geo.rotateZ(Math.PI / 2);
      const seg = piece(geo, leather);
      const reach = dist + lengths[s] * 0.35;
      seg.position.set(Math.sin(angle) * reach, Math.cos(angle) * reach, z);
      seg.rotation.z = -angle;
      hand.add(seg);
    });
  }
  const thumbA = piece(new THREE.CapsuleGeometry(0.008, 0.02, 3, 6), leather);
  thumbA.rotation.z = 1.2;
  thumbA.position.set(-gripRadius - 0.016, gripRadius + 0.004, 0.018);
  const thumbB = piece(new THREE.CapsuleGeometry(0.007, 0.016, 3, 6), fur);
  thumbB.rotation.set(0.5, 0.2, 0.9);
  thumbB.position.set(-0.004, gripRadius + 0.02, 0.006);
  const thumbKnuckle = piece(new THREE.SphereGeometry(0.01, 8, 6), leather);
  thumbKnuckle.position.set(-0.02, gripRadius + 0.006, 0.02);
  hand.add(thumbA, thumbB, thumbKnuckle);
  const wrist = piece(new THREE.CylinderGeometry(0.014, 0.02, 0.028, 10), fur);
  wrist.rotation.x = Math.PI / 2;
  wrist.position.set(0, gripRadius + 0.012, 0.04);
  hand.add(wrist);
  if (opts.sleeve !== false) {
    const sleeveMat = new THREE.MeshStandardMaterial({ color: sleeveHex, roughness: 0.72, metalness: 0 });
    const sleeve = piece(new THREE.CylinderGeometry(0.02, 0.017, 0.028, 10), sleeveMat);
    sleeve.rotation.x = Math.PI / 2;
    sleeve.position.set(0, gripRadius + 0.008, 0.055);
    hand.add(sleeve);
  }
  if (opts.arm) {
    const cloth = new THREE.MeshStandardMaterial({ color: sleeveHex, roughness: 0.78, metalness: 0 });
    const forearm = piece(new THREE.CylinderGeometry(0.018, 0.016, 0.07, 10), cloth);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, gripRadius + 0.006, 0.095);
    hand.add(forearm);
  }
  return hand;
}

export function skinMaterial(): THREE.MeshStandardMaterial {
  return furMaterial(0xe07a32);
}
