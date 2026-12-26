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

    fun shouldReduceMotion(context: Context): Boolean {
        return try {
            android.provider.Settings.Global.getFloat(
                context.contentResolver,
                android.provider.Settings.Global.ANIMATOR_DURATION_SCALE,
                1f
            ) == 0f
        } catch (_: Exception) {
            false
        }
    }

    /** Strips internal model IDs like "(gemini-3.5-flash-lite)" for calm user-facing status lines. */
    fun cleanAiStatusCopy(raw: String): String {
        return raw.replace(Regex("\\s*\\(gemini-[^)]+\\)", RegexOption.IGNORE_CASE), "").trim()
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

    /** Resolves a semantic ?attr/vibe* color attribute from the given themed Context. */
    fun resolveColor(context: Context, @androidx.annotation.AttrRes attrRes: Int): Int {
        val tv = TypedValue()
        context.theme.resolveAttribute(attrRes, tv, true)
        return if (tv.resourceId != 0) ContextCompat.getColor(context, tv.resourceId) else tv.data
    }

    /** Resolves user's effective concrete theme: "light", "dark" (Obsidian), or "amoled" (#000000). */
    fun resolveThemeMode(context: Context): String {
        return when (com.naksh.liteiptv.data.NetworkConfig.getThemeMode(context)) {
            "light" -> "light"
            "dark" -> "dark"
            "amoled" -> "amoled"
            else -> {
                val sysNight = (context.applicationContext.resources.configuration.uiMode and
                    Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
                if (sysNight) "dark" else "light"
            }
        }
    }

    fun isDarkTheme(context: Context): Boolean = resolveThemeMode(context) != "light"

    fun sheetThemeRes(context: Context, mode: String = resolveThemeMode(context)): Int {
        return when (mode) {
            "amoled" -> R.style.Theme_VibeTv_Mobile_BottomSheet_Amoled
            "dark" -> R.style.Theme_VibeTv_Mobile_BottomSheet_Dark
            else -> R.style.Theme_VibeTv_Mobile_BottomSheet_Light
        }
    }

    /**
     * Wraps an Activity Context with the exact target theme ("light" | "dark" | "amoled") so all
     * inflated XMLs, semantic attrs, drawables, and RecyclerView adapters resolve cleanly without leaks.
     * Note: Always pass the raw Activity context to Dialog constructors for the window token;
     * use this context solely for LayoutInflater / view inflation.
     */
    fun themedOverlayContext(base: Context, mode: String = resolveThemeMode(base)): Context {
        val isDark = mode != "light"
        val cfg = Configuration(base.resources.configuration)
        cfg.uiMode = (cfg.uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or
            if (isDark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
        val styleRes = sheetThemeRes(base, mode)
        return android.view.ContextThemeWrapper(base, styleRes).apply {
            applyOverrideConfiguration(cfg)
        }
    }

    fun darkOverlayContext(base: Context): Context = themedOverlayContext(base, "dark")

    /**
     * Creates a sleek modal BottomSheetDialog using the user's active theme (Light / Dark / AMOLED).
     */
    fun createSheet(context: Context, forceDark: Boolean = false): BottomSheetDialog {
        val mode = if (forceDark) "dark" else resolveThemeMode(context)
        val styleRes = sheetThemeRes(context, mode)
        val dialog = BottomSheetDialog(context, styleRes)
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
        val isNight = isDarkTheme(ctx)
        val isAmoled = resolveThemeMode(ctx) == "amoled"

        dialog.window?.let { win ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && realBlur) {
                try {
                    win.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                    val lp = win.attributes
                    lp.blurBehindRadius = dp(ctx, 26)
                    win.attributes = lp
                    win.setBackgroundBlurRadius(dp(ctx, 22))
                    win.setDimAmount(if (isAmoled) 0.76f else if (isNight) 0.62f else 0.28f)
                } catch (_: Exception) {}
            } else {
                win.setDimAmount(if (isAmoled) 0.80f else if (isNight) 0.72f else 0.36f)
            }
            win.navigationBarColor = resolveColor(ctx, R.attr.vibeSheetBg)
            androidx.core.view.WindowInsetsControllerCompat(win, win.decorView).apply {
                isAppearanceLightStatusBars = !isNight
                isAppearanceLightNavigationBars = !isNight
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
            behavior.maxWidth = dp(ctx, 680)
            (sheet.layoutParams as? androidx.coordinatorlayout.widget.CoordinatorLayout.LayoutParams)?.let { lp ->
                lp.gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                sheet.layoutParams = lp
            } ?: (sheet.layoutParams as? FrameLayout.LayoutParams)?.let { lp ->
                lp.gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
                sheet.layoutParams = lp
            }
        }

        val ratio = if (land) landscapeHeightRatio else portraitHeightRatio
        if (ratio != null) {
            val cappedRatio = if (land) ratio.coerceAtMost(0.90f) else ratio
            val targetH = (ctx.resources.displayMetrics.heightPixels * cappedRatio).toInt()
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

    /**
     * Attaches smooth swipe (up / left / right) and tap-to-dismiss physics to any floating banner view.
     * Action buttons inside the banner continue receiving normal clicks.
     */
    fun attachSwipeToDismiss(
        banner: View,
        allowTapToDismiss: Boolean = true,
        onDismiss: () -> Unit
    ) {
        val ctx = banner.context
        val touchSlop = android.view.ViewConfiguration.get(ctx).scaledTouchSlop
        val dismissDx = dp(ctx, 56).toFloat()
        val dismissDy = -dp(ctx, 24).toFloat()
        var downX = 0f
        var downY = 0f
        var dragging = false

        banner.isClickable = true
        banner.setOnTouchListener { v, event ->
            when (event.actionMasked) {
                android.view.MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX
                    downY = event.rawY
                    dragging = false
                    v.animate().cancel()
                    true
                }
                android.view.MotionEvent.ACTION_MOVE -> {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    if (!dragging && (kotlin.math.abs(dx) > touchSlop || kotlin.math.abs(dy) > touchSlop)) {
                        dragging = true
                    }
                    if (dragging) {
                        // Slide freely left/right or up (resist downward drag slightly)
                        v.translationX = dx
                        v.translationY = if (dy < 0f) dy else dy * 0.25f
                        val progress = maxOf(
                            kotlin.math.abs(dx) / (v.width.coerceAtLeast(1) * 0.65f),
                            (-dy).coerceAtLeast(0f) / dp(ctx, 90).toFloat()
                        ).coerceIn(0f, 1f)
                        v.alpha = (1f - progress * 0.85f).coerceIn(0.15f, 1f)
                    }
                    true
                }
                android.view.MotionEvent.ACTION_UP, android.view.MotionEvent.ACTION_CANCEL -> {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    if (!dragging) {
                        if (allowTapToDismiss && event.actionMasked == android.view.MotionEvent.ACTION_UP) {
                            onDismiss()
                        }
                        return@setOnTouchListener true
                    }
                    val shouldDismiss = event.actionMasked == android.view.MotionEvent.ACTION_UP &&
                        (kotlin.math.abs(dx) > dismissDx || dy < dismissDy)
                    if (shouldDismiss) {
                        val targetX = if (kotlin.math.abs(dx) > dismissDx) {
                            if (dx > 0) v.width.toFloat().coerceAtLeast(dp(ctx, 280).toFloat())
                            else -v.width.toFloat().coerceAtLeast(dp(ctx, 280).toFloat())
                        } else dx
                        val targetY = if (dy < dismissDy) -dp(ctx, 64).toFloat() else v.translationY
                        v.animate()
                            .translationX(targetX)
                            .translationY(targetY)
                            .alpha(0f)
                            .setDuration(140L)
                            .withEndAction { onDismiss() }
                            .start()
                    } else {
                        v.animate()
                            .translationX(0f)
                            .translationY(0f)
                            .alpha(1f)
                            .setDuration(160L)
                            .setInterpolator(DecelerateInterpolator())
                            .start()
                    }
                    true
                }
                else -> false
            }
        }
    }

    fun showBanner(
        activity: Activity?,
        message: String,
        actionLabel: String? = null,
        durationMs: Long = if (actionLabel != null) 3500L else 1500L,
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
        durationMs: Long = if (actionLabel != null) 3500L else 1500L,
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
                old.animate().cancel()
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
                setTextColor(resolveColor(ctx, R.attr.vibeBannerText))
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
                    setTextColor(resolveColor(ctx, R.attr.vibeBannerActionText))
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
                        dismissRunnable?.let { r -> mainHandler.removeCallbacks(r) }
                        dismissBanner(row)
                        onAction()
                    }
                }
                row.addView(tvAction)
            }

            // Every in-app banner now dismisses immediately on tap OR swipe up/left/right!
            attachSwipeToDismiss(row, allowTapToDismiss = true) {
                dismissRunnable?.let { mainHandler.removeCallbacks(it) }
                removeBannerImmediate(row)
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
                .setDuration(if (shouldReduceMotion(ctx)) 0L else 170L)
                .setInterpolator(DecelerateInterpolator())
                .start()

            val hide = Runnable { rowRef.get()?.let { dismissBanner(it) } }
            dismissRunnable = hide
            mainHandler.postDelayed(hide, durationMs)
        }
    }

    private fun removeBannerImmediate(banner: View) {
        if (!banner.isAttachedToWindow) return
        banner.animate().cancel()
        banner.tag = "dismissed"
        (banner.parent as? ViewGroup)?.removeView(banner)
    }

    private fun dismissBanner(banner: View) {
        if (!banner.isAttachedToWindow || banner.tag == "dismissed") return
        banner.tag = "dismissed"
        banner.animate().cancel()
        if (shouldReduceMotion(banner.context)) {
            (banner.parent as? ViewGroup)?.removeView(banner)
            return
        }
        banner.animate()
            .alpha(0f)
            .translationY(-dp(banner.context, 14).toFloat())
            .setDuration(150L)
            .withEndAction { (banner.parent as? ViewGroup)?.removeView(banner) }
            .start()
    }
}
