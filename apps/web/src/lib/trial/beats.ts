import type { Leanings, Phase, Role, TrialEvent, Turn } from "./events";

/**
 * The trial is generated faster (or slower) than people read. So we turn its
 * events into "beats": short moments that are each shown for as long as they
 * take to read. The player then goes through the beats one by one.
 */

export type Shot = "wide" | "judge" | "bench" | "prosecutor" | "defense" | "jury";

export interface Beat {
  /** Beats of one speech share a group, so "Next" can skip the whole speech. */
  group: string;
  kind: "title" | "speech" | "mood" | "jury-room" | "votes" | "gavel";
  shot: Shot;
  speaker?: Role;
  label: string;
  text: string;
  /** Seconds on screen at normal speed. */
  duration: number;
  /** How fast the words light up. */
  wordSeconds: number;
  /** The spoken sentence this caption belongs to, and which part of it (0 to 1). */
  clip?: { id: string; from: number; to: number };
  phase: Phase;
  leanings: Leanings;
}

const SECONDS_PER_WORD = 0.33;
const PAUSE_AFTER_SPEECH = 0.7;
const PAUSE_AFTER_SENTENCE = 0.3; // when there is a voice
const MAX_CAPTION_WORDS = 24;

const SPEAKER_LABELS: Record<Role, string> = {
  clerk: "Clerk",
  judge: "Judge",
  prosecutor: "Prosecutor, against the motion",
  defense: "Defense, for the motion",
  juror: "Juror",
};

const WAITING_FOR: Partial<Record<Phase, string>> = {
  intake: "The jury is being chosen.",
  jury_selection: "The judge is about to open the trial.",
  deliberation: "The jury is still deciding.",
};

export const countWords = (text: string) => text.split(" ").length;
const readingTime = (text: string) => countWords(text) * SECONDS_PER_WORD;

/** Splits a speech into captions: one sentence each, with long sentences cut at a comma or dash. */
export function toCaptions(speech: string): string[] {
  const sentences = new Intl.Segmenter("en", { granularity: "sentence" }).segment(speech.replace(/\s+/g, " ").trim());
  return Array.from(sentences, ({ segment }) => segment.trim()).filter(Boolean).flatMap(splitLongSentence);
}

function splitLongSentence(sentence: string): string[] {
  const words = sentence.split(" ");
  if (words.length <= MAX_CAPTION_WORDS) return [sentence];

  const middle = words.length / 2;
  let cut = -1;
  for (let i = 4; i < words.length - 4; i++) {
    const isPause = /[,;:]$|—/.test(words[i]);
    if (isPause && (cut === -1 || Math.abs(i - middle) < Math.abs(cut - middle))) cut = i;
  }
  if (cut === -1) return [sentence];
  return [words.slice(0, cut + 1), words.slice(cut + 1)].flatMap((part) => splitLongSentence(part.join(" ")));
}

/** The audio file of a sentence, as in ".../audio/<seq>/<number>". */
export const clipId = (seq: number, number: number) => `${seq}/${number}`;

/** Captions for a speech with a voice: they never cross a sentence, because each sentence is its own audio file. */
function toSpokenCaptions(turn: Turn, sentences: string[]) {
  return sentences.flatMap((sentence, number) => {
    let end = 0;
    return splitLongSentence(sentence).map((text) => {
      const from = end / sentence.length;
      end = Math.min(sentence.length, end + text.length + 1);
      return { text, clip: { id: clipId(turn.seq, number), from, to: end / sentence.length } };
    });
  });
}

/** The same caption, timed to its audio instead of to reading speed. */
export function timedToVoice(beat: Beat, clipSeconds: number): Beat {
  if (!beat.clip) return beat;
  const { from, to } = beat.clip;
  const spoken = (to - from) * clipSeconds;
  return { ...beat, wordSeconds: spoken / countWords(beat.text), duration: spoken + (to === 1 ? PAUSE_AFTER_SENTENCE : 0) };
}

/** Turns events into beats, one event at a time, so it works for live trials and recordings. */
export class BeatBuilder {
  private phase: Phase = "filed";
  private leanings: Leanings = {};
  private judgment: Turn | null = null;
  /** What the court is doing while viewers wait for the next event. */
  waitingFor = "The clerk is writing up the facts of the case.";

  constructor(motion: string) {
    this.opening = this.beat("title", "wide", "The motion", motion, 1.8 + readingTime(motion));
  }
  readonly opening: Beat;

  push(event: TrialEvent): Beat[] {
    switch (event.type) {
      case "phase":
        this.phase = event.phase;
        this.waitingFor = WAITING_FOR[event.phase] ?? "The next speaker is getting ready.";
        if (event.phase !== "deliberation") return [];
        return [this.beat("jury-room", "jury", "The jury is deliberating", "The jurors talk it through in private, then vote.", 5)];

      case "jury":
        return [this.beat("mood", "jury", "The jury", `${event.jurors.map((juror) => juror.name).join(", ")}.`, 5)];

      case "turn":
        if (event.phase === "verdict") {
          // The judge's reasoning arrives just before the votes. Hold it, so we can show the votes first.
          this.judgment = event;
          return [];
        }
        return this.speech(event, SPEAKER_LABELS[event.speaker]);

      case "jury_update":
        this.leanings = { ...this.leanings, ...event.leanings };
        return [this.beat("mood", "jury", "The jury is listening", moodSummary(this.leanings), 4.5)];

      case "verdict": {
        const against = event.votes.filter((vote) => vote.decision === "against").length;
        const tally = `${against} against, ${event.votes.length - against} for.`;
        const reasoning = this.judgment ? this.speech(this.judgment, "Judge, giving the reasoning") : [];
        return [
          this.beat("votes", "jury", "The jury has voted", tally, 4.5),
          ...reasoning,
          this.beat("gavel", "judge", "The decision", event.verdict.decision, Infinity),
        ];
      }

      default:
        return [];
    }
  }

  private beat(kind: Beat["kind"], shot: Shot, label: string, text: string, duration: number): Beat {
    return { group: `${kind}-${this.phase}`, kind, shot, label, text, duration,
      wordSeconds: SECONDS_PER_WORD, phase: this.phase, leanings: this.leanings };
  }

  private speech(turn: Turn, label: string): Beat[] {
    const shot: Shot = turn.speaker === "clerk" ? "wide" : turn.speaker === "juror" ? "jury" : turn.speaker;
    const captions = turn.sentences
      ? toSpokenCaptions(turn, turn.sentences)
      : toCaptions(turn.text).map((text) => ({ text, clip: undefined }));
    return captions.map(({ text, clip }, i) => ({
      ...this.beat("speech", shot === "judge" && i % 2 ? "bench" : shot, label, text, readingTime(text) + PAUSE_AFTER_SPEECH),
      group: `turn-${turn.seq}`,
      clip,
      speaker: turn.speaker,
    }));
  }
}

function moodSummary(leanings: Leanings) {
  const scores = Object.values(leanings);
  const forIt = scores.filter((score) => score > 50).length;
  const against = scores.filter((score) => score < 50).length;
  const undecided = scores.length - forIt - against;
  return `${against} leaning against, ${forIt} leaning for${undecided ? `, ${undecided} undecided` : ""}.`;
}
