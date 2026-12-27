import Link from 'next/link';
import { Bubble } from './hero';
import { FeatureTabs, Reveal, type Feature } from './landing-client';

const mini = 'w-full max-w-sm rounded-3xl bg-white p-5 text-[#17302a] shadow-[0_24px_50px_-24px_rgba(27,94,59,.5)]';
const h2 = 'font-[family-name:var(--font-nunito)] text-[clamp(2.4rem,6vw,4.8rem)] font-black leading-[.95] tracking-[-.04em]';

const FEATURES: Feature[] = [
  {
    id: 'capture', label: 'Capture', title: 'It finds the assignment for you.',
    text: 'Chirp ignores the chatter and picks out what needs handing in, even from a photo of a handwritten sheet.',
    points: ['Reads text, photos and PDFs', 'Splits one message about several courses into separate assignments', 'Matches courses however they are typed: CSC 301, csc301, CSC-301', 'Keeps every original file, never discards diagrams'],
    visual: <div className="grid w-full max-w-sm gap-3"><Bubble who="Ade">ICT 305: submit Thursday. For CSC 311: submit Friday.</Bubble><div className={mini}><b className="font-[family-name:var(--font-nunito)]">2 assignments found</b><div className="mt-2 text-[14px] opacity-75">ICT 305 · Thursday<br />CSC 311 · Friday</div></div></div>,
  },
  {
    id: 'review', label: 'Review', title: 'Nothing goes out unchecked.',
    text: 'Every assignment waits for a course rep or admin before the class sees it. Cards nobody reviews expire on their own.',
    points: ['Approve, reject or edit from WhatsApp or the dashboard', 'Chirp shows how sure it is about the course and asks when it is not', 'Roles for moderators, admins and super admins', 'An audit log of who did what'],
    visual: <div className={mini}><div className="text-[12px] font-bold uppercase tracking-[.12em] opacity-60">Which course?</div><div className="mt-2 font-[family-name:var(--font-nunito)] text-xl font-black">Best guess: CSC 301</div><div className="mt-1 text-[14px] opacity-75">Reply <b>csc301</b> to confirm.</div></div>,
  },
  {
    id: 'remind', label: 'Remind', title: 'Reminders that follow the deadline.',
    text: 'One summary when it is published, a reminder the day before, and a weekly digest. Dates are always read in Lagos time.',
    points: ['24 hour reminder before every deadline', 'Sunday 5 pm digest of what is outstanding', '“Deadline moved to Wednesday” updates the original, not a duplicate', 'No double sends, even after a restart'],
    visual: <div className="grid w-full max-w-sm gap-3"><div className={mini}><b className="font-[family-name:var(--font-nunito)]">Deadline moved</b><div className="mt-1 text-[14px] opacity-75">Fri → Wed, 5:00 pm. Reminder updated.</div></div><div className="ml-8 rounded-3xl bg-[#7AC943] p-5 text-[#12391f]"><b className="font-[family-name:var(--font-nunito)]">Sunday digest</b><div className="text-[14px]">3 assignments still open this week.</div></div></div>,
  },
  {
    id: 'ask', label: 'Ask Chirp', title: 'Ask instead of scrolling.',
    text: 'Students message Chirp for what is due and get the answer from the saved list, not from memory.',
    points: ['/upcoming for what is due next', '/assignments for recent work', 'Plain-language replies, no command needed for yes or no'],
    visual: <div className="grid w-full max-w-sm gap-3"><Bubble who="Tola" mine>/upcoming</Bubble><div className={mini}><b className="font-[family-name:var(--font-nunito)]">Coming up</b><div className="mt-2 grid gap-1 text-[14px]"><span>CSC 301 · Fri</span><span>ICT 305 · Thu</span></div></div></div>,
  },
  {
    id: 'print', label: 'Print & automate', title: 'Keep the original, print it your way.',
    text: 'The lecturer’s file stays exactly as sent, so a rep can download and print it. ChirpPartner keeps a record of print orders, and ChirpAgent runs routine upkeep for you.',
    points: ['Download the original file from the dashboard', 'ChirpPartner records print orders; the handoff to the print shop is manual today', 'ChirpAgent workflows: weekly digest, review nudges, deadline watch', 'A billing ledger for admins to record payments'],
    visual: <div className={mini}><div className="flex items-center gap-2 text-[14px] font-bold"><span>Requested</span><i className="h-0 flex-1 border-t-2 border-dashed border-[#7AC943]" /><span>Confirmed</span><i className="h-0 flex-1 border-t-2 border-dashed border-[#1B5E3B]/25" /><span className="opacity-40">Fulfilled</span></div><div className="mt-3 text-[14px] opacity-70">Example order status flow</div></div>,
  },
];

export function Covers() {
  return (
    <section id="covers" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24">
      <Reveal><h2 className={`${h2} mb-10 max-w-3xl`}>What Chirp takes off your <em className="font-[family-name:var(--font-serif)] font-normal italic text-[#2f8a57]">plate</em>.</h2></Reveal>
      <FeatureTabs features={FEATURES} />
    </section>
  );
}

const QA = [
  ['Does Chirp message my class without asking anyone?', 'No. Every assignment waits for an admin to approve it. Until then nothing is sent to the class and no reminder goes out.'],
  ['What if it gets the course or deadline wrong?', 'Chirp shows how sure it is. When it is not sure it asks, and admins can edit the title, course or deadline before approving.'],
  ['Does it keep the lecturer’s original file?', 'Yes. Photos and documents are stored as sent and can be downloaded again, for example to print.'],
  ['What happens if the AI service is down?', 'Chirp falls back to other AI models, then reads text messages itself. If it still cannot read one, the message is queued for manual review rather than guessed.'],
  ['Can it read voice notes or video?', 'Not yet. It reads text, photos and documents.'],
  ['What does it cost?', 'The Get Chirp page covers the current trial and plan details.'],
];

export function Faq() {
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-24">
      <Reveal><h2 className={`${h2} mb-10 text-center`}>Questions, <em className="font-[family-name:var(--font-serif)] font-normal italic text-[#2f8a57]">answered</em>.</h2></Reveal>
      <div className="grid gap-3">
        {QA.map(([q, a]) => (
          <details key={q} className="faq group rounded-3xl bg-white px-6 py-5 open:shadow-[0_16px_40px_-24px_rgba(27,94,59,.5)]">
            <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold [&::-webkit-details-marker]:hidden">{q}<span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[#E8F5E1] transition-transform group-open:rotate-45">+</span></summary>
            <p className="mt-3 leading-relaxed opacity-80">{a}{q.startsWith('What does') && <> <Link href="/get-chirp" className="font-bold underline">See Get Chirp</Link>.</>}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
