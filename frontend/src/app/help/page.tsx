import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/site/page-shell';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Help centre',
  description: 'Answers to common questions about adding Chirp to a class WhatsApp group, link codes, reminders, privacy and pricing.',
  alternates: { canonical: `${SITE_URL}/help` },
};

const FAQ: { q: string; a: string }[] = [
  { q: 'How do I add Chirp to my class group?', a: 'Go to Get Chirp for my class and fill in the short form. Save the Chirp number, add it to your group from Group info, then send the link message shown on the page (for example "link CHIRP-AB3K9Z"). The page updates by itself when the group is linked.' },
  { q: 'What is the link code and how long does it last?', a: 'The link code ties your WhatsApp group to your sign-up. It can be used once and expires after 7 days. If it expires, start again to get a new one.' },
  { q: 'Is Chirp free?', a: 'Every class gets a free 14-day trial with no card needed. After the trial, payment is arranged by bank transfer with the Chirp team. ChirpAgent documents are charged per document.' },
  { q: 'Who can see the messages in my group?', a: 'Chirp only reads groups it has been added to and linked with a code. It looks for assignments. An admin checks the details before the class is notified. See the privacy policy for what is stored.' },
  { q: 'Chirp is in my group but is not announcing anything. Why?', a: 'The group must be linked first. Send the link message from the sign-up page in the group. If that is done, post the assignment with its course, what is due and the date. An admin has to approve it before it is announced.' },
  { q: 'Who sets the reminders?', a: 'Chirp sends reminders automatically as the deadline gets close, once an assignment has been approved and announced.' },
  { q: 'How do I remove Chirp from my group?', a: 'Remove the Chirp number from the group like any other participant. Ask us to delete your class data from the contact page if you want it erased.' },
  { q: 'I am a student, not the course rep. Can I add Chirp?', a: 'Yes, you can start it. Choose "A student" on the sign-up page and it gives you a ready message for your course rep, because a group admin has to send the link code.' },
];

export default function HelpPage() {
  const jsonLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) };
  return (
    <PageShell eyebrow="Help centre" title="Answers, fast." lede="The most common questions about setting up and using Chirp.">
      {FAQ.map((f) => (<section key={f.q}><h2>{f.q}</h2><p>{f.a}</p></section>))}
      <p>Still stuck? <Link href="/contact">Contact us</Link>.</p>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
    </PageShell>
  );
}
