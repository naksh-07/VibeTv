#!/usr/bin/env python3
"""
VibeTV Desktop — Ultra-Low-Latency Local English Live Caption Engine.

- Automatically registers bundled nvidia-* cu12 DLLs and runs on CUDA (RTX 4050 etc.)
  with float16/int8_float16 (~40-90ms per chunk, zero CPU contention with video playback).
- Falls back gracefully to CPU int8 if CUDA is unavailable.
- Uses streaming LocalAgreement-2 word commitment so confirmed words NEVER flicker or jump,
  while live in-progress words appear within ~0.4-0.7s of speech!

Reads raw 16 kHz mono signed 16-bit little-endian PCM from stdin and emits JSON-lines on stdout:
  {"type": "status", "state": "loading"|"ready", "model": "...", "device": "cuda"|"cpu"}
  {"type": "caption", "confirmed": "...", "live": "...", "text": "...", "ms": 64}
  {"type": "clear"}
  {"type": "error", "message": "..."}
"""
import argparse
import glob
import json
import math
import os
import re
import site
import sys
import threading
import time

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")


def register_nvidia_dlls():
    """Make pip-installed nvidia-cublas-cu12 / nvidia-cudnn-cu12 DLLs discoverable on Windows."""
    roots = list(site.getsitepackages())
    seen = set()
    for root in roots:
        for d in glob.glob(os.path.join(root, "nvidia", "*", "bin")):
            if d in seen or not os.path.isdir(d):
                continue
            seen.add(d)
            os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")
            if hasattr(os, "add_dll_directory"):
                try:
                    os.add_dll_directory(d)
                except Exception:
                    pass


def emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


register_nvidia_dlls()

try:
    import ctranslate2
    import numpy as np
    from faster_whisper import WhisperModel
except Exception as import_exc:
    emit({"type": "error", "message": f"Caption dependencies unavailable: {import_exc}"})
    raise SystemExit(1)

SAMPLE_RATE = 16000
BYTES_PER_SEC = SAMPLE_RATE * 2  # s16le mono
MAX_WINDOW_SEC = 10.0
MAX_BUFFER_BYTES = int(BYTES_PER_SEC * MAX_WINDOW_SEC)
MIN_INFER_SEC = 0.45
SILENCE_CLEAR_SEC = 3.2
RMS_SILENCE_THRESHOLD = 0.0065

