/** Calls to the backend in apps/api. */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export const eventsUrl = (id: string) => `${API_URL}/v1/cases/${encodeURIComponent(id)}/events`;

/** Files a decision and returns the new trial's id. Errors have a message that can be shown to visitors. */
export async function fileCase(motion: string, answers: string[]): Promise<string> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/v1/cases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motion, answers }),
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
