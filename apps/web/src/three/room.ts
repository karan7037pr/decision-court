import * as THREE from "three";
import { canvasTexture, makeCanvas, standard } from "./helpers";
import { makeGavel } from "./gavel";
import { addBox, type Materials } from "./materials";

type Parent = THREE.Object3D;

/** Builds the whole wood-panelled room. Returns the jury box, so jurors can sit in it. */
export function buildRoom(scene: THREE.Scene, m: Materials, serifFont: string) {
  scene.background = new THREE.Color(0x3a2010);
  addShell(scene, m);
  addWindows(scene, m);
  addBench(scene, m, serifFont);
  addColumns(scene, m);
  addScales(scene, m);
  addCounselTables(scene, m);
  addGallery(scene, m);
  addLamps(scene, m);
  return { juryBox: addJuryBox(scene, m) };
}

const noShadow = (group: THREE.Object3D) => group.traverse((o) => void (o.castShadow = false));

/** A framed wall panel, standing on `y`. */
function addPanel(p: Parent, m: Materials, x: number, y: number, z: number, w: number, h: number) {
  const t = 0.07;
  addBox(p, m.walnut, [w - 0.05, h - 0.05, 0.03], [x, y + h / 2, z]);
  addBox(p, m.oak, [w - 0.34, h - 0.34, 0.05], [x, y + h / 2, z + 0.012]);
  for (const py of [y + t / 2, y + h - t / 2]) addBox(p, m.oak, [w, t, 0.08], [x, py, z + 0.02]);
  for (const px of [x - w / 2 + t / 2, x + w / 2 - t / 2]) addBox(p, m.oak, [t, h, 0.08], [px, y + h / 2, z + 0.02]);
}

function addShell(scene: THREE.Scene, m: Materials) {
  const wall = (width: number, x: number, z: number, turn: number) => {
    const g = new THREE.Group();
    const columns = 6;
    const w = width / columns;
    addBox(g, m.plaster, [width, 5.2, 0.2], [0, 2.6, -0.12]);
    for (let i = 0; i < columns; i++) {
      const px = -width / 2 + (i + 0.5) * w;
      addPanel(g, m, px, 0.18, 0, w - 0.1, 1);
      addPanel(g, m, px, 1.26, 0, w - 0.1, 2.1);
    }
    addBox(g, m.walnut, [width, 0.18, 0.12], [0, 0.09, 0.03]);
    addBox(g, m.walnut, [width, 0.16, 0.2], [0, 3.46, 0.05]);
    addBox(g, m.oak, [width, 0.22, 0.3], [0, 5.08, 0.05]);
    g.position.set(x, 0, z);
    g.rotation.y = turn;
    noShadow(g);
    scene.add(g);
  };
  wall(12, 0, -5.7, 0);
  wall(12, 0, 7.6, Math.PI);
  wall(13.4, 5.9, 0.95, -Math.PI / 2);
  wall(13.4, -5.9, 0.95, Math.PI / 2);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 14), m.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = 1;
  floor.receiveShadow = true;
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(12, 14), m.plaster);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, 5.2, 1);
  scene.add(floor, ceiling);
  for (let i = -2; i <= 2; i++) addBox(scene, m.walnut, [0.26, 0.24, 13.4], [i * 2.3, 5.06, 0.95]).castShadow = false;

  for (const x of [-0.62, 0.62]) {
    addBox(scene, m.walnut, [1.16, 2.9, 0.1], [x, 1.45, 7.46]);
    addBox(scene, m.oak, [0.8, 0.9, 0.06], [x, 0.95, 7.4]);
    addBox(scene, m.oak, [0.8, 1.1, 0.06], [x, 2.2, 7.4]);
  }
}

function addWindows(scene: THREE.Scene, m: Materials) {
  for (const z of [-2.9, 0.1, 3.1]) {
    const w = new THREE.Group();
    w.position.set(-5.74, 2.95, z);
    w.rotation.y = Math.PI / 2;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 2.9), m.daylight);
    glass.position.z = 0.05;
    w.add(glass);
    for (const x of [-0.66, 0, 0.66]) addBox(w, m.walnut, [x ? 0.12 : 0.05, 3.05, 0.1], [x, 0, 0.08]);
    for (const y of [-1.5, -0.5, 0.5, 1.5]) addBox(w, m.walnut, [1.4, Math.abs(y) > 1 ? 0.12 : 0.045, 0.1], [0, y, 0.08]);
    noShadow(w);
    scene.add(w);
  }
}

