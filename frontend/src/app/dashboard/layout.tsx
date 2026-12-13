import { cookies } from 'next/headers';
import { SESSION_COOKIE, sessionUser } from '@/lib/server-auth';
import { DashboardShell } from '@/components/dashboard-shell';
import { Providers } from '@/components/providers';

const ICON_FONT = 'https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=block';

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
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      {/* Icon font is only needed inside the dashboard; React hoists this into <head>. */}
      <link rel="stylesheet" href={ICON_FONT} precedence="default" />
    <DashboardShell userKey={user?.email || 'dashboard-admin'} userName={user?.name || user?.email || 'Admin'} userRole={user?.role || 'admin'}>
      {children}
    </DashboardShell>
    </Providers>
  );
}
