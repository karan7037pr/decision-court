"""Voices for the judge and the two lawyers, made on this server by Phonon.

Phonon is Gradium's free on-device model: no key, no limit, and the speeches
never leave the server. Sound is an extra: whatever goes wrong here, the trial
carries on with captions only.
"""

import asyncio
import io
import logging
import os
import re

import ptts
import soundfile

log = logging.getLogger("court_api")

VOICES = {  # from Gradium's Phonon catalog; everyone else stays silent
    "judge": "Edwin",         # British, efficient and firm
    "prosecutor": "Preston",  # American, low and steady
    "defense": "Harper",      # American, confident and friendly
}
AUDIO_TYPE = "audio/mpeg"
THREADS = 2    # already about 5 times faster than speech; more would only keep the processor busy
SHORTEST = 15             # shorter sentences ("Yes.") are joined to the next one

SENTENCE_END = re.compile(r"""(?:(?<=[.!?])|(?<=[.!?]["”’')]))\s+(?=["“‘'(\[]?[A-Z0-9])""")


class NoVoice(Exception):
    """There is no audio for this sentence. `lasting` means there will not be any for a while."""

    def __init__(self, reason: str, lasting: bool) -> None:
        super().__init__(reason)
        self.lasting = lasting


def split_sentences(speech: str) -> list[str]:
    """Each sentence becomes one short audio file, so captions stay in step with the voice."""
    sentences: list[str] = []
    for part in SENTENCE_END.split(" ".join(speech.split())):
        if sentences and len(sentences[-1]) < SHORTEST:
            sentences[-1] += f" {part}"
        elif part:
            sentences.append(part)
    return sentences


def load_model() -> ptts.TTS:
    """Downloads the model and voices the first time (about 65 MB), then uses the saved copy."""
    ptts.set_num_threads(THREADS)
    model = ptts.TTS(lang="en", quant="q8_0")  # q8_0: smaller and faster, sounds the same
    for name in VOICES.values():
        model.synth("Yes.", voice=name)  # loads the voice, so the first speech does not wait for it
    return model


def to_mp3(model: ptts.TTS, voice: str, sentence: str) -> bytes:
    file = io.BytesIO()
    soundfile.write(file, model.synth(sentence, voice=voice), model.sample_rate, format="MP3")
    return file.getvalue()


class Voice:
    """Create it inside a running event loop: the model starts loading in the background."""

    def __init__(self) -> None:
        self._model = asyncio.create_task(asyncio.to_thread(load_model))
        self._turn = asyncio.Lock()  # one sentence at a time already uses all the processor it can

    @classmethod
    def from_env(cls) -> "Voice | None":
        """None when voices are switched off: the court is then silent."""
        return None if os.getenv("COURT_VOICES", "on") == "off" else cls()

    async def say(self, speaker: str, sentence: str) -> bytes:
        """The sentence as MP3. Raises NoVoice, and nothing else, when that is not possible."""
        try:
            model = await asyncio.shield(self._model)
        except Exception as error:
            log.error("Voices are off: the model could not be loaded (%s: %s)", type(error).__name__, error)
            raise NoVoice("the model could not be loaded", lasting=True) from error
        async with self._turn:
            try:
                return await asyncio.to_thread(to_mp3, model, VOICES[speaker], sentence)
            except Exception as error:
                log.exception("No voice for one sentence")
                raise NoVoice("this sentence could not be spoken", lasting=False) from error


class SpokenTrial:
    """The audio of one trial. Each sentence is made once, when first asked for, then shared by all viewers."""

    def __init__(self, voice: Voice) -> None:
        self._voice = voice
        self._sentences: dict[int, tuple[str, list[str]]] = {}
        self._audio: dict[tuple[int, int], asyncio.Task[bytes]] = {}

    def add(self, seq: int, speaker: str, speech: str) -> list[str]:
        """Remember a speech and return its sentences. Empty for people without a voice."""
        if speaker not in VOICES:
            return []
        sentences = split_sentences(speech)
        self._sentences[seq] = (speaker, sentences)
        return sentences

    async def audio(self, seq: int, number: int) -> bytes:
        """Raises KeyError for a sentence that does not exist, NoVoice when it has no audio."""
        speaker, sentences = self._sentences[seq]
        if not 0 <= number < len(sentences):
            raise KeyError(number)
        task = self._audio.get((seq, number))
        if task is None:
            task = asyncio.create_task(self._voice.say(speaker, sentences[number]))
            self._audio[seq, number] = task
        try:
            # shield: one viewer leaving must not cancel the audio for the others
            return await asyncio.shield(task)
        except NoVoice:
            self._audio.pop((seq, number), None)  # so it can be tried again
            raise
