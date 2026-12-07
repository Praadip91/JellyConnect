package fr.jellyconnect.app.monitor

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import fr.jellyconnect.app.R
import fr.jellyconnect.app.storage.JournalDb
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

/**
 * Service de premier plan (type specialUse) qui surveille Jellyfin en permanence (conception §4.4).
 *
 * - Temps réel par WebSocket (message « Sessions »), avec GET /Sessions en secours.
 * - Interface visible : abonnement WebSocket et interrogation toutes les 2 s (progression en direct).
 * - Sinon : abonnement à 60 s. Jellyfin envoie de toute façon immédiatement les débuts, arrêts,
 *   pauses et reprises signalés par les clients et les sessions qui apparaissent ou disparaissent
 *   (SendData(true) dans SessionInfoWebSocketListener) ; l'intervalle ne limite que les messages
 *   secondaires (activité des clients), qui contiennent chaque fois toute la liste des sessions.
 * - Verrou de réveil partiel uniquement pendant une confirmation en attente (anti-rebond de pause,
 *   fin de session, délai de grâce) : le reste du temps, ce sont les messages du WebSocket qui
 *   réveillent le téléphone (phase 5 : un verrou tenu pendant toute la lecture empêchait la veille).
 * - Tout le travail se fait sur un seul fil (HandlerThread) : aucune concurrence sur la machine à états.
 */
class MonitorService : Service() {
  companion object {
    const val ACTION_RELOAD = "fr.jellyconnect.app.monitor.RELOAD"
    /** Origine du démarrage : "app", "boot", "update" ; absente quand Android relance le service. */
    const val EXTRA_REASON = "reason"
    private const val TAG = "JellyconnectMonitor"

    private const val UI_INTERVAL_MS = 2_000L
    private const val BACKGROUND_INTERVAL_MS = 10_000L
    private const val IDLE_SOCKET_INTERVAL_MS = 30_000L
    /** Abonnement « Sessions » quand l'interface n'est pas visible (voir l'en-tête). */
    private const val BACKGROUND_SOCKET_INTERVAL_MS = 60_000L
    /**
     * Socket ouvert mais sans aucun message (KeepAlive compris, envoyé toutes les 30 s) depuis ce
     * délai : il est peut-être mort sans fermeture, on vérifie par GET /Sessions.
     */
    private const val SOCKET_QUIET_MS = 90_000L
    private const val LOCAL_PROBE_TIMEOUT_MS = 2_500L
    private const val THRESHOLDS_REFRESH_MS = 60 * 60_000L
    /** Couvre le plus long délai à confirmer (grâce de 60 s) avec une marge. */
    private const val WAKE_LOCK_TIMEOUT_MS = 2 * 60_000L
    private const val MAX_RECONNECT_MS = 60_000L
  }

  private lateinit var thread: HandlerThread
  private lateinit var handler: Handler
  private lateinit var config: MonitorConfig
  private lateinit var journal: JournalDb
  private var wakeLock: PowerManager.WakeLock? = null

  // État (accédé uniquement depuis le fil du service).
  private var settings: ServerSettings? = null
  private var token: String? = null
  private var api: JellyfinApi? = null
  private var route: String? = null
  private var tracker: PlaybackTracker? = null
  private var maxResumePct = PlaybackTracker.DEFAULT_MAX_RESUME_PCT
  private var minResumePct = 5
  private var thresholdsAt = 0L
  private var failures = 0
  private var unauthorized = false
  private var lastDataAt: Long? = null
  private var lastError: String? = null
  private var started = false
  private var offlineLogged = false

  private var socket: WebSocket? = null
  private var socketGeneration = 0
  private var socketOpen = false
  private var socketAttempts = 0
  private var keepAliveIntervalMs = 30_000L
  private var lastKeepAliveSentAt = 0L
  /** Intervalle demandé à Jellyfin pour les messages « Sessions » sur le socket actuel. */
  private var subscribedIntervalMs = 0L
  /** Dernier message reçu sur le socket, de n'importe quel type (écrit par le fil d'OkHttp). */
  @Volatile private var lastSocketMessageAt = 0L

  private val cycleRunnable = Runnable { cycle() }
  private val reconnectRunnable = Runnable { connectSocket() }

  private var networkCallback: ConnectivityManager.NetworkCallback? = null

