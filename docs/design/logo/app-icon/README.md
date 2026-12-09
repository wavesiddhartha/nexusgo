# NexusGo app icon

The mark in use is **option A: one continuous round-ended stroke drawing a geometric N**, white on ink (#0D0D0D).
It is one shape, has no small details, and stays legible at 24 px and as a 48 dp launcher icon.

Four minimal options live in `../options/` (A–D). To switch, run from the repo root:
`python3 docs/design/logo/make_icons.py --mark B` (needs Pillow). That regenerates the launcher (adaptive
foreground/background/monochrome, legacy square and round), notification, splash, web icons, favicon and
`apps/web/src/components/lan/Logo.tsx` (the in-app header).
