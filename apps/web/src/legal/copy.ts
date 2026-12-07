export const APP_VERSION = '1.0.0';
export const UPDATED = '7 December 2026';
export const CONTACT = 'mail@nexusgo.me';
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
      'Nexus is published by nexusgo.me for Android as me.nexusgo.app. This policy describes that app. Contact mail@nexusgo.me.',
    ],
  },
  {
    heading: 'No account',
    body: [
      'Nexus has no signup, no phone number, and no email address. A name is chosen on the phone and stored only there. We do not receive that name.',
    ],
  },
  {
    heading: 'What stays on your phone',
    body: [
      'The app stores a random device id, the name, and an optional profile line in private app storage. Messages you have open stay in memory while the app is running. None of this is uploaded to us, and it is not included in Android backup.',
      'The device id is not an advertising id. Nexus has no ads and no analytics.',
    ],
  },
  {
    heading: 'What is sent, and where',
    body: [
      'Chat, voice messages, files, calls, and the name or profile line go only to Nexus phones you are talking to on the same Wi-Fi. They travel directly between the phones. They are not sent to a Nexus server.',
      'That local link is not end-to-end encrypted. Anyone who can already see traffic on the same Wi-Fi could see it. Use a network you trust.',
    ],
  },
  {
    heading: 'Microphone',
    body: [
      'The microphone is used only when you place or answer a voice call, or when you record a voice message. Audio is sent to the other phone for that action. We do not record, store, or receive it.',
    ],
  },
  {
    heading: 'Files',
    body: [
      'A file is sent only when you choose it. A file you receive is saved to the Downloads folder on your phone. Nexus does not scan your library and does not upload files.',
    ],
  },
  {
    heading: 'Notifications',
    body: [
      'If you allow notifications, Nexus can alert you when a message arrives while the app is in the background. A quiet, ongoing notice says “On this Wi-Fi” so nearby phones can still find you. You can turn notifications off in Android settings.',
    ],
  },
  {
    heading: 'What we do not do',
    body: [
      'We do not sell information. We do not share it with advertisers. We do not use tracking SDKs. We do not ask for your contacts, location, camera, or photos as a library. We do not run an account system, so we have no profile of you on a server.',
    ],
  },
  {
    heading: 'Children',
    body: [
      'Nexus is not directed at children under 13, and it is listed for adults. Do not give it to a child.',
    ],
  },
  {
    heading: 'Deletion',
    body: [
      'Settings → Erase on this phone clears the profile line and the messages still open in Nexus. The name stays with the phone.',
      'Uninstalling Nexus deletes the name, the device id, and the profile line. Files already saved in Downloads stay until you delete them yourself. There is no Nexus account to delete, because none is created.',
    ],
  },
  {
    heading: 'Changes',
    body: [
      'If this policy changes, the date at the top of the page changes with it. The same text is inside the app, so a copy is on the phone even when you are offline.',
    ],
  },
  {
    heading: 'Contact',
    body: [
      'Questions about privacy: mail@nexusgo.me.',
    ],
  },
];

export const termsSections: LegalSection[] = [
  {
    heading: 'The agreement',
    body: [
      'These terms cover the Nexus Android app (me.nexusgo.app). By continuing past the opening screen, you agree to them and to the privacy policy.',
    ],
  },
  {
    heading: 'The app',
    body: [
      'Nexus lets phones on the same Wi-Fi chat, place a voice call, and send files to each other. It does not provide an account, a cloud inbox, or delivery once the other phone is gone.',
    ],
  },
  {
    heading: 'Your messages',
    body: [
      'You keep what you send. You are responsible for it. Do not send anything you do not have the right to send. The other person receives a copy on their phone, and Nexus cannot pull it back.',
    ],
  },
  {
    heading: 'Acceptable use',
    body: [
      'Do not use Nexus to break the law, to harm someone, or to send malware. We may not be able to suspend a phone, because there is no account. You can stop using the app at any time by uninstalling it.',
    ],
  },
  {
    heading: 'No warranty',
    body: [
      'Nexus is provided as is. Discovery, delivery, and call quality depend on the Wi-Fi and on both phones staying available. We do not promise that a message will arrive.',
    ],
  },
  {
    heading: 'Liability',
    body: [
      'To the extent the law allows, nexusgo.me is not liable for lost messages, files, or damages arising from use of the app. Nothing in these terms limits liability that cannot legally be limited.',
    ],
  },
  {
    heading: 'Changes',
    body: [
      'We may update these terms. The date on this page is the date of the current version. If you keep using Nexus after an update, the new terms apply.',
    ],
  },
  {
    heading: 'Contact',
    body: [
      'mail@nexusgo.me',
    ],
  },
];

export const dataSections: LegalSection[] = [
  {
    heading: 'On this phone',
    body: [
      'A name, an optional profile line, and a random device id. The id is not an advertising id. Messages stay in the app until you erase them or leave.',
    ],
  },
  {
    heading: 'Leaves this phone',
    body: [
      'Only what you send, and only to a Nexus phone on this Wi-Fi. Nothing is uploaded to Nexus. The local link is not end-to-end encrypted.',
    ],
  },
  {
    heading: 'Microphone and files',
    body: [
      'The microphone runs when you call or record a voice message. A file moves only when you pick it. Received files are saved to Downloads.',
    ],
  },
  {
    heading: 'Removal',
    body: [
      'Erase on this phone clears the profile line and open messages. Uninstall removes the name and the device id. Downloads stay until you delete those files.',
    ],
  },
];
