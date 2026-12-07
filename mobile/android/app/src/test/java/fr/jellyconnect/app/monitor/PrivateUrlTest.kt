package fr.jellyconnect.app.monitor

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PrivateUrlTest {
  @Test
  fun adressesLocales() {
    assertTrue(isPrivateUrl("http://192.168.1.50:8096"))
    assertTrue(isPrivateUrl("http://10.0.0.2"))
    assertTrue(isPrivateUrl("http://172.20.1.1:8096/jellyfin"))
    assertTrue(isPrivateUrl("http://nas.local:8096"))
  }

  @Test
  fun adressesPubliques() {
    assertFalse(isPrivateUrl("https://jellyfin.example.com"))
    assertFalse(isPrivateUrl("http://172.32.0.1"))
    assertFalse(isPrivateUrl(""))
  }
}
