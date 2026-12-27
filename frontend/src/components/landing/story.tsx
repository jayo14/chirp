import { Bubble } from './hero';
import { Reveal, ScrollWords, StickySteps, type Step } from './landing-client';

const READS = ['Typed messages', 'Photos of handwritten sheets', 'PDFs', 'Forwarded messages', 'Several courses in one message', 'Deadline changes like “moved to Wednesday”', 'Lagos time (WAT)'];

/** A strip of what Chirp reads. Every item here is something the backend handles today. */
export function ReadsStrip() {
  const items = [...READS, ...READS];
  return (
    <section aria-label="What Chirp reads" className="mt-24 overflow-hidden">
      <div className="marquee">
        <ul className="marquee-track m-0 flex w-max list-none gap-3 p-0">
          {items.map((t, i) => (
            <li key={i} aria-hidden={i >= READS.length} className="whitespace-nowrap rounded-full bg-white px-6 py-3 text-[15px] font-bold shadow-[0_8px_24px_-14px_rgba(27,94,59,.5)]">{t}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Worry() {
  return (
    <section className="mx-auto max-w-6xl px-5 py-32 sm:py-44">
      <ScrollWords text="The deadline was posted in the group chat. Somewhere between the jokes, the stickers and forty other messages. Now it is Thursday night and nobody remembers." />
    </section>
  );
}

const card = 'w-full max-w-sm rounded-3xl bg-white p-5 text-[#17302a] shadow-[0_24px_50px_-24px_rgba(27,94,59,.5)]';

const STEPS: Step[] = [
  {
    title: 'Post it the way you always do',
    text: 'Type it, snap the sheet, or drop the PDF in the class group. A course rep can also forward it to Chirp privately. Chirp reads the course, title, questions and deadline, and keeps the original file untouched.',
    tone: 'bg-[#E8F5E1]',
    visual: (
      <div className="grid w-full max-w-sm gap-3">
        <Bubble who="Ade · Course rep">CSC 301 assignment: questions 1 to 4. Submit by Friday 5pm.</Bubble>
        <Bubble who="Ade · Course rep" mine>📄 CSC301_assignment.pdf</Bubble>
      </div>
    ),
  },
  {
    title: 'A person checks it first',
    text: 'Nothing reaches the class until an admin says so. They get one card on WhatsApp and reply yes, no, or a fix. If the deadline is missing, Chirp asks. If the AI is down, it still reads the text itself, or holds the message for review.',
    tone: 'bg-[#7AC943]',
    visual: (
      <div className={card}>
        <div className="text-[12px] font-bold uppercase tracking-[.12em] text-[#1B5E3B]/60">Waiting for review</div>
        <div className="mt-2 font-[family-name:var(--font-display)] text-xl font-black">CSC 301 · Assignment 2</div>
        <div className="mt-1 text-[14px] opacity-75">Due Fri, 5:00 pm</div>
        <div className="mt-4 flex gap-2 text-[14px] font-bold"><span className="rounded-full bg-[#1B5E3B] px-4 py-2 text-[#FAF8EE]">yes</span><span className="rounded-full bg-[#E8F5E1] px-4 py-2">no</span></div>
      </div>
    ),
  },
  {
    title: 'The class hears once, then gets nudged',
    text: 'Chirp posts a clean summary with the original files, sends a reminder 24 hours before the deadline, and a Sunday 5 pm digest of what is still open. If the date moves, the reminder moves with it.',
    tone: 'bg-[#1B5E3B] text-[#FAF8EE]',
    visual: (
      <div className="grid w-full max-w-sm gap-3 text-[#17302a]">
        <div className="rounded-3xl bg-white p-5"><div className="font-[family-name:var(--font-display)] text-lg font-black">New assignment</div><div className="text-[14px] opacity-75">CSC 301 · due Fri, 5:00 pm</div></div>
        <div className="ml-8 rounded-3xl bg-[#7AC943] p-5"><div className="font-[family-name:var(--font-display)] text-lg font-black">24 hours left</div><div className="text-[14px]">CSC 301 is due tomorrow at 5 pm.</div></div>
      </div>
    ),
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-5 pb-24">
      <Reveal><div className="mb-3 text-[13px] font-bold uppercase tracking-[.14em] opacity-60">02 — How it works</div><h2 className="mb-14 max-w-4xl font-[family-name:var(--font-display)] text-[clamp(2.4rem,6vw,4.8rem)] font-extrabold leading-[.95] tracking-[-.04em]">From a buried message to a <em className="font-[family-name:var(--font-serif)] font-normal italic text-[#2f8a57]">reminder</em> in three steps.</h2></Reveal>
      <StickySteps steps={STEPS} />
    </section>
  );
}
