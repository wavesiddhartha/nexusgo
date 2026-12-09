'use client';

import { useMemo } from 'react';
import { bgStyle, BACKGROUNDS, type BgId } from '@/lan/chatbg';
import { Icon } from '@/components/lan/Icon';

/** The static layer behind a chat's messages: one tiled image, never repainted while scrolling. */
export function ChatBg({ id }: { id: BgId }) {
  const style = useMemo(() => bgStyle(id), [id]);
  return <div aria-hidden className="pointer-events-none absolute inset-0" style={style} />;
}

/** Thumbnails of every background, with two tiny bubbles so you can see how messages will sit on it. */
export function ChatBgPicker({ value, onPick, extra }: { value: BgId | null; onPick: (id: BgId) => void; extra?: React.ReactNode }) {
  const thumbs = useMemo(() => BACKGROUNDS.map(b => ({ ...b, style: bgStyle(b.id, 0.5) })), []);
  return (
    <div role="radiogroup" aria-label="Chat background" className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2.5">
      {extra}
      {thumbs.map(b => {
        const on = value === b.id;
        return (
          <button key={b.id} type="button" role="radio" aria-checked={on} aria-label={b.label} onClick={() => onPick(b.id)} className="nexus-press text-left">
            <span className="relative block h-[92px] w-full overflow-hidden rounded-[16px]" style={{ ...b.style, boxShadow: on ? '0 0 0 2px var(--surface), 0 0 0 4px var(--ink)' : 'inset 0 0 0 1px var(--line)' }}>
              <span className="absolute left-2 top-3 h-4 w-[52%] rounded-full" style={{ background: 'var(--theirs)' }} />
              <span className="absolute right-2 top-9 h-4 w-[44%] rounded-full" style={{ background: 'var(--mine)' }} />
              <span className="absolute left-2 top-[60px] h-4 w-[36%] rounded-full" style={{ background: 'var(--theirs)' }} />
              {on && <span className="absolute bottom-2 right-2 flex h-6 w-6 items-center justify-center rounded-full" style={{ background: 'var(--ink)', color: 'var(--on-ink)' }}><Icon name="checkmark" size={16} /></span>}
            </span>
            <span className="mt-1.5 block text-center text-[13px] font-medium" style={{ color: on ? 'var(--ink)' : 'var(--ink-soft)' }}>{b.label}</span>
          </button>
        );
      })}
    </div>
  );
}
