export const APP_VERSION = '1.0.0';
export const UPDATED = '9 December 2026';
export const CONTACT = 'contactwithworth@gmail.com';
export const PRIVACY_URL = 'https://nexusgo.me/privacy';
export const TERMS_URL = 'https://nexusgo.me/terms';

export interface LegalSection {
  heading: string;
  body: string[];
}

export const privacySections: LegalSection[] = [
  {
    heading: 'Who we are',
    body: [
      'NexusGo is the Android app me.nexusgo.app. It lets phones on the same Wi-Fi chat, send voice messages and share files directly with each other. This policy covers that app. Contact: contactwithworth@gmail.com.',
    ],
  },
  {
    heading: 'The short version',
    body: [
      'No account, no phone number, no email address. There is no NexusGo server: messages and files go straight from one phone to another over the local Wi-Fi. We do not collect, receive or store your messages, files or contacts. No ads, no analytics, no tracking SDKs, no crash reporting service.',
    ],
  },
  {
    heading: 'Your name and device key',
    body: [
      'The first time you open NexusGo, the phone creates a random device key and a display name. The key stays in private app storage and is not an advertising ID. You can rename the phone at any time; phones you have met see the new name, signed by the same key, so nobody else can take over your chats.',
    ],
  },
  {
    heading: 'What stays on your phone',
    body: [
      'NexusGo keeps, in private app storage on your phone only: the device key, your name and optional profile line and picture, the phones you have met, message history, messages waiting to be delivered, settings, a small "Data saved" counter of how many bytes went over Wi-Fi instead of mobile data, and fingerprints (SHA-256) of files you sent or received, so the same file is not sent twice ("Already on device"). Android backup is turned off for this data. None of it is uploaded to us.',
    ],
  },
  {
    heading: 'What is sent, and to whom',
    body: [
      'Your name, profile, messages, reactions, voice messages and the files you choose are sent only to NexusGo phones on the same Wi-Fi network, directly. Rooms work the same way: a room message goes to the phones that joined that room on the same Wi-Fi. A short signed announcement on the local network lets nearby NexusGo phones find you.',
      'The local link is not end-to-end encrypted. Someone who controls or watches the same Wi-Fi could read it. Use networks you trust.',
    ],
  },
  {
    heading: 'Link previews',
    body: [
      'When you send a message that contains a web link, your phone (the sender) visits that link once to read the page title, site name, a short description and a small image, and sends that preview along with your message. The website sees an ordinary visit from your phone (your IP address and a browser-like request), as it would if you opened the link. The phone that receives the message does not contact the website. No NexusGo server is involved. If the page cannot be reached, the message is sent without a preview.',
    ],
  },
  {
    heading: 'Share by QR',
    body: [
      'Share by QR starts a temporary web server on your phone for one file you choose. Anyone on the same Wi-Fi who scans the QR code can download that file in a browser, without the app. It stops when you tap Stop or after 10 minutes. Nothing goes through the internet or through us.',
    ],
  },
  {
    heading: 'Hotspot mode',
    body: [
      'Hotspot mode asks Android for a temporary local hotspot so nearby phones can join and share without a router. On Android 12 and older, Android requires the location permission to start a hotspot; NexusGo asks for it only when you turn Hotspot mode on and never reads or stores your location. On Android 13 and newer NexusGo uses the Nearby Wi-Fi devices permission instead, marked as not used for location.',
    ],
  },
  {
    heading: 'Clipboard',
    body: [
      'When a chat is open and the message box is empty, NexusGo checks the clipboard so it can offer a one-tap "Paste" suggestion, and the Quick share tile and widget can offer the copied text to send. Clipboard text stays on your phone unless you choose to send it.',
    ],
  },
  {
    heading: 'Microphone, photos and files',
    body: [
      'The microphone is used only while you record a voice message, after you tap the microphone button. NexusGo does not record in the background and does not make calls.',
      'Files and photos are sent only when you pick them with the Android file or photo picker; NexusGo does not scan your photo library. Received files are saved to your Downloads folder.',
    ],
  },
  {
    heading: 'Notifications and background',
    body: [
      'If you allow notifications, NexusGo shows new messages and transfer progress, with Reply and Mark as read. While someone is nearby or a transfer is running, a quiet ongoing notification ("On this Wi-Fi") keeps NexusGo reachable; it stops by itself after a while when nobody is around.',
    ],
  },
  {
    heading: 'Leaves no trace',
    body: [
      'Leaves no trace is an optional privacy mode. When it is on, messages and the app’s copies of files older than the time you choose (1 hour, 24 hours, or when the app closes) are deleted on both phones. Copies you saved yourself with "Save to device" stay.',
    ],
  },
  {
    heading: 'Permissions and why',
    body: [
      'Internet and network state: talk to phones on the local Wi-Fi, and fetch link previews you send.',
      'Wi-Fi state, Wi-Fi multicast and change Wi-Fi state: find nearby NexusGo phones and run Hotspot mode.',
      'Nearby Wi-Fi devices (Android 13+, not used for location) and Local network access (newer Android): discover and connect to phones on the same network.',
      'Location (Android 12 and older only): required by Android to start Hotspot mode; never used to read your location.',
      'Notifications: show messages and transfer progress.',
      'Foreground service (connected device) and wake lock: keep a running transfer and nearby chats alive while the screen is off.',
      'Microphone and audio settings: record voice messages when you tap the microphone.',
    ],
  },
  {
    heading: 'Children',
    body: [
      'NexusGo is not directed at children under 13.',
    ],
  },
  {
    heading: 'Deleting your data',
    body: [
      'Profile → Delete all my data clears your profile line, message history and queued messages on this phone. Uninstalling NexusGo deletes everything the app stored. Files you saved to Downloads stay until you delete them. There is no NexusGo account to delete, because none is created. You can also email contactwithworth@gmail.com.',
    ],
  },
  {
    heading: 'Changes',
    body: [
      'If this policy changes, the date at the top changes with it. The same text is inside the app (Profile → Privacy), so it is available offline.',
    ],
  },
  {
    heading: 'Contact',
    body: [
      'Questions about privacy: contactwithworth@gmail.com.',
    ],
  },
];

