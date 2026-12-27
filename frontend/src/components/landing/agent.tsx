import Link from 'next/link';
import { Logo } from './brand';
import { Reveal } from './landing-client';

const glass = 'rounded-3xl bg-white/15 p-6 text-[#FAF8EE] ring-1 ring-white/30 backdrop-blur-xl shadow-[0_24px_50px_-28px_rgba(0,0,0,.5)]';

const CARDS = [
  ['Caught while you were offline', 'Chirp reads the class group around the clock. Missed a day of messages? The assignment is already saved, checked by your rep and posted to you.', 'Capture'],
  ['The file comes to you', 'The lecturer’s original file is posted with the summary and stored as sent. Open it, download it, or print it.', 'Deliver'],
  ['Nudged before it is due', 'A reminder lands 24 hours before the deadline, and a Sunday digest lists everything still open.', 'Remind'],
] as const;

/** The "lazy student" pitch. It drafts; it does not finish or submit work, and the copy must not say it does. */
export function Agent() {
  return (
    <section id="agent" className="mx-4 my-10 scroll-mt-20 overflow-hidden rounded-[2.5rem] bg-[#1B5E3B] text-[#FAF8EE]">
      <div className="relative mx-auto max-w-6xl px-6 py-20 sm:px-10 sm:py-28">
        <i aria-hidden className="absolute -right-24 -top-32 size-56 rounded-full sm:-right-20 sm:-top-20 sm:size-80 bg-[#7AC943]" />
        <i aria-hidden className="absolute -left-24 bottom-10 size-72 rounded-full bg-[#2f8a57]" />
        <div className="relative">
          <div className="mb-3 flex items-center gap-2 text-[13px] font-bold uppercase tracking-[.14em] opacity-80"><Logo size={18} color="#7AC943" cut="#1B5E3B" />03 — For the student who never opens the group</div>
          <Reveal>
            <h2 className="max-w-4xl font-[family-name:var(--font-display)] text-[clamp(2.6rem,6.4vw,5.6rem)] font-extrabold leading-[.95] tracking-[-.04em] [text-wrap:balance]">Didn’t check the group? <em className="font-[family-name:var(--font-serif)] font-normal italic text-[#7AC943]">Chirp did.</em></h2>
            <p className="mt-6 max-w-2xl text-xl leading-relaxed opacity-90">Skip the scrolling and the “what’s due today?” panic. Chirp catches every assignment, puts the file in your hands and reminds you in time, so nothing slips past you.</p>
          </Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {CARDS.map(([title, text, tag], i) => (
              <Reveal key={title} delay={i * 100}>
                <article className={`${glass} h-full`}>
                  <span className="inline-flex rounded-full bg-[#7AC943] px-3 py-1 text-[12px] font-bold text-[#12391f]">{tag}</span>
                  <h3 className="mt-4 font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight">{title}</h3>
                  <p className="mt-2 leading-relaxed opacity-90">{text}</p>
                </article>
              </Reveal>
            ))}
          </div>
          <Reveal delay={120}>
            <div className={`${glass} mt-5 grid items-center gap-6 md:grid-cols-[1.4fr_1fr]`}>
              <div>
                <span className="inline-flex rounded-full bg-[#FAF8EE] px-3 py-1 text-[12px] font-bold uppercase tracking-[.1em] text-[#12391f]">New</span>
                <h3 className="mt-4 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-tight sm:text-4xl">Never start from a blank page.</h3>
                <p className="mt-3 max-w-xl text-lg leading-relaxed opacity-90">Message Chirp <b>/draft CSC 301</b> and ChirpAgent sends back a first draft as a Word file, written from the assignment’s own questions. Check it, fix it and make it yours before you submit.</p>
              </div>
              <ol className="grid list-none gap-3 p-0 text-[15px] font-bold text-[#17302a]">
                {['Send /draft with the course code', 'Get an editable Word file', 'Check it, finish it, then submit'].map((t, i) => (
                  <li key={t} className="flex items-center gap-3 rounded-2xl bg-white/85 px-4 py-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#7AC943] text-[13px]">{i + 1}</span>{t}</li>
                ))}
              </ol>
            </div>
          </Reveal>
          <Reveal delay={150}>
            <div className={`${glass} mt-5 flex flex-wrap items-center justify-between gap-5`}>
              <div className="max-w-2xl"><b className="font-[family-name:var(--font-display)] text-xl font-extrabold">ChirpAgent keeps it running.</b> <span className="opacity-90">Routine upkeep such as the weekly digest, nudges to admins and deadline watch runs on a schedule you set. Pay as you go.</span></div>
              <Link href="/get-chirp" className="inline-flex min-h-12 items-center rounded-full bg-[#7AC943] px-6 font-[family-name:var(--font-display)] font-bold text-[#12391f] no-underline">Add Chirp to my class</Link>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
