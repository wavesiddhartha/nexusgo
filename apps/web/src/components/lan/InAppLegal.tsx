'use client';

import { LegalBody } from '@/components/legal/LegalDocument';
import type { LegalSection } from '@/legal/copy';
import { Icon } from '@/components/lan/Icon';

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
    <article className="fixed inset-0 z-[70] overflow-y-auto" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <div style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        <LegalBody
          title={title}
          kicker={kicker}
          sections={sections}
          leading={
            <button type="button" onClick={onBack} aria-label="Back" className="nexus-press flex h-10 w-10 items-center justify-center rounded-full" style={{ background: 'var(--fill)' }}>
              <Icon name="chevron-back" size={20} />
            </button>
          }
        />
      </div>
    </article>
  );
}
