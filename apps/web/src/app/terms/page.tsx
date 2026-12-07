import type { Metadata } from 'next';
import { LegalDocument } from '@/components/legal/LegalDocument';
import { termsSections } from '@/legal/copy';

export const metadata: Metadata = {
  title: 'Terms · NexusGo',
  description: 'Terms for the NexusGo Android app.',
  alternates: { canonical: '/terms' },
};

export default function TermsPage() {
  return <LegalDocument title="Terms" sections={termsSections} />;
}
