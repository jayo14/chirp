import type { Metadata } from 'next';
import { Landing } from '@/components/landing/landing';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: {
    template: '%s | Chirp',
    default: 'Chirp — Never miss an assignment again',
  },
  description:
    'Capture class assignments from connected WhatsApp groups, review and publish them, and keep deadlines visible with reminders. The WhatsApp assignment assistant for connected class groups.',
  keywords: [
    'WhatsApp assignment assistant',
    'class assignment bot',
    'homework reminder',
    'class group manager',
    'assignment capture',
    'deadline reminder',
    'Chirp',
  ],
  authors: [{ name: 'Chirp', url: SITE_URL }],
  creator: 'Chirp',
  publisher: 'Chirp',
  category: 'education',
  openGraph: {
    title: 'Chirp — Never miss an assignment again',
    description:
      'Capture class assignments from connected WhatsApp groups, review and publish them, and keep deadlines visible with reminders.',
    type: 'website',
    locale: 'en_US',
    siteName: 'Chirp',
    url: SITE_URL,
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Chirp — Never miss an assignment again',
    description:
      'Capture class assignments from connected WhatsApp groups, review and publish them, and keep deadlines visible with reminders.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    canonical: SITE_URL,
  },
};

export default function LandingPage() {
  return (
    <>
      <Landing />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@graph': [
              {
                '@type': 'Organization',
                '@id': `${SITE_URL}#organization`,
                name: 'Chirp',
                url: SITE_URL,
                logo: `${SITE_URL}/opengraph-image`,
                description:
                  'WhatsApp assignment assistant for connected class groups — capture assignments, publish them, and send deadline reminders.',
                sameAs: [],
              },
              {
                '@type': 'WebSite',
                '@id': `${SITE_URL}#website`,
                url: SITE_URL,
                name: 'Chirp',
                description:
                  'Capture class assignments from connected WhatsApp groups, review and publish them, and keep deadlines visible with reminders.',
                publisher: {
                  '@id': `${SITE_URL}#organization`,
                },
              },
            ],
          }),
        }}
      />
    </>
  );
}
