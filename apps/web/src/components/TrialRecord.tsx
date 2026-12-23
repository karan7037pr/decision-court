import type { Decision, Juror, Role, TrialEvent, TrialRecording } from "@/lib/trial/events";

type EventOf<T extends TrialEvent["type"]> = Extract<TrialEvent, { type: T }>;

const ROLE_NAMES: Record<Role, string> = {
  clerk: "Clerk", judge: "Judge", prosecutor: "Prosecutor", defense: "Defense", juror: "Juror",
};

/** The whole trial as text: the verdict, the votes, the jury room and every speech. */
export function TrialRecord({ recording }: { recording: TrialRecording }) {
  const { motion, events } = recording;
  const all = <T extends TrialEvent["type"]>(type: T) => events.filter((e): e is EventOf<T> => e.type === type);
  const jurors: Juror[] = all("jury").at(-1)?.jurors ?? [];
  const nameOf = (id: string) => jurors.find((juror) => juror.id === id)?.name ?? id;
  const facts = all("case_facts").at(-1)?.facts ?? [];
  const outcome = all("verdict").at(-1);

  return (
    <div className="mx-auto max-w-3xl space-y-14 px-5 py-14 leading-relaxed sm:py-20">
      <header>
        <p className="text-brass">The motion</p>
        <h2 className="mt-1 font-serif text-3xl text-balance sm:text-4xl">{motion}</h2>
      </header>

      {outcome && (
        <Section title="The judgment">
          <p className="font-serif text-2xl text-balance text-brass">{outcome.verdict.decision}</p>
          <p className="mt-4">{outcome.verdict.reasoning}</p>
          <h3 className="mt-6 text-brass">Minority opinion</h3>
          <p className="mt-1">{outcome.verdict.minority_opinion}</p>
        </Section>
      )}

      {facts.length > 0 && (
        <Section title="Case facts">
          <ol className="list-decimal space-y-1.5 pl-6 marker:text-brass">
            {facts.map((fact) => <li key={fact}>{fact}</li>)}
          </ol>
        </Section>
      )}

      {outcome && (
        <Section title="How the jury voted">
          <ul className="space-y-6">
            {outcome.votes.map((vote) => (
              <li key={vote.juror_id}>
                <p className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-semibold">{nameOf(vote.juror_id)}</span>
                  <VoteLabel decision={vote.decision} />
                </p>
                <p className="mt-1">{vote.reason}</p>
              </li>
            ))}
          </ul>
          <details className="mt-8 rounded-lg bg-mahogany px-5 py-4">
            <summary className="cursor-pointer text-brass">What they said in the jury room</summary>
            <Speeches turns={outcome.deliberation.map((turn) => ({ ...turn, name: nameOf(turn.speaker_id) }))} />
          </details>
        </Section>
      )}

      <Section title={outcome ? "Full transcript" : "Transcript so far"}>
        <Speeches turns={all("turn").map((turn) => ({ ...turn, name: ROLE_NAMES[turn.speaker] }))} />
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-5 border-b border-rail pb-3 font-serif text-2xl">{title}</h2>
      {children}
    </section>
  );
}

function VoteLabel({ decision }: { decision: Decision }) {
  return <span className={decision === "for" ? "text-for" : "text-against"}>Voted {decision}</span>;
}

function Speeches({ turns }: { turns: { seq: number; name: string; text: string }[] }) {
  return (
    <ol className="mt-5 space-y-7">
      {turns.map(({ seq, name, text }) => (
        <li key={seq}>
          <p className="font-semibold text-parchment">{name}</p>
          <p className="mt-1">{text}</p>
        </li>
      ))}
    </ol>
  );
}
