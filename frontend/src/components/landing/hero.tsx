import Link from 'next/link';
import { Logo } from './brand';
import { WideStage } from './landing-client';

const NAV = [['How it works', '#how'], ['Features', '#features'], ['Pricing', '#pricing'], ['FAQ', '#faq']] as const;
const btn = 'inline-flex min-h-14 items-center justify-center rounded-full px-8 font-[family-name:var(--font-display)] text-[17px] font-bold no-underline transition-transform hover:-translate-y-0.5';

export function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4">
      <div className="mx-auto flex max-w-5xl items-center justify-between rounded-full bg-white/55 py-2.5 pl-5 pr-2.5 shadow-[0_12px_32px_-16px_rgba(27,94,59,.5)] ring-1 ring-white/70 backdrop-blur-xl">
        <a href="/" className="flex items-center gap-2 text-[#1B5E3B] no-underline" aria-label="Chirp home">
          <Logo cut="#fff" /><span className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight">Chirp</span>
        </a>
        <nav aria-label="Main" className="hidden gap-7 text-[15px] font-semibold lg:flex">
          {NAV.map(([label, href]) => <a key={href} href={href} className="text-[#1B5E3B] no-underline opacity-80 hover:opacity-100">{label}</a>)}
        </nav>
        <div className="flex items-center gap-1">
          <Link href="/login" className="hidden min-h-11 items-center rounded-full px-4 text-[15px] font-semibold text-[#1B5E3B] no-underline sm:inline-flex">Log in</Link>
          <Link href="/get-chirp" className="inline-flex min-h-11 items-center rounded-full bg-[#1B5E3B] px-5 text-[15px] font-bold text-[#FAF8EE] no-underline">Add Chirp</Link>
        </div>
      </div>
    </header>
  );
}

/** A WhatsApp-style message used in the example drawings. */
export function Bubble({ who, children, mine = false, bot = false }: { who: string; children: React.ReactNode; mine?: boolean; bot?: boolean }) {
  return (
    <div className={`max-w-[17rem] rounded-2xl px-4 py-3 text-[14px] leading-snug shadow-sm ${mine ? 'bg-[#DCF8C6]' : 'bg-white'} text-[#17302a]`}>
      <div className={`mb-0.5 flex items-center gap-1.5 text-[12px] font-bold ${bot ? 'text-[#1B5E3B]' : 'text-[#3f6b53]'}`}>{bot && <Logo size={14} cut="#fff" />}{who}</div>{children}
    </div>
  );
}

function Label({ n, children }: { n: string; children: React.ReactNode }) {
  return <div className="mb-4 flex items-center gap-3 text-[13px] font-bold uppercase tracking-[.14em] text-[#FAF8EE]"><span className="grid size-7 place-items-center rounded-full bg-[#7AC943] text-[13px] text-[#12391f]">{n}</span>{children}</div>;
}

function Phone() {
  return (
    <div className="mx-auto w-full max-w-[19rem] rounded-[2.4rem] bg-white/20 p-2.5 ring-1 ring-white/40 backdrop-blur-xl shadow-[0_30px_60px_-30px_rgba(0,0,0,.6)]">
      <div className="overflow-hidden rounded-[1.9rem] bg-[#E8F5E1]/90 backdrop-blur-xl">
        <div className="flex items-center gap-3 bg-[#1B5E3B] px-4 py-3 text-[#FAF8EE]">
          <span className="grid size-9 place-items-center rounded-full bg-[#FAF8EE]"><Logo size={22} cut="#FAF8EE" /></span>
          <div><div className="text-[14px] font-bold">CSC 300L class group</div><div className="text-[12px] opacity-80">WhatsApp</div></div>
        </div>
        <div className="grid min-h-[22rem] content-start gap-3 p-3">
          <Bubble who="Ade · Course rep">Data Structures assignment is due Friday, 6 Dec. Questions 1 to 4, submit on the portal.</Bubble>
          <div className="ml-auto"><Bubble who="Chirp" bot>
            <b>New assignment</b><br />CSC 301 · Data Structures<br />Due Fri, 6 Dec, 11:59 pm
          </Bubble></div>
          <div className="ml-auto"><Bubble who="Chirp" bot>Reminder: CSC 301 is due tomorrow at 11:59 pm.</Bubble></div>
        </div>
      </div>
    </div>
  );
}