export const termsSections: LegalSection[] = [
  {
    heading: 'The agreement',
    body: [
      'These terms cover the NexusGo Android app (me.nexusgo.app). By continuing past the opening screen, you agree to them and to the privacy policy.',
    ],
  },
  {
    heading: 'The app',
    body: [
      'NexusGo lets phones on the same Wi-Fi chat, send voice messages, and send files to each other. It does not provide an account, a cloud inbox, or a live voice or video call. Delivery of a queued message still needs the other phone to be on this Wi-Fi again.',
    ],
  },
  {
    heading: 'Your messages',
    body: [
      'You keep what you send. You are responsible for it. Do not send anything you do not have the right to send. The other person receives a copy on their phone, and NexusGo cannot pull it back.',
    ],
  },
  {
    heading: 'Your name',
    body: [
      'The name is yours to change. Changing it tells phones that already know this device. It does not let you appear as a different device, and it does not let someone else appear as you.',
    ],
  },
  {
    heading: 'Acceptable use',
    body: [
      'Do not use NexusGo to break the law, to harm someone, or to send malware. There is no account to suspend. You can stop using the app by uninstalling it.',
    ],
  },
  {
    heading: 'No warranty',
    body: [
      'NexusGo is provided as is. Discovery and delivery depend on the Wi-Fi and on both phones being available. We do not promise that a message or file will arrive.',
    ],
  },
  {
    heading: 'Liability',
    body: [
      'To the extent the law allows, the publisher is not liable for lost messages, files, or damages arising from use of the app. Nothing in these terms limits liability that cannot legally be limited.',
    ],
  },
  {
    heading: 'Changes',
    body: [
      'We may update these terms. The date on this page is the date of the current version. If you keep using NexusGo after an update, the new terms apply.',
    ],
  },
  {
    heading: 'Contact',
    body: [
      'contactwithworth@gmail.com',
    ],
  },
];

export const dataSections: LegalSection[] = [
  {
    heading: 'On this phone',
    body: [
      'A device key, a name, an optional profile line, phones you have met, and message history. The key is not an advertising id. Messages stay here until you erase them or uninstall.',
    ],
  },
  {
    heading: 'Leaves this phone',
    body: [
      'Only what you send, and only to a NexusGo phone on this Wi-Fi. Nothing is uploaded to NexusGo. The local link is signed so another phone cannot pretend to be this one. It is not end-to-end encrypted.',
    ],
  },
  {
    heading: 'Microphone and files',
    body: [
      'The microphone runs when you record a voice message. A file moves only when you pick it. Received files are saved to Downloads.',
    ],
  },
  {
    heading: 'Removal',
    body: [
      'Delete all my data clears the profile line, history, and queued sends. The name and the key stay. Uninstall removes the name and the key. Downloads stay until you delete those files.',
    ],
  },
];
