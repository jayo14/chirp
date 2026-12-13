import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell, shell } from '@/components/site/page-shell';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Terms of service',
  description: 'The terms for using Chirp, the WhatsApp assistant for class groups.',
  alternates: { canonical: `${SITE_URL}/terms` },
};

export default function TermsPage() {
  return (
    <PageShell eyebrow="Terms" title="The rules, kept short." lede="By signing up a class or using Chirp in a group, you agree to these terms.">
      <p className={shell.upd}>Last updated: 13 December 2026</p>
      <h2>The service</h2>
      <p>Chirp is a WhatsApp assistant that captures assignments posted in linked class groups, announces them after review, and sends reminders. It also offers optional paid features such as ChirpAgent documents and ChirpPartner printing.</p>
      <h2>Who can sign up</h2>
      <p>A course rep or group admin may add Chirp to a group they are authorised to manage and should tell group members that Chirp is there. You are responsible for the information you give at sign-up.</p>
      <h2>Trial and payment</h2>
      <p>New classes get a free trial of 14 days. After that, continued use is by arrangement and payment by bank transfer. Per-document and printing charges are shown before you confirm them.</p>
      <h2>Acceptable use</h2>
      <ul>
        <li>Do not use Chirp to harass, spam or share unlawful content.</li>
        <li>Do not try to break, overload or reverse-engineer the service.</li>
        <li>Do not submit academic work in a way that breaks your institution&apos;s rules. You are responsible for how you use ChirpAgent drafts.</li>
      </ul>
      <h2>Accuracy</h2>
      <p>Chirp extracts details with AI and a person checks them, but mistakes can happen. Confirm important deadlines with your lecturer.</p>
      <h2>Availability</h2>
      <p>We work to keep Chirp running but cannot promise it will always be available. WhatsApp is run by a third party and changes to it can affect the service.</p>
      <h2>Ending</h2>
      <p>You can stop at any time by removing Chirp from your group. We may suspend a class that breaks these terms.</p>
      <h2>Liability</h2>
      <p>To the extent the law allows, Chirp is provided as is and we are not liable for missed deadlines or indirect losses.</p>
      <h2>Changes and contact</h2>
      <p>We may update these terms and will change the date above when we do. Questions? See the <Link href="/contact">contact page</Link>. How we handle data is in the <Link href="/privacy">privacy policy</Link>.</p>
    </PageShell>
  );
}
