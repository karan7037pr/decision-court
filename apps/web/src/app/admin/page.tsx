import type { Metadata } from "next";
import Link from "next/link";
import { VerdictList } from "@/components/VerdictList";
import { Logo } from "@/components/Logo";

export const metadata: Metadata = { title: "Past verdicts | The courtRoom", robots: { index: false } };

export default function Admin() {
  return (
    <main className="min-h-dvh px-4 py-4 sm:px-6 sm:py-6">
      <Link href="/" className="inline-block rounded-lg" aria-label="The courtRoom, home">
        <Logo />
      </Link>
      <div className="mx-auto mt-8 max-w-5xl">
        <h1 className="font-serif text-4xl sm:text-5xl">Past verdicts</h1>
        <VerdictList />
      </div>
    </main>
  );
}
