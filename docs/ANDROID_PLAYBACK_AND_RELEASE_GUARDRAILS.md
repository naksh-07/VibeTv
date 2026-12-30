# VibeTV Mobile — Playback, Release & Agent Guardrails

Hard-won lessons from the `v2.5.2` end-to-end audit and Infinix X663 (`Android 12 / API 31`) hardware testing session (`2026-12-27`). **Every agent touching `app/src/main/**` or `app/src/mobile/**` MUST read this before editing or debugging.**

---

## 1. Diagnosing "No Channels Are Playing" (Verify Network First!)
Before blaming `PlayerEngine`, R8, or the catalog when streams fail with `PlaybackException (code: 2001)` (`ConnectException` / `Source error`):
1. Check device default network & data bearer:
   ```powershell
   adb shell dumpsys connectivity | Select-String 'Active default network|ni\{'
   adb shell dumpsys telephony.registry | Select-String 'mDataConnectionState'
   adb shell ping -c 2 8.8.8.8
   ```
   - **Trap**: An Android phone can report `mobile_data = 1` and `MOBILE[LTE] CONNECTED extra: ims` while having **zero internet** (`Active default network: none`, `mDataConnectionState=0`, `DnsAddresses: []`, VoLTE-only bearer).
2. Confirm stream health independently from PC (`HEAD` / `GET` with `User-Agent: Mozilla/5.0`):
   - Travelxp HD (`#506`), Bloomberg (`#1506`), Sony BBC Earth (`#480`) etc.
3. **App behavior**: `NetworkConfig.hasActiveInternet(context)` checks `NET_CAPABILITY_INTERNET` on `cm.activeNetwork`. When offline, `PlayerEngine` short-circuits failover immediately instead of wasting 15–25s retrying 6–8 mirrors, and `MobilePlayerActivity` displays **"No Internet Connection"** instead of falsely claiming the channel is offline.
4. **Never log stream URL query strings** — always strip with `.substringBefore('?')` so session tokens/SIDs never leak in logcat.

---

## 2. Catalog Updates MUST Bump `CURRENT_CATALOG_VERSION`
- Whenever you **remove**, **replace**, or **reorder** channels in `app/src/main/assets/channels.json`:
  1. Update all 4 active catalogs identically:
     - `app/src/main/assets/channels.json`
     - `dist/channels.json`
     - `dist/channels_mobile.json`
     - `dist/master_catalog.json`
  2. **Bump `CURRENT_CATALOG_VERSION`** in `app/src/main/java/com/naksh/liteiptv/data/ChannelRepository.kt` (currently `32`).
  - **Why**: Existing users upgrading from an older APK keep reading stale `filesDir/channels_cache.json` and stale SQLite EPG rows (`vibetv_epg.db`) until the version number increases!
  3. Update catalog assertions in `ClientFeatureAuditTest.kt` and `ChannelRepositoryTest.kt`.

---

## 3. Theme & Button Traps (Invisible Black Text / Pills)
1. **Material3 `<Button>` tint trap**:
   - In `Theme.Material3.*`, `<Button android:background="@drawable/bg_btn_secondary">` gets automatically tinted dark by `backgroundTint` — making dark text invisible on a black pill!
   - **Rule**: Either use `<androidx.appcompat.widget.AppCompatButton>` with `android:stateListAnimator="@null"` or explicitly add `app:backgroundTint="@null"`.
2. **`Theme.VibeTv.Mobile.Player` semantic attributes**:
   - `Theme.VibeTv.Mobile.Player` **MUST** inherit from `Theme.VibeTv.Mobile.Amoled` (never raw `Theme.Material3.Dark.NoActionBar`).
   - **Why**: Shared drawables (`bg_btn_primary`, `bg_card_light`, `AppleUi.showBanner`) resolve `?attr/vibe*` attributes. Missing those attributes turns the `Next Channel` button, DVR `Watch` CTA, and offline card invisible black!
3. **Unselected Light-Mode Guide chip logos**:
   - White-ink channel logos vanish on cream/light unselected pills. Keep `@drawable/bg_logo_container` (dark backing tile) behind `ivTabLogo` in `EpgCatalogueBottomSheet.kt`.
