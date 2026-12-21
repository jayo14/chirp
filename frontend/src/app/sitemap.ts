import { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// Only public, indexable pages. /login and /dashboard are private: noindex via X-Robots-Tag, never listed.
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL, lastModified: new Date(), changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/get-chirp`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.9 },
    ...['about', 'help', 'contact', 'privacy', 'terms', 'security'].map((path) => ({ url: `${SITE_URL}/${path}`, lastModified: new Date(), changeFrequency: 'monthly' as const, priority: 0.5 })),
  ];
}
