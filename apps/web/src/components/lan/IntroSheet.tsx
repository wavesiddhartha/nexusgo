'use client';

import { NexusLogo } from '@/components/lan/Logo';

/** First run: the wordmark, one field for a name, one black button. */
export function IntroSheet({
  name, onName, onContinue,
}: {
  name: string;
  seed: string;
  onName: (name: string) => void;
  onContinue: () => void;
}) {
  const ready = !!name.trim();
  return (
    <div className="nexus-rise fixed inset-0 z-[60] flex flex-col" style={{ background: 'var(--paper)', color: 'var(--ink)' }}>
      <div className="flex-1 overflow-y-auto px-5" style={{ paddingTop: 'calc(var(--safe-top) + 40px)' }}>
        <NexusLogo size={72} />
        <h1 className="nx-wordmark mt-5 text-[34px]" aria-label="NexusGo">NexusGo</h1>
        <p className="mt-3 max-w-[300px] text-[16px] leading-relaxed" style={{ color: 'var(--ink-soft)' }}>
          No sign-up, no number. Only people on your Wi‑Fi can see you.
        </p>
        <label className="mt-[14vh] block">
          <span className="nx-label" style={{ color: 'var(--ink-faint)' }}>Your name</span>
          <input
            id="setup-name"
            value={name}
            maxLength={24}
            onChange={event => onName(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && ready) onContinue(); }}
            aria-label="Your name"
            className="mt-2 h-12 w-full rounded-full px-5 text-[17px] outline-none"
            style={{ background: 'var(--fill)' }}
          />
        </label>
      </div>
      <div className="px-5 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <button type="button" disabled={!ready} onClick={onContinue} className="nx-btn nx-btn-primary w-full">
          Continue
        </button>
      </div>
    </div>
  );
}
