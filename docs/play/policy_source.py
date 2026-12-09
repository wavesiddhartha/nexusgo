"""One source for the NexusGo privacy policy. Writes docs/play/privacy-policy.md, docs/play/privacy-policy.html
and the privacySections array in apps/web/src/legal/copy.ts (shown in the app and on the web /privacy page).
Run from the repo root: python3 docs/play/policy_source.py"""
import html, os, re

UPDATED = '9 December 2026'
CONTACT = 'contactwithworth@gmail.com'

SECTIONS = [
 ('Who we are', [
  'NexusGo is the Android app me.nexusgo.app. It lets phones on the same Wi-Fi chat, send voice messages and share files directly with each other. This policy covers that app. Contact: ' + CONTACT + '.',
 ]),
 ('The short version', [
  'No account, no phone number, no email address. There is no NexusGo server: messages and files go straight from one phone to another over the local Wi-Fi. We do not collect, receive or store your messages, files or contacts. No ads, no analytics, no tracking SDKs, no crash reporting service.',
 ]),
 ('Your name and device key', [
  'The first time you open NexusGo, the phone creates a random device key and a display name. The key stays in private app storage and is not an advertising ID. You can rename the phone at any time; phones you have met see the new name, signed by the same key, so nobody else can take over your chats.',
 ]),
 ('What stays on your phone', [
  'NexusGo keeps, in private app storage on your phone only: the device key, your name and optional profile line and picture, the phones you have met, message history, messages waiting to be delivered, settings, a small "Data saved" counter of how many bytes went over Wi-Fi instead of mobile data, and fingerprints (SHA-256) of files you sent or received, so the same file is not sent twice ("Already on device"). Android backup is turned off for this data. None of it is uploaded to us.',
 ]),
 ('What is sent, and to whom', [
  'Your name, profile, messages, reactions, voice messages and the files you choose are sent only to NexusGo phones on the same Wi-Fi network, directly. Rooms work the same way: a room message goes to the phones that joined that room on the same Wi-Fi. A short signed announcement on the local network lets nearby NexusGo phones find you.',
  'The local link is not end-to-end encrypted. Someone who controls or watches the same Wi-Fi could read it. Use networks you trust.',
 ]),
 ('Link previews', [
  'When you send a message that contains a web link, your phone (the sender) visits that link once to read the page title, site name, a short description and a small image, and sends that preview along with your message. The website sees an ordinary visit from your phone (your IP address and a browser-like request), as it would if you opened the link. The phone that receives the message does not contact the website. No NexusGo server is involved. If the page cannot be reached, the message is sent without a preview.',
 ]),
 ('Share by QR', [
  'Share by QR starts a temporary web server on your phone for one file you choose. Anyone on the same Wi-Fi who scans the QR code can download that file in a browser, without the app. It stops when you tap Stop or after 10 minutes. Nothing goes through the internet or through us.',
 ]),
 ('Hotspot mode', [
  'Hotspot mode asks Android for a temporary local hotspot so nearby phones can join and share without a router. On Android 12 and older, Android requires the location permission to start a hotspot; NexusGo asks for it only when you turn Hotspot mode on and never reads or stores your location. On Android 13 and newer NexusGo uses the Nearby Wi-Fi devices permission instead, marked as not used for location.',
 ]),
 ('Clipboard', [
  'When a chat is open and the message box is empty, NexusGo checks the clipboard so it can offer a one-tap "Paste" suggestion, and the Quick share tile and widget can offer the copied text to send. Clipboard text stays on your phone unless you choose to send it.',
 ]),
 ('Microphone, photos and files', [
  'The microphone is used only while you record a voice message, after you tap the microphone button. NexusGo does not record in the background and does not make calls.',
  'Files and photos are sent only when you pick them with the Android file or photo picker; NexusGo does not scan your photo library. Received files are saved to your Downloads folder.',
 ]),
 ('Notifications and background', [
  'If you allow notifications, NexusGo shows new messages and transfer progress, with Reply and Mark as read. While someone is nearby or a transfer is running, a quiet ongoing notification ("On this Wi-Fi") keeps NexusGo reachable; it stops by itself after a while when nobody is around.',
 ]),
 ('Leaves no trace', [
  'Leaves no trace is an optional privacy mode. When it is on, messages and the app\u2019s copies of files older than the time you choose (1 hour, 24 hours, or when the app closes) are deleted on both phones. Copies you saved yourself with "Save to device" stay.',
 ]),
 ('Permissions and why', [
  'Internet and network state: talk to phones on the local Wi-Fi, and fetch link previews you send.',
  'Wi-Fi state, Wi-Fi multicast and change Wi-Fi state: find nearby NexusGo phones and run Hotspot mode.',
  'Nearby Wi-Fi devices (Android 13+, not used for location) and Local network access (newer Android): discover and connect to phones on the same network.',
  'Location (Android 12 and older only): required by Android to start Hotspot mode; never used to read your location.',
  'Notifications: show messages and transfer progress.',
  'Foreground service (connected device) and wake lock: keep a running transfer and nearby chats alive while the screen is off.',
  'Microphone and audio settings: record voice messages when you tap the microphone.',
 ]),
 ('Children', [
  'NexusGo is not directed at children under 13.',
 ]),
 ('Deleting your data', [
  'Profile \u2192 Delete all my data clears your profile line, message history and queued messages on this phone. Uninstalling NexusGo deletes everything the app stored. Files you saved to Downloads stay until you delete them. There is no NexusGo account to delete, because none is created. You can also email ' + CONTACT + '.',
 ]),
 ('Changes', [
  'If this policy changes, the date at the top changes with it. The same text is inside the app (Profile \u2192 Privacy), so it is available offline.',
 ]),
 ('Contact', [
  'Questions about privacy: ' + CONTACT + '.',
 ]),
]

