import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { ease } from "./helpers";
import { mouthShape } from "./lipSync";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const loadModel = (name: string) => loader.loadAsync(`/models/${name}.glb`);

const clips = new Map<string, Promise<THREE.AnimationClip>>();
/** Animations are shared: each file is downloaded once, however many actors use it. */
function loadClip(name: string): Promise<THREE.AnimationClip> {
  let clip = clips.get(name);
  if (!clip) {
    clip = loadModel(name).then((gltf) => gltf.animations[0]);
    clip.catch(() => clips.delete(name)); // allow another try after a network error
    clips.set(name, clip);
  }
  return clip;
}

const UPPER_BODY = /Spine1|Spine2|Neck|Head|Clavicle|UpperArm|Forearm|Hand|Finger/;

function pickTracks(clip: THREE.AnimationClip, keep: (trackName: string) => boolean) {
  const part = clip.clone();
  part.tracks = part.tracks.filter((track) => keep(track.name));
  return part;
}

export interface ActorOptions {
  model: string;
  idle: string;
  talk?: string;
  /** Seated actors keep their legs still and only talk with the upper body. */
  seated?: boolean;
  position: [number, number, number];
  turn?: number;
  /** Changes the loaded model once, before it is animated. */
  dress?: (model: THREE.Object3D, meshes: THREE.SkinnedMesh[]) => void;
}

export interface Speech {
  text: string;
  /** Seconds since this text started. */
  time: number;
  wordSeconds: number;
}

/** One person in the courtroom: body animation, blinking and a moving mouth. */
export class Actor {
  readonly root = new THREE.Group();

  private meshes: THREE.SkinnedMesh[] = [];
  private mixer?: THREE.AnimationMixer;
  private idle?: THREE.AnimationAction;
  private talk?: THREE.AnimationAction;
  private talking = 0; // 0 = listening, 1 = talking; eased so poses blend

  /** `phase` shifts the timing, so people do not move and blink in step. */
  constructor(private readonly options: ActorOptions, private readonly phase: number) {
    this.root.position.set(...options.position);
    this.root.rotation.y = options.turn ?? 0;
  }

  async load() {
    const { model, idle, talk, seated, dress } = this.options;
    const [gltf, idleClip, talkClip] = await Promise.all([
      loadModel(model),
      loadClip(idle),
      talk ? loadClip(talk) : undefined,
    ]);

    const body = gltf.scene;
    body.scale.setScalar(0.01); // the models are in centimetres
    body.traverse((node) => {
      if (node instanceof THREE.SkinnedMesh) {
        node.castShadow = node.receiveShadow = true;
        node.frustumCulled = false; // its bounds do not follow the animation
        this.meshes.push(node);
      }
    });
    if (dress) {
      body.updateMatrixWorld(true);
      dress(body, this.meshes);
    }
    this.root.add(body);

    this.mixer = new THREE.AnimationMixer(body);
    const upper = (name: string) => UPPER_BODY.test(name);
    if (seated) {
      this.play(pickTracks(idleClip, (name) => !upper(name)));
      this.idle = this.play(pickTracks(idleClip, upper));
      if (talkClip) this.talk = this.play(pickTracks(talkClip, upper));
    } else {
      this.idle = this.play(idleClip);
      if (talkClip) this.talk = this.play(talkClip);
    }
  }

  update(time: number, dt: number, speech: Speech | null) {
    if (!this.mixer) return;
    this.talking += ((speech ? 1 : 0) - this.talking) * ease(4, dt);
    if (this.talk) {
      this.talk.setEffectiveWeight(Math.max(1e-4, this.talking));
      this.idle?.setEffectiveWeight(Math.max(1e-4, 1 - this.talking));
    }
    this.mixer.update(dt);

    const { viseme, strength } = speech ? mouthShape(speech.text, speech.time, speech.wordSeconds) : { viseme: 0, strength: 0 };
    const blinkTime = (time + this.phase) % 3.9;
    const blink = blinkTime < 0.18 ? Math.sin((blinkTime / 0.18) * Math.PI) : 0;
    for (const mesh of this.meshes) this.setFace(mesh, viseme, strength, blink, ease(20, dt));
  }

  private play(clip: THREE.AnimationClip) {
    const action = this.mixer!.clipAction(clip).play();
    action.time = this.phase % clip.duration;
    return action;
  }

  private setFace(mesh: THREE.SkinnedMesh, viseme: number, strength: number, blink: number, k: number) {
    const shapes = mesh.morphTargetDictionary;
    const weights = mesh.morphTargetInfluences;
    if (!shapes || !weights) return;
    for (let i = 1; i < 15; i++) {
      const shape = shapes[`AA_VI${String(i).padStart(2, "0")}`];
      if (shape === undefined) continue;
      weights[shape] += ((i === viseme ? strength : 0) - weights[shape]) * k;
    }
    for (const eye of ["AK09", "AK10"]) if (shapes[eye] !== undefined) weights[shapes[eye]] = blink;
  }
}
