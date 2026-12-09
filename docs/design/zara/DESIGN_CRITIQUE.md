# Addendum, 10:20 PM NPT: semantic colour + emoji avatars
- Red appears only on actions that destroy something, which matches iOS, Material and ChatGPT. Confirm sheets lead with a red filled pill.
- A little colour does real work: a green dot means online, blue means link, read or unread, and the pastel avatar discs make people easy to tell apart. Black stays the primary colour, and nothing is decorative.
- **Watch:** emoji glyphs depend on the device's emoji font (Noto on Android), so they look slightly different across phones.

# Addendum, 10:15 PM NPT: round + ChatGPT type
- **Fixed:** the harsh square bubbles and buttons are now 20 px bubbles, pills, 24 px sheets and a round picker and menu. Their bubbles are soft #F2F2F2 with no outline.
- **Fixed:** the Didone and Times mix is now one face (Inter) on ChatGPT's scale, all in sentence case. Nothing is under 400 weight or 12 px, and grey text is #5D5D5D.
- **Still open:** the Chats wordmark is now just "NexusGo" set in Inter 600. That is clean, but it is less distinctive than a drawn logo, so a custom wordmark is worth doing later.
- **Fixed:** the app icon, splash and notification icon are redrawn as an Inter semibold "N", white on black, to match.

# NexusGo design critique: editorial black and white (Dec 7, 2026, 9:55 PM NPT)

This is a self-critique of the build in the journey screenshots (`journey/01…26`, emulator B). It was written before pushing. It replaces the 7:46 PM critique, which is kept below for history.

## What now works
- **Headings read first.** The wordmark, screen titles, sheet titles and chat-header name are Bodoni Moda 600 in pure black. At 2.6× density the hairlines stay visible at 22 px, where the 400-weight Bodoni and the first Tinos pass both looked faint.
- **One voice per job.**
  - Bodoni is for headings.
  - Tinos is for anything you read (messages, previews, legal text).
  - Inter is for anything you scan (labels, times, counts, tabs, buttons, inputs).
  - The Astryx sheets no longer fall back to Figtree/Roboto.
- **Contrast.**
  - Text is #000, #333 or #555 (7.5:1 or better).
  - No weight is under 400.
  - Labels are 12 px or larger, at 500–600 weight, with tracking of 0.06em or less.
  - Disabled controls sit at 50%. They are exempt from WCAG contrast, but they are no longer the near-invisible 30%.
- **Fewer things.**
  - The chat header went from four controls to three.
  - The profile went from eight blocks to four.
  - The chat list has no dividers, and the composer shows one action at a time.
  - Every screen has at most one black button.
- **Rhythm.** There are 20 px side margins on every screen, a 24 px title offset, 56 px rows, and whitespace between groups instead of frames.
- **Motion.** There is one 220 ms curve for screens, menus and sheets. Nothing hops, bounces or bursts.

## What is still weak (honest list)
1. **The demo intro doesn't advance.** In `?demo=intro`, Continue keeps the sheet up because there is no native rename. A real first launch closes it. The journey shows the intro from the demo scene so that Siddhartha's real data on emulator B wasn't reset.
2. **Emoji are the only colour.** The reactions (❤️ 👍 😂 😮 😢 😡) and sent emoji stickers are full-colour system emoji. That was the user's explicit ask, but it breaks strict black and white. A monochrome emoji font would fix it, at a cost to legibility.
3. **Alert is one tap deeper.** It now lives in the ⋯ sheet, not the header. That is cleaner, but the core feature is less discoverable. A first-use coach mark on ⋯ could restore it.
4. **The reaction badge overlaps the bubble's corner** by 12 px. It's intentional (iMessage-like), but on very short bubbles ("Hi") it covers the last letters' corner space.
5. **Uppercase Bodoni names with mixed scripts** (Devanagari, Japanese) fall back to the system serif. That is untested on device.
6. **Not verified with two phones.** Typing, delivery ticks, Alert ring and file transfer were not re-run end to end this round; only emulator B was used, per the brief.
7. **Dead code:** FaceArt and characters.ts are no longer drawn. They are kept for the wire format and should be pruned later.

## Next pass, if wanted
- A monochrome emoji option in Profile, if strict black and white matters more than colour emoji.
- A coach mark on ⋯ for Alert on first chat open.
- Two-phone regression: messaging, files, voice notes, ticks, typing, Alert, sounds, search, Block/Report.
