'use client';

import { useEffect, useRef, useState } from 'react';

/** Slides its content in when reached. Anything already on screen at load stays put. */
export function Reveal({ children, delay = 0, className = '' }: { children: React.ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || el.getBoundingClientRect().top < window.innerHeight) return;
    el.classList.add('reveal-hidden');
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      el.classList.remove('reveal-hidden');
      io.disconnect();
    }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

/** Writes scroll progress (0 to 1) into --p on the element, without re-rendering. */
export function useScrollProgress<T extends HTMLElement>(from = 0.9, to = 0.3) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.style.setProperty('--p', '1'); return; }
    let frame = 0;
    const update = () => {
      frame = 0;
      const h = window.innerHeight;
      const t = (h * from - el.getBoundingClientRect().top) / (h * (from - to));
      el.style.setProperty('--p', String(Math.min(1, Math.max(0, t))));
    };
    const schedule = () => { frame ||= requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); };
  }, [from, to]);
  return ref;
}

/** The hero panel starts inset and widens to the screen edges as you scroll. */
export function WideStage({ children }: { children: React.ReactNode }) {
  const ref = useScrollProgress<HTMLDivElement>(1, 0.35);
  return (
    <div ref={ref} className="wide-stage" style={{ ['--p' as string]: 0 }}>
      {children}
    </div>
  );
}

/** One large sentence whose words darken as you read down the page. */
export function ScrollWords({ text }: { text: string }) {
  const ref = useScrollProgress<HTMLParagraphElement>(0.85, 0.25);
  const words = text.split(' ');
  return (
    <p ref={ref} className="scroll-words font-[family-name:var(--font-display)] text-[clamp(2rem,5.2vw,4.5rem)] font-black leading-[1.05] tracking-[-.035em]" style={{ ['--p' as string]: 0 }}>
      {words.map((w, i) => (
        <span key={i} style={{ ['--i' as string]: i / words.length, ['--n' as string]: 1 / words.length }}>{w} </span>
      ))}
    </p>
  );
}

export interface Step { title: string; text: string; visual: React.ReactNode; tone: string }

/** Numbered steps scroll on the right while a panel on the left changes to match. */
export function StickySteps({ steps }: { steps: Step[] }) {
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
    }, { rootMargin: '-49% 0px -49% 0px' });
    items.current.forEach((i) => i && io.observe(i));
    return () => io.disconnect();
  }, []);
  const panel = 'flex aspect-square w-full items-center justify-center rounded-[2rem] p-6 sm:p-10';
  return (
    <div className="grid gap-12 lg:grid-cols-2">
      <div className="hidden lg:block">
        <div className="sticky top-[max(6rem,calc(50vh-17rem))]">
          <div className={`relative ${panel} ${steps[active].tone} transition-colors duration-700`}>
            {steps.map((s, i) => (
              <div key={s.title} aria-hidden={active !== i} className={`absolute inset-8 flex items-center justify-center transition-all duration-500 ${active === i ? 'opacity-100' : 'pointer-events-none translate-y-8 scale-95 opacity-0'}`}>{s.visual}</div>
            ))}
          </div>
        </div>
      </div>
      <ol>
        {steps.map((s, i) => (
          <li key={s.title} data-step={i} ref={(el) => { items.current[i] = el; }} className="flex flex-col justify-center py-10 lg:min-h-[75vh] lg:py-0">
            <div className={`${panel} ${s.tone} mb-6 lg:hidden`}>{s.visual}</div>
            <div className={`transition-opacity duration-500 ${active === i ? '' : 'lg:opacity-30'}`}>
              <span className="font-serif text-6xl italic">{i + 1}</span>
              <h3 className="mt-3 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-tight sm:text-4xl">{s.title}</h3>
              <p className="mt-3 max-w-md text-lg leading-relaxed opacity-80">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
