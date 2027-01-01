import Image from 'next/image';
import Link from 'next/link';
import { BOT_NUMBER, SOCIALS } from '@/lib/site';
import { GetChirp, display, h2, serif } from './kit';
import { ScrollStage } from './landing-client';

const LINKS = [['About', '/about'], ['Help centre', '/help'], ['Contact', '/contact'], ['Blog', '/blog'], ['Careers', '/careers'], ['Privacy', '/privacy'], ['Terms', '/terms'], ['Security', '/security']] as const;
const link = 'inline-flex min-h-11 items-center text-[#FAF8EE] no-underline hover:underline';

/** The last card: the action once more, the site links, and the name as large as it goes. */
export function Closing() {
  return (
    <footer className="px-3 pb-3 sm:px-4 sm:pb-4">
      <ScrollStage className="closing overflow-hidden rounded-[2rem] bg-[#12291C] text-[#FAF8EE] sm:rounded-[2.5rem]" from={0.9} to={-0.5}>
        <div className="mx-auto grid max-w-[84rem] items-center gap-10 p-6 sm:p-12 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-20">
          <div className="pt-6 lg:pt-0">
            <h2 className={h2}>Be the class that <em className={`${serif} text-[#7AC943]`}>remembers</em>.</h2>
            <p className="mt-6 max-w-[28rem] text-[18px] leading-relaxed text-[#FAF8EE]/80">One course rep sets it up. It takes a short form and one message in your group.</p>
            <div className="mt-9"><GetChirp tone="fresh" /></div>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem]">
            <Image src="/landing/students-studying.jpg" alt="Three students studying together on the grass with a laptop and notebooks" fill sizes="(min-width:1024px) 42vw, 90vw" className="object-cover" />
          </div>
        </div>
        <div className="mx-auto flex max-w-[84rem] flex-wrap items-center justify-between gap-x-10 gap-y-4 px-6 text-[16px] sm:px-12">
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6">{LINKS.map(([label, href]) => <Link key={href} href={href} className={link}>{label}</Link>)}</nav>
          <div className="flex flex-wrap items-center gap-x-6">
            {BOT_NUMBER && <a href={`https://wa.me/${BOT_NUMBER}`} rel="noopener noreferrer" className={link}>WhatsApp</a>}
            {SOCIALS.map((x) => <a key={x.name} href={x.url} rel="noopener noreferrer me" className={link}>{x.name}</a>)}
            <span className="text-[#FAF8EE]/70">© {new Date().getFullYear()} Chirp, Lagos</span>
          </div>
        </div>
        <div aria-hidden className="wordmark mt-10 h-[25vw] select-none overflow-hidden text-center">
          <div className={`${display} text-[38vw] font-bold leading-[.72] tracking-[-.065em] text-[#1B5E3B]`}>chirp</div>
        </div>
      </ScrollStage>
    </footer>
  );
}
