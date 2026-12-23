import type { Beat } from "@/lib/trial/beats";

/** Shown instead of a caption while a live trial prepares its next moment. */
export function Waiting({ waitingFor }: { waitingFor: string }) {
  return (
    <div role="status" className="min-h-28 sm:min-h-24">
      <p className="text-sm text-brass">One moment</p>
      <p className="mt-1 text-lg leading-relaxed sm:text-xl">{waitingFor}</p>
    </div>
  );
}

/** Who is speaking and what they say. Words light up as they are spoken. */
export function Captions({ beat, spokenWords }: { beat: Beat; spokenWords: number }) {
  const words = beat.text.split(" ");
  return (
    <div className="min-h-28 sm:min-h-24">
      <p className="text-sm text-brass">{beat.label}</p>
      <p aria-hidden="true" className="mt-1 text-lg leading-relaxed text-pretty sm:text-xl sm:leading-relaxed">
        {words.slice(0, spokenWords).join(" ")}{" "}
        <span className="text-linen/40">{words.slice(spokenWords).join(" ")}</span>
      </p>
      {/* Screen readers get each caption once, as a whole. */}
      <p aria-live="polite" className="sr-only">
        {beat.label}: {beat.text}
      </p>
    </div>
  );
}
