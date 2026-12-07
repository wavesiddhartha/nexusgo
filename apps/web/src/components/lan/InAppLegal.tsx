'use client';

import { LegalBody } from '@/components/legal/LegalDocument';
import type { LegalSection } from '@/legal/copy';

export function InAppLegal({
  title,
  kicker,
  sections,
  onBack,
}: {
  title: string;
  kicker?: string;
  sections: LegalSection[];
  onBack: () => void;
}) {
  return (
    <article className="fixed inset-0 z-[70] overflow-y-auto bg-white text-[#080808]">
      <div style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        <LegalBody
          title={title}
          kicker={kicker}
          sections={sections}
          leading={
            <button type="button" onClick={onBack} aria-label="Back" className="flex h-11 items-center text-[15px]">
              Back
            </button>
          }
        />
      </div>
    </article>
  );
}
