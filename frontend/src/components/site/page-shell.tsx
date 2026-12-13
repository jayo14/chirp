import Link from 'next/link';
import type { ReactNode } from 'react';
import s from './site.module.css';

const LINKS = [['About', '/about'], ['Help centre', '/help'], ['Contact', '/contact'], ['Privacy', '/privacy'], ['Terms', '/terms'], ['Security', '/security']] as const;

export function PageShell({ eyebrow, title, lede, children }: { eyebrow: string; title: string; lede?: string; children: ReactNode }) {
  return (
    <div className={s.pg}>
      <header className={s.bar}>
        <a href="/" className={s.brand} aria-label="Chirp home">
          <svg width="34" height="34" viewBox="0 0 100 100" aria-hidden="true"><path d="M46 8C24 8 8 25 8 45c0 11 5 20 12 27l-6 18 22-9c4 1 7 1 10 1 22 0 38-17 38-37S68 8 46 8z" fill="currentColor" /><path d="M62 36a17 17 0 1 0 0 28" fill="none" stroke="#fff" strokeWidth="13" strokeLinecap="round" /></svg>
          Chirp
        </a>
        <nav className={s.nav} aria-label="Main navigation"><Link href="/about">About</Link><Link href="/help">Help</Link><Link href="/contact">Contact</Link></nav>
        <Link className={s.btn} href="/get-chirp">Get Chirp for my class</Link>
      </header>
      <section className={s.hero}>
        <div className={s.w}>
          <div className={s.lab}>{eyebrow}</div>
          <h1 className={s.h1}>{title}</h1>
          {lede && <p className={s.lede}>{lede}</p>}
        </div>
      </section>
      <main className={s.body}>{children}</main>
      <footer className={s.ft}>
        <span>© {new Date().getFullYear()} Chirp. Lagos, Nigeria.</span>
        <nav aria-label="Footer">{LINKS.map(([name, href]) => <Link key={href} href={href}>{name}</Link>)}</nav>
      </footer>
    </div>
  );
}

export { s as shell };
