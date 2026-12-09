'use client';

import { useEffect, useRef, useState } from 'react';
import { Sheet, SheetAction, SheetGroup } from '@/components/lan/Sheet';
import { countUp, monthName, savedSize, type DataSavedState } from '@/lan/datasaved';

const TITLE = { fontFamily: 'var(--font-sans), system-ui, sans-serif', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--ink)', lineHeight: 1.1 } as const;

function useCountUp(target: number) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const begin = from.current;
    let raf = 0;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = (now: number) => {
      const v = countUp(begin, target, reduce ? 1e9 : now - start);
      setShown(v);
      from.current = v;
      if (v !== target) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return shown;
}

/** "You saved X of mobile data this month": bytes moved phone-to-phone plus what smart sync skipped. */
export function DataSavedCard({ load, reset }: { load: () => Promise<DataSavedState | null>; reset: () => Promise<DataSavedState | null> }) {
  const [data, setData] = useState<DataSavedState | null>(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let stop = false;
    const tick = () => { void load().then(next => { if (!stop && next) setData(next); }); };
    tick();
    const timer = window.setInterval(tick, 4000);
    return () => { stop = true; window.clearInterval(timer); };
  }, [load]);
  const month = useCountUp(data?.monthTotal || 0);
  if (!data) return null;
  return (
    <div className="mx-5 mt-6 rounded-[20px] px-5 py-4" style={{ background: 'var(--card-alt)' }} data-testid="data-saved">
      <p className="text-[14px]" style={{ color: 'var(--ink-soft)' }}>You saved</p>
      <p className="mt-0.5 text-[32px] tabular-nums" style={TITLE}>{savedSize(month)}</p>
      <p className="mt-1 text-[15px]">of mobile data this month</p>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] tabular-nums" style={{ color: 'var(--ink-soft)' }}>
        <span>Sent {savedSize(data.monthSent)}</span>
        <span>Received {savedSize(data.monthReceived)}</span>
        {data.monthSkipped > 0 && <span>Skipped {savedSize(data.monthSkipped)} already on device</span>}
      </div>
      <div className="mt-3 flex items-center justify-between border-t pt-3" style={{ borderColor: 'var(--line)' }}>
        <span className="text-[14px]">All time <span className="tabular-nums" style={{ color: 'var(--ink-soft)' }}>{savedSize(data.allTime)}</span></span>
        <button type="button" onClick={() => setConfirm(true)} className="text-[14px] font-medium active:opacity-60" style={{ color: 'var(--ink-soft)' }}>Reset counter</button>
      </div>
      <Sheet open={confirm} onClose={() => setConfirm(false)} label="Reset counter">
        <p className="pt-2 text-[20px]" style={TITLE}>Reset the data saved counter?</p>
        <p className="pt-2 text-[14px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          {`This month (${monthName(data.month)}) and the all-time total go back to zero. Earlier months stay in the history. Your files aren't touched.`}
        </p>
        <SheetGroup>
          <SheetAction label="Reset counter" danger last onClick={() => { setConfirm(false); void reset().then(next => { if (next) setData(next); }); }} />
        </SheetGroup>
      </Sheet>
    </div>
  );
}
