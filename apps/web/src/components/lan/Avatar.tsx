'use client';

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
