"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { TrialEvent } from "@/lib/trial/events";
import { SPEEDS, type TrialPlayer } from "@/lib/trial/player";
import type { Sound } from "@/lib/trial/voice";
import { Button, buttonClass } from "./Button";
import { Captions, Waiting } from "./Captions";
import { JuryMood } from "./JuryMood";
import { Logo } from "./Logo";
import type { Problem } from "./useLiveTrial";
import { type StageStatus, useStage } from "./useStage";

export interface WelcomeActions {
  status: StageStatus;
  begin: () => void;
  read: () => void;
}

const SOUND_BUTTON: Record<Sound, string> = {
  on: "Mute",
  off: "Unmute",
  blocked: "Turn on sound",
  gone: "No sound",
};

interface CourtroomProps {
  player: TrialPlayer;
  /** The events so far. A live trial adds more over time. */
  events: TrialEvent[];
  /** The written version, shown under the courtroom when asked for. */
  record: ReactNode;
  /** A card shown before the trial. Without one, the trial starts as soon as the courtroom is ready. */
  welcome?: (actions: WelcomeActions) => ReactNode;
  /** What went wrong with a live trial. Shown once everything before it has played. */
  problem?: Problem | null;
}

export function Courtroom({ player, events, record, welcome, problem }: CourtroomProps) {
  const { beat, playing, speed, spokenWords, decided, hasNext, hasVerdict, waitingFor, sound } = useSyncExternalStore(
    player.subscribe, player.getSnapshot, player.getSnapshot);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const recordRef = useRef<HTMLDivElement>(null);
  const status = useStage(player, canvasRef, flashRef);

  const [begun, setBegun] = useState(false);
  const started = begun || !welcome;
  // Counts the clicks, so asking again scrolls to the record again. 0 = hidden.
  const [recordRequests, setRecordRequests] = useState(0);
  const showRecord = recordRequests > 0;
  useEffect(() => {
    if (recordRequests > 0) recordRef.current?.scrollIntoView({ block: "start" });
  }, [recordRequests]);

  const startsItself = !welcome && status !== "loading";
  useEffect(() => {
    if (startsItself) player.play();
  }, [startsItself, player]);

  const begin = () => {
    setBegun(true);
    player.restart();
  };
  const watchAgain = () => {
    setRecordRequests(0);
    player.restart();
  };
  const readRecord = () => {
    if (beat.kind !== "gavel") player.pause();
    setRecordRequests((count) => count + 1);
  };

  const jurors = events.find((event) => event.type === "jury")?.jurors ?? [];
  const outcome = events.find((event) => event.type === "verdict");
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

        {!started && welcome?.({ status, begin, read: readRecord })}

        {started && !inGavelScene && (
          <div className="absolute inset-x-4 bottom-4 mx-auto max-w-4xl rounded-xl bg-walnut px-5 py-4 sm:inset-x-6 sm:bottom-6 sm:px-7 sm:py-5">
            {waitingFor && problem?.final ? (
              <div role="alert" className="min-h-28 sm:min-h-24">
                <p className="text-sm text-brass">The trial has stopped</p>
                <p className="mt-1 text-lg leading-relaxed">{problem.message}</p>
                <Link href="/new" className={`mt-3 ${buttonClass("primary")}`}>File a decision</Link>
              </div>
            ) : waitingFor ? (
              <Waiting waitingFor={problem?.message ?? waitingFor} />
            ) : (
              <Captions beat={beat} spokenWords={spokenWords} />
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button look="primary" onClick={() => (playing ? player.pause() : player.play())} className="min-w-20">
                {playing ? "Pause" : "Play"}
              </Button>
              <Button onClick={() => player.next()} disabled={!hasNext}>Next</Button>
              <Button
                aria-label={`Speed ${speed}x. Change speed`}
                onClick={() => player.setSpeed(SPEEDS[(SPEEDS.findIndex((s) => s === speed) + 1) % SPEEDS.length])}
              >
                {speed}x
              </Button>
              {sound && (
                <Button onClick={() => player.toggleSound()} disabled={sound === "gone"}>{SOUND_BUTTON[sound]}</Button>
              )}
              <Button onClick={() => player.skipToVerdict()} disabled={!hasVerdict}>Skip to verdict</Button>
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
              <Link href="/new" className={buttonClass()}>File a decision</Link>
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
