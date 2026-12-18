import type { ReactNode } from 'react';
import '@rj/ui/styles.css';

export const metadata = { title: 'ReferralJobs', description: 'Creators, brands and admins in one place.' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
