import subprocess
import speech_recognition as sr
import json
import os

channels_to_test = [
    (845, "Discovery Channel (Hindi)", "https://drk6xq0vhn.gpcdn.net/live/discovery_sd_abr/index.m3u8"),
    (8016, "Discovery Turbo", "https://drk6xq0vhn.gpcdn.net/live/discovery_turbo_abr/index.m3u8"),
    (8019, "Investigation Discovery (ID)", "https://drk6xq0vhn.gpcdn.net/live/id_hd_abr/index.m3u8"),
    (8015, "Discovery Kids", "https://drk6xq0vhn.gpcdn.net/live/discovery_kids_abr/index.m3u8"),
    (1504, "Animal Planet (Hindi)", "https://drk6xq0vhn.gpcdn.net/live/animal_planet_sd_abr/index.m3u8"),
    (8018, "TLC (Hindi)", "https://drk6xq0vhn.gpcdn.net/live/tlc_sd_abr/index.m3u8"),
    (8022, "National Geographic (India HD)", "http://103.135.253.32:8080/NATGEO-HD/index.m3u8"),
    (844, "Discovery HD", "https://drk6xq0vhn.gpcdn.net/live/discovery_hd_abr/index.m3u8")
]

r = sr.Recognizer()

for cid, cname, url in channels_to_test:
    wav_file = f"tools/test_{cid}.wav"
    cmd = [
        "ffmpeg", "-headers", "User-Agent: Mozilla/5.0\r\n",
        "-i", url, "-t", "8", "-y", wav_file
    ]
    try:
        subprocess.run(cmd, capture_output=True, timeout=15)
        if os.path.exists(wav_file) and os.path.getsize(wav_file) > 1000:
            with sr.AudioFile(wav_file) as src:
                audio = r.record(src)
            text_en = None
            text_hi = None
            try:
                text_en = r.recognize_google(audio, language="en-IN")
            except: pass
            try:
                text_hi = r.recognize_google(audio, language="hi-IN")
            except: pass
            print(f"\n--- #{cid} {cname} ---")
            print(f"  English STT: {text_en}")
            print(f"  Hindi STT:   {text_hi}")
        else:
            print(f"\n--- #{cid} {cname} ---: Failed to capture audio")
    except Exception as e:
        print(f"\n--- #{cid} {cname} ---: Error {e}")
