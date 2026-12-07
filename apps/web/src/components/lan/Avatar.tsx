'use client';

import { useId } from 'react';
import { CHARACTERS, type Character } from '@/components/lan/characters';

/**
 * NexusGo ink friends: loose single-line animals with flat patches, each with its own name.
 * An avatar is "c<index>.<tone>" (for example "c3.peach"). Older blob-face keys
 * ("shape.mood.tone") still map to a character. Someone who never picks one gets
 * a character derived from their device id, so it stays the same on every phone.
 */

export const TONES = ['peach', 'mint', 'lilac', 'pink', 'sky', 'cream', 'aqua', 'coral'] as const;
export type Tone = (typeof TONES)[number];
export const CHARACTER_COUNT = CHARACTERS.length;

/** Soft, quiet backdrops so the ink drawing carries the character. */
export const FACE_FILL: Record<Tone, string> = {
  peach: '#F4EFE4', mint: '#E7EDFB', lilac: '#F1EFF8', pink: '#F6EDE9',
  sky: '#DFE8FA', cream: '#FBF3E1', aqua: '#E9F0EC', coral: '#ECEEF2',
};

/** Two inks only: cobalt and near-black, like a single pen. */
export const INKS = { blue: '#000000', black: '#000000' } as const;
export const INK = INKS.black;
const PAPER = '#FFFDF8';

export interface Face { char: number; tone: Tone }

