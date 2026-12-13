import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { CONTACT_EMAIL, SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Careers',
  description: 'Open roles at Chirp.',
  alternates: { canonical: `${SITE_URL}/careers` },
  robots: { index: false, follow: true }, // thin page until there are real roles
};

export default function CareersPage() {
  return (
    <PageShell eyebrow="Careers" title="No open roles right now." lede="Chirp is a small team. When we hire, the roles will be listed here.">
      <p>If you are a student builder, designer or campus ambassador who wants to help more classes stay on top of deadlines, we would still like to hear from you.</p>
      <p>{CONTACT_EMAIL ? <>Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</> : <>See how to reach us on the <Link href="/contact">contact page</Link>.</>}</p>
    </PageShell>
  );
}
