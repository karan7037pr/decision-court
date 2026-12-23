"use client";

import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { TrialRecording } from "@/lib/trial/events";
import { SPEEDS, TrialPlayer } from "@/lib/trial/player";
import { Button } from "./Button";
import { Captions } from "./Captions";
import { JuryMood } from "./JuryMood";
import { Logo } from "./Logo";
import { useStage } from "./useStage";

/** The live courtroom. `record` is the written version, shown under it when asked for. */
export function Courtroom({ recording, record }: { recording: TrialRecording; record: ReactNode }) {
  const [player] = useState(() => {
    const trial = new TrialPlayer(recording.motion);
    trial.push(...recording.events);
    return trial;
  });
  const { beat, playing, speed, spokenWords, decided } = useSyncExternalStore(
    player.subscribe, player.getSnapshot, player.getSnapshot);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const recordRef = useRef<HTMLDivElement>(null);
  const status = useStage(player, canvasRef, flashRef);

  const [started, setStarted] = useState(false);
  const [showRecord, setShowRecord] = useState(false);
  useEffect(() => {
    if (showRecord) recordRef.current?.scrollIntoView({ block: "start" });
  }, [showRecord]);

  const begin = () => {
    setStarted(true);
    player.restart();
  };
  const watchAgain = () => {
    setShowRecord(false);
    player.restart();
  };
  const readRecord = () => {
    if (beat.kind !== "gavel") player.pause();
    if (showRecord) recordRef.current?.scrollIntoView({ block: "start" });
    setShowRecord(true);
  };

  const jurors = recording.events.find((event) => event.type === "jury")?.jurors ?? [];
  const outcome = recording.events.find((event) => event.type === "verdict");
  const inGavelScene = beat.kind === "gavel";
  const juryIsShown = beat.shot === "jury";

  return (
    <>
      <section aria-label="Courtroom" className="relative h-dvh min-h-[560px] overflow-hidden bg-mahogany">
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="A wood-panelled courtroom with a judge, two lawyers and three jurors"
          className={`absolute inset-0 size-full transition-opacity duration-1000 ${status === "ready" ? "opacity-100" : "opacity-0"}`}
        />
        <div ref={flashRef} className="pointer-events-none absolute inset-0 bg-[#fff0d2] opacity-0" />

        <div className="absolute inset-x-4 top-4 flex flex-wrap items-start justify-between gap-3 sm:inset-x-6 sm:top-6">
          <Logo />
          {started && !inGavelScene && Object.keys(beat.leanings).length > 0 && (
            <JuryMood jurors={jurors} leanings={beat.leanings} className={juryIsShown ? "" : "max-sm:hidden"} />
          )}
        </div>

        {!started && (
          <div className="absolute inset-x-4 bottom-4 mx-auto max-w-2xl rounded-xl bg-walnut p-6 sm:inset-x-6 sm:bottom-8 sm:p-8 lg:mx-0 lg:max-w-md">
            <h1 className="font-serif text-3xl text-balance sm:text-5xl lg:text-4xl">Put your decision on trial</h1>
            <p className="mt-3 text-parchment text-pretty">
              Two AI lawyers argue for and against it, three jurors vote, and a judge explains the verdict.
            </p>
            <p className="mt-5 text-sm text-brass">Recorded trial, about {player.minutes} minutes</p>
            <p className="text-lg">{recording.motion}</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button look="primary" onClick={begin} disabled={status === "loading"} className="disabled:cursor-wait disabled:opacity-60">
                {status === "loading" ? "Setting up the courtroom" : "Watch the trial"}
              </Button>
              <Button onClick={readRecord}>Read it instead</Button>
            </div>
            {status === "failed" && (
              <p role="status" className="mt-4 text-sm text-parchment">
                The 3D courtroom can’t run in this browser. You can still watch with captions, or read the trial.
              </p>
            )}
          </div>
        )}

        {started && !inGavelScene && (
          <div className="absolute inset-x-4 bottom-4 mx-auto max-w-4xl rounded-xl bg-walnut px-5 py-4 sm:inset-x-6 sm:bottom-6 sm:px-7 sm:py-5">
            <Captions beat={beat} spokenWords={spokenWords} />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button look="primary" onClick={() => (playing ? player.pause() : player.play())} className="min-w-20">
                {playing ? "Pause" : "Play"}
              </Button>
              <Button onClick={() => player.next()}>Next</Button>
              <Button
                aria-label={`Speed ${speed}x. Change speed`}
                onClick={() => player.setSpeed(SPEEDS[(SPEEDS.findIndex((s) => s === speed) + 1) % SPEEDS.length])}
              >
                {speed}x
              </Button>
              <Button onClick={() => player.skipToVerdict()}>Skip to verdict</Button>
              <Button onClick={readRecord} className="max-sm:hidden">Read as text</Button>
            </div>
          </div>
        )}

        {decided && outcome && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
            <h2 className="slam max-w-4xl font-serif text-5xl leading-tight text-balance text-shadow-[0_2px_18px_rgb(20_8_2/0.9)] sm:text-7xl lg:text-8xl">
              {outcome.verdict.decision}
            </h2>
            <p className="slam mt-6 rounded-lg bg-walnut px-4 py-2 text-lg text-brass [animation-delay:.5s]">
              {tally(outcome.votes.map((vote) => vote.decision))}
            </p>
            <div className="slam mt-8 flex flex-wrap justify-center gap-3 [animation-delay:1.2s]">
              <Button look="primary" onClick={readRecord}>Read the judgment</Button>
              <Button onClick={watchAgain}>Watch again</Button>
            </div>
          </div>
        )}
      </section>

      {showRecord && <div ref={recordRef}>{record}</div>}
    </>
  );
}

function tally(votes: string[]) {
  const inFavour = votes.filter((vote) => vote === "for").length;
  const against = votes.length - inFavour;
  return inFavour > against
    ? `Motion granted, ${inFavour} votes to ${against}`
    : `Motion denied, ${against} votes to ${inFavour}`;
}
