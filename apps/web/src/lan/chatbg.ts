'use client';

import { useCallback, useEffect, useState, type CSSProperties } from 'react';

/**
 * Chat backgrounds: original procedural art, no stock images. Every one is a single SVG tile (or one
 * soft wash) used as a CSS background on one static layer behind the messages, so scrolling costs nothing.
 * Light mode only; each is kept low contrast so bubbles and text stay readable.
 */
export type BgId = 'doodle' | 'notes' | 'waves' | 'stars' | 'dots' | 'grain' | 'topo' | 'peach' | 'lilac' | 'mint' | 'sky' | 'plain';
export const BACKGROUNDS: { id: BgId; label: string }[] = [
  { id: 'doodle', label: 'Doodle' }, { id: 'notes', label: 'Notes' }, { id: 'waves', label: 'Waves' }, { id: 'stars', label: 'Stars' },
  { id: 'dots', label: 'Dots' }, { id: 'grain', label: 'Grain' }, { id: 'topo', label: 'Contours' }, { id: 'peach', label: 'Peach' },
  { id: 'lilac', label: 'Lilac' }, { id: 'mint', label: 'Mint' }, { id: 'sky', label: 'Sky' }, { id: 'plain', label: 'Plain' },
];
export const DEFAULT_BG: BgId = 'doodle';

const GLOBAL_KEY = 'nexus.chatbg';
const CHATS_KEY = 'nexus.chatbg.chats';
const EVENT = 'nexus-chatbg';

/* ── Glyphs: 24-unit outlines in the Lucide style (round caps, one stroke), drawn small and tilted ── */
const G: Record<string, string> = {
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  note: '<path d="M9 18V6l9 2"/><circle cx="6.5" cy="18" r="2.8"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><path d="M12 20h.01"/>',
  vinyl: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r=".8"/><path d="M5 12a7 7 0 0 1 7-7"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  arc: '<path d="M4 16a9 9 0 0 1 16 0"/><path d="M8 17a5 5 0 0 1 8 0"/><path d="M12 19h.01"/>',
};
const place = (name: string, x: number, y: number, scale: number, rot: number) =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale}) translate(-12 -12)">${G[name]}</g>`;

interface Look { base: string; ink: string }
const LOOK: Look = { base: '#FFFFFF', ink: 'rgba(13,13,13,0.075)' };