function addBench(scene: THREE.Scene, m: Materials, serifFont: string) {
  addBox(scene, m.walnut, [5.2, 0.2, 2.6], [0, 0.1, -4.4]);
  addBox(scene, m.oak, [4.6, 0.2, 2.3], [0, 0.3, -4.5]);
  addBox(scene, m.walnut, [3.6, 1.24, 0.12], [0, 1.02, -3.52]);
  for (const x of [-1.2, 0, 1.2]) addPanel(scene, m, x, 0.42, -3.44, 1.14, 1.16);
  for (const x of [-1.78, 1.78]) addBox(scene, m.walnut, [0.1, 1.24, 1.2], [x, 1.02, -4.1]);
  addBox(scene, m.oak, [3.9, 0.09, 0.72], [0, 1.68, -3.68]);
  addBox(scene, m.walnut, [3.98, 0.05, 0.8], [0, 1.61, -3.68]);

  // Brass name plate
  const { canvas, g } = makeCanvas(1024, 180);
  g.fillStyle = "#c99b48";
  g.fillRect(0, 0, 1024, 180);
  g.strokeStyle = g.fillStyle = "#2a1408";
  g.lineWidth = 5;
  g.strokeRect(12, 12, 1000, 156);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `104px ${serifFont}`;
  g.fillText("The courtRoom", 512, 96);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 0.31),
    standard(0xffffff, 0.45, { map: canvasTexture(canvas) }),
  );
  plate.position.set(0, 1.32, -3.37);
  scene.add(plate);

  // The judge's chair and the wall behind it
  addBox(scene, m.walnut, [0.92, 1.75, 0.16], [0, 1.95, -5.12]);
  addBox(scene, m.leather, [0.74, 1.5, 0.1], [0, 1.92, -5.02]);
  addBox(scene, m.walnut, [2.5, 3.6, 0.1], [0, 2.3, -5.52]);
  addBox(scene, m.oak, [2.8, 0.2, 0.36], [0, 4.14, -5.45]);

  const block = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.11, 0.035, 32), m.walnut);
  block.position.set(0.72, 1.745, -3.6);
  const gavel = makeGavel(m, 0.17);
  gavel.position.set(0.72, 1.815, -3.6);
  gavel.rotation.set(Math.PI / 2, 0, 0.35);
  scene.add(block, gavel);
}

function addColumns(scene: THREE.Scene, m: Materials) {
  for (const x of [-4.6, -1.62, 1.62, 4.6]) {
    addBox(scene, m.walnut, [0.5, 0.3, 0.3], [x, 0.15, -5.4]);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 4, 32), m.oak);
    shaft.position.set(x, 2.3, -5.4);
    shaft.castShadow = true;
    scene.add(shaft);
    for (const y of [0.36, 4.28]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 32), m.brass);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, y, -5.4);
      scene.add(ring);
    }
    addBox(scene, m.walnut, [0.52, 0.22, 0.36], [x, 4.45, -5.4]);
  }
}

/** The scales of justice above the judge. */
function addScales(scene: THREE.Scene, m: Materials) {
  const g = new THREE.Group();
  g.position.set(0, 3.42, -5.36);
  const add = (geometry: THREE.BufferGeometry, x: number, y: number, z = 0, material: THREE.Material = m.brass) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  add(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 48), 0, 0, -0.08, m.oak).rotation.x = Math.PI / 2;
  add(new THREE.TorusGeometry(0.62, 0.035, 12, 64), 0, 0, -0.04);
  add(new THREE.CylinderGeometry(0.016, 0.024, 0.72, 12), 0, -0.02);
  add(new THREE.SphereGeometry(0.036, 16, 12), 0, 0.37);
  add(new THREE.CylinderGeometry(0.12, 0.15, 0.045, 24), 0, -0.39);
  add(new THREE.CapsuleGeometry(0.014, 0.72, 4, 10), 0, 0.27).rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    for (const k of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.004, 0.004, 0.36, 6), side * 0.36 + k * 0.06, 0.1).rotation.z = k * 0.34;
    }
    add(new THREE.SphereGeometry(0.145, 24, 10, 0, Math.PI * 2, Math.PI * 0.68, Math.PI * 0.32), side * 0.36, 0.03);
  }
  scene.add(g);
}

