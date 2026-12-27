import { Bubble } from './hero';
import { Reveal } from './landing-client';

const h2 = 'font-[family-name:var(--font-display)] text-[clamp(2.4rem,5.6vw,4.6rem)] font-extrabold leading-[.95] tracking-[-.04em]';
const mini = 'rounded-2xl bg-white p-4 text-[14px] text-[#17302a] shadow-[0_16px_36px_-22px_rgba(27,94,59,.55)]';
const cellTitle = 'font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight sm:text-3xl';

function Cell({ className = '', title, text, children }: { className?: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <article className={`flex flex-col justify-between gap-8 rounded-[2rem] p-7 sm:p-9 ${className}`}>
      <div><h3 className={cellTitle}>{title}</h3><p className="mt-3 max-w-md leading-relaxed opacity-85">{text}</p></div>
      <div>{children}</div>
    </article>
  );
}

/** A bento grid of what Chirp does today. Each drawing is an example, not live data. */
export function Covers() {
  return (
    <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24">
      <Reveal>
        <div className="mb-3 text-[13px] font-bold uppercase tracking-[.14em] opacity-60">04 — What it does</div>
        <h2 className={`${h2} max-w-3xl`}>Everything between “it was posted” and “it was handed in”.</h2>
      </Reveal>
      <div className="mt-12 grid gap-5 lg:grid-cols-6">
        <Reveal className="lg:col-span-4">
          <Cell className="h-full bg-[#E8F5E1]" title="It finds the assignment for you" text="Chirp ignores the chatter. It reads text, photos of handwritten sheets and PDFs, and splits one message about several courses into separate assignments.">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
              <Bubble who="Ade">ICT 305: submit Thursday. For CSC 311: submit Friday.</Bubble>
              <span aria-hidden className="hidden text-2xl sm:block">→</span>
              <div className="grid gap-2"><div className={mini}><b>ICT 305</b> · due Thursday</div><div className={mini}><b>CSC 311</b> · due Friday</div></div>
            </div>
          </Cell>
        </Reveal>
        <Reveal className="lg:col-span-2" delay={80}>
          <Cell className="h-full bg-[#1B5E3B] text-[#FAF8EE]" title="Nothing goes out unchecked" text="An admin approves every assignment before the class sees it. When Chirp is unsure of the course, it asks.">
            <div className={mini}><div className="text-[11px] font-bold uppercase tracking-[.12em] opacity-60">Which course?</div><div className="mt-1 font-[family-name:var(--font-display)] text-lg font-extrabold">Best guess: CSC 301</div><div className="mt-1 opacity-75">Reply <b>csc301</b> to confirm.</div></div>
          </Cell>
        </Reveal>
        <Reveal className="lg:col-span-2">
          <Cell className="h-full bg-white shadow-[0_0_0_1px_rgba(27,94,59,.1)]" title="Reminders that follow the date" text="A reminder 24 hours before, a Sunday 5 pm digest, and “moved to Wednesday” updates the original.">
            <div className="grid gap-2"><div className={`${mini} bg-[#E8F5E1]`}><b>Deadline moved</b><br />Fri → Wed, 5:00 pm</div><div className="rounded-2xl bg-[#7AC943] p-4 text-[14px] text-[#12391f]"><b>24 hours left</b><br />CSC 301 is due tomorrow.</div></div>
          </Cell>
        </Reveal>
        <Reveal className="lg:col-span-2" delay={80}>
          <Cell className="h-full bg-white shadow-[0_0_0_1px_rgba(27,94,59,.1)]" title="Ask instead of scrolling" text="Students message Chirp for what is due and get the answer from the saved list.">
            <div className="grid gap-2"><div className="ml-auto w-fit rounded-2xl bg-[#DCF8C6] px-4 py-2 text-[14px] text-[#17302a]">/upcoming</div><div className={`${mini} bg-[#E8F5E1]`}><b>Coming up</b><br />ICT 305 · Thu<br />CSC 311 · Fri</div></div>
          </Cell>
        </Reveal>
        <Reveal className="lg:col-span-2" delay={160}>
          <Cell className="h-full bg-[#7AC943] text-[#12391f]" title="Originals kept, print ready" text="The lecturer’s file is stored as sent. ChirpPartner records print orders; the handoff to the print shop is manual today.">
            <div className={mini}><div className="flex items-center gap-2 font-bold"><span>Requested</span><i className="h-0 flex-1 border-t-2 border-dashed border-[#1B5E3B]" /><span>Confirmed</span><i className="h-0 flex-1 border-t-2 border-dashed border-[#1B5E3B]/25" /><span className="opacity-40">Fulfilled</span></div></div>
          </Cell>
        </Reveal>
        <Reveal className="lg:col-span-6">
          <Cell className="bg-[#FAF8EE] shadow-[inset_0_0_0_2px_rgba(27,94,59,.15)]" title="ChirpAgent runs the routine upkeep" text="Build workflows from Chirp’s own actions: weekly digest, review nudges to admins, deadline watch. Dry-run first, run on demand or on a schedule, and see the history of every run. Pay as you go.">
            <div className="flex flex-wrap gap-2 text-[14px] font-bold">{['Send weekly digest', 'Remind admins to review', 'Send deadline reminders', 'Mark overdue work', 'Chase unclear deadlines'].map((t) => <span key={t} className="rounded-full bg-white px-4 py-2 shadow-[0_8px_20px_-14px_rgba(27,94,59,.6)]">{t}</span>)}</div>
          </Cell>
        </Reveal>
      </div>
    </section>
  );
}

