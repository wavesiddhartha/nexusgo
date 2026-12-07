export const APP_VERSION = '1.0.0';
export const UPDATED = '7 December 2026';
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
      'NexusGo is the Android app me.nexusgo.app. It lets phones on the same Wi-Fi talk and share files directly. This policy describes that app. Contact contactwithworth@gmail.com.',
    ],
  },
  {
    heading: 'No account and no cloud inbox',
    body: [
      'NexusGo has no signup, no phone number, and no email address. There is no NexusGo server in the conversation. Chat, voice messages, and files go from one phone to the other on the local network. They are not uploaded to us.',
      'The app does not need the internet to find people on the same Wi-Fi or to deliver a message. A quiet ongoing notification keeps the phone visible on that network while NexusGo is running.',
    ],
  },
  {
    heading: 'The name and the face',
    body: [
      'The first time you open NexusGo, the phone creates a random device key and an anime-style name and face. The key stays in private app storage. It is not an advertising id. The face is drawn from that key, so it does not change when the name does.',
      'You can rename the phone later. The new name is signed by the same key and sent to phones you have met. They keep the old chat and show a line such as “Hinata is now Gojo”. Another person can choose the same display name. They get a different face and a different key, and they cannot take over this phone’s chats or rename it.',
      'If you leave the Wi-Fi and come back, it is still the same phone: same key, same name, same face, same chats.',
    ],
  },
  {
    heading: 'What stays on your phone',
    body: [
      'The app stores the device key, the name, an optional profile line, the phones it has met, and message history in private app storage. Queued messages wait there until the other phone is back. None of this is uploaded to us, and Android backup is turned off for it.',
      'NexusGo has no ads and no analytics.',
    ],
  },
  {
    heading: 'What is sent, and where',
    body: [
      'Your name, profile line, messages, voice messages, and files you choose are sent only to NexusGo phones on the same Wi-Fi, directly. A short signed announcement on the local network lets those phones recognize you.',
      'That local link is not end-to-end encrypted. Someone who can already watch traffic on the same Wi-Fi could read it. The signature stops another phone from pretending to be this one. Use a network you trust.',
    ],
  },
  {
    heading: 'Microphone',
    body: [
      'The microphone is used only when you record a voice message, and only after you tap the microphone button. The recording is sent to the other phone as a file. We do not record in the background and we do not receive the audio.',
      'NexusGo does not place live voice or video calls.',
    ],
  },
  {
    heading: 'Files',
    body: [
      'A file is sent only when you choose it. Large files are sent in pieces, and a transfer can resume or be cancelled. Photos and videos can show a preview in the chat. A file you receive is saved to the Downloads collection on your phone. NexusGo does not scan your photo library.',
    ],
  },
  {
    heading: 'Notifications',
    body: [
      'If you allow notifications, NexusGo can alert you when a message, voice message, or file arrives while the app is in the background. Android 13 and later will ask for that permission. A low-importance ongoing notice says “On this Wi-Fi” so nearby phones can still reach you. You can turn notifications off in Android settings. Finding phones uses the local network. NexusGo does not ask for your location.',
    ],
  },
  {
    heading: 'What we do not do',
    body: [
      'We do not sell information. We do not share it with advertisers. We do not use tracking SDKs. We do not ask for your contacts, location, or camera. We do not run an account system, so we have no profile of you on a server.',
    ],
  },
  {
    heading: 'Children',
    body: [
      'NexusGo is not directed at children under 13, and it is listed for adults. People can send each other anything they type. Do not give it to a child.',
    ],
  },
  {
    heading: 'Deletion',
    body: [
      'Settings → Erase on this phone clears the profile line, the open message history, and messages waiting to send. The name and the device key stay, so the same people still recognize this phone.',
      'Uninstalling NexusGo deletes the name, the device key, and the history. Files already saved in Downloads stay until you delete them yourself. There is no NexusGo account to delete, because none is created. You can also email contactwithworth@gmail.com.',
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
      'A device key, a name, a face drawn from that key, an optional profile line, phones you have met, and message history. The key is not an advertising id. Messages stay here until you erase them or uninstall.',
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
      'Erase on this phone clears the profile line, history, and queued sends. The name and the key stay. Uninstall removes the name and the key. Downloads stay until you delete those files.',
    ],
  },
];
