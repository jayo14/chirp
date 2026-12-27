import Image from 'next/image';
import Link from 'next/link';
import { Reveal } from './landing-client';

const tick = <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-[#7AC943]" />;
const h2 = 'font-[family-name:var(--font-display)] text-[clamp(2.4rem,5.6vw,4.6rem)] font-extrabold leading-[.95] tracking-[-.04em]';

/** States plainly who sets Chirp up and who benefits, so the purpose is never in doubt. */
export function Audiences() {
  return (
    <section id="who" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-28">
      <Reveal>
        <div className="mb-3 text-[13px] font-bold uppercase tracking-[.14em] opacity-60">01 — Who it is for</div>
        <h2 className={`${h2} max-w-3xl`}>One person sets it up. The whole class <em className="font-[family-name:var(--font-serif)] font-normal italic text-[#2f8a57]">benefits</em>.</h2>
      </Reveal>
      <div className="mt-12 grid gap-5 lg:grid-cols-2">
        <Reveal>
          <article className="flex h-full flex-col rounded-[2rem] bg-[#1B5E3B] p-8 text-[#FAF8EE] sm:p-10">
            <div className="text-xs font-bold uppercase tracking-[.14em] opacity-75">Course reps and class admins</div>
            <h3 className="mt-3 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-tight sm:text-4xl">Stop retyping deadlines.</h3>
            <p className="mt-3 max-w-md text-lg leading-relaxed opacity-85">You add Chirp to the class group. From then on it finds the assignments and you only approve them.</p>
            <ul className="mt-6 grid list-none gap-3 p-0">
              {['Approve, edit or reject from WhatsApp or the dashboard', 'Nothing reaches the class until you say yes', 'Reminders and the weekly digest go out on their own', 'Original files kept, ready to download or print'].map((t) => <li key={t} className="flex gap-3">{tick}{t}</li>)}
            </ul>
            <div className="h-9" />
            <Link href="/get-chirp" className="mt-auto inline-flex min-h-14 w-fit items-center rounded-full bg-[#7AC943] px-8 font-[family-name:var(--font-display)] text-[17px] font-bold text-[#12391f] no-underline">Add Chirp to my class</Link>
          </article>
        </Reveal>
        <Reveal delay={120}>
          <article className="flex h-full flex-col overflow-hidden rounded-[2rem] bg-white shadow-[0_0_0_1px_rgba(27,94,59,.1)]">
            <Image src="/landing/students-hero.jpg" alt="Three smiling university students holding notebooks and bags in a bright room" width={1600} height={1067} sizes="(min-width:1024px) 45vw, 95vw" className="aspect-[16/8] w-full object-cover object-[50%_30%]" />
            <div className="p-8 sm:p-10">
              <div className="text-xs font-bold uppercase tracking-[.14em] opacity-60">Students</div>
              <h3 className="mt-3 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-tight sm:text-4xl">Know what is due.</h3>
              <p className="mt-3 max-w-md text-lg leading-relaxed opacity-80">Nothing to install and no account to make. Chirp posts in the group you are already in.</p>
              <ul className="mt-6 grid list-none gap-3 p-0">
                {['One clear summary for each assignment', 'A reminder 24 hours before the deadline', 'A Sunday digest of what is still open', 'Message Chirp to ask what is due'].map((t) => <li key={t} className="flex gap-3">{tick}{t}</li>)}
              </ul>
            </div>
          </article>
        </Reveal>
      </div>
    </section>
  );
}
