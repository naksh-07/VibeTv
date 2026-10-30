# VibeTV Mobile v1.10.3 ⚡📱

Production release of VibeTV Mobile featuring a curated **64-Channel Dual Hindi/English Elite Catalog**, **100% Hardware Pass Rate (64/64 Channels Verified)** on Rooted Pixel 7 (Android 14 API 34), zero-leak window teardown, live-edge 404 eviction recovery, and Broadpeak multi-audio PID normalization.

---

### 🌟 Key Highlights & Architectural Milestones:

1. **64-Channel Dual Hindi/English Elite Catalog ([Full Audit Ledger](https://github.com/naksh-07/VibeTv/blob/vibetv-mobile/docs/FULL_64_CHANNEL_HARDWARE_AUDIT_REPORT.md))**:
   - **Dedicated Dual-Feed Architecture**: Hindi and English feeds separated cleanly for top tier networks:
     - **Discovery Network**: Discovery HD (#844 English) & Discovery Channel (#845 Hindi), Discovery Science (#279), Discovery Turbo (#8016), Investigation Discovery ID (#8019).
     - **Wildlife & Nature**: Animal Planet HD (#1503 English) & Animal Planet Hindi (#1504), National Geographic HD (#125) & National Geographic India HD (#8022), Sony BBC Earth HD (#480).
     - **Kids & Animation**: Cartoon Network HD (#8021 English) & Cartoon Network (#8010 Hindi), Pogo (#8011), Nickelodeon (#8012), Hungama TV (#8023), Sony YAY! (#8024), Disney Channel (#8013).
     - **Movies & Sports**: Star Sports 1 HD (#8025), Sony Sports TEN 3 (#8006), B4U Movies (#8026), Sony MAX HD (#8007), Colors HD (#8004), Sony SAB HD (#8002).
   - **Broadpeak Transponder PID Normalization ([ADR 012](https://github.com/naksh-07/VibeTv/blob/vibetv-mobile/docs/HLS_MULTI_AUDIO_AND_STRIDE_PROTECTION.md))**: Automatic track selection demotion defense locking authentic spoken Hindi on Travelxp (#506) and Sony BBC Earth (#480).
   - **Cloudflare Edge Backend**: Deployed self-contained worker with cache key `fast_elite_curated_v15`.

2. **100% Unconditional Hardware Pass (64/64 Channels Verified on Hardware)**:
   - Full automated test suite (`tools/audit_all_64_channels.py`) executed live on `Rooted_Pixel7_API34`.
   - **63 STABLE + 1 Auto-Recovered = 0 dead channels, 0 fatal crashes**.
   - Sub-400ms startup zapping for top satellite/FAST feeds; multi-rendition ABR resilience for Pluto/Samsung FAST streams.

3. **Forensic Playback & Memory Leak Remediation ([ADR 017 - ADR 020](https://github.com/naksh-07/VibeTv/blob/vibetv-mobile/docs/V1_10_3_FORENSIC_REMEDIATION_AND_HARDWARE_AUDIT.md))**:
   - **ADR 017 (DecorView Insets Retention Defense)**: Unset `ViewCompat.setOnApplyWindowInsetsListener` and unlinked player callbacks on `onDestroy()`. Memory dumpsys confirmed **0 leaked views** (Activities dropped 3 -> 1, Views dropped 323 -> 119).
   - **ADR 018 (Rolling HLS Live-Edge 404 Recovery)**: Intercepted transient 404 chunk drops on narrow 3-chunk (12-second) live rolling windows to seek immediately forward to live edge, plus automated fallback to backup streams.
   - **ADR 019 (Elementary Audio Stream PID Drift Re-sync)**: Handled `SampleQueueMappingException` gracefully when upstream packager emits video keyframes before initial audio PES packet.
   - **ADR 020 (Catalog Anti-Downgrade Threshold Defense)**: Enforced `parsed.size >= 35 && parsed.size >= channels.size` threshold in `ChannelRepository` to prevent backend regressions from downgrading local catalogs.

4. **Security, Cryptography & DVR Hardening**:
   - **AES-128-CTR Unique Keystream Salt**: Domain separation salt `"vibetv_ctr_iv_salt"` in `StreamCipherEngine.kt`.
   - **Scoped Load Control Allocations**: `AdaptiveStreamLoadControl` scoped strictly to active control, preventing buffer allocation thrashing.
   - **Background Non-Blocking DVR Purge**: Asynchronous IO coroutine dispatch for timeshift chunk cleanup.

5. **Tested & Verified**:
   - **57/57 Android Unit Tests PASS**: 100% pass rate.
   - **Real-Life User Friction Suite**: Verified rapid zapping, network drop/reconnect recovery, empty search states, gesture controls, and PiP lifecycle.
