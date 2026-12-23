import * as THREE from "three";
import { canvasTexture, makeCanvas, seededRandom, smooth, v3 } from "./helpers";
import { addBox, type Materials } from "./materials";

const outline = (points: [number, number][]) => points.map(([x, y]) => new THREE.Vector2(x, y));

export function makeGavel(m: Materials, scale: number) {
  const gavel = new THREE.Group();
  const lathe = (points: [number, number][], material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(outline(points), 48), material);
    mesh.castShadow = mesh.receiveShadow = true;
    gavel.add(mesh);
    return mesh;
  };

  lathe(
    [[0, -0.5], [0.27, -0.5], [0.31, -0.46], [0.31, -0.34], [0.27, -0.31], [0.25, -0.27], [0.24, -0.14],
     [0.26, 0], [0.24, 0.14], [0.25, 0.27], [0.27, 0.31], [0.31, 0.34], [0.31, 0.46], [0.27, 0.5], [0, 0.5]],
    m.walnut,
  );
  for (const y of [-0.2, 0.2]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.264, 0.264, 0.05, 48), m.brass);
    band.position.y = y;
    gavel.add(band);
  }
  const handle = lathe(
    [[0, 0], [0.065, 0], [0.05, 0.3], [0.045, 0.9], [0.062, 1.35], [0.075, 1.6], [0.05, 1.68], [0.08, 1.76],
     [0.06, 1.86], [0, 1.88]],
    m.oak,
  );
  handle.rotation.z = -Math.PI / 2;
  handle.position.x = 0.2;
  gavel.scale.setScalar(scale);
  return gavel;
}

/** Seconds into the scene when the gavel hits the wood. */
export const GAVEL_HIT = 0.62;