  override fun onBind(intent: Intent?): IBinder? = null

  /** Contexte dans la langue de l'application (choix dans Paramètres, sinon langue du téléphone). */
  private val ui: Context get() = AppLocale.localized(this)

  /** Langue changée : renomme les canaux et réécrit la notification permanente. */
  fun onLocaleChanged() {
    handler.post {
      MonitorNotifications.createChannels(ui)
      runCatching {
        getSystemService(NotificationManager::class.java)
          .notify(MonitorNotifications.SERVICE_NOTIFICATION_ID, MonitorNotifications.serviceNotification(ui, currentServiceText()))
      }
    }
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    // Langue du téléphone modifiée (ou langue de l'application changée dans les réglages Android).
    if (::handler.isInitialized) onLocaleChanged()
  }

  override fun onCreate() {
    super.onCreate()
    MonitorNotifications.createChannels(ui)
    goForeground(ui.getString(R.string.service_idle))
    config = MonitorConfig(this)
    journal = JournalDb.get(this)
    thread = HandlerThread("jellyconnect-monitor").apply { start() }
    handler = Handler(thread.looper)
    wakeLock = (getSystemService(POWER_SERVICE) as PowerManager)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jellyconnect:monitor")
      .apply { setReferenceCounted(false) }
    MonitorController.service = this
    registerNetworkCallback()
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Chaque startForegroundService() exige un startForeground() rapide.
    goForeground(currentServiceText())
    if (!started) {
      started = true
      // intent null : Android a relancé le service après l'avoir arrêté (START_STICKY).
      val reason = if (intent == null) "restart" else intent.getStringExtra(EXTRA_REASON) ?: "app"
      MonitorDiagnostics.reset(reason)
      handler.post { runCatching { journal.logService("service_start", reason) } }
    }
    handler.post { if (intent?.action == ACTION_RELOAD || settings == null) reload() }
    return START_STICKY
  }

  override fun onDestroy() {
    MonitorController.service = null
    networkCallback?.let { runCatching { getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(it) } }
    handler.removeCallbacksAndMessages(null)
    handler.post {
      runCatching { journal.logService("service_stop") }
      closeSocket()
      tracker?.let { t -> settings?.let { s -> journal.updateProgress(s.serverId, t.activePlays) } }
      releaseWakeLock()
      thread.quitSafely()
    }
    MonitorController.status = MonitorStatus(running = false, connection = "stopped")
    super.onDestroy()
  }

  private fun goForeground(text: String) {
    val notification = MonitorNotifications.serviceNotification(ui, text)
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(MonitorNotifications.SERVICE_NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(MonitorNotifications.SERVICE_NOTIFICATION_ID, notification)
    }
  }

  fun onUiVisibilityChanged() {
    handler.post {
      socket?.let { if (socketOpen) subscribeSessions(it) }
      handler.removeCallbacks(cycleRunnable)
      handler.post(cycleRunnable)
    }
  }

  // ─── Configuration ──────────────────────────────────────────────────────

  private fun reload() {
    closeSocket()
    handler.removeCallbacks(cycleRunnable)
    val s = config.loadServer()
    val t = config.loadToken()
    if (s == null || t == null) {
      Log.i(TAG, "Aucun serveur configuré : arrêt du service")
      stopSelf()
      return
    }
    val serverChanged = settings?.serverId != s.serverId
    settings = s
    token = t
    api = null
    route = null
    unauthorized = false
    failures = 0
    thresholdsAt = 0
    if (serverChanged || tracker == null) {
      tracker = PlaybackTracker(journal.openPlays(s.serverId))
    }
    handler.post(cycleRunnable)
  }

  /** Choisit l'adresse locale si elle répond et désigne le bon serveur, sinon l'adresse externe. */
  private fun selectRoute(): JellyfinApi? {
    val s = settings ?: return null
    val t = token ?: return null
    val local = s.localUrl
    if (local != null && JellyfinApi.probe(local, s.serverId, LOCAL_PROBE_TIMEOUT_MS)) {
      route = "local"
      return JellyfinApi(s, t, local)
    }
    // Sans adresse externe saisie, l'adresse principale est l'adresse locale.
    route = if (isPrivateUrl(s.externalUrl)) "local" else "external"
    return JellyfinApi(s, t, s.externalUrl)
  }

