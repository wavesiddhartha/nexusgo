'use client';

import { InAppLegal } from '@/components/lan/InAppLegal';
import { dataSections, privacySections, termsSections, type LegalSection } from '@/legal/copy';

export type LegalKind = 'privacy' | 'terms' | 'data';

const LEGAL: Record<LegalKind, { title: string; sections: LegalSection[] }> = {
  privacy: { title: 'Privacy policy', sections: privacySections },
  terms: { title: 'Terms', sections: termsSections },
  data: { title: 'Data on this phone', sections: dataSections },
};

/** Loaded on demand: the legal text is only needed when someone opens it. */
export default function LegalScreen({ kind, onBack }: { kind: LegalKind; onBack: () => void }) {
  return <InAppLegal title={LEGAL[kind].title} sections={LEGAL[kind].sections} onBack={onBack} />;
}
