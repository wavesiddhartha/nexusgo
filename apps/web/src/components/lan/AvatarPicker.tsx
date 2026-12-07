'use client';

import { HeroArt } from '@/components/lan/HeroArt';
import { CHARACTER_COUNT, FACE_FILL, FaceArt, TONES, characterName, faceKey, faceOf, type Face } from '@/components/lan/Avatar';

/**
 * One-tap character picker: tap a character, tap a backdrop. The big preview and
 * its name update instantly.
 */
export function AvatarPicker({ seed, value, onChange, size = 112, burst }: { seed: string; value?: string; onChange: (key: string) => void; size?: number; burst?: boolean }) {
  const current = faceOf(seed, value);
  const set = (patch: Partial<Face>) => onChange(faceKey({ ...current, ...patch }));
  return (
    <div className="flex flex-col items-center">
      <div key={faceKey(current)} className="nexus-pop flex flex-col items-center">
        {burst ? <HeroArt size={size * 1.45}><FaceArt face={current} size={size} /></HeroArt> : <FaceArt face={current} size={size} />}
        <p className="mt-2 text-[17px] font-semibold leading-none" style={{ letterSpacing: '-0.02em', color: 'var(--ink)' }}>{characterName(current)}</p>
      </div>
      <div className="mt-5 grid w-full grid-cols-6 gap-2" role="radiogroup" aria-label="Character">
        {Array.from({ length: CHARACTER_COUNT }, (_, char) => {
          const on = char === current.char;
          const face = { char, tone: current.tone };
          return (
            <button key={char} type="button" role="radio" aria-checked={on} aria-label={characterName(face)} onClick={() => set({ char })}
              className="nexus-press flex aspect-square min-h-11 items-center justify-center rounded-full"
              style={{ border: `2px solid ${on ? 'var(--accent)' : 'transparent'}`, padding: 2, transform: on ? 'scale(1.06)' : 'none', transition: 'transform 180ms var(--ease), border-color 180ms ease' }}>
              <FaceArt face={face} size={44} />
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex w-full justify-between" role="radiogroup" aria-label="Colour">
        {TONES.map(tone => {
          const on = tone === current.tone;
          return (
            <button key={tone} type="button" role="radio" aria-checked={on} aria-label={tone} onClick={() => set({ tone })}
              className="nexus-press flex h-11 w-11 items-center justify-center rounded-full" style={{ border: `2px solid ${on ? 'var(--accent)' : 'transparent'}` }}>
              <span className="h-8 w-8 rounded-full" style={{ background: FACE_FILL[tone], border: '1px solid rgba(0,0,0,0.06)' }} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
