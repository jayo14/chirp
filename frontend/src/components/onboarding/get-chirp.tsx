'use client';

import { Check, Copy, MessageCircle, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BrandMark } from '@/components/brand-mark';
import { display, serif, shell } from '@/components/landing/kit';
import { BOT_NUMBER, SITE_URL } from '@/lib/site';

type Role = 'rep' | 'student';
type Stage = 'form' | 'link' | 'done';
interface Signup {
  id: string; token: string; code: string; bot_number: string | null; role: Role;
  class_name: string; school: string; code_expires_at: string; trial_ends_at: string | null;
}

const STORE = 'chirp:signup';
const POLL_MS = 3000;
const STEPS = ['Your class', 'Add Chirp', 'Live'];

const button = `inline-flex min-h-14 items-center justify-center gap-2.5 whitespace-nowrap rounded-full px-4 ${display} text-[16px] font-bold no-underline transition-colors duration-200 sm:px-7 sm:text-[17px] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-4 focus-visible:outline-[#1B5E3B]`;
const primary = `${button} bg-[#1B5E3B] text-[#FAF8EE] hover:bg-[#12291C] disabled:cursor-wait disabled:bg-[#4b7f63]`;
const quiet = `${button} bg-[#E6EFD9] text-[#12291C] hover:bg-[#d6e5c3]`;
const textLink = 'min-h-11 font-semibold text-[#1B5E3B] underline underline-offset-4 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1B5E3B]';
const title = `${display} text-[clamp(1.75rem,3.4vw,2.35rem)] font-bold leading-[1.04] tracking-[-.035em] outline-none [text-wrap:balance]`;
const body = 'text-[17px] leading-relaxed text-[#12291C]/80 [text-wrap:pretty]';

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '');
const formatNumber = (digits: string) => `+${digits.replace(/^(\d{3})(\d{3})(\d{3})(\d+)$/, '$1 $2 $3 $4')}`;
const share = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;

/** Kept on this device so the page picks up where it was after a trip to WhatsApp, even if the browser closed the tab. */
const store = {
  read(): Signup | null { try { return JSON.parse(localStorage.getItem(STORE) ?? 'null'); } catch { return null; } },
  write(value: Signup | null) { try { if (value) localStorage.setItem(STORE, JSON.stringify(value)); else localStorage.removeItem(STORE); } catch { /* storage is off: the page still works until it is closed */ } },
};

export function GetChirp() {
  const [stage, setStage] = useState<Stage>('form');
  const [signup, setSignup] = useState<Signup | null>(null);
  const [role, setRole] = useState<Role>('rep');
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const go = useCallback((next: Stage) => { moved.current = true; setStage(next); }, []);
  const restart = useCallback(() => { store.write(null); setSignup(null); go('form'); }, [go]);

  useEffect(() => {
    const saved = store.read();
    if (saved?.id && saved.token && saved.code) { setSignup(saved); setRole(saved.role ?? 'rep'); setStage('link'); }
  }, []);

  // A new step replaces the card, so bring the reader and their screen reader to the top of it.
  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [stage]);

  const step = stage === 'form' ? 0 : stage === 'link' ? 1 : 2;
  return (
    <div className="min-h-svh overflow-x-clip bg-[#FAF8EE] pb-10 font-[family-name:var(--font-figtree)] text-[#12291C]">
      <header className="px-3 pt-3 sm:px-4 sm:pt-4">
        <div className="mx-auto flex max-w-[62rem] items-center justify-between rounded-full bg-white py-2 pl-5 pr-3 shadow-[0_12px_32px_-18px_rgba(18,41,28,.45)]">
          <Link href="/" aria-label="Chirp home" className="flex min-h-11 items-center gap-2 text-[#12291C] no-underline"><BrandMark eye="#fff" /><span className={`${display} text-2xl font-bold tracking-[-.04em]`}>chirp</span></Link>
          <Link href="/help" className="inline-flex min-h-11 items-center rounded-full px-4 text-[15px] font-semibold text-[#12291C] no-underline hover:bg-[#E6EFD9]">Help</Link>
        </div>
      </header>

      <main className={`${shell} grid gap-7 pt-8 sm:pt-14 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:pt-20`}>
        <div className="lg:sticky lg:top-20 lg:self-start">
          <h1 className={`${display} text-[clamp(2.5rem,6vw,5.25rem)] font-bold leading-[.95] tracking-[-.05em]`}>
            Add Chirp to your <em className={`${serif} text-[#1B5E3B]`}>class group</em>.
          </h1>
          <p className={`mt-4 max-w-[28rem] sm:mt-6 ${body}`}>A short form and one message in your group. Free for 14 days, no card needed.</p>
          <ol aria-label="Setup progress" className="m-0 mt-6 flex list-none gap-2 p-0 sm:mt-9 sm:max-w-[30rem]">
            {STEPS.map((label, i) => (
              <li key={label} aria-current={i === step ? 'step' : undefined} className="flex-1">
                <div className={`h-1.5 rounded-full transition-colors duration-500 ${i <= step ? 'bg-[#1B5E3B]' : 'bg-[#12291C]/15'}`} />
                <div className={`mt-2 text-[15px] font-semibold ${i === step ? '' : 'text-[#12291C]/65'}`}>{label}{i < step && <span className="sr-only"> (done)</span>}</div>
              </li>
            ))}
          </ol>
        </div>

        <section aria-label={STEPS[step]} className="rounded-[2rem] bg-white p-5 sm:p-10">
          {stage === 'form' && <SignupForm heading={heading} role={role} setRole={setRole} onDone={(s) => { store.write(s); setSignup(s); go('link'); }} />}
          {stage === 'link' && signup && (
            <LinkGroup heading={heading} signup={signup} role={role}
              setRole={(r) => { setRole(r); store.write({ ...signup, role: r }); }}
              onNumber={(bot_number) => { const next = { ...signup, role, bot_number }; store.write(next); setSignup(next); }}
              onLinked={(trial_ends_at) => { store.write(null); setSignup({ ...signup, trial_ends_at }); go('done'); }}
              restart={restart} />
          )}
          {stage === 'done' && signup && <Live heading={heading} signup={signup} role={role} />}
        </section>
      </main>
    </div>
  );
}

