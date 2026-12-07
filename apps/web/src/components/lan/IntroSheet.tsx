'use client';

import { AvatarPicker } from '@/components/lan/AvatarPicker';

export function IntroSheet({
  name, seed, avatar, onName, onAvatar, onContinue,
}: {
  name: string;
  seed: string;
  avatar?: string;
  onName: (name: string) => void;
  onAvatar: (key: string) => void;
  onContinue: () => void;
}) {
  const ready = !!name.trim();
  return (
    <div className="fixed inset-0 z-[60] flex flex-col" style={{ background: 'var(--paper)', color: 'var(--ink)' }}>
      <div className="flex-1 overflow-y-auto px-6" style={{ paddingTop: 'calc(var(--safe-top) + 28px)' }}>
        <h1 className="text-center text-[34px] font-semibold leading-[1.05]" style={{ letterSpacing: '-0.04em' }}>
          Pick your<br />character
        </h1>
        <p className="nx-mono mx-auto mt-3 max-w-[300px] text-center text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
          No sign-up, no account. Family on this Wi‑Fi sees this character and your name.
        </p>
        <div className="mt-6">
          <AvatarPicker seed={seed || 'nexus'} value={avatar} onChange={onAvatar} />
        </div>
        <label className="mt-6 block">
          <span className="sr-only">Your name</span>
          <input
            id="setup-name"
            value={name}
            maxLength={24}
            onChange={event => onName(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && ready) onContinue(); }}
            aria-label="Your name"
            placeholder="Your name"
            className="h-[52px] w-full rounded-[16px] px-4 text-center text-[18px]"
            style={{ background: 'var(--surface)' }}
          />
        </label>
      </div>
      <div className="px-6 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <button type="button" disabled={!ready} onClick={onContinue} className="nx-btn nx-btn-primary w-full">
          Start
        </button>
      </div>
    </div>
  );
}
