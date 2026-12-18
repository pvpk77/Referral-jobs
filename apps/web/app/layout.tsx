import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/hanken-grotesk';
import '@rj/ui/styles.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/lib/hooks';

export const metadata: Metadata = {
  title: { default: 'ReferralJobs', template: '%s · ReferralJobs' },
  description: 'Brands pay for real views. Creators get paid for delivering them.',
  openGraph: { title: 'ReferralJobs', description: 'Brands pay for real views. Creators get paid for delivering them.', type: 'website' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body><a className="skip" href="#main">Skip to content</a><ToastProvider>{children}</ToastProvider></body>
    </html>
  );
}
