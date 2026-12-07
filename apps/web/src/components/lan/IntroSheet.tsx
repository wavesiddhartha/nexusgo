export function IntroSheet({ onContinue, onPrivacy }: { onContinue: () => void; onPrivacy: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col px-8"
      style={{ background: 'var(--bg)', color: 'var(--ink)', paddingTop: 'calc(var(--safe-top) + 56px)', paddingBottom: 'calc(var(--safe-bottom) + 24px)' }}
    >
      <div className="flex flex-1 flex-col">
        <p className="text-[12px] font-semibold uppercase tracking-[0.18em]" style={{ color: 'var(--accent)' }}>NexusGo</p>
        <h1 className="mt-4 text-[42px] font-semibold leading-[0.95] tracking-[-0.045em]">The people on this Wi-Fi.</h1>
        <p className="mt-6 max-w-[320px] text-[17px] leading-relaxed" style={{ color: 'var(--muted)' }}>
          Phones find each other. Chat, voice messages, and files go straight across. No account. No internet.
        </p>
        <ul className="mt-8 space-y-3 text-[15px] leading-relaxed" style={{ color: 'var(--ink)' }}>
          <li>Same phone, same name, same face, every time you come back.</li>
          <li>Messages wait here if someone steps out, and send when they return.</li>
          <li>The microphone is only for a voice message you choose to record.</li>
        </ul>
      </div>
      <button type="button" onClick={onPrivacy} className="mb-5 self-start text-[15px] underline underline-offset-4">Privacy policy</button>
      <button type="button" onClick={onContinue} className="h-[52px] rounded-full text-[16px] font-semibold text-white" style={{ background: 'var(--accent)' }}>Continue</button>
    </div>
  );
}
