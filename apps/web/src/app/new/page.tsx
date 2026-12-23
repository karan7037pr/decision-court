import type { Metadata } from "next";
import Link from "next/link";
import { CaseForm } from "@/components/CaseForm";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "File your decision | The courtRoom" };

export default function NewCase() {
  return (
    <main className="min-h-dvh bg-mahogany px-4 py-4 sm:px-6 sm:py-6">
      <Link href="/" className="inline-block rounded-lg" aria-label="The courtRoom, home">
        <Logo />
      </Link>
      <div className="mx-auto mt-6 max-w-2xl rounded-sm bg-linen px-5 py-8 text-walnut shadow-[0_18px_50px_rgb(20_8_2/0.55)] sm:px-12 sm:py-12">
        <h1 className="border-b border-rail/40 pb-5 font-serif text-4xl sm:text-5xl">File your decision</h1>
        <p className="mt-5 mb-8 text-pretty">
          Tell the court what you are deciding, and the clerk will ask a few questions about it. What you write is sent to
          an AI service to run the trial, so leave out names and private details.
        </p>
        <CaseForm />
      </div>
    </main>
  );
}
