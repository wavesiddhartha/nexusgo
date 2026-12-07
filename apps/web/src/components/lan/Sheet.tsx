'use client';

import { BottomSheet } from '@astryxdesign/core/BottomSheet';
import { Theme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/lan/Icon';

/** Astryx theme boundary, pinned to light because NexusGo is light only. */
export function AstryxRoot({ children }: { children: ReactNode }) {
  return <Theme theme={neutralTheme} mode="light">{children}</Theme>;
}

/** A NexusGo action sheet built on the Astryx BottomSheet (drag to dismiss, scrim, focus trap). */
export function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  return (
    <BottomSheet isOpen={open} onOpenChange={next => { if (!next) onClose(); }} label={label} height="hug" padding={0}>
      <div className="nexus-sheet px-3 pb-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)', color: 'var(--ink)', fontFamily: 'var(--font-sans), DM Sans, sans-serif' }}>
        {children}
      </div>
    </BottomSheet>
  );
}

export function SheetGroup({ children }: { children: ReactNode }) {
  return <div className="nx-card mt-2 overflow-hidden rounded-[20px]" style={{ background: 'var(--card)' }}>{children}</div>;
}

export function SheetAction({ icon, label, onClick, danger, last }: { icon?: IconName; label: string; onClick: () => void; danger?: boolean; last?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[54px] w-full items-center gap-3 px-4 text-left text-[16px] active:bg-[var(--wash)] ${last ? '' : 'border-b'}`}
      style={{ color: danger ? 'var(--danger)' : 'var(--ink)', borderColor: 'var(--line)' }}
    >
      {icon && <Icon name={icon} size={22} style={{ color: danger ? 'var(--danger)' : 'var(--accent)' }} />}
      <span className="flex-1">{label}</span>
    </button>
  );
}
