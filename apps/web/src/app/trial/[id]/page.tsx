import type { Metadata } from "next";
import { Suspense } from "react";
import { Doors, LiveCourtroom } from "@/components/LiveCourtroom";

export const metadata: Metadata = { title: "Live trial | The courtRoom", robots: { index: false } };

export default function LiveTrialPage({ params }: PageProps<"/trial/[id]">) {
  return (
    <main>
      <Suspense fallback={<Doors message="Opening the courtroom doors." />}>
        {params.then(({ id }) => <LiveCourtroom key={id} id={id} />)}
      </Suspense>
    </main>
  );
}