function hash(seed: string) {
  let h = 2166136261;
  for (const ch of seed || 'nexus') h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function faceOf(seed: string, choice?: string): Face {
  const picked = parseFace(choice);
  if (picked) return picked;
  let h = hash(seed);
  const next = () => { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return h; };
  return { tone: TONES[next() % TONES.length], char: next() % CHARACTER_COUNT };
}

export function parseFace(choice?: string): Face | null {
  const value = choice || '';
  const now = /^c(\d{1,2})\.([a-z]+)$/.exec(value);
  const old = now ? null : /^(\d)\.(\d)\.([a-z]+)$/.exec(value);
  const tone = (now ? now[2] : old?.[3]) as Tone | undefined;
  if (!tone || !TONES.includes(tone)) return null;
  // Older blob keys spread across every character instead of clustering on a few.
  const char = now ? Number(now[1]) : hash(value) % CHARACTER_COUNT;
  return { char: char % CHARACTER_COUNT, tone };
}

export function faceKey(face: Face) { return `c${face.char}.${face.tone}`; }
export function characterName(face: Face) { return CHARACTERS[face.char % CHARACTER_COUNT].name; }
export function toneOf(seed: string, choice?: string): Tone { return faceOf(seed, choice).tone; }

/** Just the drawing: one loose ink line plus flat patches. 80×80 grid. */
export function CharacterLines({ character, stroke = 2.4, ink }: { character: Character; stroke?: number; ink?: string }) {
  const color = ink || INKS[character.ink];
  return (
    <>
      {character.parts.map((part, index) => {
        switch (part.k) {
          case 'paper': return <path key={index} d={part.d} fill={PAPER} />;
          case 'patch': return <path key={index} d={part.d} fill={color} opacity={character.ink === 'blue' ? 0.92 : 1} />;
          case 'dot': return <path key={index} d={part.d} fill="none" stroke={color} strokeWidth={stroke * 2.1} strokeLinecap="round" />;
          default: return <path key={index} d={part.d} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />;
        }
      })}
    </>
  );
}

/** A character in its round, softly tinted crop. */
export function FaceArt({ face, size }: { face: Face; size: number }) {
  const character = CHARACTERS[face.char % CHARACTER_COUNT];
  const clip = `nxface${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  // Slightly heavier line at list sizes so the drawing stays crisp.
  const stroke = size < 40 ? 3.2 : size < 64 ? 2.8 : 2.4;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <defs><clipPath id={clip}><circle cx="50" cy="50" r="50" /></clipPath></defs>
      <circle cx="50" cy="50" r="50" fill={FACE_FILL[face.tone]} />
      <g clipPath={`url(#${clip})`}><g transform="translate(2.8 4) scale(1.18)"><CharacterLines character={character} stroke={stroke} /></g></g>
    </svg>
  );
}

/** A character on its own, no backdrop: empty states, tips, onboarding. */
export function Illustration({ index, size, label }: { index: number; size: number; label?: string }) {
  return (
    <svg viewBox="0 0 80 80" width={size} height={size} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <CharacterLines character={CHARACTERS[index % CHARACTER_COUNT]} stroke={2} />
    </svg>
  );
}

/** One or two initials from a display name: "Hinatan" -> "H", "Mango Lassi" -> "ML". */
export function initialsOf(name?: string) {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  const first = [...words[0]][0] || '';
  const second = words.length > 1 ? [...words[words.length - 1]][0] || '' : '';
  return (first + second).toUpperCase();
}

/**
 * Avatar choice, shared with peers as a short key (the engine allows [a-z0-9.]{1,24}):
 *   "e<n>.<colour>"  an emoji from AVATAR_EMOJI on a pastel disc, e.g. "e9.mint"
 *   "i.<colour>"     initials on a pastel disc
 * Anything else (old ink-friend keys, empty) shows initials on soft grey.
 * Indices are append-only so a pick keeps meaning the same emoji on every version.
 */
export const AVATAR_EMOJI = [
  // faces
  '🙂', '😎', '🥳', '🤓', '😇', '🤠', '🥰', '🤗',
  // animals
  '🐱', '🐶', '🦊', '🐼', '🐨', '🐸', '🐧', '🦉', '🐙', '🦋', '🐝', '🐢',
  // nature
  '🌸', '🌻', '🌵', '🍀', '🌈', '🌙', '⭐', '🔥',
  // things
  '🍓', '🥑', '🍩', '🎧', '🎨', '🪴',
] as const;

export const AVATAR_COLORS = {
  cloud: '#EEEEEE', peach: '#FFE2D1', lemon: '#FFF1BF', mint: '#D6F2E1',
  aqua: '#D3F1F0', sky: '#DCEAFF', lilac: '#E8E1FF', pink: '#FFDDEA',
} as const;
export type AvatarColor = keyof typeof AVATAR_COLORS;
export const AVATAR_COLOR_KEYS = Object.keys(AVATAR_COLORS) as AvatarColor[];

export interface AvatarPick { emoji: number | null; color: AvatarColor }

export function parseAvatar(choice?: string): AvatarPick | null {
  const m = /^(?:e(\d{1,2})|i)\.([a-z]+)$/.exec(choice || '');
  if (!m || !(m[2] in AVATAR_COLORS)) return null;
  const emoji = m[1] == null ? null : Number(m[1]);
  if (emoji != null && emoji >= AVATAR_EMOJI.length) return null;
  return { emoji, color: m[2] as AvatarColor };
}

export function avatarKey(pick: AvatarPick) { return pick.emoji == null ? `i.${pick.color}` : `e${pick.emoji}.${pick.color}`; }

/** Round avatar: a picked emoji or initials on a pastel disc, with a green dot when online. */
export function Avatar({
  seed, name, choice, size = 52, online, dim,
}: {
  seed: string;
  name?: string;
  choice?: string;
  size?: number;
  online?: boolean;
  dim?: boolean;
}) {
  const pick = parseAvatar(choice);
  const letters = initialsOf(name) || (seed || 'N').slice(0, 1).toUpperCase();
  const two = letters.length > 1;
  const background = pick ? AVATAR_COLORS[pick.color] : 'var(--fill)';
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, opacity: dim ? 0.55 : 1, background, color: 'var(--ink)' }} aria-hidden>
      {pick?.emoji != null
        ? <span style={{ fontSize: size * 0.52, lineHeight: 1 }}>{AVATAR_EMOJI[pick.emoji]}</span>
        : <span style={{ fontFamily: 'var(--font-sans), system-ui, sans-serif', fontWeight: 500, fontSize: size * (two ? 0.38 : 0.44), letterSpacing: two ? '-0.01em' : 0, lineHeight: 1, transform: 'translateY(0.04em)' }}>{letters}</span>}
      {online && (
        <span
          className="absolute rounded-full"
          style={{
            right: size * 0.02, bottom: size * 0.02,
            width: Math.max(10, size * 0.22), height: Math.max(10, size * 0.22),
            background: 'var(--online)',
            boxShadow: '0 0 0 2px var(--surface)',
          }}
        />
      )}
    </span>
  );
}
