package fr.jellyconnect.app.monitor

import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat
import java.util.concurrent.CopyOnWriteArraySet

/** État public du service, lu par le module natif React Native. */
data class MonitorStatus(
  val running: Boolean = false,
  /** "websocket", "polling", "offline", "unauthorized", "stopped". */
  val connection: String = "stopped",
  val route: String? = null,
  val activePlays: Int = 0,
  val lastDataAt: Long? = null,
  val lastError: String? = null,
)

/** Point d'entrée unique pour piloter le service depuis l'application ou le démarrage du téléphone. */
object MonitorController {
  private const val TAG = "JellyconnectMonitor"

  interface Listener {
    fun onJournalChanged()
    fun onStatusChanged(status: MonitorStatus)
  }

  @Volatile var status: MonitorStatus = MonitorStatus()
    internal set(value) {
      field = value
      listeners.forEach { it.onStatusChanged(value) }
    }

  @Volatile var uiVisible: Boolean = false
    private set

  @Volatile internal var service: MonitorService? = null

  private val listeners = CopyOnWriteArraySet<Listener>()

  fun addListener(l: Listener) = listeners.add(l)

  fun removeListener(l: Listener) = listeners.remove(l)

  internal fun journalChanged() = listeners.forEach { it.onJournalChanged() }

  /** Démarre (ou recharge) le service si un serveur est configuré. */
  fun start(context: Context, reload: Boolean = false, reason: String = "app"): Boolean {
    val config = MonitorConfig(context)
    if (config.loadServer() == null || config.loadToken() == null) return false
    val intent = Intent(context, MonitorService::class.java)
    if (reload) intent.action = MonitorService.ACTION_RELOAD
    intent.putExtra(MonitorService.EXTRA_REASON, reason)
    return try {
      ContextCompat.startForegroundService(context, intent)
      true
    } catch (e: Exception) {
      // Android 12+ : démarrage refusé depuis l'arrière-plan (ForegroundServiceStartNotAllowedException).
      Log.w(TAG, "Démarrage du service refusé : ${e.javaClass.simpleName}")
      false
    }
  }

  fun stop(context: Context) {
    context.stopService(Intent(context, MonitorService::class.java))
  }

  /** Interface visible : interrogation toutes les 2 s, sinon 10 s. */
  fun setUiVisible(visible: Boolean) {
    uiVisible = visible
    service?.onUiVisibilityChanged()
  }
}
