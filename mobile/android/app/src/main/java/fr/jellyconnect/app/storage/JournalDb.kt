package fr.jellyconnect.app.storage

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import fr.jellyconnect.app.monitor.CloseReason
import fr.jellyconnect.app.monitor.EventType
import fr.jellyconnect.app.monitor.ItemInfo
import fr.jellyconnect.app.monitor.Play
import fr.jellyconnect.app.monitor.PlayStatus
import fr.jellyconnect.app.monitor.TrackerEvent

/**
 * Journal local des lectures (conception §4.1, §5).
 * - playbacks : une ligne par lecture (début exact, point le plus loin, état final) ;
 * - events : chronologie ; contrainte unique (lecture, numéro d'événement) contre les doublons ;
 * - service_log (version 2) : incidents du service (démarrage, réseau, reconnexion), pour les tests réels.
 */
class JournalDb private constructor(context: Context) :
  SQLiteOpenHelper(context.applicationContext, "jellyconnect-journal.db", null, 2) {

  companion object {
    @Volatile private var instance: JournalDb? = null

    /** Nombre d'incidents conservés. */
    private const val SERVICE_LOG_MAX = 300

    fun get(context: Context): JournalDb =
      instance ?: synchronized(this) { instance ?: JournalDb(context).also { instance = it } }
  }

  override fun onConfigure(db: SQLiteDatabase) {
    db.enableWriteAheadLogging()
  }

  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE playbacks (
        uid TEXT PRIMARY KEY NOT NULL,
        server_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        device_id TEXT NOT NULL,
        device_name TEXT NOT NULL,
        client TEXT NOT NULL,
        item_id TEXT NOT NULL,
        item_type TEXT NOT NULL,
        title TEXT NOT NULL,
        series_name TEXT,
        episode_code TEXT,
        year INTEGER,
        poster_item_id TEXT NOT NULL,
        poster_tag TEXT,
        runtime_ms INTEGER,
        started_at INTEGER NOT NULL,
        start_observed INTEGER NOT NULL,
        ended_at INTEGER,
        is_paused INTEGER NOT NULL,
        last_position_ms INTEGER,
        max_position_ms INTEGER,
        last_seen_at INTEGER NOT NULL,
        play_method TEXT,
        status TEXT NOT NULL,
        close_reason TEXT,
        seq INTEGER NOT NULL
      )
      """.trimIndent(),
    )
    db.execSQL("CREATE INDEX idx_playbacks_started ON playbacks(started_at DESC)")
    db.execSQL("CREATE INDEX idx_playbacks_status ON playbacks(status)")
    db.execSQL("CREATE INDEX idx_playbacks_user ON playbacks(user_id, started_at DESC)")
    db.execSQL(
      """
      CREATE TABLE events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        playback_uid TEXT NOT NULL REFERENCES playbacks(uid),
        seq INTEGER NOT NULL,
        type TEXT NOT NULL,
        at INTEGER NOT NULL,
        position_ms INTEGER,
        notified INTEGER NOT NULL DEFAULT 0,
        UNIQUE(playback_uid, seq)
      )
      """.trimIndent(),
    )
    db.execSQL("CREATE INDEX idx_events_at ON events(at DESC)")
    createServiceLog(db)
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
    // Version 2 : ajout du journal des incidents (les tables existantes ne changent pas).
    if (oldVersion < 2) createServiceLog(db)
  }

  private fun createServiceLog(db: SQLiteDatabase) {
    db.execSQL(
      """
      CREATE TABLE IF NOT EXISTS service_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at INTEGER NOT NULL,
        type TEXT NOT NULL,
        detail TEXT
      )
      """.trimIndent(),
    )
  }

  /** Ajoute un incident (jamais d'URL ni de jeton dans detail) et garde les plus récents. */
  fun logService(type: String, detail: String? = null, at: Long = System.currentTimeMillis()) {
    val db = writableDatabase
    db.insert("service_log", null, ContentValues().apply {
      put("at", at)
      put("type", type)
      putOrNull("detail", detail)
    })
    db.execSQL(
      "DELETE FROM service_log WHERE id <= (SELECT id FROM service_log ORDER BY id DESC LIMIT 1 OFFSET $SERVICE_LOG_MAX)",
    )
  }

  fun serviceLog(limit: Int): List<ServiceLogRow> =
    readableDatabase.rawQuery(
      "SELECT at, type, detail FROM service_log ORDER BY id DESC LIMIT " + limit.coerceIn(1, SERVICE_LOG_MAX),
      null,
    ).use { c ->
      buildList { while (c.moveToNext()) add(ServiceLogRow(c.getLong(0), c.getString(1), if (c.isNull(2)) null else c.getString(2))) }
    }

  /**
   * Enregistre un événement et l'état de la lecture dans une transaction.
   * Renvoie false si l'événement existait déjà (doublon ignoré).
   */
  fun recordEvent(serverId: String, event: TrackerEvent): Boolean {
    val db = writableDatabase
    db.beginTransaction()
    try {
      upsertPlay(db, serverId, event.play)
      val values = ContentValues().apply {
        put("playback_uid", event.play.uid)
        put("seq", event.seq)
        put("type", event.type.code)
        put("at", event.at)
        putOrNull("position_ms", event.play.lastPositionMs)
      }
      val id = db.insertWithOnConflict("events", null, values, SQLiteDatabase.CONFLICT_IGNORE)
      db.setTransactionSuccessful()
      return id != -1L
    } finally {
      db.endTransaction()
    }
  }

  fun markNotified(uid: String, seq: Int) {
    writableDatabase.execSQL("UPDATE events SET notified = 1 WHERE playback_uid = ? AND seq = ?", arrayOf<Any>(uid, seq))
  }

  /** Met à jour la position et la dernière observation des lectures en cours. */
  fun updateProgress(serverId: String, plays: Collection<Play>) {
    if (plays.isEmpty()) return
    val db = writableDatabase
    db.beginTransaction()
    try {
      for (p in plays) upsertPlay(db, serverId, p)
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  private fun upsertPlay(db: SQLiteDatabase, serverId: String, p: Play) {
    val v = ContentValues().apply {
      put("uid", p.uid)
      put("server_id", serverId)
      put("user_id", p.userId)
      put("user_name", p.userName)
      put("device_id", p.deviceId)
      put("device_name", p.deviceName)
      put("client", p.client)
      put("item_id", p.item.itemId)
      put("item_type", p.item.itemType)
      put("title", p.item.title)
      putOrNull("series_name", p.item.seriesName)
      putOrNull("episode_code", p.item.episodeCode)
      putOrNull("year", p.item.year?.toLong())
      put("poster_item_id", p.item.posterItemId)
      putOrNull("poster_tag", p.item.posterTag)
      putOrNull("runtime_ms", p.item.runtimeMs)
      put("started_at", p.startedAt)
      put("start_observed", if (p.startObserved) 1 else 0)
      putOrNull("ended_at", p.endedAt)
      put("is_paused", if (p.isPaused) 1 else 0)
      putOrNull("last_position_ms", p.lastPositionMs)
      putOrNull("max_position_ms", p.maxPositionMs)
      put("last_seen_at", p.lastSeenAt)
      putOrNull("play_method", p.playMethod)
      put("status", p.status.code)
      putOrNull("close_reason", p.closeReason?.code)
      put("seq", p.seq)
    }
    db.insertWithOnConflict("playbacks", null, v, SQLiteDatabase.CONFLICT_REPLACE)
  }

  /** Lectures non clôturées d'un serveur (reprise de l'état après redémarrage du service). */
  fun openPlays(serverId: String): List<Play> =
    readableDatabase.rawQuery(
      "SELECT * FROM playbacks WHERE server_id = ? AND status IN ('playing', 'paused')",
      arrayOf(serverId),
    ).use { c -> buildList { while (c.moveToNext()) add(readPlay(c)) } }

  fun listPlaybacks(serverId: String, limit: Int, beforeStartedAt: Long?): List<PlaybackRow> {
    val sql = StringBuilder("SELECT * FROM playbacks WHERE server_id = ?")
    val args = arrayListOf(serverId)
    if (beforeStartedAt != null) {
      sql.append(" AND started_at < ?")
      args += beforeStartedAt.toString()
    }
    sql.append(" ORDER BY started_at DESC LIMIT ").append(limit.coerceIn(1, 500))
    return readableDatabase.rawQuery(sql.toString(), args.toTypedArray()).use { c ->
      buildList { while (c.moveToNext()) add(PlaybackRow(readPlay(c), c.getString(c.getColumnIndexOrThrow("server_id")))) }
    }
  }

  /** Lectures commencées dans [from, to[ (historique d'une période), les plus récentes d'abord. */
  fun listPlaybacksBetween(serverId: String, from: Long, to: Long, limit: Int): List<PlaybackRow> =
    readableDatabase.rawQuery(
      "SELECT * FROM playbacks WHERE server_id = ? AND started_at >= ? AND started_at < ? ORDER BY started_at DESC LIMIT " +
        limit.coerceIn(1, 5000),
      arrayOf(serverId, from.toString(), to.toString()),
    ).use { c ->
      buildList { while (c.moveToNext()) add(PlaybackRow(readPlay(c), c.getString(c.getColumnIndexOrThrow("server_id")))) }
    }

  fun getPlayback(uid: String): PlaybackRow? =
    readableDatabase.rawQuery("SELECT * FROM playbacks WHERE uid = ?", arrayOf(uid)).use { c ->
      if (c.moveToFirst()) PlaybackRow(readPlay(c), c.getString(c.getColumnIndexOrThrow("server_id"))) else null
    }

  fun eventsOf(uid: String): List<EventRow> =
    readableDatabase.rawQuery(
      "SELECT seq, type, at, position_ms, notified FROM events WHERE playback_uid = ? ORDER BY seq",
      arrayOf(uid),
    ).use { c ->
      buildList {
        while (c.moveToNext()) {
          val type = EventType.fromCode(c.getString(1)) ?: continue
          add(EventRow(c.getInt(0), type, c.getLong(2), c.longOrNull(3), c.getInt(4) == 1))
        }
      }
    }

  private fun readPlay(c: Cursor): Play {
    fun s(name: String) = c.getString(c.getColumnIndexOrThrow(name))
    fun sn(name: String) = c.getColumnIndexOrThrow(name).let { if (c.isNull(it)) null else c.getString(it) }
    fun l(name: String) = c.getLong(c.getColumnIndexOrThrow(name))
    fun ln(name: String) = c.longOrNull(c.getColumnIndexOrThrow(name))
    return Play(
      uid = s("uid"),
      userId = s("user_id"),
      userName = s("user_name"),
      deviceId = s("device_id"),
      deviceName = s("device_name"),
      client = s("client"),
      item = ItemInfo(
        itemId = s("item_id"),
        itemType = s("item_type"),
        title = s("title"),
        seriesName = sn("series_name"),
        episodeCode = sn("episode_code"),
        year = ln("year")?.toInt(),
        posterItemId = s("poster_item_id"),
        posterTag = sn("poster_tag"),
        runtimeMs = ln("runtime_ms"),
      ),
      startedAt = l("started_at"),
      startObserved = l("start_observed") == 1L,
      isPaused = l("is_paused") == 1L,
      lastPositionMs = ln("last_position_ms"),
      maxPositionMs = ln("max_position_ms"),
      lastSeenAt = l("last_seen_at"),
      playMethod = sn("play_method"),
      seq = l("seq").toInt(),
      status = PlayStatus.fromCode(s("status")) ?: PlayStatus.UNKNOWN,
      endedAt = ln("ended_at"),
      closeReason = CloseReason.fromCode(sn("close_reason")),
    )
  }
}

data class PlaybackRow(val play: Play, val serverId: String)

data class ServiceLogRow(val at: Long, val type: String, val detail: String?)

data class EventRow(val seq: Int, val type: EventType, val at: Long, val positionMs: Long?, val notified: Boolean)

private fun Cursor.longOrNull(index: Int): Long? = if (isNull(index)) null else getLong(index)

private fun ContentValues.putOrNull(key: String, value: String?) {
  if (value == null) putNull(key) else put(key, value)
}

private fun ContentValues.putOrNull(key: String, value: Long?) {
  if (value == null) putNull(key) else put(key, value)
}
