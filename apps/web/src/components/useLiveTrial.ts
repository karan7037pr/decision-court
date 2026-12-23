import { useEffect, useState } from "react";
import { audioUrl, eventsUrl } from "@/lib/trial/api";
import type { TrialEvent } from "@/lib/trial/events";
import { TrialPlayer } from "@/lib/trial/player";
import { Voice } from "@/lib/trial/voice";

export interface LiveTrial {
  motion: string;
  player: TrialPlayer;
  events: TrialEvent[];
}

export interface Problem {
  message: string;
  /** False while the browser is still trying to reconnect. */
  final: boolean;
}

/** Follows a running trial. The browser reconnects by itself and continues where it stopped. */
export function useLiveTrial(id: string): { trial: LiveTrial | null; problem: Problem | null } {
  const [trial, setTrial] = useState<LiveTrial | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  useEffect(() => {
    const source = new EventSource(eventsUrl(id));
    let player: TrialPlayer | null = null;

    source.onopen = () => setProblem(null);
    source.onmessage = ({ data }) => {
      const event: TrialEvent = JSON.parse(data);
      if (event.type === "filed") {
        // Always the first event: it tells us what the trial is about.
        player = new TrialPlayer(event.motion, new Voice((clip) => audioUrl(id, clip)));
        setTrial({ motion: event.motion, player, events: [] });
      } else if (event.type === "error") {
        setProblem({ message: event.message, final: true });
      } else {
        player?.push(event);
        setTrial((current) => current && { ...current, events: [...current.events, event] });
      }
    };
    source.addEventListener("end", () => source.close());
    source.onerror = () => {
      // CLOSED means the server refused, so the browser will not try again.
      setProblem(
        source.readyState === EventSource.CLOSED
          ? { message: "This trial is no longer here. The court clears every trial once it is over.", final: true }
          : { message: "The connection to the court was lost. Trying again.", final: false },
      );
    };
    return () => source.close();
  }, [id]);

  return { trial, problem };
}