function addCounselTables(scene: THREE.Scene, m: Materials) {
  for (const x of [-1.75, 1.75]) {
    addBox(scene, m.oak, [1.7, 0.06, 0.74], [x, 0.78, 0.62]);
    addBox(scene, m.walnut, [1.76, 0.04, 0.8], [x, 0.735, 0.62]);
    addBox(scene, m.walnut, [1.56, 0.62, 0.06], [x, 0.4, 0.34]);
    for (const k of [-0.76, 0.76]) addBox(scene, m.walnut, [0.1, 0.72, 0.6], [x + k, 0.36, 0.62]);
    addBox(scene, m.paper, [0.21, 0.012, 0.29], [x - 0.35, 0.818, 0.55]).rotation.y = 0.1;
    addBox(scene, m.paper, [0.21, 0.012, 0.29], [x - 0.3, 0.83, 0.58]).rotation.y = -0.12;
    addBox(scene, m.leather, [0.25, 0.045, 0.33], [x + 0.42, 0.832, 0.6]).rotation.y = -0.15;
  }
}

function addJuryBox(scene: THREE.Scene, m: Materials) {
  const box = new THREE.Group();
  box.position.set(3.72, 0, -0.35);
  box.rotation.y = -Math.PI / 2;
  addBox(box, m.walnut, [3.7, 0.24, 1.9], [0, 0.12, -0.95]);
  addBox(box, m.walnut, [3.7, 0.92, 0.08], [0, 0.6, -0.02]);
  for (const x of [-1.21, 0, 1.21]) addPanel(box, m, x, 0.16, 0.04, 1.15, 0.84);
  addBox(box, m.oak, [3.86, 0.07, 0.26], [0, 1.06, 0]);
  for (const x of [-1.82, 1.82]) addBox(box, m.walnut, [0.1, 1, 1.9], [x, 0.56, -0.95]);
  for (const x of [-1.05, 0, 1.05]) {
    addBox(box, m.walnut, [0.62, 1.2, 0.09], [x, 0.9, -1.2]);
    addBox(box, m.leather, [0.52, 1.05, 0.07], [x, 0.9, -1.14]);
  }
  scene.add(box);
  return box;
}

/** The rail and the public benches at the back. */
function addGallery(scene: THREE.Scene, m: Materials) {
  const profile = [[0.022, 0], [0.036, 0.06], [0.024, 0.16], [0.04, 0.4], [0.026, 0.62], [0.034, 0.78], [0.022, 0.84]];
  const post = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 12);
  const matrix = new THREE.Matrix4();
  for (const side of [-1, 1]) {
    addBox(scene, m.oak, [4.3, 0.08, 0.16], [side * 3.05, 0.98, 2.75]);
    addBox(scene, m.walnut, [4.3, 0.1, 0.12], [side * 3.05, 0.08, 2.75]);
    const posts = new THREE.InstancedMesh(post, m.oak, 17);
    for (let i = 0; i < 17; i++) posts.setMatrixAt(i, matrix.makeTranslation(side * 3.05 - 2 + i * 0.25, 0.12, 2.75));
    posts.frustumCulled = false;
    scene.add(posts);
    for (const z of [3.8, 4.95, 6.1]) {
      addBox(scene, m.oak, [4, 0.07, 0.42], [side * 3, 0.46, z - 0.1]);
      addBox(scene, m.walnut, [4, 0.62, 0.06], [side * 3, 0.76, z + 0.14]);
      addBox(scene, m.oak, [4.1, 0.07, 0.12], [side * 3, 1.09, z + 0.14]);
    }
  }
}

function addLamps(scene: THREE.Scene, m: Materials) {
  const globe = standard(0xfff1d4, 0.5, { emissive: 0xffd597, emissiveIntensity: 0.9 });
  for (const [x, z] of [[-2.3, -1.8], [2.3, -1.8], [0, 2.6]]) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), globe);
    bulb.position.set(x, 3.9, z);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), m.brass);
    rod.position.set(x, 4.5, z);
    const light = new THREE.PointLight(0xffd9a3, 0.8, 9, 0);
    light.position.set(x, 3.6, z);
    scene.add(bulb, rod, light);
  }
}
