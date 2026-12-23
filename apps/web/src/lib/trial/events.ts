/**
 * The events a trial sends to the browser.
 * This is the contract with the backend: see packages/court/src/court/orchestrator/runner.py
 */

export type Role = "clerk" | "judge" | "prosecutor" | "defense" | "juror";
export type Decision = "for" | "against";

export type Phase =
  | "filed" | "intake" | "jury_selection" | "opening" | "prosecution_case" | "defense_case"
  | "closing" | "deliberation" | "verdict" | "completed";

export interface Juror {
  id: string;
  name: string;
  persona: string;
}

export interface Turn {
  seq: number;
  phase: Phase;
  speaker: Role;
  speaker_id: string;
  text: string;
  /** The speech cut into sentences, one audio file each. Only when this speech has a voice. */
  sentences?: string[];
}

export interface Vote {
  juror_id: string;
  decision: Decision;
  reason: string;
}

export interface Verdict {
  ruling: Decision;
  /** The outcome as one plain sentence, shown on the gavel screen. */
  decision: string;
  reasoning: string;
  minority_opinion: string;
}

/** Each juror's leaning: 0 = strongly against the motion, 100 = strongly for. */
export type Leanings = Record<string, number>;

export type TrialEvent =
  | { type: "filed"; motion: string }
  | { type: "phase"; phase: Phase }
  | { type: "case_facts"; facts: string[] }
  | { type: "jury"; jurors: Juror[] }
  | ({ type: "turn" } & Turn)
  | { type: "jury_update"; phase: Phase; leanings: Leanings }
  | { type: "verdict"; verdict: Verdict; votes: Vote[]; deliberation: Turn[] }
  | { type: "error"; message: string };

export interface TrialRecording {
  motion: string;
  events: TrialEvent[];
}