const svg = (w: number, h: number, body: string, attrs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${attrs}>${body}</svg>`;
const uri = (s: string) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
const strokes = (ink: string, body: string, w = 1.3) =>
  `<g fill="none" stroke="${ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;

/** Concentric wobbly rings around a centre, like contour lines on a map. */
function contours(cx: number, cy: number, rings: number, step: number, seed: number) {
  let out = '';
  for (let k = 1; k <= rings; k++) {
    const r0 = k * step;
    let d = '';
    for (let i = 0; i <= 48; i++) {
      const t = (i / 48) * Math.PI * 2;
      const r = r0 * (1 + 0.14 * Math.sin(3 * t + seed + k * 0.4) + 0.08 * Math.sin(5 * t + 2 * seed));
      d += `${i ? 'L' : 'M'}${(cx + r * Math.cos(t)).toFixed(1)} ${(cy + r * Math.sin(t)).toFixed(1)}`;
    }
    out += `<path d="${d}Z"/>`;
  }
  return out;
}

/* Tile sizes are multiples of 8 px, so they land on whole device pixels at 2x, 2.625x, 3x and similar densities: no soft or uneven tiles. */
/** Washes scale with the width only, so opening the keyboard or a taller screen never rescales them. */
const WASH = '100% auto';
const wash = (base: string, blobs: [number, number, number, string][]) => {
  const defs = blobs.map(([x, y, r, c], i) => `<radialGradient id="g${i}" cx="${x}" cy="${y}" r="${r}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${c}" stop-opacity="0.8"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('');
  const fills = blobs.map((_, i) => `<rect width="400" height="1000" fill="url(#g${i})"/>`).join('');
  return svg(400, 1000, `<defs>${defs}</defs><rect width="400" height="1000" fill="${base}"/>${fills}`);
};

interface Art { image?: string; size?: string; color: string; repeat?: boolean }

function art(id: BgId): Art {
  const { base, ink } = LOOK;
  switch (id) {
    case 'doodle':
      // The default: fainter and thinner than the other patterns, so a chat still reads as clean white space.
      return { color: base, size: '240px 240px', image: uri(svg(240, 240, strokes('rgba(13,13,13,0.045)',
        place('star', 38, 40, 0.8, -12) + place('music', 122, 30, 0.8, 8) + place('wifi', 204, 52, 0.8, 0) +
        place('heart', 30, 126, 0.75, 14) + place('vinyl', 104, 114, 0.9, 0) + place('chat', 184, 132, 0.8, -8) +
        place('spark', 58, 204, 0.7, 0) + place('note', 150, 204, 0.8, 10) + place('bolt', 214, 206, 0.6, 12), 1.1))) };
    case 'notes':
      return { color: base, size: '224px 224px', image: uri(svg(224, 224, strokes(ink,
        place('music', 40, 36, 0.85, -10) + place('note', 130, 28, 0.8, 12) + place('note', 190, 96, 0.7, -14) +
        place('music', 80, 118, 0.8, 8) + place('note', 24, 178, 0.75, 6) + place('music', 150, 184, 0.85, -6)))) };
    case 'waves':
      return { color: base, size: '200px 200px', image: uri(svg(200, 200, strokes(ink,
        place('wifi', 36, 36, 0.9, 0) + place('arc', 130, 30, 0.9, 20) + place('wifi', 168, 112, 0.8, -30) +
        place('arc', 62, 112, 0.9, -15) + place('wifi', 118, 172, 0.8, 8) + place('arc', 20, 180, 0.7, 30)))) };
    case 'stars':
      return { color: base, size: '200px 200px', image: uri(svg(200, 200, strokes(ink,
        place('star', 34, 34, 0.7, 10) + place('spark', 120, 24, 0.7, 0) + place('star', 176, 84, 0.55, -14) +
        place('spark', 58, 104, 0.55, 0) + place('star', 120, 150, 0.7, 6) + place('spark', 28, 172, 0.7, 0)) +
        `<g fill="${ink}"><circle cx="82" cy="60" r="1.6"/><circle cx="168" cy="30" r="1.4"/><circle cx="150" cy="104" r="1.4"/><circle cx="14" cy="120" r="1.4"/><circle cx="176" cy="176" r="1.6"/><circle cx="80" cy="190" r="1.4"/></g>`)) };
    case 'dots':
      return { color: base, size: '24px 24px', image: uri(svg(24, 24, `<circle cx="12" cy="12" r="1.3" fill="${ink}"/>`)) };
    case 'grain': {
      // Black speckle whose opacity follows the noise: about 3% on average, never above 7%, so text stays crisp on it.
      const filter = `<filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.13 0 0 0 -0.035"/></filter>`;
      return { color: base, size: '200px 200px', image: uri(svg(200, 200, `${filter}<rect width="200" height="200" filter="url(#n)"/>`)) };
    }
    case 'topo':
      return { color: base, size: '336px 336px', image: uri(svg(336, 336, strokes(ink, contours(96, 100, 5, 14, 1.2) + contours(244, 238, 5, 14, 3.4), 1.2))) };
    case 'peach':
      return { color: '#FFF4EE', size: WASH, image: uri(wash('#FFF4EE',
        [[80, 140, 260, '#FFD2B8'], [330, 470, 280, '#FFE6B0'], [120, 860, 300, '#FBC4D2']])) };
    case 'lilac':
      return { color: '#F6F2FF', size: WASH, image: uri(wash('#F6F2FF',
        [[320, 110, 260, '#D8CCFF'], [60, 490, 280, '#F0C9F4'], [300, 880, 300, '#C8DBFF']])) };
    case 'mint':
      return { color: '#F0FAF4', size: WASH, image: uri(wash('#F0FAF4',
        [[90, 130, 270, '#BDEFD2'], [340, 500, 270, '#BFE9EE'], [100, 880, 300, '#E1F2B8']])) };
    case 'sky':
      return { color: '#F1F7FF', size: WASH, image: uri(wash('#F1F7FF',
        [[320, 140, 280, '#BEDBFF'], [60, 520, 270, '#C2EBF2'], [330, 890, 290, '#D9D3FF']])) };
    default:
      return { color: base };
  }
}

