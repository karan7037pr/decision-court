"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { fileCase } from "@/lib/trial/api";
import { Button } from "./Button";

const MAX_ANSWER = 300;

/** `fact` goes in front of the answer, so "4 months" still makes sense to the court on its own. */
const QUESTIONS = [
  { name: "situation", label: "What is your situation?", hint: "Money, job, family, deadlines: whatever matters here.", fact: "My situation", required: true },
  { name: "pull", label: "Why do you want to do it?", fact: "Why I want to do it" },
  { name: "worry", label: "What worries you about it?", fact: "What worries me" },
  { name: "fallback", label: "What happens if it goes wrong?", fact: "If it goes wrong" },
];

const fieldStyle =
  "mt-2 w-full rounded-md border border-rail/50 bg-white px-3 py-2.5 text-walnut placeholder:text-walnut/60 focus-visible:outline-rail";

export function CaseForm() {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? "").trim();
    const answers = QUESTIONS.filter(({ name }) => read(name)).map(({ name, fact }) => `${fact}: ${read(name)}`);

    setSending(true);
    setProblem(null);
    try {
      router.push(`/trial/${await fileCase(read("motion"), answers)}`);
    } catch (error) {
      setProblem((error as Error).message);
    }
    setSending(false);
  };

  return (
    <form onSubmit={submit} className="space-y-7">
      <label className="block">
        <span className="font-serif text-2xl">What are you deciding?</span>
        <span className="mt-1 block text-sm text-rail">Write it as a yes or no question.</span>
        <input
          name="motion"
          required
          minLength={10}
          maxLength={200}
          autoComplete="off"
          placeholder="Should I move to another city for a new job?"
          className={`${fieldStyle} text-lg`}
        />
      </label>

      {QUESTIONS.map(({ name, label, hint, required }) => (
        <label key={name} className="block">
          <span className="font-semibold">{label}</span>
          {!required && <span className="text-sm text-rail"> Optional</span>}
          {hint && <span className="mt-1 block text-sm text-rail">{hint}</span>}
          <textarea name={name} required={required} maxLength={MAX_ANSWER} rows={2} className={fieldStyle} />
        </label>
      ))}

      <p className="text-sm text-pretty text-rail">
        Your answers are sent to an AI service to run the trial, so leave out names and private details. The verdict is
        written by AI and is not professional advice.
      </p>
      {problem && <p role="alert" className="rounded-md bg-walnut px-4 py-3 text-linen">{problem}</p>}
      <Button type="submit" look="primary" disabled={sending} className="w-full text-base sm:w-auto sm:px-8">
        {sending ? "Filing your case" : "Start the trial"}
      </Button>
    </form>
  );
}
