"use client";

import { type FormEvent, useState } from "react";
import { type FiledCase, listCases } from "@/lib/admin";
import { Button } from "./Button";

const OUTCOMES = { running: "Trial is running", stopped: "Trial stopped early" };
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The owner's list. The password stays in memory only, so a refresh asks for it again. */
export function CaseList() {
  const [password, setPassword] = useState("");
  const [cases, setCases] = useState<FiledCase[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      setCases(await listCases(password));
    } catch (error) {
      setProblem((error as Error).message);
    }
    setBusy(false);
  };

  const alert = problem && <p role="alert" className="mt-4 text-against">{problem}</p>;

  if (!cases) {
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

  const people = new Set(cases.map(({ name }) => name.toLowerCase())).size;
  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-parchment">
          {people} {people === 1 ? "person" : "people"}, {cases.length} {cases.length === 1 ? "case" : "cases"}
        </p>
        <Button onClick={() => load()} disabled={busy}>{busy ? "Refreshing" : "Refresh"}</Button>
      </div>
      {alert}
      {cases.length === 0 && <p className="mt-8">Nobody has filed a case yet.</p>}
      <ul className="mt-6 divide-y divide-rail border-y border-rail">
        {cases.map(({ id, filed_at, name, motion, status, ruling, decision }) => (
          <li key={id} className="grid gap-x-8 gap-y-2 py-5 md:grid-cols-[14rem_1fr]">
            <div>
              <p className="font-semibold wrap-anywhere">{name}</p>
              <p className="text-sm text-parchment">{dateFormat.format(new Date(filed_at))}</p>
            </div>
            <div>
              <p className="text-lg wrap-anywhere">{motion}</p>
              {status === "finished" ? (
                <p className="mt-1">
                  <span className={ruling === "for" ? "text-for" : "text-against"}>
                    {ruling === "for" ? "Granted" : "Denied"}:
                  </span>{" "}
                  {decision}
                </p>
              ) : (
                <p className="mt-1 text-parchment">{OUTCOMES[status]}</p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
