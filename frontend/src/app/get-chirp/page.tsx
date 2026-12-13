import type { Metadata } from 'next';
import { GetChirp } from '@/components/onboarding/get-chirp';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Get Chirp for my class',
  description: 'Add Chirp to your class WhatsApp group in a minute. Free for 14 days: assignment capture, deadline reminders and delivery tracking.',
  alternates: { canonical: `${SITE_URL}/get-chirp` },
};

export default function GetChirpPage() {
  return <GetChirp />;
}
