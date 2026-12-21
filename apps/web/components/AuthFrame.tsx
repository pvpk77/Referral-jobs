import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from './Logo';
import { Icon, Progress } from './ui';

type Tone = 'creator' | 'brand' | undefined;

const COPY: Record<'neutral' | 'creator' | 'brand', { h: string; p: string; pts: string[]; card: [string, string, string, number] }> = {
  neutral: {
    h: 'Brands pay for real views. Creators get paid for delivering them.',
    p: 'A managed marketplace where every visit is checked and every payment is recorded.',
    pts: ['One creator per task, so views are never split', 'A person reviews every account and every claim', 'Paid in rupees on the 25th, by UPI or bank transfer'],
    card: ['Hiring: customer support team', 'Northwind Careers', '₹220', 61],
  },
  creator: {
    h: 'Get paid for the audience you already have.',
    p: 'We assign you a task, you share your link, and the views fill the bar.',
    pts: ['Tasks matched to your niche and audience', 'Watch your views count in real time', 'Withdraw on the 24th or 25th, paid on the 25th'],
    card: ['Your task: Hiring, support team', 'Reward for 100% delivery', '₹220', 61],
  },
  brand: {
    h: 'Pay only for views that really arrive.',
    p: 'Fund a campaign, we match it with one creator, and you are charged for what is delivered.',
    pts: ['Bots, repeats and outside-India traffic are removed', 'Unused budget goes back to your wallet', 'GST invoices for every plan and top-up'],
    card: ['Your campaign: Hiring, support team', 'Reserved in wallet', '₹300', 61],
  },
};

export function AuthFrame({ children, tone }: { children: ReactNode; tone?: Tone }) {
  const c = COPY[tone ?? 'neutral'];
  return (
    <div className={`auth${tone ? ` a-${tone}` : ''}`}>
      <aside className="art">
        <Link href="/" className="logo" style={{ padding: 0 }}><LogoMark />CreatorPayin</Link>
        <div className="col" style={{ gap: 18 }}>
          <h1>{c.h}</h1>
          <p>{c.p}</p>
          <ul className="art-pts">{c.pts.map((t) => <li key={t}><Icon n="check" />{t}</li>)}</ul>
        </div>
        <div className="art-card" aria-hidden="true">
          <div className="row" style={{ gap: 10 }}><b>{c.card[0]}</b><div className="sp" /><span className="art-pill">Example</span></div>
          <small>{c.card[1]}</small>
          <Progress pct={c.card[3]} />
          <div className="row"><small>610 of 1,000 views counted</small><div className="sp" /><b>{c.card[2]}</b></div>
        </div>
      </aside>
      <main className="formside">
        <div className="auth-top"><Link href="/" className="hm-brand" aria-label="CreatorPayin home"><LogoMark size={28} />CreatorPayin</Link><Link href="/" className="hm-link">Back to home</Link></div>
        {children}
      </main>
    </div>
  );
}
