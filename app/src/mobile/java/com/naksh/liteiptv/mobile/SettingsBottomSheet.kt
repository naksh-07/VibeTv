package com.naksh.liteiptv.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.view.Gravity
import android.view.LayoutInflater
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import androidx.appcompat.widget.SwitchCompat
import androidx.core.content.ContextCompat
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.mobile.ai.DailyCurationOrchestrator
import com.naksh.liteiptv.mobile.ai.DailyCurationWorker
import com.naksh.liteiptv.mobile.ai.GeminiRecommendationEngine
import com.naksh.liteiptv.mobile.dvr.ScheduledRecordStore
import com.naksh.liteiptv.mobile.dvr.VibeDvrEngine
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
import com.naksh.liteiptv.mobile.ui.AppleUi
import com.naksh.liteiptv.model.Channel
import com.naksh.liteiptv.player.ProxyShieldMode
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class SettingsBottomSheet(
    context: Context,
    private val allChannels: List<Channel> = emptyList(),
    private val onRequestNotificationPermission: (() -> Unit)? = null,
    private val onAiCuratedUpdated: (() -> Unit)? = null,
    private val onSettingsDismissed: (() -> Unit)? = null,
    private val onSaveAndSync: () -> Unit,
    private val onClearCache: () -> Unit
) : BottomSheetDialog(context, R.style.Theme_VibeTv_Mobile_BottomSheet) {

    private var uiScope: CoroutineScope? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(context).inflate(R.layout.dialog_settings_bottom_sheet, null)
        setContentView(view)
        AppleUi.applySheetInsets(view.findViewById(R.id.llSettingsRoot), 24)

        setOnDismissListener { onSettingsDismissed?.invoke() }
        uiScope = CoroutineScope(Dispatchers.Main + Job())
        val notifyPrefs = NotificationPrefsManager(context)

        // Mindful Viewing segmented chips
        val llSession = view.findViewById<LinearLayout>(R.id.llSessionBudgetChips)
        val llWindDown = view.findViewById<LinearLayout>(R.id.llWindDownChips)
        val llDvrBudget = view.findViewById<LinearLayout>(R.id.llDvrBudgetChips)
        val btnExactAlarm = view.findViewById<TextView>(R.id.btnExactAlarmReliability)
        val btnBattery = view.findViewById<TextView>(R.id.btnBatteryReliability)

        fun buildChipRow(
            container: LinearLayout,
            options: List<Pair<Int, String>>,
            selected: Int,
            onPick: (Int) -> Unit
        ) {
            container.removeAllViews()
            val dp = context.resources.displayMetrics.density
            options.forEachIndexed { idx, (value, label) ->
                val isSel = value == selected
                val chip = TextView(context).apply {
                    text = label
                    textSize = 12.5f
                    gravity = Gravity.CENTER
                    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                    setTextColor(ContextCompat.getColor(context, if (isSel) R.color.white else R.color.text_secondary))
                    setBackgroundResource(if (isSel) R.drawable.bg_chip_selected_light else R.drawable.bg_btn_secondary)
                    layoutParams = LinearLayout.LayoutParams(0, (40 * dp).toInt(), 1f).apply {
                        if (idx < options.lastIndex) marginEnd = (6 * dp).toInt()
                    }
                    setOnClickListener {
                        AppleUi.hapticTap(it)
                        onPick(value)
                        buildChipRow(container, options, value, onPick)
                    }
                }
                container.addView(chip)
            }
        }

        buildChipRow(
            llSession,
            listOf(0 to "Off", 30 to "30m", 45 to "45m", 60 to "60m", 90 to "90m"),
            NetworkConfig.getSessionBudgetMinutes(context)
        ) { min ->
            NetworkConfig.setSessionBudgetMinutes(context, min)
            AppleUi.showBannerInDialog(this, if (min == 0) "Session reminder off" else "Gentle pause after ${min}m")
        }

        buildChipRow(
            llWindDown,
            listOf(-1 to "Off", 22 to "10 PM", 23 to "11 PM"),
            NetworkConfig.getWindDownHour(context)
        ) { hr ->
            NetworkConfig.setWindDownHour(context, hr)
            AppleUi.showBannerInDialog(this, if (hr < 0) "Wind-down cue off" else "Wind-down starts at ${hr - 12} PM")
        }

        buildChipRow(
            llDvrBudget,
            listOf(1024 to "1 GB", 2048 to "2 GB", 4096 to "4 GB"),
            NetworkConfig.getDvrStorageBudgetMb(context)
        ) { mb ->
            NetworkConfig.setDvrStorageBudgetMb(context, mb)
            VibeDvrEngine.getDvrManager(context).storageBudgetBytes = mb.toLong() * 1024L * 1024L
            AppleUi.showBannerInDialog(this, "DVR budget set to ${mb / 1024} GB")
        }

        fun updateExactAlarmButton() {
            val ok = ScheduledRecordStore.canScheduleExactAlarms(context)
            btnExactAlarm.text = if (ok) "Exact Auto-Record Alarms: Enabled" else "Allow Exact Auto-Record Alarms"
            btnExactAlarm.setTextColor(ContextCompat.getColor(context, if (ok) R.color.accent_green else R.color.text_primary))
        }
        updateExactAlarmButton()
        btnExactAlarm.setOnClickListener {
            AppleUi.hapticTap(it)
            if (ScheduledRecordStore.canScheduleExactAlarms(context)) {
                AppleUi.showBannerInDialog(this, "Exact alarms are already enabled")
            } else {
                ScheduledRecordStore.openExactAlarmSettings(context)
            }
        }
        btnBattery.setOnClickListener {
            AppleUi.hapticTap(it)
            runCatching {
                val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.parse("package:${context.packageName}")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
            }
            AppleUi.showBannerInDialog(this, "Set Battery to Unrestricted for scheduled DVR")
        }

        // AI Curator controls
        val swAiEnabled = view.findViewById<SwitchCompat>(R.id.swAiCuratorEnabled)
        val etGeminiKey = view.findViewById<EditText>(R.id.etSettingsGeminiKey)
        val etGeminiModel = view.findViewById<EditText>(R.id.etSettingsGeminiModel)
        val btnTestCurate = view.findViewById<Button>(R.id.btnTestCurateNow)
        val btnSaveGeminiKey = view.findViewById<Button>(R.id.btnSaveGeminiKey)
        val btnToggleGeminiKey = view.findViewById<TextView>(R.id.btnToggleGeminiKey)
        val tvAiSyncStatus = view.findViewById<TextView>(R.id.tvAiSyncStatus)

        val swNotifyTop5 = view.findViewById<SwitchCompat>(R.id.swNotifyTop5)
        val btnManageAlerts = view.findViewById<Button>(R.id.btnManageChannelAlerts)

        val rgProxyMode = view.findViewById<RadioGroup>(R.id.rgProxyMode)
        val rbAuto = view.findViewById<RadioButton>(R.id.rbProxyAuto)
        val rbForce = view.findViewById<RadioButton>(R.id.rbProxyForce)
        val rbDirect = view.findViewById<RadioButton>(R.id.rbProxyDirect)
        val etWorkerUrl = view.findViewById<EditText>(R.id.etSettingsWorkerUrl)
        val etCustomPlaylist = view.findViewById<EditText>(R.id.etSettingsCustomPlaylist)
        val etApiKey = view.findViewById<EditText>(R.id.etSettingsApiKey)

        val btnReset = view.findViewById<Button>(R.id.btnSettingsReset)
        val btnClearCache = view.findViewById<Button>(R.id.btnSettingsClearCache)
        val btnSave = view.findViewById<Button>(R.id.btnSettingsSave)

        fun populateFields() {
            swAiEnabled.isChecked = NetworkConfig.isAiRecommendationsEnabled(context)
            etGeminiKey.setText(NetworkConfig.getGeminiApiKey(context))
            etGeminiModel.setText(NetworkConfig.getGeminiModel(context))
            val status = AppleUi.cleanAiStatusCopy(NetworkConfig.getLastAiSyncStatus(context))
            tvAiSyncStatus.text = if (status.isNotBlank()) status else "Not curated yet — paste key & tap Verify & Curate"
            swNotifyTop5.isChecked = notifyPrefs.isTop5NotificationsEnabled()

            when (NetworkConfig.getProxyShieldModeName(context)) {
                ProxyShieldMode.FORCE_PROXY.name -> rbForce.isChecked = true
                ProxyShieldMode.DIRECT_ONLY.name -> rbDirect.isChecked = true
                else -> rbAuto.isChecked = true
            }
            etWorkerUrl.setText(NetworkConfig.getWorkerBaseUrl(context))
            etCustomPlaylist.setText(NetworkConfig.getCustomPlaylistUrl(context))
            etApiKey.setText(NetworkConfig.getWorkerApiKey(context))
        }
        populateFields()

        swNotifyTop5.setOnCheckedChangeListener { _, isChecked ->
            notifyPrefs.setTop5NotificationsEnabled(isChecked)
            if (isChecked && !ShowNotificationScheduler.hasNotificationPermission(context)) {
                onRequestNotificationPermission?.invoke()
            }
            uiScope?.launch(Dispatchers.IO) {
                ShowNotificationScheduler.rescheduleAllForToday(context)
            }
        }

        btnManageAlerts.setOnClickListener {
            AppleUi.hapticTap(it)
            if (!ShowNotificationScheduler.hasNotificationPermission(context)) {
                onRequestNotificationPermission?.invoke()
            }
            NotificationChannelsBottomSheet(context, allChannels) {
                onAiCuratedUpdated?.invoke()
            }.show()
        }

        var isKeyVisible = false
        btnToggleGeminiKey.setOnClickListener {
            isKeyVisible = !isKeyVisible
            val sel = etGeminiKey.selectionStart.coerceAtLeast(0)
            etGeminiKey.inputType = if (isKeyVisible) {
                android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD
            } else {
                android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD
            }
            etGeminiKey.setSelection(sel.coerceAtMost(etGeminiKey.text.length))
            btnToggleGeminiKey.text = if (isKeyVisible) "Hide" else "Show"
        }

        btnSaveGeminiKey.setOnClickListener {
            AppleUi.hapticConfirm(it)
            val cleaned = GeminiRecommendationEngine.sanitizeApiKey(etGeminiKey.text.toString())
            if (cleaned.isBlank()) {
                NetworkConfig.setGeminiApiKey(context, "")
                NetworkConfig.setAiRecommendationsEnabled(context, false)
                swAiEnabled.isChecked = false
                tvAiSyncStatus.text = "Key cleared"
                AppleUi.showBannerInDialog(this, "Gemini key cleared")
                return@setOnClickListener
            }
            etGeminiKey.setText(cleaned)
            NetworkConfig.setGeminiApiKey(context, cleaned)
            tvAiSyncStatus.text = "Saved (${cleaned.length} chars) — tap Verify & Curate"
            AppleUi.showBannerInDialog(this, "Key saved")
        }

        btnTestCurate.setOnClickListener {
            AppleUi.hapticTap(it)
            val rawKey = GeminiRecommendationEngine.sanitizeApiKey(etGeminiKey.text.toString())
            val rawModel = etGeminiModel.text.toString().trim().ifBlank { NetworkConfig.DEFAULT_GEMINI_MODEL }
            if (rawKey.isBlank()) {
                AppleUi.showBannerInDialog(this, "Paste your Gemini API key first")
                return@setOnClickListener
            }
            etGeminiKey.setText(rawKey)
            NetworkConfig.setGeminiApiKey(context, rawKey)
            NetworkConfig.setGeminiModel(context, rawModel)

            btnTestCurate.isEnabled = false
            btnTestCurate.text = "Validating..."
            tvAiSyncStatus.text = "Checking key..."

            uiScope?.launch {
                val engine = GeminiRecommendationEngine()
                when (val keyCheck = engine.validateApiKey(rawKey, rawModel)) {
                    is GeminiRecommendationEngine.KeyValidationResult.Invalid -> {
                        btnTestCurate.isEnabled = true
                        btnTestCurate.text = "Verify & Curate"
                        tvAiSyncStatus.text = "Error: ${keyCheck.message}"
                        AppleUi.showBannerInDialog(this@SettingsBottomSheet, "Invalid key: ${keyCheck.message}", durationMs = 3500L)
                        return@launch
                    }
                    is GeminiRecommendationEngine.KeyValidationResult.Valid -> {
                        swAiEnabled.isChecked = true
                        NetworkConfig.setAiRecommendationsEnabled(context, true)
                        NetworkConfig.setGeminiModel(context, keyCheck.resolvedModel)
                        etGeminiModel.setText(keyCheck.resolvedModel)
                        DailyCurationWorker.cancelScheduled(context)
                        btnTestCurate.text = "Curating..."
                        tvAiSyncStatus.text = "Key valid · curating today's edition..."
                    }
                }
                when (val res = DailyCurationOrchestrator.runOnce(context, forceAiRequest = true)) {
                    is GeminiRecommendationEngine.CurationResult.Success -> {
                        tvAiSyncStatus.text = AppleUi.cleanAiStatusCopy(NetworkConfig.getLastAiSyncStatus(context))
                        AppleUi.showBannerInDialog(this@SettingsBottomSheet, "Curated ${res.curation.dailyTop5.size} mindful picks")
                        onAiCuratedUpdated?.invoke()
                    }
                    is GeminiRecommendationEngine.CurationResult.Failure -> {
                        tvAiSyncStatus.text = "Failed: ${res.message}"
                        AppleUi.showBannerInDialog(this@SettingsBottomSheet, res.message, durationMs = 3500L)
                    }
                }
                btnTestCurate.isEnabled = true
                btnTestCurate.text = "Verify & Curate"
            }
        }

        btnReset.setOnClickListener {
            AppleUi.hapticTap(it)
            NetworkConfig.resetDefaults(context)
            populateFields()
            AppleUi.showBannerInDialog(this, "Network reset to defaults")
        }

        btnClearCache.setOnClickListener {
            AppleUi.hapticTap(it)
            onClearCache()
            dismiss()
        }

        btnSave.setOnClickListener {
            AppleUi.hapticConfirm(it)
            val geminiKey = GeminiRecommendationEngine.sanitizeApiKey(etGeminiKey.text.toString())
            val geminiModel = etGeminiModel.text.toString().trim().ifBlank { NetworkConfig.DEFAULT_GEMINI_MODEL }
            val aiEnabled = swAiEnabled.isChecked && geminiKey.isNotBlank()
            val modeName = when (rgProxyMode.checkedRadioButtonId) {
                R.id.rbProxyForce -> ProxyShieldMode.FORCE_PROXY.name
                R.id.rbProxyDirect -> ProxyShieldMode.DIRECT_ONLY.name
                else -> ProxyShieldMode.AUTO.name
            }
            val workerInput = etWorkerUrl.text.toString().trim()
            if (workerInput.isNotBlank() && !workerInput.startsWith("http://") && !workerInput.startsWith("https://")) {
                AppleUi.showBannerInDialog(this, "Worker URL must start with http:// or https://")
                return@setOnClickListener
            }
            val customInput = etCustomPlaylist.text.toString().trim()
            if (customInput.isNotBlank() && !customInput.startsWith("http://") && !customInput.startsWith("https://")) {
                AppleUi.showBannerInDialog(this, "Playlist URL must start with http:// or https://")
                return@setOnClickListener
            }

            NetworkConfig.setAiRecommendationsEnabled(context, aiEnabled)
            NetworkConfig.setGeminiApiKey(context, geminiKey)
            NetworkConfig.setGeminiModel(context, geminiModel)
            NetworkConfig.setProxyShieldModeName(context, modeName)
            NetworkConfig.setWorkerBaseUrl(context, workerInput.ifBlank { NetworkConfig.DEFAULT_WORKER_URL })
            NetworkConfig.setCustomPlaylistUrl(context, customInput)
            NetworkConfig.setWorkerApiKey(context, etApiKey.text.toString())

            onSaveAndSync()
            dismiss()
        }
    }

    override fun onStart() {
        super.onStart()
        AppleUi.configureSheet(
            this,
            findViewById(R.id.llSettingsSheetOuter),
            portraitHeightRatio = 0.88f,
            landscapeHeightRatio = 0.95f
        )
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        uiScope?.cancel()
        uiScope = null
    }
}
