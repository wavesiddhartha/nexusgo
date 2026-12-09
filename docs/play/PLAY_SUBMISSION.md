# NexusGo — Google Play submission kit

One file with everything needed to put NexusGo on Google Play: links, IDs, assets, copy-paste text and form answers.
> **Hinglish:** Ye ek hi file hai. Upar se neeche follow karo, har field ka answer yahin hai — bas copy-paste karna hai.

Prepared 9 December 2026 from commit `fd77dbd` (branch `cursor/nexusgo-play-ready-a4d0`).

---

## 0. Quick facts (IDs and links)

| Item | Value |
|---|---|
| App name | **NexusGo** |
| Package name (application ID) | **`me.nexusgo.app`** (permanent; it can never change after the first upload) |
| versionCode / versionName | **1** / **1.0.0** |
| targetSdk / minSdk / compileSdk | **37** / 26 (Android 8.0) / 37. Play requires target **≥ 36** for new apps since 31 Aug 2026 |
| Release file (AAB) | Mac: `~/nexusgo-release/nexusgo-1.0.0-1.aab` (2,448,271 bytes)<br>Box copy: `/workspace/nexus-release/nexusgo-1.0.0-1.aab` |
| AAB SHA-256 | `d0a04cd4f741a19d3f29852a3560d55f9a006ba86e3acbac44d9b6785b339c64` |
| Upload keystore | Mac: `~/nexusgo-release/upload-keystore.jks` (PKCS12, alias `nexusgo-upload`, RSA 4096, valid until 2054) |
| Keystore password | In `~/nexusgo-release/keystore-credentials.txt` (chmod 600). **Not written here on purpose.** |
| Upload certificate SHA-256 | `4A:5E:92:03:22:17:0E:2B:99:E2:B1:65:1C:FA:22:71:EF:9E:86:62:0E:BA:ED:7B:41:5A:40:FF:C0:CF:56:0E` |
| Privacy policy URL (live now, verified HTTP 200) | **https://nexusgo-web-git-cursor-nex-7fcd57-siddharthas-projects-e9e85e98.vercel.app/privacy** |
| Privacy policy URL (final, after PR #2 is merged and deployed) | https://nexusgo.me/privacy (returns 404 until then) |
| Backup privacy URL (public GitHub) | https://github.com/wavesiddhartha/nexusgo/blob/cursor/nexusgo-play-ready-a4d0/docs/play/privacy-policy.md |
| Terms (live now) | https://nexusgo-web-git-cursor-nex-7fcd57-siddharthas-projects-e9e85e98.vercel.app/terms |
| Website | https://nexusgo.me |
| Contact email | **contactwithworth@gmail.com** |
| App icon 512×512 | `docs/play/icon-512.png` |
| Feature graphic 1024×500 | `docs/play/feature-graphic-1024x500.png` |
| Phone screenshots 1080×1920 (7) | `docs/play/screenshots/01-chat.png` … `07-block-report.png` |

> **Hinglish:** Package name `me.nexusgo.app` baad mein kabhi change nahi hoga, isliye isi ko rakhna.

---

## 1. Create the developer account (one time)

1. Open **https://play.google.com/console/signup** and sign in with the Google account that should own the app.
2. Choose the account type:
   - **Personal**: fastest. New personal accounts **must run a closed test with at least 12 testers for 14 days in a row** before production (see section 5).
   - **Organization**: needs a D-U-N-S number and a registered business, and is not subject to the 12-tester rule.
3. Pay the **US$25** one-time registration fee.
4. Complete **identity verification**: legal name, address and a government ID. Personal accounts also need to verify the phone number and email, and Play may ask for proof that you own an Android device (the Play Console mobile app). Verification can take a few days.
5. Set the **developer name** shown on Play (for example "NexusGo" or your name) and the **contact email** `contactwithworth@gmail.com`.

> **Hinglish:** Identity verification mein 1–3 din lag sakte hain. Pehle ye kar lo, baaki kaam saath mein chalta rahega.

---

## 2. Create the app

Play Console → **Home → Create app**:

| Field | Answer |
|---|---|
| App name | `NexusGo` |
| Default language | **English (United States) – en-US** |
| App or game | **App** |
| Free or paid | **Free** (this can never be changed to paid later) |
| Declarations | Tick Developer Program Policies and US export laws |

---

## 3. Play App Signing and the first upload

1. Go to **Test and release → Testing → Closed testing** (or **Internal testing** for a first private check) → **Create new release**.
2. Under **App integrity / Play App Signing**, keep the default: **"Let Google create and manage my app signing key"**. Google keeps the real signing key. Our keystore is only the **upload key**.
3. Upload **`nexusgo-1.0.0-1.aab`**. Play checks that it is signed with the upload key whose SHA-256 is listed in section 0.
4. Release name: `1.0.0 (1)`.
5. Release notes (paste exactly):

```
<en-US>
First release of NexusGo.
• Chat, voice messages and files with phones on the same Wi-Fi — no account, no internet needed
• Rooms for everyone nearby
• Share by QR: send a file to any phone with a browser
• Hotspot mode when there is no router
• Leaves no trace: messages delete themselves after 1 hour, 24 hours or when the app closes
</en-US>
```

6. **Back up the upload keystore NOW.** Copy `~/nexusgo-release/upload-keystore.jks` **and** `keystore-credentials.txt` to two safe places, such as an encrypted USB drive and a password manager. If the upload key is lost, you can ask Google for an upload-key reset (Play Console → App integrity → "Request upload key reset"), but that takes days. **Never commit the keystore to git.**

> **Hinglish:** Keystore aur password ka backup do jagah rakho. Ye kho gaya to har update atak jayega.

How to rebuild the AAB later (from the repo, using committed code only):
```bash
cd ~/Developer/nexusgo-pr2/apps/web && pnpm build:android
cd android && NEXUSGO_KEYSTORE_PROPERTIES=$HOME/nexusgo-release/keystore.properties ./gradlew clean bundleRelease
# output: apps/web/android/app/build/outputs/bundle/release/app-release.aab
```
For every update, raise `versionCode` (and `versionName`) in `apps/web/android/variables.gradle` / `app/build.gradle`.

---

## 4. Store listing — Grow users → Store presence → Main store listing

| Field | Value |
|---|---|
| App name (≤30) | `NexusGo` |
| Short description (≤80) | see below (76 chars) |
| Full description (≤4000) | see below (1735 chars) |
| App icon | `docs/play/icon-512.png` (512×512 PNG, full-bleed square; Play rounds the corners itself) |
| Feature graphic | `docs/play/feature-graphic-1024x500.png` |
| Phone screenshots | All 7 from `docs/play/screenshots/`, in number order |
| Tablet screenshots | Optional; skip for now |
| Video | Optional; skip |

**Short description** (copy this line):
```
Chat and send files to phones on your Wi-Fi. No account, no internet needed.
```

**Full description** (copy everything inside the box):
```
NexusGo is for the people already on your Wi-Fi.

Open it on two phones and they find each other. Chat, send a voice message, or hand over a file of any size. It goes straight from one phone to the other: no account, no phone number, no cloud, no NexusGo server. Messaging works with the internet switched off.

WHAT YOU CAN DO
• See phones running NexusGo on the same Wi-Fi, automatically
• Messages with delivered and seen ticks, reactions and replies
• Voice messages
• Send files of any size with progress, speed and time left; big transfers resume after a Wi-Fi drop
• Rooms: one chat for everyone nearby, like a class, an office or a trip
• Share by QR: send a file to any phone with a browser, no app needed on the other side
• Hotspot mode: no router? One phone makes a local hotspot and the others join
• Link previews for links you send
• Leaves no trace: messages and received copies delete themselves after 1 hour, 24 hours or when the app closes
• Data saved: see how much mobile data you saved by sending over Wi-Fi
• Quick share tile and home-screen widget
• Block and report anyone

PRIVATE BY DESIGN
• No sign-up, no phone number, no email
• No ads, no analytics, no tracking
• Your chats stay on your phone. Delete everything any time from Profile
• Each phone keeps its own key, so a reconnect is still the same person and another phone can't pretend to be you

GOOD TO KNOW
• Both phones need NexusGo and the same Wi-Fi (or NexusGo's Hotspot mode)
• The local link is not end-to-end encrypted. Use Wi-Fi networks you trust
• The microphone is used only while you record a voice message. Files move only when you pick them, and received files are saved to Downloads

Questions or feedback: contactwithworth@gmail.com
```

### Store settings (Store presence → Store settings)

| Field | Value |
|---|---|
| App category | **Communication** |
| Tags (choose up to 5 from Play's list) | Pick the closest of: *Messaging*, *File transfer / File sharing*, *Chat*, *Local network*, *Offline* (Play only offers tags from its own list) |
| Contact email | `contactwithworth@gmail.com` |
| Phone | Leave empty (optional) |
| Website | `https://nexusgo.me` |
| External marketing | Default |

### Countries and pricing
Free, all countries (Test and release → Production → Countries/regions → **Add all**).

---

## 5. Testing tracks and the 12 testers / 14 days rule

**Rule (official):** if your **personal** developer account was created after 13 November 2023, you must run a **closed test with at least 12 testers who stay opted in for the last 14 days continuously** before you can apply for production access. After that you answer a short questionnaire, and Google says review usually takes **7 days or less**.
Source: https://support.google.com/googleplay/android-developer/answer/14151465

Steps:
1. **Internal testing** (optional, instant): add your own Gmail and check that the app installs from Play.
2. **Closed testing → Create track** (for example "Alpha"):
   - Testers: create an **email list** with ≥12 (aim for 15–20) Gmail addresses of friends and family, or use a Google Group.
   - Upload the same AAB (or promote it from internal testing), then **Send for review**.
   - Share the **opt-in link** (Closed testing → Testers → "Copy link"). Each tester must open it, tap **Become a tester**, and **install** from Play.
   - Keep everyone opted in for **14 full days**. If someone drops out, the count can go below 12. Ask testers to actually use it: two phones on one Wi-Fi, send a message and a file.
3. After 14 days: **Dashboard → Apply for production**, answer the questions (who tested, what feedback came in and what changed), and wait for approval.
4. **Production → Create release →** promote the tested release, choose **Countries: all**, and use a **staged rollout of 20%** at first.

> **Hinglish:** 12 log (better 15–20) chahiye jo 14 din tak tester bane rahein aur app install rakhein. Friends/family ki Gmail list bana lo. 14 din pura hone se pehle production apply nahi hoga.

---

## 6. App content (Policy and programs → App content) — every answer

### 6.1 Privacy policy
`https://nexusgo-web-git-cursor-nex-7fcd57-siddharthas-projects-e9e85e98.vercel.app/privacy`
(Switch it to `https://nexusgo.me/privacy` once PR #2 is merged and deployed; that URL returns 404 today.)

### 6.2 App access
**"All functionality is available without any special access."** There is no login. Note for reviewers (if a text field is offered): *"No account is needed. Messaging needs two phones with NexusGo on the same Wi-Fi network. With one phone, use Share by QR (attach → File → QR) and open the link in any browser on the same Wi-Fi."*

### 6.3 Ads
**No, my app does not contain ads.**

### 6.4 Content rating (IARC questionnaire)
- Email: `contactwithworth@gmail.com`. Category: **"All other app types"** (or "Social / Communication" if offered).
- Violence, fear, sexuality, nudity, profanity/crude humor, drugs/alcohol/tobacco, gambling or simulated gambling: **No** to all (the app itself contains none).
- **Does the app allow users to interact or exchange content with other users?** **Yes** (chat, voice and files with people on the same Wi-Fi).
- Does the app share the user's current physical location with other users? **No**.
- Does the app allow users to purchase digital goods? **No**.
- Is the app a web browser or search engine / unrestricted internet access? **No**.
- Is it primarily a news or educational product? **No**.
- Expected result: low age rating (Everyone / PEGI 3 or similar) with the interactive element **"Users Interact"**.

### 6.5 Target audience and content
- Target age groups: **13–15, 16–17, 18 and over**. Do **not** select any group under 13 (the privacy policy says the app is not for children under 13).
- Could the app unintentionally appeal to children? **No**.
- Store presence: no "Teacher Approved".

> UGC (user content) note: chat apps must let users **block and report**. NexusGo has **Block** and **Report** in each contact sheet (screenshot 07). Report opens an email to contactwithworth@gmail.com with the device IDs. Answer that reports go to that email, and reply to them.

### 6.6 News app
**No.**

### 6.7 COVID-19 contact tracing / status
**My app is not a publicly available COVID-19 contact tracing or status app.**

### 6.8 Data safety (question by question)
How to read it: Google counts *any* data that leaves the phone as "collected", even when it goes directly to another user and never to us. Declaring it honestly is the safe choice; claiming "no data collected" for a chat app is a common reason for rejection.

**Overview**
1. Does your app collect or share any of the required user data types? **Yes**.
2. Is all of the user data collected by your app encrypted in transit? **No** (the local Wi-Fi link is not encrypted; the privacy policy says so).
3. Which ways can users request their data be deleted? **"Other"**: in the app (Profile → *Delete all my data*) and by uninstalling. There is no account. Optional web/email: `contactwithworth@gmail.com`.
   - Account deletion URL: **not required** (the app has no accounts).

**Data types: tick these, set each to Collected = Yes and Shared = No**

| Category → type | Collected | Shared | Ephemeral? | Required or optional | Purpose |
|---|---|---|---|---|---|
| Personal info → **Name** (display name) | Yes | No | No | Required | App functionality |
| Messages → **Other in-app messages** | Yes | No | No | Optional (user chooses to send) | App functionality |
| Photos and videos → **Photos**, **Videos** | Yes | No | No | Optional | App functionality |
| Audio → **Voice or sound recordings** | Yes | No | No | Optional | App functionality |
| Files and docs → **Files and docs** | Yes | No | No | Optional | App functionality |
| Device or other IDs → **Device or other IDs** (random device key used to find nearby phones) | Yes | No | No | Required | App functionality |

**Do NOT tick:** Location, Financial info, Health, Contacts, Calendar, App activity, Web browsing, App info and performance (no crash reporting), Advertising ID.
- *Shared = No* because every transfer is started by the user and goes to the person they chose (Google's "user-initiated action" exception).
- Link previews: the sender's phone visits a link the user typed. This is a user-initiated request to that website, not collection by us.
- **Advertising ID** (App content → Advertising ID): **No**, the app does not use an advertising ID (no AD_ID permission in the manifest).

### 6.9 Government apps
**No.**

### 6.10 Financial features
**My app doesn't provide any financial features.**

### 6.11 Health
**My app does not have any health features.**

### 6.12 Foreground service permissions (required: targetSdk 37 ≥ Android 14)
The manifest declares `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_CONNECTED_DEVICE`, with the service type `connectedDevice`.

| Field | Answer |
|---|---|
| Foreground service type | **Connected device** |
| Use case | "Continuous data transfer to an external device" (over a **network** connection) |
| Description (paste) | `NexusGo sends messages, voice notes and files directly to another phone on the same Wi-Fi network (peer-to-peer, no server). When the user sends or receives a file, or is chatting with a nearby phone, a foreground service with an ongoing "On this Wi-Fi" notification keeps the network connection and the transfer alive while the screen is off or the user switches apps. It stops automatically when the transfer finishes and nobody is nearby.` |
| Impact if deferred | `A file the user just sent or accepted would not start until the user reopens the app, and the other phone would show it as waiting.` |
| Impact if interrupted | `The running transfer to the other phone breaks; it resumes from where it stopped when the app is opened again, but large files are delayed and the other person keeps waiting.` |
| Video link | **REQUIRED. You must record this (see below)** |

**Video to record (30–90 s, upload as an *unlisted* YouTube video):**
1. Open NexusGo on phone A; phone B (same Wi-Fi) appears in the list → tap it (in-app connection, no system settings).
2. Attach → File → pick a large file (100 MB+) → transfer starts with progress.
3. Pull down the notification shade → show the ongoing "On this Wi-Fi" / transfer notification.
4. Press Home (app in background) → progress keeps moving → show the file arriving on phone B.

> **Hinglish:** FGS ke liye ek chhota video zaroori hai (YouTube pe *unlisted*). Do phones, file bhejo, notification dikhao, Home dabao, transfer chalta rahe.

### 6.13 Other permissions — no Play declaration form needed, but be ready to explain

| Permission | Why (use the same words if a reviewer asks) |
|---|---|
| `NEARBY_WIFI_DEVICES` (Android 13+, `neverForLocation`) | Find and connect to phones on the same Wi-Fi and run Hotspot mode. Not used for location. |
| `ACCESS_FINE_LOCATION` (**maxSdkVersion 32**, Android ≤12 only) | Android ≤12 requires it to start a local hotspot. Requested only when the user turns on Hotspot mode; location is never read or stored. Foreground only, no background location, so no location declaration is needed. |
| `POST_NOTIFICATIONS` | New messages, Reply / Mark as read, transfer progress. Asked in-app with a clear prompt. |
| `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS` | Voice messages, only while the user holds the mic button. |
| `ACCESS_LOCAL_NETWORK` | Newer Android local-network permission for peer discovery. |
| `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE`, `CHANGE_WIFI_STATE`, `CHANGE_WIFI_MULTICAST_STATE` | Local sockets, discovery (multicast), Hotspot mode, and link previews for links the user sends. |
| `WAKE_LOCK` | Keep the CPU awake during a running transfer. |
| Clipboard (no permission) | Offers a "Paste" chip when a chat is open and the box is empty, plus the Quick-share tile/widget. Android 12+ shows a "pasted from clipboard" toast. Disclosed in the privacy policy. |

Not requested: camera, contacts, SMS, call log, storage/"all files" (the system picker is used), photo/video permissions, background location, exact alarms, full-screen intent, accessibility, QUERY_ALL_PACKAGES.

---

## 7. Verification already done (9 December 2026)

- **AAB**: built from committed code (`fd77dbd`, beige MainActivity change *not* included), R8 minify on, `jarsigner -verify` → "jar verified". Manifest: `me.nexusgo.app`, versionCode 1, versionName 1.0.0, minSdk 26, targetSdk 37, not debuggable.
- **bundletool 1.18.3** `build-apks --mode=universal`, signed with the upload key (APK v3 signer SHA-256 matches the upload certificate).
- **Smoke test** on two Android emulators with the release universal APK:
  - fresh install → onboarding → main screen, no crash
  - both phones found each other
  - chat both ways with "Seen" receipts
  - a 150 MB file sent A→B with SHA-256 identical on both phones (`985b36a3…6ec556e8`)
  - WebView debugging confirmed off
- **Privacy URL** returned HTTP 200 `text/html` with the full policy (contact email, link previews, Share by QR, Hotspot, permissions sections).
- **No analytics, ads or crash-reporting SDKs** in the shipped bundle. The only internet request is the sender-side link preview.

---

## 8. Risks and blockers — read before submitting

1. **Copyrighted anime character names (HIGH risk; not changed yet).** On first launch the app suggests a random display name from a built-in list (`NAMES` in `NexusEngine.java` and in `demo.ts`) that includes trademarked or copyrighted characters such as Naruto, Sasuke, Goku, Vegeta, Luffy, Zoro, Ichigo, Levi, Eren, Deku, Tanjiro, Nezuko, Gojo, Denji, Rem and Rimuru. The emulators showed "Deku" and "Kohaku" during testing. Play's **Intellectual Property / Impersonation** policy can reject or suspend an app for this, and a rights holder can file a complaint.
   **Proposed fallback (not applied):** replace the list with original, generic names, for example `Comet, Ember, Juniper, Pebble, Nova, Saffron, Orbit, Maple, Tidal, Quartz, Willow, Zephyr, Indigo, Ripple, Cedar, Lumen`, or adjective + animal pairs ("Quiet Fox", "Swift Otter"). This is a small change to two files and needs a new build with versionCode 2. **Strongly recommended before the production release.**
2. **12 testers × 14 days** (personal accounts). Production access will be blocked until it's done, so start the closed test as early as possible.
3. **FGS `connectedDevice`.** Reviewers may question this type for a phone-to-phone app. The video and description above present it as continuous data transfer to another device over the network, which is the documented use. If it's rejected, the fallback is `dataSync` (short transfers) or WorkManager; that needs a code change.
4. **Data safety "not encrypted in transit".** This is honest but shows on the listing. Adding TLS/Noise encryption to the local link later would let you change it to "Yes".
5. **Location permission** (Android ≤12 only, for Hotspot). It is limited to maxSdk 32 and requested at the moment of use, which is usually accepted. Keep the in-app explanation.
6. **Clipboard reading.** Disclosed, and Android shows a toast. Low risk, but don't add background clipboard access.
7. **Privacy URL is a preview alias** until PR #2 is merged. It works now (HTTP 200) but depends on the branch existing. After merge, switch to `https://nexusgo.me/privacy` in Play Console, and also in `apps/web/src/legal/copy.ts` (`PRIVACY_URL`, which already points there).
8. **Old `store/` folder** at the repo root (listing.md mentions "Hinata is now Gojo", older policy text) is **outdated**. Use `docs/play/` only.
9. **Reviewers with one phone** may not see chat working. Share by QR works with a single phone plus any browser, and the App access note explains this.

---

## 9. File map

| What | Repo path | Box copy |
|---|---|---|
| This guide | `docs/play/PLAY_SUBMISSION.md` | `/workspace/nexus-release/PLAY_SUBMISSION.md` (+ `.pdf`) |
| Privacy policy | `docs/play/privacy-policy.md` / `.html`, source `docs/play/policy_source.py` (regenerates in-app text too) | — |
| Icon | `docs/play/icon-512.png` | `/workspace/nexus-release/assets/icon-512.png` |
| Feature graphic | `docs/play/feature-graphic-1024x500.png` | `/workspace/nexus-release/assets/feature-graphic-1024x500.png` |
| Screenshots | `docs/play/screenshots/0[1-7]-*.png` | `/workspace/nexus-release/assets/screenshots/` |
| AAB | `~/nexusgo-release/nexusgo-1.0.0-1.aab` (not in git) | `/workspace/nexus-release/nexusgo-1.0.0-1.aab` |
| Keystore | `~/nexusgo-release/upload-keystore.jks` (not in git; back it up) | — (deliberately not copied) |
