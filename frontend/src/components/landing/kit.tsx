import Link from 'next/link';
import { Logo } from './brand';

/** Shared landing-page styles. Flat colours only: cream ground, one dark ink, forest and fresh green. */
export const display = 'font-[family-name:var(--font-display)]';
export const h2 = `${display} text-[clamp(2.5rem,5.4vw,4.75rem)] font-bold leading-[.98] tracking-[-.045em] [text-wrap:balance]`;
export const serif = 'font-[family-name:var(--font-serif)] font-normal italic tracking-[-.015em]';
export const shell = 'mx-auto w-full max-w-[84rem] px-5 sm:px-8';

const pill = `inline-flex min-h-14 items-center justify-center whitespace-nowrap rounded-full px-7 ${display} text-[17px] font-bold no-underline transition-colors duration-300 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-4`;
const TONES = {
  forest: 'bg-[#1B5E3B] text-[#FAF8EE] hover:bg-[#12291C] focus-visible:outline-[#1B5E3B]',
  fresh: 'bg-[#7AC943] text-[#12291C] hover:bg-[#FAF8EE] focus-visible:outline-[#FAF8EE]',
} as const;

/** The page's one action. */
export function GetChirp({ tone = 'forest', children = 'Get Chirp for my class' }: { tone?: keyof typeof TONES; children?: React.ReactNode }) {
  return <Link href="/get-chirp" className={`${pill} ${TONES[tone]}`}>{children}</Link>;
}

/** One chat message. Wording from Chirp follows what the backend really sends. */
export function Message({ who, bot = false, mine = false, className = '', children }: {
  who?: string; bot?: boolean; mine?: boolean; className?: string; children: React.ReactNode;
}) {
  return (
    <div className={`msg w-fit max-w-full rounded-[1.25rem] px-4 py-3 text-[15px] leading-snug text-[#12291C] ${mine ? 'ml-auto rounded-br-md bg-[#D8EFC4]' : 'rounded-bl-md bg-white'} ${className}`}>
      {who && <div className="mb-1 flex items-center gap-1.5 text-[13px] font-semibold text-[#1B5E3B]">{bot && <Logo size={15} cut="#fff" />}{who}</div>}
      {children}
    </div>
  );
}

/** Marks drawn interface as an example, so nobody takes it for real class data. */
export function ExampleTag({ className = '' }: { className?: string }) {
  return <span className={`rounded-full bg-[#12291C] px-3 py-1 text-[12px] font-semibold text-[#FAF8EE] ${className}`}>Example</span>;
}
