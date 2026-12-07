# NexusGo design spec — clean neutral (Dec 7, 2026, 8:04 PM NPT direction)

Replaces the hand-drawn blue spec (kept as `DESIGN_SPEC.blue-handmade.md`). The hand-drawn and green directions are dropped.

## Direction
Calm, modern product UI in the style of OpenAI's own apps (openai.com, ChatGPT): mostly white and greys,
near-black primary actions, one restrained accent, large tight headings, generous whitespace, hairline
dividers, soft shadows, smooth short motion. **Style only**: no OpenAI names, logos, fonts or assets are used.
Personality comes from the new ink-friend avatars, not from the chrome.

## Type
- **Inter** (SIL OFL, bundled locally `src/fonts/Inter-Variable.woff2`, weights 400–700, `OFL-Inter.txt`). One family for everything; `--font-display` and `--font-hand` both point at it.
- Large title 34/600, letter-spacing −0.04em. Sheet / empty-state titles 20–26/600, −0.03em. Names in lists 17/600. Body 16–17/400. Secondary 13/400–500 in `--ink-faint`. Section labels 13/500 grey, sentence case.
- No handwriting font, no scribble underlines.

## Colour
| Token | Value | Use |
|---|---|---|
| `--bg`, `--surface`, `--chat-bg` | `#FFFFFF` | page, sheets, chat |
| `--card` | `#F7F7F8` | grouped settings cards, empty-state cards |
| `--fill` / `--fill-strong` | `#F4F4F4` / `#ECECEC` | search pill, composer, secondary buttons, chips, pressed |
| `--ink` / `--ink-soft` / `--ink-faint` | `#0D0D0D` / `#5D5D5D` / `#8F8F8F` | text and icons |
| `--line` | `rgba(0,0,0,.08)` | hairline dividers, header and tab bar edges |
| `--primary` / `--primary-press` | `#0D0D0D` / `#2F2F2F` | primary buttons, send, my bubbles, selected pills |
| `--mine` / `--theirs` | `#0D0D0D` (white text) / `#F1F1F1` | chat bubbles |
| `--accent` | `#6A4FE0` (the blue from fcaddd4) | **minimal**: unread dots/badges, read ticks, typing status, switches, search highlight |
| `--online` | `#10A37F` | presence dot only |
| `--danger` | `#E02E2A` | destructive rows/text |
Light only. Status/nav bars and splash are `#FFFFFF`.

## Shape, depth, motion
- Cards 20 px radius, filled `--card`, no outline. Rows separated by hairlines. Sheets use Astryx's white sheet.
- Bubbles 22 px radius, 8 px on grouped corners, no tails. Mine solid near-black, theirs light grey; media bubbles light grey.
- Floating surfaces (tapback menu, reaction pill, reaction chips) use `--pencil` = `0 1px 2px rgba(0,0,0,.04), 0 8px 28px rgba(0,0,0,.10)`.
- Motion: 160–280 ms, `cubic-bezier(.2,.8,.2,1)`; press = scale .97; reduced-motion respected.

## Buttons (one system, `.nx-btn`)
- Height 48 (sm 36), full pill radius, padding 0 24 (sm 0 16), Inter 16/500 (sm 14), press scale .97, disabled opacity .35.
- **Primary** `.nx-btn-primary`: `#0D0D0D` fill, white text. **Secondary** `.nx-btn-secondary`: `#F4F4F4` fill, ink text. **Ghost** `.nx-btn-ghost`: transparent, ink text, 4 % wash on press.
- Icon buttons: 44 px circles; send/record are solid near-black circles with a white arrow-up.

## Components
- **Search pill** (Chats list + in chat): 44 px pill, `#F4F4F4` (focus `#ECECEC`), filled Ionicons search in grey, grey placeholder "Search chats & messages", live filter of names and message text with highlight, clear (×).
- **Filter pills** (All / Unread, Files filters): 36 px pills, grey; selected solid near-black with white text.
- **Chat header**: white, hairline bottom, centred avatar + 16/600 name + 11 px status; ink Ionicons for back, alert bell (countdown badge) and search.
- **Composer**: white bar with hairline top; grey circle +, grey pill field, black send circle.
- **Tab bar**: white 94 % with blur, hairline top, Ionicons filled (chatbubble / folder-open / person-circle) 24 px, 11/500 labels, ink when active, grey otherwise.
- **Settings (You)**: big avatar with black pencil badge → avatar edit sheet; grouped grey cards with ink icons, values in grey, switches in accent.
- **Avatar edit sheet**: live preview, 6-column grid of 16 characters, 8 soft backdrops, ghost Cancel + primary Save (disabled until changed).
- **Tapback**: white blurred backdrop, lifted bubble, white reaction pill and 18 px-radius menu with soft shadow.
- **Alert sheet**: unchanged mechanics; soft accent rings, primary Reply, secondary Dismiss.
- Icons: Ionicons filled everywhere (hand-drawn icons removed).

## Avatars — "ink friends"
Original artwork drawn as SVG in `refine/chars2/chars2.py` → `components/lan/characters.ts` (16 characters:
Mochi, Kuro, Tora, Usagi, Kuma, Pengin, Fuku, Inu, Kitsune, Kaeru, Tako, Panda, Nezumi, Hiyoko, Neru, Shiro).
- One loose ink line (round caps, Catmull-Rom curves with slight jitter and overshooting strokes), flat patches in the same ink, cream paper (`#FFFDF8`) body fills.
- Two inks: cobalt `#2443C9` and near-black `#151517`, alternating per character.
- Circular crop on 8 soft backdrops (cream, ice blue, mist, blush, sky, butter, sage, grey).
- Inspired by the user's two reference sheets (cobalt ink cats; black doodle cats) for *style only*; nothing traced or copied.
- Used in the avatar picker, profile, chat list, chat header, contact sheet, alert sheet, intro, and empty states (`Illustration`). Peer display names (anime names in NexusEngine.java) are unchanged.
- Chat background options: White (default), Ink friends (7 % cobalt doodles of the characters), Mist, Cream.
