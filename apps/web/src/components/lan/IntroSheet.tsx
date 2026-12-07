'use client';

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
        <h1 className="nx-wordmark text-[56px]" aria-label="NexusGo">NexusGo</h1>
        <p className="nx-label mt-4" style={{ color: 'var(--ink-faint)' }}>Messages on your Wi‑Fi</p>
        <p className="mt-[16vh] max-w-[300px] text-[18px] leading-relaxed" style={{ color: 'var(--ink)' }}>
          No sign-up, no number. Only people on your Wi‑Fi can see you.
        </p>
        <label className="mt-10 block">
          <span className="nx-label" style={{ color: 'var(--ink-faint)' }}>Your name</span>
          <input
            id="setup-name"
            value={name}
            maxLength={24}
            onChange={event => onName(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && ready) onContinue(); }}
            aria-label="Your name"
            className="mt-1 h-12 w-full border-b bg-transparent text-[20px] font-normal outline-none transition-colors duration-150"
            style={{ borderColor: ready ? 'var(--ink)' : 'var(--line)' }}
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
