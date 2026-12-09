'use client';

import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '@/components/lan/Icon';

/** Astryx theme boundary, pinned to light because NexusGo is light only. */
export function AstryxRoot({ children }: { children: ReactNode }) {
  return <Theme theme={neutralTheme} mode="light">{children}</Theme>;
}

const loadSheet = () => import('@/components/lan/AstryxSheet');
const AstryxSheet = lazy(loadSheet);
/** Fetch the sheet code once the app is idle, so the first tap never waits and startup never pays for it. */
export function warmSheets() { void loadSheet(); }

/** A NexusGo action sheet built on the Astryx BottomSheet (drag to dismiss, scrim, focus trap). Mounted on first open. */
export function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const [used, setUsed] = useState(open);
  useEffect(() => { if (open) setUsed(true); }, [open]);
  if (!used && !open) return null;
  return (
    <Suspense fallback={null}>
      <AstryxSheet isOpen={open} onOpenChange={next => { if (!next) onClose(); }} label={label} height="hug" padding={0}>
        <div className="nexus-sheet px-5 pb-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)', color: 'var(--ink)' }}>
          {children}
        </div>
      </AstryxSheet>
    </Suspense>
  );
}

export function SheetGroup({ children }: { children: ReactNode }) {
  return <div className="nx-card mt-4 overflow-hidden" style={{ background: 'var(--surface)' }}>{children}</div>;
}

export function SheetAction({ icon, label, onClick, danger, last, disabled }: { icon?: IconName; label: string; onClick: () => void; danger?: boolean; last?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`nx-row-label flex min-h-[56px] w-full items-center gap-3 px-0 text-left active:bg-[var(--fill)] disabled:opacity-50 ${last ? '' : 'border-b'}`}
      style={{ color: danger ? 'var(--danger)' : 'var(--ink)', borderColor: 'var(--line)', fontWeight: 500 }}
    >
      <span className="flex-1">{label}</span>
      {icon && <Icon name={icon} size={20} />}
    </button>
  );
}
