const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface FiledCase {
  id: string;
  filed_at: string;
  name: string;
  motion: string;
  status: "running" | "finished" | "stopped";
  ruling: "for" | "against" | null;
  decision: string | null;
}

/** Everyone who filed a case, newest first. Errors have a message that can be shown. */
export async function listCases(password: string): Promise<FiledCase[]> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/v1/admin/cases`, {
      headers: { Authorization: `Bearer ${password}` },
      cache: "no-store",
    });
  } catch {
    throw new Error("The API can’t be reached. Is it running?");
  }
  if (response.status === 401) throw new Error("That password is not right.");
  if (response.status === 503) throw new Error("This page is switched off. Set ADMIN_PASSWORD in apps/api/.env.");
  if (!response.ok) throw new Error("The list could not be loaded.");
  return (await response.json()).cases;
}
