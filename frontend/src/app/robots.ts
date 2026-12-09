import { MetadataRoute } from 'next';

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://chirp.example.edu';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/_next/', '/login', '/dashboard'],
    },
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}
