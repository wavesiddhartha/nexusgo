# NexusGo app icon

The mark is an original **N whose two ends are linked nodes**: a bold round-capped N with a ring at the bottom-left
and the top-right, two devices on the same Wi-Fi joined by one line. Ink (#0D0D0D) and white only.

- Sources: `../nexusgo-mark.svg` (badge), `../nexusgo-mark-glyph.svg` (bare N), `../nexusgo-lockup.svg` (badge + wordmark, Inter 600).
- Everything is generated from one definition in `../make_icons.py` (run from the repo root; needs Pillow):
  launcher (adaptive foreground/background/monochrome, legacy square and round), notification, splash (vector and PNG),
  web icons, favicon and `apps/web/src/components/lan/Logo.tsx`.
- Adaptive foreground: the mark is ~47x52 dp inside the 66 dp safe zone, on a solid ink background.
