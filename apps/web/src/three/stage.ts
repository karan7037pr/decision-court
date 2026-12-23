import * as THREE from "three";
import { countWords, type Beat, type Shot } from "@/lib/trial/beats";
import type { Role } from "@/lib/trial/events";
import { Actor } from "./actor";
import { GavelScene } from "./gavel";
import { disposeTree, ease, v3 } from "./helpers";
import { dressAsJudge } from "./judgeOutfit";
import { createMaterials } from "./materials";
import { buildRoom } from "./room";

interface CameraShot {
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Half the width that must stay in view, in degrees. Matters on tall, narrow phones. */
  halfWidth: number;
}

const SHOTS: Record<Shot, CameraShot> = {
  wide: { from: v3(-2.3, 3.1, 6.4), to: v3(0.7, 1.5, -2), halfWidth: 22 },
  judge: { from: v3(0.7, 2.4, -2.2), to: v3(0, 2.2, -4.4), halfWidth: 15 },
  bench: { from: v3(-0.35, 2.45, -2.45), to: v3(0, 2.25, -4.4), halfWidth: 15 },
  prosecutor: { from: v3(-1.2, 1.66, -0.35), to: v3(-1.72, 1.42, 1.35), halfWidth: 15 },
  defense: { from: v3(1.2, 1.62, -0.35), to: v3(1.72, 1.38, 1.35), halfWidth: 15 },
  jury: { from: v3(1.0, 1.8, -0.55), to: v3(4.5, 1.32, -0.35), halfWidth: 23 },
};
const BASE_FOV = 40;
const MAX_FOV = 84;
/** Share of the height the captions cover: the picture moves up by half of it. */
const CAPTION_SPACE = 0.14;

export interface StageOptions {
  /** For people who prefer reduced motion: cut between shots, no shaking or flashing. */
  calm: boolean;
  /** CSS font family for the brass name plate. */
  serifFont: string;
}

/** The 3D courtroom. Plain Three.js: React only gives it a canvas and calls `render`. */
export class CourtroomStage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 1, 0.05, 60);
  private readonly lookAt = v3();
  private readonly spot = new THREE.SpotLight(0xffecd0, 1.0, 14, 0.32, 0.8, 0);
  private readonly fill = new THREE.PointLight(0xfff0dc, 1.2, 7, 0);
  private readonly gavel: GavelScene;
  private readonly actors: Actor[];
  private readonly speakers: Partial<Record<Role, Actor>>;
  private time = 0;
  private placed = false;

  constructor(canvas: HTMLCanvasElement, private readonly options: StageOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const materials = createMaterials();
    const { juryBox } = buildRoom(this.scene, materials, options.serifFont);
    this.addLights();
    this.gavel = new GavelScene(materials, options.calm);

    const judge = new Actor(
      { model: "judge", idle: "m-desk", talk: "m-talk", seated: true, position: [0, 1.03, -4.5], dress: dressAsJudge }, 2.1);
    const prosecutor = new Actor(
      { model: "prosecutor", idle: "m-listen", talk: "m-talk", position: [-1.75, 0, 1.35], turn: 3 }, 7.4);
    const defense = new Actor(
      { model: "defense", idle: "f-listen", talk: "f-talk", position: [1.75, 0, 1.35], turn: -3 }, 11.8);
    const jurors = [
      new Actor({ model: "juror-1", idle: "f-sit", seated: true, position: [-1.05, 0.36, -0.95] }, 4.7),
      new Actor({ model: "juror-2", idle: "m-sit", seated: true, position: [0, 0.36, -0.95] }, 9.3),
      new Actor({ model: "juror-3", idle: "m-sit", seated: true, position: [1.05, 0.36, -0.95] }, 16.2),
    ];
    this.speakers = { judge, prosecutor, defense };
    this.actors = [judge, prosecutor, defense, ...jurors];
    this.scene.add(judge.root, prosecutor.root, defense.root);
    juryBox.add(...jurors.map((juror) => juror.root));
  }

  /** Downloads the people. The empty courtroom can already be rendered before this finishes. */
  async loadPeople() {
    await Promise.all(this.actors.map((actor) => actor.load()));
  }

  resize(width: number, height: number) {
    if (!width || !height) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.setViewOffset(width, height, 0, (height * CAPTION_SPACE) / 2, width, height);
    this.placed = false; // jump to the right framing for the new shape
    this.gavel.resize(width / height);
  }

  /** Draws one frame of `beat`, `beatTime` seconds in. Returns the gavel's flash strength, 0 to 1. */
  render(beat: Beat, beatTime: number, dt: number): number {
    this.time += dt;
    if (beat.kind === "gavel") {
      const flash = this.gavel.update(beatTime);
      this.renderer.render(this.gavel.scene, this.gavel.camera);
      return flash;
    }

    const speaking = beat.speaker && beatTime < countWords(beat.text) * beat.wordSeconds;
    const speaker = speaking ? this.speakers[beat.speaker!] : undefined;
    for (const actor of this.actors) {
      actor.update(this.time, dt, actor === speaker ? { text: beat.text, time: beatTime, wordSeconds: beat.wordSeconds } : null);
    }
    this.moveCamera(beat.shot, dt);
    this.renderer.render(this.scene, this.camera);
    return 0;
  }

  dispose() {
    disposeTree(this.scene);
    disposeTree(this.gavel.scene);
    this.renderer.dispose();
  }

  private moveCamera(name: Shot, dt: number) {
    const shot = SHOTS[name];
    const narrow = 2 * THREE.MathUtils.radToDeg(
      Math.atan(Math.tan(THREE.MathUtils.degToRad(shot.halfWidth)) / this.camera.aspect));
    const fov = Math.min(MAX_FOV, Math.max(BASE_FOV, narrow));

    const k = this.placed && !this.options.calm ? ease(2.6, dt) : 1;
    this.placed = true;
    this.camera.position.lerp(shot.from, k);
    this.lookAt.lerp(shot.to, k);
    this.camera.fov += (fov - this.camera.fov) * k;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.lookAt);

    // Two lights travel with the camera, so faces are never in the dark.
    this.spot.position.copy(this.camera.position).add(SPOT_OFFSET);
    this.spot.target.position.copy(this.lookAt);
    this.fill.position.copy(this.camera.position).add(FILL_OFFSET);
    this.fill.intensity = name === "wide" ? 0.25 : 1.2;
  }

  private addLights() {
    const sky = new THREE.HemisphereLight(0xfff3df, 0x7a5233, 0.62 * Math.PI);
    const sun = new THREE.DirectionalLight(0xffe2b4, Math.PI);
    sun.position.set(-8, 7.5, 3.5);
    sun.target.position.set(1, 0.6, -0.8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 7, bottom: -7, near: 1, far: 24 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sky, sun, sun.target, this.spot, this.spot.target, this.fill);
  }
}

const SPOT_OFFSET = v3(-0.6, 1.1, 0);
const FILL_OFFSET = v3(0.4, 0.6, 0.1);
