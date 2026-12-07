import { Avatar } from '@/components/lan/Avatar';

export function IntroSheet({
  name, seed, onName, onContinue,
}: {
  name: string;
  seed: string;
  onName: (name: string) => void;
  onContinue: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex flex-col px-6" style={{ background: 'var(--bg)', color: 'var(--ink)', paddingTop: 'calc(var(--safe-top) + 36px)', paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}>
      <h1 className="text-[48px] font-light leading-[0.95] tracking-[-0.045em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>
        Your name
      </h1>
      <p className="mt-3 text-[16px] leading-snug" style={{ color: 'var(--muted)' }}>No sign-up and no account. Family on this Wi-Fi sees this name and face.</p>
      <div className="mt-8 flex items-center gap-3">
        <Avatar seed={seed || 'nexus'} size={64} />
        <input
          id="setup-name"
          value={name}
          maxLength={24}
          onChange={event => onName(event.target.value)}
          aria-label="Your name"
          placeholder="Your name"
          className="h-14 flex-1 rounded-full px-5 text-[18px]"
          style={{ background: 'var(--surface)' }}
        />
      </div>
      <button type="button" onClick={onContinue} className="mt-auto h-14 w-full rounded-full text-[17px] font-medium" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>
        Start
      </button>
    </div>
  );
}