type Heading = React.RefObject<HTMLHeadingElement>;

function Field({ name, label, hint, ...input }: { name: string; label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={name} className="mb-2 block text-[16px] font-semibold">{label}</label>
      <input id={name} name={name} required aria-describedby={hint ? `${name}-hint` : undefined} {...input}
        className="h-14 w-full rounded-2xl border-2 border-[#12291C]/15 bg-white px-4 text-[17px] text-[#12291C] transition-colors placeholder:text-[#12291C]/50 hover:border-[#12291C]/30 focus:border-[#1B5E3B] focus:outline-none focus:ring-4 focus:ring-[#7AC943]/35" />
      {hint && <p id={`${name}-hint`} className="mt-2 text-[15px] text-[#12291C]/70">{hint}</p>}
    </div>
  );
}

function SignupForm({ heading, role, setRole, onDone }: { heading: Heading; role: Role; setRole: (r: Role) => void; onDone: (s: Signup) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repName: form.repName, whatsappNumber: form.whatsappNumber, school: form.school, className: form.className, website: form.website }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error || 'Something went wrong. Please try again.'); return; }
      onDone({ ...data, role, class_name: data.class_name ?? form.className, school: data.school ?? form.school });
    } catch {
      setError('You seem to be offline. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit}>
      <h2 ref={heading} tabIndex={-1} className={title}>Tell us about your class</h2>
      <fieldset className="m-0 mt-6 border-0 p-0">
        <legend className="mb-2 p-0 text-[16px] font-semibold">I am</legend>
        <div className="grid grid-cols-2 gap-2 rounded-full bg-[#E6EFD9] p-1.5">
          {([['rep', 'The course rep'], ['student', 'A student']] as const).map(([value, label]) => (
            <label key={value} className="grid min-h-12 cursor-pointer place-items-center rounded-full px-2 text-center text-[16px] font-semibold transition-colors has-[:checked]:bg-[#1B5E3B] has-[:checked]:text-[#FAF8EE] has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#1B5E3B]">
              <input type="radio" name="role" value={value} checked={role === value} onChange={() => setRole(value)} className="sr-only" />{label}
            </label>
          ))}
        </div>
        <p aria-live="polite" className="mt-3 text-[15px] leading-relaxed text-[#12291C]/75">
          {role === 'rep' ? 'You will need to be an admin of the WhatsApp group.' : 'You start it here, then send two steps to your course rep to finish.'}
        </p>
      </fieldset>
      <div className="mt-6 grid gap-5 sm:grid-cols-2">
        <Field name="className" label="Class" placeholder="CSC 300L" minLength={2} maxLength={160} autoComplete="off" />
        <Field name="school" label="School" placeholder="LASUSTECH" minLength={2} maxLength={160} autoComplete="organization" />
        <Field name="repName" label="Your name" placeholder="Ade Bello" minLength={2} maxLength={120} autoComplete="name" />
        <Field name="whatsappNumber" label="Your WhatsApp number" placeholder="0803 123 4567" type="tel" inputMode="tel" minLength={7} maxLength={30} autoComplete="tel" />
      </div>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px] size-px opacity-0" />
      {error && <p role="alert" className="mt-5 rounded-2xl bg-[#FBE9E4] px-4 py-3 text-[16px] font-medium text-[#8A2A17]">{error}</p>}
      <button type="submit" disabled={busy} className={`${primary} mt-7 w-full border-0`}>{busy ? 'Getting your code…' : 'Continue'}</button>
      <p className="mt-4 text-[15px] leading-relaxed text-[#12291C]/70">We use your number only to set up your class and reach you about Chirp. <Link href="/privacy" className="font-semibold text-[#1B5E3B] underline underline-offset-4">Privacy policy</Link></p>
    </form>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* blocked: the text is on screen and can be selected */ }
  }
  return (
    <button type="button" onClick={copy} aria-label={copied ? 'Copied' : label} className="grid size-12 shrink-0 place-items-center rounded-full border-0 bg-white text-[#1B5E3B] transition-colors hover:bg-[#1B5E3B] hover:text-[#FAF8EE] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#1B5E3B]">
      {copied ? <Check aria-hidden className="size-5" strokeWidth={3} /> : <Copy aria-hidden className="size-5" />}
    </button>
  );
}

