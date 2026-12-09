'use client';

export const dynamic = 'force-dynamic';

import React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/lib/hooks';
import { Icon } from '@/components/ui/icon';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedPath = searchParams.get('from') || '/dashboard';
  const from = requestedPath.startsWith('/') && !requestedPath.startsWith('//')
    ? requestedPath
    : '/dashboard';
  const [loading, setLoading] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [passwordVisible, setPasswordVisible] = React.useState(false);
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
      if (!response.ok) throw new Error('Email or password is incorrect. Check your details and try again.');
      router.push(from);
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Login failed', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="admin-login min-h-screen bg-cream text-ink">
      <div className="admin-login-left">
        <Link href="/" aria-label="Chirp home" className="admin-login-brand">
          <span className="admin-login-brand-mark"><Icon name="chat" className="h-5 w-5" /></span>
          <span>Chirp</span><span className="admin-login-tag">Admin</span>
        </Link>
        <section className="admin-login-form-wrap" aria-labelledby="login-title">
          <div className="admin-login-form-heading">
            <h1 id="login-title">Sign in to Chirp Admin</h1>
            <p>Use your work email to manage assignment activity and connected services.</p>
          </div>
          <form onSubmit={handleLogin} className="admin-login-form">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                placeholder="Work email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <Input id="password" type={passwordVisible ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} required className="pr-12" />
                <button type="button" className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={passwordVisible ? 'Hide password' : 'Show password'} aria-pressed={passwordVisible} onClick={() => setPasswordVisible((visible) => !visible)}><Icon name={passwordVisible ? 'visibility_off' : 'visibility'} className="h-5 w-5" /></button>
              </div>
            </div>
            <Button type="submit" className="min-h-11 w-full font-bold" disabled={loading}>
              {loading ? 'Signing in…' : 'Continue'}
            </Button>
          </form>
          <p className="admin-login-restricted">Admin access only. If you need access, contact your workspace owner.</p>
        </section>
        <div className="admin-login-footnote"><span>Restricted access.</span><Link href="/">Back to Chirp</Link></div>
      </div>
      <aside className="admin-login-right" aria-label="Chirp Admin workspace">
        <div className="admin-login-showcase">
          <div className="admin-showcase-card">
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <span className="grid h-9 w-9 place-items-center rounded-xl bg-chirp-soft text-chirp-forest"><Icon name="dashboard" className="h-5 w-5" /></span>
              <div><strong className="block font-heading text-base font-extrabold">Chirp workspace</strong><span className="text-xs text-muted-foreground">Admin console</span></div>
            </div>
            <div className="admin-showcase-row"><span><Icon name="description" className="h-4 w-4"/> Assignment review</span><b>Manage</b></div>
            <div className="admin-showcase-row"><span><Icon name="chat" className="h-4 w-4"/> WhatsApp connection</span><b>Check status</b></div>
            <div className="admin-showcase-row"><span><Icon name="verified" className="h-4 w-4"/> Admin activity</span><b>Review</b></div>
          </div>
        </div>
      </aside>
    </main>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-muted">Loading…</div>}>
      <LoginForm />
    </React.Suspense>
  );
}