4. **Landscape `healingHudPill` positioning**:
   - On 360dp-tall landscape screens, `topMargin=114dp` lands directly on top of the centered `ivTuningLogo`. Anchor `healingHudPill` near the top edge (`cutoutInsets.top + 12dp` in landscape).
5. **API 26 compatibility**:
   - Do NOT put `android:windowLightNavigationBar` (API 27+) in `values/styles.xml` or `values-night/styles.xml`; `WindowInsetsControllerCompat` handles it safely on API 26+.
   - Use `app:tint` (not `android:tint`) on AppCompat `ImageView`/`ImageButton`s.
   - Use `AppleUi.hapticConfirm(view)` (never raw `HapticFeedbackConstants.CONFIRM`, which is API 30+).

---

## 4. Concurrency, Security & Native JNI Guardrails
1. **Single Source of Truth for Favorites**: `FavoritesManager` uses SharedPreferences name **`"vibetv_favorites_prefs"`** (key `"favorite_channel_ids"`). `CloudSyncManager` MUST use the exact same file name.
2. **Never leak `X-Vibe-Key` via prefix spoofing**: Always gate with `NetworkConfig.isSameOrigin(targetUrl, workerBaseUrl)`, never `.startsWith(workerBaseUrl)`.
3. **Sherpa-ONNX native lifetime**: `CaptionEngine.stop()` MUST NOT call `releaseNative()` while `workerThread.isAlive` (prevents C++ use-after-free SIGSEGV during Parakeet decode). The worker's `finally` block owns release if it outlives `join(1200)`.
4. **Never swallow `CancellationException`**: Always rethrow `kotlinx.coroutines.CancellationException` before `catch (e: Exception)` in `DvrManager` / `TimeshiftRecorder`.
5. **DVR stop ownership**: Stop active recordings through `DvrRecordingService.stop(context)` instead of double-calling `playerEngine.stopDvrRecording()` on the Main thread.
6. **Single-owner singleton callbacks**: Before nulling `dvrManager.onRecordingProgress` or `AudioOnlyNotifier.onActionCallback` in `onDestroy()` / `release()`, compare identity (`=== myCb`) so a finishing Activity never clobbers a newly created one.
7. **AES key creation durability**: `StreamCipherEngine.getOrCreateSecretKey()` uses `.commit()` once on initial key generation so a crash cannot orphan encrypted `.enc` recordings.
8. **Offline EPG freshness**: Always check `endEpoch == 0L || endEpoch > nowMs` before showing cached EPG titles as `"Live"` / `"On air right now"`.
9. **BroadcastReceiver ANR safety**: Wrap JSON/AlarmManager I/O inside `goAsync()` + daemon thread in `BootCompletedReceiver`, `ScheduledRecordReceiver`, and `ShowActionReceiver`.
10. **Strict local playlist sanitization**: Strip `\r`, `\n`, and `"` with `HlsManifestUtils.sanitizeAttributeValue()` before writing remote `NAME=`/`LANGUAGE=` into generated `.m3u8` files, and validate `ivHex` in `hexToBytes()`.

---

## 5. Local Windows Workstation Quirks
- **Stray quote in Windows `PATH`**: If Gradle unit tests fail with `ClassNotFoundException: Files\Cloudflare\Cloudflare`, run with session-only sanitization:
  ```powershell
  $env:PATH = $env:PATH.Replace('"', '')
  .\gradlew.bat :app:testMobileDebugUnitTest --console=plain
  ```
- **Binary ADB screenshots in PowerShell**: NEVER use `adb exec-out screencap -p > file.png` (PowerShell encodes stdout as UTF-16LE and corrupts the PNG). Always use:
  ```powershell
  adb shell screencap -p /sdcard/shot.png
  adb pull /sdcard/shot.png shot.png
  ```
- **Release verification**: Always test `assembleMobileRelease` (R8 + `shrinkResources`) before declaring mobile changes done, because R8 and missing `?attr/vibe*` attrs only show up cleanly on real device screenshots.
