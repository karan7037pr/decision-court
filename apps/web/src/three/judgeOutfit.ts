import * as THREE from "three";
import { smooth, standard, v3 } from "./helpers";

/**
 * The model library has no judge, so we dress a man in a jacket as one:
 * - the robe is a copy of his clothes, pushed outwards and re-coloured. It shares
 *   his skeleton, so it moves with him for free;
 * - the wig and white neck bands are small shapes attached to his bones.
 */
export function dressAsJudge(model: THREE.Object3D, meshes: THREE.SkinnedMesh[]) {
  const clothes = meshes.find((mesh) => materialName(mesh) === "body");
  if (!clothes) throw new Error("The judge model has no clothes to turn into a robe");
  const hair = meshes.find((mesh) => materialName(mesh) === "opacity");
  if (hair) hair.visible = false; // the wig covers it

  addRobe(clothes);
  addWigAndBands(clothes.skeleton);
}

const materialName = (mesh: THREE.Mesh) => (mesh.material as THREE.Material).name;

const HIDES_BODY = /Hand|Finger|Head|Foot|Toe/; // the robe does not cover these
const STAYS_VISIBLE = /Hand|Finger|Head|Neck/;

function addRobe(clothes: THREE.SkinnedMesh) {
  const { geometry, skeleton } = clothes;
  const { position, normal, skinIndex, skinWeight } = geometry.attributes;
  const index = geometry.index!;
  const count = position.count;

  /** The bone that moves this vertex the most. */
  const mainBone = (i: number) => {
    let best = 0;
    for (let c = 1; c < 4; c++) if (skinWeight.getComponent(i, c) > skinWeight.getComponent(i, best)) best = c;
    return skeleton.bones[skinIndex.getComponent(i, best)].name;
  };
  const bones = Array.from({ length: count }, (_, i) => mainBone(i));

  // Vertices on a texture seam are duplicated. Average their normals, or the robe would split there.
  const key = (i: number) => [position.getX(i), position.getY(i), position.getZ(i)].map((n) => Math.round(n / 8)).join();
  const normals = new Map<string, THREE.Vector3>();
  for (let i = 0; i < count; i++) {
    const sum = normals.get(key(i)) ?? v3();
    normals.set(key(i), sum.add(v3(normal.getX(i), normal.getY(i), normal.getZ(i))));
  }
  normals.forEach((n) => n.normalize());

  const robePosition = new Float32Array(count * 3);
  const robeNormal = new Float32Array(count * 3);
  const torso = new Float32Array(count);
  const indices = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const n = normals.get(key(i))!;
    const x = position.getX(i);
    const looseness = robeLooseness(bones[i], x); // model units: 100 = 1 cm
    robePosition.set([x + n.x * looseness, position.getY(i) + n.y * looseness, position.getZ(i) + n.z * looseness], i * 3);
    robeNormal.set([n.x, n.y, n.z], i * 3);
    torso[i] = /Spine|Neck|Pelvis|Clavicle/.test(bones[i]) ? 1 : 0;
    for (let c = 0; c < 4; c++) {
      indices[i * 4 + c] = skinIndex.getComponent(i, c);
      weights[i * 4 + c] = skinWeight.getComponent(i, c);
    }
  }

  const robeTriangles: number[] = [];
  const skinTriangles: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (!corners.some((i) => HIDES_BODY.test(bones[i]))) robeTriangles.push(...corners);
    if (corners.some((i) => STAYS_VISIBLE.test(bones[i]))) skinTriangles.push(...corners);
  }

  const robe = new THREE.BufferGeometry();
  robe.setAttribute("position", new THREE.BufferAttribute(robePosition, 3));
  robe.setAttribute("normal", new THREE.BufferAttribute(robeNormal, 3));
  robe.setAttribute("torso", new THREE.BufferAttribute(torso, 1));
  robe.setAttribute("skinIndex", new THREE.BufferAttribute(indices, 4));
  robe.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
  robe.setIndex(robeTriangles);

  const mesh = new THREE.SkinnedMesh(robe, robeMaterial());
  mesh.bind(skeleton, clothes.bindMatrix);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  clothes.parent!.add(mesh);

  // Underneath, keep only the hands and neck, so his jacket never pokes through.
  clothes.geometry = geometry.clone();
  clothes.geometry.setIndex(skinTriangles);
}

function robeLooseness(bone: string, x: number) {
  if (/Neck/.test(bone)) return 60;
  if (/UpperArm|Clavicle/.test(bone)) return 260;
  if (/Forearm/.test(bone)) return 330 + 170 * smooth(4200, 5800, Math.abs(x)); // wide sleeves
  return 230;
}

