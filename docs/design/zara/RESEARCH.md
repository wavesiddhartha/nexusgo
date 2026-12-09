# Zara design research for NexusGo (Dec 7, 2026)

How I worked: I went through research, looking and thinking in several rounds.
1. Read write-ups.
2. Pulled the real store screenshots.
3. Opened zara.com in Chrome on emulator B and read the computed styles of the live page over DevTools.
4. Went back to the write-ups to check what I had seen.

Screens I captured are in `ref/`:
- z1–z5: product page
- z6: menu banner state
- z7: search
- `src/play/`: Play Store screenshots
- `src/ios/`: App Store screenshots

## 1. What the live site actually uses (measured, not guessed)
I read these from zara.com/us/en (mobile, Chrome 1xx on Android) through `getComputedStyle`.

| Element | Font | Size | Weight | Case | Tracking | Colour |
|---|---|---|---|---|---|---|
| Body / UI text | Helvetica Now Text | 12–13 px | **300** (light) | mixed | normal | #000 |
| Nav and tab labels (CAMPAIGN, NEW ARRIVALS) | Helvetica Now Text | 11–13 px | 300 | UPPER | normal–0.8 px | #000 |
| Micro labels (THE NEW, GIFT GUIDE) | Helvetica Now Text | **10 px** | 300 | UPPER | 0.56–0.76 px | #000 |
| Tiny tags (NEW, SPORTSWEAR) | Helvetica Now Text | 8 px | 300 | UPPER | 1 px | #000 |
| Section headings (WOMAN / MAN / KIDS) | **Times New Roman stack (serif)** | 24 px | 400 | UPPER | **−1 px** | #000 |
| Active tab (Description) | Helvetica Now Text | 13 px | **500** | UPPER | 0.8 px | #000 |
| Product name | Helvetica Now Text | 12–13 px | 300 | UPPER | normal | #000 |
| Price | same as name, never bold | | | | | |

Buttons (all of them):
- **border-radius 0**.
- No shadow.
- Height **32 px**.
- 13 px, weight 300, uppercase.

The two variants:
- **ADD** is a white fill with a **one-device-pixel black hairline** (0.38 css px at DPR 2.6).
- **OPEN APP** is a **solid black** fill with white text.

Fonts loaded on the page:
- Helvetica Now Text in 300/500/700 (UI).
- "BaronMTModern" and other campaign faces (display).
- No icon font. The icons are thin SVG strokes.

The only colour in the UI was a pink "SPECIAL PRICES" sale link. Everything else is #000 on #fff.

## 2. What I saw (screens)
- **Header:** a thin hamburger, then bookmark, search and a bag drawn as a hairline box with the count inside ("0"). There are no badges or colour.
- **Product page:**
  - Full-bleed photo.
  - Below it: a tiny "NEW" tag, the name in uppercase light 13 px, then the price in the same style.
  - A full-width hairline **ADD** button.
  - Vast whitespace.
- **Search:**
  - No box, no fill.
  - The placeholder "WHAT ARE YOU LOOKING FOR?" is tiny, grey and uppercase, centred.
  - Category tabs (WOMAN MAN KIDS HOME) are plain uppercase text; the active one is darker and weight 500.
- **App (Play / App Store screenshots):**
  - The home screen is one huge photo with the wordmark set enormous, bleeding off the edges.
  - The bottom bar is a hairline house glyph with a **dot under the active item**, then "MENU", a dotted-circle search, "CUENTA" (account), and a bag box with the number.
  - **Text labels instead of icons** in the centre.
  - Thin, light, black on white.
- **App icon:** the black wordmark on white, nothing else.

## 3. What the write-ups say
- **Logo:**
  - Baron & Baron (Fabien Baron) redrew the logo in 2019 as an all-caps **Didone** (Didot-like) with letters kerned so tight they overlap. It is a nod to his 1990s *Harper's Bazaar* typography.
  - The goal was a luxury and editorial feel (Dezeen, Creative Bloq, designboom, WhatFontIs).
  - Typographers hated the legibility. Takeaway: the overlap is for the **mark only**, never for UI text.
- **Art direction over merchandising:**
  - Navigation is tucked away, text is "small uppercase labels used like captions".
  - Imagery and whitespace do the work (Attlas Design, "Zara website design: why it divides opinion").
- **Design-system summary** (Laith0003/ux-skill `zara-DESIGN.md`):
  - Pure white canvas and pure black ink, with **no accent colour** (no red CTA, no blue link).
  - A Didone serif at weight 400 for display; **never bold the Didone**.
  - All-caps tracked sans for chrome.
  - Hairline #e8e8e8 borders.
  - Size picker: hairline chips whose active state inverts to black.
  - Errors stay black, not red.
  - Slow, quiet motion: 400 ms ease-out drawer, cross-fades, **no bouncy pops**.
  - Copy has no exclamation marks, spare nouns, and verbs like "ADD", "REMOVE".
- **The usability critique** (Pratt IXD critique, Medium heuristic evaluations, Christine Corbin's CRO audit, Mira Wegman's case study):
  - Text is too small and thin, grey contrast is low, the active state is too subtle ("a tiny line under MENU"), and page titles are missing.
  - **Lesson for NexusGo:** keep the look but fix these four things.
    - Body text at 15–16 px.
    - Greys no lighter than #737373.
    - A clear active state (weight change plus an underline).
    - A real title on every screen.

