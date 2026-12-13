import { cookies } from 'next/headers';
import { SESSION_COOKIE, sessionUser } from '@/lib/server-auth';
import { DashboardShell } from '@/components/dashboard-shell';
import { Providers } from '@/components/providers';

export const metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await sessionUser((await cookies()).get(SESSION_COOKIE)?.value);
  return (
    <Providers>
      <DashboardShell userKey={user?.email || 'dashboard-admin'} userName={user?.name || user?.email || 'Admin'} userRole={user?.role || 'admin'}>
      {children}
      </DashboardShell>
    </Providers>
  );
}
