package fr.jellyconnect.app.monitor

import java.util.UUID

/**
 * Machine à états des lectures (conception §4.1).
 *
 * - Clé d'une lecture : (UserId, DeviceId) ; une lecture = un ItemId sur cette clé.
 * - Un événement n'est émis que lors d'un changement d'état confirmé : aucun doublon.
 * - Une pause n'est pas un arrêt ; un arrêt n'est une fin que si la dernière position
 *   atteint le seuil MaxResumePct de Jellyfin.
 * - Les changements sont confirmés après un délai d'anti-rebond (pause/reprise, fin de session),
 *   une session disparue n'est clôturée qu'après un délai de grâce.
 * - Après un trou de surveillance de plus de [STALE_MS], les lectures disparues sont
 *   clôturées sans notification (aucune rafale de vieilles notifications).
 *
 * Classe non thread-safe : le service l'utilise depuis un seul fil.
 */
class PlaybackTracker(
  initial: Collection<Play> = emptyList(),
  private val uidGenerator: () -> String = { UUID.randomUUID().toString() },
) {
  companion object {
    /** Pause ou reprise confirmée si elle dure au moins ce délai. */
    const val PAUSE_DEBOUNCE_MS = 3_000L
    /** Session sans média : clôture confirmée après ce délai (laisse le temps d'enchaîner un épisode). */
    const val CLOSE_DEBOUNCE_MS = 8_000L
    /** Session disparue de Jellyfin : délai de grâce avant clôture. */
    const val MISSING_GRACE_MS = 60_000L
    /** Au-delà, un événement est trop ancien pour être notifié. */
    const val STALE_MS = 10 * 60_000L
    /** Première observation du service : une lecture déjà avancée n'est pas notifiée comme « commencée ». */
    const val INITIAL_START_MAX_POSITION_MS = 5 * 60_000L
    const val DEFAULT_MAX_RESUME_PCT = 90
  }

  private val plays = LinkedHashMap<String, Play>()
  private var firstObservation = true

  init {
    for (p in initial) {
      if (p.status.isOpen) plays[p.key] = p.copy(pendingPaused = null, emptySince = null, missingSince = null)
    }
  }

  val activePlays: List<Play> get() = plays.values.toList()

  /** Un changement attend sa confirmation (pause/reprise, fin de session, session disparue). */
  val hasPendingConfirmation: Boolean
    get() = plays.values.any { it.pendingPaused != null || it.emptySince != null || it.missingSince != null }

  /**
   * Intègre une observation complète des sessions Jellyfin (réponse réussie uniquement :
   * en cas d'erreur réseau, ne pas appeler cette méthode).
   */
  fun observe(snapshots: List<SessionSnapshot>, now: Long, maxResumePct: Int = DEFAULT_MAX_RESUME_PCT): List<TrackerEvent> {
    val events = ArrayList<TrackerEvent>()

    // Une seule session par clé ; on privilégie celle qui lit quelque chose.
    val byKey = LinkedHashMap<String, SessionSnapshot>()
    for (s in snapshots) {
      val existing = byKey[s.key]
      if (existing == null || (existing.item == null && s.item != null)) byKey[s.key] = s
    }

    // Lectures restaurées dont la clé a disparu pendant un long trou : clôture immédiate.
    for ((key, play) in plays.entries.toList()) {
      if (key !in byKey && now - play.lastSeenAt > STALE_MS) {
        events += close(play, CloseReason.GAP, play.lastSeenAt, now, maxResumePct)
      }
    }

    for ((key, snap) in byKey) {
      var play = plays[key]
      val item = snap.item

      if (item == null) {
        if (play != null) {
          plays[key] = play.copy(
            emptySince = play.emptySince ?: now,
            missingSince = null,
          )
        }
        continue
      }

      if (play != null && play.item.itemId != item.itemId) {
        events += close(play, CloseReason.CHAINED, now, now, maxResumePct)
        play = null
      }

      if (play == null) {
        val position = snap.positionMs
        val observed = !(firstObservation && position != null && position > INITIAL_START_MAX_POSITION_MS)
        val started = Play(
          uid = uidGenerator(),
          userId = snap.userId,
          userName = snap.userName,
          deviceId = snap.deviceId,
          deviceName = snap.deviceName,
          client = snap.client,
          item = item,
          startedAt = if (observed) now else now - (position ?: 0),
          startObserved = observed,
          isPaused = snap.isPaused,
          lastPositionMs = position,
          maxPositionMs = position,
          lastSeenAt = now,
          playMethod = snap.playMethod,
          seq = 1,
          status = if (snap.isPaused) PlayStatus.PAUSED else PlayStatus.PLAYING,
        )
        plays[key] = started
        events += TrackerEvent(EventType.START, started, now, notify = observed, seq = 1)
        continue
      }

      // Même média : mise à jour de la position et de l'état.
      val position = snap.positionMs ?: play.lastPositionMs
      val maxPos = listOfNotNull(play.maxPositionMs, snap.positionMs).maxOrNull()
      var updated = play.copy(
        userName = snap.userName,
        deviceName = snap.deviceName,
        client = snap.client,
        item = item.copy(runtimeMs = item.runtimeMs ?: play.item.runtimeMs),
        lastPositionMs = position,
        maxPositionMs = maxPos,
        lastSeenAt = now,
        playMethod = snap.playMethod ?: play.playMethod,
        emptySince = null,
        missingSince = null,
      )
      updated = if (snap.isPaused == updated.isPaused) {
        updated.copy(pendingPaused = null)
      } else if (updated.pendingPaused != snap.isPaused) {
        updated.copy(pendingPaused = snap.isPaused, pendingSince = now)
      } else {
        updated
      }
      plays[key] = updated
    }

    // Lectures dont la session a disparu : début du délai de grâce.
    for ((key, play) in plays.entries.toList()) {
      if (key !in byKey && play.missingSince == null) {
        plays[key] = play.copy(missingSince = now)
      }
    }

    firstObservation = false
    events += evaluate(now, maxResumePct)
    return events
  }

  /** Confirme les changements en attente (anti-rebond, délais de grâce). Appelée à chaque tic. */
  fun evaluate(now: Long, maxResumePct: Int = DEFAULT_MAX_RESUME_PCT): List<TrackerEvent> {
    val events = ArrayList<TrackerEvent>()
    for ((key, current) in plays.entries.toList()) {
      var play = current
      val pending = play.pendingPaused
      if (pending != null && now - play.pendingSince >= PAUSE_DEBOUNCE_MS) {
        val seq = play.seq + 1
        play = play.copy(
          isPaused = pending,
          status = if (pending) PlayStatus.PAUSED else PlayStatus.PLAYING,
          pendingPaused = null,
          seq = seq,
        )
        plays[key] = play
        val at = current.pendingSince
        events += TrackerEvent(
          if (pending) EventType.PAUSE else EventType.RESUME,
          play,
          at,
          notify = now - at <= STALE_MS,
          seq = seq,
        )
      }
      val emptySince = play.emptySince
      val missingSince = play.missingSince
      if (emptySince != null && now - emptySince >= CLOSE_DEBOUNCE_MS) {
        events += close(play, CloseReason.ENDED, emptySince, now, maxResumePct)
      } else if (missingSince != null && now - missingSince >= MISSING_GRACE_MS) {
        events += close(play, CloseReason.DISAPPEARED, play.lastSeenAt, now, maxResumePct)
      }
    }
    return events
  }

  private fun close(play: Play, reason: CloseReason, endedAt: Long, now: Long, maxResumePct: Int): TrackerEvent {
    plays.remove(play.key)
    val runtime = play.item.runtimeMs
    val last = play.lastPositionMs
    val finished = runtime != null && runtime > 0 && last != null && last * 100 >= runtime * maxResumePct
    val stale = now - play.lastSeenAt > STALE_MS
    val type = when {
      finished -> EventType.FINISH
      reason == CloseReason.GAP || stale -> EventType.UNKNOWN
      else -> EventType.STOP
    }
    val seq = play.seq + 1
    val closed = play.copy(
      status = when (type) {
        EventType.FINISH -> PlayStatus.FINISHED
        EventType.UNKNOWN -> PlayStatus.UNKNOWN
        else -> PlayStatus.STOPPED
      },
      endedAt = endedAt,
      closeReason = if (stale && reason != CloseReason.CHAINED) CloseReason.GAP else reason,
      pendingPaused = null,
      emptySince = null,
      missingSince = null,
      seq = seq,
    )
    return TrackerEvent(type, closed, endedAt, notify = !stale && now - endedAt <= STALE_MS, seq = seq)
  }
}

/** Requalifie un arrêt en fin quand Jellyfin a marqué le média « vu » juste après. */
fun TrackerEvent.asFinished(): TrackerEvent =
  copy(type = EventType.FINISH, play = play.copy(status = PlayStatus.FINISHED))
