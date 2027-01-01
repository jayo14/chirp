import { Check } from 'lucide-react';
import { GetChirp, display, h2, serif, shell } from './kit';

const big = `${display} text-[clamp(2.4rem,4.6vw,4rem)] font-bold leading-[.98] tracking-[-.045em]`;

function List({ items, tick }: { items: string[]; tick: string }) {
  return <ul className="m-0 mt-8 grid list-none gap-3.5 p-0 text-[17px]">{items.map((t) => <li key={t} className="flex gap-3"><Check aria-hidden className={`mt-0.5 size-5 shrink-0 ${tick}`} strokeWidth={3} />{t}</li>)}</ul>;
}

/** No plan tiers exist. The trial is free, and drafts and prints are paid from a wallet. Nothing here quotes a price. */
export function Pricing() {
  return (
    <section id="pricing" className={`${shell} scroll-mt-24 py-24`}>
      <h2 className={`${h2} max-w-[48rem]`}>Two weeks free, for the <em className={`${serif} text-[#1B5E3B]`}>whole class</em>.</h2>
      <div className="mt-12 grid gap-5 lg:grid-cols-[1.45fr_1fr]">
        <article className="flex flex-col rounded-[2rem] bg-[#1B5E3B] p-7 text-[#FAF8EE] sm:p-12">
          <div className="text-[17px] font-semibold text-[#FAF8EE]/85">Chirp for your class</div>
          <h3 className={`mt-3 ${big}`}>Free for 14 days</h3>
          <p className="mt-4 max-w-[32rem] text-[18px] leading-relaxed text-[#FAF8EE]/85">No card needed. If your class wants to keep it, we arrange payment with you by bank transfer.</p>
          <List tick="text-[#7AC943]" items={['Finds assignments in your class group', 'Your rep approves before anything is posted', 'Deadline reminders and a Sunday round-up', 'Original files kept and posted with the details']} />
          <div className="mt-10"><GetChirp tone="fresh" /></div>
        </article>
        <article className="rounded-[2rem] bg-white p-7 sm:p-10">
          <div className="text-[17px] font-semibold text-[#12291C]/75">Drafts and printing</div>
          <h3 className={`mt-3 ${display} text-[clamp(2rem,3vw,2.75rem)] font-bold leading-none tracking-[-.04em]`}>Pay as you go</h3>
          <p className="mt-4 text-[18px] leading-relaxed text-[#12291C]/80">Optional extras for individual students, paid from a wallet.</p>
          <List tick="text-[#1B5E3B]" items={['No subscription', 'The price is shown before you pay', 'Check your balance with /wallet']} />
        </article>
      </div>
    </section>
  );
}
