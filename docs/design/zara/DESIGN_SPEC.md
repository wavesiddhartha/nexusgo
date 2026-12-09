# NexusGo design spec: soft monochrome, ChatGPT typography (Dec 7, 2026, 10:08 PM NPT)

> **Current direction.** Siddhartha found the square editorial build harsh, and the Didone headings didn't suit it. The app is now round and soft, and uses one typeface the way ChatGPT does. The sections further down are the earlier editorial passes, kept for history.

## Type: Inter for everything (ChatGPT scale)
ChatGPT's product shell uses the system sans, and OpenAI's own sites use OpenAI Sans (formerly Söhne). Both are proprietary, so the closest OFL match is **Inter**, which is already bundled as a variable font. There is no serif anywhere.

| Role | Size / line | Weight | Tracking | Notes |
|---|---|---|---|---|
| Screen title (NexusGo, Files, Profile) | 28 / 1.2 | 600 | −0.02em | sentence case; the wordmark is plain text |
| Sheet / dialog title | 20 / 1.2 | 600 | −0.02em | Alert name 24, profile name 22 |
| Chat header name | 17 / 1.25 | 600 | −0.01em | |
| Message and body text | 16 / 1.45–1.5 | 400 | 0 | composer 16 (ChatGPT mobile: 16/24) |
| List names | 16 | 600 | −0.01em | |
| Secondary (previews, notes, status) | 14 | 400 | 0 | #5D5D5D |
| Section labels, links, tabs | 13–14 | 500 | 0 | sentence case, no tracked caps |
| Micro (times, ticks) | 12 | 400 | 0 | #5D5D5D |
| Buttons | 15 | 600 | −0.005em | ChatGPT web uses 14/600; 15 for touch |

Text is #0D0D0D on #FFFFFF; the only grey text is #5D5D5D (6.6:1).

Sources:
- getappdesign.md/designs/chatgpt: body 16/24, button 14/600, caption 12/16, prompt title 24/28.
- ds.dotui.org/systems/chatgpt: titles at weight 600, secondary 14/20, labels 12/18.
- font-inspector.com/fonts-used-by/chatgpt: system stack at 400/500/600.
- shadcn.io/design/openai: OpenAI Sans 16/24 body, 13/500 labels, 28/600 wordmark.