const Value = ({ text, label }: { text: string; label: string }) => (
  <div className="mt-4 flex items-center justify-between gap-3 rounded-[1.25rem] bg-[#E6EFD9] py-2.5 pl-4 pr-2.5 sm:pl-5">
    <span className={`${display} min-w-0 break-words text-[clamp(1rem,4.7vw,1.4rem)] font-bold tabular-nums tracking-[-.01em]`}>{text}</span>
    <CopyButton text={text} label={label} />
  </div>
);

const Step = ({ n, name, children }: { n: number; name: string; children: React.ReactNode }) => (
  <li className="grid grid-cols-[2.5rem_1fr] gap-x-4">
    <span aria-hidden className="grid size-10 place-items-center rounded-full bg-[#7AC943] text-[17px] font-bold">{n}</span>
    <h3 className={`${display} self-center text-[21px] font-bold leading-tight tracking-[-.02em]`}>{name}</h3>
    <div className="col-span-2 mt-3 sm:col-span-1 sm:col-start-2">{children}</div>
  </li>
);

function LinkGroup({ heading, signup, role, setRole, onNumber, onLinked, restart }: {
  heading: Heading; signup: Signup; role: Role; setRole: (r: Role) => void;
  onNumber: (n: string) => void; onLinked: (trialEndsAt: string | null) => void; restart: () => void;
}) {
  const [expired, setExpired] = useState(false);
  const [trouble, setTrouble] = useState(false);
  const latest = useRef({ onNumber, onLinked, restart, hasNumber: false });
  useEffect(() => { latest.current = { onNumber, onLinked, restart, hasNumber: Boolean(signup.bot_number) }; });

  // Ask whether the code has been sent. Quiet while the page is hidden, and straight away when someone comes back from WhatsApp.
  useEffect(() => {
    let stopped = false, asking = false, failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      clearTimeout(timer);
      if (stopped || asking || document.hidden) return;
      asking = true;
      try {
        const res = await fetch(`/api/signup/${signup.id}?token=${encodeURIComponent(signup.token)}`, { cache: 'no-store' });
        if (stopped) return;
        if (res.status === 404) { stopped = true; latest.current.restart(); return; }
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (stopped) return;
        failures = 0; setTrouble(false);
        if (data.status === 'linked') { stopped = true; latest.current.onLinked(data.trial_ends_at); return; }
        if (data.status === 'expired') { stopped = true; setExpired(true); return; }
        if (data.bot_number && !latest.current.hasNumber) latest.current.onNumber(data.bot_number);
      } catch {
        if (++failures >= 3 && !stopped) setTrouble(true);
      } finally {
        asking = false;
        if (!stopped) timer = setTimeout(ask, POLL_MS);
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', ask); };
  }, [signup.id, signup.token]);

  const number = signup.bot_number || BOT_NUMBER;
  const message = `link ${signup.code}`;

  if (expired) {
    return (
      <div>
        <h2 ref={heading} tabIndex={-1} className={title}>This code has expired</h2>
        <p className={`mt-3 ${body}`}>Codes last 7 days. Start again and you will get a new one straight away.</p>
        <button type="button" onClick={restart} className={`${primary} mt-7 w-full border-0 sm:w-auto`}>Get a new code</button>
      </div>
    );
  }

  const askRep = [
    `Hi! Can we add Chirp to our ${signup.class_name} group? It finds our assignments and reminds everyone before they are due. Free for 14 days.`,
    `1. Save ${number ? formatNumber(number) : 'the Chirp number'} as Chirp and add it to the group.`,
    `2. Send this in the group (a group admin has to send it):\n${message}`,
    `More about it: ${SITE_URL}`,
  ].join('\n\n');

  return (
    <div>
      <h2 ref={heading} tabIndex={-1} className={title}>{role === 'rep' ? `Add Chirp to ${signup.class_name}` : 'Send this to your course rep'}</h2>
      {!number && <p role="status" className="mt-5 rounded-2xl bg-[#FBF0D2] px-4 py-3 text-[16px] font-medium">Getting Chirp’s number. It will show here in a moment.</p>}

      {role === 'rep' ? (
        <ol className="m-0 mt-7 grid list-none gap-9 p-0">
          <Step n={1} name="Add Chirp to the group">
            <p className={body}>Save the number, then open your group in WhatsApp, tap its name and choose <b>Add members</b>.</p>
            {number && <>
              <Value text={formatNumber(number)} label="Copy Chirp's number" />
              <a href={`/get-chirp/contact?number=${number}`} className={`${quiet} mt-3 w-full`}><UserPlus aria-hidden className="size-5" />Save Chirp as a contact</a>
            </>}
          </Step>
          <Step n={2} name="Send the code in the group">
            <p className={body}>Pick your class group when WhatsApp opens, then press send. It has to come from a group admin.</p>
            <Value text={message} label="Copy the link message" />
            <a href={share(message)} target="_blank" rel="noopener noreferrer" className={`${primary} mt-3 w-full`}><MessageCircle aria-hidden className="size-5" />Send it on WhatsApp</a>
          </Step>
        </ol>
      ) : (
        <>
          <p className={`mt-3 ${body}`}>Only a group admin can switch Chirp on. This message has everything they need, including your class’s code.</p>
          <div className="mt-6 whitespace-pre-line break-words rounded-[1.5rem] rounded-br-md bg-[#D8EFC4] p-5 text-[16px] leading-relaxed">{askRep}</div>
          {number && <a href={share(askRep)} target="_blank" rel="noopener noreferrer" className={`${primary} mt-4 w-full`}><MessageCircle aria-hidden className="size-5" />Send on WhatsApp</a>}
        </>
      )}

      <div aria-live="polite" className="mt-9 flex items-center gap-3 rounded-[1.25rem] bg-[#FAF8EE] px-5 py-4 text-[16px] font-semibold">
        <span aria-hidden className={`size-3 shrink-0 rounded-full ${trouble ? 'bg-[#D9822B]' : 'animate-pulse bg-[#7AC943]'}`} />
        {trouble ? 'We can’t check right now. Still trying, and your code still works.' : role === 'rep' ? 'Waiting for the code in your group. This page updates itself.' : 'Waiting for your rep. You can close this page and come back.'}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-[15px] text-[#12291C]/75">
        <button type="button" onClick={() => setRole(role === 'rep' ? 'student' : 'rep')} className={`${textLink} border-0 bg-transparent p-0`}>{role === 'rep' ? 'Not a group admin? Send it to one' : 'I am a group admin'}</button>
        <span>Code works until {formatDate(signup.code_expires_at)}. <button type="button" onClick={restart} className={`${textLink} border-0 bg-transparent p-0`}>Start over</button></span>
      </div>
    </div>
  );
}

function Live({ heading, signup, role }: { heading: Heading; signup: Signup; role: Role }) {
  const number = signup.bot_number || BOT_NUMBER;
  const next = role === 'rep'
    ? ['Assignments get posted in the group, like always.', 'Whoever sent the code gets each one in a private chat with Chirp, and replies yes or no.', 'The class gets one clear post, then a reminder before it is due.']
    : ['Your rep approves each assignment Chirp finds.', 'The class gets one clear post, then a reminder before it is due.', 'Message Chirp /upcoming any time to see what is due.'];
  return (
    <div>
      <span aria-hidden className="grid size-16 place-items-center rounded-full bg-[#7AC943]"><Check className="size-8" strokeWidth={3} /></span>
      <h2 ref={heading} tabIndex={-1} className={`mt-6 ${title}`}>{signup.class_name} is live</h2>
      {signup.trial_ends_at && <p className={`mt-3 ${body}`}>Your free trial runs until <b>{formatDate(signup.trial_ends_at)}</b>.</p>}
      <h3 className={`mt-8 ${display} text-[21px] font-bold tracking-[-.02em]`}>What happens now</h3>
      <ol className="m-0 mt-4 grid list-none gap-4 p-0">
        {next.map((t, i) => <li key={t} className={`flex gap-4 ${body}`}><b aria-hidden className="text-[#1B5E3B]">{i + 1}</b>{t}</li>)}
      </ol>
      {number && <a href={`https://wa.me/${number}?text=${encodeURIComponent(role === 'rep' ? '/help' : '/upcoming')}`} target="_blank" rel="noopener noreferrer" className={`${primary} mt-8 w-full`}><MessageCircle aria-hidden className="size-5" />Say hello to Chirp</a>}
    </div>
  );
}
