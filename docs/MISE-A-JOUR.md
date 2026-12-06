# JellyConnect : installer et mettre à jour

## Une seule fois : la clé de signature

Android n'accepte une mise à jour que si elle est signée avec **la même clé** que la version installée. Cette clé est donc le bien le plus précieux du projet : **sans elle, plus aucune mise à jour n'est possible**, il faudrait désinstaller et repartir de zéro.

1. Ouvrez PowerShell dans `C:\ReactNative8\jellyconnect`.
2. Lancez :
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\creer-cle-signature.ps1
   ```
3. Choisissez un mot de passe : 8 caractères minimum, caractères ASCII visibles uniquement (pas d'accent ni d'espace). Notez-le dans votre gestionnaire de mots de passe.

Le script :
- crée la clé `C:\Users\<vous>\.jellyconnect\jellyconnect-release.jks`, hors du projet ;
- ajoute 4 lignes `JELLYCONNECT_*` à la fin de `C:\Users\<vous>\.gradle\gradle.properties` (le reste du fichier n'est pas touché) ;
- ne remplace jamais une clé existante.

4. **Sauvegardez immédiatement** `jellyconnect-release.jks` sur une clé USB ou un cloud personnel, avec son mot de passe à part.

**Restaurer la clé** (nouveau PC, réinstallation de Windows) :
- recopiez le fichier `.jks` dans `C:\Users\<vous>\.jellyconnect\` ;
- ajoutez à la main ces lignes dans `C:\Users\<vous>\.gradle\gradle.properties` :
  ```properties
  JELLYCONNECT_STORE_FILE=C:/Users/<vous>/.jellyconnect/jellyconnect-release.jks
  JELLYCONNECT_STORE_PASSWORD=<mot de passe>
  JELLYCONNECT_KEY_ALIAS=jellyconnect
  JELLYCONNECT_KEY_PASSWORD=<mot de passe>
  ```
  Si le mot de passe contient `\`, doublez-le (`\\`).

## Construire une version

```powershell
powershell -ExecutionPolicy Bypass -File scripts\construire-apk.ps1
```

Le script :
1. lance toutes les vérifications : TypeScript, ESLint, tests JavaScript et tests Kotlin. Il s'arrête à la première erreur ;
2. construit les APK signés ;
3. les copie dans `livraison\<version>\` avec leurs empreintes `SHA256SUMS.txt`.

| Fichier | Pour |
|---|---|
| `jellyconnect-<version>-arm64-v8a.apk` (≈ 30 Mo) | Samsung Z Flip 5 et téléphones de moins de 8 ans |
| `jellyconnect-<version>-universel.apk` (≈ 80 Mo) | N'importe quel appareil, en cas de doute |
| `-armeabi-v7a`, `-x86`, `-x86_64` | Vieux téléphones 32 bits, émulateurs |

Si la clé est absente, la construction s'arrête avec le message « Cle de signature Jellyconnect absente ». Pour un simple essai sur l'émulateur, `gradlew.bat assembleRelease -PjellyconnectDebugSigning` produit des APK `…-test-…`, signés avec la clé de débogage. **Ne les installez jamais sur le téléphone** : la signature ne correspondrait plus.

## Première installation de la version signée (passage depuis les versions de test 0.x)

Les versions 0.x étaient signées avec la clé de débogage. Android refuse d'installer la 1.0.0 par-dessus. Il faut donc, **une seule fois** :

1. Dans JellyConnect : Paramètres → **Se déconnecter**. Le jeton est révoqué dans Jellyfin, sans laisser d'appareil orphelin dans le tableau de bord.
2. Désinstallez JellyConnect.
   - Cela efface le journal local : chronologies des pauses et reprises passées, préférences de notifications.
   - L'historique Playback Reporting reste sur le serveur.
3. Copiez `jellyconnect-1.0.0-arm64-v8a.apk` sur le téléphone, ouvrez-le et autorisez l'installation depuis cette source si Android le demande.
4. Reconnectez-vous, puis refaites les réglages décrits dans le [guide d'utilisation](GUIDE-UTILISATEUR.md#premier-lancement) :
   - autorisation des notifications ;
   - batterie ;
   - Samsung « jamais en veille ».

## Mettre à jour (versions suivantes)

**Côté développement :**
1. Augmentez la version, aux deux endroits :
   - `mobile/android/app/build.gradle` : `versionCode` (entier, **toujours supérieur** au précédent) et `versionName` (ex. `1.0.1`) ;
   - `mobile/src/config.ts` : `APP_VERSION`, identique à `versionName`.
2. Lancez `scripts\construire-apk.ps1`.

**Sur le téléphone :**
1. Copiez le nouvel APK `arm64-v8a` sur le téléphone et ouvrez-le. **Ne désinstallez pas l'ancienne version** : l'installation se fait par-dessus.
2. Rien d'autre à faire, car tout est conservé : connexion, journal, préférences.
   - La surveillance redémarre seule après l'installation.
   - Vous pouvez le vérifier dans Diagnostic, où l'origine du démarrage indique « Mise à jour de l'application ».

Si Android affiche « Application non installée » ou « conflit de package », l'APK a été signé avec une autre clé : c'est un APK `-test-`, ou la clé a été recréée. Ne désinstallez pas : retrouvez la bonne clé et reconstruisez.

## Mise à jour de Jellyfin

Rien à faire côté JellyConnect pour une mise à jour mineure de Jellyfin (12.4.x).

Après une mise à jour majeure, vérifiez dans JellyConnect → Paramètres :
- **Extensions** : Playback Reporting doit être « Active » ;
- **Diagnostic** : pas d'incident « Session refusée ».

Si Jellyfin a révoqué les sessions, JellyConnect demande de se reconnecter.
