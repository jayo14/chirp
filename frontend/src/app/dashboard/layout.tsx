import { Sidebar } from '@/components/sidebar';
import { TopNav, DashboardLayoutHeader } from '@/components/top-nav';
import { cn } from '@/lib/utils';

export const metadata = {
  title: 'Chirp Super Admin Dashboard',
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-screen overflow-hidden bg-muted">
      <Sidebar />
      <div className="flex flex-col flex-1 overflow-hidden relative left-0 transition-left duration-300">
        <TopNav />
        <main className="flex-1 overflow-y-auto p-6 relative z-0">
          <div className="max-w-7xl mx-auto space-y-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
