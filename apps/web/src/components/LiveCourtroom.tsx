"use client";

import Link from "next/link";
import { buttonClass } from "./Button";
import { Courtroom } from "./Courtroom";
import { Logo } from "./Logo";
import { TrialRecord } from "./TrialRecord";
import { useLiveTrial } from "./useLiveTrial";

/** Watches a trial while the AI agents are still running it. */
export function LiveCourtroom({ id }: { id: string }) {
  const { trial, problem } = useLiveTrial(id);

  if (!trial) return <Doors message={problem?.message ?? "Opening the courtroom doors."} canLeave={problem?.final} />;
  const { motion, player, events } = trial;
  return <Courtroom player={player} events={events} problem={problem} record={<TrialRecord recording={{ motion, events }} />} />;
}

/** The screen before the courtroom appears. */
export function Doors({ message, canLeave = false }: { message: string; canLeave?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-mahogany p-6 text-center">
      <Logo />
      <p role="status" className="max-w-md text-lg text-pretty">{message}</p>
      {canLeave && <Link href="/new" className={buttonClass("primary")}>File a decision</Link>}
    </div>
  );
}
