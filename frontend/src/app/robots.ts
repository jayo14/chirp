import { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

// /login and /dashboard are deliberately NOT listed here: robots.txt is public and would advertise them.
// They are kept out of search by the X-Robots-Tag header in next.config.js.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/'] },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
