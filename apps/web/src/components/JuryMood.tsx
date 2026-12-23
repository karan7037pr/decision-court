import type { Juror, Leanings } from "@/lib/trial/events";

/** How each juror is leaning right now. */
export function JuryMood({ jurors, leanings, className = "" }: { jurors: Juror[]; leanings: Leanings; className?: string }) {
  return (
    <section aria-label="Jury mood" className={`w-52 rounded-lg bg-walnut px-4 py-3 text-xs ${className}`}>
      <h2 className="mb-2 text-brass">Jury mood</h2>
      <ul className="space-y-2.5">
        {jurors.map(({ id, name }) => {
          const score = leanings[id];
          return (
            <li key={id}>
              <div className="flex justify-between gap-2">
                <span>{name.replace(/^The /, "")}</span>
                <span className="tabular-nums">{score}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-rail">
                <div
                  className={`h-full rounded-full transition-[width] duration-700 ${score < 50 ? "bg-against" : "bg-for"}`}
                  style={{ width: `${score}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 flex justify-between text-parchment">
        <span>0 against</span>
        <span>for 100</span>
      </p>
    </section>
  );
}
