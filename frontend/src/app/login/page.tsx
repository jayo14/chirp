'use client';

export const dynamic = 'force-dynamic';

import React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/lib/hooks';
import { SecretField } from '@/components/secret-field';
import { Icon } from '@/components/ui/icon';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const from = searchParams.get('from') || '/dashboard';
  const [loading, setLoading] = React.useState(false);
  const [email, setEmail] = React.useState('admin@chirp.edu');
  const [password, setPassword] = React.useState('admin');
  const { toast } = useToast();

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      localStorage.setItem('chirp_admin_auth', 'true');
      document.cookie = 'chirp_admin_auth=true; path=/; max-age=86400; SameSite=Lax';
      router.push(from);
    } catch (err) {
      toast({ title: 'Login failed', type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center pb-6">
          <div className="flex items-center justify-center gap-2 mb-4">
            <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-chirp-forest">
              <Icon name="home" className="h-5 w-5 text-white" />
            </div>
            <span className="text-xl font-heading font-bold tracking-tight">Chirp</span>
          </div>
          <CardTitle className="text-2xl">Sign in to Super Admin</CardTitle>
          <CardDescription className="text-sm">
            Enter your admin credentials to access the Chirp control plane.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form onSubmit={handleLogin} className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="admin@chirp.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <SecretField
                id="password"
                label="Password"
                placeholder="••••••••"
                value={password}
                onChange={(v) => setPassword(v)}
              />
            </div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                onClick={() => {}}
              >
                Forgot password?
              </button>
            </div>
            <Button
              type="submit"
              className="w-full font-semibold"
              disabled={loading}
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
        <CardFooter className="pt-5">
          <p className="text-xs text-center text-muted-foreground">
            Demo credentials: admin@chirp.edu / admin
          </p>
        </CardFooter>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="flex min-h-screen items-center justify-center bg-muted">Loading…</div>}>
      <LoginForm />
    </React.Suspense>
  );
}
