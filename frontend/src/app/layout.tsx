import type { Metadata, Viewport } from 'next';
import { Figtree, Nunito } from 'next/font/google';
import './globals.css';
import { SITE_URL } from '@/lib/site';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', weight: ['400', '500', '600', '700'], display: 'swap' });
const nunito = Nunito({ subsets: ['latin'], variable: '--font-nunito', weight: ['700', '800', '900'], display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Chirp', template: '%s | Chirp' },
  description: 'Chirp turns class WhatsApp group assignments into reviewed, reminded deadlines.',
};

export const viewport: Viewport = { themeColor: '#1B5E3B', width: 'device-width', initialScale: 1 };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${figtree.variable} ${nunito.variable} h-full`} suppressHydrationWarning>
      <body className={figtree.className} suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
