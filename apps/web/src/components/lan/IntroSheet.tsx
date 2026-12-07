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
        <h1 className="text-center text-[38px] font-medium leading-[1.02] tracking-[-0.04em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>
          Pick your<br />character
        </h1>
        <p className="mx-auto mt-2 max-w-[300px] text-center text-[16px] leading-snug" style={{ color: 'var(--muted)' }}>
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
            style={{ background: '#ffffff' }}
          />
        </label>
      </div>
      <div className="px-6 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <button type="button" disabled={!ready} onClick={onContinue} className="nexus-press h-[54px] w-full rounded-full text-[17px] font-semibold disabled:opacity-40" style={{ background: 'var(--ink)', color: '#ffffff' }}>
          Start
        </button>
      </div>
    </div>
  );
}
