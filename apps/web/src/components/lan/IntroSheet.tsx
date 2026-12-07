export function IntroSheet({ onContinue, onPrivacy }: { onContinue: () => void; onPrivacy: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-white px-8 text-[#080808]"
      style={{ paddingTop: 'calc(var(--safe-top) + 64px)', paddingBottom: 'calc(var(--safe-bottom) + 24px)' }}
    >
      <div className="flex flex-1 flex-col">
        <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden>
          <circle cx="22" cy="28" r="12" fill="#080808" />
          <circle cx="36" cy="30" r="8" fill="none" stroke="#080808" strokeWidth="2.5" />
        </svg>
        <h1 className="mt-8 text-[40px] font-semibold leading-none tracking-[-0.045em]">Nexus</h1>
        <p className="mt-6 max-w-[300px] text-[22px] font-medium leading-snug tracking-[-0.03em]">
          Messages stay on this Wi-Fi.
        </p>
        <p className="mt-4 max-w-[320px] text-[16px] leading-relaxed text-[#525252]">
          Chat, voice, and files go from this phone to the other one. Nexus does not upload them, and there is no account.
        </p>
        <p className="mt-4 max-w-[320px] text-[16px] leading-relaxed text-[#525252]">
          The microphone is used only when you call or record a voice message.
        </p>
      </div>
      <button type="button" onClick={onPrivacy} className="mb-5 self-start text-[15px] underline underline-offset-4">
        Privacy policy
      </button>
      <button type="button" onClick={onContinue} className="h-[52px] rounded-full bg-[#080808] text-[16px] font-medium text-white">
        Continue
      </button>
    </div>
  );
}
