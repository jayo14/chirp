import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'About Chirp',
  description: 'Chirp is a WhatsApp assistant built in Lagos that turns class group chats into clear assignments, deadlines and reminders.',
  alternates: { canonical: `${SITE_URL}/about` },
};

export default function AboutPage() {
  return (
    <PageShell eyebrow="About" title="Built in Lagos, for class group chats." lede="Chirp exists so that nobody misses an assignment because it was buried under 300 unread messages.">
      <h2>The problem</h2>
      <p>Most Nigerian classes run on a WhatsApp group. Assignments are posted between memes and voice notes, deadlines get repeated three different ways, and someone always says &ldquo;nobody told me.&rdquo;</p>
      <h2>What Chirp does</h2>
      <ul>
        <li><b>Captures</b> assignments posted in your class group, from text, photos or PDFs.</li>
        <li><b>Checks</b> them with a person before anything is announced, so the class only sees correct details.</li>
        <li><b>Notifies</b> everyone once, clearly, and <b>reminds</b> the class as the deadline gets close.</li>
        <li><b>ChirpAgent</b> drafts documents from a brief, and <b>ChirpPartner</b> hands finished work to a print partner.</li>
      </ul>
      <h2>How we work</h2>
      <p>Chirp only reads the groups it has been added to and linked with a code by the course rep. We keep the data we need to run the service and nothing more. Read the <Link href="/privacy">privacy policy</Link> and the <Link href="/security">security overview</Link> for details.</p>
      <p><Link href="/get-chirp">Get Chirp for your class</Link> and you can be set up in about a minute.</p>
    </PageShell>
  );
}
