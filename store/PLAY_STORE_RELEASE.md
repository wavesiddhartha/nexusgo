# Play Store release — NexusGo 1.0.0

Package `me.nexusgo.app`. versionCode **1**. versionName **1.0.0**. Target SDK **37**. Category **Communication**. Ads **No**. Children **No**.

You still have to do these yourself. This repo cannot create a Play Console account, and it must not contain your upload key.

## Decisions

**Same Wi-Fi, no cloud.** Phones discover each other with a UDP broadcast on port 47821 and then talk over a direct TCP socket. The Android app does not use the signaling server in `apps/signaling`. Chat, files, and voice messages work with no internet. The older browser WebRTC client is still in the repo. It is not what this Play build ships.

**Identity.** The first launch creates a P-256 key in private app storage and an anime-style name. The device id is the first 16 hex characters of SHA-256 of the public key, so it cannot drift away from the key. The face is drawn from that id, so a rename does not change it. Names can be changed. The new name is signed by the same key. Peers who already know the phone show “Hinata is now Gojo” and keep the old thread. A beacon with the same id but a different key is rejected. A replay of an old beacon is rejected because each announcement has a counter. Someone can still choose the same display name. They get a different face and cannot enter this phone’s chats.

Known phones and message history are stored on the device. Leaving the Wi-Fi does not delete the person. Messages sent while they are gone wait on the phone and go out when the link returns.

**Calls.** Live voice and video calls are not in this version. The previous call button depended on WebRTC and a public STUN server, and it already failed closed on many home networks (“audio could not start”). A call control that often fails is worse than leaving it out. Voice messages cover talking. The microphone permission is only for those recordings.

**Files.** Files are sent in chunks, can resume from the last byte, and can be cancelled. The chat shows progress, speed, and time remaining. Photos and videos get a preview. Received files are saved with the system Downloads collection. No storage permission.

## Before you upload

1. Create a [Play Console](https://play.google.com/console) developer account (the one-time Google fee). This cannot be done from the repo.
2. Publish the privacy policy and terms so these URLs load in a browser. Play checks the privacy URL.
   - https://nexusgo.me/privacy
   - https://nexusgo.me/terms
   - The same text is in the app (Settings) and in `store/privacy-policy.md` and `store/terms.md`. Deploy `apps/web` (the `/privacy` and `/terms` pages) or host those pages anywhere and use that URL instead. Contact on the policy is contactwithworth@gmail.com.
3. Create the upload key. Do this on your own machine. Do not use the `--ci` flag for a store upload.

```bash
cd apps/web/android
./create-upload-keystore.sh
```

That writes `nexus-upload.jks` and `keystore.properties`. Both are gitignored. Keep the keystore offline. If you lose it, you cannot update this listing. In Play Console, turn on **Play App Signing** and let Google hold the app signing key. The keystore above is only the upload key.

## JDK

The Android project compiles as Java 21. Install JDK 21 or newer before Gradle. JDK 17 stops with `invalid source release: 21`. Check with `java -version`.

`pnpm build:android` does not download fonts. Outfit, DM Sans, and DM Mono are the SIL Open Font License files in `apps/web/src/fonts`, loaded with `next/font/local`.

## Build the bundle

```bash
cd apps/web
pnpm build:android
cd android
./gradlew bundleRelease
```

Upload:

`apps/web/android/app/build/outputs/bundle/release/app-release.aab`

`build:android` exports the static app and runs `npx cap sync android`. Raise `versionCode` by 1 in `apps/web/android/app/build.gradle` for every later upload, and keep `APP_VERSION` in `apps/web/src/legal/copy.ts` equal to `versionName`.

A CI machine without your upload key can still prove the release build with a throwaway key:

```bash
cd apps/web/android
./create-upload-keystore.sh --ci
cd ..
pnpm build:android
cd android && ./gradlew bundleRelease
```

Delete that `nexus-upload.jks` afterwards. Never upload the CI key.

## Store listing

Copy the text from `store/listing.md`.

Graphics, already in this folder:

| File | Size |
|---|---|
| `store/icon-512.png` | 512×512 |
| `store/feature-graphic.png` | 1024×500 |
| `store/screenshots/*.png` | phone, 1080×1920 |

The in-app icon is the adaptive icon (`ic_launcher`). The 512px file is the Play Console hi-res icon.

## App content

| Question | Answer |
|---|---|
| Privacy policy | https://nexusgo.me/privacy |
| Ads | No |
| Sign-in / accounts | No. Nothing to delete on a server. |
| Data deletion | https://nexusgo.me/privacy#deletion |
| Government, financial, health, news | No |
| Designed for children | No |
| Target audience | 18 and older |
| User-generated content / users can communicate | Yes. Messages stay between the phones. There is no server to moderate them. |
| Unrestricted web | No. The app uses the local network. |

Content rating: use `store/content-rating.md`. Do not appeal a Teen or Mature result down. Chat is unrestricted.

Data safety: use `store/data-safety.md`.

## Permissions to declare

| Permission | Why |
|---|---|
| INTERNET | Android WebView. The chat itself does not contact a server. |
| ACCESS_NETWORK_STATE, ACCESS_WIFI_STATE, CHANGE_WIFI_MULTICAST_STATE | See this Wi-Fi and receive discovery broadcasts |
| NEARBY_WIFI_DEVICES (`neverForLocation`) | Android 13+ nearby-device discovery. Not used for location. |
| POST_NOTIFICATIONS | Message and file alerts. Asked after the opening screen. Android 13+. |
| FOREGROUND_SERVICE, FOREGROUND_SERVICE_CONNECTED_DEVICE | Stay reachable on this Wi-Fi while the app is in the background |
| WAKE_LOCK | Keep the CPU up during a file transfer |
| RECORD_AUDIO | Voice messages, only after the user taps the microphone |

Not requested: location, camera, contacts, read/write external storage. Received files go through the Downloads collection.

**Foreground service declaration** (App content → Foreground service permissions):

- Type: **Connected device**
- Why: NexusGo keeps this phone visible to other NexusGo phones on the same Wi-Fi and delivers messages while the app is in the background. The user sees an ongoing notification, “On this Wi-Fi”.

Notification channels: Messages (high), Files (default), On this Wi-Fi (low, ongoing).

## Submit

1. Create the app in Play Console with package `me.nexusgo.app`.
2. Upload the AAB to an internal testing track first.
3. Fill the listing, graphics, privacy URL, data safety, content rating, and the foreground-service form.
4. Install the internal build on two phones on the same Wi-Fi. Confirm they find each other with the internet off, that a force-stop and reopen keeps the name, and that a queued message arrives when the other phone returns.
5. Promote to production when that passes.
