import urllib.request
import os
import subprocess
from Crypto.Cipher import AES

headers = {"User-Agent": "Mozilla/5.0"}
base_host = "http://live.balajibroadband.com:3500"

def get_bytes(url):
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=10) as r:
        return r.read()

# 1. Download Key and Chunk for In-Stream
key_url = base_host + '/render.key?auth=zZU5C0rSZnTzFbLQ3AA1OiXGZuWv0sQJzcuUKk2gQh13NlNDWM-2hh61g1u1u9HIJiSxA4Jb6Laf-LjWVL6ksYyjdYljYjHpzllUtvg156BPHYf58WC06RQpxdWfWc27abhYenGF_7uXFv1jw0_rirdXWuGI9CpeqyVIxSPudWGfpIZMiUs52Raf7d_Uw4DOPg93BzNz8oRHEp6N-wSnem-NzqlSInPZ5_1qmMrAG6jkpGgjVLsLpaqqx-tk_zf4reaHVt_c7OT0CkFsT7eqSm5ZOvsIpbs97dOG07V3mKyL94Fjb1PKEsVRdK2j4S1dmUIXf0Y_aRD4JFCbbZD7HuguxK9DF0qmdZrE6cxm7P8KVijBWl-m44iyuD75jU3oCohQuM0mXj-e4VWCPXL828JzgWvsSjozrd98L4sniw==&channel_key_id=562'
key_bytes = get_bytes(key_url)
print("Key length:", len(key_bytes))

# Sequence number 448357236 -> IV
seq = 448357236
iv = seq.to_bytes(16, byteorder='big')

# Download in-stream chunk
instream_url = base_host + '/render.ts?auth=MkWrjafD4hyyrlJOIBW6JEWADJYB00HjJkwxwZDtolxwCCCJfu34VyOUHXAScSHjbRru_3MSdGeNXV8-hbn7x67LaED5sdsmlJsiEMcIP0w_6Li_xmnveFAfKzLua4R0UX8tJRBDoYXb34xgpdcETDDQb0Hc2h3TpdDfzCLlIjrlFAM0mTconpXNwaZ1Tb_z9jTzYCsFJ3xKhLThgR7kjOrEhcYG4lccRwM7mpkxY5sw9_r0-uenagND9_hFmBtPdfIfJbRbf8900WspuYxYnXtku-wIpYB2h1I0oAvOLIHzob-LKpwXChP27_zgjpj0V7HocjXKR5h3e3KSkdYvYFcOtp6mvEcyWVg6Fpl384bBivz_NqkizUHw5A8xgpIwq-Kx5NYFeMTKfcg1OUcBEFDdlgLszEtwkySg&channel_key_id=562'
enc_data = get_bytes(instream_url)

cipher = AES.new(key_bytes, AES.MODE_CBC, iv=iv)
dec_data = cipher.decrypt(enc_data)

with open("tools/instream_dec.ts", "wb") as f:
    f.write(dec_data)
print("Wrote instream_dec.ts:", len(dec_data))

# Download alt audio key and chunk
alt_key_url = base_host + '/render.key?auth=OagCKHie19fVqXhsnvUxvPcGxPYeb7Fi4l45J1WlIEo0rVGk6G0ZP6ps21nofoqTGWsJBrN4NnGck11d3E9oMAsXlIG-Wd-LcHLu3Adw01K_cb7NjYITxEi3W58FBbjyXZXDD5Zc9Ze1mJi4A8ZEcA3AIZD5_X1-SnHw5Z4IBbUUwl_9kZuPKA4s7qMa0RAsPgUOJKB1hYSbiUTe2roTsihoEzH5kT2RhngB9-PLsJvmstGYvHN0sH5weBmzkzKnSmW3f3E-AOOpLqm1t1X3cWKdEdSSTqFFgwTYLU0-mob3QpduVRBSJAfSO0FIzIBNbE-yH65EyU0Q3X3ljj8Agl4B759SoLKtPHpZSELbbg_PprnmWEQuzRcRRmo8W5fISAkZrMJaWW_Z6Jf_OnAAtgwlMxccsFit8JO6uo5diQ==&channel_key_id=562'
alt_key_bytes = get_bytes(alt_key_url)
alt_url = base_host + '/render.ts?auth=hzuh1HUtN8Ll-SCgf0EYsyScOVrzaDleQ3i-ZQGUsMm8O3PHFChJLHNSpCK36iWMA5UN4qfBYGhrSnmpF7gGz3R9w8X_12eK-tUkP3nPLGmb1PFIcg4OKau2CVzRcNzAjxd3JdWnZ3uMlBkne4IaW3QCQK6JMptkEyAyk5y-TtoyMq3bXC4hIDBUdtGHJhWnHaaiidnqsdZvLcT09keBH5M5ZepsOJG8sClMzszQbz26F02_npqX7S0cQjCwTMvN4WS0VLKKS7W3L4Koaj0SERE3gqGnAPwj8oKBIZIJKGLdXdjsWH1w4hTAqj3ZUFFDj7oAGhX7wKg0ZWE8mbQwwL_g9Ti1eVI3fzN-yUHJDZ6FiFr-p1BmBcDwUO0KNZNfI1zh5Kq-6d_F4eyVh8w=&channel_key_id=562'
alt_enc = get_bytes(alt_url)

alt_cipher = AES.new(alt_key_bytes, AES.MODE_CBC, iv=iv)
alt_dec = alt_cipher.decrypt(alt_enc)

with open("tools/alt_dec.ts", "wb") as f:
    f.write(alt_dec)
print("Wrote alt_dec.ts:", len(alt_dec))

# Run ffprobe on both
def probe(filename):
    res = subprocess.run(["ffprobe", "-v", "error", "-show_streams", filename], capture_output=True, text=True)
    print(f"\n--- FFPROBE {filename} ---")
    for l in res.stdout.splitlines():
        if any(k in l for k in ("codec_name", "codec_type", "TAG:language", "TAG:title", "profile", "sample_rate")):
            print(l)

probe("tools/instream_dec.ts")
probe("tools/alt_dec.ts")
