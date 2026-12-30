package com.naksh.liteiptv.mobile

import android.content.Context
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.util.AttributeSet
import android.view.Gravity
import android.view.View
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.naksh.liteiptv.R

class GestureOverlayView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : FrameLayout(context, attrs, defStyleAttr) {

    private val hideHandler = Handler(Looper.getMainLooper())

    // Vertical Progress (Brightness or Volume)
    private val indicatorContainer: LinearLayout
    private val ivIndicatorIcon: ImageView
    private val pbIndicator: ProgressBar
    private val tvIndicatorPercent: TextView

    // Horizontal Channel Zap Toast Pill
    private val channelPillContainer: LinearLayout
    private val tvChannelPill: TextView

    init {
        // Build Vertical Indicator
        indicatorContainer = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = ContextCompat.getDrawable(context, R.drawable.bg_glass_pill)
            setPadding(dp(16), dp(16), dp(16), dp(16))
            visibility = View.GONE
        }

        ivIndicatorIcon = ImageView(context).apply {
            layoutParams = LinearLayout.LayoutParams(dp(28), dp(28))
            setColorFilter(Color.WHITE)
        }
        indicatorContainer.addView(ivIndicatorIcon)

        pbIndicator = ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal).apply {
            layoutParams = LinearLayout.LayoutParams(dp(84), dp(5)).apply {
                topMargin = dp(12)
                bottomMargin = dp(8)
            }
            max = 100
            progressDrawable = ContextCompat.getDrawable(context, R.drawable.progress_bar_hud_white)
        }
        indicatorContainer.addView(pbIndicator)

        tvIndicatorPercent = TextView(context).apply {
            setTextColor(Color.WHITE)
            textSize = 12f
            gravity = Gravity.CENTER
        }
        indicatorContainer.addView(tvIndicatorPercent)

        val indicatorParams = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.CENTER
        }
        addView(indicatorContainer, indicatorParams)

        // Build compact top-anchored Zap / Zoom Feedback Pill (keeps center video/faces 100% clear!)
        channelPillContainer = LinearLayout(context).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER
            background = ContextCompat.getDrawable(context, R.drawable.bg_glass_pill)
            setPadding(dp(16), dp(7), dp(16), dp(7))
            visibility = View.GONE
        }

        tvChannelPill = TextView(context).apply {
            setTextColor(Color.WHITE)
            textSize = 13f
            fontFeatureSettings = "tnum"
            typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
            gravity = Gravity.CENTER
        }
        channelPillContainer.addView(tvChannelPill)

        val pillParams = LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            topMargin = dp(28)
        }
        addView(channelPillContainer, pillParams)
    }

    fun showBrightness(percent: Int) {
        hideHandler.removeCallbacksAndMessages(null)
        channelPillContainer.visibility = View.GONE

        ivIndicatorIcon.setImageDrawable(ContextCompat.getDrawable(context, R.drawable.ic_brightness))
        pbIndicator.progress = percent.coerceIn(0, 100)
        tvIndicatorPercent.text = "Brightness $percent%"
        indicatorContainer.animate().cancel()
        indicatorContainer.alpha = 1f
        indicatorContainer.visibility = View.VISIBLE

        scheduleHide()
    }

    fun showVolume(percent: Int) {
        hideHandler.removeCallbacksAndMessages(null)
        channelPillContainer.visibility = View.GONE

        ivIndicatorIcon.setImageDrawable(ContextCompat.getDrawable(context, R.drawable.ic_volume))
        pbIndicator.progress = percent.coerceIn(0, 100)
        tvIndicatorPercent.text = "Volume $percent%"
        indicatorContainer.animate().cancel()
        indicatorContainer.alpha = 1f
        indicatorContainer.visibility = View.VISIBLE

        scheduleHide()
    }

    fun showChannelZap(channelNumber: Int, channelName: String) {
        hideHandler.removeCallbacksAndMessages(null)
        indicatorContainer.visibility = View.GONE

        tvChannelPill.text = "#$channelNumber · $channelName"
        channelPillContainer.animate().cancel()
        channelPillContainer.alpha = 1f
        channelPillContainer.visibility = View.VISIBLE

        scheduleHide(1200L)
    }

    fun showZoom(scaleFactor: Float) {
        hideHandler.removeCallbacksAndMessages(null)
        indicatorContainer.visibility = View.GONE

        tvChannelPill.text = String.format(java.util.Locale.US, "Zoom %.1fx", scaleFactor)
        channelPillContainer.animate().cancel()
        channelPillContainer.alpha = 1f
        channelPillContainer.visibility = View.VISIBLE

        scheduleHide(900L)
    }

    private fun scheduleHide(delayMs: Long = 800L) {
        hideHandler.postDelayed({
            if (indicatorContainer.visibility == View.VISIBLE) {
                indicatorContainer.animate().alpha(0f).setDuration(180L)
                    .withEndAction { indicatorContainer.visibility = View.GONE; indicatorContainer.alpha = 1f }.start()
            }
            if (channelPillContainer.visibility == View.VISIBLE) {
                channelPillContainer.animate().alpha(0f).setDuration(180L)
                    .withEndAction { channelPillContainer.visibility = View.GONE; channelPillContainer.alpha = 1f }.start()
            }
        }, delayMs)
    }

    override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
        super.onLayout(changed, left, top, right, bottom)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q && width > 0 && height > 0) {
            // Protect edge brightness/volume swipe zones from conflicting with system Back gesture
            // (Android caps vertical exclusion to 200dp per edge).
            val edgeW = dp(32).coerceAtMost(width / 5)
            val maxH = dp(200).coerceAtMost(height)
            val topY = (height - maxH) / 2
            androidx.core.view.ViewCompat.setSystemGestureExclusionRects(
                this,
                listOf(
                    android.graphics.Rect(0, topY, edgeW, topY + maxH),
                    android.graphics.Rect(width - edgeW, topY, width, topY + maxH)
                )
            )
        }
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        hideHandler.removeCallbacksAndMessages(null)
    }

    private fun dp(dpValue: Int): Int {
        return (dpValue * resources.displayMetrics.density).toInt()
    }
}
