'use client';

import React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useToast } from '@/lib/hooks';
import { Icon } from '@/components/ui/icon';
import s from './login.module.css';

export function LoginScreen() {
  const router = useRouter();
  const requested = useSearchParams().get('from') || '/dashboard';
  const from = requested.startsWith('/dashboard') && !requested.startsWith('//') && !requested.includes('\\') ? requested : '/dashboard';
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [visible, setVisible] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const { toast } = useToast();

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (response.status === 429) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'Too many attempts. Wait a moment and try again.');
      }
      if (response.status === 503) throw new Error('Sign-in is not configured on the server. Contact the workspace owner.');
      if (!response.ok) throw new Error('Email or password is incorrect. Check your details and try again.');
      setPassword('');
      router.replace(from);
      router.refresh();
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Login failed', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={s.lg}><svg width={0} height={0} style={{ position: "absolute" }} aria-hidden="true"><symbol id="key" viewBox="0 0 24 24"><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3" /></symbol><symbol id="bld" viewBox="0 0 24 24"><rect x="4" y="3" width={10} height={18} rx="1" /><path d="M14 9h6v12h-6M8 7h2M8 11h2M8 15h2" /></symbol><symbol id="sh" viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.2 7.7-8 9-4.8-1.3-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></symbol></svg><section className={s.lf}><div style={{ display: "flex", alignItems: "center", gap: "10px" }}><svg width={30} height={30} viewBox="0 0 100 100" style={{ color: "#1B5E3B" }} aria-hidden="true"><path d="M46 8C24 8 8 25 8 45c0 11 5 20 12 27l-6 18 22-9c4 1 7 1 10 1 22 0 38-17 38-37S68 8 46 8z" fill="currentColor" /><path d="M62 36a17 17 0 1 0 0 28" fill="none" stroke="#fff" strokeWidth="13" strokeLinecap="round" /></svg><b className={s.nu} style={{ fontSize: "22px" }}>Chirp</b><span style={{ border: "1px solid #DDE3D6", borderRadius: "99px", padding: "3px 10px", fontSize: "12px", fontWeight: "500", color: "#4B5F52" }}>Admin</span></div><form className={s.fm} onSubmit={handleLogin}><h1 style={{ fontWeight: "800", fontSize: "32px" }}>Sign in to Chirp Admin</h1><p style={{ color: "#5B6D62", margin: "8px 0 0", lineHeight: "1.5" }}>Use your work email to manage users, queues, billing and settings.</p><div><label htmlFor="em">Email</label><input id="em" type="email" placeholder="you@chirp.ng" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={254} autoCapitalize="none" spellCheck={false} /></div><div><div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><label htmlFor="pw">Password</label><span style={{ color: "#7A8A80", fontWeight: "500" }} title="Ask the workspace owner to reset your password">Forgot password?</span></div><div className={s.fi} style={{ marginTop: "-12px" }}><input id="pw" type={visible ? "text" : "password"} placeholder="Enter your password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required maxLength={512} /><button className={s.ib} type="button" aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} onClick={() => setVisible((v) => !v)}><Icon name={visible ? "visibility_off" : "visibility"} className={s.ic} /></button></div></div><button className={`${s.bt} ${s.p}`} type="submit" disabled={loading}>{loading ? "Signing in…" : "Continue"}</button><div className={s.or}>or</div><div style={{ display: "grid", gap: "10px" }}><button className={s.bt} type="button" disabled title="Not available yet"><svg className={s.ic} aria-hidden="true"><use href="#key" /></svg>Sign in with a passkey</button><button className={s.bt} type="button" disabled title="Not available yet"><svg className={s.ic} aria-hidden="true"><use href="#bld" /></svg>Continue with SSO</button></div></form><div style={{ display: "flex", justifyContent: "space-between", color: "#7A8A80", fontSize: "13px", flexWrap: "wrap", gap: "8px" }}><span>Restricted access. All activity is logged.</span><span>Need access? Contact the owner.</span></div></section><section className={s.rt}><div className={s.cd}><div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "16px 18px", borderBottom: "1px solid #E3E8DC", font: "800 16px Nunito,sans-serif" }}><svg className={s.ic} style={{ color: "#1B5E3B" }} aria-hidden="true"><use href="#sh" /></svg>Secure by default</div><div className={s.ln}><span>Failed-login lockout</span><span className={s.s}>On</span></div><div className={s.ln}><span>Session length</span><span style={{ color: "#5B6D62" }}>8 hours</span></div><div className={s.ln}><span>Audit logging</span><span className={s.s}>On</span></div><div className={s.ln}><span>Password storage</span><span className={s.s}>Hashed (scrypt)</span></div></div></section></div>

  );
}
