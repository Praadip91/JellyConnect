package fr.jellyconnect.app.monitor

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import fr.jellyconnect.app.MainActivity
import fr.jellyconnect.app.R

/** Notifications Android locales (conception §4.3) : un canal par type d'événement. */
object MonitorNotifications {
  const val CHANNEL_SERVICE = "jellyconnect.service"
  const val SERVICE_NOTIFICATION_ID = 1
  /** Groupes explicites : sans eux, Android range les lectures sous la notification du service (regroupement automatique). */
  private const val GROUP_EVENTS = "jellyconnect.events"
  private const val GROUP_SERVICE = "jellyconnect.service"
  private const val SUMMARY_TAG = "jellyconnect.summary"
  private const val SUMMARY_ID = 3
  /**
   * Canaux v0.5.1 et antérieurs, en importance « par défaut » (son sans bannière). Android interdit
   * de relever l'importance d'un canal existant : ils sont remplacés par les canaux « .live ».
   */
  private val LEGACY_CHANNELS = listOf("jellyconnect.start", "jellyconnect.pause", "jellyconnect.resume", "jellyconnect.finish", "jellyconnect.stop")


  private data class TypeSpec(val channel: String, val nameRes: Int, val textRes: Int, val icon: Int)

  private val specs = mapOf(
    EventType.START to TypeSpec("jellyconnect.start.live", R.string.channel_start, R.string.event_start, R.drawable.ic_stat_start),
    EventType.PAUSE to TypeSpec("jellyconnect.pause.live", R.string.channel_pause, R.string.event_pause, R.drawable.ic_stat_pause),
    EventType.RESUME to TypeSpec("jellyconnect.resume.live", R.string.channel_resume, R.string.event_resume, R.drawable.ic_stat_resume),
    EventType.FINISH to TypeSpec("jellyconnect.finish.live", R.string.channel_finish, R.string.event_finish, R.drawable.ic_stat_finish),
    EventType.STOP to TypeSpec("jellyconnect.stop.live", R.string.channel_stop, R.string.event_stop, R.drawable.ic_stat_stop),
  )

  fun createChannels(context: Context) {
    val nm = context.getSystemService(NotificationManager::class.java)
    val service = NotificationChannel(CHANNEL_SERVICE, context.getString(R.string.channel_service), NotificationManager.IMPORTANCE_MIN).apply {
      description = context.getString(R.string.channel_service_desc)
      setShowBadge(false)
    }
    val channels = mutableListOf(service)
    for (spec in specs.values) {
      // Importance haute : bannière en haut de l'écran (« fenêtre contextuelle » chez Samsung) en plus du son.
      channels += NotificationChannel(spec.channel, context.getString(spec.nameRes), NotificationManager.IMPORTANCE_HIGH).apply {
        setShowBadge(true)
      }
    }
    nm.createNotificationChannels(channels)
    // Anciens canaux de Jellyconnect devenus inutiles (remplacés ci-dessus), sinon ils restent en double dans les réglages.
    for (id in LEGACY_CHANNELS) {
      if (nm.getNotificationChannel(id) != null) nm.deleteNotificationChannel(id)
    }
  }

  /** État réel d'un canal de lecture tel qu'Android l'applique (l'utilisateur ou le fabricant peut l'avoir modifié). */
  data class ChannelState(val id: String, val name: String, val importance: Int)

  val eventChannelIds: List<String> get() = specs.values.map { it.channel }

  fun channelStates(context: Context): List<ChannelState> {
    val nm = context.getSystemService(NotificationManager::class.java)
    return specs.values.map { spec ->
      val channel = nm.getNotificationChannel(spec.channel)
      ChannelState(
        id = spec.channel,
        name = channel?.name?.toString() ?: context.getString(spec.nameRes),
        importance = channel?.importance ?: NotificationManager.IMPORTANCE_UNSPECIFIED,
      )
    }
  }

