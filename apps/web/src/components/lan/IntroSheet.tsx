'use client';

import { AvatarPicker } from '@/components/lan/AvatarPicker';
import { Icon } from '@/components/lan/Icon';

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
        <p className="mx-auto flex w-fit items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
          <Icon name="sparkles" size={13} />NexusGo
        </p>
        <h1 className="mt-4 text-center text-[34px] font-semibold leading-[1.05]" style={{ letterSpacing: '-0.04em' }}>
          Who are you<br />today?
        </h1>
        <p className="mx-auto mt-3 max-w-[300px] text-center text-[14px] leading-relaxed" style={{ color: 'var(--muted)' }}>
          Pick a character and a name. No sign-up, no number. Only people on your Wi‑Fi can see you.
        </p>
        <div className="mt-6">
          <AvatarPicker seed={seed || 'nexus'} value={avatar} onChange={onAvatar} burst />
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
            className="h-[52px] w-full rounded-full px-5 text-center text-[17px] outline-none transition-shadow duration-150 focus:shadow-[0_0_0_2px_var(--accent)]"
            style={{ background: 'var(--fill)' }}
          />
        </label>
      </div>
      <div className="px-6 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <button type="button" disabled={!ready} onClick={onContinue} className="nx-btn nx-btn-primary w-full">
          {ready ? `Let’s go, ${name.trim().split(' ')[0]}` : 'Type your name to start'}
        </button>
      </div>
    </div>
  );
}
