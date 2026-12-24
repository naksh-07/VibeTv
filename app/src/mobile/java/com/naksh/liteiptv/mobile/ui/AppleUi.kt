package com.naksh.liteiptv.mobile.ui

import android.app.Activity
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.RenderEffect
import android.graphics.Shader
import android.graphics.Typeface
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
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
 * Shared Apple Liquid Glass & HIG helpers for VibeTV Mobile:
 * - True Android 12+ hardware blur-behind (FLAG_BLUR_BEHIND + RenderEffect) with crisp API 26-30 fallback
 * - Specular frosted glass pills & floating GlassBanner (WeakReference-safe, zero leaks)
 * - Landscape-aware BottomSheet sizing (maxWidth=640dp, expanded, full cutout/IME insets)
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

    fun isLandscape(context: Context): Boolean {
        return context.resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
    }

    fun supportsRealBlur(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
        return try {
            val wm = context.getSystemService(Context.WINDOW_SERVICE) as? WindowManager
            wm?.isCrossWindowBlurEnabled == true
        } catch (_: Exception) {
            false
        }
    }

    /**
     * Applies or clears GPU RenderEffect blur on a target view (e.g., TextureView video surface behind modal sheets).
     */
    fun setViewBlur(view: View?, radiusPx: Float) {
        if (view == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        try {
            if (radiusPx > 0.5f) {
                view.setRenderEffect(RenderEffect.createBlurEffect(radiusPx, radiusPx, Shader.TileMode.CLAMP))
            } else {
                view.setRenderEffect(null)
            }
        } catch (_: Exception) {}
    }

    fun hapticTap(view: View?) {
        view?.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
    }

    fun hapticConfirm(view: View?) {
        val flag = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            HapticFeedbackConstants.CONFIRM
        } else {
            HapticFeedbackConstants.VIRTUAL_KEY
        }
        view?.performHapticFeedback(flag)
    }

    /**
     * Creates a sleek modal BottomSheetDialog with frosted glass blur-behind (API 31+),
     * expanded state, and landscape max-width constraint.
     */
    fun createSheet(context: Context): BottomSheetDialog {
        val dialog = BottomSheetDialog(context, R.style.Theme_VibeTv_Mobile_BottomSheet)
        dialog.setOnShowListener { d ->
            (d as? BottomSheetDialog)?.let { configureSheet(it, null) }
        }
        return dialog
    }

    /**
     * Configures any BottomSheetDialog for Apple-grade frosted blur-behind, full expansion,
     * landscape height ratio, and centered maxWidth (640dp) on wide/landscape displays.
     */
    fun configureSheet(
        dialog: BottomSheetDialog,
        sheetContentRoot: View? = null,
        portraitHeightRatio: Float? = null,
        landscapeHeightRatio: Float? = 0.95f
    ) {
        val ctx = dialog.context
        val realBlur = supportsRealBlur(ctx)

        dialog.window?.let { win ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && realBlur) {
                try {
                    win.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                    val lp = win.attributes
                    lp.blurBehindRadius = dp(ctx, 26)
                    win.attributes = lp
                    win.setBackgroundBlurRadius(dp(ctx, 22))
                    win.setDimAmount(0.45f)
                } catch (_: Exception) {}
            } else {
                win.setDimAmount(0.62f)
            }
        }

        if (sheetContentRoot != null && realBlur) {
            sheetContentRoot.setBackgroundResource(R.drawable.bg_bottom_sheet_blur)
        }

        val sheet = dialog.findViewById<View>(com.google.android.material.R.id.design_bottom_sheet) ?: return
        sheet.setBackgroundColor(Color.TRANSPARENT)
        val behavior = BottomSheetBehavior.from(sheet)
        val land = isLandscape(ctx)

        if (ctx.resources.configuration.screenWidthDp >= 600 || land) {
            behavior.maxWidth = dp(ctx, 640)
        }

        val ratio = if (land) landscapeHeightRatio else portraitHeightRatio
        if (ratio != null) {
            val targetH = (ctx.resources.displayMetrics.heightPixels * ratio).toInt()
            sheet.layoutParams.height = targetH
            behavior.peekHeight = targetH
        } else {
            sheet.layoutParams.height = ViewGroup.LayoutParams.WRAP_CONTENT
        }

        behavior.skipCollapsed = true
        behavior.state = BottomSheetBehavior.STATE_EXPANDED
        behavior.isDraggable = true
        sheet.requestLayout()
    }

    /**
     * Applies Android 15 system bar, display cutout (left/right in landscape!), and IME bottom insets cleanly.
     */
    fun applySheetInsets(rootView: View, baseBottomDp: Int = 20) {
        val baseBottomPx = dp(rootView.context, baseBottomDp)
        val baseLeft = rootView.paddingLeft
        val baseTop = rootView.paddingTop
        val baseRight = rootView.paddingRight
        ViewCompat.setOnApplyWindowInsetsListener(rootView) { v, insets ->
            val sys = insets.getInsets(
                WindowInsetsCompat.Type.navigationBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            v.setPadding(baseLeft + sys.left, baseTop, baseRight + sys.right, baseBottomPx + sys.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(rootView)
    }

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
            if (!root.isAttachedToWindow) return@post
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
                val side = if (isLandscape(ctx)) dp(ctx, 48) else dp(ctx, 16)
                marginStart = side
                marginEnd = side
                topMargin = navTop + dp(ctx, 10)
            }

            root.addView(row, lp)
            val rowRef = WeakReference<View>(row)
            activeBannerRef = rowRef
            row.animate()
                .alpha(1f)
                .translationY(0f)
                .setDuration(200L)
                .setInterpolator(DecelerateInterpolator())
                .start()

            val hide = Runnable { rowRef.get()?.let { dismissBanner(it) } }
            dismissRunnable = hide
            mainHandler.postDelayed(hide, durationMs)
        }
    }

    private fun dismissBanner(banner: View) {
        if (!banner.isAttachedToWindow) return
        banner.animate()
            .alpha(0f)
            .translationY(-dp(banner.context, 12).toFloat())
            .setDuration(180L)
            .withEndAction { (banner.parent as? ViewGroup)?.removeView(banner) }
            .start()
    }
}
