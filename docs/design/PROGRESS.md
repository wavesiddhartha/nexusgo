# NexusGo refine: progress (updated 7:18 PM NPT, Dec 7 2026)

Branch `cursor/nexusgo-play-ready-a4d0`, pushed 44045c4..fcaddd4 with no force and no merge. PR #2 is not merged.
- acb264e Engine: avatar key carried in hello, profile and saved peers
- a03b2ef White system bars and splash (light only)
- 5a53439 App icon: Mochi line-art character with a chat bubble (adaptive, monochrome, splash, web)
- fcaddd4 UI refine: iMessage chat, line-art characters, pinned favourites, coach marks

The debug build is installed on emulator-5554 (A) and emulator-5556 (B), and both are linked.

## Screens (before → after), all in this folder
| Screen | Before | After | Status |
|---|---|---|---|
| Chats list | chats-before.png | chats-after.png, pin-sheet-after.png, coach-pin-after.png | done |
| Chat | chat-before.png | chat-after.png, longpress-after.png, attach-after.png, contact-sheet-after.png, coach-react-after.png | done |
| Files | files-before.png | files-after.png | done |
| Profile | profile-before.png | profile-after.png | done |
| First launch / avatar picker | first-launch-before.png, avatar-picker-before.png | first-launch-after.png (= avatar-picker-after.png) | done |
| Characters | (none) | characters-sheet.png | 14 original line characters |
| App icon | (old) | icon-launcher-after.png (real app drawer), icon-concepts-board.png, icon-concept-A/B/C/D-*.png | D applied |

## What I checked on the emulators
- Chat layout follows the reference: centered avatar and "name ›" header that opens the contact sheet, solid accent runs where the newest bubble in a run turns light, tails, time and ticks under the bubble, large emoji with no bubble, a grey + button, a "Message…" pill and a paper-plane send button.
- Reactions sync between phones; the badge sits on the bubble corner. Long-press shows a preview and the menu, with no text-selection toolbar.
- Pinning: hold a chat, tap "Pin to top", and it shows as a big avatar at the top.
- Both coach marks (pin, react) show once and then save to `nexus.tips.v1`.
- The avatar picker updates the preview and hand-lettered name instantly, the selection rings stay visible, and the choice reaches the other phone.
- The intro screen is "Pick your character" on warm paper.
- Read ticks turn accent; typing shows in the header.

## Still not checked
- Resume after a transfer drops halfway.
- A full pm clear on the new build. I showed the intro by clearing only `nexus.intro`, so B's identity is unchanged.

## Dec 7, 2026, 7:53–8:20 PM NPT — direction changes
- 7:53 PM: green direction dropped (never pushed); blue hand-drawn restored.
- 7:56 PM: blue refinements (avatar edit sheet, search pill, button system, less-white surfaces).
- 8:04 PM: **new direction — clean neutral UI in OpenAI's product style** (style only, no assets). Replaces the hand-drawn layer:
  - Inter (OFL, bundled) everywhere; Gaegu/handwriting, wobbly radii, scribbles, wavy dividers, grain and hand-drawn icons removed.
  - White + greys, near-black pill primary, grey secondary, one quiet accent (#6A4FE0) for unread, ticks, typing, switches.
  - Mine bubbles near-black, theirs #F1F1F1, no tails. Hairline header/composer/tab bar. Ionicons filled tab icons.
  - New original "ink friends" avatar set (16, SVG, cobalt or black loose line + flat patches, soft circular backdrops), used everywhere characters appear.
  - Chat backgrounds: White (default, key bumped to nexus.chatbg.v2), Ink friends, Mist, Cream.
  - Android back now closes the top sheet / tapback, then the chat, then returns to Chats.
  - Profile-screen raster ghosting (B, swiftshader) traced to the SVG wavy row dividers; gone with hairlines.
- Screens: `refine/clean2/01..14` (chats, search, chat, tapback, files, profile, avatar sheet, profile bottom, background sheet, sound sheet, reply, contact sheet, intro, chats after intro). Shot on emulator B only (A offline).

## Round: Gen Z refresh (Dec 7, 2026, evening)
- The primary colour is now One Year blue `#1C00CA` (sampled rgb 28,0,201; the site token is #1c00ca). Text stays dark grey.
- In-chat background: a palette button in the header, or a long-press on empty space, opens "Pick a vibe" with live thumbnails. It applies instantly and is saved per chat. The global default stays in Profile.
- Original hero backgrounds: Hero City, Chibi Squad, Night Patrol, Power Burst and Sky Dash, plus White, Mist and Ink friends. There are no third-party characters.
- Six original sticker reactions (heart shield, fist bump, laugh mask, lightning wow, sad chibi, fire cape) with a pop animation and sticker badges.
- Lucide icon system; the inlined Ionicons set is removed.
- New app icon (a chat bubble wearing a hero mask with a bolt, on blue), splash, Gen Z micro-copy, and hero empty states and onboarding.
- Fixes: the WifiPill online colour (undefined var), the HeroArt children layering (the intro avatar was hidden), and the background sheet button wrap.
- Two-phone re-tests were skipped per instruction.


## Dec 7, 2026 — editorial black & white round (9:07 PM NPT)
- Research and spec: `docs/design/zara/RESEARCH.md`, `docs/design/zara/DESIGN_SPEC.md`.
- Palette is black, white and greys only; blue and the chat backgrounds are gone. Bodoni Moda (OFL, weight 500–600) for the wordmark, titles and chat-header name; Tinos (OFL, Times New Roman metrics) for body and list text; Inter for small UI text; no light weights, 16 px body, 12 px+ labels, greys no lighter than #555.
- Square corners everywhere: black or outline buttons, text tabs, hairline rows. Bubbles are black (mine) or white with a hairline (theirs).
- Reactions are plain emoji ❤️ 👍 😂 😮 😢 😡. Old sticker reactions map to the nearest emoji.
- Avatars are monochrome initials. The face picker is removed.
- The profile is down to the name, notifications and sound, and Delete all my data.
- App icon: a white Bodoni N on black (`docs/design/zara/icon.py`).
- Verified on emulator B only. The two-phone tests were skipped.
- Polish and reduction pass: one type scale (Bodoni 36/28/22, Tinos 16, Inter 12–14), 20 px margins, one 220 ms motion curve. The chat header is back · name · ⋯ (Alert, Search, Block and Report are in that sheet). The composer's mic turns into SEND. Profile name editing moved to a sheet. Dividers and badges were removed. Self-critique is in `docs/design/zara/DESIGN_CRITIQUE.md`.
