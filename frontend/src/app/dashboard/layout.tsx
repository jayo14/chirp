import { cookies } from 'next/headers';
import { SESSION_COOKIE, sessionUser } from '@/lib/server-auth';
import { DashboardShell } from '@/components/dashboard-shell';
import { Providers } from '@/components/providers';
import { QueryProvider } from '@/components/query-provider';

export const metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const user = await sessionUser(cookieStore.get(SESSION_COOKIE)?.value);
  const defaultOpen = cookieStore.get('sidebar_state')?.value !== 'false';
  return (
    <Providers>
      <QueryProvider>
      <DashboardShell userKey={user?.email || 'dashboard-admin'} userName={user?.name || user?.email || 'Admin'} userRole={user?.role || 'admin'} defaultOpen={defaultOpen}>
      {children}
      </DashboardShell>
      </QueryProvider>
    </Providers>
  );
}
