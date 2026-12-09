'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/lan/Icon';

/**
 * Full-screen picture. The sharp preview fills the screen; "Save to device" makes a fresh full-quality
 * copy in the gallery every time, and "Open" hands the original file to a viewer app.
 */
export default function ImageViewer({ src, name, canSave, onSave, onOpen, onClose }: {
  src: string; name: string; canSave: boolean; onSave: () => Promise<unknown>; onOpen?: () => void; onClose: () => void;
}) {
  // The confirmation lives on the button itself, so nothing covers the controls.
  const [saved, setSaved] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function save() {
    void onSave().then(() => {
      setSaved(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setSaved(false), 1600);
    }).catch(() => undefined);
  }
  useEffect(() => {
    const back = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [onClose]);
  return (
    <div className="nexus-pop fixed inset-0 z-50 flex flex-col" role="dialog" aria-label={name} style={{ background: '#000' }}>
      <div className="flex items-center justify-between px-2" style={{ paddingTop: 'calc(var(--safe-top) + 6px)' }}>
        <button type="button" aria-label="Close" onClick={onClose} className="nexus-press flex h-11 w-11 items-center justify-center" style={{ color: '#fff' }}><Icon name="close" size={24} /></button>
        <span className="min-w-0 flex-1 truncate px-2 text-center text-[15px] font-medium" style={{ color: '#fff' }}>{name}</span>
        <span className="h-11 w-11" aria-hidden />
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center" onClick={onClose}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={name} decoding="async" className="max-h-full max-w-full object-contain" />
      </div>
      <div className="flex items-center justify-center gap-3 px-5 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 14px)' }}>
        {canSave && (
          <button type="button" onClick={save} aria-live="polite" className="nx-btn nx-btn-sm" style={{ background: '#fff', color: '#0D0D0D' }}><Icon name={saved ? 'checkmark' : 'download'} size={20} />{saved ? 'Saved' : 'Save to device'}</button>
        )}
        {onOpen && (
          <button type="button" onClick={onOpen} className="nx-btn nx-btn-sm" style={{ background: 'rgba(255,255,255,0.16)', color: '#fff' }}><Icon name="open" size={20} />Open</button>
        )}
      </div>
    </div>
  );
}