## 4. What I take for NexusGo (and what I don't)
**Take:**
- Black, white and greys only.
- A Didone for the wordmark and big titles at weight 400.
- A neutral sans for everything else.
- Tiny uppercase tracked labels.
- Hairlines (1 px #e5e5e5, or black for inputs and outline buttons).
- **0 radius** on buttons, inputs, sheets, tiles and bubbles.
- Text buttons and underlines.
- No shadows.
- Fades and short slides only.

**Don't take:**
- Zara's tiny 10 px body text or #999 greys (accessibility).
- The hidden navigation.
- The overlap kerning on UI text.
- Their logo, fonts (Helvetica Now, Didot LT and BaronMTModern are licensed), photos or the word ZARA. We use our own NEXUSGO wordmark set in OFL fonts.

**Fonts chosen (both SIL OFL):**
- **Bodoni Moda** (indestructible type*, variable opsz/wght) for the wordmark and titles. It is the closest open high-contrast Didone; its optical size axis keeps hairlines crisp at 34–64 px.
- **Inter** (already in the app) at weights 300/400/500 for UI. In a side-by-side specimen I compared Hanken Grotesk, Public Sans and Inter. Inter 300 is the nearest open match to Helvetica Now Text Light in colour and width, and it renders reliably in the Android WebView.

## Sources
- Live zara.com/us/en, mobile, read via Chrome DevTools on an Android emulator, Dec 7, 2026 (computed styles above; screenshots in `ref/`).
- Google Play listing com.inditex.zara (screenshots in `src/play/`); App Store id547951480 (`src/ios/`).
- Dezeen, "Zara logo gets controversial revamp by Baron & Baron" (Feb 2019). https://www.dezeen.com/2019/02/04/zara-logo-controversial-rebrand-baron-baron/
- Creative Bloq, "New Zara logo has been kerned into oblivion" (Jan 2019). https://www.creativebloq.com/news/new-zara-logo-has-been-kerned-into-oblivion
- designboom, "ZARA's new logo squeezes out criticism". https://www.designboom.com/design/zara-new-logo-baron-baron-02-05-2019/
- WhatFontIs, "How Zara rebranded itself" (Didot LT Pro). https://www.whatfontis.com/blog/how-zara-rebranded-itself/
- Attlas Design, "Zara Website Design: Why It Divides Opinion". https://www.attlasdesign.com/articles/zara-website-design
- Laith0003/ux-skill, references/brands/zara-DESIGN.md. https://github.com/Laith0003/ux-skill/blob/main/references/brands/zara-DESIGN.md
- Pratt IXD, "Design Critique: Zara (iOS) App" (2022). https://ixd.prattsi.org/2022/02/23917/
- J. Yu, "Heuristic Evaluation of the ZARA Mobile Application" (Medium, 2023). https://medium.com/@jyudesignstudio/heuristic-evaluation-of-the-zara-mobile-application-625436adc8bd
- K. Maheshwari, "Heuristic evaluation … Adidas, H&M, Nike, Zara" (Medium, 2024): bottom search bar, uppercase everywhere, text nav HOME / MENU / ACCOUNT / BAG.
- Christine Corbin, "Zara: UX and CRO Audit". https://www.christinecorbin.com/add-to-cart/zara-cro-ux-audit
- Mira Wegman, "Zara UX Case Study". https://www.mirawegman.com/zara-ux-case-study


## Revision, 9:33 PM NPT: Times-style serif and legibility
Siddhartha pointed out that Zara's serif reads like Times New Roman, and that the first build's type (Bodoni Moda hairlines, Inter 300, 10–11 px labels, #737373 greys) was hard to read on the phone. Changes:
- The serif is now **Tinos** (googlefonts/tinos, SIL OFL 1.1, metric-compatible with Times New Roman; Liberation Serif was the alternative). It has sturdy hairlines, so it survives small launcher sizes and 26 px sheet titles.
- Readability beats fidelity: no weights under 400, body at least 16 px, labels at least 12 px at weight 500 with tracking of 0.06em or less, and greys no lighter than #555 (7.5:1).

## Revision, 9:38 PM NPT: Didone headings back
Siddhartha asked for a Zara-like display face for headings: Zara's wordmark and editorial titles are a high-contrast Didone. The wordmark, screen titles, sheet titles and the chat-header name use **Bodoni Moda** again, now at weight 500–600 with optical sizing so the hairlines don't disappear. Tinos stays for body and list text, and Inter for small UI text.

## Revision, 10:08 PM NPT: ChatGPT typography and round shapes
- Feedback: the square bubbles and buttons felt harsh ("kashi"), and the Bodoni headings didn't land. Siddhartha wants round, comfortable shapes and ChatGPT's typography.
- ChatGPT's chat UI uses the platform sans (`ui-sans-serif, -apple-system, system-ui…`), with no web font, at weights 400/500/600:
  - body 16/24;
  - buttons 14/600;
  - secondary 14/20;
  - captions 12/16;
  - prompt title 24/28;
  - page titles at weight 600.
- OpenAI Sans (formerly Söhne) appears only on openai.com and is proprietary. Inter is the closest open match.
- Sources: getappdesign.md/designs/chatgpt, ds.dotui.org/systems/chatgpt, font-inspector.com/fonts-used-by/chatgpt, shadcn.io/design/openai (all retrieved Dec 7, 2026).
