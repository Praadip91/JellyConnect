package fr.jellyconnect.app

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import fr.jellyconnect.app.bridge.MonitorPackage
import fr.jellyconnect.app.monitor.AppLocale

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Module natif du service de surveillance (journal, préférences, état).
          add(MonitorPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    AppLocale.init(this)
    loadReactNative(this)
  }
}
