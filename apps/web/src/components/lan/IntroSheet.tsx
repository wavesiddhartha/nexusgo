import { Avatar } from '@/components/lan/Avatar';

const SEEDS = ['hinata', 'gojo', 'levi', 'nezuko', 'tanjiro', 'sakura', 'luffy', 'rem'];

export function IntroSheet({
  name, seed, onName, onContinue, onPrivacy,
}: {
  name: string;
  seed: string;
  onName: (name: string) => void;
  onContinue: () => void;
  onPrivacy: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-y-auto px-6" style={{ background: 'var(--bg)', color: 'var(--ink)', paddingTop: 'calc(var(--safe-top) + 28px)', paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}>
      <p className="text-[13px]" style={{ color: 'var(--muted)' }}>Hello</p>
      <h1 className="mt-2 max-w-[320px] text-[52px] font-light leading-[0.95] tracking-[-0.045em]" style={{ fontFamily: 'var(--font-display), Outfit, sans-serif' }}>
        The people on this Wi-Fi.
      </h1>
      <div className="relative mt-8 h-44">
        {SEEDS.map((item, i) => (
          <span key={item} className="absolute" style={{ left: `${8 + (i % 4) * 22}%`, top: `${(i % 3) * 28}px`, transform: `rotate(${(i - 3) * 8}deg)` }}>
            <Avatar seed={item} size={64 + (i % 3) * 8} />
          </span>
        ))}
      </div>
      <p className="mt-4 max-w-[320px] text-[15px] leading-relaxed" style={{ color: 'var(--muted)' }}>
        Phones find each other. Chat, voice notes, and files stay on this Wi-Fi. No account.
      </p>
      <label className="mt-6 text-[13px]" style={{ color: 'var(--muted)' }} htmlFor="setup-name">Your name</label>
      <div className="mt-2 flex items-center gap-3">
        <Avatar seed={seed || 'nexus'} size={52} />
        <input id="setup-name" value={name} maxLength={24} onChange={event => onName(event.target.value)} placeholder="An anime name" className="h-12 flex-1 rounded-full bg-white px-4 text-[16px]" style={{ background: 'var(--surface)' }} />
      </div>
      <p className="mt-2 text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
        The face stays with this phone. You can change the name later, and people you know will see the new one.
      </p>
      <div className="mt-auto pt-8">
        <button type="button" onClick={onPrivacy} className="mb-4 text-[14px] underline underline-offset-4" style={{ color: 'var(--muted)' }}>Privacy policy</button>
        <button type="button" onClick={onContinue} className="h-[52px] w-full rounded-full text-[16px] font-medium text-white" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>Continue</button>
      </div>
    </div>
  );
}
