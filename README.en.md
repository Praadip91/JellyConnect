# JellyConnect

*Français : [README.md](README.md).*

<img src="docs/icone-jellyconnect.png" alt="JellyConnect icon" width="96" align="right">

**JellyConnect** is an Android app for Jellyfin server admins. It lets you keep an eye on your server from your phone:

- **who is watching what, live**: poster, user, device, progress, pause, direct play / direct stream / transcoding;
- **notifications** when someone starts, pauses, resumes, finishes or stops playing something;
- **history** with the percentage watched for each play;
- **statistics**: watch time, user rankings, most-watched movies and shows, hours, devices, playback methods.

The app connects **directly to your Jellyfin server**. There is no extra server or cloud service, and no account to create.

The interface is available in **English and French**.

## Requirements

| Item | Purpose |
|---|---|
| Android 8.0 or later | Tested on Android 16 (emulator) and a Samsung Galaxy Z Flip 5 |
| Jellyfin server with an **administrator** account | Live sessions, users. Tested with Jellyfin 10.11 and 12.4 |
| **Playback Reporting** plugin | History and statistics (required for these screens) |
| **Jellyfin Enhanced** plugin (optional) | Extra source for the exact percentage watched |

An administrator account is needed because only admins can see the sessions of every user.

## Installation

JellyConnect is distributed as an APK file. Pick the one that matches your phone:

| File | Phones |
|---|---|
| `jellyconnect-<version>-arm64-v8a.apk` | Almost all recent phones (recommended) |
| `jellyconnect-<version>-armeabi-v7a.apk` | Older 32-bit phones |
| `jellyconnect-<version>-universel.apk` | Any phone (larger file) |

1. Copy the APK to your phone and open it.
2. If Android asks, allow installing apps from this source.
3. Each release comes with a `SHA256SUMS.txt` file, so you can check that the APK was not altered.

**Updating:** install the new APK over the old one. Do not uninstall first: your sign-in, journal and settings are kept.

## First launch

1. **Sign in**:
   - your server's remote address (`https://…`), to follow it when you are away from home;
   - a local address (`http://192.168.x.x:8096`), used automatically when you are at home;
   - at least one of the two is required. With only a local address, monitoring works only while the phone is on the same network as the server;
   - an administrator username and password.
2. **Notifications**: accept Android's permission request.
3. **Battery**: Settings → Background monitoring → **Disable optimization**.
   - On Samsung phones, also open the app info → Battery → **Unrestricted**.
   - Then go to Android Settings → Battery → Background usage limits → **Never sleeping apps** and add JellyConnect.
   - Without this, One UI may stop the monitoring.
4. **Banners**: Settings → Background monitoring → Diagnostics and usage → **Playback notifications**.
   - Each category should show "Banner + sound".
   - If not, tap it, choose "Alert" and turn on "Show as pop-up".

## Language

Settings → App → **Language**:

- **Phone language** (default): French on a French phone, English otherwise;
- **Français**;
- **English**.

The change applies immediately, notifications included. On Android 13 and later, the same setting is also in Android Settings → Apps → JellyConnect → Language.

The "Recent events" lines on the home screen (for example "… is online from …") are written by Jellyfin itself, in the **server's** language. JellyConnect shows them as they are.

## Notifications

| Event | When |
|---|---|
| Start | A play starts. A play that picks up again after a stop of at least 1 minute is shown as "… resumed …" with the percentage |
| Pause / Resume | A pause or resume lasting at least 3 seconds. Very short pauses are ignored |
| End | The play stops past Jellyfin's "played" threshold (90% by default) |
| Stopped | The play stops before that threshold. The notification shows the percentage reached |

- A pause is never treated as a stop.
- A stop only counts as an end when the threshold is reached.
- Each event is notified only once.
- After a long phone outage (over 10 minutes), old events are recorded in the journal without a notification.

You can choose which event types notify you, and filter by user: all, only some users, or everyone except some users.

## How it works

- A small Android **foreground service** watches the server. It shows a permanent, discreet notification ("JellyConnect is monitoring Jellyfin"), which Android requires.
- It uses Jellyfin's real-time WebSocket, with periodic polling as a fallback.
- While something is playing on the server, Jellyfin sends about 10 MB per hour. When nothing is playing, traffic is close to zero.
- **Diagnostics and usage** (Settings → Background monitoring) shows the real counters: CPU time, wake lock, data received, notification status, and an incident log.

## Privacy and security

- **Your password is never stored.** JellyConnect keeps only a Jellyfin access token, encrypted in the Android Keystore.
- The token is always sent in the authorization header, never in a URL, and never written to logs.
- **The local journal** (SQLite) stays on your phone. Uninstalling the app deletes it.
- **Sign out** revokes the token in Jellyfin and deletes it from the phone.
- **`http://` addresses** are accepted only for local network addresses. A public address must use `https://`.
- No analytics, no ads, no third-party service: the app only talks to your Jellyfin server.

## Troubleshooting

| Symptom | What to check |
|---|---|
| No more notifications | Diagnostics: is the service running? Battery settings above; "Server unreachable" incidents |
| Notification without a banner | Diagnostics → Playback notifications |
| "Session expired" | The token was revoked in Jellyfin: sign in again |
| Empty history | Settings → Plugins: Playback Reporting must be "Active" |
| "Jellyfin server error" when signing in | Try signing in to the Jellyfin web interface in a private window with the same account. If that also fails, the problem is on the server. Check the Jellyfin logs; signing in with another admin account may work around it |

## Building from source

The app is built with React Native (TypeScript) and a native Kotlin monitoring service.

- Developer documentation is in French: [docs/DEVELOPPEMENT.md](docs/DEVELOPPEMENT.md) and [docs/MISE-A-JOUR.md](docs/MISE-A-JOUR.md).
- Interface text lives in `mobile/src/i18n/en.ts` and `fr.ts`.
- Native text (notifications) lives in `mobile/android/app/src/main/res/values/strings.xml` (English) and `values-fr/strings.xml` (French).

## License

JellyConnect is free software, released under the [GNU General Public License v3.0](LICENSE). It is an independent project, not affiliated with the Jellyfin project.
