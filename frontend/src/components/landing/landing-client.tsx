'use client';

import * as Tabs from '@radix-ui/react-tabs';
import { useEffect, useRef, useState } from 'react';
import { ExampleTag, display } from './kit';

/** Writes scroll progress (0 to 1) into --p on the element, without re-rendering. `from` and `to` are screen heights. */
function useScrollProgress<T extends HTMLElement>(from: number, to: number) {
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
      el.style.setProperty('--p', Math.min(1, Math.max(0, t)).toFixed(4));
    };
    const schedule = () => { frame ||= requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); };
  }, [from, to]);
  return ref;
}

/** Hands scroll progress to CSS as --p. The class decides what moves. */
export function ScrollStage({ className, from = 1, to = 0.2, children }: { className: string; from?: number; to?: number; children: React.ReactNode }) {
  const ref = useScrollProgress<HTMLDivElement>(from, to);
  return <div ref={ref} className={className}>{children}</div>;
}

/** One large sentence whose words darken as you read down the page. */
export function ScrollWords({ text }: { text: string }) {
  const ref = useScrollProgress<HTMLParagraphElement>(0.8, 0.15);
  const words = text.split(' ');
  return (
    <p ref={ref} className={`scroll-words ${display} text-[clamp(2.1rem,5.4vw,4.75rem)] font-bold leading-[1.04] tracking-[-.04em]`}>
      {words.map((w, i) => (
        <span key={i} style={{ ['--i' as string]: i / words.length, ['--n' as string]: 1 / words.length }}>{w} </span>
      ))}
    </p>
  );
}

export interface Step { title: string; text: string; place: string; visual: React.ReactNode }

/** Numbered steps scroll past while the chat panel beside them stays put and changes to match. */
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
  const place = (text: string) => <div className="flex items-center justify-between gap-3 text-[15px] font-semibold text-[#12291C]/75">{text}<ExampleTag /></div>;
  return (
    <div className="grid gap-x-16 lg:grid-cols-[1fr_1.15fr]">
      <ol className="m-0 list-none p-0">
        {steps.map((s, i) => (
          <li key={s.title} data-step={i} ref={(el) => { items.current[i] = el; }} className="flex flex-col justify-center py-9 lg:min-h-[72vh] lg:py-0">
            <div className={`transition-opacity duration-500 ${active === i ? '' : 'lg:opacity-35'}`}>
              <span aria-hidden className="grid size-11 place-items-center rounded-full bg-[#7AC943] text-[17px] font-bold">{i + 1}</span>
              <h3 className={`mt-5 ${display} text-[clamp(1.9rem,3.2vw,2.9rem)] font-bold leading-[1.02] tracking-[-.035em] [text-wrap:balance]`}>{s.title}</h3>
              <p className="mt-4 max-w-[27rem] text-[18px] leading-relaxed text-[#12291C]/80 [text-wrap:pretty]">{s.text}</p>
            </div>
            <div className="mt-7 rounded-[2rem] bg-[#E6EFD9] p-5 sm:p-8 lg:hidden">{place(s.place)}<div className="mt-5">{s.visual}</div></div>
          </li>
        ))}
      </ol>
      <div className="hidden lg:block">
        <div className="sticky top-[calc(50vh-min(19rem,38vh)+1.5rem)] h-[min(38rem,76vh)] overflow-hidden rounded-[2rem] bg-[#E6EFD9]">
          {steps.map((s, i) => (
            <div key={s.title} aria-hidden={active !== i} className={`absolute inset-0 flex flex-col p-10 transition-[opacity,transform] duration-500 ${active === i ? '' : `opacity-0 ${i < active ? '-translate-y-10' : 'translate-y-10'}`}`}>
              {place(s.place)}
              <div className="my-auto w-full max-w-[32rem] self-center [&_.msg]:text-[clamp(15px,1.25vw,18px)]">{s.visual}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface Cover { id: string; tab: string; title: string; text: string; visual: React.ReactNode }

/** Tabs that change one large card. */
export function CoverTabs({ covers }: { covers: Cover[] }) {
  return (
    <Tabs.Root defaultValue={covers[0].id} className="flex h-full flex-col">
      <Tabs.List aria-label="What Chirp covers" className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-5 pt-1.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pt-0">
        {covers.map((c) => (
          <Tabs.Trigger key={c.id} value={c.id} className="min-h-12 shrink-0 rounded-full bg-white px-5 text-[16px] font-semibold text-[#12291C] transition-colors hover:bg-[#E6EFD9] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1B5E3B] data-[state=active]:bg-[#1B5E3B] data-[state=active]:text-[#FAF8EE]">{c.tab}</Tabs.Trigger>
        ))}
      </Tabs.List>
      {covers.map((c) => (
        <Tabs.Content key={c.id} value={c.id} className="cover-card grid flex-1 content-between gap-10 rounded-[2rem] bg-[#1B5E3B] p-6 text-[#FAF8EE] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#7AC943] data-[state=inactive]:hidden sm:p-10">
          <div>
            <h3 className={`${display} max-w-[32rem] text-[clamp(1.9rem,3.2vw,2.9rem)] font-bold leading-[1.02] tracking-[-.035em] [text-wrap:balance]`}>{c.title}</h3>
            <p className="mt-4 max-w-[34rem] text-[18px] leading-relaxed text-[#FAF8EE]/85 [text-wrap:pretty]">{c.text}</p>
          </div>
          <div className="grid gap-3 sm:[&_.msg]:text-[16px]"><ExampleTag className="mb-1 w-fit" />{c.visual}</div>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
