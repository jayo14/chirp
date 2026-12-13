import { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// Only public, indexable pages. /login and /dashboard are private and disallowed in robots.ts.
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE_URL, lastModified: new Date(), changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE_URL}/get-chirp`, lastModified: new Date(), changeFrequency: 'monthly', priority: 0.9 },
  ];
}
