'use client';

const HAIR = ['#1c1428', '#ff4d3a', '#5b4dff', '#f0b429', '#1aa6a6', '#e85d9a', '#c47a3a', '#2f6fed'];
const SKIN = ['#ffd7bf', '#f3c2a0', '#e0a87a', '#c68642', '#8d5524'];
const EYES = ['#1c1428', '#5b4dff', '#2f6b4f', '#7a4b2a'];
const BG: [string, string][] = [
  ['#ffd9cf', '#ffb4a2'],
  ['#d9dcff', '#b7b6ff'],
  ['#ffe7a8', '#ffc1d6'],
  ['#c8f3ea', '#9fd6ff'],
  ['#ffd0e8', '#e7d4ff'],
  ['#ffe0c2', '#ffc9a8'],
];

function mix(seed: string) {
  let h = 2166136261;
  const next = () => {
    h = Math.imul(h ^ 0x9e3779b9, 16777619) >>> 0;
    return h;
  };
  for (const ch of seed || 'nexus') next();
  const pick = <T,>(list: readonly T[]) => list[next() % list.length];
  return { next, pick };
}

export function Avatar({
  seed, size = 52, online, dim,
}: {
  seed: string;
  size?: number;
  online?: boolean;
  dim?: boolean;
}) {
  const { next, pick } = mix(seed || 'nexus');
  const gid = `nx${(next() % 1_000_000).toString(36)}`;
  const [bg1, bg2] = pick(BG);
  const hair = pick(HAIR);
  const skin = pick(SKIN);
  const eye = pick(EYES);
  const bangs = next() % 3;
  const hairBack = bangs === 1
    ? 'M18 38c2-18 12-26 22-26s20 8 22 26c-4 6-10 8-22 8s-18-2-22-8z'
    : 'M16 44c1-22 14-32 24-32s23 10 24 32c-6 4-14 6-24 6s-18-2-24-6z';
  const fringe = bangs === 0
    ? 'M22 40c4-10 10-14 18-14s14 4 18 14c-6 2-12 1-18 1s-12 1-18-1z'
    : bangs === 1
      ? 'M24 36c6-8 26-8 32 2-8 4-24 4-32-2z'
      : 'M20 42c8-16 32-16 40 0-10 3-30 3-40 0z';
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size, opacity: dim ? 0.55 : 1 }}>
      <svg viewBox="0 0 80 80" width={size} height={size} aria-hidden>
        <defs>
          <linearGradient id={gid} x1="12" y1="8" x2="70" y2="76">
            <stop offset="0" stopColor={bg1} />
            <stop offset="1" stopColor={bg2} />
          </linearGradient>
        </defs>
        <circle cx="40" cy="40" r="40" fill={`url(#${gid})`} />
        <path d={hairBack} fill={hair} />
        <ellipse cx="40" cy="48" rx="16" ry="18" fill={skin} />
        <path d={fringe} fill={hair} />
        <ellipse cx="33.5" cy="48" rx="2.2" ry="3" fill={eye} />
        <ellipse cx="46.5" cy="48" rx="2.2" ry="3" fill={eye} />
        <circle cx="34.2" cy="47.2" r="0.7" fill="#fff" />
        <circle cx="47.2" cy="47.2" r="0.7" fill="#fff" />
        <ellipse cx="28" cy="54" rx="3.2" ry="1.7" fill="#ff8d9a" opacity="0.55" />
        <ellipse cx="52" cy="54" rx="3.2" ry="1.7" fill="#ff8d9a" opacity="0.55" />
        <path d="M36 58.5c2.2 2 6 2 8.2 0" fill="none" stroke="#a85a52" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
      {online != null && (
        <span
          className="absolute bottom-0 right-0 rounded-full border-2"
          style={{
            width: Math.max(10, size * 0.22),
            height: Math.max(10, size * 0.22),
            background: online ? 'var(--online)' : 'var(--faint)',
            borderColor: 'var(--bg)',
          }}
        />
      )}
    </span>
  );
}