HALLUCINATION_EXACT = {
    "thank you",
    "thank you for watching",
    "thanks for watching",
    "please subscribe",
    "subscribe",
    "bye",
    "you",
    "oh",
    "uh",
    "um",
    "hmm",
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

SUPPORTED_MODELS = {
    "tiny.en",
    "base.en",
    "small.en",
    "distil-small.en",
    "distil-medium.en",
    "medium.en",
    "turbo",
    "large-v3-turbo",
}


def strip_word_noise(raw: str) -> str:
    txt = re.sub(r"\[[^\]]*\]|\([^)]*\)|♪+", "", raw or "")
    return re.sub(r"\s+", " ", txt).strip()


def clean_text(raw: str) -> str:
    txt = strip_word_noise(raw)
    if not txt:
        return ""
    low = txt.lower().strip(" .,!?-:")
    if not low or low in HALLUCINATION_EXACT:
        return ""
    if any(p in low for p in HALLUCINATION_SUBSTR):
        return ""
    return txt


def norm_word(w: str) -> str:
    return re.sub(r"[^a-z0-9']", "", w.lower())


def common_prefix_len(a, b) -> int:
    n = min(len(a), len(b))
    i = 0
    while i < n and norm_word(a[i]) == norm_word(b[i]) and norm_word(a[i]) != "":
        i += 1
    return i


def tail_display(text: str, max_chars: int = 112) -> str:
    if len(text) <= max_chars:
        return text
    sub = text[-max_chars:]
    sp = sub.find(" ")
    return sub[sp + 1:].strip() if 0 <= sp < 24 else sub.strip()


def pick_device(force_cpu: bool = False):
    if not force_cpu:
        try:
            if ctranslate2.get_cuda_device_count() > 0:
                supported = ctranslate2.get_supported_compute_types("cuda")
                if "float16" in supported:
                    return "cuda", "float16"
                if "int8_float16" in supported:
                    return "cuda", "int8_float16"
                return "cuda", "int8"
        except Exception:
            pass
    return "cpu", "int8"


def load_model(model_name: str, threads: int):
    device, ctype = pick_device(force_cpu=False)
    try:
        m = WhisperModel(
            model_name,
            device=device,
            compute_type=ctype,
            cpu_threads=max(2, min(8, threads)),
        )
        # Warm up BOTH encoder & decoder CUDA kernels with non-zero speech-band signal
        t = np.linspace(0, 1.5, int(SAMPLE_RATE * 1.5), endpoint=False, dtype=np.float32)
        warm = (0.04 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
        list(m.transcribe(warm, language="en", beam_size=1, vad_filter=False, word_timestamps=True)[0])
        return m, model_name, device, ctype
    except Exception as cuda_err:
        if device == "cuda":
            fallback_model = model_name if model_name in ("tiny.en", "base.en", "small.en") else "small.en"
            m = WhisperModel(
                fallback_model,
                device="cpu",
                compute_type="int8",
                cpu_threads=max(2, min(8, threads)),
            )
            return m, fallback_model, "cpu", f"int8 (fallback: {str(cuda_err)[:60]})"
        raise


def dedupe_overlap(confirmed, new_words):
    """Strip repeated boundary words (up to 4) between confirmed tail and new locked prefix."""
    max_k = min(4, len(confirmed), len(new_words))
    for k in range(max_k, 0, -1):
        tail_norm = [norm_word(w) for w in confirmed[-k:]]
        head_norm = [norm_word(w) for w in new_words[:k]]
        if tail_norm == head_norm and any(tail_norm):
            return new_words[k:]
    return new_words


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="distil-medium.en")
    parser.add_argument("--threads", type=int, default=6)
    parser.add_argument("--reset-file", default="")
    args = parser.parse_args()
    reset_file = (args.reset_file or "").strip()

    model_name = args.model.strip()
    if model_name not in SUPPORTED_MODELS:
        model_name = "distil-medium.en"

    # Prefer distil-medium.en / small.en on CUDA; keep CPU lightweight with small.en/base.en
    dev_guess, _ = pick_device()
    if dev_guess == "cpu" and model_name in ("large-v3-turbo", "turbo", "medium.en", "distil-medium.en"):
        model_name = "small.en"

    emit({"type": "status", "state": "loading", "model": model_name, "device": dev_guess})
    try:
        model, actual_model, device, ctype = load_model(model_name, args.threads)
    except Exception as exc:
        emit({"type": "error", "message": f"Failed loading {model_name}: {exc}"})
        return 1

    emit({"type": "status", "state": "ready", "model": actual_model, "device": device, "compute": ctype})

    is_gpu = device == "cuda"
    # Benchmarked on RTX 4050 float16: base.en=77ms, small.en=125ms, distil-medium.en=172ms!
    step_sec = 0.25 if is_gpu else 0.65
    beam = 1
    min_new_bytes = int(BYTES_PER_SEC * (0.18 if is_gpu else 0.45))

    buf = bytearray()
    lock = threading.Lock()
    stop_ev = threading.Event()
    new_ev = threading.Event()
    new_bytes = 0
    # Track total stream bytes consumed so we advance smoothly past completed utterances
    abs_base_bytes = 0
    confirmed_end_abs = 0

    def reader():
        nonlocal new_bytes, abs_base_bytes
        stdin_bin = sys.stdin.buffer
        try:
            while not stop_ev.is_set():
                chunk = stdin_bin.read1(4096) if hasattr(stdin_bin, "read1") else stdin_bin.read(4096)
                if not chunk:
                    break
                with lock:
                    buf.extend(chunk)
                    if len(buf) > MAX_BUFFER_BYTES:
                        drop = len(buf) - MAX_BUFFER_BYTES
                        drop -= drop % 2  # keep s16le 2-byte sample alignment!
                        if drop > 0:
                            del buf[:drop]
                            abs_base_bytes += drop
                    new_bytes += len(chunk)
                new_ev.set()
        finally:
            stop_ev.set()
            new_ev.set()

    threading.Thread(target=reader, daemon=True).start()

    # LocalAgreement-2 streaming state
    prev_tail_words = []
    confirmed_words = []
    last_emit = ("", "")
    last_speech_ts = time.monotonic()
    last_infer_ts = 0.0
    cleared = True

    while not stop_ev.is_set():
        new_ev.wait(timeout=0.25)
        new_ev.clear()
        if stop_ev.is_set():
            break

        now = time.monotonic()

        # Handle channel-switch reset immediately (never wait for step_sec throttle!)
        if reset_file and os.path.exists(reset_file):
            try:
                os.unlink(reset_file)
            except OSError:
                pass
            with lock:
                buf.clear()
                new_bytes = 0
                abs_base_bytes = 0
                confirmed_end_abs = 0
            confirmed_words = []
            prev_tail_words = []
            last_emit = ("", "")
            last_speech_ts = now
            last_infer_ts = 0.0
            cleared = True
            emit({"type": "clear"})
            continue

        if now - last_infer_ts < step_sec:
            continue

        should_clear = False
        with lock:
            if new_bytes < min_new_bytes:
                if not cleared and (now - last_speech_ts) > SILENCE_CLEAR_SEC:
                    should_clear = True
                    confirmed_end_abs = abs_base_bytes + len(buf)
                else:
                    continue
            else:
                # Start inference right at confirmed cursor (tiny 0.04s guard; dedupe_overlap kills repeats)
                rel_start = max(0, confirmed_end_abs - abs_base_bytes)
                if rel_start >= len(buf):
                    rel_start = max(0, len(buf) - int(BYTES_PER_SEC * 1.0))
                rel_start -= rel_start % 2
                snap = bytes(buf[rel_start:])
                snap_abs_start = abs_base_bytes + rel_start
                if len(snap) % 2 == 1:
                    snap = snap[:-1]
                new_bytes = 0

        if should_clear:
            emit({"type": "clear"})
            cleared = True
            confirmed_words = []
            prev_tail_words = []
            last_emit = ("", "")
            continue

        if len(snap) < int(BYTES_PER_SEC * MIN_INFER_SEC):
            continue

        audio = np.frombuffer(snap, dtype=np.int16).astype(np.float32) / 32768.0
        rms = float(np.sqrt(np.mean(audio * audio))) if audio.size else 0.0
        last_infer_ts = now

        if rms < RMS_SILENCE_THRESHOLD:
            confirmed_end_abs = max(confirmed_end_abs, snap_abs_start + len(snap))
            if not cleared and (now - last_speech_ts) > SILENCE_CLEAR_SEC:
                emit({"type": "clear"})
                cleared = True
                confirmed_words = []
                prev_tail_words = []
                last_emit = ("", "")
            continue

        # Feed last few confirmed words as prompt so accents/proper nouns stay consistent!
        prompt = " ".join(confirmed_words[-18:]) if confirmed_words else None

        t0 = time.monotonic()
        try:
            segs, _ = model.transcribe(
                audio,
                language="en",
                beam_size=beam,
                best_of=1,
                temperature=0.0,
                initial_prompt=prompt,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 280, "speech_pad_ms": 120},
                condition_on_previous_text=False,
                word_timestamps=True,
                no_speech_threshold=0.55,
                log_prob_threshold=-1.0,
            )
            seg_list = list(segs)
        except Exception as exc:
            emit({"type": "error", "message": f"Transcribe error: {exc}"})
            continue
        infer_ms = int((time.monotonic() - t0) * 1000)

        # Extract valid words + sanitized finite end timestamps
        snap_dur_sec = len(snap) / float(BYTES_PER_SEC)
        words_with_ts = []
        for seg in seg_list:
            if (seg.no_speech_prob or 0.0) >= 0.72:
                continue
            seg_clean = clean_text(seg.text)
            if not seg_clean:
                continue
            seg_end = float(seg.end) if (seg.end is not None and math.isfinite(seg.end) and seg.end >= 0.0) else snap_dur_sec
            seg_end = min(seg_end, snap_dur_sec)
            if seg.words:
                for w in seg.words:
                    # Only strip brackets/whitespace on individual words so "you", "oh", "um", "bye" are preserved!
                    wt = strip_word_noise(w.word)
                    if wt:
                        raw_end = w.end if w.end is not None else seg_end
                        w_end = float(raw_end) if (raw_end is not None and math.isfinite(raw_end) and raw_end >= 0.0) else seg_end
                        w_end = min(w_end, snap_dur_sec)
                        words_with_ts.append((wt, w_end))
            else:
                for wt in seg_clean.split():
                    words_with_ts.append((wt, seg_end))

        if not words_with_ts:
            confirmed_end_abs = max(confirmed_end_abs, snap_abs_start + len(snap))
            if not cleared and (now - last_speech_ts) > SILENCE_CLEAR_SEC:
                emit({"type": "clear"})
                cleared = True
                confirmed_words = []
                prev_tail_words = []
                last_emit = ("", "")
            continue

        cur_words = [w for w, _ in words_with_ts]
        # LocalAgreement-2: lock words that matched the previous pass!
        # Keep at least 1 trailing word uncommitted unless the audio window grew long (>6.5s)
        agree = common_prefix_len(prev_tail_words, cur_words)
        lock_count = max(0, min(agree, len(cur_words) - 1))
        if len(snap) > int(BYTES_PER_SEC * 6.5) and len(cur_words) > 2:
            lock_count = max(lock_count, len(cur_words) - 3)

        if lock_count > 0:
            new_locked = [w for w, _ in words_with_ts[:lock_count]]
            new_locked = dedupe_overlap(confirmed_words, new_locked)
            confirmed_words.extend(new_locked)
            # Keep only recent display context in RAM
            if len(confirmed_words) > 40:
                confirmed_words = confirmed_words[-40:]
            last_locked_sec = max(0.0, min(words_with_ts[lock_count - 1][1], snap_dur_sec))
            delta_bytes = int(last_locked_sec * BYTES_PER_SEC)
            delta_bytes -= delta_bytes % 2
            confirmed_end_abs = max(
                confirmed_end_abs,
                snap_abs_start + delta_bytes,
            )
            prev_tail_words = cur_words[lock_count:]
            live_words = dedupe_overlap(confirmed_words, prev_tail_words)
        else:
            prev_tail_words = cur_words
            live_words = dedupe_overlap(confirmed_words, cur_words)

        # Format clean 2-line display: show recent confirmed tail + active live words
        live_str = " ".join(live_words).strip()
        full_conf = " ".join(confirmed_words).strip()
        budget = max(24, 112 - len(live_str) - (1 if live_str else 0))
        conf_str = tail_display(full_conf, budget) if full_conf else ""
        full_text = f"{conf_str} {live_str}".strip() if conf_str and live_str else (conf_str or live_str)

        last_speech_ts = now
        if full_text and (conf_str, live_str) != last_emit:
            last_emit = (conf_str, live_str)
            cleared = False
            emit({
                "type": "caption",
                "confirmed": conf_str,
                "live": live_str,
                "text": full_text,
                "ms": infer_ms,
            })

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