const QA = [
  ['Will Chirp do my assignment?', 'It writes a first draft when you send /draft with the course code in a private chat. The draft can be wrong and marks what you need to check or add yourself. You finish it and you submit it. Finish it, then send it back with /print and Chirp has it printed for you. Drafts and prints are paid from your wallet; you see the price first, and /wallet shows your balance.'],
  ['Who sets Chirp up?', 'A course rep or class admin adds Chirp to the class WhatsApp group. Students do nothing: they keep using the group as usual.'],
  ['Does Chirp message my class without asking anyone?', 'No. Every assignment waits for an admin to approve it. Until then nothing is sent to the class and no reminder goes out.'],
  ['What if it gets the course or deadline wrong?', 'Chirp shows how sure it is. When it is not sure it asks, and admins can edit the title, course or deadline before approving.'],
  ['Does it keep the lecturer’s original file?', 'Yes. Photos and documents are stored as sent and can be downloaded again, for example to print.'],
  ['What happens if the AI service is down?', 'Chirp falls back to other AI models, then reads text messages itself. If it still cannot read one, the message is queued for manual review rather than guessed.'],
  ['Can it read voice notes or video?', 'Not yet. It reads text, photos and documents.'],
  ['What does it cost?', 'Chirp is free for 14 days with no card needed. ChirpAgent is pay as you go, so there is no plan to choose.'],
];

export function Faq() {
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-24">
      <Reveal><div className="mb-3 text-center text-[13px] font-bold uppercase tracking-[.14em] opacity-60">06 — FAQ</div><h2 className={`${h2} mb-10 text-center`}>Questions, <em className="font-[family-name:var(--font-serif)] font-normal italic text-[#2f8a57]">answered</em>.</h2></Reveal>
      <div className="grid gap-3">
        {QA.map(([q, a]) => (
          <details key={q} className="faq group rounded-3xl bg-white px-6 py-5 open:shadow-[0_16px_40px_-24px_rgba(27,94,59,.5)]">
            <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-4 text-lg font-bold [&::-webkit-details-marker]:hidden">{q}<span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-[#E8F5E1] transition-transform group-open:rotate-45">+</span></summary>
            <p className="mt-3 leading-relaxed opacity-80">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
