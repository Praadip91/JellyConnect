package fr.jellyconnect.app.bridge

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import fr.jellyconnect.app.monitor.AppLocale
import fr.jellyconnect.app.monitor.MonitorConfig
import fr.jellyconnect.app.monitor.MonitorController
import fr.jellyconnect.app.monitor.MonitorDiagnostics
import fr.jellyconnect.app.monitor.MonitorNotifications
import fr.jellyconnect.app.monitor.MonitorStatus
import fr.jellyconnect.app.monitor.NotificationPrefs
import fr.jellyconnect.app.monitor.Play
import fr.jellyconnect.app.monitor.ServerSettings
import fr.jellyconnect.app.monitor.UserFilterMode
import fr.jellyconnect.app.storage.JournalDb
import java.util.concurrent.Executors

/**
 * Module natif exposé à React Native : configuration du service, préférences,
 * lecture du journal, état du service et réglages système (batterie, notifications).
 */
class MonitorModule(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context), MonitorController.Listener {

  companion object {
    const val NAME = "JellyconnectMonitor"
    const val EVENT_JOURNAL = "JellyconnectJournalChanged"
    const val EVENT_STATUS = "JellyconnectStatusChanged"
  }

  private val io = Executors.newSingleThreadExecutor()
  private var listenerCount = 0

  override fun getName() = NAME

  /** Langue au lancement, lue de façon synchrone par l'interface. */
  override fun getConstants(): Map<String, Any> = mapOf(
    "appLocale" to AppLocale.effectiveTag(),
    "languageChoice" to AppLocale.choice(),
  )

  private fun languageMap(): WritableMap = Arguments.createMap().apply {
    putString("appLocale", AppLocale.effectiveTag())
    putString("languageChoice", AppLocale.choice())
  }

  @ReactMethod
  fun getAppLanguage(promise: Promise) {
    UiThreadUtil.runOnUiThread { promise.resolve(languageMap()) }
  }

  /** choice : "" (langue du téléphone), "fr" ou "en". Notifications et canaux suivent. */
  @ReactMethod
  fun setAppLanguage(choice: String, promise: Promise) {
    UiThreadUtil.runOnUiThread {
      try {
        AppLocale.apply(choice)
        MonitorNotifications.createChannels(AppLocale.localized(context))
        MonitorController.service?.onLocaleChanged()
        promise.resolve(languageMap())
      } catch (e: Exception) {
        promise.reject("language", e.javaClass.simpleName)
      }
    }
  }

  override fun initialize() {
    super.initialize()
    MonitorController.addListener(this)
  }

  override fun invalidate() {
    MonitorController.removeListener(this)
    MonitorController.setUiVisible(false)
    io.shutdown()
    super.invalidate()
  }

  private fun emit(event: String, payload: Any?) {
    if (listenerCount == 0 || !context.hasActiveReactInstance()) return
    context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(event, payload)
  }

  override fun onJournalChanged() = emit(EVENT_JOURNAL, null)

  override fun onStatusChanged(status: MonitorStatus) = emit(EVENT_STATUS, statusMap(status))

