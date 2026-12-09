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
      <h1 className="nx-serif mt-6 text-[28px]">{title}</h1>
      <p className="nx-micro mt-4 text-[var(--ink-faint)]">{kicker || `Updated ${UPDATED}`}</p>
      {sections.map(section => (
        <section key={section.heading} className="mt-8">
          <h2 id={anchor(section.heading)} className="nx-label" style={{ fontSize: 17, fontWeight: 600, color: 'var(--ink)' }}>
            {section.heading}
          </h2>
          {section.body.map(paragraph => (
            <p key={paragraph} className="mt-2 text-[16px] font-normal leading-relaxed" style={{ color: 'var(--ink)' }}>
              {paragraph}
            </p>
          ))}
        </section>
      ))}
      <p className="mt-12 text-[16px] text-[var(--ink-faint)]">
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
          leading={<a href="/" className="nx-wordmark text-[20px]" style={{ color: 'var(--ink)' }}>NexusGo</a>}
        />
      </div>
    </article>
  );
}
