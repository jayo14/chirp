import { DashboardShell } from '@/components/dashboard-shell';

export const metadata = {
  title: 'Chirp Super Admin Dashboard',
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <DashboardShell userKey={process.env.CHIRP_ADMIN_EMAIL || 'dashboard-admin'}>{children}</DashboardShell>;
}
