import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell, shell } from '@/components/site/page-shell';
import { CONTACT_EMAIL, SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'What data Chirp collects from class WhatsApp groups and sign-ups, why, who processes it and how to have it deleted.',
  alternates: { canonical: `${SITE_URL}/privacy` },
};

export default function PrivacyPage() {
  return (
    <PageShell eyebrow="Privacy" title="Your data, in plain words." lede="What Chirp collects, why, and what you can ask us to do with it.">
      <p className={shell.upd}>Last updated: 13 December 2026</p>
      <h2>What we collect</h2>
      <ul>
        <li><b>Course rep sign-up:</b> name, WhatsApp number, school, class name, class size and optional email.</li>
        <li><b>Linked WhatsApp groups:</b> messages, photos and documents posted in groups that have been linked to Chirp, including the sender&apos;s WhatsApp ID and display name, so assignments can be captured and credited.</li>
        <li><b>Assignments:</b> course, title, description, deadline and attached files extracted from those messages.</li>
        <li><b>Technical data:</b> a one-way hash of your network address for abuse limiting, and logs needed to run the service. We do not store the address itself on sign-up.</li>
      </ul>
      <p>Chirp does not read groups it has not been added to and linked, and does not read private chats except with its own administrators.</p>
      <h2>Why we use it</h2>
      <p>To capture assignments, check them, announce them to the class, send deadline reminders, deliver ChirpAgent documents and ChirpPartner print jobs, keep the service secure, and contact course reps about their class.</p>
      <h2>Who processes it</h2>
      <ul>
        <li><b>AI providers</b> receive assignment text and images so they can be read and structured.</li>
        <li><b>Supabase</b> hosts our database and file storage.</li>
        <li><b>Vercel</b> hosts this website, and a cloud server in Nigeria runs the WhatsApp connection and backend.</li>
        <li><b>Print partners</b> receive only the files you send for printing.</li>
      </ul>
      <p>We do not sell personal data or use it for advertising.</p>
      <h2>How long we keep it</h2>
      <p>For as long as your class uses Chirp, plus a short period afterwards for billing and support. You can ask for earlier deletion at any time.</p>
      <h2>Your choices</h2>
      <ul>
        <li>Remove Chirp from your group at any time to stop it reading that group.</li>
        <li>Ask to see, correct or delete your data{CONTACT_EMAIL ? <> by writing to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></> : <> through the <Link href="/contact">contact page</Link></>}.</li>
      </ul>
      <p>Chirp is operated from Lagos, Nigeria and handles personal data in line with the Nigeria Data Protection Act. See also our <Link href="/security">security overview</Link> and <Link href="/terms">terms</Link>.</p>
    </PageShell>
  );
}
