import Image from 'next/image';
import Link from 'next/link';
import { Logo } from './brand';
import { WideStage } from './landing-client';

const NAV = [['How it works', '#how'], ['What it covers', '#covers'], ['Pricing', '#pricing'], ['Questions', '#faq']] as const;
const btn = 'inline-flex min-h-14 items-center justify-center rounded-full px-8 font-[family-name:var(--font-display)] text-[17px] font-black no-underline transition-transform hover:-translate-y-0.5';

export function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4">
      <div className="mx-auto flex max-w-5xl items-center justify-between rounded-full bg-white/95 py-2.5 pl-5 pr-2.5 shadow-[0_12px_32px_-16px_rgba(27,94,59,.5)]">
        <a href="/" className="flex items-center gap-2 text-[#1B5E3B] no-underline" aria-label="Chirp home">
          <Logo cut="#fff" /><span className="font-[family-name:var(--font-display)] text-2xl font-black tracking-tight">Chirp</span>
        </a>
        <nav aria-label="Main" className="hidden gap-8 text-[15px] font-semibold md:flex">
          {NAV.map(([label, href]) => <a key={href} href={href} className="text-[#1B5E3B] no-underline opacity-80 hover:opacity-100">{label}</a>)}
        </nav>
        <Link href="/get-chirp" className="inline-flex min-h-11 items-center rounded-full bg-[#1B5E3B] px-5 text-[15px] font-bold text-[#FAF8EE] no-underline">Get Chirp</Link>
      </div>
    </header>
  );
}

/** A small WhatsApp-style message, used in the example drawings. */
export function Bubble({ who, children, mine = false }: { who: string; children: React.ReactNode; mine?: boolean }) {
  return (
    <div className={`max-w-[17rem] rounded-2xl px-4 py-3 text-[14px] leading-snug shadow-sm ${mine ? 'bg-[#DCF8C6]' : 'bg-white'} text-[#17302a]`}>
      <div className="mb-0.5 text-[12px] font-bold text-[#1B5E3B]">{who}</div>{children}
    </div>
  );
}

export function Hero() {
  return (
    <section className="px-4 pt-36 text-center sm:pt-44">
      <div className="mx-auto max-w-5xl">
        <p className="rise inline-flex items-center gap-2 rounded-full bg-[#E8F5E1] px-4 py-2 text-[13px] font-bold"><span className="size-2 rounded-full bg-[#7AC943]" />For class WhatsApp groups</p>
        <h1 className="rise mt-7 font-[family-name:var(--font-display)] text-[clamp(3.2rem,9vw,8rem)] font-black leading-[.9] tracking-[-.045em]" style={{ animationDelay: '.1s' }}>
          Never miss an <em className="font-[family-name:var(--font-serif)] font-normal italic tracking-[-.02em] text-[#2f8a57]">assignment</em> again.
        </h1>
        <p className="rise mx-auto mt-7 max-w-xl text-xl leading-relaxed opacity-80" style={{ animationDelay: '.2s' }}>
          Chirp reads your class group, spots every assignment, checks it with a course rep, then tells the whole class once and reminds them before it is due.
        </p>
        <div className="rise mt-9 flex flex-wrap justify-center gap-3" style={{ animationDelay: '.3s' }}>
          <Link href="/get-chirp" className={`${btn} bg-[#1B5E3B] text-[#FAF8EE]`}>Get Chirp for my class</Link>
          <a href="#how" className={`${btn} bg-white text-[#1B5E3B] shadow-[inset_0_0_0_2px_rgba(27,94,59,.18)]`}>See how it works</a>
        </div>
      </div>

      <div className="mt-16">
        <WideStage>
          <div className="relative mx-auto h-[36rem] max-w-[88rem] overflow-hidden bg-[#1B5E3B] text-left sm:h-[46rem]">
            <Image src="/landing/students-hero.jpg" alt="Three smiling university students holding notebooks and bags in a bright room" fill priority sizes="100vw" className="object-cover object-[50%_25%]" />
            <span className="absolute left-5 top-5 rounded-full bg-[#1B5E3B] px-3 py-1 text-[11px] font-bold uppercase tracking-[.14em] text-[#FAF8EE] sm:left-10 sm:top-8">Example messages</span>
            <div className="absolute inset-x-4 bottom-4 grid gap-3 sm:inset-x-10 sm:bottom-10 lg:grid-cols-[1fr_auto]">
              <div className="grid content-end gap-3 lg:order-1">
                <div className="hidden sm:block"><Bubble who="Ade · Course rep">Data Structures assignment is due Friday, 6 Dec. Questions 1 to 4, submit on the portal.</Bubble></div>
                <div className="hidden w-fit rounded-3xl bg-[#7AC943] p-5 text-[#12391f] sm:block">
                  <div className="font-[family-name:var(--font-display)] text-lg font-black">New assignment published</div>
                  <div className="text-[14px]">Reminder set for 24 hours before it is due.</div>
                </div>
              </div>
              <div className="w-full rounded-3xl bg-white p-5 text-[#17302a] shadow-[0_24px_50px_-24px_rgba(0,0,0,.5)] lg:order-2 lg:w-80">
                <div className="text-[12px] font-bold uppercase tracking-[.12em] text-[#1B5E3B]/60">Waiting for review</div>
                <div className="mt-2 font-[family-name:var(--font-display)] text-xl font-black">CSC 301 · Data Structures</div>
                <div className="mt-1 text-[14px] opacity-75">Due Fri, 6 Dec, 11:59 pm (WAT)</div>
                <div className="mt-4 flex gap-2 text-[14px] font-bold"><span className="rounded-full bg-[#1B5E3B] px-4 py-2 text-[#FAF8EE]">yes</span><span className="rounded-full bg-[#E8F5E1] px-4 py-2">edit</span><span className="rounded-full bg-[#E8F5E1] px-4 py-2">no</span></div>
              </div>
            </div>
          </div>
        </WideStage>
      </div>
    </section>
  );
}
