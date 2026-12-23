import { Courtroom } from "@/components/Courtroom";
import { TrialRecord } from "@/components/TrialRecord";
import recording from "@/data/quit-job.json";
import type { TrialRecording } from "@/lib/trial/events";

export default function Home() {
  const trial = recording as TrialRecording;
  return (
    <main>
      <Courtroom recording={trial} record={<TrialRecord recording={trial} />} />
    </main>
  );
}