function Dashboard() {
  const row = 'flex items-center justify-between gap-3 rounded-2xl bg-[#F4F8F2] px-4 py-3 text-[14px]';
  return (
    <div className="w-full overflow-hidden rounded-3xl bg-white/80 text-[#17302a] shadow-[0_30px_60px_-30px_rgba(0,0,0,.6)] ring-1 ring-white/60 backdrop-blur-2xl">
      <div className="flex items-center gap-2 border-b border-[#1B5E3B]/10 px-4 py-3"><i className="size-2.5 rounded-full bg-[#1B5E3B]/25" /><i className="size-2.5 rounded-full bg-[#1B5E3B]/25" /><i className="size-2.5 rounded-full bg-[#1B5E3B]/25" /><span className="ml-3 text-[12px] font-semibold opacity-60">Chirp dashboard · Review queue</span></div>
      <div className="grid gap-3 p-5">
        <div className="rounded-2xl bg-[#E8F5E1] p-4 shadow-[inset_0_0_0_2px_#7AC943]">
          <div className="text-[11px] font-bold uppercase tracking-[.12em] text-[#1B5E3B]/70">Waiting for your review</div>
          <div className="mt-1 font-[family-name:var(--font-display)] text-xl font-extrabold">CSC 301 · Data Structures</div>
          <div className="mt-0.5 text-[14px] opacity-75">Due Fri, 6 Dec, 11:59 pm (WAT) · Questions 1 to 4</div>
          <div className="mt-3 flex gap-2 text-[14px] font-bold"><span className="rounded-full bg-[#1B5E3B] px-5 py-2 text-[#FAF8EE]">Approve and publish</span><span className="rounded-full bg-white px-4 py-2">Edit</span><span className="rounded-full bg-white px-4 py-2">Reject</span></div>
        </div>
        <div className={row}><span><b>ICT 305</b> · Practical report</span><span className="rounded-full bg-[#1B5E3B]/10 px-3 py-1 text-[12px] font-bold">Published · Thu</span></div>
        <div className={row}><span><b>CSC 311</b> · Project proposal</span><span className="rounded-full bg-[#1B5E3B]/10 px-3 py-1 text-[12px] font-bold">Published · Fri</span></div>
      </div>
    </div>
  );
}

export function Hero() {
  return (
    <section className="px-4 pt-32 text-center sm:pt-40">
      <div className="mx-auto max-w-5xl">
        <p className="rise inline-flex items-center gap-2 rounded-full bg-[#E8F5E1] px-4 py-2 text-[13px] font-bold"><span className="size-2 rounded-full bg-[#7AC943]" />WhatsApp bot for classes · Free for 14 days</p>
        <h1 className="rise mt-7 font-[family-name:var(--font-display)] text-[clamp(2.6rem,5.8vw,5.2rem)] font-extrabold leading-[.97] tracking-[-.04em] [text-wrap:balance]" style={{ animationDelay: '.1s' }}>
          Your class group chat, turned into a <em className="font-[family-name:var(--font-serif)] font-normal italic tracking-[-.01em] text-[#2f8a57]">deadline tracker</em>.
        </h1>
        <p className="rise mx-auto mt-7 max-w-2xl text-xl leading-relaxed opacity-80" style={{ animationDelay: '.2s' }}>
          Chirp watches your class WhatsApp group for assignments. A course rep approves each one, then Chirp tells the whole class once and reminds them 24 hours before it is due.
        </p>
        <div className="rise mt-9 flex flex-wrap justify-center gap-3" style={{ animationDelay: '.3s' }}>
          <Link href="/get-chirp" className={`${btn} bg-[#1B5E3B] text-[#FAF8EE]`}>Add Chirp to my class</Link>
          <a href="#how" className={`${btn} bg-white text-[#1B5E3B] shadow-[inset_0_0_0_2px_rgba(27,94,59,.18)]`}>See how it works</a>
        </div>
        <p className="rise mt-5 text-[14px] opacity-70" style={{ animationDelay: '.4s' }}>No card needed. Students install nothing: it all happens in the WhatsApp group you already use.</p>
      </div>

      <div className="mt-14">
        <WideStage>
          <div className="relative mx-auto max-w-[88rem] overflow-hidden bg-[#1B5E3B] px-5 pb-12 pt-10 text-left sm:px-12 sm:pt-14">
            <i aria-hidden className="absolute -left-16 top-24 size-64 rounded-full bg-[#7AC943]" /><i aria-hidden className="absolute -right-10 bottom-8 size-72 rounded-full bg-[#2f8a57]" /><i aria-hidden className="absolute bottom-0 left-1/3 size-40 rounded-full bg-[#E8F5E1]" />
            <span className="absolute right-5 top-4 rounded-full bg-[#FAF8EE]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[.14em] text-[#FAF8EE] sm:right-12 sm:top-6">Illustrative example</span>
            <div className="relative mx-auto grid max-w-5xl gap-10 lg:grid-cols-[19rem_1fr] lg:items-start">
              <div><Label n="1">What your class sees</Label><Phone /></div>
              <div><Label n="2">What your class rep sees</Label><Dashboard /></div>
            </div>
          </div>
        </WideStage>
      </div>
    </section>
  );
}
