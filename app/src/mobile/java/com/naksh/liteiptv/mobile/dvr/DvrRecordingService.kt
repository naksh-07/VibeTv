package com.naksh.liteiptv.mobile.dvr

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.naksh.liteiptv.R
import com.naksh.liteiptv.data.ChannelRepository
import com.naksh.liteiptv.mobile.HomeActivity
import com.naksh.liteiptv.mobile.MobilePlayerActivity
import com.naksh.liteiptv.player.timeshift.DvrRecording
import java.util.concurrent.Executors

/**
 * Zero-waste Android 15 Foreground Service for live & scheduled DVR recordings.
 * - Uses native Android chronometer (ZERO 2s notify() polling wakeups!).
 * - Splits silent ongoing status channel from default-importance Saved/Failed events channel.
 * - Owns callbacks safely (clears onDestroy, prevents double-start race).
 * - Runs catalog/registry disk I/O off the Main thread.
 */
class DvrRecordingService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private var wakeLock: PowerManager.WakeLock? = null
    private var activeScheduleId: String? = null
    private var activeTitle: String = "Live Broadcast"
    private var activeChannelName: String = "VibeTV"
    private var autoStopRunnable: Runnable? = null

    private var myFinishedCb: ((DvrRecording) -> Unit)? = null
    private var myErrorCb: ((DvrRecording, String) -> Unit)? = null
    @Volatile
    private var isStoppingForReplacement = false
    @Volatile
    private var startGeneration = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                startGeneration++
                stopActiveAndSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val myGen = ++startGeneration
                val channelId = intent.getIntExtra(EXTRA_CHANNEL_ID, -1)
                val overrideUrl = intent.getStringExtra(EXTRA_STREAM_URL)
                val showTitle = intent.getStringExtra(EXTRA_SHOW_TITLE)
                val retentionMode = intent.getStringExtra(EXTRA_RETENTION_MODE)
                    ?: DvrRecording.RETENTION_WATCH_LATER
                val maxDurationSec = intent.getLongExtra(EXTRA_MAX_DURATION_SEC, 7200L).coerceIn(60L, 14400L)
                val newScheduleId = intent.getStringExtra(EXTRA_SCHEDULE_ID)

                // Promote to foreground immediately (Android 8+/15 requirement)
                activeTitle = showTitle?.takeIf { it.isNotBlank() } ?: "Preparing..."
                val initialNotif = buildRecordingNotification("VibeTV", activeTitle, System.currentTimeMillis())
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIF_ID_RECORDING,
                        initialNotif,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                    )
                } else {
                    startForeground(NOTIF_ID_RECORDING, initialNotif)
                }

                autoStopRunnable?.let { handler.removeCallbacks(it) }
                ioExecutor.execute {
                    if (myGen != startGeneration) return@execute
                    val channel = ChannelRepository(applicationContext).loadChannels().find { it.id == channelId }
                    if (myGen != startGeneration) return@execute
                    if (channel == null) {
                        Log.w(TAG, "Cannot start DVR: unknown channel $channelId")
                        handler.post { stopForegroundAndSelf() }
                        return@execute
                    }

                    val dvr = VibeDvrEngine.getDvrManager(applicationContext)
                    // Stop any prior recording BEFORE wiring callbacks for the new one (prevents race kill!)
                    if (dvr.isRecordingActive()) {
                        isStoppingForReplacement = true
                        val prevSched = activeScheduleId
                        val prevRec = dvr.stopRecording()
                        if (prevSched != null && prevRec != null) {
                            ScheduledRecordStore(applicationContext).markCompleted(prevSched, prevRec.id)
                        }
                        if (prevRec != null && prevRec.durationSeconds >= 4L) {
                            showSavedNotification(prevRec)
                        }
                        isStoppingForReplacement = false
                    }

                    activeScheduleId = newScheduleId
                    activeChannelName = channel.name
                    activeTitle = showTitle?.takeIf { it.isNotBlank() } ?: channel.name
                    val startedAtMs = System.currentTimeMillis()

                    val finCb: (DvrRecording) -> Unit = { rec ->
                        if (!isStoppingForReplacement) {
                            handler.post {
                                activeScheduleId?.let { ScheduledRecordStore(applicationContext).markCompleted(it, rec.id) }
                                activeScheduleId = null
                                if (rec.durationSeconds >= 4L) {
                                    showSavedNotification(rec)
                                }
                                stopForegroundAndSelf()
                            }
                        }
                    }
                    val errCb: (DvrRecording, String) -> Unit = { rec, reason ->
                        if (!isStoppingForReplacement) {
                            handler.post {
                                activeScheduleId?.let { ScheduledRecordStore(applicationContext).markFailed(it, reason) }
                                activeScheduleId = null
                                showFailedNotification(rec.showTitle ?: rec.channelName, reason)
                                stopForegroundAndSelf()
                            }
                        }
                    }
                    myFinishedCb = finCb
                    myErrorCb = errCb
                    dvr.onRecordingFinished = finCb
                    dvr.onRecordingError = errCb

                    acquireWakeLock(maxDurationSec * 1000L + 60_000L)
                    dvr.startRecording(
                        channel = channel,
                        overrideStreamUrl = overrideUrl,
                        showTitle = activeTitle,
                        retentionMode = retentionMode,
                        maxDurationSeconds = maxDurationSec
                    )

                    handler.post {
                        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                        mgr.notify(
                            NOTIF_ID_RECORDING,
                            buildRecordingNotification(activeChannelName, activeTitle, startedAtMs)
                        )
                        val stopper = Runnable { stopActiveAndSelf() }
                        autoStopRunnable = stopper
                        handler.postDelayed(stopper, maxDurationSec * 1000L)
                    }
                }
            }
            else -> {
                // Satisfy startForegroundService() contract on null/unknown actions before stopping
                val fallbackNotif = buildRecordingNotification("VibeTV", "Stopping...", System.currentTimeMillis())
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(NOTIF_ID_RECORDING, fallbackNotif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
                } else {
                    startForeground(NOTIF_ID_RECORDING, fallbackNotif)
                }
                stopForegroundAndSelf()
            }
        }
        return START_NOT_STICKY
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        Log.w(TAG, "Android 15 FGS dataSync timeout reached — finalizing recording gracefully")
        showFailedNotification(activeTitle, "Recording stopped at Android time limit; saved progress kept.")
        // Guarantee stopSelf() runs well inside Android 15's short onTimeout grace period
        handler.postDelayed({ stopForegroundAndSelf() }, 2_000L)
        stopActiveAndSelf()
    }

    private fun stopActiveAndSelf() {
        autoStopRunnable?.let { handler.removeCallbacks(it) }
        val dvr = VibeDvrEngine.getDvrManager(this)
        if (dvr.isRecordingActive()) {
            val cbStillAttached = dvr.onRecordingFinished === myFinishedCb && myFinishedCb != null
            ioExecutor.execute {
                dvr.stopRecording()
                if (!cbStillAttached) {
                    handler.post { stopForegroundAndSelf() }
                }
            }
        } else {
            stopForegroundAndSelf()
        }
    }

    private fun stopForegroundAndSelf() {
        autoStopRunnable?.let { handler.removeCallbacks(it) }
        releaseWakeLock()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun acquireWakeLock(timeoutMs: Long) {
        releaseWakeLock()
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VibeTV:DvrRecording").apply {
            setReferenceCounted(false)
            acquire(timeoutMs.coerceAtMost(4L * 3600L * 1000L))
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {}
        wakeLock = null
    }

    private fun buildRecordingNotification(channelName: String, title: String, startedAtMs: Long) =
        NotificationCompat.Builder(this, CHANNEL_ID_ONGOING)
            .setSmallIcon(R.drawable.ic_stat_vibetv)
            .setColor(ContextCompat.getColor(this, R.color.accent_live))
            .setContentTitle("Recording · $channelName")
            .setContentText(title)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setUsesChronometer(true)
            .setShowWhen(true)
            .setWhen(startedAtMs)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(
                PendingIntent.getActivity(
                    this,
                    NOTIF_ID_RECORDING,
                    Intent(this, HomeActivity::class.java).apply {
                        putExtra(HomeActivity.EXTRA_OPEN_TAB, HomeActivity.TAB_LIBRARY)
                        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            )
            .addAction(
                R.drawable.ic_stop,
                "Stop & Save",
                PendingIntent.getService(
                    this,
                    NOTIF_ID_STOP_ACTION,
                    Intent(this, DvrRecordingService::class.java).apply { action = ACTION_STOP },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            )
            .build()

    private fun canPostNotifications(): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.POST_NOTIFICATIONS) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
    }

    private fun showSavedNotification(rec: DvrRecording) {
        if (!canPostNotifications()) return
        val label = rec.showTitle?.takeIf { it.isNotBlank() } ?: rec.channelName
        val retentionText = when (rec.retentionMode) {
            DvrRecording.RETENTION_PINNED -> "Pinned in Library"
            DvrRecording.RETENTION_WATCH_LATER -> "Saved for Watch Later (7d)"
            else -> "Quick save (2h auto-clean)"
        }
        val playIntent = Intent(this, MobilePlayerActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MobilePlayerActivity.EXTRA_CHANNEL_ID, rec.channelId.toIntOrNull() ?: 0)
            putExtra(MobilePlayerActivity.EXTRA_PLAY_RECORDING_ID, rec.id)
        }
        val libIntent = Intent(this, HomeActivity::class.java).apply {
            putExtra(HomeActivity.EXTRA_OPEN_TAB, HomeActivity.TAB_LIBRARY)
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val nId = (rec.id.hashCode() and 0x7FFFFFFF).coerceAtLeast(100)
        val notif = NotificationCompat.Builder(this, CHANNEL_ID_EVENTS)
            .setSmallIcon(R.drawable.ic_stat_vibetv)
            .setColor(ContextCompat.getColor(this, R.color.accent_green))
            .setContentTitle("Saved: $label")
            .setContentText("${formatElapsed(rec.durationSeconds)} · $retentionText")
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(
                PendingIntent.getActivity(this, nId, playIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            )
            .addAction(
                R.drawable.ic_play_arrow,
                "Watch Now",
                PendingIntent.getActivity(this, nId + 1, playIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            )
            .addAction(
                R.drawable.ic_vault,
                "Library",
                PendingIntent.getActivity(this, nId + 2, libIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            )
            .build()
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        mgr.notify(nId, notif)
    }

    private fun showFailedNotification(label: String, reason: String) {
        if (!canPostNotifications()) return
        val libIntent = Intent(this, HomeActivity::class.java).apply {
            putExtra(HomeActivity.EXTRA_OPEN_TAB, HomeActivity.TAB_LIBRARY)
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val nId = ((label.hashCode() and 0x3FFFFFFF) + 9200)
        val notif = NotificationCompat.Builder(this, CHANNEL_ID_EVENTS)
            .setSmallIcon(R.drawable.ic_stat_vibetv)
            .setColor(ContextCompat.getColor(this, R.color.accent_live))
            .setContentTitle("Recording paused: $label")
            .setContentText(reason)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(
                PendingIntent.getActivity(this, nId, libIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            )
            .build()
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        mgr.notify(nId, notif)
    }

    override fun onDestroy() {
        autoStopRunnable?.let { handler.removeCallbacks(it) }
        val dvr = VibeDvrEngine.getDvrManager(this)
        if (dvr.onRecordingFinished === myFinishedCb) dvr.onRecordingFinished = null
        if (dvr.onRecordingError === myErrorCb) dvr.onRecordingError = null
        myFinishedCb = null
        myErrorCb = null
        releaseWakeLock()
        ioExecutor.shutdownNow()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "DvrRecordingService"
        const val CHANNEL_ID = "vibetv_dvr_recordings" // legacy alias
        const val CHANNEL_ID_ONGOING = "vibetv_dvr_ongoing"
        const val CHANNEL_ID_EVENTS = "vibetv_dvr_events"
        private const val NOTIF_ID_RECORDING = 9101
        private const val NOTIF_ID_STOP_ACTION = 9102

        const val ACTION_START = "com.naksh.liteiptv.dvr.START"
        const val ACTION_STOP = "com.naksh.liteiptv.dvr.STOP"

        const val EXTRA_CHANNEL_ID = "extra_dvr_channel_id"
        const val EXTRA_STREAM_URL = "extra_dvr_stream_url"
        const val EXTRA_SHOW_TITLE = "extra_dvr_show_title"
        const val EXTRA_RETENTION_MODE = "extra_dvr_retention_mode"
        const val EXTRA_MAX_DURATION_SEC = "extra_dvr_max_duration_sec"
        const val EXTRA_SCHEDULE_ID = "extra_dvr_schedule_id"

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                try { mgr.deleteNotificationChannel(CHANNEL_ID) } catch (_: Exception) {}
                if (mgr.getNotificationChannel(CHANNEL_ID_ONGOING) == null) {
                    mgr.createNotificationChannel(
                        NotificationChannel(
                            CHANNEL_ID_ONGOING,
                            "Active Recording Status",
                            NotificationManager.IMPORTANCE_LOW
                        ).apply {
                            description = "Silent ongoing indicator with Stop & Save while recording."
                        }
                    )
                }
                if (mgr.getNotificationChannel(CHANNEL_ID_EVENTS) == null) {
                    mgr.createNotificationChannel(
                        NotificationChannel(
                            CHANNEL_ID_EVENTS,
                            "Saved & Failed Recordings",
                            NotificationManager.IMPORTANCE_DEFAULT
                        ).apply {
                            description = "Alerts when a Watch Later recording finishes or needs attention."
                        }
                    )
                }
            }
        }

        fun start(
            context: Context,
            channelId: Int,
            overrideStreamUrl: String?,
            showTitle: String?,
            retentionMode: String = DvrRecording.RETENTION_WATCH_LATER,
            maxDurationSec: Long = 7200L,
            scheduleId: String? = null
        ) {
            ensureChannel(context)
            val intent = Intent(context, DvrRecordingService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_CHANNEL_ID, channelId)
                putExtra(EXTRA_STREAM_URL, overrideStreamUrl)
                putExtra(EXTRA_SHOW_TITLE, showTitle)
                putExtra(EXTRA_RETENTION_MODE, retentionMode)
                putExtra(EXTRA_MAX_DURATION_SEC, maxDurationSec)
                putExtra(EXTRA_SCHEDULE_ID, scheduleId)
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            val dvr = VibeDvrEngine.getDvrManager(context)
            if (!dvr.isRecordingActive()) return
            try {
                val intent = Intent(context, DvrRecordingService::class.java).apply { action = ACTION_STOP }
                context.startService(intent)
            } catch (e: Exception) {
                Log.w(TAG, "Background stopService fallback: ${e.message}")
                dvr.stopRecording()
            }
        }

        fun formatElapsed(sec: Long): String {
            val s = sec.coerceAtLeast(0L)
            val h = s / 3600L
            val m = (s % 3600L) / 60L
            val r = s % 60L
            return if (h > 0) String.format("%d:%02d:%02d", h, m, r) else String.format("%02d:%02d", m, r)
        }
    }
}
