> **Superseded (Dec 7, 2026, 9:07 PM NPT round):** the current direction is the black-and-white editorial spec in [`zara/DESIGN_SPEC.md`](zara/DESIGN_SPEC.md), with its research in [`zara/RESEARCH.md`](zara/RESEARCH.md). Everything below is the earlier One Year blue spec, kept for history.

# NexusGo design spec — One Year blue + hero vibe (Dec 7, 2026, 8:17 PM NPT round)

Builds on the clean neutral spec below (structure, Inter, pill buttons, hairlines stay). Changes this round:

## Icon system: Lucide (Dec 7, 2026)
- All UI icons are `lucide-react`, behind one wrapper `components/lan/Icon.tsx`. The old names are kept, so call sites read `<Icon name="notifications" />`.
- Sizes snap to 16 (inline meta only), 20 (rows, chips, composer, header) or 24 (tab bar, big tiles).
- Stroke is 2 at 16/20 px and 1.75 at 24 px. There are no filled variants.
- Colour comes from `currentColor`. Actions and navigation use accent `#1C00CA`. Placeholder and meta use `--ink-faint`. Destructive uses `--danger`. Icons on blue fills are white.
- The custom sticker reactions stay as SVG illustrations (`heroArtData.ts`). They are not icons.

## Shape and spacing
- Radii: 999 for pills and buttons, 22 for bubbles (8 on grouped corners), 20 for cards and sheets, 18 for small surfaces and thumbnails.
- Spacing runs on a 4 px grid. Screen gutters are 16 px and row height is 52 px. Tap targets are at least 44 px (the header buttons are 44 × 44).
- Motion: 160–220 ms ease-out for presses and sheets, a 420 ms sticker pop, a tab icon hop and a slow 24 s burst spin. All of it is off under reduced motion.

## Colour
- **Primary = One Year blue `#1C00CA`** (sampled from the One Year: Daily Journal Play Store screenshots: dominant pixel rgb(28,0,201)–(29,0,202); oneyear.garden's CSS token is `#1c00ca`). Press `#15009E`, soft tint `#EBE8FF`, wash `rgba(28,0,202,.06)`.
- Primary buttons, my bubbles, send/record, selected filter pills, active tab, switches, unread badges, read ticks, row icons, Back chevron: blue.
- Secondary buttons: blue tint `#EBE8FF` with blue text. Ghost: blue text.
- Text stays dark grey `#1F1F24` (soft `#5C5C66`, faint `#8E8E98`). Spark yellow `#FFC531` and hero red `#FF4D5E` appear only inside art/stickers and the tab badge.

## Hero art (all original; no Marvel/DC/anime characters, logos or costumes)
- Chibi heroes: round head, eye-mask, spiky hair, short cape, bolt chest mark; poses fist-up, hands-on-hips, flying. Single blue ink with flat patches. Source: `refine/genz/art/heroart.py` → `components/lan/heroArtData.ts`.
- **Chat backgrounds** (tile 240 px, 7–10 % opacity, so bubbles stay readable): Hero City, Chibi Squad, Night Patrol (`#EEF0FA` base), Power Burst, Sky Dash; plus White, Mist, Ink friends.
- **Sticker reactions** (64×64 SVG, white sticker edge, soft shadow): Heart shield ❤️, Fist bump 👊, Laugh mask 😂, Lightning wow ⚡, Sad chibi 😢, Fire cape 🔥. The emoji is what goes over the wire (older 👍 😮 🙏 map to fist / wow / fire). Applying one plays `nx-sticker-pop` (scale + tilt, 420 ms); badges on bubbles show stickers at 22 px.
- `HeroArt`: a slowly turning blue-tint energy burst with yellow sparks behind a hero or avatar — onboarding preview, profile avatar, empty states.

## In-chat background
- Header palette button and the contact sheet "Background" tile open a compact sheet; long-press on empty chat space opens it too.
- Horizontal live thumbnails (92×132, two mini bubbles); tapping applies instantly to the chat behind. "Use default · X" clears the chat's own pick; "Make default" promotes it.
- Stored per chat in `nexus.chatbg.peer.v1`; the global default stays in You → Look → Default background (`nexus.chatbg.v2`).

## App icon
- White chat bubble wearing a blue hero mask, with a yellow bolt, on `#1C00CA`; adaptive foreground/background/monochrome vectors, round + square mipmaps, splash mark on a blue disc, web icons. Source `refine/genz/icon/icon.py`.

## Micro-interactions and copy
- Active tab: blue pill behind the icon + a small hop. Avatar grid: selected scales 1.06 with a blue ring. Scanning dot pulses.
- Copy: "Who are you today?", "Let’s go, {name}", "Your squad isn’t here yet", "All caught up. Hero rest unlocked.", "No hits for “q”", "Your vault is empty", "Send a wave 👋", "Pick a vibe", "New look saved ✨".

---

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
