import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from './Logo';
import { Progress } from './ui';

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="art">
        <Link href="/" className="logo" style={{ padding: 0 }}><LogoMark />ReferralJobs</Link>
        <div className="col" style={{ gap: 16 }}>
          <h1>Brands pay for real views. Creators get paid for delivering them.</h1>
          <p>Brands buy a plan and fund campaigns. Creators deliver verified views on assigned tasks and get paid every month on the 25th.</p>
        </div>
        <div className="col dark" style={{ gap: 8, maxWidth: 360 }}><Progress pct={61} /><small style={{ color: '#AFC0CC' }}>Every view is checked. Every payment is recorded.</small></div>
      </aside>
      <main className="formside">{children}</main>
    </div>
  );
}
