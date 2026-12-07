import type { Metadata } from 'next';
import { LegalDocument } from '@/components/legal/LegalDocument';
import { privacySections } from '@/legal/copy';

export const metadata: Metadata = {
  title: 'Privacy policy · NexusGo',
  description: 'NexusGo keeps messages on your Wi-Fi. No account, no upload, no ads.',
  alternates: { canonical: '/privacy' },
};

export default function PrivacyPage() {
  return <LegalDocument title="Privacy policy" sections={privacySections} />;
}
