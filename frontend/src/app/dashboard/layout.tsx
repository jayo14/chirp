import { cookies } from 'next/headers';
import { SESSION_COOKIE, sessionEmail } from '@/lib/server-auth';
import { DashboardShell } from '@/components/dashboard-shell';

export const metadata = {
  title: 'Dashboard',
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const email = sessionEmail((await cookies()).get(SESSION_COOKIE)?.value);
  return <DashboardShell userKey={email || 'dashboard-admin'}>{children}</DashboardShell>;
}
