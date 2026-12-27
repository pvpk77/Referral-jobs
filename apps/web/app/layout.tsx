import '@fontsource-variable/outfit';
import '@fontsource-variable/hanken-grotesk';
import '@rj/ui/themed.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/lib/hooks';
import { THEME_BOOT } from '@/lib/theme';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? 'https://creatorpayin.com'),
  title: { default: 'CreatorPayin', template: '%s · CreatorPayin' },
  description: 'Brands pay for real views. Creators get paid for delivering them.',
  openGraph: { title: 'CreatorPayin', description: 'Brands pay for real views. Creators get paid for delivering them.', type: 'website' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body><a className="skip" href="#main">Skip to content</a><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}
