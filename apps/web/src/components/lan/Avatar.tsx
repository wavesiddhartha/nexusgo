'use client';

const TONES = ['mint', 'peach', 'lilac', 'pink', 'sky', 'cream', 'aqua'] as const;
export type Tone = (typeof TONES)[number];

export function toneOf(seed: string): Tone {
  let h = 2166136261;
  for (const ch of seed || 'nexus') h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return TONES[(h >>> 0) % TONES.length];
}

export function toneColor(tone: Tone): string {
  return `var(--${tone})`;
}

/** Fixed pastel fills so a face looks the same everywhere, on any card colour. */
const FACE_FILL: Record<Tone, string> = {
  mint: '#bfeccf', peach: '#ffd3a6', lilac: '#d6c8ff', pink: '#ffc2d9', sky: '#bfe3ff', cream: '#ffe9a8', aqua: '#bdeee4',
};

/** Pastel blob face. The shape and colour come only from the device id. */
export function Avatar({
  seed, size = 52, online, dim,
}: {
  seed: string;
  size?: number;
  online?: boolean;
  dim?: boolean;
}) {
  let h = 2166136261;
  for (const ch of seed || 'nexus') h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const next = () => { h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return h; };
  const tone = TONES[next() % TONES.length];
  const shape = next() % 4;
  const mood = next() % 4;
  const face = mood === 0
    ? 'M30 46h4M46 46h4M34 54c4 4 8 4 12 0'
    : mood === 1
      ? 'M30 48h5M45 48h5M36 56h8'
      : mood === 2
        ? 'M30 50h5M45 50h5M34 44c4-3 8-3 12 0'
        : 'M31 47h4M45 47h4M36 55c3 2 6 2 8 0';
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size, opacity: dim ? 0.55 : 1 }} aria-hidden>
      <svg viewBox="0 0 80 80" width={size} height={size} style={{ filter: 'drop-shadow(0 1px 1.5px rgba(22,22,22,0.12))' }}>
        {shape === 0 && <circle cx="40" cy="40" r="34" fill={FACE_FILL[tone]} />}
        {shape === 1 && <rect x="8" y="8" width="64" height="64" rx="22" fill={FACE_FILL[tone]} />}
        {shape === 2 && <polygon points="40,6 74,68 6,68" fill={FACE_FILL[tone]} />}
        {shape === 3 && <path d="M40 8l10 22 24 4-16 18 4 24-22-12-22 12 4-24L8 34l24-4z" fill={FACE_FILL[tone]} />}
        <path d={face} fill="none" stroke="#161616" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      {online != null && (
        <span
          className="absolute bottom-0.5 right-0.5 rounded-full border-2"
          style={{
            width: Math.max(10, size * 0.2),
            height: Math.max(10, size * 0.2),
            background: online ? 'var(--online)' : 'var(--faint)',
            borderColor: 'var(--bg)',
          }}
        />
      )}
    </span>
  );
}
