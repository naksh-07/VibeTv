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
) : BottomSheetDialog(context, AppleUi.sheetThemeRes(context)) {

    private val uiCtx: Context by lazy { AppleUi.themedOverlayContext(context) }

    private var uiScope: CoroutineScope? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val view = LayoutInflater.from(uiCtx).inflate(R.layout.dialog_settings_bottom_sheet, null)
        setContentView(view)
        AppleUi.applySheetInsets(view.findViewById(R.id.llSettingsRoot), 24)

        setOnDismissListener { onSettingsDismissed?.invoke() }
        uiScope = CoroutineScope(Dispatchers.Main + Job())
        val notifyPrefs = NotificationPrefsManager(context)

        // Mindful Viewing segmented chips
        val llAppearance = view.findViewById<LinearLayout>(R.id.llAppearanceChips)
        val llSession = view.findViewById<LinearLayout>(R.id.llSessionBudgetChips)
        val llWindDown = view.findViewById<LinearLayout>(R.id.llWindDownChips)
        val llAudioDsp = view.findViewById<LinearLayout>(R.id.llAudioDspChips)
        val llDataSaver = view.findViewById<LinearLayout>(R.id.llDataSaverChips)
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
                    setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(context, if (isSel) R.attr.vibeChipSelectedText else R.attr.vibeTextSecondary))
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

        fun buildAppearanceRow() {
            llAppearance?.removeAllViews()
            val cur = NetworkConfig.getThemeMode(context)
            val dp = context.resources.displayMetrics.density
            val modes = listOf("system" to "System", "light" to "Light", "dark" to "Dark", "amoled" to "AMOLED")
            modes.forEachIndexed { idx, (key, label) ->
                val isSel = cur == key
                val chip = TextView(uiCtx).apply {
                    text = label
                    textSize = 11.5f
                    gravity = Gravity.CENTER
                    isSingleLine = true
                    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
                    setTextColor(AppleUi.resolveColor(uiCtx, if (isSel) R.attr.vibeChipSelectedText else R.attr.vibeTextSecondary))
                    setBackgroundResource(if (isSel) R.drawable.bg_chip_selected_light else R.drawable.bg_btn_secondary)
                    layoutParams = LinearLayout.LayoutParams(0, (40 * dp).toInt(), 1f).apply {
                        if (idx < modes.lastIndex) marginEnd = (6 * dp).toInt()
                    }
                    setOnClickListener {
                        AppleUi.hapticTap(it)
                        if (cur != key) {
                            NetworkConfig.setThemeMode(context, key)
                            dismiss()
                            val target = when (key) {
                                "light" -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_NO
                                "dark", "amoled" -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES
                                else -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
                            }
                            val sameNightMode = androidx.appcompat.app.AppCompatDelegate.getDefaultNightMode() == target
                            androidx.appcompat.app.AppCompatDelegate.setDefaultNightMode(target)
                            if (sameNightMode) {
                                (context as? android.app.Activity)?.recreate()
                            }
                        }
                    }
                }
                llAppearance?.addView(chip)
            }
        }
        buildAppearanceRow()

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

        fun buildStringChipRow(
            container: LinearLayout,
            options: List<Pair<String, String>>,
            selected: String,
            onPick: (String) -> Unit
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
                    setTextColor(com.naksh.liteiptv.mobile.ui.AppleUi.resolveColor(context, if (isSel) R.attr.vibeChipSelectedText else R.attr.vibeTextSecondary))
                    setBackgroundResource(if (isSel) R.drawable.bg_chip_selected_light else R.drawable.bg_btn_secondary)
                    layoutParams = LinearLayout.LayoutParams(0, (40 * dp).toInt(), 1f).apply {
                        if (idx < options.lastIndex) marginEnd = (6 * dp).toInt()
                    }
                    setOnClickListener {
                        AppleUi.hapticTap(it)
                        onPick(value)
                        buildStringChipRow(container, options, value, onPick)
                    }
                }
                container.addView(chip)
            }
        }

        buildStringChipRow(
            llAudioDsp,
            listOf("off" to "Off", "dialogue" to "Dialogue", "night" to "Night Level"),
            NetworkConfig.getAudioDspMode(context)
        ) { mode ->
            NetworkConfig.setAudioDspMode(context, mode)
            val label = when (mode) { "off" -> "Raw audio"; "night" -> "Night Level DSP"; else -> "Enhance Dialogue DSP" }
            AppleUi.showBannerInDialog(this, "Sound mode: $label")
        }

        buildChipRow(
            llDataSaver,
            listOf(0 to "Auto HD", 480 to "480p", 720 to "720p", 1080 to "1080p"),
            NetworkConfig.getDataSaverHeight(context)
        ) { h ->
            NetworkConfig.setDataSaverHeight(context, h)
            AppleUi.showBannerInDialog(this, if (h == 0) "Mobile data: Auto HD" else "Mobile data capped at ${h}p")
        }

        val etSyncCode = view.findViewById<EditText>(R.id.etSettingsSyncCode)
        val btnSyncNew = view.findViewById<Button>(R.id.btnSyncNewCode)
        val btnSyncPush = view.findViewById<Button>(R.id.btnSyncPush)
        val btnSyncPull = view.findViewById<Button>(R.id.btnSyncPull)
        etSyncCode.setText(NetworkConfig.getSyncCode(context))

        btnSyncNew.setOnClickListener {
            AppleUi.hapticTap(it)
            val code = com.naksh.liteiptv.mobile.sync.CloudSyncManager.generateCode()
            etSyncCode.setText(code)
            NetworkConfig.setSyncCode(context, code)
            AppleUi.showBannerInDialog(this, "Generated code: $code · tap Push to save")
        }
        btnSyncPush.setOnClickListener {
            AppleUi.hapticTap(it)
            val code = etSyncCode.text.toString()
            btnSyncPush.isEnabled = false
            uiScope?.launch {
                val res = com.naksh.liteiptv.mobile.sync.CloudSyncManager.push(context, code)
                btnSyncPush.isEnabled = true
                when (res) {
                    is com.naksh.liteiptv.mobile.sync.CloudSyncManager.SyncResult.Success ->
                        AppleUi.showBannerInDialog(this@SettingsBottomSheet, res.message)
                    is com.naksh.liteiptv.mobile.sync.CloudSyncManager.SyncResult.Failure ->
                        AppleUi.showBannerInDialog(this@SettingsBottomSheet, res.message, durationMs = 3000L)
                }
            }
        }
        btnSyncPull.setOnClickListener {
            AppleUi.hapticTap(it)
            val code = etSyncCode.text.toString()
            btnSyncPull.isEnabled = false
            uiScope?.launch {
                val res = com.naksh.liteiptv.mobile.sync.CloudSyncManager.pull(context, code)
                btnSyncPull.isEnabled = true
                when (res) {
                    is com.naksh.liteiptv.mobile.sync.CloudSyncManager.SyncResult.Success -> {
                        AppleUi.showBannerInDialog(this@SettingsBottomSheet, res.message)
                        onAiCuratedUpdated?.invoke()
                        if (res.themeChanged) {
                            dismiss()
                            val mode = when (NetworkConfig.getThemeMode(context)) {
                                "light" -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_NO
                                "dark", "amoled" -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES
                                else -> androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM
                            }
                            val sameNightMode = androidx.appcompat.app.AppCompatDelegate.getDefaultNightMode() == mode
                            androidx.appcompat.app.AppCompatDelegate.setDefaultNightMode(mode)
                            if (sameNightMode) {
                                (context as? android.app.Activity)?.recreate()
                            }
                        }
                    }
                    is com.naksh.liteiptv.mobile.sync.CloudSyncManager.SyncResult.Failure ->
                        AppleUi.showBannerInDialog(this@SettingsBottomSheet, res.message, durationMs = 3000L)
                }
            }
        }

        fun updateExactAlarmButton() {
            val ok = ScheduledRecordStore.canScheduleExactAlarms(context)
            btnExactAlarm.text = if (ok) "Exact Auto-Record Alarms: Enabled" else "Allow Exact Auto-Record Alarms"
            btnExactAlarm.setTextColor(AppleUi.resolveColor(uiCtx, if (ok) R.attr.vibeAccentGreen else R.attr.vibeTextPrimary))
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

        // Alerts & Notifications controls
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
            val act = context as? android.app.Activity
            if (act != null && (act.isFinishing || act.isDestroyed)) return@setOnClickListener
            if (!ShowNotificationScheduler.hasNotificationPermission(context)) {
                onRequestNotificationPermission?.invoke()
            }
            NotificationChannelsBottomSheet(context, allChannels) {
                onAiCuratedUpdated?.invoke()
            }.show()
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
