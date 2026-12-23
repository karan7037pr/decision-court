"""Makes audio files with the court's voices.

    uv run scripts/record_voices.py samples   one short file per person, to choose voices
    uv run scripts/record_voices.py home      the recorded trial on the home page
"""

import asyncio
import json
import sys
from pathlib import Path

from court_api.voice import VOICES, NoVoice, Voice, split_sentences

API = Path(__file__).parents[1]
SAMPLES = API / "data/voice-samples"
RECORDING = API / "../web/src/data/quit-job.json"
AUDIO = API / "../web/public/audio/quit-job"

LINES = {
    "judge": "The court is now in session. We are here to decide one question, and to decide it fairly.",
    "prosecutor": "Members of the jury, look at the risk. Hope is not a plan, and savings run out.",
    "defense": "Members of the jury, waiting has a cost too. This is a careful step, not a leap.",
}


async def save(voice: Voice, speaker: str, sentence: str, path: Path) -> None:
    audio = await voice.say(speaker, sentence)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(audio)


async def record_samples(voice: Voice) -> None:
    await asyncio.gather(*(save(voice, who, line, SAMPLES / f"{who}.mp3") for who, line in LINES.items()))
    print(f"Saved in {SAMPLES}")


async def record_home(voice: Voice) -> None:
    recording = json.loads(RECORDING.read_text())
    jobs = []
    for event in recording["events"]:
        if event["type"] == "turn" and event["speaker"] in VOICES:
            event["sentences"] = split_sentences(event["text"])
            jobs += [save(voice, event["speaker"], sentence, AUDIO / f"{event['seq']}/{number}.mp3")
                     for number, sentence in enumerate(event["sentences"])]
    await asyncio.gather(*jobs)
    # Last, so the page never expects audio that was not made.
    RECORDING.write_text(json.dumps(recording, indent=2, ensure_ascii=False) + "\n")
    print(f"Saved {len(jobs)} files in {AUDIO.resolve()}")


async def main() -> None:
    record = {"samples": record_samples, "home": record_home}.get(sys.argv[1] if len(sys.argv) == 2 else "")
    if record is None:
        sys.exit(__doc__)
    try:
        await record(Voice())
    except NoVoice as error:
        sys.exit(f"Stopped: {error}")


asyncio.run(main())