  // ─── Cycle principal ────────────────────────────────────────────────────

  private fun cycle() {
    handler.removeCallbacks(cycleRunnable)
    val s = settings ?: return
    val t = tracker ?: return
    if (unauthorized) {
      publishStatus()
      return
    }
    val now = System.currentTimeMillis()
    var current = api
    if (current == null) {
      current = selectRoute()
      api = current
      if (current != null && socket == null) connectSocket()
    }
    if (current != null) {
      if (now - thresholdsAt > THRESHOLDS_REFRESH_MS) {
        try {
          val (max, min) = current.getResumeThresholds()
          maxResumePct = max
          minResumePct = min
          thresholdsAt = now
        } catch (e: UnauthorizedException) {
          onUnauthorized()
          return
        } catch (_: Exception) {
          // seuils par défaut conservés ; nouvel essai au prochain cycle
        }
      }

      val quiet = now - lastSocketMessageAt > SOCKET_QUIET_MS
      // Temps réel actif : le socket suffit (les écrans interrogent Jellyfin eux-mêmes). HTTP = secours.
      if (!socketOpen || quiet) {
        try {
          MonitorDiagnostics.httpRequests++
          val sessions = current.getSessions()
          failures = 0
          lastError = null
          if (offlineLogged) {
            offlineLogged = false
            runCatching { journal.logService("online", route) }
          }
          handleObservation(sessions, now)
        } catch (e: UnauthorizedException) {
          onUnauthorized()
          return
        } catch (e: Exception) {
          failures++
          MonitorDiagnostics.httpFailures++
          lastError = e.javaClass.simpleName
          if (failures >= 2 && !offlineLogged) {
            offlineLogged = true
            runCatching { journal.logService("offline", e.javaClass.simpleName) }
          }
          if (failures >= 2) {
            // Réseau changé ou serveur injoignable : on réévalue l'adresse au prochain cycle.
            api = null
            closeSocket()
          }
          handleEvents(t.evaluate(now, maxResumePct))
        }
      } else {
        handleEvents(t.evaluate(now, maxResumePct))
      }
      if (socketOpen && now - lastKeepAliveSentAt >= keepAliveIntervalMs) sendKeepAlive()
    }

    s.serverId.let { journal.updateProgress(it, t.activePlays) }
    updateWakeLock()
    publishStatus()
    handler.postDelayed(cycleRunnable, nextInterval())
  }

  private fun nextInterval(): Long {
    val active = tracker?.activePlays?.isNotEmpty() == true
    return when {
      MonitorController.uiVisible -> UI_INTERVAL_MS
      api == null -> (BACKGROUND_INTERVAL_MS * failures.coerceAtLeast(1)).coerceAtMost(MAX_RECONNECT_MS)
      active || !socketOpen -> BACKGROUND_INTERVAL_MS
      else -> IDLE_SOCKET_INTERVAL_MS
    }
  }

  private fun handleObservation(sessions: List<SessionSnapshot>, now: Long) {
    val t = tracker ?: return
    lastDataAt = now
    handleEvents(t.observe(sessions, now, maxResumePct))
  }

  private fun handleEvents(events: List<TrackerEvent>) {
    if (events.isEmpty()) return
    val s = settings ?: return
    val prefs = config.loadNotificationPrefs()
    for (raw in events) {
      val event = maybeFinished(raw)
      val inserted = try {
        journal.recordEvent(s.serverId, event).also { if (it) MonitorDiagnostics.eventsRecorded++ }
      } catch (e: Exception) {
        Log.e(TAG, "Écriture du journal impossible : ${e.javaClass.simpleName}")
        false
      }
      if (!inserted || !event.notify || !prefs.allows(event.type, event.play.userId)) continue
      val poster = api?.posterBitmap(event.play.item.posterItemId, event.play.item.posterTag, 256)
      if (MonitorNotifications.postEvent(ui, event, poster)) {
        MonitorDiagnostics.notificationsPosted++
        journal.markNotified(event.play.uid, event.seq)
      }
    }
    MonitorController.journalChanged()
    updateWakeLock()
  }

