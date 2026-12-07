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
 * Editorial monogram: initials in the Tinos serif on a pale grey disc, black ink only.
 * The old character choice still travels on the wire but is no longer drawn.
 */
export function Avatar({
  seed, name, size = 52, online, dim,
}: {
  seed: string;
  name?: string;
  choice?: string;
  size?: number;
  online?: boolean;
  dim?: boolean;
}) {
  const letters = initialsOf(name) || (seed || 'N').slice(0, 1).toUpperCase();
  const two = letters.length > 1;
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center rounded-full" style={{ width: size, height: size, opacity: dim ? 0.55 : 1, background: 'var(--fill)', color: 'var(--ink)' }} aria-hidden>
      <span style={{ fontFamily: 'var(--font-serif), serif', fontWeight: 400, fontSize: size * (two ? 0.38 : 0.46), letterSpacing: two ? '-0.02em' : 0, lineHeight: 1, transform: 'translateY(0.04em)' }}>{letters}</span>
      {online != null && online && (
        <span
          className="absolute rounded-full"
          style={{
            right: size * 0.04, bottom: size * 0.04,
            width: Math.max(8, size * 0.17), height: Math.max(8, size * 0.17),
            background: 'var(--ink)',
            boxShadow: '0 0 0 2px var(--surface)',
          }}
        />
      )}
    </span>
  );
}
