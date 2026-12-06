package fr.jellyconnect.app.monitor

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Relance la surveillance au démarrage du téléphone et après une mise à jour de l'application. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED -> MonitorController.start(context, reason = "boot")
      Intent.ACTION_MY_PACKAGE_REPLACED -> MonitorController.start(context, reason = "update")
    }
  }
}
