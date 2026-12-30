package com.naksh.liteiptv.data.epg

import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

data class ChannelEpgRecord(
    val channelId: Int,
    val currentTitle: String?,
    val currentStart: Long,
    val currentEnd: Long,
    val nextTitle: String?,
    val nextStart: Long,
    val nextEnd: Long,
    val updatedAt: Long
)

/**
 * Production-grade SQLite database helper for caching EPG (Electronic Program Guide) schedules
 * for the 114 Universal Elite channels.
 */
class EpgDatabaseHelper(context: Context) : SQLiteOpenHelper(
    context.applicationContext,
    DATABASE_NAME,
    null,
    DATABASE_VERSION
) {

    companion object {
        const val DATABASE_NAME = "vibetv_epg.db"
        const val DATABASE_VERSION = 1
        const val TABLE_NAME = "channel_epg"

        const val COLUMN_CHANNEL_ID = "channel_id"
        const val COLUMN_CURRENT_TITLE = "current_title"
        const val COLUMN_CURRENT_START = "current_start"
        const val COLUMN_CURRENT_END = "current_end"
        const val COLUMN_NEXT_TITLE = "next_title"
        const val COLUMN_NEXT_START = "next_start"
        const val COLUMN_NEXT_END = "next_end"
        const val COLUMN_UPDATED_AT = "updated_at"

        @Volatile
        private var instance: EpgDatabaseHelper? = null

        fun getInstance(context: Context): EpgDatabaseHelper {
            return instance ?: synchronized(this) {
                instance ?: EpgDatabaseHelper(context.applicationContext).also { instance = it }
            }
        }
    }

    override fun onCreate(db: SQLiteDatabase) {
        val createSql = """
            CREATE TABLE IF NOT EXISTS $TABLE_NAME (
                $COLUMN_CHANNEL_ID INTEGER PRIMARY KEY,
                $COLUMN_CURRENT_TITLE TEXT,
                $COLUMN_CURRENT_START INTEGER,
                $COLUMN_CURRENT_END INTEGER,
                $COLUMN_NEXT_TITLE TEXT,
                $COLUMN_NEXT_START INTEGER,
                $COLUMN_NEXT_END INTEGER,
                $COLUMN_UPDATED_AT INTEGER
            )
        """.trimIndent()
        db.execSQL(createSql)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        db.execSQL("DROP TABLE IF EXISTS $TABLE_NAME")
        onCreate(db)
    }

    private val writeLock = Any()

    /**
     * Atomically batch upserts EPG records inside a single SQLite transaction.
     * P0-CON-02 & P0-CON-05: Synchronized with writeLock and wraps compileStatement in use block.
     */
    fun upsertBatch(records: List<ChannelEpgRecord>) = synchronized(writeLock) {
        if (records.isEmpty()) return
        val db = writableDatabase
        db.beginTransaction()
        try {
            val sql = """
                INSERT OR REPLACE INTO $TABLE_NAME (
                    $COLUMN_CHANNEL_ID,
                    $COLUMN_CURRENT_TITLE,
                    $COLUMN_CURRENT_START,
                    $COLUMN_CURRENT_END,
                    $COLUMN_NEXT_TITLE,
                    $COLUMN_NEXT_START,
                    $COLUMN_NEXT_END,
                    $COLUMN_UPDATED_AT
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """.trimIndent()
            db.compileStatement(sql).use { stmt ->
                for (record in records) {
                    stmt.bindLong(1, record.channelId.toLong())
                    if (record.currentTitle != null) {
                        stmt.bindString(2, record.currentTitle)
                    } else {
                        stmt.bindNull(2)
                    }
                    stmt.bindLong(3, record.currentStart)
                    stmt.bindLong(4, record.currentEnd)
                    if (record.nextTitle != null) {
                        stmt.bindString(5, record.nextTitle)
                    } else {
                        stmt.bindNull(5)
                    }
                    stmt.bindLong(6, record.nextStart)
                    stmt.bindLong(7, record.nextEnd)
                    stmt.bindLong(8, record.updatedAt)
                    stmt.executeInsert()
                    stmt.clearBindings()
                }
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    /**
     * Fast O(1) indexed lookup for a single channel's cached EPG record.
     */
    fun getSchedule(channelId: Int): ChannelEpgRecord? {
        val db = readableDatabase
        val cursor = db.query(
            TABLE_NAME,
            null,
            "$COLUMN_CHANNEL_ID = ?",
            arrayOf(channelId.toString()),
            null,
            null,
            null
        )
        return cursor.use {
            if (it.moveToFirst()) {
                mapRowToRecord(it)
            } else {
                null
            }
        }
    }

    /**
     * Retrieves all cached schedules across all channels.
     */
    fun getAllSchedules(): List<ChannelEpgRecord> {
        val list = mutableListOf<ChannelEpgRecord>()
        val db = readableDatabase
        val cursor = db.query(TABLE_NAME, null, null, null, null, null, null)
        cursor.use {
            while (it.moveToNext()) {
                list.add(mapRowToRecord(it))
            }
        }
        return list
    }

    /**
     * Purges all cached EPG records.
     */
    fun clearAll() = synchronized(writeLock) {
        val db = writableDatabase
        db.delete(TABLE_NAME, null, null)
    }

    private fun mapRowToRecord(cursor: Cursor): ChannelEpgRecord {
        val channelId = cursor.getInt(cursor.getColumnIndexOrThrow(COLUMN_CHANNEL_ID))
        val currentTitle = if (cursor.isNull(cursor.getColumnIndexOrThrow(COLUMN_CURRENT_TITLE))) {
            null
        } else {
            cursor.getString(cursor.getColumnIndexOrThrow(COLUMN_CURRENT_TITLE))
        }
        val currentStart = cursor.getLong(cursor.getColumnIndexOrThrow(COLUMN_CURRENT_START))
        val currentEnd = cursor.getLong(cursor.getColumnIndexOrThrow(COLUMN_CURRENT_END))
        val nextTitle = if (cursor.isNull(cursor.getColumnIndexOrThrow(COLUMN_NEXT_TITLE))) {
            null
        } else {
            cursor.getString(cursor.getColumnIndexOrThrow(COLUMN_NEXT_TITLE))
        }
        val nextStart = cursor.getLong(cursor.getColumnIndexOrThrow(COLUMN_NEXT_START))
        val nextEnd = cursor.getLong(cursor.getColumnIndexOrThrow(COLUMN_NEXT_END))
        val updatedAt = cursor.getLong(cursor.getColumnIndexOrThrow(COLUMN_UPDATED_AT))

        return ChannelEpgRecord(
            channelId = channelId,
            currentTitle = currentTitle,
            currentStart = currentStart,
            currentEnd = currentEnd,
            nextTitle = nextTitle,
            nextStart = nextStart,
            nextEnd = nextEnd,
            updatedAt = updatedAt
        )
    }
}
