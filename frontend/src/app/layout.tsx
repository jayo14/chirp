import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';


export const metadata: Metadata = {
  title: 'Chirp Super Admin',
  description: 'Super Admin Dashboard for Chirp Class Assignment Bot',
};


export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full" suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Rounded:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Figtree:ital,wght@0,300;0,400;0,500;0,600;0,700;1,400&family=Nunito:ital,wght@0,400;0,600;0,700;0,800;0,900;1,400&display=swap"
        />
      </head>
      <body >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
