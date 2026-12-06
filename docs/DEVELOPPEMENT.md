# JellyConnect : développement

## Environnement

- Windows : Node, JDK 17 (`JAVA_HOME`), Android Studio (SDK, émulateur Medium Phone API 36).
- Lancez npm et Gradle **depuis Windows** : le projet est sous `C:\`, ce qui rend WSL très lent.

## Commandes (depuis `C:\ReactNative8\jellyconnect\mobile`)

| But | Commande |
|---|---|
| Vérifications JS | `npx tsc --noEmit && npx eslint src App.tsx __tests__ && npx jest` |
| Mise en forme | `npx prettier --write __tests__ src App.tsx` |
| Tests Kotlin | `cd android && gradlew.bat :app:testDebugUnitTest` |
| APK signés + livraison | `scripts\construire-apk.ps1` (voir [MISE-A-JOUR.md](MISE-A-JOUR.md)) |
| APK de test (émulateur) | `cd android && gradlew.bat assembleRelease -PjellyconnectDebugSigning` |

Le mode debug (Metro) n'est pas utilisé : on teste avec des APK release, où le JavaScript est embarqué.

## Organisation

```
mobile/
├── android/app/src/main/java/fr/jellyconnect/app/
│   ├── monitor/   service de premier plan, WebSocket + HTTP de secours, PlaybackTracker
│   │              (machine à états), notifications, diagnostic
│   ├── storage/   journal SQLite (lectures, événements, incidents du service)
│   └── bridge/    module React Native « JellyconnectMonitor »
├── src/
│   ├── api/jellyfin/  REST, Playback Reporting (requêtes SQL figées), Jellyfin Enhanced
│   ├── domain/        logique pure testée : activité, historique (fusion, regroupement, %),
│   │                  statistiques, diagnostic
│   ├── hooks/ screens/ components/ navigation/ i18n/ theme/
└── __tests__/         Jest
```

## Règles du projet

- **Sécurité du jeton** :
  - jamais dans une URL : Jellyfin refuse `api_key` (403), le jeton passe dans l'en-tête Authorization, WebSocket compris ;
  - jamais dans les journaux ;
  - stocké dans le Keystore.
- **Événements** : une pause n'est pas un arrêt, un arrêt n'est pas forcément une fin, aucun doublon. Les scénarios correspondants sont couverts par `PlaybackTrackerTest.kt`.
- **Données réelles uniquement** : aucune donnée fictive, aucune notification simulée.
- **Notifications** : Android interdit de relever l'importance d'un canal existant. Pour changer un comportement de bannière, il faut créer un nouvel identifiant de canal et supprimer l'ancien (voir `LEGACY_CHANNELS`).
- **Langues** : français et anglais.
  - Textes de l'interface : `src/i18n/fr.ts` et `src/i18n/en.ts` (même structure, vérifiée par TypeScript).
  - Textes natifs (notifications, canaux) : `res/values/strings.xml` (anglais, par défaut) et `res/values-fr/strings.xml`.
  - Langue par application d'Android via AppCompat (`AppLocale.kt`) ; formats de dates et nombres : `src/i18n/locale.ts`.
  - Toute nouvelle chaîne s'ajoute dans les deux langues.
- **Signature** : la clé et ses mots de passe ne sont jamais dans le projet.
