"""Text-to-speech service: Kokoro voices one piece of text and returns the audio
with word timings (T-1, T-2).

Run locally:  uv run uvicorn app:app --host 127.0.0.1 --port 8000
"""

import base64
import logging
import os
import re
import threading
import time
from contextlib import asynccontextmanager

import numpy as np
from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel, Field

from words import Token, Word, group_words

SAMPLE_RATE = 24_000
DEFAULT_VOICE = os.environ.get("TTS_VOICE", "af_heart")
VOICE_NAME = re.compile(r"^[a-z]{2}_[a-z]+$")
MAX_CHARS = 2_000

log = logging.getLogger("tts-service")

state: dict = {"pipeline": None, "ready": False}
# Kokoro's pipeline is not safe to call from several threads at once.
lock = threading.Lock()


@asynccontextmanager
async def lifespan(_: FastAPI):
    from kokoro import KPipeline  # slow import: keep it out of module import for tests

    started = time.perf_counter()
    pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
    # The first synthesis is several times slower than later ones; pay that before
    # reporting ready.
    for _ in pipeline("Warming up.", voice=DEFAULT_VOICE):
        pass
    state.update(pipeline=pipeline, ready=True)
    log.info("Kokoro ready in %.1f s (voice %s)", time.perf_counter() - started, DEFAULT_VOICE)
    yield


app = FastAPI(title="tts-service", lifespan=lifespan)


class SynthesizeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_CHARS)
    voice: str | None = None
    speed: float = Field(default=1.0, ge=0.5, le=2.0)


class SynthesizeResponse(BaseModel):
    sampleRate: int
    duration: float
    voice: str
    # Mono 16-bit little-endian PCM, base64-encoded.
    pcm16: str
    words: list[Word]


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True}


@app.get("/readyz")
def readyz(response: Response) -> dict:
    if not state["ready"]:
        response.status_code = 503
    return {"ready": state["ready"]}


@app.post("/synthesize")
def synthesize(request: SynthesizeRequest) -> SynthesizeResponse:
    if not state["ready"]:
        raise HTTPException(503, "model is still loading")
    voice = request.voice or DEFAULT_VOICE
    # Kokoro also accepts file paths as voices; only allow plain voice names.
    if not VOICE_NAME.match(voice):
        raise HTTPException(400, f"invalid voice name: {voice}")

    chunks: list[np.ndarray] = []
    tokens: list[Token] = []
    offset = 0.0
    with lock:
        try:
            # Kokoro may split long text into chunks; each chunk's times start at 0.
            for result in state["pipeline"](request.text, voice=voice, speed=request.speed, split_pattern=None):
                if result.audio is None:
                    continue
                audio = result.audio.numpy()
                for t in result.tokens or []:
                    tokens.append(
                        Token(
                            text=t.text,
                            whitespace=t.whitespace,
                            start=None if t.start_ts is None else t.start_ts + offset,
                            end=None if t.end_ts is None else t.end_ts + offset,
                        )
                    )
                chunks.append(audio)
                offset += len(audio) / SAMPLE_RATE
        except Exception as error:  # unknown voice, phonemizer failure, ...
            log.exception("synthesis failed")
            raise HTTPException(500, f"synthesis failed: {error}") from error

    if not chunks:
        raise HTTPException(422, "nothing to say in this text")
    audio = np.concatenate(chunks)
    pcm = (np.clip(audio, -1.0, 1.0) * 32767).astype("<i2")
    return SynthesizeResponse(
        sampleRate=SAMPLE_RATE,
        duration=round(len(pcm) / SAMPLE_RATE, 3),
        voice=voice,
        pcm16=base64.b64encode(pcm.tobytes()).decode("ascii"),
        words=group_words(tokens),
    )
