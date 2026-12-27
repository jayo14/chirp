import Link from 'next/link';
import { Reveal } from './landing-client';

const tick = <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-[#7AC943]" />;

/** No plan tiers exist: the trial is free, ChirpAgent is paid from a wallet. Nothing here quotes a price. */
export function Pricing() {
  return (
    <section id="pricing" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24">
      <Reveal>
        <div className="mb-3 text-[13px] font-bold uppercase tracking-[.14em] opacity-60">05 — Pricing</div>
        <h2 className="max-w-3xl font-[family-name:var(--font-display)] text-[clamp(2.4rem,6vw,4.8rem)] font-black leading-[.95] tracking-[-.04em]">No plans to <em className="font-[family-name:var(--font-serif)] font-normal italic text-[#2f8a57]">compare</em>.</h2>
        <p className="mt-5 max-w-xl text-lg leading-relaxed opacity-80">Start with the free trial. Add ChirpAgent only if you want it, and pay for what you use.</p>
      </Reveal>
      <div className="mt-12 grid gap-5 md:grid-cols-2">
        <Reveal>
          <article className="h-full rounded-[2rem] bg-white p-8 shadow-[0_0_0_1px_rgba(27,94,59,.1)] sm:p-10">
            <div className="text-xs font-bold uppercase tracking-[.14em] opacity-60">Chirp</div>
            <h3 className="mt-3 font-[family-name:var(--font-display)] text-4xl font-black tracking-tight sm:text-5xl">Free for 14 days</h3>
            <p className="mt-2 opacity-75">No card needed.</p>
            <ul className="mt-8 grid list-none gap-3 p-0">
              {['Assignment capture from your class group', 'Admin review before anything is published', '24 hour reminders and the Sunday digest', 'Ask Chirp what is due'].map((t) => <li key={t} className="flex gap-3">{tick}{t}</li>)}
            </ul>
            <Link href="/get-chirp" className="mt-10 inline-flex min-h-14 items-center rounded-full bg-[#1B5E3B] px-8 font-[family-name:var(--font-display)] text-[17px] font-black text-[#FAF8EE] no-underline">Start the free trial</Link>
          </article>
        </Reveal>
        <Reveal delay={120}>
          <article className="h-full rounded-[2rem] bg-[#1B5E3B] p-8 text-[#FAF8EE] sm:p-10">
            <div className="text-xs font-bold uppercase tracking-[.14em] opacity-70">ChirpAgent</div>
            <h3 className="mt-3 font-[family-name:var(--font-display)] text-4xl font-black tracking-tight sm:text-5xl">Pay as you go</h3>
            <p className="mt-2 opacity-85">No plan, no commitment.</p>
            <ul className="mt-8 grid list-none gap-3 p-0">
              {['Fund your wallet, no subscription', 'Each draft priced by its size and how close the deadline is', 'See the price before you pay', 'Check your balance any time with /wallet'].map((t) => <li key={t} className="flex gap-3">{tick}{t}</li>)}
            </ul>
          </article>
        </Reveal>
      </div>
    </section>
  );
}
