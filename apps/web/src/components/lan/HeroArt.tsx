'use client';

import { HERO_FIGURES } from '@/components/lan/heroArtData';

function burstPath(n = 14, r1 = 48, r2 = 38) {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1;
    const a = (Math.PI * i) / n - Math.PI / 2;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join('L')}z`;
}
const BURST = burstPath();

/** An original chibi hero on a slowly turning energy burst, with a few sparks. For onboarding and empty states. */
export function HeroArt({ pose = 'fist', size = 140, label, children }: { pose?: 'fist' | 'hips' | 'fly'; size?: number; label?: string; children?: React.ReactNode }) {
  return (
    <span className="relative inline-flex items-center justify-center" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 100 100" width={size} height={size} className="nx-burst absolute inset-0" aria-hidden>
        <path d={BURST} fill="var(--accent-soft)" />
      </svg>
      <svg viewBox="0 0 100 100" width={size} height={size} className="absolute inset-0" aria-hidden>
        <path d="M14 22v8M10 26h8M86 70v6M83 73h6" stroke="var(--spark)" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M82 16l2.2 4.6 5 .6-3.7 3.4 1 5-4.5-2.5-4.4 2.5 1-5-3.7-3.4 5-.6z" fill="var(--spark)" />
      </svg>
      {children ? <span className="relative z-[1] inline-flex">{children}</span> : (
        <svg viewBox="-6 -4 72 72" width={size * 0.62} height={size * 0.62} className="relative" style={{ overflow: 'visible' }} aria-hidden
          dangerouslySetInnerHTML={{ __html: HERO_FIGURES[pose] }} />
      )}
    </span>
  );
}