const cache = new Map<string, Art>();
function cached(id: BgId): Art {
  let hit = cache.get(id);
  if (!hit) { hit = art(id); cache.set(id, hit); }
  return hit;
}

/** CSS for the background layer. scale < 1 makes a picker thumbnail: one flat image, because a repeating tile per thumbnail makes some phones tear the sheet while it draws. */
export function bgStyle(id: BgId, scale = 1): CSSProperties {
  const a = cached(id);
  if (!a.image) return { backgroundColor: a.color };
  const size = a.size || 'auto';
  if (size === WASH) {
    return { backgroundColor: a.color, backgroundImage: a.image, backgroundSize: size, backgroundRepeat: 'no-repeat', backgroundPosition: scale !== 1 ? 'center 30%' : 'center top' };
  }
  if (scale === 1) {
    return { backgroundColor: a.color, backgroundImage: a.image, backgroundSize: size, backgroundRepeat: 'repeat', backgroundPosition: 'center top' };
  }
  const [tw, th] = size.split(' ').map(part => Math.round(parseFloat(part) * scale));
  const src = /^url\("(.*)"\)$/.exec(a.image)?.[1] || '';
  const flat = svg(THUMB_W, THUMB_H, `<defs><pattern id="p" width="${tw}" height="${th}" patternUnits="userSpaceOnUse"><image href="${src}" width="${tw}" height="${th}"/></pattern></defs><rect width="${THUMB_W}" height="${THUMB_H}" fill="url(#p)"/>`);
  return { backgroundColor: a.color, backgroundImage: uri(flat), backgroundSize: '100% 100%', backgroundRepeat: 'no-repeat', backgroundPosition: 'center' };
}
const THUMB_W = 120;
const THUMB_H = 92;

/* ── Saved choice: a default for every chat, and an optional override per chat ─────────────────── */
const valid = (v: unknown): v is BgId => BACKGROUNDS.some(b => b.id === v);

function readAll(): { global: BgId; chats: Record<string, BgId> } {
  try {
    const g = localStorage.getItem(GLOBAL_KEY);
    const raw = JSON.parse(localStorage.getItem(CHATS_KEY) || '{}') as Record<string, unknown>;
    const chats: Record<string, BgId> = {};
    for (const [k, v] of Object.entries(raw)) if (valid(v)) chats[k] = v;
    return { global: valid(g) ? g : DEFAULT_BG, chats };
  } catch { return { global: DEFAULT_BG, chats: {} }; }
}

const warmed = new Set<string>();
/** Decodes a background's image ahead of time, so opening a chat never shows a blank frame first. */
export function prewarm(id: BgId) {
  if (typeof window === 'undefined' || warmed.has(id)) return;
  warmed.add(id);
  const image = cached(id).image;
  const src = image && /^url\("(.*)"\)$/.exec(image)?.[1];
  if (!src) return;
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  void img.decode?.().catch(() => undefined);
}

export function useChatBg(peerId?: string) {
  // Read the saved choice up front: starting from the default and correcting after mount would flash the wrong one.
  const [state, setState] = useState(() => (typeof window === 'undefined' ? { global: DEFAULT_BG as BgId, chats: {} as Record<string, BgId> } : readAll()));
  useEffect(() => {
    const all = readAll();
    setState(all);
    const warm = () => { prewarm(all.global); Object.values(all.chats).forEach(prewarm); };
    const timer = setTimeout(warm, 250);
    const sync = () => setState(readAll());
    window.addEventListener(EVENT, sync);
    return () => { clearTimeout(timer); window.removeEventListener(EVENT, sync); };
  }, []);
  const setGlobal = useCallback((id: BgId) => {
    try { localStorage.setItem(GLOBAL_KEY, id); } catch { /* private mode */ }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  const setChat = useCallback((chat: string, id: BgId | null) => {
    try {
      const { chats } = readAll();
      if (id) chats[chat] = id; else delete chats[chat];
      localStorage.setItem(CHATS_KEY, JSON.stringify(chats));
    } catch { /* private mode */ }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  const override = peerId ? state.chats[peerId] || null : null;
  return { global: state.global, override, id: override || state.global, setGlobal, setChat };
}
