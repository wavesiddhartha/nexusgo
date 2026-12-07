'use client';

import { CHARACTERS, type Character } from '@/components/lan/characters';

/**
 * NexusGo characters: quirky single-line friends, each with its own name.
 * An avatar is "c<index>.<tone>" (for example "c3.peach"). Older blob-face keys
 * ("shape.mood.tone") still map to a character. Someone who never picks one gets
 * a character derived from their device id, so it stays the same on every phone.
 */

export const TONES = ['peach', 'mint', 'lilac', 'pink', 'sky', 'cream', 'aqua', 'coral'] as const;
export type Tone = (typeof TONES)[number];
export const CHARACTER_COUNT = CHARACTERS.length;

/** Fixed pastel backdrops so a character looks the same everywhere. */
export const FACE_FILL: Record<Tone, string> = {
  peach: '#FFD3A8', mint: '#BDEBCF', lilac: '#D7CBFF', pink: '#FFC6DC',
  sky: '#BFE1FF', cream: '#FFE7A3', aqua: '#B9ECE2', coral: '#FFB9AE',
};

export const INK = '#1B1B1F';
const BODY = '#FFFDF8';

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

/** Just the line drawing, for avatars and illustrations. 80×80 grid. */
export function CharacterLines({ character, stroke = 2.6 }: { character: Character; stroke?: number }) {
  return (
    <>
      {character.parts.map((part, index) => {
        switch (part.k) {
          case 'body': return <path key={index} d={part.d} fill={BODY} stroke={INK} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />;
          case 'line': return <path key={index} d={part.d} fill="none" stroke={INK} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />;
          case 'dot': return <path key={index} d={part.d} fill="none" stroke={INK} strokeWidth={stroke * 1.9} strokeLinecap="round" />;
          case 'ink': return <path key={index} d={part.d} fill={INK} />;
          default: return <path key={index} d={part.d} fill={INK} stroke={INK} strokeWidth={stroke} strokeLinejoin="round" />;
        }
      })}
    </>
  );
}

/** A character in its round colour. */
export function FaceArt({ face, size }: { face: Face; size: number }) {
  const character = CHARACTERS[face.char % CHARACTER_COUNT];
  // Thicker lines at small sizes so the drawing stays crisp in a list.
  const stroke = size < 40 ? 3.4 : size < 64 ? 3 : 2.6;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
      <circle cx="50" cy="50" r="50" fill={FACE_FILL[face.tone]} />
      <g transform="translate(10 11)"><CharacterLines character={character} stroke={stroke} /></g>
    </svg>
  );
}

/** A character on its own, no backdrop: empty states, tips, onboarding. */
export function Illustration({ index, size, label }: { index: number; size: number; label?: string }) {
  return (
    <svg viewBox="0 0 80 80" width={size} height={size} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <CharacterLines character={CHARACTERS[index % CHARACTER_COUNT]} stroke={2.2} />
    </svg>
  );
}

export function Avatar({
  seed, choice, size = 52, online, dim,
}: {
  seed: string;
  choice?: string;
  size?: number;
  online?: boolean;
  dim?: boolean;
}) {
  const face = faceOf(seed, choice);
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size, opacity: dim ? 0.55 : 1 }} aria-hidden>
      <FaceArt face={face} size={size} />
      {online != null && (
        <span
          className="absolute rounded-full"
          style={{
            right: size * 0.02, bottom: size * 0.02,
            width: Math.max(11, size * 0.24), height: Math.max(11, size * 0.24),
            background: online ? 'var(--online)' : '#C7C7CC',
            boxShadow: '0 0 0 2.5px var(--bg)',
          }}
        />
      )}
    </span>
  );
}
