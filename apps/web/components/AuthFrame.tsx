import type { ReactNode } from 'react';

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="art">
        <div className="logo" style={{ padding: 0 }}><i />ReferralJobs</div>
        <div className="col" style={{ gap: 16 }}>
          <h1>Real views for brands. Real pay for creators.</h1>
          <p>Brands buy a plan and fund campaigns. Creators deliver verified views on assigned tasks and get paid every month on the 25th.</p>
        </div>
        <small style={{ color: '#A5B4FC' }}>Every view is checked. Every payment is recorded.</small>
      </aside>
      <main className="formside">{children}</main>
    </div>
  );
}
