import Image from 'next/image';
import Link from 'next/link';
import { BOT_NUMBER, SOCIALS } from '@/lib/site';
import { Logo, Mascot } from './brand';

const COLS = [
  ['Product', [['Who it’s for', '#who'], ['How it works', '#how'], ['ChirpAgent', '#agent'], ['Features', '#features'], ['Pricing', '#pricing'], ['FAQ', '#faq']]],
  ['Company', [['About', '/about'], ['Careers', '/careers'], ['Blog', '/blog'], ['Contact', '/contact']]],
  ['Support', [['Help centre', '/help'], ['Privacy', '/privacy'], ['Terms', '/terms'], ['Security', '/security']]],
] as const;

export function Closing() {
  return (
    <section className="mx-4 mb-4 overflow-hidden rounded-[2.5rem] bg-[#1B5E3B] text-[#FAF8EE]">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-16 sm:px-14 sm:py-24 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <Mascot width={120} className="floating" />
          <h2 className="mt-6 font-[family-name:var(--font-display)] text-[clamp(3rem,7vw,6.5rem)] font-black leading-[.9] tracking-[-.045em]">Your class deserves a good <em className="font-[family-name:var(--font-serif)] font-normal italic text-[#7AC943]">chirp</em>.</h2>
          <Link href="/get-chirp" className="mt-10 inline-flex min-h-14 items-center rounded-full bg-[#7AC943] px-8 font-[family-name:var(--font-display)] text-[17px] font-black text-[#12391f] no-underline">Get Chirp for my class</Link>
        </div>
        <Image src="/landing/students-studying.jpg" alt="Three students studying together on the grass with a laptop and notebooks" width={1600} height={1067} sizes="(min-width:1024px) 40vw, 90vw" className="aspect-[4/3] w-full rounded-[2rem] object-cover" />
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto max-w-6xl px-5 pt-20">
      <div className="grid gap-10 md:grid-cols-[1.6fr_repeat(3,1fr)]">
        <div>
          <a href="/" className="flex items-center gap-2 text-[#1B5E3B] no-underline"><Logo size={36} /><b className="font-[family-name:var(--font-display)] text-3xl font-black">Chirp</b></a>
          <p className="mt-4 max-w-xs leading-relaxed opacity-80">The WhatsApp assistant that keeps a class on top of its assignments. Built in Lagos.</p>
        </div>
        {COLS.map(([title, links]) => (
          <nav key={title} aria-label={title}>
            <div className="text-xs font-bold uppercase tracking-[.14em] opacity-60">{title}</div>
            <ul className="mt-4 grid list-none gap-3 p-0 font-medium">
              {links.map(([label, href]) => <li key={label}>{href.startsWith('#') ? <a href={href} className="no-underline">{label}</a> : <Link href={href} className="no-underline">{label}</Link>}</li>)}
            </ul>
          </nav>
        ))}
      </div>
      <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t border-[#1B5E3B]/15 pt-6 text-sm">
        <span className="opacity-75">© 2026 Chirp. Lagos, Nigeria.</span>
        <span className="flex gap-5 font-semibold">
          {BOT_NUMBER && <a href={`https://wa.me/${BOT_NUMBER}`} rel="noopener noreferrer">WhatsApp</a>}
          {SOCIALS.map((x) => <a key={x.name} href={x.url} rel="noopener noreferrer me">{x.name}</a>)}
        </span>
      </div>
      <div className="mt-8 h-[clamp(6rem,21vw,19rem)] overflow-hidden" aria-hidden="true">
        <div className="select-none text-center font-[family-name:var(--font-display)] text-[clamp(9rem,30vw,27rem)] font-black leading-[.8] tracking-[-.06em] text-[#E8F5E1]">chirp</div>
      </div>
    </footer>
  );
}
