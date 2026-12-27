'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Logo } from './brand';

// Same order as the sections on the page.
const NAV = [['who', 'Who it’s for'], ['how', 'How it works'], ['agent', 'ChirpAgent'], ['features', 'Features'], ['pricing', 'Pricing'], ['faq', 'FAQ']] as const;

export function Nav() {
  const [active, setActive] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // The active link is the last section whose top has passed the middle of the screen.
    const onScroll = () => {
      let current = '';
      for (const [id] of NAV) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < window.innerHeight / 2) current = id;
      }
      setActive(current);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('keydown', onKey); };
  }, []);

  const link = (id: string, label: string) => (
    <a key={id} href={`#${id}`} onClick={() => setOpen(false)} aria-current={active === id ? 'location' : undefined}
      className={`rounded-full px-3 py-2 no-underline transition-colors ${active === id ? 'bg-[#1B5E3B] text-[#FAF8EE]' : 'text-[#1B5E3B] hover:bg-[#1B5E3B]/10'}`}>{label}</a>
  );

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-4 sm:pt-4">
      <div className="mx-auto max-w-6xl rounded-[2rem] bg-white/80 shadow-[0_12px_32px_-16px_rgba(27,94,59,.5)] ring-1 ring-white/70 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2 py-2 pl-4 pr-2 sm:pl-5">
          <a href="/" className="flex items-center gap-2 text-[#1B5E3B] no-underline" aria-label="Chirp home">
            <Logo cut="#fff" /><span className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight">chirp</span>
          </a>
          <nav aria-label="On this page" className="hidden gap-1 text-[14px] font-semibold lg:flex">{NAV.map(([id, label]) => link(id, label))}</nav>
          <div className="flex items-center gap-1">
            <Link href="/login" className="hidden min-h-11 items-center rounded-full px-3 text-[14px] font-semibold text-[#1B5E3B] no-underline sm:inline-flex">Log in</Link>
            <Link href="/get-chirp" className="inline-flex min-h-11 items-center rounded-full bg-[#1B5E3B] px-4 text-[14px] font-bold text-[#FAF8EE] no-underline sm:px-5">Add Chirp</Link>
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="nav-menu" aria-label={open ? 'Close menu' : 'Open menu'} className="grid size-11 place-items-center rounded-full text-[#1B5E3B] lg:hidden">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 8h16M4 16h16'} /></svg>
            </button>
          </div>
        </div>
        {open && (
          <nav id="nav-menu" aria-label="On this page" className="grid gap-1 border-t border-[#1B5E3B]/10 p-3 text-[16px] font-semibold lg:hidden">
            {NAV.map(([id, label]) => link(id, label))}
            <Link href="/login" className="rounded-full px-3 py-2 text-[#1B5E3B] no-underline sm:hidden">Log in</Link>
          </nav>
        )}
      </div>
    </header>
  );
}
