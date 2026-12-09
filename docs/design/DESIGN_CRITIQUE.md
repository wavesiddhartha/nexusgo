> **Current critique (Dec 7, 2026, 9:55 PM NPT):** see [`zara/DESIGN_CRITIQUE.md`](zara/DESIGN_CRITIQUE.md). The text below is the 7:46 PM critique, kept for history.

# NexusGo design critique (7:46 PM build, before the green redesign)

Reviewed from the current build on emulator B (cobalt "One Year" pass) and the earlier violet
shots. Written candidly so the next pass fixes the right things.

## What is weak
1. **Sterile canvas.** The ground (#E7E7E4) and the earlier white read as flat, digital grey. There's no
   paper, no grain and no warmth, so the chat looks like a settings page. The doodle pattern is the
   only human touch, and on grey it reads as noise, not as a drawing.
2. **One colour doing everything.** Cobalt carries text, icons, chips, buttons and bubbles. It's
   loud, cold and reads as "brand blue", not "garden". It also has no supporting tint scale, so
   cards are a lavender that doesn't relate to anything else.
3. **The hand-made feel stops at the title.** Gaegu appears in "Chats" and a few sheets. Everything
   else (chips, rows, pills, search, the tab bar) is machined: perfect pills, perfect radii, pixel-
   straight hairlines and system icons. There's no wobble, no sketchy underline and no hand-drawn divider.
4. **The mono type fights the friendliness.** DM Mono on chips, timestamps and previews looks like a
   terminal ("Only you", "7:03 PM") and clashes with the soft characters.
5. **Generic components.** The All/Unread chips are two equal slabs. The chat row is a lavender
   slab. The search box is a plain field. Nothing has a point of view.
6. **Inconsistent icon language.** Filled Ionicons (tab bar, bell, send) sit next to line-art characters
   drawn with round 2.6 px strokes. The two never meet in the middle.
7. **Empty space is wasted.** A one-chat list leaves 70 % of the screen blank. There's no character, no
   note and no invitation.
8. **Status colours are off-system.** Grey offline dots and a green online dot don't come from the palette.
9. **Micro-copy is functional, not playful.** "Only you", "Search", "No files yet" say what, not who.

## What already works (keep)
- iMessage mechanics: grouped bubbles with tails, meta under the last bubble, ticks, typing dots,
  tapback lift with the reaction pill and menu, the reply quote and the composer layout.
- The line-art characters and their anime-style names, which are the strongest identity asset.
- Coach marks, the alert sheet structure, pinned favourites and the Settings sheets.

## Direction for the next pass
- A **soft garden green** system with a real tint scale, used on bubbles, buttons, ticks, chips, cards,
  the tab bar and the backgrounds.
- **Cream paper with a green cast plus a fine grain texture** everywhere. Doodles at low opacity in the chat.
- **Handwriting (Gaegu)** for titles, names, empty states, coach marks, date pills, profile and
  character names. DM Sans for body and message text. Drop the mono.
- **Hand-drawn primitives**: wobbly SVG-like borders (irregular elliptical radii and ink outlines),
  hard pencil offset shadows, sketchy title underlines, hand-drawn wavy dividers, a small set of
  hand-drawn icons for the tab bar and accents, and doodle sparkles in the empty states.
- **Playful micro-copy** in the characters' voice.