  fun canPost(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= 33 &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) {
      return false
    }
    return NotificationManagerCompat.from(context).areNotificationsEnabled()
  }

  private fun openIntent(context: Context, uri: Uri?, requestCode: Int): PendingIntent {
    val intent = Intent(context, MainActivity::class.java).apply {
      action = Intent.ACTION_VIEW
      data = uri
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  fun serviceNotification(context: Context, text: String): Notification =
    NotificationCompat.Builder(context, CHANNEL_SERVICE)
      .setSmallIcon(R.drawable.ic_stat_monitor)
      .setContentTitle(context.getString(R.string.service_title))
      .setContentText(text)
      .setColor(ContextCompat.getColor(context, R.color.jc_primary))
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setPriority(NotificationCompat.PRIORITY_MIN)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setGroup(GROUP_SERVICE)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setContentIntent(openIntent(context, null, 0))
      .build()

  /** Titre affiché : la série pour un épisode, sinon le titre du média. */
  fun displayTitle(play: Play): String = play.item.seriesName ?: play.item.title

  /**
   * Publie la notification d'un événement. Une notification par lecture :
   * chaque nouvel événement remplace le précédent de la même lecture (pas d'accumulation).
   */
  fun postEvent(context: Context, event: TrackerEvent, poster: Bitmap?): Boolean {
    val spec = specs[event.type] ?: return false
    if (!canPost(context)) return false
    val play = event.play
    // Lecture arrêtée puis relancée plus tard : « reprend … · 42 % » plutôt que « a commencé ».
    val resumedStart = event.isResumedStart
    val textRes = if (resumedStart) R.string.event_resume else spec.textRes
    val title = context.getString(textRes, play.userName, displayTitle(play))
    val details = buildList {
      if (play.item.seriesName != null) {
        add(listOfNotNull(play.item.episodeCode, play.item.title).joinToString(" · "))
      } else if (play.item.year != null) {
        add(play.item.year.toString())
      }
      add(play.deviceName)
      val pct = if (event.type == EventType.FINISH || event.type == EventType.STOP) play.maxPercent else play.lastPercent
      if (pct != null && (event.type != EventType.START || resumedStart)) add(context.getString(R.string.event_progress, pct))
    }.joinToString(" · ")

    val uri = Uri.parse("jellyconnect://activity/${Uri.encode(play.uid)}")
    val builder = NotificationCompat.Builder(context, spec.channel)
      .setSmallIcon(spec.icon)
      .setColor(ContextCompat.getColor(context, R.color.jc_primary))
      .setContentTitle(title)
      .setContentText(details)
      .setWhen(event.at)
      .setShowWhen(true)
      .setAutoCancel(true)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setGroup(GROUP_EVENTS)
      .setContentIntent(openIntent(context, uri, play.uid.hashCode()))
    if (poster != null) builder.setLargeIcon(poster)
    return try {
      val nm = NotificationManagerCompat.from(context)
      nm.notify(play.uid, 2, builder.build())
      nm.notify(SUMMARY_TAG, SUMMARY_ID, eventsSummary(context, spec.channel))
      true
    } catch (_: SecurityException) {
      false
    }
  }

  /**
   * Résumé du groupe des lectures (exigé par Android pour un groupe de plusieurs notifications).
   * Silencieux : seules les notifications de lecture sonnent et s'affichent en bannière.
   */
  private fun eventsSummary(context: Context, channel: String): Notification =
    NotificationCompat.Builder(context, channel)
      .setSmallIcon(R.drawable.ic_stat_monitor)
      .setColor(ContextCompat.getColor(context, R.color.jc_primary))
      .setContentTitle(context.getString(R.string.events_summary))
      .setGroup(GROUP_EVENTS)
      .setGroupSummary(true)
      .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
      .setAutoCancel(true)
      .setCategory(NotificationCompat.CATEGORY_STATUS)
      .setContentIntent(openIntent(context, null, SUMMARY_ID))
      .build()
}
