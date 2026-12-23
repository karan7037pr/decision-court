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

/** The court will not take this case. The message can be shown to visitors. */
export class Refusal extends Error {
  /** "crisis" means the page should also offer a helpline. */
  constructor(message: string, readonly kind: string) {
    super(message);
  }
}

/** The API explains a refusal as { detail: { kind, message } }. Other errors have no such message. */
async function refusalIn(response: Response): Promise<Refusal | null> {
  const detail = (await response.json().catch(() => null))?.detail;
  return typeof detail?.message === "string" ? new Refusal(detail.message, detail.kind) : null;
}

/** Questions that fit this decision. Throws a Refusal, but a slow or broken service never blocks the form. */
export async function questionsFor(motion: string): Promise<Question[]> {
  let refusal: Refusal | null = null;
  try {
    const response = await fetch(`${API_URL}/v1/questions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motion }),
      signal: AbortSignal.timeout(16_000),
    });
    if (response.ok) return (await response.json()).questions;
    refusal = await refusalIn(response);
  } catch {
    // Use the general questions. The case is checked again when it is filed.
  }
  if (refusal) throw refusal;
  return GENERAL_QUESTIONS;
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
  if (response.ok) return (await response.json()).id;
  throw (await refusalIn(response))
    ?? new Error("The court could not accept this case. Please check your answers and try again.");
}
