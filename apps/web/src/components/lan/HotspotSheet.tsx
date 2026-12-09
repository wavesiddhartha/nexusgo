'use client';

import { useEffect, useRef } from 'react';
import { Sheet } from './Sheet';
import { Icon } from './Icon';

export type HotspotState = {
  state: 'off' | 'starting' | 'on' | 'failed';
  message?: string;
  ssid?: string;
  password?: string;
  qr?: string;
  address?: string;
  devices?: number;
};

/** Hotspot mode sheet: on/off, network name, password, a Wi-Fi QR and how many devices joined. */
export function HotspotSheet({ open, hotspot, onClose, onToggle }: {
  open: boolean; hotspot: HotspotState; onClose: () => void; onToggle: (on: boolean) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const on = hotspot.state === 'on';

  useEffect(() => {
    if (!open || !on || !hotspot.qr || !canvas.current) return;
    let cancelled = false;
    void import('qrcode').then(QR => {
      if (cancelled || !canvas.current) return;
      QR.toCanvas(canvas.current, hotspot.qr!, { width: 200, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0D0D0D', light: '#FFFFFF' } }).catch(() => undefined);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [open, on, hotspot.qr]);

  const devices = hotspot.devices ?? 0;
  return (
    <Sheet open={open} onClose={onClose} label="Hotspot mode">
      <p className="pt-2 text-[20px]" style={{ fontFamily: 'var(--font-serif, inherit)' }}>Hotspot mode</p>
      <p className="pt-2 text-[14px] leading-snug" style={{ color: 'var(--ink-soft)' }}>
        No Wi-Fi around? This phone makes its own network. Others join it by scanning the code, then find you in NexusGo. It doesn’t share mobile data.
      </p>
      <div className="mt-3 overflow-hidden rounded-[18px]" style={{ background: 'var(--fill)' }}>
        <button type="button" role="switch" aria-checked={on} disabled={hotspot.state === 'starting'} onClick={() => onToggle(!on)}
          className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left disabled:opacity-60">
          <Icon name="wifi" size={20} />
          <span className="flex-1 text-[16px] font-medium">Hotspot mode</span>
          <span className="text-[14px]" style={{ color: 'var(--ink-soft)' }}>
            {hotspot.state === 'starting' ? 'Starting…' : on ? 'On' : 'Off'}
          </span>
          <span aria-hidden className="relative h-[28px] w-[46px] rounded-full transition-colors" style={{ background: on ? 'var(--ink)' : '#D4D4D4' }}>
            <span className="absolute top-[2px] h-[24px] w-[24px] rounded-full bg-white shadow transition-all" style={{ left: on ? 20 : 2 }} />
          </span>
        </button>
      </div>

      {hotspot.state === 'failed' && hotspot.message && (
        <p role="alert" className="mt-3 text-[14px] leading-snug" style={{ color: 'var(--danger)' }}>{hotspot.message}</p>
      )}
      {!on && hotspot.state === 'off' && hotspot.message && (
        <p className="mt-3 text-[14px] leading-snug" style={{ color: 'var(--ink-soft)' }}>{hotspot.message}</p>
      )}

      {on && (
        <div className="mt-4 flex flex-col items-center text-center">
          <div className="rounded-[20px] border p-3" style={{ borderColor: 'var(--line)' }}>
            <canvas ref={canvas} width={200} height={200} aria-label="QR code to join the hotspot" className="block h-[200px] w-[200px]" />
          </div>
          <dl className="mt-4 w-full overflow-hidden rounded-[18px] text-left" style={{ background: 'var(--fill)' }}>
            <div className="flex min-h-[48px] items-center justify-between gap-3 border-b px-4" style={{ borderColor: 'var(--line)' }}>
              <dt className="text-[15px]" style={{ color: 'var(--ink-soft)' }}>Network</dt>
              <dd className="truncate text-[15px] font-medium">{hotspot.ssid || '—'}</dd>
            </div>
            <div className="flex min-h-[48px] items-center justify-between gap-3 border-b px-4" style={{ borderColor: 'var(--line)' }}>
              <dt className="text-[15px]" style={{ color: 'var(--ink-soft)' }}>Password</dt>
              <dd className="select-all truncate font-mono text-[15px]">{hotspot.password || 'None'}</dd>
            </div>
            <div className="flex min-h-[48px] items-center justify-between gap-3 px-4">
              <dt className="text-[15px]" style={{ color: 'var(--ink-soft)' }}>Connected devices</dt>
              <dd className="text-[15px] font-medium tabular-nums">{devices}</dd>
            </div>
          </dl>
        </div>
      )}
      <div className="h-2" />
    </Sheet>
  );
}
