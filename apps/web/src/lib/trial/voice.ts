/** "blocked": the browser wants a click before it plays sound. "gone": there is no more audio for this trial. */
export type Sound = "on" | "off" | "blocked" | "gone";

type Clip = { state: "waiting" | "loading" | "failed" } | { state: "ready"; url: string; seconds: number };

const MAX_DOWNLOADS = 3;
const MAX_FAILURES = 3; // in a row; then we stop asking
const SILENCE = "data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";

/**
 * Downloads and plays the spoken sentences ("clips") of one trial.
 * Sound is an extra: nothing here throws, and a missing clip just means silence.
 */
export class Voice {
  sound: Sound = "on";
  /** Called when `sound` changes by itself. */
  onChange = () => {};
  private readonly clips = new Map<string, Clip>();
  private element: HTMLAudioElement | null = null;
  private wanted = "";
  private downloads = 0;
  private failures = 0;

  constructor(private readonly urlOf: (clip: string) => string) {}

  get hasClips() {
    return this.clips.size > 0;
  }

  add(id: string) {
    this.clips.set(id, { state: "waiting" });
    this.download();
  }

  /** Call this from a click if possible: phones only allow sound that a click has started. */
  start() {
    if (this.element) return;
    this.element = new Audio();
    this.unlock();
    this.download();
  }

  toggle() {
    if (this.sound === "gone") return;
    const wasBlocked = this.sound === "blocked";
    this.sound = this.sound === "on" ? "off" : "on";
    if (this.element) this.element.muted = this.sound === "off";
    if (wasBlocked) this.unlock();
    this.download();
  }

  /** Length of a clip in seconds, "loading", or null when it will not be heard. */
  lengthOf(id: string): number | "loading" | null {
    const clip = this.clips.get(id);
    if (this.sound !== "on" || !clip || clip.state === "failed") return null;
    if (clip.state === "ready") return clip.seconds;
    this.wanted = id;
    return "loading";
  }

  play(id: string, speed: number) {
    const clip = this.clips.get(id);
    if (!this.element || clip?.state !== "ready") return;
    this.element.src = clip.url;
    this.setSpeed(speed);
    this.resume();
  }

  /** Seconds into the clip, or null when nothing is playing. */
  get position(): number | null {
    const { element } = this;
    return !element || element.paused || element.ended ? null : element.currentTime;
  }

  setSpeed(speed: number) {
    if (!this.element) return;
    this.element.defaultPlaybackRate = speed; // a new clip starts with the default
    this.element.playbackRate = speed;
  }

  pause() {
    this.element?.pause();
  }

  resume() {
    if (!this.element || this.element.ended) return; // playing an ended clip would repeat it
    this.element.play().catch((error: DOMException) => {
      // Other errors, such as a clip being replaced by the next one, are harmless.
      if (error.name === "NotAllowedError" && this.sound === "on") this.change("blocked");
    });
  }

  private unlock() {
    if (!this.element) return;
    this.element.src = SILENCE;
    this.resume();
  }

  private change(sound: Sound) {
    this.sound = sound;
    this.onChange();
  }

  private download() {
    if (!this.element || this.sound === "off" || this.sound === "gone") return;
    while (this.downloads < MAX_DOWNLOADS) {
      const id = this.clips.get(this.wanted)?.state === "waiting"
        ? this.wanted
        : [...this.clips].find(([, clip]) => clip.state === "waiting")?.[0];
      if (id === undefined) return;
      this.clips.set(id, { state: "loading" });
      this.downloads++;
      void this.fetchClip(id).then((clip) => {
        this.downloads--;
        this.clips.set(id, clip);
        this.download();
      });
    }
  }

  private async fetchClip(id: string): Promise<Clip> {
    try {
      const response = await fetch(this.urlOf(id), { signal: AbortSignal.timeout(20_000) });
      if (response.status === 503) this.failures = MAX_FAILURES; // the server says: no sound for a while
      if (!response.ok) throw new Error(`No audio: ${response.status}`);
      const url = URL.createObjectURL(await response.blob());
      const seconds = await measure(url);
      this.failures = 0;
      return { state: "ready", url, seconds };
    } catch {
      this.failures++;
      // Clips that already arrived could still play, but a voice that comes and goes is worse than silence.
      if (this.failures >= MAX_FAILURES && this.sound !== "gone") this.change("gone");
      return { state: "failed" };
    }
  }
}

function measure(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => (Number.isFinite(audio.duration) ? resolve(audio.duration) : reject(new Error("No length")));
    audio.onerror = () => reject(new Error("Not playable"));
    audio.src = url;
  });
}
