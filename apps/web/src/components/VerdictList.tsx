"use client";

import { type FormEvent, useState } from "react";
import { listVerdicts, type LoggedVerdict } from "@/lib/admin";
import { Button } from "./Button";

/** The owner's list. The password stays in memory only, so a refresh asks for it again. */
export function VerdictList() {
  const [password, setPassword] = useState("");
  const [verdicts, setVerdicts] = useState<LoggedVerdict[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      setVerdicts(await listVerdicts(password));
    } catch (error) {
      setProblem((error as Error).message);
    }
    setBusy(false);
  };

  const alert = problem && <p role="alert" className="mt-4 text-against">{problem}</p>;

  if (!verdicts) {
    return (
      <form onSubmit={load} className="mt-8 max-w-sm">
        <label className="block">
          <span className="font-semibold">Password</span>
          <input
            type="password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            className="mt-2 w-full rounded-md border border-rail bg-mahogany px-3 py-2.5"
          />
        </label>
        {alert}
        <Button type="submit" look="primary" disabled={busy} className="mt-5">{busy ? "Opening" : "Open the list"}</Button>
      </form>
    );
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-parchment">{verdicts.length} {verdicts.length === 1 ? "trial" : "trials"}, newest first</p>
        <Button onClick={() => load()} disabled={busy}>{busy ? "Refreshing" : "Refresh"}</Button>
      </div>
      {alert}
      {verdicts.length === 0 && <p className="mt-8">No trial has reached a verdict yet.</p>}
      <ul className="mt-6 divide-y divide-rail border-y border-rail">
        {verdicts.map(({ name, question, ruling, verdict }, i) => (
          // Counted from the oldest, so a row keeps its key when newer ones arrive.
          <li key={verdicts.length - i} className="grid gap-x-8 gap-y-2 py-5 md:grid-cols-[14rem_1fr]">
            <p className="font-semibold wrap-anywhere">{name}</p>
            <div>
              <p className="text-lg wrap-anywhere">{question}</p>
              <p className="mt-1">
                <span className={ruling === "for" ? "text-for" : "text-against"}>
                  {ruling === "for" ? "Granted" : "Denied"}:
                </span>{" "}
                {verdict}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
