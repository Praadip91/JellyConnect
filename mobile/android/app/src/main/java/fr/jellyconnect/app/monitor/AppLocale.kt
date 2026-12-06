package fr.jellyconnect.app.monitor

import android.app.LocaleManager
import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.os.Build
import android.os.LocaleList
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat

/**
 * Langue de l'application (langue par application d'Android, via AppCompat).
 * Choix vide = langue du téléphone ; ressources par défaut en anglais, values-fr en français.
 */
object AppLocale {
  val SUPPORTED = setOf("fr", "en")

  /** Choix enregistré : "" (téléphone), "fr" ou "en". */
  fun choice(): String {
    val locales = AppCompatDelegate.getApplicationLocales()
    if (locales.isEmpty) return ""
    val lang = locales[0]?.language ?: return ""
    return if (lang in SUPPORTED) lang else ""
  }

  /** À appeler sur le fil principal. */
  fun apply(choice: String) {
    val list = if (choice in SUPPORTED) LocaleListCompat.forLanguageTags(choice) else LocaleListCompat.getEmptyLocaleList()
    AppCompatDelegate.setApplicationLocales(list)
  }

  /** Contexte de l'application, pour lire la vraie langue du téléphone (Android 13+). */
  @Volatile private var appContext: Context? = null

  fun init(context: Context) {
    appContext = context.applicationContext
  }

  /**
   * Langue du téléphone. Sur Android 13+, Resources.getSystem() dans le processus reflète
   * encore la langue de l'application juste après un changement : LocaleManager donne la vraie.
   */
  private fun systemLocales(): LocaleList {
    val ctx = appContext
    if (ctx != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ctx.getSystemService(LocaleManager::class.java)?.let { return it.systemLocales }
    }
    return Resources.getSystem().configuration.locales
  }

  private fun effectiveLocales(): LocaleList {
    val app = AppCompatDelegate.getApplicationLocales()
    return if (app.isEmpty) systemLocales() else LocaleList.forLanguageTags(app.toLanguageTags())
  }

  /** Étiquette de la langue effective, ex. « fr-FR », « en-GB ». */
  fun effectiveTag(): String = effectiveLocales()[0]?.toLanguageTag() ?: "en"

  /**
   * Contexte dont les ressources suivent la langue choisie, même juste après un changement
   * (avant que la configuration du processus soit mise à jour) et dans le service.
   */
  fun localized(context: Context): Context {
    if (appContext == null) init(context)
    val config = Configuration(context.resources.configuration)
    config.setLocales(effectiveLocales())
    return context.createConfigurationContext(config)
  }
}
