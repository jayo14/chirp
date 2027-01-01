import Image from 'next/image';
import { FileText } from 'lucide-react';
import { Message, h2, serif, shell } from './kit';
import { CoverTabs, ScrollStage, type Cover } from './landing-client';

const COVERS: Cover[] = [
  {
    id: 'moved', tab: 'Moved deadlines',
    title: 'The date moved. So did the reminder.',
    text: 'When a classmate says a deadline changed, Chirp checks with an admin first. Once it is confirmed, the class is told and the reminder shifts with it.',
    visual: <><Message who="Tobi">Sir said CSC 301 has been moved to Monday</Message><Message who="Chirp, to an admin" bot><b>❓ Please confirm</b><div className="mt-1">Is it true that CSC 301 – Stack project has a new deadline: <b>Monday</b>?</div></Message></>,
  },
  {
    id: 'several', tab: 'Several courses',
    title: 'One message, three courses, no mix-up.',
    text: 'Chirp splits a message that covers several courses into separate assignments, each with its own deadline and its own reminder.',
    visual: <><Message who="Ade, course rep">ICT 305: submit the report Thursday. CSC 311: submit the proposal Friday. SEN 301: submit the diagram Monday.</Message><Message who="Chirp, to the rep" bot><b>✂️ That covered 3 courses</b><div className="mt-1">ICT 305 · Thursday<br />CSC 311 · Friday<br />SEN 301 · Monday</div></Message></>,
  },
  {
    id: 'ask', tab: 'What’s due?',
    title: 'Ask, instead of scrolling up.',
    text: 'Any student can message Chirp privately for the current list, or for a single course. There is no app to install and no account to make.',
    visual: <><Message mine>/upcoming</Message><Message who="Chirp" bot><b>📚 Upcoming class assignments</b><div className="mt-1">1. ICT 305 · Lab report · Thursday<br />2. CSC 301 · Stack project · Friday, 5:00 PM</div></Message></>,
  },
  {
    id: 'draft', tab: 'First drafts',
    title: 'Never start from a blank page.',
    text: 'ChirpAgent can write a first draft of an approved assignment as a Word file. It can be wrong, so you check it, finish it and submit it yourself. You see the price before you pay.',
    visual: <><Message mine>/draft CSC 301</Message><Message who="ChirpAgent" bot><span className="flex items-center gap-2 font-semibold"><FileText aria-hidden className="size-5 text-[#1B5E3B]" />CSC301-draft.docx</span><div className="mt-1.5">First draft written by AI. Check every answer and make it your own before you submit.</div></Message></>,
  },
  {
    id: 'print', tab: 'Printing',
    title: 'Send the file. Collect the paper.',
    text: 'Send Chirp your finished document and it quotes a price. Pay from your wallet, a person prints it, and Chirp messages you when it is ready.',
    visual: <><Message mine><span className="flex items-center gap-2 font-semibold"><FileText aria-hidden className="size-5 text-[#1B5E3B]" />CSC301_final.pdf</span><div className="mt-1">/print 2 copies</div></Message><Message who="Chirp" bot>✅ Your print (CSC301_final.pdf) is ready for pick-up or delivery.</Message></>,
  },
];

/** What Chirp does beyond the basic loop. Each conversation is an example built from real replies. */
export function Covers() {
  return (
    <section id="features" className={`${shell} scroll-mt-24 py-24`}>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h2 className={`${h2} max-w-[54rem]`}>It handles the <em className={`${serif} text-[#1B5E3B]`}>messy</em> parts too.</h2>
      </div>
      <div className="mt-12 grid gap-5 lg:grid-cols-[1fr_1.45fr]">
        <ScrollStage className="drift relative hidden overflow-hidden rounded-[2rem] lg:block" from={1} to={-0.6}>
          <Image src="/landing/student-reading.jpg" alt="A student sitting on the grass by the water, reading her notes" fill sizes="(min-width:1024px) 36vw, 1px" className="object-cover object-[62%_50%]" />
        </ScrollStage>
        <div className="min-w-0 lg:min-h-[41rem]"><CoverTabs covers={COVERS} /></div>
      </div>
    </section>
  );
}
