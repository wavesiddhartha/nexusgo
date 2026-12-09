'use client';

import { useEffect, useRef, useState } from 'react';
import { Sheet } from './Sheet';
import { Icon } from './Icon';

export type DropState = {
  active: boolean;
  reason?: 'stopped' | 'expired' | 'replaced' | string;
  url?: string;
  name?: string;
  size?: number;
  zip?: boolean;
  expiresAt?: number;
  downloads?: number;
  downloading?: number;
  error?: string;
};

export function dropSize(bytes?: number) {
  if (bytes == null || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

export function countdown(msLeft: number) {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** QR guest drop sheet: the QR, file name and size, a countdown, live download count, and Stop. */
export function GuestDropSheet({ drop, onStop }: { drop: DropState | null; onStop: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const open = !!drop;

  useEffect(() => {
    if (!drop?.active) return;
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [drop?.active]);

  useEffect(() => {
    if (!drop?.active || !drop.url || !canvas.current) return;
    let cancelled = false;
    void import('qrcode').then(QR => {
      if (cancelled || !canvas.current) return;
      QR.toCanvas(canvas.current, drop.url!, { width: 232, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0D0D0D', light: '#FFFFFF' } }).catch(() => undefined);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [drop?.active, drop?.url]);

  const left = drop?.expiresAt ? drop.expiresAt - now : 0;
  const downloads = drop?.downloads ?? 0;
  const downloading = drop?.downloading ?? 0;

  return (
    <Sheet open={open} onClose={onStop} label="Share by QR">
      {drop && (
        <div className="flex flex-col items-center pt-3 text-center">
          {drop.active ? (
            <>
              <div className="rounded-[24px] border p-3" style={{ borderColor: 'var(--line)' }}>
                <canvas ref={canvas} width={232} height={232} aria-label="QR code for the download link" className="block h-[232px] w-[232px]" />
              </div>
              <p className="mt-5 max-w-full truncate px-2 text-[17px] font-semibold" style={{ color: 'var(--ink)' }}>{drop.name || 'File'}</p>
              <p className="mt-0.5 text-[14px]" style={{ color: 'var(--ink-soft)' }}>
                {[dropSize(drop.size), drop.zip ? 'zipped' : ''].filter(Boolean).join(' · ')}
              </p>
              <div className="mt-4 flex items-center gap-4 text-[14px]" style={{ color: 'var(--ink-soft)' }}>
                <span className="flex items-center gap-1.5 tabular-nums"><Icon name="time" size={16} />{countdown(left)}</span>
                <span aria-live="polite">
                  {downloading > 0 ? `${downloading} downloading` : downloads === 0 ? 'No downloads yet' : `${downloads} ${downloads === 1 ? 'download' : 'downloads'}`}
                </span>
              </div>
              <p className="mt-4 max-w-[300px] text-[13px] leading-[18px]" style={{ color: 'var(--ink-faint)' }}>
                Scan with a camera on the same Wi-Fi. No app needed.
              </p>
              <button type="button" onClick={onStop} className="mt-5 h-12 w-full rounded-full text-[16px] font-semibold" style={{ background: 'var(--fill)', color: 'var(--danger)' }}>
                Stop
              </button>
            </>
          ) : (
            <>
              <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full" style={{ background: 'var(--fill)' }}>
                <Icon name="qr" size={30} />
              </div>
              <p className="mt-5 text-[17px] font-semibold" style={{ color: 'var(--ink)' }}>
                {drop.error ? 'Couldn’t start' : drop.reason === 'expired' ? 'Link expired' : 'Sharing stopped'}
              </p>
              <p className="mt-1 max-w-[300px] text-[14px] leading-[19px]" style={{ color: 'var(--ink-soft)' }}>
                {drop.error || (downloads > 0 ? `${downloads} ${downloads === 1 ? 'download' : 'downloads'}. The link no longer works.` : 'The link no longer works.')}
              </p>
              <button type="button" onClick={onStop} className="mt-6 h-12 w-full rounded-full text-[16px] font-semibold text-white" style={{ background: 'var(--ink)' }}>
                Done
              </button>
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
