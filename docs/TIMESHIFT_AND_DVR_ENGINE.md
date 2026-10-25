# Encrypted Live TV Timeshifting & Auto-Purge DVR Engine

## 1. Overview & Architecture

VibeTv (`proj-liteiptv`) implements a disk-backed, zero-plaintext **Live TV Timeshifting (Pause & Resume)** and **Auto-Purge DVR Recording Engine**.

Standard public HLS live streams maintain a rolling window of 3–6 segments (18–36 seconds). Pausing standard players leads to `BehindLiveWindowException` or forced jumps to the live edge. Simultaneously, low-memory devices (1 GB RAM Android TV / Android 9) cannot store multi-minute video in JVM heap without triggering an OOM kill.

```mermaid
flowchart TD
    subgraph Live Stream Source
        CDN["Remote HLS Broadcast (.m3u8)"]
    end

    subgraph VibeTv App Core
        CDN -->|Live Segments (.ts)| TS_REC["TimeshiftRecorder / DvrManager\n(Dispatchers.IO Downloader)"]
        TS_REC -->|AES-128 CBC Origin Decrypt| KEY_DEC["CipherInputStream\n(Upstream Key & IV)"]
        KEY_DEC -->|AES-128 CTR Encryption| CIPHER["StreamCipherEngine"]
        CIPHER -->|Zero-Plaintext .enc Files| DISK_CACHE[("Encrypted DVR Vault\nfiles/dvr_vault/")]
        
        DISK_CACHE -->|On-the-fly Decryption| ENC_DS["EncryptedMediaDataSource\n(Media3 Factory)"]
        ENC_DS -->|Clean MPEG-TS Stream| EXO["AndroidX Media3 ExoPlayer\n(Behind-Live / VOD Playback)"]
        
        EXO -->|Resume Playback| UI["Touch & TV Remote HUD"]
        
        DVR_JANITOR["DvrManager\n(2-Hour Hard TTL Janitor)"] -->|Auto-Purge Expired Folders| DISK_CACHE
    end
```

---

## 2. Core Architectural Components

### A. Anti-Piracy Cryptographic Engine (`player.crypto.StreamCipherEngine`)
- **Cipher**: AES-128 in Counter Mode (`AES/CTR/NoPadding`).
- **Key Storage**: 128-bit key stored securely in app-private `SharedPreferences` (`liteiptv_sec_vault`).
- **O(1) Random Access Byte-Offset Seeking**:
  Because AES/CTR generates a continuous keystream, any byte offset $P$ in an encrypted media chunk is seekable in $O(1)$ time:
  $$\text{keystream block index} = \lfloor P / 16 \rfloor$$
  $$\text{discard bytes} = P \pmod{16}$$
- **Zero-Plaintext Invariant**: No decrypted video byte is ever written to persistent disk storage.

### B. Encrypted Media DataSource (`player.timeshift.EncryptedMediaDataSource`)
- Implements `androidx.media3.datasource.DataSource` and `DataSource.Factory`.
- Intercepts requests for local `.enc` files and decrypts them directly into memory for ExoPlayer's rendering pipeline.
- Serves local `.m3u8` playlists directly from disk.
- Transparently delegates all remote `http://` and `https://` URLs to upstream `DefaultHttpDataSource`.

### C. Live Pause & Presentation Edge Sync (v1.9.0)
- In live broadcast mode, `pausePlayback()` pauses playback directly without swapping media sources, keeping the video decoder locked on the current frame.
- Displays non-intrusive `[⏸ PAUSED 00:xx]` pill and `[🔴 GO LIVE]` pill.
- When resuming or tapping `[🔴 GO LIVE]`, if elapsed time exceeds 10 seconds, the player automatically re-attaches to the live broadcast edge via `jumpToLive()`, avoiding buffer starvation, black screens, or desync.

### D. 2-Hour Auto-Purge DVR Manager & Origin Decryption Engine (`player.timeshift.DvrManager`)
- Stores recordings in `filesDir/dvr_vault/rec_<session_id>/`.
- **Origin AES-128-CBC Decryption & Private Re-encryption (v1.9.0)**:
  - Detects if upstream CDN/Broadpeak packagers distribute encrypted segments (`#EXT-X-KEY:METHOD=AES-128`).
  - Downloads upstream key bytes and decrypts origin AES-128-CBC ciphertext on-the-fly (`CipherInputStream`).
  - Re-encrypts pristine MPEG-TS (`0x47` sync bytes) with LiteIPTV's private `StreamCipherEngine` (AES-128/CTR).
  - Eliminates CDN auth token expiry failures and `ParserException: Cannot find sync byte` errors on playback.
  - Ensures `#EXT-X-ENDLIST` tag is written to local playlist so ExoPlayer treats the recording as a complete VOD file without `PlaylistStuckException`.
- Session metadata stored in `recordings.json`:
  ```json
  {
    "id": "95bfb1cd",
    "channelId": "6",
    "channelName": "B4U Kadak",
    "startTimestampMs": 1791850234926,
    "durationSeconds": 186,
    "fileSizeBytes": 23053312,
    "expiryTimestampMs": 1791857434926,
    "directoryPath": "/data/user/0/com.naksh.liteiptv/files/dvr_vault/rec_95bfb1cd"
  }
  ```
- **Auto-Delete Janitor**: Evaluates sessions on startup and periodically every 5 minutes during runtime. Any recording exceeding `expiryTimestampMs` (Start Time + 2 Hours TTL) is permanently wiped.
- **Low-Disk Protection**: Auto-prunes oldest recordings if device available disk space drops below 500 MB.
- **DvrVaultBottomSheet (v1.9.0)**:
  - Non-blocking glass notification banner upon recording completion with direct `[▶ WATCH]` and `[📁 VAULT]` quick action buttons.
  - Modern bottom sheet showing list of recordings, duration, size, remaining TTL countdown, manual trash purge, and 1-tap playback in player with `🔴 RETURN TO LIVE`.

---

## 3. User Experience & Remote Control Bindings

### Mobile Touch Controls (`MobilePlayerActivity`)
- **Pause & Resume**: Tapping Play/Pause during live TV freezes frame with duration timer; tapping Play/Resume or `[🔴 GO LIVE]` smoothly synchronizes with live broadcast.
- **Behind-Live HUD Row**: Displays real-time lag pill (`⏸ PAUSED 00:xx`) and a prominent red `[ 🔴 GO LIVE ]` chip.
- **Record Button**: Tapping `[ 🔴 REC ]` starts recording without modal interruption; top status pill shows `● REC 00:xx (Purges in 2h)`.
- **Vault Dialog**: Access saved recordings from player controls or banner; tap any card to view with instant VOD controls and a 1-tap `[ 🔴 RETURN TO LIVE ]` button.

### Android TV D-Pad Remote (`PlayerActivity`)
- `KEYCODE_MEDIA_PLAY_PAUSE`: Triggers timeshift pause and seamless resume.
- `KEYCODE_MEDIA_RECORD`: Toggles DVR recording on the active channel.
- `DPAD_UP` / `DPAD_DOWN`: Channel zapping automatically resets timeshift buffer for the new station.
