import '@rj/ui/styles.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/lib/hooks';

export const metadata: Metadata = { title: 'ReferralJobs', description: 'Brands get real views. Creators get paid for delivering them.' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}