  @ReactMethod
  fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) {
    listenerCount++
  }

  @ReactMethod
  fun removeListeners(count: Double) {
    listenerCount = (listenerCount - count.toInt()).coerceAtLeast(0)
  }

  private fun async(promise: Promise, block: () -> Any?) {
    io.execute {
      try {
        promise.resolve(block())
      } catch (e: Exception) {
        promise.reject("E_MONITOR", e.javaClass.simpleName, e)
      }
    }
  }

  // ─── Configuration ──────────────────────────────────────────────────────

  /** Transmet le serveur et le jeton au service (chiffrés par le Keystore), puis le (re)démarre. */
  @ReactMethod
  fun configure(options: ReadableMap, promise: Promise) = async(promise) {
    val settings = ServerSettings(
      serverId = options.getString("serverId") ?: error("serverId"),
      externalUrl = options.getString("externalUrl") ?: error("externalUrl"),
      localUrl = if (options.hasKey("localUrl") && !options.isNull("localUrl")) options.getString("localUrl") else null,
      userId = options.getString("userId") ?: error("userId"),
      deviceId = options.getString("deviceId") ?: error("deviceId"),
      deviceName = options.getString("deviceName") ?: "Android",
      appVersion = options.getString("appVersion") ?: "0",
    )
    val token = options.getString("token") ?: error("token")
    val config = MonitorConfig(context)
    val previous = config.loadServer()
    val previousToken = config.loadToken()
    val changed = previous != settings || previousToken != token
    if (changed) config.saveServer(settings, token)
    MonitorController.start(context, reload = changed || MonitorController.status.connection == "unauthorized")
  }

  /** Déconnexion : arrête le service et efface le jeton natif (le journal est conservé). */
  @ReactMethod
  fun clear(promise: Promise) = async(promise) {
    MonitorController.stop(context)
    MonitorConfig(context).clearServer()
    null
  }

  @ReactMethod
  fun setUiVisible(visible: Boolean) {
    MonitorController.setUiVisible(visible)
  }

  // ─── État ───────────────────────────────────────────────────────────────

  private fun statusMap(status: MonitorStatus): WritableMap = Arguments.createMap().apply {
    putBoolean("running", status.running)
    putString("connection", status.connection)
    putString("route", status.route)
    putInt("activePlays", status.activePlays)
    status.lastDataAt?.let { putDouble("lastDataAt", it.toDouble()) } ?: putNull("lastDataAt")
    putString("lastError", status.lastError)
  }

  @ReactMethod
  fun getStatus(promise: Promise) = async(promise) {
    val power = context.getSystemService(PowerManager::class.java)
    statusMap(MonitorController.status).apply {
      putBoolean("notificationsAllowed", MonitorNotifications.canPost(context))
      putBoolean("ignoringBatteryOptimizations", power.isIgnoringBatteryOptimizations(context.packageName))
      putString("manufacturer", Build.MANUFACTURER)
    }
  }

  // ─── Diagnostic (phase 5) ───────────────────────────────────────────────

  /** Compteurs réels du service depuis son dernier démarrage. */
  @ReactMethod
  fun getDiagnostics(promise: Promise) = async(promise) {
    val s = MonitorDiagnostics.snapshot()
    Arguments.createMap().apply {
      putBoolean("running", MonitorController.status.running)
      putDouble("startedAt", s.startedAt.toDouble())
      putString("startReason", s.startReason)
      putDouble("elapsedMs", s.elapsedMs.toDouble())
      putDouble("cpuMs", s.cpuMs.toDouble())
      putDouble("rxBytes", s.rxBytes.toDouble())
      putDouble("txBytes", s.txBytes.toDouble())
      putDouble("socketMessages", s.socketMessages.toDouble())
      putDouble("socketBytes", s.socketBytes.toDouble())
      putDouble("httpRequests", s.httpRequests.toDouble())
      putDouble("httpFailures", s.httpFailures.toDouble())
      putDouble("socketConnects", s.socketConnects.toDouble())
      putDouble("socketLosses", s.socketLosses.toDouble())
      putDouble("networkChanges", s.networkChanges.toDouble())
      putDouble("eventsRecorded", s.eventsRecorded.toDouble())
      putDouble("notificationsPosted", s.notificationsPosted.toDouble())
      putDouble("wakeLockMs", s.wakeLockMs.toDouble())
      putBoolean("wakeLockHeld", s.wakeLockHeld)
    }
  }

  /** Journal des incidents du service (démarrages, coupures réseau, reconnexions), du plus récent au plus ancien. */
  @ReactMethod
  fun getServiceLog(limit: Double, promise: Promise) = async(promise) {
    Arguments.createArray().apply {
      JournalDb.get(context).serviceLog(limit.toInt()).forEach { row ->
        pushMap(
          Arguments.createMap().apply {
            putDouble("at", row.at.toDouble())
            putString("type", row.type)
            putString("detail", row.detail)
          },
        )
      }
    }
  }

  // ─── Préférences de notification ────────────────────────────────────────

  @ReactMethod
  fun getNotificationPrefs(promise: Promise) = async(promise) {
    val p = MonitorConfig(context).loadNotificationPrefs()
    Arguments.createMap().apply {
      putBoolean("enabled", p.enabled)
      putMap("types", Arguments.createMap().apply { p.types.forEach { (k, v) -> putBoolean(k.code, v) } })
      putString("userFilter", p.userFilter.code)
      putArray("userIds", Arguments.fromList(p.userIds.toList()))
    }
  }

  @ReactMethod
  fun setNotificationPrefs(map: ReadableMap, promise: Promise) = async(promise) {
    val config = MonitorConfig(context)
    val current = config.loadNotificationPrefs()
    val typesMap = if (map.hasKey("types")) map.getMap("types") else null
    val types = NotificationPrefs.NOTIFIABLE.associateWith { type ->
      if (typesMap != null && typesMap.hasKey(type.code)) typesMap.getBoolean(type.code) else current.types[type] ?: true
    }
    val ids = if (map.hasKey("userIds")) map.getArray("userIds")?.toArrayList()?.mapNotNull { it as? String }?.toSet() else null
    config.saveNotificationPrefs(
      NotificationPrefs(
        enabled = if (map.hasKey("enabled")) map.getBoolean("enabled") else current.enabled,
        types = types,
        userFilter = if (map.hasKey("userFilter")) UserFilterMode.fromCode(map.getString("userFilter")) else current.userFilter,
        userIds = ids ?: current.userIds,
      ),
    )
    null
  }

  // ─── Journal ────────────────────────────────────────────────────────────

  private fun playMap(p: Play, serverId: String): WritableMap = Arguments.createMap().apply {
    putString("uid", p.uid)
    putString("serverId", serverId)
    putString("userId", p.userId)
    putString("userName", p.userName)
    putString("deviceId", p.deviceId)
    putString("deviceName", p.deviceName)
    putString("client", p.client)
    putString("itemId", p.item.itemId)
    putString("itemType", p.item.itemType)
    putString("title", p.item.title)
    putString("seriesName", p.item.seriesName)
    putString("episodeCode", p.item.episodeCode)
    p.item.year?.let { putInt("year", it) } ?: putNull("year")
    putString("posterItemId", p.item.posterItemId)
    putString("posterTag", p.item.posterTag)
    p.item.runtimeMs?.let { putDouble("runtimeMs", it.toDouble()) } ?: putNull("runtimeMs")
    putDouble("startedAt", p.startedAt.toDouble())
    putBoolean("startObserved", p.startObserved)
    p.endedAt?.let { putDouble("endedAt", it.toDouble()) } ?: putNull("endedAt")
    putBoolean("isPaused", p.isPaused)
    p.lastPositionMs?.let { putDouble("lastPositionMs", it.toDouble()) } ?: putNull("lastPositionMs")
    p.maxPositionMs?.let { putDouble("maxPositionMs", it.toDouble()) } ?: putNull("maxPositionMs")
    p.maxPercent?.let { putInt("maxPercent", it) } ?: putNull("maxPercent")
    putDouble("lastSeenAt", p.lastSeenAt.toDouble())
    putString("playMethod", p.playMethod)
    putString("status", p.status.code)
    putString("closeReason", p.closeReason?.code)
  }

  @ReactMethod
  fun listPlaybacks(serverId: String, limit: Double, beforeStartedAt: Double, promise: Promise) = async(promise) {
    val before = if (beforeStartedAt > 0) beforeStartedAt.toLong() else null
    Arguments.createArray().apply {
      JournalDb.get(context).listPlaybacks(serverId, limit.toInt(), before).forEach { pushMap(playMap(it.play, it.serverId)) }
    }
  }

  @ReactMethod
  fun listPlaybacksBetween(serverId: String, from: Double, to: Double, limit: Double, promise: Promise) = async(promise) {
    Arguments.createArray().apply {
      JournalDb.get(context).listPlaybacksBetween(serverId, from.toLong(), to.toLong(), limit.toInt())
        .forEach { pushMap(playMap(it.play, it.serverId)) }
    }
  }

  @ReactMethod
  fun getPlayback(uid: String, promise: Promise) = async(promise) {
    val db = JournalDb.get(context)
    val row = db.getPlayback(uid) ?: return@async null
    playMap(row.play, row.serverId).apply {
      putArray(
        "events",
        Arguments.createArray().apply {
          db.eventsOf(uid).forEach { e ->
            pushMap(
              Arguments.createMap().apply {
                putInt("seq", e.seq)
                putString("type", e.type.code)
                putDouble("at", e.at.toDouble())
                e.positionMs?.let { putDouble("positionMs", it.toDouble()) } ?: putNull("positionMs")
                putBoolean("notified", e.notified)
              },
            )
          }
        },
      )
    }
  }

  // ─── Réglages système ──────────────────────────────────────────────────

  private fun launch(intent: Intent): Boolean = try {
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    context.startActivity(intent)
    true
  } catch (_: Exception) {
    false
  }

  /** Demande d'exclusion de l'optimisation de batterie (APK installé directement, hors Play Store). */
  @SuppressLint("BatteryLife")
  @ReactMethod
  fun requestIgnoreBatteryOptimizations(promise: Promise) {
    val ok = launch(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))) ||
      launch(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
    promise.resolve(ok)
  }

  /** Fiche de l'application (Samsung : Batterie → « Non restreinte » / applications jamais en veille). */
  @ReactMethod
  fun openAppSettings(promise: Promise) {
    promise.resolve(launch(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${context.packageName}"))))
  }

  @ReactMethod
  fun openNotificationSettings(promise: Promise) {
    promise.resolve(
      launch(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)),
    )
  }

  /** Canaux des lectures avec leur importance effective, l'autorisation globale et « Apparaître au premier plan ». */
  @ReactMethod
  fun getNotificationState(promise: Promise) {
    val channels = Arguments.createArray()
    for (c in MonitorNotifications.channelStates(context)) {
      channels.pushMap(Arguments.createMap().apply {
        putString("id", c.id)
        putString("name", c.name)
        putInt("importance", c.importance)
      })
    }
    promise.resolve(Arguments.createMap().apply {
      putBoolean("enabled", MonitorNotifications.canPost(context))
      putBoolean("overlay", Settings.canDrawOverlays(context))
      putArray("channels", channels)
    })
  }

  /** Réglages Android d'un canal de lecture (Samsung : « Fenêtre contextuelle » / « Alerte »). */
  @ReactMethod
  fun openChannelSettings(channelId: String, promise: Promise) {
    if (channelId !in MonitorNotifications.eventChannelIds) {
      promise.resolve(false)
      return
    }
    promise.resolve(
      launch(
        Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
          .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
          .putExtra(Settings.EXTRA_CHANNEL_ID, channelId),
      ),
    )
  }
}
