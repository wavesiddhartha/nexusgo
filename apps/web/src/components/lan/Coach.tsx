'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Sheet } from '@/components/lan/Sheet';

const KEY = 'nexus.tips.v1';

function readSeen(): string[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}

/** A one-time tip: true until the person taps "Got it". */
export function useTip(id: string, when: boolean) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!when) return;
    if (readSeen().includes(id)) return;
    const timer = window.setTimeout(() => setShow(true), 650);
    return () => window.clearTimeout(timer);
  }, [id, when]);
  const done = useCallback(() => {
    setShow(false);
    try { localStorage.setItem(KEY, JSON.stringify([...new Set([...readSeen(), id])])); } catch { /* storage blocked */ }
  }, [id]);
  return { show, done };
}

/** First-use coach mark: a picture on warm paper, a serif title, one line, and "Got it". */
export function CoachMark({ open, onDone, title, body, art }: { open: boolean; onDone: () => void; title: string; body: string; art: ReactNode }) {
  return (
    <Sheet open={open} onClose={onDone} label={title}>
      <div className="px-2 pt-1">
        <div className="flex min-h-[148px] items-center justify-center overflow-hidden rounded-[22px] px-4 py-5" style={{ background: 'var(--paper)' }}>{art}</div>
        <h2 className="mt-5 text-center text-[27px] leading-[1.1] tracking-[-0.01em]" style={{ fontFamily: '"Noto Serif", Georgia, "Times New Roman", serif', fontWeight: 500 }}>{title}</h2>
        <p className="mx-auto mt-2 max-w-[300px] text-center text-[15px] leading-snug" style={{ color: 'var(--muted)' }}>{body}</p>
        <button type="button" onClick={onDone} className="nexus-press mt-6 h-[52px] w-full rounded-full text-[17px] font-semibold" style={{ background: 'var(--ink)', color: '#ffffff' }}>Got it</button>
      </div>
    </Sheet>
  );
}
