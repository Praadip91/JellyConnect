package fr.jellyconnect.app.monitor

import android.net.TrafficStats
import android.os.Process
import android.os.SystemClock

/**
 * Compteurs réels du service depuis son dernier démarrage (phase 5 : mesure de la batterie).
 * Écrits par le fil du service, lus par le module React Native : valeurs @Volatile, aucune donnée inventée.
 */
object MonitorDiagnostics {
  @Volatile var startedAt: Long = 0; private set
  @Volatile var startReason: String = "app"; private set
  private var cpuAtStart = 0L
  private var elapsedAtStart = 0L
  private var rxAtStart = 0L
  private var txAtStart = 0L

  @Volatile var socketMessages = 0L
  @Volatile var socketBytes = 0L
  @Volatile var httpRequests = 0L
  @Volatile var httpFailures = 0L
  @Volatile var socketConnects = 0L
  @Volatile var socketLosses = 0L
  @Volatile var networkChanges = 0L
  @Volatile var eventsRecorded = 0L
  @Volatile var notificationsPosted = 0L

  private var wakeLockTotalMs = 0L
  private var wakeLockSince: Long? = null

  fun reset(reason: String) {
    startedAt = System.currentTimeMillis()
    startReason = reason
    cpuAtStart = Process.getElapsedCpuTime()
    elapsedAtStart = SystemClock.elapsedRealtime()
    val uid = Process.myUid()
    rxAtStart = TrafficStats.getUidRxBytes(uid).coerceAtLeast(0)
    txAtStart = TrafficStats.getUidTxBytes(uid).coerceAtLeast(0)
    socketMessages = 0
    socketBytes = 0
    httpRequests = 0
    httpFailures = 0
    socketConnects = 0
    socketLosses = 0
    networkChanges = 0
    eventsRecorded = 0
    notificationsPosted = 0
    wakeLockTotalMs = 0
    wakeLockSince = null
  }

  @Synchronized fun wakeLockAcquired() {
    if (wakeLockSince == null) wakeLockSince = SystemClock.elapsedRealtime()
  }

  @Synchronized fun wakeLockReleased() {
    wakeLockSince?.let { wakeLockTotalMs += SystemClock.elapsedRealtime() - it }
    wakeLockSince = null
  }

  data class Snapshot(
    val startedAt: Long,
    val startReason: String,
    /** Durée réelle depuis le démarrage (sommeil compris). */
    val elapsedMs: Long,
    /** Temps processeur consommé par l'application (tous fils, interface comprise). */
    val cpuMs: Long,
    val rxBytes: Long,
    val txBytes: Long,
    val socketMessages: Long,
    val socketBytes: Long,
    val httpRequests: Long,
    val httpFailures: Long,
    val socketConnects: Long,
    val socketLosses: Long,
    val networkChanges: Long,
    val eventsRecorded: Long,
    val notificationsPosted: Long,
    val wakeLockMs: Long,
    val wakeLockHeld: Boolean,
  )

  @Synchronized fun snapshot(): Snapshot {
    val uid = Process.myUid()
    val now = SystemClock.elapsedRealtime()
    val held = wakeLockSince
    return Snapshot(
      startedAt = startedAt,
      startReason = startReason,
      elapsedMs = if (startedAt == 0L) 0 else now - elapsedAtStart,
      cpuMs = if (startedAt == 0L) 0 else Process.getElapsedCpuTime() - cpuAtStart,
      rxBytes = (TrafficStats.getUidRxBytes(uid) - rxAtStart).coerceAtLeast(0),
      txBytes = (TrafficStats.getUidTxBytes(uid) - txAtStart).coerceAtLeast(0),
      socketMessages = socketMessages,
      socketBytes = socketBytes,
      httpRequests = httpRequests,
      httpFailures = httpFailures,
      socketConnects = socketConnects,
      socketLosses = socketLosses,
      networkChanges = networkChanges,
      eventsRecorded = eventsRecorded,
      notificationsPosted = notificationsPosted,
      wakeLockMs = wakeLockTotalMs + (held?.let { now - it } ?: 0),
      wakeLockHeld = held != null,
    )
  }
}
