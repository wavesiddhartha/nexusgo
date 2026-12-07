import type { ReactNode } from 'react';
import type { LegalSection } from '@/legal/copy';
import { CONTACT, UPDATED } from '@/legal/copy';

function anchor(heading: string): string {
  return heading.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

export function LegalBody({
  title,
  kicker,
  sections,
  leading,
}: {
  title: string;
  kicker?: string;
  sections: LegalSection[];
  leading?: ReactNode;
}) {
  return (
    <div
      className="mx-auto min-h-full max-w-[640px] px-6"
      style={{ paddingBottom: 'calc(var(--safe-bottom) + 48px)' }}
    >
      {leading}
      <h1 className="mt-6 text-[34px] font-semibold leading-none tracking-[-0.04em]">{title}</h1>
      <p className="mt-3 text-[13px] text-[#737373]">{kicker || `Updated ${UPDATED}`}</p>
      {sections.map(section => (
        <section key={section.heading} className="mt-8">
          <h2 id={anchor(section.heading)} className="text-[16px] font-semibold tracking-[-0.02em]">
            {section.heading}
          </h2>
          {section.body.map(paragraph => (
            <p key={paragraph} className="mt-2 text-[15.5px] leading-relaxed" style={{ color: 'var(--ink)' }}>
              {paragraph}
            </p>
          ))}
        </section>
      ))}
      <p className="mt-12 text-[13px] text-[#737373]">
        <a href={`mailto:${CONTACT}`} className="underline underline-offset-4">{CONTACT}</a>
      </p>
    </div>
  );
}

export function LegalDocument({
  title,
  kicker,
  sections,
}: {
  title: string;
  kicker?: string;
  sections: LegalSection[];
}) {
  return (
    <article className="fixed inset-0 overflow-y-auto" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <div style={{ paddingTop: '48px' }}>
        <LegalBody
          title={title}
          kicker={kicker}
          sections={sections}
          leading={<a href="/" className="text-[13px] font-semibold uppercase tracking-[0.16em]" style={{ color: 'var(--accent)' }}>NexusGo</a>}
        />
      </div>
    </article>
  );
}
