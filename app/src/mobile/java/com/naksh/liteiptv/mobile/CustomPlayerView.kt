package com.naksh.liteiptv.mobile

import android.app.Activity
import android.content.Context
import android.media.AudioManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.AttributeSet
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.WindowManager
import androidx.media3.ui.PlayerView
import kotlin.math.abs

class CustomPlayerView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : PlayerView(context, attrs, defStyleAttr), GestureDetector.OnGestureListener, GestureDetector.OnDoubleTapListener {

    enum class GestureMode {
        NONE, BRIGHTNESS, VOLUME, HORIZONTAL_SWIPE
    }

    var gestureOverlay: GestureOverlayView? = null
    var onToggleHud: (() -> Unit)? = null
    var onToggleAspectRatio: (() -> Unit)? = null
    var onChannelZap: ((delta: Int) -> Unit)? = null
    var onLockedTap: (() -> Unit)? = null
    var isTouchLocked: Boolean = false

    private var videoScale = 1.0f

    private val scaleGestureDetector = ScaleGestureDetector(
        context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScale(detector: ScaleGestureDetector): Boolean {
                if (isTouchLocked) return false
                videoScale = (videoScale * detector.scaleFactor).coerceIn(1.0f, 2.5f)
                applyVideoScale(videoScale)
                gestureOverlay?.showZoom(videoScale)
                return true
            }
        }
    )

    private val gestureDetector = GestureDetector(context, this).apply {
        setOnDoubleTapListener(this@CustomPlayerView)
    }

    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)

    private val ignoreBorderPx = dpToPx(24)
    private var currentGestureMode = GestureMode.NONE

    private var initialBrightness = 0.5f
    private var initialVolume = 0

    private val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vibratorManager = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
        vibratorManager?.defaultVibrator
    } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
    }

    init {
        clipChildren = false
        clipToPadding = false
    }

    fun resetZoom() {
        videoScale = 1.0f
        applyVideoScale(1.0f)
    }

    private fun applyVideoScale(scale: Float) {
        // Scale Media3's exo_content_frame (NOT inner videoSurfaceView inside a clipped 16:9 box!)
        // so pinch-zoom expands smoothly edge-to-edge across pillarbox bars on 20:9 displays.
        val contentFrame = findViewById<android.view.View>(androidx.media3.ui.R.id.exo_content_frame)
        val target = contentFrame ?: videoSurfaceView ?: return
        clipChildren = false
        clipToPadding = false
        (target.parent as? android.view.ViewGroup)?.let { p ->
            p.clipChildren = false
            p.clipToPadding = false
        }
        if (target === contentFrame) {
            videoSurfaceView?.let { surf ->
                surf.scaleX = 1.0f
                surf.scaleY = 1.0f
            }
        }
        target.scaleX = scale
        target.scaleY = scale
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!isTouchLocked) {
            scaleGestureDetector.onTouchEvent(event)
            if (scaleGestureDetector.isInProgress) {
                currentGestureMode = GestureMode.NONE
                return true
            }
        }

        if (gestureDetector.onTouchEvent(event)) {
            return true
        }

        if (event.action == MotionEvent.ACTION_UP || event.action == MotionEvent.ACTION_CANCEL) {
            currentGestureMode = GestureMode.NONE
        }

        return super.onTouchEvent(event)
    }

    override fun onDown(e: MotionEvent): Boolean {
        currentGestureMode = GestureMode.NONE

        // Record initial state
        val activity = context as? Activity
        val lp = activity?.window?.attributes
        initialBrightness = if (lp != null && lp.screenBrightness >= 0f) {
            lp.screenBrightness
        } else {
            0.5f
        }

        initialVolume = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
        return true
    }

    override fun onScroll(
        e1: MotionEvent?,
        e2: MotionEvent,
        distanceX: Float,
        distanceY: Float
    ): Boolean {
        if (isTouchLocked || scaleGestureDetector.isInProgress || e1 == null) return false

        val width = width.toFloat()
        val height = height.toFloat()

        // Ignore gestures that start within edge-guard border (24dp)
        if (e1.x < ignoreBorderPx || e1.x > width - ignoreBorderPx) {
            return false
        }

        val totalDeltaX = e2.x - e1.x
        val totalDeltaY = e2.y - e1.y

        if (currentGestureMode == GestureMode.NONE) {
            if (abs(totalDeltaY) > abs(totalDeltaX) && abs(totalDeltaY) > dpToPx(12)) {
                currentGestureMode = if (e1.x < width / 2f) {
                    GestureMode.BRIGHTNESS
                } else {
                    GestureMode.VOLUME
                }
            } else if (abs(totalDeltaX) > abs(totalDeltaY) && abs(totalDeltaX) > dpToPx(24)) {
                currentGestureMode = GestureMode.HORIZONTAL_SWIPE
            }
        }

        when (currentGestureMode) {
            GestureMode.BRIGHTNESS -> {
                if (height <= 0) return false
                val activity = context as? Activity ?: return false
                val percentDelta = -totalDeltaY / height
                val newBrightness = (initialBrightness + percentDelta).coerceIn(0.01f, 1.0f)

                val lp = activity.window.attributes
                lp.screenBrightness = newBrightness
                activity.window.attributes = lp

                val percent = (newBrightness * 100).toInt()
                gestureOverlay?.showBrightness(percent)
                return true
            }

            GestureMode.VOLUME -> {
                if (height <= 0 || maxVolume <= 0) return false
                val percentDelta = -totalDeltaY / height
                val volumeDelta = (percentDelta * maxVolume).toInt()
                val newVolume = (initialVolume + volumeDelta).coerceIn(0, maxVolume)

                audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, newVolume, 0)
                val percent = ((newVolume.toFloat() / maxVolume) * 100).toInt()
                gestureOverlay?.showVolume(percent)
                return true
            }

            GestureMode.HORIZONTAL_SWIPE -> {
                // Handled in onFling to avoid triggering multiple times during a single scroll
                return true
            }

            else -> return false
        }
    }

    override fun onFling(
        e1: MotionEvent?,
        e2: MotionEvent,
        velocityX: Float,
        velocityY: Float
    ): Boolean {
        if (isTouchLocked || e1 == null) return false

        // P0-UX-02: Do not intercept flings originating from screen edges (Android 15 Predictive Back zones)
        val edgeGuardPx = dpToPx(40)
        if (e1.x < edgeGuardPx || e1.x > width - edgeGuardPx) {
            return false
        }

        val deltaX = e2.x - e1.x

        if (abs(deltaX) > dpToPx(56) && abs(velocityX) > 450) {
            vibrateTick()
            if (deltaX < 0) {
                // Fling left -> Next channel
                onChannelZap?.invoke(1)
            } else {
                // Fling right -> Previous channel
                onChannelZap?.invoke(-1)
            }
            return true
        }
        return false
    }

    override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
        if (isTouchLocked) {
            onLockedTap?.invoke()
        } else {
            onToggleHud?.invoke()
        }
        return true
    }

    override fun onSingleTapUp(e: MotionEvent): Boolean = false

    override fun onDoubleTap(e: MotionEvent): Boolean {
        if (isTouchLocked) return false
        vibrateTick()
        onToggleAspectRatio?.invoke()
        return true
    }

    override fun onDoubleTapEvent(e: MotionEvent): Boolean = false
    override fun onShowPress(e: MotionEvent) {}
    override fun onLongPress(e: MotionEvent) {}

    private fun vibrateTick() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                vibrator?.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(20L)
            }
        } catch (_: Exception) {}
    }

    private fun dpToPx(dp: Int): Float {
        return dp * resources.displayMetrics.density
    }
}