  /** Arrêt avant le seuil, mais Jellyfin a marqué le média « vu » : c'est une fin. */
  private fun maybeFinished(event: TrackerEvent): TrackerEvent {
    if (event.type != EventType.STOP) return event
    val pct = event.play.maxPercent ?: return event
    if (pct < minResumePct) return event
    val current = api ?: return event
    return try {
      if (current.wasMarkedPlayed(event.play.userId, event.play.item.itemId, event.play.startedAt)) event.asFinished() else event
    } catch (_: Exception) {
      event
    }
  }

  private fun onUnauthorized() {
    if (!unauthorized) runCatching { journal.logService("unauthorized") }
    unauthorized = true
    lastError = "unauthorized"
    closeSocket()
    releaseWakeLock()
    publishStatus()
  }

  // ─── WebSocket ──────────────────────────────────────────────────────────

  private fun connectSocket() {
    handler.removeCallbacks(reconnectRunnable)
    val current = api ?: return
    if (unauthorized) return
    closeSocket()
    val generation = ++socketGeneration
    socket = current.openSocket(object : WebSocketListener() {
      override fun onOpen(webSocket: WebSocket, response: Response) {
        handler.post {
          if (generation != socketGeneration) return@post
          socketOpen = true
          socketAttempts = 0
          lastSocketMessageAt = System.currentTimeMillis()
          subscribedIntervalMs = 0
          subscribeSessions(webSocket)
          MonitorDiagnostics.socketConnects++
          runCatching { journal.logService("socket_open", route) }
          publishStatus()
        }
      }

      override fun onMessage(webSocket: WebSocket, text: String) {
        lastSocketMessageAt = System.currentTimeMillis()
        MonitorDiagnostics.socketMessages++
        MonitorDiagnostics.socketBytes += text.length
        val msg = runCatching { JSONObject(text) }.getOrNull() ?: return
        when (msg.optString("MessageType")) {
          "Sessions" -> {
            val data = msg.optJSONArray("Data") ?: return
            val ownDevice = settings?.deviceId ?: return
            val sessions = runCatching { JellyfinApi.parseSessions(data, ownDevice) }.getOrNull() ?: return
            handler.post {
              if (generation == socketGeneration) {
                handleObservation(sessions, System.currentTimeMillis())
                updateWakeLock()
                publishStatus()
              }
            }
          }
          "ForceKeepAlive" -> {
            val seconds = msg.optInt("Data", 60).takeIf { it > 0 } ?: 60
            handler.post {
              keepAliveIntervalMs = seconds * 1000L / 2
              sendKeepAlive()
            }
          }
          // Le serveur relance une connexion inactive (le téléphone dormait) : on répond, sans boucle.
          "KeepAlive" -> handler.post {
            if (System.currentTimeMillis() - lastKeepAliveSentAt > 15_000) sendKeepAlive()
          }
        }
      }

      override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
        Log.i(TAG, "WebSocket fermée (code $code)")
        onSocketLost(generation, null)
      }

      override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
        // Jamais l'URL ni le message (ils pourraient contenir le jeton).
        Log.w(TAG, "WebSocket en échec : ${t.javaClass.simpleName}, HTTP ${response?.code ?: "-"}")
        onSocketLost(generation, response?.code)
      }
    })
  }

  private fun onSocketLost(generation: Int, httpCode: Int?) {
    handler.post {
      if (generation != socketGeneration) return@post
      if (socketOpen) {
        MonitorDiagnostics.socketLosses++
        runCatching { journal.logService("socket_lost", httpCode?.let { "HTTP $it" }) }
      }
      socket = null
      socketOpen = false
      if (httpCode == 401) {
        onUnauthorized()
        return@post
      }
      val delay = (1000L shl socketAttempts.coerceAtMost(6)).coerceAtMost(MAX_RECONNECT_MS)
      socketAttempts++
      handler.postDelayed(reconnectRunnable, delay)
      publishStatus()
    }
  }

  /**
   * Abonnement aux messages « Sessions » : 2 s interface visible, 60 s sinon.
   * Un changement d'intervalle arrête puis relance l'abonnement sur le même socket.
   */
  private fun subscribeSessions(ws: WebSocket) {
    val interval = if (MonitorController.uiVisible) UI_INTERVAL_MS else BACKGROUND_SOCKET_INTERVAL_MS
    if (interval == subscribedIntervalMs) return
    if (subscribedIntervalMs != 0L) ws.send("{\"MessageType\":\"SessionsStop\",\"Data\":\"\"}")
    if (ws.send("{\"MessageType\":\"SessionsStart\",\"Data\":\"0,$interval\"}")) subscribedIntervalMs = interval
  }

  private fun sendKeepAlive() {
    if (socket?.send("{\"MessageType\":\"KeepAlive\"}") == true) lastKeepAliveSentAt = System.currentTimeMillis()
  }

  private fun closeSocket() {
    handler.removeCallbacks(reconnectRunnable)
    socketGeneration++
    socket?.let {
      runCatching { it.send("{\"MessageType\":\"SessionsStop\",\"Data\":\"\"}") }
      it.close(1000, null)
    }
    socket = null
    socketOpen = false
    subscribedIntervalMs = 0
  }

  private fun registerNetworkCallback() {
    val cm = getSystemService(ConnectivityManager::class.java)
    val cb = object : ConnectivityManager.NetworkCallback() {
      private var current: Network? = null

      override fun onAvailable(network: Network) {
        handler.post {
          if (current == network) return@post
          val first = current == null
          current = network
          if (!first && settings != null) {
            MonitorDiagnostics.networkChanges++
            runCatching { journal.logService("network_change") }
            // Wi-Fi ↔ données mobiles : adresse locale ou externe à réévaluer.
            api = null
            closeSocket()
            failures = 0
            handler.removeCallbacks(cycleRunnable)
            handler.post(cycleRunnable)
          }
        }
      }

      override fun onLost(network: Network) {
        handler.post { if (current == network) current = null }
      }
    }
    try {
      cm.registerDefaultNetworkCallback(cb)
      networkCallback = cb
    } catch (e: Exception) {
      Log.w(TAG, "Suivi du réseau indisponible : ${e.javaClass.simpleName}")
    }
  }

  // ─── Verrou de réveil, statut, notification permanente ─────────────────

  private fun updateWakeLock() {
    val lock = wakeLock ?: return
    if (tracker?.hasPendingConfirmation == true && !unauthorized) {
      lock.acquire(WAKE_LOCK_TIMEOUT_MS)
      MonitorDiagnostics.wakeLockAcquired()
    } else {
      releaseWakeLock()
    }
  }

  private fun releaseWakeLock() {
    wakeLock?.let { if (it.isHeld) it.release() }
    MonitorDiagnostics.wakeLockReleased()
  }

  private fun currentServiceText(): String {
    val status = MonitorController.status
    val ctx = ui
    return when (status.connection) {
      "unauthorized" -> ctx.getString(R.string.service_unauthorized)
      "offline" -> ctx.getString(R.string.service_offline)
      else ->
        if (status.activePlays == 0) ctx.getString(R.string.service_idle)
        else ctx.resources.getQuantityString(R.plurals.service_active, status.activePlays, status.activePlays)
    }
  }

  private fun publishStatus() {
    val previous = MonitorController.status
    val connection = when {
      unauthorized -> "unauthorized"
      api == null -> "offline"
      socketOpen -> "websocket"
      else -> "polling"
    }
    val next = MonitorStatus(
      running = true,
      connection = connection,
      route = route,
      activePlays = tracker?.activePlays?.size ?: 0,
      lastDataAt = lastDataAt,
      lastError = lastError,
    )
    if (next == previous) return
    MonitorController.status = next
    if (next.connection != previous.connection || next.activePlays != previous.activePlays) {
      val nm = getSystemService(NotificationManager::class.java)
      runCatching {
        nm.notify(MonitorNotifications.SERVICE_NOTIFICATION_ID, MonitorNotifications.serviceNotification(ui, currentServiceText()))
      }
    }
  }
}

/** Vrai si l'adresse désigne le réseau local (mêmes règles que src/api/jellyfin/url.ts). */
internal fun isPrivateUrl(url: String): Boolean {
  val host = Regex("^https?://([^/:?#]+)", RegexOption.IGNORE_CASE)
    .find(url.trim())?.groupValues?.get(1)?.lowercase() ?: return false
  if (host == "localhost" || host.endsWith(".local") || host.endsWith(".lan") || host.endsWith(".home.arpa")) {
    return true
  }
  return listOf(
    Regex("^10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$"),
    Regex("^192\\.168\\.\\d{1,3}\\.\\d{1,3}$"),
    Regex("^172\\.(1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}$"),
    Regex("^127\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$"),
  ).any { it.matches(host) }
}
