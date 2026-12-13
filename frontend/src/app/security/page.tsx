import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Security',
  description: 'How Chirp protects class data: scoped group access, hashed passwords, encrypted secrets, rate limiting and audit logs.',
  alternates: { canonical: `${SITE_URL}/security` },
};

export default function SecurityPage() {
  return (
    <PageShell eyebrow="Security" title="Careful by default." lede="How we protect your class's data and the people who run Chirp.">
      <h2>Scoped access</h2>
      <p>Chirp only processes messages from groups that were linked with a one-time code by the course rep. Messages from any other group are ignored.</p>
      <h2>Accounts</h2>
      <ul>
        <li>Admin passwords are stored as salted scrypt hashes, never in plain text.</li>
        <li>Sign-in is rate limited and locks after repeated failures.</li>
        <li>Sessions are server-side, expire after 8 hours and can be revoked.</li>
        <li>Admin actions are written to an audit log.</li>
      </ul>
      <h2>Data and secrets</h2>
      <ul>
        <li>Traffic uses HTTPS.</li>
        <li>Third-party API keys are encrypted at rest.</li>
        <li>Public sign-up forms are rate limited and protected against automated abuse.</li>
      </ul>
      <h2>Reporting a problem</h2>
      <p>If you think you have found a security issue, tell us through the <Link href="/contact">contact page</Link> before sharing it publicly. We will respond as quickly as we can.</p>
      <p>Read how we handle personal data in the <Link href="/privacy">privacy policy</Link>.</p>
    </PageShell>
  );
}