const SPLINTERS = 140;
const easeOut = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/** The ending: a gavel swings into the screen and cracks the wood. */
export class GavelScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(45, 1, 0.1, 60);

  private readonly gavel: THREE.Group;
  private readonly cracks: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly splinters: THREE.InstancedMesh;
  private readonly flights: { velocity: THREE.Vector3; spin: THREE.Vector2; size: number }[];

  private readonly handleDirection = v3(Math.cos(-0.65), Math.sin(-0.65), 0);
  private readonly swingAxis = this.handleDirection.clone().cross(v3(0, 0, 1));
  private readonly strikePose = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, -0.65, 0));
  private readonly restPose = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.1, 0.3, -0.35));
  private readonly scratch = {
    matrix: new THREE.Matrix4(),
    quaternion: new THREE.Quaternion(),
    euler: new THREE.Euler(),
    position: v3(),
    scale: v3(),
    rest: v3(),
  };

  constructor(m: Materials, private readonly calm: boolean) {
    const rnd = seededRandom(91);
    this.scene.background = new THREE.Color(0x1c0d06);
    for (let row = -9; row <= 9; row++) addBox(this.scene, m.walnut, [30, 0.985, 0.5], [0, row, -0.25]);

    this.scene.add(new THREE.HemisphereLight(0xffe6c4, 0x4a2a16, 0.42 * Math.PI));
    const key = new THREE.DirectionalLight(0xffdca8, 0.95 * Math.PI);
    key.position.set(-6, 8, 11);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 1, far: 32 });
    key.shadow.bias = -0.0006;
    this.scene.add(key);

    this.cracks = new THREE.Mesh(
      new THREE.PlaneGeometry(17, 17),
      new THREE.MeshBasicMaterial({ map: crackTexture(rnd), transparent: true, depthWrite: false }),
    );
    this.cracks.position.z = 0.015;
    this.gavel = makeGavel(m, 3.6);
    this.splinters = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.05, 0.035), m.oak, SPLINTERS);
    this.splinters.frustumCulled = false;
    this.scene.add(this.cracks, this.gavel, this.splinters);

    this.flights = Array.from({ length: SPLINTERS }, () => {
      const angle = rnd() * Math.PI * 2;
      const speed = 2.5 + rnd() * 9;
      return {
        velocity: v3(Math.cos(angle) * speed, Math.sin(angle) * speed + 2.5, 2 + rnd() * 8),
        spin: new THREE.Vector2(rnd() * 18, rnd() * 18),
        size: 0.4 + rnd() * 1.5,
      };
    });
  }

  resize(aspect: number) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.9 ? 62 : 45;
    this.camera.updateProjectionMatrix();
  }

  /** Pose everything for `t` seconds into the scene. Returns the flash strength, 0 to 1. */
  update(t: number): number {
    const since = t - GAVEL_HIT;
    const hit = since >= 0;
    this.swing(t, since);

    this.cracks.visible = hit;
    this.cracks.scale.setScalar(0.35 + 0.65 * easeOut(since / 0.16));
    // Fade the cracks once the decision appears, so the sentence stays easy to read.
    this.cracks.material.opacity = 1 - 0.7 * smooth(0.6, 1.5, since);
    this.throwSplinters(since);

    const shake = hit && !this.calm ? Math.exp(-since * 5.5) * 0.4 : 0;
    const drift = 1 - easeOut((since + 0.1) / 1.1);
    this.camera.position.set(
      -3 * drift + Math.sin(since * 71) * shake,
      -1.6 * drift + Math.sin(since * 93) * shake,
      11.5,
    );
    this.camera.lookAt(0, 0, 0);
    this.camera.rotation.z += Math.sin(since * 55) * shake * 0.05;
    return hit && !this.calm ? Math.max(0, 0.75 - since * 4) : 0;
  }

  private swing(t: number, since: number) {
    const { quaternion, rest } = this.scratch;
    const reach = 6.8;
    const progress = Math.min(1, t / GAVEL_HIT);
    const angle = 1.1 * (1 - progress ** 3);
    const settle = easeOut((since - 0.6) / 0.8);
    const bounce = since > 0 && since < 0.4 ? Math.sin((since / 0.4) * Math.PI) * 0.4 : 0;

    const position = this.gavel.position.copy(this.handleDirection).multiplyScalar(reach * (1 - Math.cos(angle)));
    position.z = 1.8 + reach * Math.sin(angle) + bounce;
    position.lerp(this.camera.aspect < 0.9 ? rest.set(0.6, -5.4, 1.3) : rest.set(4.2, -3.9, 1.3), settle);
    this.gavel.quaternion
      .copy(quaternion.setFromAxisAngle(this.swingAxis, -angle))
      .multiply(this.strikePose)
      .slerp(this.restPose, settle);
  }

  private throwSplinters(since: number) {
    this.splinters.visible = since >= 0 && since < 2.2;
    if (!this.splinters.visible) return;
    const { matrix, quaternion, euler, position, scale } = this.scratch;
    this.flights.forEach(({ velocity, spin, size }, i) => {
      euler.set(spin.x * since, spin.y * since, since * 7);
      position.set(velocity.x * since, velocity.y * since - 8.5 * since * since, 0.2 + velocity.z * since);
      matrix.compose(position, quaternion.setFromEuler(euler), scale.setScalar(size));
      this.splinters.setMatrixAt(i, matrix);
    });
    this.splinters.instanceMatrix.needsUpdate = true;
  }
}

function crackTexture(rnd: () => number) {
  const { canvas, g } = makeCanvas(2048, 2048);
  g.translate(1024, 1024);
  g.lineCap = "round";

  const line = (color: string, width: number, x1: number, y1: number, x2: number, y2: number) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  };
  const crack = (x: number, y: number, angle: number, length: number, width: number) => {
    let done = 0;
    while (done < length) {
      const step = 22 + rnd() * 46;
      const heading = angle + (rnd() - 0.5) * 0.8;
      const nx = x + Math.cos(heading) * step;
      const ny = y + Math.sin(heading) * step;
      const w = width * (1 - done / length) + 0.8;
      line("rgba(214,150,92,.5)", w + 3, x + 2, y + 2, nx + 2, ny + 2);
      line("#0b0402", w, x, y, nx, ny);
      if (rnd() < 0.2 && width > 5) {
        crack(nx, ny, angle + (rnd() > 0.5 ? 0.7 : -0.7), (length - done) * 0.5, w * 0.5);
      }
      [x, y] = [nx, ny];
      done += step;
    }
  };
  for (let i = 0; i < 17; i++) {
    crack(0, 0, (i / 17) * Math.PI * 2 + rnd() * 0.25, 520 + rnd() * 460, 9 + rnd() * 9);
  }
  return canvasTexture(canvas);
}
