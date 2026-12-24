package com.naksh.liteiptv.mobile.ui

import android.app.Activity
import android.content.Context
import android.graphics.Color
import android.graphics.Typeface
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.android.material.bottomsheet.BottomSheetBehavior
import com.google.android.material.bottomsheet.BottomSheetDialog
import com.naksh.liteiptv.R
import java.lang.ref.WeakReference

/**
 * Shared Apple HIG UI helpers for VibeTV Mobile:
 * - Translucent floating GlassBanner (replaces raw system Toasts)
 * - Consistent BottomSheetDialog builder (transparent rounded theme + expanded state + insets)
 * - Subtle haptics
 */
object AppleUi {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var activeBannerRef: WeakReference<View>? = null
    private var dismissRunnable: Runnable? = null

    fun dp(context: Context, value: Int): Int {
        return TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            context.resources.displayMetrics
        ).toInt()
    }

    fun hapticTap(view: View?) {
        view?.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
    }

    fun hapticConfirm(view: View?) {
        val flag = if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            HapticFeedbackConstants.CONFIRM
        } else {
            HapticFeedbackConstants.VIRTUAL_KEY
        }
        view?.performHapticFeedback(flag)
    }

    /**
     * Creates a sleek modal BottomSheetDialog with transparent rounded backdrop,
     * proper dim scrim, status-bar visibility, and full expansion in landscape/portrait.
     */
    fun createSheet(context: Context): BottomSheetDialog {
        val dialog = BottomSheetDialog(context, R.style.Theme_VibeTv_Mobile_BottomSheet)
        dialog.setOnShowListener { d ->
            val sheet = (d as? BottomSheetDialog)
                ?.findViewById<View>(com.google.android.material.R.id.design_bottom_sheet)
            if (sheet != null) {
                sheet.setBackgroundColor(Color.TRANSPARENT)
                val behavior = BottomSheetBehavior.from(sheet)
                behavior.skipCollapsed = true
                behavior.state = BottomSheetBehavior.STATE_EXPANDED
                behavior.isDraggable = true
            }
        }
        return dialog
    }

    /**
     * Applies Android 15 navigation bar & IME bottom insets cleanly onto a BottomSheet root.
     */
    fun applySheetInsets(rootView: View, baseBottomDp: Int = 20) {
        val baseBottomPx = dp(rootView.context, baseBottomDp)
        val baseLeft = rootView.paddingLeft
        val baseTop = rootView.paddingTop
        val baseRight = rootView.paddingRight
        ViewCompat.setOnApplyWindowInsetsListener(rootView) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.navigationBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(baseLeft, baseTop, baseRight, baseBottomPx + bars.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(rootView)
    }

    /**
     * Shows an iOS-style floating glass capsule banner inside the Activity window (or dialog).
     * Automatically replaces any prior banner and supports an optional action (e.g. "Undo", "Vault").
     */
    fun showBanner(
        activity: Activity?,
        message: String,
        actionLabel: String? = null,
        durationMs: Long = 2400L,
        onAction: (() -> Unit)? = null
    ) {
        if (activity == null || activity.isFinishing || activity.isDestroyed) return
        val root = activity.findViewById<ViewGroup>(android.R.id.content) ?: return
        showBannerInRoot(root, message, actionLabel, durationMs, onAction)
    }

    fun showBannerInDialog(
        dialog: BottomSheetDialog?,
        message: String,
        actionLabel: String? = null,
        durationMs: Long = 2400L,
        onAction: (() -> Unit)? = null
    ) {
        val root = dialog?.window?.decorView as? ViewGroup ?: return
        showBannerInRoot(root, message, actionLabel, durationMs, onAction)
    }

    private fun showBannerInRoot(
        root: ViewGroup,
        message: String,
        actionLabel: String?,
        durationMs: Long,
        onAction: (() -> Unit)?
    ) {
        mainHandler.post {
            dismissRunnable?.let { mainHandler.removeCallbacks(it) }
            activeBannerRef?.get()?.let { old ->
                (old.parent as? ViewGroup)?.removeView(old)
            }

            val ctx = root.context
            val row = LinearLayout(ctx).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                background = ContextCompat.getDrawable(ctx, R.drawable.bg_glass_banner)
                elevation = dp(ctx, 12).toFloat()
                setPadding(dp(ctx, 16), dp(ctx, 11), dp(ctx, if (actionLabel != null) 10 else 16), dp(ctx, 11))
                alpha = 0f
                translationY = -dp(ctx, 16).toFloat()
            }

            val tvMsg = TextView(ctx).apply {
                text = message
                setTextColor(Color.WHITE)
                textSize = 13f
                typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                maxLines = 2
                ellipsize = android.text.TextUtils.TruncateAt.END
                layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
            }
            row.addView(tvMsg)

            if (!actionLabel.isNullOrBlank() && onAction != null) {
                val tvAction = TextView(ctx).apply {
                    text = actionLabel
                    setTextColor(Color.BLACK)
                    textSize = 12f
                    typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
                    background = ContextCompat.getDrawable(ctx, R.drawable.bg_btn_primary)
                    setPadding(dp(ctx, 12), dp(ctx, 6), dp(ctx, 12), dp(ctx, 6))
                    layoutParams = LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    ).apply { marginStart = dp(ctx, 12) }
                    setOnClickListener {
                        hapticTap(it)
                        dismissBanner(row)
                        onAction()
                    }
                }
                row.addView(tvAction)
            }

            val navTop = ViewCompat.getRootWindowInsets(root)
                ?.getInsets(WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.displayCutout())
                ?.top ?: dp(ctx, 12)

            val lp = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.CENTER_HORIZONTAL
            ).apply {
                marginStart = dp(ctx, 16)
                marginEnd = dp(ctx, 16)
                topMargin = navTop + dp(ctx, 10)
            }

            root.addView(row, lp)
            activeBannerRef = WeakReference(row)
            row.animate()
                .alpha(1f)
                .translationY(0f)
                .setDuration(200L)
                .setInterpolator(DecelerateInterpolator())
                .start()

            val hide = Runnable { dismissBanner(row) }
            dismissRunnable = hide
            mainHandler.postDelayed(hide, durationMs)
        }
    }

    private fun dismissBanner(banner: View) {
        banner.animate()
            .alpha(0f)
            .translationY(-dp(banner.context, 12).toFloat())
            .setDuration(180L)
            .withEndAction { (banner.parent as? ViewGroup)?.removeView(banner) }
            .start()
    }
}
