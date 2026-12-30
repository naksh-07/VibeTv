package com.naksh.liteiptv.service

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.content.Intent
import android.util.Log
import android.view.KeyEvent
import android.view.accessibility.AccessibilityEvent

/**
 * Android TV Remote Key Interceptor Service.
 *
 * Dedicated handling for Realme / Android TV remotes:
 * 1. Netflix Button -> Launches / brings VibeTV to front.
 * 2. YouTube Button -> Launches SmartTube (org.smarttube.stable).
 * 3. Prime Video Button -> Untouched (as requested).
 */
class TvRemoteKeyService : AccessibilityService() {

    companion object {
        private const val TAG = "TvRemoteKeyService"

        fun launchSmartTube(context: Context) {
            val pm = context.packageManager
            val intent = pm.getLaunchIntentForPackage("org.smarttube.stable")
                ?: pm.getLaunchIntentForPackage("com.teamsmart.videomanager.tv")
                ?: pm.getLaunchIntentForPackage("com.liskovsoft.videomanager")
                ?: pm.getLaunchIntentForPackage("com.google.android.youtube.tv")
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(intent)
            } else {
                Log.w(TAG, "SmartTube is not installed on this device.")
            }
        }

        fun launchVibeTv(context: Context) {
            val pm = context.packageManager
            val intent = pm.getLaunchIntentForPackage("com.naksh.liteiptv")
            if (intent != null) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
                context.startActivity(intent)
            }
        }
    }

    override fun onKeyEvent(event: KeyEvent): Boolean {
        if (event.action != KeyEvent.ACTION_DOWN) return false
        val keyCode = event.keyCode
        Log.d(TAG, "Captured remote key: $keyCode")

        when (keyCode) {
            // Netflix Keycodes: BUTTON_3 (190), VIDEO_APP_1 (289), FEATURED_APP_1 (293), PROG_RED (183)
            KeyEvent.KEYCODE_BUTTON_3, 289, 293, KeyEvent.KEYCODE_PROG_RED -> {
                Log.i(TAG, "Netflix button pressed -> Launching VibeTV")
                launchVibeTv(this)
                return true
            }

            // YouTube Keycodes: BUTTON_4 (191), VIDEO_APP_2 (290), FEATURED_APP_2 (294), 218, EXPLORER (64)
            KeyEvent.KEYCODE_BUTTON_4, 290, 294, 218, KeyEvent.KEYCODE_EXPLORER -> {
                Log.i(TAG, "YouTube button pressed -> Launching SmartTube")
                launchSmartTube(this)
                return true
            }
        }

        return super.onKeyEvent(event)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Passive service - only intercepts key events
    }

    override fun onInterrupt() {
        Log.d(TAG, "TvRemoteKeyService interrupted")
    }
}
