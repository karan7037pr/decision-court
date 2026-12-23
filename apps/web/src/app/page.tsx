import { RecordedTrial } from "@/components/RecordedTrial";
import { TrialRecord } from "@/components/TrialRecord";
import recording from "@/data/quit-job.json";
import type { TrialRecording } from "@/lib/trial/events";

export default function Home() {
  const trial = recording as TrialRecording;
  return (
    <main>
      <RecordedTrial recording={trial} record={<TrialRecord recording={trial} />} />
    </main>
  );
}
