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
import com.naksh.liteiptv.player.timeshift.DvrRecording

/**
 * Android 15-compliant Foreground Service for live & scheduled DVR recordings.
 * Keeps recording reliably across Back, channel zapping, and screen-off with a
 * persistent notification + 1-tap Stop action and strict endEpoch auto-stop.
 */
class DvrRecordingService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null
    private var activeScheduleId: String? = null
    private var activeTitle: String = "Live Broadcast"
    private var activeChannelName: String = "VibeTV"
    private var autoStopRunnable: Runnable? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopActiveAndSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                val channelId = intent.getIntExtra(EXTRA_CHANNEL_ID, -1)
                val overrideUrl = intent.getStringExtra(EXTRA_STREAM_URL)
                val showTitle = intent.getStringExtra(EXTRA_SHOW_TITLE)
                val retentionMode = intent.getStringExtra(EXTRA_RETENTION_MODE)
                    ?: DvrRecording.RETENTION_WATCH_LATER
                val maxDurationSec = intent.getLongExtra(EXTRA_MAX_DURATION_SEC, 7200L).coerceIn(60L, 14400L)
                activeScheduleId = intent.getStringExtra(EXTRA_SCHEDULE_ID)

                val repo = ChannelRepository(this)
                val channel = repo.loadChannels().find { it.id == channelId }
                if (channel == null) {
                    Log.w(TAG, "Cannot start DVR: unknown channel $channelId")
                    stopSelf()
                    return START_NOT_STICKY
                }

                activeChannelName = channel.name
                activeTitle = showTitle?.takeIf { it.isNotBlank() } ?: channel.name

                val notif = buildRecordingNotification(activeChannelName, activeTitle, 0L)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(
                        NOTIF_ID_RECORDING,
                        notif,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                    )
                } else {
                    startForeground(NOTIF_ID_RECORDING, notif)
                }

                acquireWakeLock(maxDurationSec * 1000L + 60_000L)

                val dvr = VibeDvrEngine.getDvrManager(this)
                dvr.onRecordingFinished = { rec ->
                    handler.post {
                        activeScheduleId?.let { ScheduledRecordStore(this).markCompleted(it, rec.id) }
                        if (rec.durationSeconds >= 4L) {
                            showSavedNotification(rec)
                        }
                        releaseWakeLock()
                        stopForeground(STOP_FOREGROUND_REMOVE)
                        stopSelf()
                    }
                }
                dvr.onRecordingError = { _, reason ->
                    handler.post {
                        activeScheduleId?.let { ScheduledRecordStore(this).markFailed(it, reason) }
                        releaseWakeLock()
                        stopForeground(STOP_FOREGROUND_REMOVE)
                        stopSelf()
                    }
                }

                dvr.startRecording(
                    channel = channel,
                    overrideStreamUrl = overrideUrl,
                    showTitle = activeTitle,
                    retentionMode = retentionMode,
                    maxDurationSeconds = maxDurationSec
                )

                // Poll elapsed duration without overwriting PlayerEngine's UI progress callback
                val ticker = object : Runnable {
                    override fun run() {
                        val active = dvr.getActiveRecording() ?: return
                        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                        mgr.notify(
                            NOTIF_ID_RECORDING,
                            buildRecordingNotification(active.channelName, active.showTitle ?: active.channelName, active.durationSeconds)
                        )
                        handler.postDelayed(this, 2000L)
                    }
                }
                handler.postDelayed(ticker, 2000L)

                autoStopRunnable?.let { handler.removeCallbacks(it) }
                val stopper = Runnable { stopActiveAndSelf() }
                autoStopRunnable = stopper
                handler.postDelayed(stopper, maxDurationSec * 1000L)
            }
        }
        return START_NOT_STICKY
    }

    override fun onTimeout(startId: Int, fgsType: Int) {
        Log.w(TAG, "Android 15 FGS dataSync timeout reached — finalizing recording gracefully")
        stopActiveAndSelf()
    }

    private fun stopActiveAndSelf() {
        autoStopRunnable?.let { handler.removeCallbacks(it) }
        val dvr = VibeDvrEngine.getDvrManager(this)
        if (dvr.isRecordingActive()) {
            dvr.stopRecording()
        } else {
            releaseWakeLock()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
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

    private fun buildRecordingNotification(channelName: String, title: String, elapsedSec: Long) =
        NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_record)
            .setContentTitle("Recording · $channelName")
            .setContentText("$title · ${formatElapsed(elapsedSec)}")
            .setOngoing(true)
            .setSilent(true)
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

    private fun showSavedNotification(rec: DvrRecording) {
        val label = rec.showTitle?.takeIf { it.isNotBlank() } ?: rec.channelName
        val retentionText = when (rec.retentionMode) {
            DvrRecording.RETENTION_PINNED -> "Pinned in Library"
            DvrRecording.RETENTION_WATCH_LATER -> "Saved for Watch Later (7d)"
            else -> "Quick save (2h auto-clean)"
        }
        val notif = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_vault)
            .setContentTitle("Saved: $label")
            .setContentText("${formatElapsed(rec.durationSeconds)} · $retentionText")
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(
                PendingIntent.getActivity(
                    this,
                    rec.id.hashCode(),
                    Intent(this, HomeActivity::class.java).apply {
                        putExtra(HomeActivity.EXTRA_OPEN_TAB, HomeActivity.TAB_LIBRARY)
                        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            )
            .build()
        val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        mgr.notify((rec.id.hashCode() and 0x7FFFFFFF).coerceAtLeast(100), notif)
    }

    override fun onDestroy() {
        autoStopRunnable?.let { handler.removeCallbacks(it) }
        releaseWakeLock()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "DvrRecordingService"
        const val CHANNEL_ID = "vibetv_dvr_recordings"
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
                if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
                    val ch = NotificationChannel(
                        CHANNEL_ID,
                        "DVR Recordings & Watch Later",
                        NotificationManager.IMPORTANCE_LOW
                    ).apply {
                        description = "Live recording status and saved Watch Later alerts."
                    }
                    mgr.createNotificationChannel(ch)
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
            val intent = Intent(context, DvrRecordingService::class.java).apply { action = ACTION_STOP }
            context.startService(intent)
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