/** Black cloth with two crimson bands down the front, drawn in the shader so their edges stay sharp. */
function robeMaterial() {
  const material = standard(0x17151b, 0.85, { side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.facingColor = { value: new THREE.Color(0x74182a) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float torso;\nvarying vec3 vRobe;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRobe = vec3(position.xy * 0.01, torso);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 facingColor;\nvarying vec3 vRobe;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float fromCentre = abs(vRobe.x);
        float facing = smoothstep(1.9, 2.1, fromCentre) * (1.0 - smoothstep(6.6, 6.8, fromCentre));
        facing *= step(0.6, vRobe.z) * step(vRobe.y, -2.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, facingColor, facing);`,
      );
  };
  return material;
}

function addWigAndBands(skeleton: THREE.Skeleton) {
  const bone = (name: string) => {
    const found = skeleton.bones.find((b) => b.name === name);
    if (!found) throw new Error(`The judge model has no bone called ${name}`);
    return found;
  };
  const at = (name: string) => bone(name).getWorldPosition(v3());

  const eyes = at("Bip01_LEye").add(at("Bip01_REye")).multiplyScalar(0.5);
  const wig = makeWig();
  wig.position.set(0, eyes.y - 0.012, eyes.z - 0.082);
  wig.scale.setScalar(1.04);
  wig.updateMatrixWorld(true);
  bone("Bip01_Head").attach(wig);

  const neck = at("Bip01_Neck");
  const bands = makeNeckBands();
  bands.position.set(0, neck.y + 0.015, neck.z + 0.115);
  bands.rotation.x = -0.25;
  bands.updateMatrixWorld(true);
  bone("Bip01_Spine2").attach(bands);
}

function makeNeckBands() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.013, 0);
  shape.lineTo(0.013, 0);
  shape.lineTo(0.024, -0.14);
  shape.lineTo(-0.024, -0.14);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.004, bevelEnabled: false });
  const linen = standard("#fbf8f1", 0.85);
  const bands = new THREE.Group();
  for (const side of [-1, 1]) {
    const band = new THREE.Mesh(geometry, linen);
    band.position.x = side * 0.019;
    band.rotation.z = side * 0.12;
    band.castShadow = true;
    bands.add(band);
  }
  return bands;
}

/** A point on a head-shaped surface, for a direction from the centre of the head. */
function headSurface(n: THREE.Vector3) {
  const jaw = smooth(0.05, -0.95, n.y);
  return v3(n.x * 0.104 * (1 - 0.2 * jaw), n.y * 0.132, n.z * 0.112 * (1 - 0.1 * jaw));
}

function makeWig() {
  const wig = new THREE.Group();
  const horsehair = standard(0xe9e3d3, 0.95);
  const shadowed = standard(0xbdb39c, 1);
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    wig.add(mesh);
    return mesh;
  };

  add(wigCap(), horsehair);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const p = v3(side * (0.112 + i * 0.002), 0.05 - i * 0.041, -0.012 - i * 0.003);
      const curl = add(new THREE.CapsuleGeometry(0.0215, 0.062, 6, 16), horsehair);
      curl.position.copy(p);
      curl.rotation.x = Math.PI / 2;
      add(new THREE.TorusGeometry(0.0105, 0.0034, 6, 16), shadowed).position.set(p.x, p.y, p.z + 0.051);
    }
  }
  for (let row = 0; row < 4; row++) {
    for (let i = -3; i <= 3; i++) {
      const angle = i * 0.27;
      const direction = v3(Math.sin(angle) * 0.8, 0.86 + row * 0.02, 0.62 - row * 0.32).normalize();
      const roll = add(new THREE.CapsuleGeometry(0.0095, 0.016, 4, 10), horsehair);
      roll.position.copy(headSurface(direction)).addScaledVector(direction, 0.03);
      roll.rotation.z = Math.PI / 2 - angle;
    }
  }
  return wig;
}

function wigCap() {
  const geometry = new THREE.SphereGeometry(1, 96, 72);
  const position = geometry.attributes.position;
  const n = v3();
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(position, i).normalize();
    const hairline = -0.55 + 1.05 * smooth(-0.5, 0.7, n.z);
    const covered = smooth(hairline - 0.05, hairline + 0.06, n.y);
    const thickness = 0.022 + 0.012 * smooth(0, 0.9, n.y);
    const p = headSurface(n).addScaledVector(n, -0.007 + (thickness + 0.007) * covered);
    position.setXYZ(i, p.x, p.y, p.z);
  }

  // Cut the face out, so the cap can never show through his skin.
  const overFace = (i: number) =>
    position.getZ(i) > 0.02 && position.getY(i) < 0.062 && Math.abs(position.getX(i)) < 0.105;
  const index = geometry.index!;
  const kept: number[] = [];
  for (let t = 0; t < index.count; t += 3) {
    const corners = [index.getX(t), index.getX(t + 1), index.getX(t + 2)];
    if (!corners.some(overFace)) kept.push(...corners);
  }
  geometry.setIndex(kept);
  geometry.computeVertexNormals();
  return geometry;
}
