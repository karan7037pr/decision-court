const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface LoggedVerdict {
  name: string;
  question: string;
  ruling: "for" | "against";
  verdict: string;
}

/** Past trials, newest first. Errors have a message that can be shown. */
export async function listVerdicts(password: string): Promise<LoggedVerdict[]> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/v1/admin/verdicts`, {
      headers: { Authorization: `Bearer ${password}` },
      cache: "no-store",
    });
  } catch {
    throw new Error("The API can’t be reached. Is it running?");
  }
  if (response.status === 401) throw new Error("That password is not right.");
  if (response.status === 503) throw new Error("This page is switched off. Set ADMIN_PASSWORD in apps/api/.env.");
  if (!response.ok) throw new Error("The list could not be loaded.");
  return (await response.json()).verdicts;
}
