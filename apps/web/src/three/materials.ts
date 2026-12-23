import * as THREE from "three";
import { canvasTexture, makeCanvas, seededRandom, standard } from "./helpers";

const rnd = seededRandom(7);

/** Wood grain drawn in the browser, so there is no texture to download. */
function woodTexture(base: string, dark: string, light: string, planks = false) {
  const size = 1024;
  const { canvas, g } = makeCanvas(size, size);
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);

  for (let i = 0; i < 380; i++) {
    const y = rnd() * size;
    const wave = 3 + rnd() * 9;
    const offset = rnd() * 6;
    g.strokeStyle = rnd() > 0.45 ? dark : light;
    g.globalAlpha = 0.06 + rnd() * 0.16;
    g.lineWidth = 0.6 + rnd() * 3;
    g.beginPath();
    for (let x = 0; x <= size; x += 32) {
      g.lineTo(x, y + Math.sin((x / size) * Math.PI * 2 + offset) * wave);
    }
    g.stroke();
  }

  if (planks) {
    for (let row = 0; row < 8; row++) {
      g.globalAlpha = 0.05 + rnd() * 0.2;
      g.fillStyle = rnd() > 0.5 ? "#000" : "#e0a870";
      g.fillRect(0, row * 128, size, 128);
      g.globalAlpha = 0.8;
      g.fillStyle = "#1c0e06";
      g.fillRect(0, row * 128, size, 3);
      g.fillRect((row * 389) % size, row * 128, 3, 128);
    }
  }
  return canvasTexture(canvas, true);
}

export function createMaterials() {
  const floorMap = woodTexture("#7d4b28", "#321607", "#b37b48", true);
  floorMap.repeat.set(4, 5);
  return {
    oak: standard(0xffffff, 0.55, { map: woodTexture("#96602f", "#42200c", "#cf955c") }),
    walnut: standard(0xffffff, 0.45, { map: woodTexture("#5e351d", "#221006", "#935f39") }),
    floor: standard(0xffffff, 0.4, { map: floorMap }),
    brass: standard(0xd0a04c, 0.32, { metalness: 0.35 }),
    plaster: standard(0xeadfc8, 0.95),
    leather: standard(0x5a1f1b, 0.5),
    paper: standard(0xf6f1e6, 0.9),
    daylight: new THREE.MeshBasicMaterial({ color: 0xfff0d0 }),
  };
}

export type Materials = ReturnType<typeof createMaterials>;

/** A wooden box whose grain runs along its longest side at a constant scale. */
export function addBox(
  parent: THREE.Object3D,
  material: THREE.Material,
  [w, h, d]: [number, number, number],
  [x, y, z]: [number, number, number],
) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const uv = geometry.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  const offsetU = rnd();
  const offsetV = rnd();
  for (let i = 0; i < 24; i++) {
    const [a, b] = faces[i >> 2];
    let u = (uv.getX(i) * a) / 1.7;
    let v = (uv.getY(i) * b) / 1.7;
    if (b > a) [u, v] = [v, u];
    uv.setXY(i, u + offsetU, v + offsetV);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