## Shapes: round and soft, still minimal
- **Bubbles:** 20 px radius, 6 px on the corners where grouped bubbles meet. Mine are #0D0D0D with white text. Theirs are #F2F2F2 with no outline.
- **Shapes:** buttons are pills (primary black, secondary #F2F2F2). The composer, search and name fields are #F2F2F2 pills. The send button is a black circle with an arrow and appears only when there's text.
- **Sheets:** 24 px top radius. The long-press emoji picker is a pill and the action menu has an 18 px radius, both with a light #E5E5E5 edge.
- **Small parts:** reaction chips, unread counts and the scroll button are round. Toggles are 48×28 pills, and file tiles have a 12–14 px radius.
- **Colour:** black and white only. Grey fills are the only tint.
- **Semantic colour (10:14 PM NPT).** Black is still the primary. Colour appears only where it carries meaning:
  - **Destructive actions** use red #D92D20 for text and icons: Delete message, Block, Report, Delete all my data. A destructive confirm (Block, Delete all my data) gets a red filled pill as its primary action, with a grey Cancel. Normal actions stay black. The app has no Clear chat action.
  - **Online** is a green #22A35A dot on avatars, in the chat header and on the Wi‑Fi status.
  - **Links and read ticks** are blue: links #0B6BDE, read ticks #1D8CF0, the way WhatsApp does them.
  - **Unread** badges and counts use the same blue.
- **Avatars.** You can pick from 34 curated emoji in four groups:
  - faces: 🙂 😎 🥳 🤓 😇 🤠 🥰 🤗
  - animals: 🐱 🐶 🦊 🐼 🐨 🐸 🐧 🦉 🐙 🦋 🐝 🐢
  - nature: 🌸 🌻 🌵 🍀 🌈 🌙 ⭐ 🔥
  - things: 🍓 🥑 🍩 🎧 🎨 🪴

  Initials are also an option. The emoji or initials sit on one of 8 pastel discs: cloud #EEEEEE, peach #FFE2D1, lemon #FFF1BF, mint #D6F2E1, aqua #D3F1F0, sky #DCEAFF, lilac #E8E1FF, pink #FFDDEA. The choice syncs as `e<n>.<colour>` or `i.<colour>` in hello and profile, which fits the engine's `[a-z0-9.]{1,24}` limit. Chats, chat headers, pins and alerts all show it.
- **Voice notes (10:35 PM NPT).**
  - **Recording bar**, 44px tall in the composer row:
    - a red Trash2 icon (22px in a 44px hit area);
    - a grey pill holding a red dot that pulses gently (1.2s opacity, off when reduce-motion is set), the timer in tabular numbers, and a live waveform;
    - a pause button that stops recording and opens the preview;
    - a 44px black round send button with an arrow-up icon.
  - **Live waveform:** an AnalyserNode reads the mic level (RMS), smoothed, as one 3px rounded bar every 70ms. New bars come in from the right.
  - **Preview:** a play/pause button, a waveform you can tap or drag to scrub, and the time, with the same red trash and black send.
  - **Delete:** deleting a clip longer than 1s shows an undo toast, and Undo reopens the preview.
  - **Bubble:**
    - a round play button: white on mine, black on theirs;
    - the clip's real waveform, decoded once and cached, scrubbable;
    - the duration, which counts down while playing;
    - a 1× / 1.5× / 2× speed chip.
  - Mine voice notes are black bubbles like mine texts.
- **Icon:** an Inter 600 "N", white on black (`icon.py`).

# NexusGo design spec: editorial monochrome (Dec 7, 2026)

This replaces the One Year blue and hero spec, which is kept as `../DESIGN_SPEC.md` history.
The research behind it is in `RESEARCH.md`.

The idea: a fashion-magazine layout for a Wi-Fi messenger. Black ink on white paper, a Didone for the name and titles, a Times-style serif for reading, small uppercase captions, and nothing on screen that isn't needed.

## Colour (only these)
| Token | Value | Use |
|---|---|---|
| `--bg` / `--surface` | #FFFFFF | every screen, sheet, bubble (theirs) |
| `--ink` / `--accent` / `--primary` / `--mine` | #000000 | text, icons, my bubbles, primary button, active states |
| `--ink-soft` | #333333 | secondary text (12.6:1) |
| `--ink-faint` | #555555 | captions, meta, placeholders (7.5:1 on white, the lightest grey allowed) |
| `--line` | #E5E5E5 | hairline separators |
| `--line-strong` | #000000 | outline buttons, focused inputs, their bubbles' edge uses #D4D4D4 |
| `--fill` | #F2F2F2 | pressed rows, avatar discs, empty media tiles |

- No blue, green, red or yellow anywhere in the UI.
- Online is a black dot. Errors and "Delete" are black text; the words carry the meaning.
- Photos are the only colour.

## Type (revised 9:38 PM: Didone headings, Times-style body, readability first)
- **Headings: Bodoni Moda** (SIL OFL), weight 500 (600 for the chat-header name), `font-optical-sizing: auto` so strokes thicken as size drops. Pure black, uppercase. Used for:
  - the NEXUSGO wordmark (40 px on Chats, 56 px on the intro, −0.03em);
  - screen titles (FILES, PROFILE at 36 px) and sheet titles (26–30 px);
  - the peer name in the chat header (21 px, weight 600).
  - Never below 20 px and never hairline-thin.
- **Body and list text: Tinos** (SIL OFL, metric-compatible with Times New Roman), Regular 400 at 16 px or more: message bubbles, chat previews, notes and legal text. Avatar monograms use Tinos too.
- **Small UI text: Inter**: timestamps, ticks, status, labels, tabs, buttons, inputs and counts.
- **UI: Inter** (SIL OFL), weights 400/500/600 only. No light or thin weights anywhere.
- **Readability rules:** body text is at least 16 px with a 1.4–1.6 line height. Uppercase labels are at least 12 px, weight 500+, with tracking of 0.06em or less. Text is #000; the only greys are #333 and #555 (7.5:1 on white, above WCAG AA 4.5:1).

| Role | Size / line | Weight | Case | Tracking |
|---|---|---|---|---|
| Message text | 16 / 1.4 | 400 | as typed | 0 |
| Body / previews / notes | 16 / 1.5 | 400 | sentence | 0 |
| Reply quote, contact "about" | 15 / 1.35 | 400 | sentence | 0 |
| Names in lists | 15 | 600 | UPPER | 0.03em |
| Label / caption (`.nx-label`) | 12–13 | 500 | UPPER | 0.04em |
| Micro (time, ticks, status) | 12 | 500 | UPPER | 0.03em |
| Tabs | 13 | 600 | UPPER | 0.04em |
| Button | 14 (13 small) | 600 | UPPER | 0.06em |
| Unread counts, badges | 12 | 500 | — | 0 |

- Copy rules:
  - No exclamation marks and no emoji in UI copy.
  - Short nouns and verbs: SEND, ALERT, SAVE, DELETE.

## Shape
- **Radius 0** for buttons, inputs, sheets, menus, tiles, file cards, bubbles and the unread count.
- Circles stay only for avatars and the online dot.
- Hairlines are 1 px. There are **no shadows** anywhere (the Astryx sheet shadow is removed too).

## Buttons
- **Primary:** solid black, white 12 px uppercase text, 48 px tall (36 px small), full width in sheets.
- **Outline:** white with a 1 px black border and black text, like Zara's ADD.
- **Text:** uppercase with an underline 3 px below, no box. Used for SAVE, DELETE ALL MY DATA and links.
- Disabled is 30% opacity. Pressed is a #333 fill (primary) or a #F2F2F2 fill (outline).

## Layout
- 20 px side margins on a 4 px grid.
- Rows are 56 px with full-width hairlines between them; no cards.
- Every screen has a title:
  - CHATS uses the wordmark masthead.
  - FILES and PROFILE get a serif title.
  - A chat shows the person's name in uppercase.
- **Tabs:** text-only uppercase labels (ALL / UNREAD, ALL / PHOTOS / DOCUMENTS). The active one is black, weight 500 and underlined; the others are #555.
- **Bottom bar:** CHATS / FILES / PROFILE as text, 56 px tall, with a hairline on top. The active item is black with a 1 px underline; the unread count is a small superscript number.

## Chat
- **Bubbles:**
  - My bubbles are **black with white text**. Theirs are **white with a #D4D4D4 hairline** and black text.
  - Square corners, padding 10/14, a 2 px gap inside a run and 12 px between runs.
- **Meta:** time 10 px uppercase grey plus Lucide ticks: one check for sent, two for delivered, two in black for read.
- **Typing:** "TYPING…" as 10 px grey caption text under the last message and in the header. No bouncing dots.
- **Reactions:**
  - The standard emoji ❤️ 👍 😂 😮 😢 😡.
  - The picker is a white strip with a hairline. The picked one is underlined.
  - The badge is a small white square with a hairline holding the emoji (plus a count).
  - Old sticker reactions map back to the set: 👊 to 👍, ⚡ to 😮, 🔥 to ❤️, 🙏 to 👍.
- **Composer:**
  - The input is a hairline field.
  - "+" and the mic are thin icons.
  - **SEND** is a black text button that appears when you type.
- **Background:** plain white, always. The background setting and picker are removed.

## Avatars
I chose **monochrome monograms** (initials in Tinos on a #F2F2F2 disc) over black-and-white ink animals:
- Zara never uses illustration in its UI.
- The initials repeat the wordmark's type, so identity reads as typography.
- They stay legible at 28 px.

The character picker is removed. Old avatar choices are ignored when rendering, so nothing breaks on the wire.

## Icons
- Lucide, **stroke 1.5**, black (`currentColor`).
- 20 px in rows and inline, 24 px in bars.
- Icons are used only where a word would be clumsy: back, search, bell, attach, mic, ticks, file type. Navigation is words.

## Motion
- Only fades (150–200 ms) and short 8 px slides (220 ms ease-out) for sheets, menus and new rows.
- No scale pops, hops, bursts, wiggles, rings or spring overshoot. The typing dots are gone.
- `prefers-reduced-motion` turns everything off.

## Profile (essentials only)
1. Avatar monogram.
2. Name, editable inline with a SAVE text button.
3. NOTIFICATIONS AND SOUND: Message sound and Allow alerts, with a one-line note.
4. DELETE ALL MY DATA (text button, with a confirm sheet).

The footer is one line of 11 px links: PRIVACY · TERMS · DATA, plus the version. These are kept because Play requires the policy to be reachable in-app.

Removed: About, Default background, the hero burst, the character picker and the support card.

## App icon
- An **"N" monogram in Bodoni Moda** (weight 560, optical size 14), white on black. It is the wordmark's first letter, with nothing else.
- The monochrome (themed) layer uses the same glyph.
- The splash is a black N on white.


## Polish and reduction pass (9:44–9:49 PM NPT)
**Type scale (one per role).**
- Hero wordmark on the intro is 56 px.
- The screen title is 36 px, and the Chats wordmark matches it.
- Sheet and section titles are 28 px; the chat-header name is 22 px. All of these are Bodoni Moda 600, #000, uppercase, with optical sizing; tracking is −0.025em on the wordmark and −0.015em on titles.
- Body and list text is Tinos 16 px. Labels, tabs, buttons, times and counts are Inter 12–14 px at weight 500–600.

**Spacing.** An 8 pt grid.
- Side margins are 20 px everywhere: lists, sheets, the chat scroller, the legal page, and the header and composer icons (10 px padding plus the 44 px hit area's inset).
- Screen titles start 24 px below the safe area.
- Rows are 56 px.
- Groups are separated by whitespace (36 px), not frames.

**Reduction.**
- The chat header is back · name · one overflow (⋯). Alert, Search in chat, per-person alerts, Block and Report all live in that one sheet; tapping the name opens it too.
- Chat list rows have no dividers. Files has no section captions and no file-type badge.
- Reaction badges have no frames. The "is away" bar is gone, because the header already says Offline.
- The composer is + · underlined field · mic, and the mic becomes SEND once there is text. There is never a disabled button.
- The profile is avatar + name + EDIT NAME, then Notifications and sound, then Delete all my data, then the Privacy · Terms · Data links. The name is edited in its own sheet, with one primary Save.
- Intro: wordmark, one sentence, the name field and one primary Continue.
- Every screen has at most one filled black button.

**Motion.** One curve and one duration: 220 ms, cubic-bezier(0.2, 0.7, 0.2, 1).
- Opening a chat or the legal page slides it in 16 px with a fade. Switching tabs and going back cross-fades.
- Sheets rise in 240 ms on the same curve, and the long-press veil and menu use 220 ms.
- Reduced motion turns all of it off.
- The Android back button closes the top sheet first, then the chat, then the app.
