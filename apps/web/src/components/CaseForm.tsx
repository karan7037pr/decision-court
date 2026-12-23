"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { fileCase, type Question, questionsFor, Refusal } from "@/lib/trial/api";
import { Button } from "./Button";

const fieldStyle =
  "mt-2 w-full rounded-md border border-rail/50 bg-white px-3 py-2.5 text-walnut placeholder:text-walnut/60 focus-visible:outline-rail";

/** Two steps: first the decision, then questions the clerk wrote for that decision. */
export function CaseForm() {
  const [motion, setMotion] = useState("");
  const [asked, setAsked] = useState<{ motion: string; questions: Question[] } | null>(null);
  const [step, setStep] = useState<"decision" | "questions">("decision");

  const decide = async () => {
    const decision = motion.trim();
    // Going back and forth without changing the decision keeps the same questions.
    if (asked?.motion !== decision) setAsked({ motion: decision, questions: await questionsFor(decision) });
    setStep("questions");
  };

  return (
    <>
      {step === "decision" && <DecisionStep motion={motion} onChange={setMotion} onDone={decide} />}
      {/* Hidden, not removed, while the decision is being changed: that keeps the answers. */}
      {asked && (
        <div hidden={step !== "questions"}>
          <QuestionStep key={asked.motion} {...asked} shown={step === "questions"} onBack={() => setStep("decision")} />
        </div>
      )}
    </>
  );
}

function DecisionStep({ motion, onChange, onDone }: {
  motion: string;
  onChange: (motion: string) => void;
  onDone: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Error | null>(null);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await onDone();
    } catch (error) {
      setProblem(error as Error);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-7">
      <label className="block">
        <span className="font-serif text-2xl">What are you deciding?</span>
        <span className="mt-1 block text-sm text-rail">Write it as a yes or no question.</span>
        <input
          value={motion}
          onChange={(event) => onChange(event.target.value)}
          readOnly={busy}
          required
          minLength={10}
          maxLength={200}
          // At least 10 characters besides spaces, as the API also requires.
          pattern="\s*\S.{8,}\S\s*"
          title="At least 10 characters"
          autoComplete="off"
          placeholder="Should I move to another city for a new job?"
          className={`${fieldStyle} text-lg`}
        />
      </label>
      {problem && <Problem error={problem} />}
      <Button type="submit" look="primary" disabled={busy} className="w-full text-base sm:w-auto sm:px-8">
        {busy ? "The clerk is preparing your questions" : "Continue"}
      </Button>
    </form>
  );
}

function Problem({ error }: { error: Error }) {
  return (
    <div role="alert" className="rounded-md bg-walnut px-4 py-3 text-pretty text-linen">
      <p>{error.message}</p>
      {error instanceof Refusal && error.kind === "crisis" && (
        <a
          href="https://findahelpline.com"
          target="_blank"
          rel="noreferrer"
          className="mt-1 inline-flex min-h-11 items-center font-semibold text-brass underline underline-offset-4"
        >
          Find a free helpline in your country
        </a>
      )}
    </div>
  );
}

function QuestionStep({ motion, questions, shown, onBack }: {
  motion: string;
  questions: Question[];
  shown: boolean;
  onBack: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Error | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Tells screen reader and keyboard users that the form has moved on.
  useEffect(() => {
    if (shown) headingRef.current?.focus();
  }, [shown]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // Each answer goes with its question, so "4 months" still makes sense to the court.
    const answers = questions.flatMap(({ question }, i) => {
      const answer = String(form.get(`answer-${i}`) ?? "").trim();
      return answer ? [`${question} ${answer}`] : [];
    });
    if (answers.length === 0) {
      setProblem(new Error("Please answer at least one question, so the lawyers have something to argue from."));
      return;
    }

    setBusy(true);
    setProblem(null);
    try {
      router.push(`/trial/${await fileCase(String(form.get("full-name")).trim(), motion, answers)}`);
    } catch (error) {
      setProblem(error as Error);
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="space-y-7">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="font-serif text-2xl text-balance outline-none">{motion}</h2>
        <button type="button" onClick={onBack} className="mt-1 min-h-11 cursor-pointer text-sm text-rail underline underline-offset-4">
          Change the decision
        </button>
      </div>
      <p className="text-pretty">Answer what you can. The lawyers can only argue from what you tell them.</p>

      {questions.map(({ question, example }, i) => (
        <label key={question} className="block">
          <span className="font-semibold">{question}</span>
          <textarea
            name={`answer-${i}`}
            maxLength={300}
            rows={2}
            placeholder={example && `For example: ${example}`}
            className={fieldStyle}
          />
        </label>
      ))}

      <label className="block border-t border-rail/40 pt-7">
        <span className="font-semibold">Your full name</span>
        <span className="mt-1 block text-sm text-pretty text-rail">
          The owner of this site keeps your name, your decision and the verdict. This site clears everything else when the
          trial ends. Your name is not sent to the AI.
        </span>
        <input
          name="full-name"
          required
          minLength={2}
          maxLength={80}
          pattern=".*\S.*\S.*"
          title="Your full name"
          autoComplete="name"
          className={fieldStyle}
        />
      </label>

      <p className="text-sm text-pretty text-rail">The verdict is written by AI and is not professional advice.</p>
      {problem && <Problem error={problem} />}
      <Button type="submit" look="primary" disabled={busy} className="w-full text-base sm:w-auto sm:px-8">
        {busy ? "Filing your case" : "Start the trial"}
      </Button>
    </form>
  );
}
