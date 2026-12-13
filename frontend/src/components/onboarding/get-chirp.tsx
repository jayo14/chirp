'use client';

import React from 'react';
import Link from 'next/link';
import { SITE_URL } from '@/lib/site';
import s from './onboarding.module.css';

type Stage = 'form' | 'link' | 'done';
interface Signup {
  id: string; token: string; code: string; bot_number: string | null; trial_days: number;
  class_name: string; school: string; code_expires_at: string; trial_ends_at: string | null;
}

const STORE = 'chirp:signup';
const STEPS = ['Your class', 'Add Chirp to your group', 'You are live'];

const LogoMark = () => (
  <svg width="34" height="34" viewBox="0 0 100 100" aria-hidden="true" style={{ color: '#1B5E3B' }}>
    <path d="M46 8C24 8 8 25 8 45c0 11 5 20 12 27l-6 18 22-9c4 1 7 1 10 1 22 0 38-17 38-37S68 8 46 8z" fill="currentColor" />
    <path d="M62 36a17 17 0 1 0 0 28" fill="none" stroke="#fff" strokeWidth="13" strokeLinecap="round" />
  </svg>
);

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const displayNumber = (digits: string | null) => (digits ? `+${digits.replace(/^(\d{3})(\d{3})(\d{3})(\d+)$/, '$1 $2 $3 $4')}` : '');

