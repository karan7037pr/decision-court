import { type Beat, BeatBuilder, clipId, countWords, timedToVoice } from "./beats";
import type { TrialEvent } from "./events";
import type { Sound, Voice } from "./voice";

/** Seconds into the gavel scene when the decision appears: just after the hit. */
const DECISION_DELAY = 1.35;
/** How long a speaker waits for audio that is still downloading before going on without it. */
const MAX_WAIT_FOR_VOICE = 4;
export const SPEEDS = [1, 1.5, 2] as const;

/** What the interface needs to draw. A new object is made only when something visible changes. */
export interface PlayerSnapshot {
  beat: Beat;
  playing: boolean;
  speed: number;
  /** How many words of the caption have been spoken. */
  spokenWords: number;
  /** The gavel has fallen and the decision is on screen. */
  decided: boolean;
  /** There is a later speech or scene to skip to. */
  hasNext: boolean;
  /** The verdict has arrived, so viewers can skip to it. */
  hasVerdict: boolean;
  /** Set when a live trial has not produced the next moment yet: what the court is doing meanwhile. */
  waitingFor: string | null;
  /** Null when this trial has no voices. */
  sound: Sound | null;
}

/**
 * Plays a trial at reading speed. It knows nothing about React or 3D: call
 * `push` with events as they arrive (all at once for a recording) and `tick`
 * on every frame.
 */
export class TrialPlayer {
  private readonly builder: BeatBuilder;
  private readonly beats: Beat[];
  private index = 0;
  /** The beat on screen: beats[index], timed to the voice when there is one. */
  private current: Beat;
  /** The audio clip that sets the pace right now, and its length. */
  private speaking: { id: string; seconds: number } | null = null;
  /** Seconds left to wait for audio before this beat starts. */
  private patience = 0;
  /** Seconds into the current beat. */
  time = 0;
  private playing = false;
  private speed: number = SPEEDS[0];
  private snapshot: PlayerSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(motion: string, private readonly voice: Voice | null = null) {
    this.builder = new BeatBuilder(motion);
    this.beats = [this.builder.opening];
    this.current = this.builder.opening;
    if (voice) voice.onChange = () => this.publish();
    this.snapshot = this.takeSnapshot();
  }

  push(...events: TrialEvent[]) {
    for (const event of events) {
      this.beats.push(...this.builder.push(event));
      if (event.type === "turn") event.sentences?.forEach((_, number) => this.voice?.add(clipId(event.seq, number)));
    }
    this.publish();
  }

  /** How long the trial takes at normal speed, up to the gavel. */
  get minutes() {
    const seconds = this.beats.filter((beat) => beat.kind !== "gavel").reduce((sum, beat) => sum + beat.duration, 0);
    return Math.round(seconds / 60);
  }

  // useSyncExternalStore needs these two as stable functions.
  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly getSnapshot = () => this.snapshot;

  tick(dt: number) {
    if (!this.playing) return;
    if (this.patience > 0 && !this.startVoice(dt)) return;

    const { duration, kind, clip } = this.current;
    const heard = this.speaking && this.voice?.position;
    // While someone speaks, their voice is the clock, so captions and mouths cannot drift away from it.
    if (this.speaking && clip && typeof heard === "number") this.time = Math.max(this.time, heard - clip.from * this.speaking.seconds);
    else this.time += dt * (kind === "gavel" ? 1 : this.speed);
    // At the last beat we have, wait: a live trial may still send more.
    if (this.time >= duration && this.index < this.beats.length - 1) this.goTo(this.index + 1);
    else this.publish();
  }

  play() {
    this.playing = true;
    this.voice?.start();
    if (this.speaking) this.voice?.resume();
    this.publish();
  }

  pause() {
    this.playing = false;
    this.voice?.pause();
    this.publish();
  }

  setSpeed(speed: number) {
    this.speed = speed;
    this.voice?.setSpeed(speed);
    this.publish();
  }

  /** Mute or unmute. A voice that was off starts again with the next sentence. */
  toggleSound() {
    this.voice?.toggle();
    this.publish();
  }

  /** Skip the rest of the current speech. */
  next() {
    const next = this.nextGroup();
    if (next !== -1) this.goTo(next);
  }

  skipToVerdict() {
    const votes = this.beats.findIndex((beat) => beat.kind === "votes");
    if (votes > this.index) this.goTo(votes);
    else this.next();
    this.play();
  }

  restart() {
    this.goTo(0);
    this.play();
  }

  private nextGroup() {
    const { group } = this.beats[this.index];
    return this.beats.findIndex((beat, i) => i > this.index && beat.group !== group);
  }

  private goTo(index: number) {
    this.index = index;
    this.time = 0;
    this.current = this.beats[index];
    this.patience = 0;
    const { clip } = this.current;
    if (clip && clip.from > 0 && clip.id === this.speaking?.id) {
      // The next caption of the same sentence: the voice simply continues.
      this.current = timedToVoice(this.current, this.speaking.seconds);
    } else {
      this.speaking = null;
      this.voice?.pause();
      if (clip?.from === 0 && this.voice) this.patience = MAX_WAIT_FOR_VOICE;
    }
    this.publish();
  }

  /** Starts the voice of this beat. False while its audio is still downloading. */
  private startVoice(dt: number): boolean {
    const { clip } = this.current;
    const length = clip && this.voice ? this.voice.lengthOf(clip.id) : null;
    if (length === "loading" && this.patience > dt) {
      this.patience -= dt;
      return false;
    }
    this.patience = 0;
    if (clip && typeof length === "number") {
      this.speaking = { id: clip.id, seconds: length };
      this.current = timedToVoice(this.current, length);
      this.voice?.play(clip.id, this.speed);
    }
    return true;
  }

  private takeSnapshot(): PlayerSnapshot {
    const beat = this.current;
    const atEnd = this.index === this.beats.length - 1 && this.time >= beat.duration;
    return {
      beat,
      playing: this.playing,
      speed: this.speed,
      spokenWords: Math.min(countWords(beat.text), Math.floor(this.time / beat.wordSeconds) + 1),
      decided: beat.kind === "gavel" && this.time >= DECISION_DELAY,
      hasNext: this.nextGroup() !== -1,
      hasVerdict: this.beats.at(-1)!.kind === "gavel",
      waitingFor: atEnd ? this.builder.waitingFor : null,
      sound: this.voice?.hasClips ? this.voice.sound : null,
    };
  }

  private publish() {
    const next = this.takeSnapshot();
    const keys = Object.keys(next) as (keyof PlayerSnapshot)[];
    if (keys.every((key) => next[key] === this.snapshot[key])) return;
    this.snapshot = next;
    this.listeners.forEach((listener) => listener());
  }
}
