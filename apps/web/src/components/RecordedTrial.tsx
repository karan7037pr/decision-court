"use client";

import Link from "next/link";
import { type ReactNode, useState } from "react";
import type { TrialRecording } from "@/lib/trial/events";
import { TrialPlayer } from "@/lib/trial/player";
import { Voice } from "@/lib/trial/voice";
import { Button, buttonClass } from "./Button";
import { Courtroom } from "./Courtroom";

/** The home page: file your own decision, or watch a trial that already happened. */
export function RecordedTrial({ recording, record }: { recording: TrialRecording; record: ReactNode }) {
  const [player] = useState(() => {
    const trial = new TrialPlayer(recording.motion, new Voice((clip) => `/audio/quit-job/${clip}.mp3`));
    trial.push(...recording.events);
    return trial;
  });

  return (
    <Courtroom
      player={player}
      events={recording.events}
      record={record}
      welcome={({ status, begin, read }) => (
        <div className="absolute inset-x-4 bottom-4 mx-auto max-w-2xl rounded-xl bg-walnut p-6 sm:inset-x-6 sm:bottom-8 sm:p-8 lg:mx-0 lg:max-w-md">
          <h1 className="font-serif text-3xl text-balance sm:text-5xl lg:text-4xl">Put your decision on trial</h1>
          <p className="mt-3 text-parchment text-pretty">
            Two AI lawyers argue for and against it, three jurors vote, and a judge explains the verdict.
          </p>
          <Link href="/new" className={`mt-5 ${buttonClass("primary")}`}>File your decision</Link>
          <p className="mt-6 text-sm text-brass">Or see a recorded trial, about {player.minutes} minutes</p>
          <p className="text-lg">{recording.motion}</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button onClick={begin} disabled={status === "loading"}>
              {status === "loading" ? "Setting up the courtroom" : "Watch the trial"}
            </Button>
            <Button onClick={read}>Read it instead</Button>
          </div>
          {status === "failed" && (
            <p role="status" className="mt-4 text-sm text-parchment">
              The 3D courtroom can’t run in this browser. You can still watch with captions, or read the trial.
            </p>
          )}
        </div>
      )}
    />
  );
}
