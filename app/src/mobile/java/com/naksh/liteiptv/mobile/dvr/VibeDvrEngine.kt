package com.naksh.liteiptv.mobile.dvr

import android.content.Context
import com.naksh.liteiptv.data.NetworkConfig
import com.naksh.liteiptv.player.crypto.StreamCipherEngine
import com.naksh.liteiptv.player.timeshift.DvrManager

/**
 * Process-wide DVR singleton so recordings survive MobilePlayerActivity exit,
 * channel zapping, and screen lock.
 */
object VibeDvrEngine {
    @Volatile
    private var cipherInstance: StreamCipherEngine? = null

    @Volatile
    private var dvrInstance: DvrManager? = null

    fun getCipher(context: Context): StreamCipherEngine {
        return cipherInstance ?: synchronized(this) {
            cipherInstance ?: StreamCipherEngine(context.applicationContext).also {
                cipherInstance = it
            }
        }
    }

    fun getDvrManager(context: Context): DvrManager {
        val appCtx = context.applicationContext
        val mgr = dvrInstance ?: synchronized(this) {
            dvrInstance ?: DvrManager(appCtx, getCipher(appCtx)).also { created ->
                created.onRecordingsRemoved = { removedIds ->
                    removedIds.forEach { DvrBookmarkStore.removeBookmarksForRecording(appCtx, it) }
                }
                created.onRegistrySynced = { activeIds ->
                    DvrBookmarkStore.pruneOrphanBookmarks(appCtx, activeIds)
                }
                // Prune any bookmarks orphaned during an earlier app session before listener attachment
                DvrBookmarkStore.pruneOrphanBookmarks(appCtx, created.getAllRecordings().map { it.id }.toSet())
                dvrInstance = created
            }
        }
        mgr.storageBudgetBytes = NetworkConfig.getDvrStorageBudgetMb(appCtx).toLong() * 1024L * 1024L
        return mgr
    }
}
