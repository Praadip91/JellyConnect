package fr.jellyconnect.app.monitor

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.time.Instant
import java.util.concurrent.TimeUnit

class UnauthorizedException : IOException("Jeton refusé par Jellyfin")

/**
 * Accès Jellyfin pour le service. Le jeton passe dans l'en-tête Authorization
 * (et dans l'URL du WebSocket, seul moyen possible) ; aucune URL ni en-tête n'est journalisé.
 */
class JellyfinApi(
  private val settings: ServerSettings,
  private val token: String,
  val baseUrl: String,
) {
  companion object {
    private const val TICKS_PER_MS = 10_000L

    val sharedHttp: OkHttpClient by lazy {
      OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()
    }

    private fun sanitize(value: String) = value.replace(Regex("[\"\\\\,=\\r\\n]"), " ").trim().ifEmpty { "inconnu" }

    /** Vérifie qu'une adresse répond et désigne bien le serveur attendu. */
    fun probe(baseUrl: String, expectedServerId: String, timeoutMs: Long): Boolean {
      val url = "$baseUrl/System/Info/Public".toHttpUrlOrNull() ?: return false
      val client = sharedHttp.newBuilder().callTimeout(timeoutMs, TimeUnit.MILLISECONDS).build()
      return try {
        client.newCall(Request.Builder().url(url).build()).execute().use { r ->
          r.isSuccessful && JSONObject(r.body?.string() ?: "{}").optString("Id") == expectedServerId
        }
      } catch (_: Exception) {
        false
      }
    }

    fun parseSessions(array: JSONArray, ownDeviceId: String): List<SessionSnapshot> {
      val result = ArrayList<SessionSnapshot>()
      for (i in 0 until array.length()) {
        val s = array.optJSONObject(i) ?: continue
        val sessionId = s.str("Id") ?: continue
        val userId = s.str("UserId") ?: continue
        val deviceId = s.str("DeviceId") ?: continue
        if (deviceId == ownDeviceId) continue
        val playState = s.optJSONObject("PlayState")
        result += SessionSnapshot(
          sessionId = sessionId,
          userId = userId,
          userName = s.str("UserName") ?: "—",
          deviceId = deviceId,
          deviceName = s.str("DeviceName") ?: "—",
          client = s.str("Client") ?: "—",
          item = s.optJSONObject("NowPlayingItem")?.let(::parseItem),
          positionMs = playState?.longOrNull("PositionTicks")?.let { it / TICKS_PER_MS },
          isPaused = playState?.optBoolean("IsPaused", false) == true,
          playMethod = playState?.str("PlayMethod"),
        )
      }
      return result
    }

    private fun parseItem(o: JSONObject): ItemInfo? {
      val id = o.str("Id") ?: return null
      val type = o.str("Type") ?: "Unknown"
      val isEpisode = type == "Episode"
      val seriesId = o.str("SeriesId")
      val seriesTag = o.str("SeriesPrimaryImageTag")
      val useSeries = isEpisode && seriesId != null && seriesTag != null
      return ItemInfo(
        itemId = id,
        itemType = type,
        title = o.str("Name") ?: "—",
        seriesName = if (isEpisode) o.str("SeriesName") else null,
        episodeCode = if (isEpisode) formatEpisodeCode(o.intOrNull("ParentIndexNumber"), o.intOrNull("IndexNumber")) else null,
        year = o.intOrNull("ProductionYear"),
        posterItemId = if (useSeries) seriesId!! else id,
        posterTag = if (useSeries) seriesTag else o.optJSONObject("ImageTags")?.str("Primary"),
        runtimeMs = o.longOrNull("RunTimeTicks")?.let { it / TICKS_PER_MS }?.takeIf { it > 0 },
      )
    }
  }

  private val authHeader: String =
    "MediaBrowser Client=\"JellyConnect\", Device=\"${sanitize(settings.deviceName)}\", " +
      "DeviceId=\"${sanitize(settings.deviceId)}\", Version=\"${sanitize(settings.appVersion)}\", Token=\"${sanitize(token)}\""

  private fun get(pathAndQuery: String): Response {
    val request = Request.Builder()
      .url(baseUrl + pathAndQuery)
      .header("Authorization", authHeader)
      .header("Accept", "application/json")
      .build()
    val response = sharedHttp.newCall(request).execute()
    if (response.code == 401) {
      response.close()
      throw UnauthorizedException()
    }
    if (!response.isSuccessful) {
      val code = response.code
      response.close()
      throw IOException("HTTP $code")
    }
    return response
  }

  fun getSessions(): List<SessionSnapshot> =
    get("/Sessions?activeWithinSeconds=960").use { r ->
      parseSessions(JSONArray(r.body?.string() ?: "[]"), settings.deviceId)
    }

  /** Seuil « vu » de Jellyfin (MaxResumePct) et seuil minimal de reprise. */
  fun getResumeThresholds(): Pair<Int, Int> =
    get("/System/Configuration").use { r ->
      val o = JSONObject(r.body?.string() ?: "{}")
      val max = o.optInt("MaxResumePct", PlaybackTracker.DEFAULT_MAX_RESUME_PCT).takeIf { it in 1..100 }
        ?: PlaybackTracker.DEFAULT_MAX_RESUME_PCT
      val min = o.optInt("MinResumePct", 5).coerceIn(0, 100)
      max to min
    }

  /**
   * true si Jellyfin a marqué le média « vu » pour cet utilisateur depuis [sinceMs]
   * (position remise à zéro), ce qui requalifie un arrêt en fin.
   */
  fun wasMarkedPlayed(userId: String, itemId: String, sinceMs: Long): Boolean =
    get("/Items?ids=$itemId&userId=$userId&enableImages=false").use { r ->
      val item = JSONObject(r.body?.string() ?: "{}").optJSONArray("Items")?.optJSONObject(0) ?: return false
      val data = item.optJSONObject("UserData") ?: return false
      val lastPlayed = data.str("LastPlayedDate")?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() }
      data.optBoolean("Played", false) &&
        (data.longOrNull("PlaybackPositionTicks") ?: 0L) == 0L &&
        lastPlayed != null && lastPlayed >= sinceMs
    }

  fun posterBitmap(itemId: String, tag: String?, maxWidth: Int): Bitmap? {
    val url = StringBuilder("/Items/").append(itemId).append("/Images/Primary?maxWidth=").append(maxWidth).append("&quality=85")
    if (tag != null) url.append("&tag=").append(tag)
    return try {
      get(url.toString()).use { r -> r.body?.byteStream()?.use(BitmapFactory::decodeStream) }
    } catch (_: Exception) {
      null
    }
  }

  fun openSocket(listener: WebSocketListener): WebSocket {
    val wsBase = when {
      baseUrl.startsWith("https://") -> "wss://" + baseUrl.removePrefix("https://")
      baseUrl.startsWith("http://") -> "ws://" + baseUrl.removePrefix("http://")
      else -> baseUrl
    }
    // Jeton dans l'en-tête Authorization : Jellyfin récent refuse « api_key » en paramètre (403).
    val deviceId = java.net.URLEncoder.encode(settings.deviceId, "UTF-8")
    val request = Request.Builder().url("$wsBase/socket?deviceId=$deviceId").header("Authorization", authHeader).build()
    return sharedHttp.newWebSocket(request, listener)
  }
}

private fun JSONObject.str(name: String): String? = if (isNull(name)) null else optString(name).takeIf { it.isNotEmpty() }

private fun JSONObject.longOrNull(name: String): Long? = if (has(name) && !isNull(name)) optLong(name) else null

private fun JSONObject.intOrNull(name: String): Int? = if (has(name) && !isNull(name)) optInt(name) else null
