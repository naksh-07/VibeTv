package com.naksh.liteiptv.mobile.audio

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import com.naksh.liteiptv.R
import com.naksh.liteiptv.mobile.MobilePlayerActivity

/**
 * Lightweight Audio-Only background playback notification (zero heavy ForegroundService bloat).
 * Allows Play/Pause & Stop directly from the shade/lockscreen when screen is off.
 */
object AudioOnlyNotifier {
    const val CHANNEL_ID = "vibetv_audio_only"
    const val NOTIF_ID = 4401
    const val ACTION_TOGGLE_PLAY = "com.naksh.liteiptv.ACTION_AUDIO_TOGGLE"
    const val ACTION_STOP = "com.naksh.liteiptv.ACTION_AUDIO_STOP"

    @Volatile
    var onActionCallback: ((String) -> Unit)? = null

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
                mgr.createNotificationChannel(
                    NotificationChannel(
                        CHANNEL_ID,
                        "Audio-Only Playback",
                        NotificationManager.IMPORTANCE_LOW
                    ).apply {
                        description = "Controls when listening to live TV with video off"
                        setShowBadge(false)
                    }
                )
            }
        }
    }

    fun buildNotification(context: Context, title: String, subtitle: String, isPlaying: Boolean) = run {
        ensureChannel(context)
        val openIntent = Intent(context, MobilePlayerActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPi = PendingIntent.getActivity(
            context, 10, openIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val togglePi = PendingIntent.getBroadcast(
            context, 11,
            Intent(context, AudioOnlyActionReceiver::class.java).apply { action = ACTION_TOGGLE_PLAY },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val stopPi = PendingIntent.getBroadcast(
            context, 12,
            Intent(context, AudioOnlyActionReceiver::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_audio_track)
            .setContentTitle(title)
            .setContentText("Audio Only · $subtitle")
            .setContentIntent(openPi)
            .setOngoing(isPlaying)
            .setSilent(true)
            .addAction(
                if (isPlaying) R.drawable.ic_pause else R.drawable.ic_play_arrow,
                if (isPlaying) "Pause" else "Play",
                togglePi
            )
            .addAction(R.drawable.ic_close, "Stop", stopPi)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    fun show(context: Context, title: String, subtitle: String, isPlaying: Boolean) {
        AudioOnlyPlaybackService.startOrUpdate(context, title, subtitle, isPlaying)
    }

    fun cancel(context: Context) {
        AudioOnlyPlaybackService.stop(context)
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        runCatching { mgr.cancel(NOTIF_ID) }
    }
}

class AudioOnlyActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val act = intent.action ?: return
        AudioOnlyNotifier.onActionCallback?.invoke(act)
    }
}
