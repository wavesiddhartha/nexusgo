# Play Console — Nexus 1.0.0

Package `me.nexusgo.app`. Category **Communication**. Contains ads: **No**. Designed for children: **No**. Target age: **18 and older**.

Privacy policy URL (must be live before review):

https://nexusgo.me/privacy

Terms:

https://nexusgo.me/terms

The same text is inside the app, under Settings. Deploy the web app before you submit so Play can open the privacy URL.

## Store listing

**App name:** Nexus

**Short description** (80 characters max):

Chat, call, and send files on this Wi-Fi. No account.

**Full description:**

Nexus is for people on the same Wi-Fi.

Open it on two phones. They find each other. Chat, send a voice message, place a voice call, or hand over a file. It goes from one phone to the other. There is no account, no phone number, and no upload to Nexus.

What you can do
• See phones running Nexus on this Wi-Fi
• Send messages and files
• Record a voice message
• Place a voice call
• Set one line under your name

What Nexus does not do
• No signup and no cloud inbox
• No ads and no tracking
• Messages are not end-to-end encrypted. They stay on your Wi-Fi. Use a network you trust.

The microphone is used only when you call or record. A file moves only when you choose it. Received files are saved to Downloads.

## Graphics you still export from a phone

Play will not take the listing without these. Capture them from a release or debug build, black and white, no device frame required.

| Asset | Size |
|---|---|
| App icon | 512×512 PNG |
| Feature graphic | 1024×500 PNG |
| Phone screenshots | at least 2, portrait, shortest side 1080px or more |

Suggested shots: the opening screen, an empty Devices screen, a conversation, Settings.

## App content

| Question | Answer |
|---|---|
| Privacy policy | https://nexusgo.me/privacy |
| Ads | No |
| Sign-in / accounts | No. There is no account to delete. |
| Data deletion link, if the form still asks | https://nexusgo.me/privacy#deletion |
| Government app | No |
| Financial features | No |
| Health | No |
| News | No |
| Designed for children | No |
| Target audience | 18 and older |
| User-generated content / users can communicate | Yes. Messages stay between the phones. You cannot moderate them from a server, because there is no server. |
| Unrestricted internet | The app uses the local network. It does not browse the web. |

Content rating: answer yes to in-app communication and sharing content the user creates. Answer no to violence, sexual content, location sharing, and digital purchases. Expect a Teen or Mature rating because chat is unrestricted. Do not appeal that down.

## Data safety

Nexus does not run analytics, ads, or a backend that receives user data. Play still treats data that travels to another phone as collected.

For each type below: **collected**, **not shared** with third parties, **not processed ephemerally on a server** (there is no server), purpose **App functionality**, required **because the feature needs it**, user can ask for deletion via Erase or uninstall. Encrypted in transit: **No**.

| Type | Notes |
|---|---|
| Name | The name generated on the phone, sent to phones on the same Wi-Fi |
| Messages | Chat text, sent only to the other phone |
| Audio | Calls and voice messages, only while you use them |
| Files and docs | Only files the user picks or receives |
| Device or other IDs | Random id stored on the phone so peers can tell it apart. Not an advertising id. Not sent to Nexus |

Not collected: location, email, phone number, contacts, photos as a library, financial info, health, web history, crash logs, diagnostics.

“Does your app collect or share any of the required user data types?” **Yes** (because peers receive it). “Is all of the user data collected by your app encrypted in transit?” **No**.

## Permissions and the foreground service

Declared because the app uses them:

| Permission | Why |
|---|---|
| INTERNET, network and Wi-Fi state, multicast | Find and reach phones on this Wi-Fi |
| RECORD_AUDIO | Voice calls and voice messages, only after the user starts them |
| POST_NOTIFICATIONS | Message alerts. Asked after the opening screen |
| FOREGROUND_SERVICE and FOREGROUND_SERVICE_CONNECTED_DEVICE | Stay visible on the Wi-Fi while Nexus is open |
| WAKE_LOCK | Keep the local link up during a transfer or call |

Camera is not requested. Storage is not requested. Received files are written through the system Downloads collection.

**Foreground service declaration** (App content → Foreground service permissions):

- Type: **Connected device**
- Why: Nexus keeps this phone visible to other Nexus phones on the same Wi-Fi and delivers messages while the app is in the background. The user sees an ongoing notification, “On this Wi-Fi”, and can leave by leaving the app.

## Build the bundle

From `apps/web/android`, once:

```bash
keytool -genkeypair -v -keystore nexus-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias nexus
cp keystore.properties.example keystore.properties
```

Put the two passwords in `keystore.properties`. That file and the `.jks` stay out of git. Lose the keystore and you cannot ship updates to this listing.

```bash
cd apps/web
pnpm build:android
cd android && ./gradlew bundleRelease
```

Upload `app/build/outputs/bundle/release/app-release.aab`. Choose **Play App Signing** and let Google hold the app signing key. The keystore above is only the upload key.

`versionCode` is 1 and `versionName` is 1.0.0. Raise `versionCode` by 1 for every later upload, in `apps/web/android/app/build.gradle`, and keep `APP_VERSION` in `apps/web/src/legal/copy.ts` in step with `versionName`.
