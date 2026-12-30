package com.naksh.liteiptv.mobile.dvr

import com.naksh.liteiptv.player.timeshift.DvrManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.util.concurrent.ConcurrentHashMap

/**
 * App-scoped single committer for deferred DVR deletes (Undo grace expired on teardown).
 * Avoids ad-hoc uncancelled CoroutineScope(Dispatchers.IO) leaks and duplicate delete races.
 */
object DvrDeleteCommitter {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val inFlight = ConcurrentHashMap.newKeySet<String>()

    fun commitAll(dvrManager: DvrManager, recordingIds: Collection<String>) {
        if (recordingIds.isEmpty()) return
        val toRun = recordingIds.filter { inFlight.add(it) }
        if (toRun.isEmpty()) return
        scope.launch {
            try {
                toRun.forEach { id ->
                    runCatching { dvrManager.deleteRecording(id) }
                }
            } finally {
                inFlight.removeAll(toRun.toSet())
            }
        }
    }
}
