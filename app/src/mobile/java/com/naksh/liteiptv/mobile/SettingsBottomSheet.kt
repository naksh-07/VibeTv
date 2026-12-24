package com.naksh.liteiptv.mobile

import android.content.Context
import android.os.Bundle
import android.view.LayoutInflater
import android.widget.Button
import android.widget.EditText
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.widget.SwitchCompat
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.mobile.ai.DailyCurationOrchestrator
import com.naksh.liteiptv.mobile.ai.DailyCurationWorker
import com.naksh.liteiptv.mobile.ai.GeminiRecommendationEngine
import com.naksh.liteiptv.mobile.notify.NotificationPrefsManager
import com.naksh.liteiptv.mobile.notify.ShowNotificationScheduler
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
    private val onSaveAndSync: () -> Unit,
    private val onClearCache: () -> Unit
) : BottomSheetDialog(context, R.style.Theme_VibeTv) {

    private var uiScope: CoroutineScope? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(context).inflate(R.layout.dialog_settings_bottom_sheet, null)
        setContentView(view)

        uiScope = CoroutineScope(Dispatchers.Main + Job())
        val notifyPrefs = NotificationPrefsManager(context)

        // AI Show Curator controls
        val swAiEnabled = view.findViewById<SwitchCompat>(R.id.swAiCuratorEnabled)
        val etGeminiKey = view.findViewById<EditText>(R.id.etSettingsGeminiKey)
        val etGeminiModel = view.findViewById<EditText>(R.id.etSettingsGeminiModel)
        val btnTestCurate = view.findViewById<Button>(R.id.btnTestCurateNow)
        val tvAiSyncStatus = view.findViewById<TextView>(R.id.tvAiSyncStatus)

        // Notification controls
        val swNotifyTop5 = view.findViewById<SwitchCompat>(R.id.swNotifyTop5)
        val btnManageAlerts = view.findViewById<Button>(R.id.btnManageChannelAlerts)

        // Network & Playlist controls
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
            val status = NetworkConfig.getLastAiSyncStatus(context)
            tvAiSyncStatus.text = if (status.isNotBlank()) status else "Not synced yet — paste key & tap Test"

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
            ShowNotificationScheduler.rescheduleAllForToday(context)
        }

        btnManageAlerts.setOnClickListener {
            if (!ShowNotificationScheduler.hasNotificationPermission(context)) {
                onRequestNotificationPermission?.invoke()
            }
            NotificationChannelsBottomSheet(context, allChannels) {
                onAiCuratedUpdated?.invoke()
            }.show()
        }

        val btnSaveGeminiKey = view.findViewById<Button>(R.id.btnSaveGeminiKey)
        val btnToggleGeminiKey = view.findViewById<TextView>(R.id.btnToggleGeminiKey)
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
            val cleaned = GeminiRecommendationEngine.sanitizeApiKey(etGeminiKey.text.toString())
            val rawModel = etGeminiModel.text.toString().trim().ifBlank { NetworkConfig.DEFAULT_GEMINI_MODEL }
            if (cleaned.isBlank()) {
                NetworkConfig.setGeminiApiKey(context, "")
                NetworkConfig.setAiRecommendationsEnabled(context, false)
                swAiEnabled.isChecked = false
                tvAiSyncStatus.text = "Key cleared."
                Toast.makeText(context, "API key cleared", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            etGeminiKey.setText(cleaned)
            NetworkConfig.setGeminiApiKey(context, cleaned)
            NetworkConfig.setGeminiModel(context, rawModel)
            tvAiSyncStatus.text = "Key saved (${cleaned.length} chars) — tap Test & Curate Today to verify."
            Toast.makeText(context, "Gemini key saved (${cleaned.length} chars)", Toast.LENGTH_SHORT).show()
        }

        btnTestCurate.setOnClickListener {
            val rawKey = GeminiRecommendationEngine.sanitizeApiKey(etGeminiKey.text.toString())
            val rawModel = etGeminiModel.text.toString().trim().ifBlank { NetworkConfig.DEFAULT_GEMINI_MODEL }
            if (rawKey.isBlank()) {
                Toast.makeText(context, "Paste your Google AI Studio API key first", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            // Always persist sanitized key immediately as requested so it's never lost on retry
            etGeminiKey.setText(rawKey)
            NetworkConfig.setGeminiApiKey(context, rawKey)
            NetworkConfig.setGeminiModel(context, rawModel)

            btnTestCurate.isEnabled = false
            btnTestCurate.text = "Validating key..."
            tvAiSyncStatus.text = "Checking Google AI Studio API key..."

            uiScope?.launch {
                val engine = GeminiRecommendationEngine()
                when (val keyCheck = engine.validateApiKey(rawKey, rawModel)) {
                    is GeminiRecommendationEngine.KeyValidationResult.Invalid -> {
                        btnTestCurate.isEnabled = true
                        btnTestCurate.text = "Test & Curate Today"
                        tvAiSyncStatus.text = "Key error: ${keyCheck.message}"
                        Toast.makeText(context, "Invalid API Key: ${keyCheck.message}", Toast.LENGTH_LONG).show()
                        return@launch
                    }
                    is GeminiRecommendationEngine.KeyValidationResult.Valid -> {
                        swAiEnabled.isChecked = true
                        NetworkConfig.setAiRecommendationsEnabled(context, true)
                        NetworkConfig.setGeminiApiKey(context, rawKey)
                        NetworkConfig.setGeminiModel(context, keyCheck.resolvedModel)
                        etGeminiModel.setText(keyCheck.resolvedModel)
                        DailyCurationWorker.ensureScheduled(context)
                        btnTestCurate.text = "Curating ${allChannels.size} ch..."
                        tvAiSyncStatus.text = "Key valid! Fetching 24h EPG & querying Gemini..."
                    }
                }

                when (val res = DailyCurationOrchestrator.runOnce(context, forceAiRequest = true)) {
                    is GeminiRecommendationEngine.CurationResult.Success -> {
                        val topCount = res.curation.dailyTop5.size
                        val chCount = res.curation.channelBestPicks.size
                        tvAiSyncStatus.text = NetworkConfig.getLastAiSyncStatus(context)
                        Toast.makeText(
                            context,
                            "AI Curated: $topCount Top Picks + $chCount channels!",
                            Toast.LENGTH_LONG
                        ).show()
                        onAiCuratedUpdated?.invoke()
                    }
                    is GeminiRecommendationEngine.CurationResult.Failure -> {
                        tvAiSyncStatus.text = "Failed: ${res.message}"
                        Toast.makeText(context, "Curation error: ${res.message}", Toast.LENGTH_LONG).show()
                    }
                }
                btnTestCurate.isEnabled = true
                btnTestCurate.text = "Test & Curate Today"
            }
        }

        btnReset.setOnClickListener {
            NetworkConfig.resetDefaults(context)
            populateFields()
            Toast.makeText(context, "Network settings reset to defaults", Toast.LENGTH_SHORT).show()
        }

        btnClearCache.setOnClickListener {
            onClearCache()
            dismiss()
        }

        btnSave.setOnClickListener {
            val geminiKey = GeminiRecommendationEngine.sanitizeApiKey(etGeminiKey.text.toString())
            val geminiModel = etGeminiModel.text.toString().trim().ifBlank { NetworkConfig.DEFAULT_GEMINI_MODEL }
            val aiEnabled = swAiEnabled.isChecked && geminiKey.isNotBlank()
            if (swAiEnabled.isChecked && geminiKey.isBlank()) {
                Toast.makeText(context, "Enter a Google AI Studio API key to enable AI Curator", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }

            val modeName = when (rgProxyMode.checkedRadioButtonId) {
                R.id.rbProxyForce -> ProxyShieldMode.FORCE_PROXY.name
                R.id.rbProxyDirect -> ProxyShieldMode.DIRECT_ONLY.name
                else -> ProxyShieldMode.AUTO.name
            }
            val workerInput = etWorkerUrl.text.toString().trim()
            if (workerInput.isNotBlank() && !workerInput.startsWith("http://") && !workerInput.startsWith("https://")) {
                Toast.makeText(context, "Worker URL must start with http:// or https://", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }

            val customInput = etCustomPlaylist.text.toString().trim()
            if (customInput.isNotBlank() && !customInput.startsWith("http://") && !customInput.startsWith("https://")) {
                Toast.makeText(context, "Custom Playlist URL must start with http:// or https://", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }

            NetworkConfig.setAiRecommendationsEnabled(context, aiEnabled)
            NetworkConfig.setGeminiApiKey(context, geminiKey)
            NetworkConfig.setGeminiModel(context, geminiModel)
            if (aiEnabled) {
                DailyCurationWorker.ensureScheduled(context)
                if (!ShowNotificationScheduler.hasNotificationPermission(context) &&
                    notifyPrefs.isTop5NotificationsEnabled()
                ) {
                    onRequestNotificationPermission?.invoke()
                }
            }

            NetworkConfig.setProxyShieldModeName(context, modeName)
            NetworkConfig.setWorkerBaseUrl(context, workerInput.ifBlank { NetworkConfig.DEFAULT_WORKER_URL })
            NetworkConfig.setCustomPlaylistUrl(context, customInput)
            NetworkConfig.setWorkerApiKey(context, etApiKey.text.toString())

            onSaveAndSync()
            dismiss()
        }
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        uiScope?.cancel()
        uiScope = null
    }
}