ROOT = os.path.abspath(os.path.dirname(__file__) + '/../..')
HERE = os.path.dirname(os.path.abspath(__file__))

md = ['# NexusGo privacy policy', '', f'Last updated: {UPDATED}', '']
for h, body in SECTIONS:
    md += [f'## {h}', '']
    if h == 'Permissions and why':
        md += [f'- {p}' for p in body] + ['']
    else:
        for p in body: md += [p, '']
open(HERE + '/privacy-policy.md', 'w').write('\n'.join(md))

def para(h, body):
    if h == 'Permissions and why':
        return '<ul>' + ''.join(f'<li>{html.escape(p)}</li>' for p in body) + '</ul>'
    return ''.join(f'<p>{html.escape(p)}</p>' for p in body)
page = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy policy · NexusGo</title>
<meta name="description" content="NexusGo keeps messages on your Wi-Fi. No account, no server, no ads, no analytics.">
<style>
body{{margin:0;background:#fff;color:#0D0D0D;font:16px/1.6 Inter,-apple-system,"Segoe UI",Roboto,sans-serif}}
main{{max-width:680px;margin:0 auto;padding:48px 20px 80px}}
h1{{font-size:32px;line-height:1.2;margin:0 0 6px}} h2{{font-size:19px;margin:32px 0 8px}}
.date{{color:#6b6b6b;margin:0 0 24px}} p,li{{color:#2b2b2b}} a{{color:#0B6BDE}}
</style></head><body><main>
<h1>NexusGo privacy policy</h1><p class="date">Last updated: {UPDATED}</p>
''' + ''.join(f'<h2>{html.escape(h)}</h2>{para(h, b)}' for h, b in SECTIONS).replace(CONTACT, f'<a href="mailto:{CONTACT}">{CONTACT}</a>') + '\n</main></body></html>\n'
open(HERE + '/privacy-policy.html', 'w').write(page)
os.makedirs(HERE + '/site/privacy', exist_ok=True)
open(HERE + '/site/privacy/index.html', 'w').write(page)

ts_path = ROOT + '/apps/web/src/legal/copy.ts'
ts = open(ts_path).read()
def js(s): return "'" + s.replace('\\', '\\\\').replace("'", "\\'") + "'"
arr = 'export const privacySections: LegalSection[] = [\n' + ''.join(
    '  {\n    heading: ' + js(h) + ',\n    body: [\n' + ''.join('      ' + js(p) + ',\n' for p in b) + '    ],\n  },\n' for h, b in SECTIONS) + '];\n'
start = ts.index('export const privacySections')
end = ts.index('];\n', start) + 3
ts = ts[:start] + arr + ts[end:]
ts = re.sub(r"export const UPDATED = '[^']*';", f"export const UPDATED = '{UPDATED}';", ts)
open(ts_path, 'w').write(ts)
print('ok', len(SECTIONS), 'sections')
