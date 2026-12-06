package fr.jellyconnect.app.monitor

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PlaybackTrackerTest {
  private val min = 60_000L
  private val runtime = 100 * min // 100 min : 1 % = 1 min

  private fun item(id: String = "movie1", title: String = "Inception") =
    ItemInfo(id, "Movie", title, null, null, 2010, id, "tag", runtime)

  private fun snap(
    positionMs: Long? = 0,
    paused: Boolean = false,
    item: ItemInfo? = item(),
    user: String = "u1",
    device: String = "d1",
  ) = SessionSnapshot("s-$user-$device", user, "Daniel", device, "TV salon", "Jellyfin Web", item, positionMs, paused, "DirectPlay")

  private var counter = 0
  private fun tracker(initial: Collection<Play> = emptyList()) = PlaybackTracker(initial) { "play-${++counter}" }

  private fun PlaybackTracker.warmUp(now: Long = 0L) {
    // Première observation vide : les lectures suivantes sont « observées » dès leur début.
    observe(emptyList(), now)
  }

  @Test
  fun startIsEmittedOnceForANewItem() {
    val t = tracker().apply { warmUp() }
    val e1 = t.observe(listOf(snap(positionMs = 1_000)), 1_000)
    assertEquals(listOf(EventType.START), e1.map { it.type })
    assertTrue(e1[0].notify)
    // Observations suivantes identiques : aucun doublon.
    assertTrue(t.observe(listOf(snap(positionMs = 3_000)), 3_000).isEmpty())
    assertTrue(t.observe(listOf(snap(positionMs = 5_000)), 5_000).isEmpty())
    assertEquals(1, t.activePlays.size)
  }

  @Test
  fun pauseIsConfirmedAfterDebounceAndIsNotAStop() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 0)), 0)
    // La pause apparaît : rien tant qu'elle n'est pas confirmée.
    assertTrue(t.observe(listOf(snap(positionMs = 10_000, paused = true)), 10_000).isEmpty())
    val events = t.evaluate(10_000 + PlaybackTracker.PAUSE_DEBOUNCE_MS)
    assertEquals(listOf(EventType.PAUSE), events.map { it.type })
    assertEquals(10_000L, events[0].at) // heure réelle : première observation
    assertEquals(PlayStatus.PAUSED, t.activePlays.single().status)
    // Pause prolongée (30 min) : toujours en pause, aucune clôture, aucun doublon.
    var now = 20_000L
    while (now < 30 * min) {
      assertTrue(t.observe(listOf(snap(positionMs = 10_000, paused = true)), now).isEmpty())
      now += 10_000
    }
    assertEquals(1, t.activePlays.size)
  }

  @Test
  fun resumeAfterPause() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap()), 0)
    t.observe(listOf(snap(paused = true)), 10_000)
    t.evaluate(20_000)
    t.observe(listOf(snap(positionMs = 10_000, paused = false)), 30_000)
    val events = t.evaluate(40_000)
    assertEquals(listOf(EventType.RESUME), events.map { it.type })
    assertEquals(PlayStatus.PLAYING, t.activePlays.single().status)
  }

  @Test
  fun briefPauseShorterThanDebounceIsIgnored() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap()), 0)
    assertTrue(t.observe(listOf(snap(paused = true)), 2_000).isEmpty())
    assertTrue(t.observe(listOf(snap(paused = false)), 4_000).isEmpty())
    assertTrue(t.evaluate(60_000).isEmpty())
  }

  @Test
  fun stopBeforeThresholdIsAStop() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 0)), 0)
    t.observe(listOf(snap(positionMs = 40 * min)), 40 * min)
    // La session ne lit plus rien.
    assertTrue(t.observe(listOf(snap(item = null)), 40 * min + 2_000).isEmpty())
    val events = t.evaluate(40 * min + 2_000 + PlaybackTracker.CLOSE_DEBOUNCE_MS)
    assertEquals(listOf(EventType.STOP), events.map { it.type })
    val play = events[0].play
    assertEquals(PlayStatus.STOPPED, play.status)
    assertEquals(CloseReason.ENDED, play.closeReason)
    assertEquals(40, play.maxPercent)
    assertEquals(40 * min + 2_000, play.endedAt)
    assertTrue(t.activePlays.isEmpty())
  }

  @Test
  fun stopAfterThresholdIsAFinish() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 0)), 0)
    t.observe(listOf(snap(positionMs = 92 * min)), 92 * min)
    t.observe(listOf(snap(item = null)), 92 * min + 1_000)
    val events = t.evaluate(92 * min + 10_000, maxResumePct = 90)
    assertEquals(listOf(EventType.FINISH), events.map { it.type })
    assertEquals(PlayStatus.FINISHED, events[0].play.status)
  }

  @Test
  fun customMaxResumePctIsRespected() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 0)), 0)
    t.observe(listOf(snap(positionMs = 92 * min)), 92 * min)
    t.observe(listOf(snap(item = null)), 92 * min + 1_000)
    val events = t.evaluate(92 * min + 10_000, maxResumePct = 95)
    assertEquals(EventType.STOP, events.single().type)
  }

  @Test
  fun chainedEpisodeClosesPreviousAndStartsNext() {
    val t = tracker().apply { warmUp() }
    val ep1 = item("ep1", "Pilote")
    val ep2 = item("ep2", "Épisode 2")
    t.observe(listOf(snap(positionMs = 0, item = ep1)), 0)
    t.observe(listOf(snap(positionMs = 99 * min, item = ep1)), 99 * min)
    val events = t.observe(listOf(snap(positionMs = 0, item = ep2)), 99 * min + 5_000)
    assertEquals(listOf(EventType.FINISH, EventType.START), events.map { it.type })
    assertEquals(CloseReason.CHAINED, events[0].play.closeReason)
    assertEquals("ep2", t.activePlays.single().item.itemId)
  }

  @Test
  fun shortGapWithoutItemThenNextEpisodeIsChained() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 95 * min, item = item("ep1"))), 0)
    // Entre deux épisodes, la session est vide quelques secondes (moins que l'anti-rebond).
    assertTrue(t.observe(listOf(snap(item = null)), 2_000).isEmpty())
    val events = t.observe(listOf(snap(positionMs = 0, item = item("ep2"))), 5_000)
    assertEquals(listOf(EventType.FINISH, EventType.START), events.map { it.type })
    assertEquals(CloseReason.CHAINED, events[0].play.closeReason)
  }

  @Test
  fun disappearedSessionIsClosedAfterGracePeriod() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 30 * min)), 0)
    assertTrue(t.observe(emptyList(), 10_000).isEmpty())
    assertTrue(t.evaluate(10_000 + PlaybackTracker.MISSING_GRACE_MS - 1).isEmpty())
    // Réapparition avant la fin du délai : la lecture continue.
    assertTrue(t.observe(listOf(snap(positionMs = 31 * min)), 50_000).isEmpty())
    assertTrue(t.observe(emptyList(), 60_000).isEmpty())
    val events = t.evaluate(60_000 + PlaybackTracker.MISSING_GRACE_MS)
    assertEquals(listOf(EventType.STOP), events.map { it.type })
    assertEquals(CloseReason.DISAPPEARED, events[0].play.closeReason)
    assertEquals(50_000L, events[0].at) // dernière observation réelle
  }

  @Test
  fun restoredPlayClosedAfterLongGapWithoutNotification() {
    val restored = Play(
      uid = "old", userId = "u1", userName = "Daniel", deviceId = "d1", deviceName = "TV", client = "Web",
      item = item(), startedAt = 0, startObserved = true, isPaused = false,
      lastPositionMs = 20 * min, maxPositionMs = 20 * min, lastSeenAt = 0, playMethod = null, seq = 1,
      status = PlayStatus.PLAYING,
    )
    val t = tracker(listOf(restored))
    val events = t.observe(emptyList(), 3 * 60 * min) // 3 h plus tard (téléphone éteint)
    assertEquals(listOf(EventType.UNKNOWN), events.map { it.type })
    assertFalse(events[0].notify)
    assertEquals(PlayStatus.UNKNOWN, events[0].play.status)
    assertEquals(CloseReason.GAP, events[0].play.closeReason)
    assertEquals(2, events[0].seq)
  }

  @Test
  fun restoredPlayStillRunningContinuesWithoutNewStart() {
    val restored = Play(
      uid = "old", userId = "u1", userName = "Daniel", deviceId = "d1", deviceName = "TV", client = "Web",
      item = item(), startedAt = 0, startObserved = true, isPaused = false,
      lastPositionMs = 20 * min, maxPositionMs = 20 * min, lastSeenAt = 0, playMethod = null, seq = 3,
      status = PlayStatus.PLAYING,
    )
    val t = tracker(listOf(restored))
    assertTrue(t.observe(listOf(snap(positionMs = 21 * min)), 60_000).isEmpty())
    assertEquals("old", t.activePlays.single().uid)
  }

  @Test
  fun playAlreadyAdvancedAtServiceStartIsNotNotified() {
    val t = tracker()
    val events = t.observe(listOf(snap(positionMs = 45 * min)), 50 * min)
    assertEquals(EventType.START, events.single().type)
    assertFalse(events[0].notify)
    assertFalse(events[0].play.startObserved)
    assertEquals(5 * min, events[0].play.startedAt) // estimation : maintenant − position
  }

  @Test
  fun maxPositionKeepsHighestPointAfterRewind() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 0)), 0)
    t.observe(listOf(snap(positionMs = 70 * min)), 10_000)
    t.observe(listOf(snap(positionMs = 10 * min)), 20_000) // retour en arrière
    t.observe(listOf(snap(item = null)), 30_000)
    val play = t.evaluate(40_000).single().play
    assertEquals(70, play.maxPercent)
    assertEquals(10, play.lastPercent)
    assertEquals(PlayStatus.STOPPED, play.status)
  }

  @Test
  fun eventSequenceNumbersAreUniqueAndIncreasing() {
    val t = tracker().apply { warmUp() }
    val all = ArrayList<TrackerEvent>()
    all += t.observe(listOf(snap()), 0)
    all += t.observe(listOf(snap(paused = true)), 10_000)
    all += t.evaluate(20_000)
    all += t.observe(listOf(snap(paused = false)), 30_000)
    all += t.evaluate(40_000)
    all += t.observe(listOf(snap(item = null)), 50_000)
    all += t.evaluate(60_000)
    assertEquals(listOf(EventType.START, EventType.PAUSE, EventType.RESUME, EventType.STOP), all.map { it.type })
    assertEquals(listOf(1, 2, 3, 4), all.map { it.seq })
    assertEquals(1, all.map { it.play.uid }.toSet().size)
  }

  @Test
  fun twoUsersAreTrackedIndependently() {
    val t = tracker().apply { warmUp() }
    val events = t.observe(listOf(snap(user = "u1"), snap(user = "u2", item = item("m2"))), 0)
    assertEquals(2, events.count { it.type == EventType.START })
    t.observe(listOf(snap(user = "u1", paused = true), snap(user = "u2", item = item("m2"))), 10_000)
    val pause = t.evaluate(20_000)
    assertEquals(1, pause.size)
    assertEquals("u1", pause[0].play.userId)
  }

  @Test
  fun pausedStateAtStartIsKeptWithoutExtraEvent() {
    val t = tracker().apply { warmUp() }
    val events = t.observe(listOf(snap(paused = true)), 0)
    assertEquals(listOf(EventType.START), events.map { it.type })
    assertEquals(PlayStatus.PAUSED, t.activePlays.single().status)
    assertTrue(t.evaluate(60_000).isEmpty())
  }

  @Test
  fun unknownRuntimeIsNeverAFinish() {
    val t = tracker().apply { warmUp() }
    val live = item().copy(runtimeMs = null)
    t.observe(listOf(snap(positionMs = 0, item = live)), 0)
    t.observe(listOf(snap(item = null)), 10_000)
    assertEquals(EventType.STOP, t.evaluate(20_000).single().type)
  }

  @Test
  fun asFinishedRequalifiesAStop() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 0)), 0)
    t.observe(listOf(snap(positionMs = 85 * min)), 10_000)
    t.observe(listOf(snap(item = null)), 20_000)
    val stop = t.evaluate(30_000).single()
    val fin = stop.asFinished()
    assertEquals(EventType.FINISH, fin.type)
    assertEquals(PlayStatus.FINISHED, fin.play.status)
    assertEquals(stop.seq, fin.seq)
  }

  @Test
  fun pendingConfirmationOnlyWhileAChangeAwaitsConfirmation() {
    val t = tracker().apply { warmUp() }
    assertFalse(t.hasPendingConfirmation)
    // Lecture stable : aucun verrou de réveil nécessaire.
    t.observe(listOf(snap(positionMs = 0)), 0)
    t.observe(listOf(snap(positionMs = 10_000)), 10_000)
    assertFalse(t.hasPendingConfirmation)
    // Pause en attente de confirmation.
    t.observe(listOf(snap(positionMs = 10_000, paused = true)), 20_000)
    assertTrue(t.hasPendingConfirmation)
    t.evaluate(20_000 + PlaybackTracker.PAUSE_DEBOUNCE_MS)
    assertFalse(t.hasPendingConfirmation)
    // Session sans média : clôture en attente.
    t.observe(listOf(snap(item = null)), 30_000)
    assertTrue(t.hasPendingConfirmation)
    t.evaluate(30_000 + PlaybackTracker.CLOSE_DEBOUNCE_MS)
    assertFalse(t.hasPendingConfirmation)
    // Session disparue : délai de grâce en attente.
    t.observe(listOf(snap(positionMs = 0, item = item("movie2"))), 50_000)
    t.observe(emptyList(), 60_000)
    assertTrue(t.hasPendingConfirmation)
    t.evaluate(60_000 + PlaybackTracker.MISSING_GRACE_MS)
    assertFalse(t.hasPendingConfirmation)
  }

  @Test
  fun restartAfterStopFromSavedPositionIsAResumedStart() {
    val t = tracker().apply { warmUp() }
    t.observe(listOf(snap(positionMs = 0)), 0)
    assertFalse(t.observe(listOf(snap(positionMs = 30 * min)), 30 * min).any { it.isResumedStart })
    // Arrêt à 30 %.
    t.observe(listOf(snap(item = null)), 30 * min + 1_000)
    val stop = t.evaluate(30 * min + 1_000 + PlaybackTracker.CLOSE_DEBOUNCE_MS)
    assertEquals(listOf(EventType.STOP), stop.map { it.type })
    // Reprise deux heures plus tard depuis la position enregistrée par Jellyfin.
    val later = 150 * min
    val restart = t.observe(listOf(snap(positionMs = 30 * min)), later)
    assertEquals(listOf(EventType.START), restart.map { it.type })
    assertTrue(restart[0].isResumedStart)
    assertTrue(restart[0].notify)
    assertEquals(30, restart[0].play.lastPercent)
    // Un vrai début (position 0) reste un début.
    val t2 = tracker().apply { warmUp() }
    assertFalse(t2.observe(listOf(snap(positionMs = 2_000)), 1_000).single().isResumedStart)
  }
}
