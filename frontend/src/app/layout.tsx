import type { Metadata } from 'next';
import { Figtree, Nunito } from 'next/font/google';
import './globals.css';
import { Providers } from '@/components/providers';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', weight: ['300', '400', '500', '600', '700', '800', '900'] });
const nunito = Nunito({ subsets: ['latin'], variable: '--font-nunito', weight: ['400', '600', '700', '800', '900'] });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Chirp Super Admin',
  description: 'Super Admin Dashboard for Chirp Class Assignment Bot',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${figtree.variable} ${nunito.variable} h-full`} suppressHydrationWarning>
      <head>
        {/* Material Symbols Rounded (icon font) */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"
          crossOrigin="anonymous"
        />
      </head>
      <body className={figtree.className} suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
