/** Calls to the backend in apps/api. */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const eventsUrl = (id: string) => `${API_URL}/v1/cases/${encodeURIComponent(id)}/events`;

/** A spoken sentence. The clip is "<seq>/<number>". */
export const audioUrl = (id: string, clip: string) => `${API_URL}/v1/cases/${encodeURIComponent(id)}/audio/${clip}`;

export interface Question {
  question: string;
  /** A sample answer, shown as a hint in the empty field. */
  example: string;
}

/** Used when the clerk cannot write questions for this decision. */
const GENERAL_QUESTIONS: Question[] = [
  { question: "What is your situation?", example: "Money, job, family, deadlines" },
  { question: "Why do you want to do it?", example: "" },
  { question: "What worries you about it?", example: "" },
  { question: "What happens if it goes wrong?", example: "" },
];

/** Questions that fit this decision. Never fails: a slow or broken service must not block the form. */
export async function questionsFor(motion: string): Promise<Question[]> {
  try {
    const response = await fetch(`${API_URL}/v1/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motion }),
      signal: AbortSignal.timeout(16_000),
    });
    return response.ok ? (await response.json()).questions : GENERAL_QUESTIONS;
  } catch {
    return GENERAL_QUESTIONS;
  }
}

/** Files a decision and returns the new trial's id. Errors have a message that can be shown to visitors. */
export async function fileCase(name: string, motion: string, answers: string[]): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/v1/cases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, motion, answers }),
    });
  } catch {
    throw new Error("The court can’t be reached right now. Please try again in a moment.");
  }
  if (response.status === 429) {
    throw new Error("The court is busy with another trial. Please try again in a few minutes.");
  }
  if (!response.ok) throw new Error("The court could not accept this case. Please check your answers and try again.");
  return (await response.json()).id;
}
