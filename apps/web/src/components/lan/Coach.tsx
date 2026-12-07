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

/** First-use tip: a small framed picture, a serif title, one line, and GOT IT. */
export function CoachMark({ open, onDone, title, body, art }: { open: boolean; onDone: () => void; title: string; body: string; art: ReactNode }) {
  return (
    <Sheet open={open} onClose={onDone} label={title}>
      <div className="px-2 pt-1">
        <div className="flex min-h-[132px] items-center justify-center overflow-hidden border px-4 py-5" style={{ borderColor: 'var(--line)' }}>{art}</div>
        <h2 className="nx-serif mt-6 text-[28px]">{title}</h2>
        <p className="mt-3 max-w-[320px] text-[16px] font-normal leading-relaxed" style={{ color: 'var(--ink-soft)' }}>{body}</p>
        <button type="button" onClick={onDone} className="nx-btn nx-btn-primary mt-6 w-full">Got it</button>
      </div>
    </Sheet>
  );
}
