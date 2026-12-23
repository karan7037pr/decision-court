import { type Beat, BeatBuilder, countWords, SECONDS_PER_WORD } from "./beats";
import type { TrialEvent } from "./events";

/** Seconds into the gavel scene when the decision appears: just after the hit. */
const DECISION_DELAY = 1.35;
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
  /** Seconds into the current beat. */
  time = 0;
  private playing = false;
  private speed: number = SPEEDS[0];
  private snapshot: PlayerSnapshot;
  private readonly listeners = new Set<() => void>();

  constructor(motion: string) {
    this.builder = new BeatBuilder(motion);
    this.beats = [this.builder.opening];
    this.snapshot = this.takeSnapshot();
  }

  push(...events: TrialEvent[]) {
    for (const event of events) this.beats.push(...this.builder.push(event));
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
    const { duration, kind } = this.beats[this.index];
    this.time += dt * (kind === "gavel" ? 1 : this.speed);
    // At the last beat we have, wait: a live trial may still send more.
    if (this.time >= duration && this.index < this.beats.length - 1) this.goTo(this.index + 1);
    else this.publish();
  }

  play() {
    this.playing = true;
    this.publish();
  }

  pause() {
    this.playing = false;
    this.publish();
  }

  setSpeed(speed: number) {
    this.speed = speed;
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
    this.publish();
  }

  private takeSnapshot(): PlayerSnapshot {
    const beat = this.beats[this.index];
    const atEnd = this.index === this.beats.length - 1 && this.time >= beat.duration;
    return {
      beat,
      playing: this.playing,
      speed: this.speed,
      spokenWords: Math.min(countWords(beat.text), Math.floor(this.time / SECONDS_PER_WORD) + 1),
      decided: beat.kind === "gavel" && this.time >= DECISION_DELAY,
      hasNext: this.nextGroup() !== -1,
      hasVerdict: this.beats.at(-1)!.kind === "gavel",
      waitingFor: atEnd ? this.builder.waitingFor : null,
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
