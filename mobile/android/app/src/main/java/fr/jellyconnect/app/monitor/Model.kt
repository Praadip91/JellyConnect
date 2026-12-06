package fr.jellyconnect.app.monitor

/**
 * Modèle du moteur de surveillance. Kotlin pur (aucune dépendance Android)
 * pour que la machine à états soit testable sur la JVM.
 */

/** Événements émis par la machine à états (un seul par changement d'état). */
enum class EventType(val code: String) {
  START("start"),
  PAUSE("pause"),
  RESUME("resume"),
  FINISH("finish"),
  STOP("stop"),
  /** Clôture après un trou de surveillance : on ne sait pas comment la lecture s'est terminée. */
  UNKNOWN("unknown");

  companion object {
    fun fromCode(code: String): EventType? = entries.firstOrNull { it.code == code }
  }
}

enum class PlayStatus(val code: String) {
  PLAYING("playing"),
  PAUSED("paused"),
  FINISHED("finished"),
  STOPPED("stopped"),
  UNKNOWN("unknown");

  val isOpen: Boolean get() = this == PLAYING || this == PAUSED

  companion object {
    fun fromCode(code: String): PlayStatus? = entries.firstOrNull { it.code == code }
  }
}

enum class CloseReason(val code: String) {
  /** La session ne lit plus rien. */
  ENDED("ended"),
  /** Un autre média a démarré sur la même clé (épisode suivant…). */
  CHAINED("chained"),
  /** La session a disparu de Jellyfin (délai de grâce écoulé). */
  DISAPPEARED("disappeared"),
  /** Lecture terminée pendant un trou de surveillance. */
  GAP("gap");

  companion object {
    fun fromCode(code: String?): CloseReason? = entries.firstOrNull { it.code == code }
  }
}

/** Média lu (les champs absents chez Jellyfin restent null : aucune donnée inventée). */
data class ItemInfo(
  val itemId: String,
  val itemType: String,
  val title: String,
  val seriesName: String?,
  /** « S1:E3 » pour un épisode. */
  val episodeCode: String?,
  val year: Int?,
  /** Élément dont on affiche l'affiche (la série pour un épisode). */
  val posterItemId: String,
  val posterTag: String?,
  val runtimeMs: Long?,
)

/** Session Jellyfin observée (une ligne de /Sessions ou d'un message WebSocket « Sessions »). */
data class SessionSnapshot(
  val sessionId: String,
  val userId: String,
  val userName: String,
  val deviceId: String,
  val deviceName: String,
  val client: String,
  val item: ItemInfo?,
  val positionMs: Long?,
  val isPaused: Boolean,
  val playMethod: String?,
) {
  /** Clé d'une lecture : (utilisateur, appareil). */
  val key: String get() = "$userId|$deviceId"
}

/** Lecture suivie (état immuable ; la machine à états en produit des copies). */
data class Play(
  val uid: String,
  val userId: String,
  val userName: String,
  val deviceId: String,
  val deviceName: String,
  val client: String,
  val item: ItemInfo,
  val startedAt: Long,
  /** false : lecture déjà en cours quand la surveillance a démarré (heure de début estimée). */
  val startObserved: Boolean,
  val isPaused: Boolean,
  val lastPositionMs: Long?,
  val maxPositionMs: Long?,
  val lastSeenAt: Long,
  val playMethod: String?,
  /** Numéro du dernier événement émis pour cette lecture. */
  val seq: Int,
  val status: PlayStatus,
  val endedAt: Long? = null,
  val closeReason: CloseReason? = null,
  // État transitoire (anti-rebond), non persisté.
  val pendingPaused: Boolean? = null,
  val pendingSince: Long = 0,
  val emptySince: Long? = null,
  val missingSince: Long? = null,
) {
  val key: String get() = "$userId|$deviceId"

  /** % du point le plus loin atteint, ou null si la durée est inconnue. */
  val maxPercent: Int?
    get() = percentOf(maxPositionMs, item.runtimeMs)

  val lastPercent: Int?
    get() = percentOf(lastPositionMs, item.runtimeMs)
}

/** Début à partir de cette position : Jellyfin reprend une lecture interrompue (« reprise », pas « début »). */
const val RESUMED_START_MIN_MS = 60_000L

data class TrackerEvent(
  val type: EventType,
  /** État de la lecture juste après l'événement. */
  val play: Play,
  /** Heure réelle de l'événement (première observation du changement). */
  val at: Long,
  /** false : événement enregistré au journal sans notification (trou de surveillance…). */
  val notify: Boolean,
  val seq: Int,
) {
  /** Début d'une lecture reprise là où elle avait été arrêtée (position de départ ≥ [RESUMED_START_MIN_MS]). */
  val isResumedStart: Boolean
    get() = type == EventType.START && (play.lastPositionMs ?: 0) >= RESUMED_START_MIN_MS
}

fun percentOf(positionMs: Long?, runtimeMs: Long?): Int? {
  if (positionMs == null || runtimeMs == null || runtimeMs <= 0) return null
  return ((positionMs.coerceAtLeast(0) * 100.0) / runtimeMs).let { Math.round(it).toInt() }.coerceIn(0, 100)
}

fun formatEpisodeCode(season: Int?, episode: Int?): String? {
  if (season == null && episode == null) return null
  val s = season?.let { "S$it" } ?: ""
  val e = episode?.let { "E$it" } ?: ""
  return if (s.isNotEmpty() && e.isNotEmpty()) "$s:$e" else s + e
}