export function GetChirp() {
  const [stage, setStage] = React.useState<Stage>('form');
  const [signup, setSignup] = React.useState<Signup | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [copied, setCopied] = React.useState(false);
  const [expired, setExpired] = React.useState(false);

  // Resume an unfinished sign-up after a refresh (kept in this tab only).
  React.useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORE);
      if (saved) { setSignup(JSON.parse(saved)); setStage('link'); }
    } catch { /* storage unavailable: start fresh */ }
  }, []);

  // While waiting for the rep to post the code in their group, check for it.
  React.useEffect(() => {
    if (stage !== 'link' || !signup) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/signup/${signup.id}?token=${encodeURIComponent(signup.token)}`, { cache: 'no-store' });
        if (res.status === 404) { restart(); return; }
        if (!res.ok || stop) return;
        const data = await res.json();
        if (data.status === 'linked') { setSignup((cur) => cur && { ...cur, trial_ends_at: data.trial_ends_at }); setStage('done'); sessionStorage.removeItem(STORE); }
        else if (data.status === 'expired') setExpired(true);
      } catch { /* transient: try again on the next tick */ }
    };
    const timer = setInterval(tick, 4000);
    tick();
    return () => { stop = true; clearInterval(timer); };
  }, [stage, signup]);

  function restart() {
    sessionStorage.removeItem(STORE);
    setSignup(null); setExpired(false); setError(''); setStage('form');
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const size = Number(f.get('classSize'));
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repName: f.get('repName'), whatsappNumber: f.get('whatsappNumber'), email: f.get('email'), school: f.get('school'),
          className: f.get('className'), classSize: Number.isInteger(size) && size > 1 ? size : null, website: f.get('website'),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
      const next: Signup = { ...data, class_name: data.class_name ?? String(f.get('className')), school: data.school ?? String(f.get('school')) };
      sessionStorage.setItem(STORE, JSON.stringify(next));
      setSignup(next); setStage('link');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally { setBusy(false); }
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  }

  const message = signup ? `link ${signup.code}` : '';
  const stepIndex = stage === 'form' ? 0 : stage === 'link' ? 1 : 2;
  const shareText = encodeURIComponent('Our class can get assignment alerts and deadline reminders in our WhatsApp group with Chirp. Sign up here: ');

  return (
    <div className={s.pg}>
      <div className={s.bar}>
        <a href="/" className={s.brand}><LogoMark />Chirp</a>
        <Link href="/" className={s.back}>Back to home</Link>
      </div>
      <section className={s.hero}>
        <div className={s.w}>
          <span className={s.pill}><span className={s.dot} />Free for 14 days. No card needed.</span>
          <h1 className={s.title}>Get Chirp for my class.</h1>
          <p className={s.lede}>Tell us about your class, add Chirp to your WhatsApp group, send one message. That is the whole setup.</p>
          <ol className={s.steps} aria-label="Setup progress">
            {STEPS.map((label, i) => (
              <li key={label} className={s.step} data-on={i === stepIndex} data-done={i < stepIndex}>
                <span className={s.num}>{i < stepIndex ? '✓' : i + 1}</span>{label}
              </li>
            ))}
          </ol>

          {stage === 'form' && (
            <form className={s.card} onSubmit={submit}>
              <h2 className={s.h3}>Tell us about your class</h2>
              <p className={s.p}>Takes about a minute. Only the course rep or group admin needs to do this.</p>
              <div className={s.grid} style={{ marginTop: 22 }}>
                <div><label className={s.lab} htmlFor="repName">Your name</label><input id="repName" name="repName" className={s.in} placeholder="Ade Bello" required maxLength={120} autoComplete="name" /></div>
                <div><label className={s.lab} htmlFor="whatsappNumber">Your WhatsApp number</label><input id="whatsappNumber" name="whatsappNumber" className={s.in} placeholder="0803 123 4567" required maxLength={30} inputMode="tel" autoComplete="tel" /></div>
                <div><label className={s.lab} htmlFor="school">School</label><input id="school" name="school" className={s.in} placeholder="LASUSTECH" required maxLength={160} autoComplete="organization" /></div>
                <div><label className={s.lab} htmlFor="className">Class</label><input id="className" name="className" className={s.in} placeholder="CSC 300L Computer Science" required maxLength={160} /></div>
                <div><label className={s.lab} htmlFor="classSize">Class size <span className={s.opt}>(optional)</span></label><input id="classSize" name="classSize" className={s.in} placeholder="80" inputMode="numeric" pattern="[0-9]*" maxLength={4} /></div>
                <div><label className={s.lab} htmlFor="email">Email <span className={s.opt}>(optional)</span></label><input id="email" name="email" type="email" className={s.in} placeholder="you@school.edu" maxLength={254} autoComplete="email" /></div>
                <input name="website" className={s.hp} tabIndex={-1} autoComplete="off" aria-hidden="true" />
              </div>
              {error && <p className={s.err} role="alert">{error}</p>}
              <div className={s.row}><button className={s.btn} type="submit" disabled={busy}>{busy ? 'One moment…' : 'Continue'}</button></div>
              <p className={s.fine}>We only use your number to set up your class and reach you about Chirp. Chirp never reads anything outside the group you add it to.</p>
            </form>
          )}

          {stage === 'link' && signup && (
            <div className={s.card}>
              <h2 className={s.h3}>Add Chirp to {signup.class_name}</h2>
              <ol className={s.ol}>
                <li><span className={s.num}>1</span><div><b>Add Chirp to your class group</b><p className={s.p}>Save <b>{displayNumber(signup.bot_number) || 'the Chirp number'}</b> as &ldquo;Chirp&rdquo;, then in your group open <i>Group info → Add participant</i> and pick Chirp.</p>
                  {signup.bot_number && <div className={s.row} style={{ marginTop: 12 }}><a className={`${s.btn} ${s.o}`} style={{ minHeight: 46, fontSize: 15 }} href={`https://wa.me/${signup.bot_number}`} target="_blank" rel="noopener noreferrer">Open Chirp on WhatsApp</a></div>}</div></li>
                <li><span className={s.num}>2</span><div><b>Send this message in the group</b><p className={s.p}>It links the group to your sign-up. It only works once.</p>
                  <div className={s.code}><code>{message}</code><button type="button" className={s.copy} onClick={() => copy(message)}>{copied ? 'Copied' : 'Copy'}</button></div></div></li>
              </ol>
              {expired ? (
                <div className={s.err} role="alert">This code has expired. <button className={s.link} onClick={restart}>Start again</button> to get a new one.</div>
              ) : (
                <div className={s.live} aria-live="polite"><span className={s.pulse} />Waiting for your message in the group. This page updates by itself.</div>
              )}
              <p className={s.fine}>Code valid until {formatDate(signup.code_expires_at)}. Wrong class? <button className={s.link} onClick={restart}>Start over</button></p>
            </div>
          )}

          {stage === 'done' && signup && (
            <div className={`${s.card} ${s.done}`}>
              <div className={s.tick}><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#1B5E3B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg></div>
              <h2 className={s.h3}>{signup.class_name} is live.</h2>
              <p className={s.p}>Post assignments in the group as you normally would. Chirp picks them up, the team checks them, and your class gets the details and deadline reminders. Your free trial runs until <b>{formatDate(signup.trial_ends_at)}</b>.</p>
              <div className={s.row}><Link className={s.btn} href="/">Back to home</Link></div>
            </div>
          )}

          {stage !== 'done' && (
            <div className={s.share}>
              <span><b>Not the course rep?</b> Send this page to yours.</span>
              <a className={`${s.btn} ${s.o}`} style={{ minHeight: 44, fontSize: 15, padding: '0 22px' }} target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${shareText}${encodeURIComponent(`${SITE_URL}/get-chirp`)}`}>Share on WhatsApp</a>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
