package fr.jellyconnect.app.monitor

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Serveur et compte surveillés (le jeton est stocké à part, chiffré). */
data class ServerSettings(
  val serverId: String,
  val externalUrl: String,
  val localUrl: String?,
  val userId: String,
  val deviceId: String,
  val deviceName: String,
  val appVersion: String,
)

/** Filtre des notifications par utilisateur Jellyfin (conception §4.3). */
enum class UserFilterMode(val code: String) {
  ALL("all"),
  ONLY("only"),
  EXCEPT("except");

  companion object {
    fun fromCode(code: String?): UserFilterMode = entries.firstOrNull { it.code == code } ?: ALL
  }
}

data class NotificationPrefs(
  val enabled: Boolean = true,
  val types: Map<EventType, Boolean> = DEFAULT_TYPES,
  val userFilter: UserFilterMode = UserFilterMode.ALL,
  val userIds: Set<String> = emptySet(),
) {
  companion object {
    val NOTIFIABLE = listOf(EventType.START, EventType.PAUSE, EventType.RESUME, EventType.FINISH, EventType.STOP)
    val DEFAULT_TYPES: Map<EventType, Boolean> = NOTIFIABLE.associateWith { true }
  }

  fun allows(type: EventType, userId: String): Boolean {
    if (!enabled || types[type] != true) return false
    return when (userFilter) {
      UserFilterMode.ALL -> true
      UserFilterMode.ONLY -> userId in userIds
      UserFilterMode.EXCEPT -> userId !in userIds
    }
  }
}

/**
 * Stockage natif de la configuration du service.
 * Le jeton Jellyfin est chiffré (AES-GCM) avec une clé non exportable du Keystore Android ;
 * il n'est jamais journalisé. Le mot de passe n'est jamais stocké.
 */
class MonitorConfig(context: Context) {
  private val prefs: SharedPreferences =
    context.applicationContext.getSharedPreferences("jellyconnect.monitor", Context.MODE_PRIVATE)

  companion object {
    private const val KEY_ALIAS = "jellyconnect-monitor-token"
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
  }

  // ─── Serveur ──────────────────────────────────────────────────────────

  fun saveServer(settings: ServerSettings, token: String) {
    val encrypted = encrypt(token)
    prefs.edit()
      .putString("serverId", settings.serverId)
      .putString("externalUrl", settings.externalUrl)
      .putString("localUrl", settings.localUrl)
      .putString("userId", settings.userId)
      .putString("deviceId", settings.deviceId)
      .putString("deviceName", settings.deviceName)
      .putString("appVersion", settings.appVersion)
      .putString("token", encrypted)
      .apply()
  }

  fun loadServer(): ServerSettings? {
    val serverId = prefs.getString("serverId", null) ?: return null
    val externalUrl = prefs.getString("externalUrl", null) ?: return null
    val userId = prefs.getString("userId", null) ?: return null
    val deviceId = prefs.getString("deviceId", null) ?: return null
    return ServerSettings(
      serverId = serverId,
      externalUrl = externalUrl,
      localUrl = prefs.getString("localUrl", null),
      userId = userId,
      deviceId = deviceId,
      deviceName = prefs.getString("deviceName", null) ?: "Android",
      appVersion = prefs.getString("appVersion", null) ?: "0",
    )
  }

  fun loadToken(): String? {
    val stored = prefs.getString("token", null) ?: return null
    return try {
      decrypt(stored)
    } catch (_: Exception) {
      null // clé du Keystore perdue (restauration…) : l'utilisateur devra se reconnecter
    }
  }

  /** Déconnexion : efface le jeton et le serveur ; le journal et les préférences sont conservés. */
  fun clearServer() {
    prefs.edit()
      .remove("serverId").remove("externalUrl").remove("localUrl").remove("userId")
      .remove("deviceId").remove("deviceName").remove("appVersion").remove("token")
      .apply()
  }

  // ─── Préférences de notification ─────────────────────────────────────

  fun loadNotificationPrefs(): NotificationPrefs {
    val types = NotificationPrefs.NOTIFIABLE.associateWith { prefs.getBoolean("notify.${it.code}", true) }
    return NotificationPrefs(
      enabled = prefs.getBoolean("notify.enabled", true),
      types = types,
      userFilter = UserFilterMode.fromCode(prefs.getString("notify.userFilter", null)),
      userIds = prefs.getStringSet("notify.userIds", emptySet())?.toSet() ?: emptySet(),
    )
  }

  fun saveNotificationPrefs(p: NotificationPrefs) {
    val editor = prefs.edit().putBoolean("notify.enabled", p.enabled)
    for (type in NotificationPrefs.NOTIFIABLE) editor.putBoolean("notify.${type.code}", p.types[type] ?: true)
    editor.putString("notify.userFilter", p.userFilter.code)
    editor.putStringSet("notify.userIds", HashSet(p.userIds))
    editor.apply()
  }

  // ─── Chiffrement ──────────────────────────────────────────────────────

  private fun secretKey(): SecretKey {
    val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
    (ks.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
    generator.init(
      KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build(),
    )
    return generator.generateKey()
  }

  private fun encrypt(plain: String): String {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, secretKey())
    val iv = cipher.iv
    val data = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
    return Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(data, Base64.NO_WRAP)
  }

  private fun decrypt(stored: String): String {
    val (ivB64, dataB64) = stored.split(":", limit = 2).also { require(it.size == 2) }.let { it[0] to it[1] }
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(128, Base64.decode(ivB64, Base64.NO_WRAP)))
    return String(cipher.doFinal(Base64.decode(dataB64, Base64.NO_WRAP)), Charsets.UTF_8)
  }
}
