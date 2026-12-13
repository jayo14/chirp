import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell, shell } from '@/components/site/page-shell';
import { BOT_NUMBER, CONTACT_EMAIL, SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'How to reach the Chirp team for help, billing or partnerships.',
  alternates: { canonical: `${SITE_URL}/contact` },
};

export default function ContactPage() {
  return (
    <PageShell eyebrow="Contact" title="Talk to a human." lede="Questions about setup, billing or printing? Here is the quickest way to reach us.">
      {CONTACT_EMAIL && <div className={shell.card}><h3>Email</h3><p><a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p></div>}
      {BOT_NUMBER && <div className={shell.card}><h3>WhatsApp</h3><p>Message Chirp at <a href={`https://wa.me/${BOT_NUMBER}`} rel="noopener noreferrer">+{BOT_NUMBER}</a>. Course reps and group admins who are signed up can ask for help there.</p></div>}
      <div className={shell.card}><h3>Setting up a class</h3><p>Start at <Link href="/get-chirp">Get Chirp for my class</Link>. If something goes wrong, the <Link href="/help">help centre</Link> covers the common cases.</p></div>
      <div className={shell.card}><h3>Privacy or data requests</h3><p>To see, correct or delete data we hold about you, see the <Link href="/privacy">privacy policy</Link>.</p></div>
    </PageShell>
  );
}
