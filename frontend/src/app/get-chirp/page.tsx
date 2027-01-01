import type { Metadata } from 'next';
import { GetChirp } from '@/components/onboarding/get-chirp';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Get Chirp for my class',
  description: 'Add Chirp to your class WhatsApp group with a short form and one message. Free for 14 days. Course reps and students can start.',
  alternates: { canonical: `${SITE_URL}/get-chirp` },
};

export default function GetChirpPage() {
  return <GetChirp />;
}
