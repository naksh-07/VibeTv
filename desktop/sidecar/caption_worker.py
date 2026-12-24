#!/usr/bin/env python3
"""
VibeTV Desktop — Local Real-Time English Caption Sidecar (faster-whisper + Silero VAD).

Reads raw 16 kHz mono signed 16-bit little-endian PCM from stdin and emits JSON-lines on stdout:
  {"type": "status", "state": "loading"|"ready", "model": "small.en"}
  {"type": "caption", "text": "..."}
  {"type": "clear"}
  {"type": "error", "message": "..."}
"""
import argparse
import collections
import json
import os
import re
import sys
import threading
import time

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

import numpy as np
from faster_whisper import WhisperModel

SAMPLE_RATE = 16000
BYTES_PER_SEC = SAMPLE_RATE * 2  # s16le mono
MAX_BUFFER_BYTES = BYTES_PER_SEC * 8      # Keep rolling 8s window max
MIN_INFER_BYTES = int(BYTES_PER_SEC * 1.2)
WINDOW_BYTES = int(BYTES_PER_SEC * 4.5)   # 4.5s context for natural sentences & heavy accents
STEP_INTERVAL_SEC = 0.85
SILENCE_CLEAR_SEC = 4.5
RMS_GATE = 0.008  # Skip pure silence without running VAD/inference

HALLUCINATION_EXACT = {
    "thank you",
    "thank you.",
    "thank you for watching",
    "thank you for watching.",
    "thank you for watching!",
    "thanks for watching",
    "thanks for watching.",
    "thanks for watching!",
    "please subscribe",
    "subscribe",
    "bye",
    "bye.",
    "you",
    "you.",
    ".",
    "...",
}

HALLUCINATION_SUBSTR = (
    "subtitles by",
    "captions by",
    "amara.org",
    "transcribed by",
    "thank you for watching",
    "thanks for watching",
    "like and subscribe",
)


def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def clean_caption(raw: str) -> str:
    txt = re.sub(r"\s+", " ", (raw or "").strip())
    # Strip bracketed sound annotations like [Music], (applause), ♪
    txt = re.sub(r"\[[^\]]*\]|\([^)]*\)|♪+", "", txt).strip()
    txt = re.sub(r"\s+", " ", txt)
    if not txt:
        return ""
    low = txt.lower().strip(" .,!?-")
    if low in HALLUCINATION_EXACT or len(low) < 2:
        return ""
    if any(p in low for p in HALLUCINATION_SUBSTR):
        return ""
    return txt


def trim_display_lines(txt: str, max_chars: int = 128) -> str:
    if len(txt) <= max_chars:
        return txt
    tail = txt[-max_chars:]
    sp = tail.find(" ")
    return tail[sp + 1:].strip() if 0 <= sp < 24 else tail.strip()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="small.en")
    parser.add_argument("--threads", type=int, default=6)
    args = parser.parse_args()

    model_name = args.model if args.model in ("tiny.en", "base.en", "small.en", "distil-small.en") else "small.en"
    emit({"type": "status", "state": "loading", "model": model_name})

    try:
        model = WhisperModel(
            model_name,
            device="cpu",
            compute_type="int8",
            cpu_threads=max(2, min(8, args.threads)),
        )
    except Exception as exc:
        emit({"type": "error", "message": f"Failed to load {model_name}: {exc}"})
        return 1

    emit({"type": "status", "state": "ready", "model": model_name})

    buf = bytearray()
    lock = threading.Lock()
    stop_ev = threading.Event()
    new_audio_ev = threading.Event()
    bytes_since_infer = 0

    def reader():
        nonlocal bytes_since_infer
        stdin_bin = sys.stdin.buffer
        try:
            while not stop_ev.is_set():
                chunk = stdin_bin.read1(8192) if hasattr(stdin_bin, "read1") else stdin_bin.read(4096)
                if not chunk:
                    break
                with lock:
                    buf.extend(chunk)
                    if len(buf) > MAX_BUFFER_BYTES:
                        del buf[:-MAX_BUFFER_BYTES]
                    bytes_since_infer += len(chunk)
                new_audio_ev.set()
        finally:
            stop_ev.set()
            new_audio_ev.set()

    t_reader = threading.Thread(target=reader, daemon=True)
    t_reader.start()

    last_text = ""
    last_speech_ts = time.monotonic()
    last_infer_ts = 0.0
    cleared = True
    recent = collections.deque(maxlen=3)

    while not stop_ev.is_set():
        new_audio_ev.wait(timeout=0.5)
        new_audio_ev.clear()
        if stop_ev.is_set():
            break

        now = time.monotonic()
        if now - last_infer_ts < STEP_INTERVAL_SEC:
            if not cleared and (now - last_speech_ts) > SILENCE_CLEAR_SEC:
                emit({"type": "clear"})
                cleared = True
                last_text = ""
            continue

        with lock:
            if len(buf) < MIN_INFER_BYTES or bytes_since_infer < int(BYTES_PER_SEC * 0.4):
                if not cleared and (now - last_speech_ts) > SILENCE_CLEAR_SEC:
                    emit({"type": "clear"})
                    cleared = True
                    last_text = ""
                continue
            # Ensure even byte count for int16 PCM
            snap = bytes(buf[-WINDOW_BYTES:])
            if len(snap) % 2 == 1:
                snap = snap[:-1]
            bytes_since_infer = 0

        audio = np.frombuffer(snap, dtype=np.int16).astype(np.float32) / 32768.0
        rms = float(np.sqrt(np.mean(audio * audio))) if audio.size else 0.0
        last_infer_ts = now

        if rms < RMS_GATE:
            if not cleared and (now - last_speech_ts) > SILENCE_CLEAR_SEC:
                emit({"type": "clear"})
                cleared = True
                last_text = ""
            continue

        try:
            segs, _ = model.transcribe(
                audio,
                language="en",
                beam_size=1,
                best_of=1,
                temperature=0.0,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 350, "speech_pad_ms": 180},
                condition_on_previous_text=False,
                no_speech_threshold=0.6,
                log_prob_threshold=-1.0,
            )
            joined = " ".join(s.text.strip() for s in segs if (s.no_speech_prob or 0.0) < 0.75)
            cleaned = trim_display_lines(clean_caption(joined))
        except Exception as exc:
            emit({"type": "error", "message": f"Transcribe error: {exc}"})
            continue

        if not cleaned:
            if not cleared and (now - last_speech_ts) > SILENCE_CLEAR_SEC:
                emit({"type": "clear"})
                cleared = True
                last_text = ""
            continue

        # Suppress repeating exact hallucination loops
        if recent.count(cleaned.lower()) >= 2:
            continue

        last_speech_ts = now
        if cleaned != last_text:
            last_text = cleaned
            cleared = False
            recent.append(cleaned.lower())
            emit({"type": "caption", "text": cleaned})

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
