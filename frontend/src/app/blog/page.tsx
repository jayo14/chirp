import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Blog',
  description: 'Updates and guides from the Chirp team.',
  alternates: { canonical: `${SITE_URL}/blog` },
  robots: { index: false, follow: true }, // thin page until there are real posts
};

export default function BlogPage() {
  return (
    <PageShell eyebrow="Blog" title="Nothing posted yet." lede="Product updates and study-group tips will live here.">
      <p>In the meantime, the <Link href="/help">help centre</Link> answers the most common questions about setting up Chirp.</p>
    </PageShell>
  );
}
