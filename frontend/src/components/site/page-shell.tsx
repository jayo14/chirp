import Link from 'next/link';
import { BrandMark } from '@/components/brand-mark';
import type { ReactNode } from 'react';
import s from './site.module.css';

const LINKS = [['About', '/about'], ['Help centre', '/help'], ['Contact', '/contact'], ['Privacy', '/privacy'], ['Terms', '/terms'], ['Security', '/security']] as const;

export function PageShell({ eyebrow, title, lede, children }: { eyebrow: string; title: string; lede?: string; children: ReactNode }) {
  return (
    <div className={s.pg}>
      <header className={s.bar}>
        <a href="/" className={s.brand} aria-label="Chirp home">
          <BrandMark eye="#fff" />
          chirp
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
