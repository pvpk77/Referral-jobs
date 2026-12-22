import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from './Logo';
import { Icon, Ico3 } from './ui';
import { Arjun, type Pose } from './home/Arjun';

type Tone = 'creator' | 'brand' | undefined;
type Card = { ic: 'ok' | 'coin' | 'task' | 'shield' | 'invoice'; b: string; s: string; tag?: string };

const COPY: Record<'neutral' | 'creator' | 'brand', { h: string; p: string; pts: string[]; pose: Pose; cards: [Card, Card] }> = {
  neutral: {
    h: 'Brands pay for real views. Creators get paid for them.',
    p: 'A managed marketplace where every visit is checked and every payment is recorded.',
    pts: ['One creator per task, so views are never split', 'A person reviews every account and every claim', 'Paid in rupees on the 25th, by UPI or bank transfer'],
    pose: 'wave',
    cards: [{ ic: 'ok', b: 'New visitor · Pune', s: 'Shared on WhatsApp', tag: '+1' }, { ic: 'coin', b: '₹860 sent to your UPI', s: 'Reward approved' }],
  },
  creator: {
    h: 'Get paid for the audience you already have.',
    p: 'We match you with a task, you share your link, and real views fill the bar.',
    pts: ['Tasks matched to your niche and audience', 'Watch your views count in real time', 'Withdraw on the 24th or 25th, paid on the 25th'],
    pose: 'phone',
    cards: [{ ic: 'task', b: 'New task matched', s: 'Walk-in drive in Pune · ₹860' }, { ic: 'coin', b: '₹860 sent to your UPI', s: 'On the 25th' }],
  },
  brand: {
    h: 'Pay only for views that really arrive.',
    p: 'Fund a campaign, we match it with one verified creator, and you are charged for what is delivered.',
    pts: ['Bots, repeats and outside-India traffic are removed', 'Unused budget goes back to your wallet', 'GST invoices for every plan and top-up'],
    pose: 'laptop',
    cards: [{ ic: 'shield', b: '1,000 real views', s: '214 bots and repeats filtered' }, { ic: 'invoice', b: 'Charged ₹1,200', s: 'GST invoice ready' }],
  },
};

function MiniCard({ c, k }: { c: Card; k: number }) {
  return (
    <div className={`af-card c${k}`}>
      <span className={`af-ic ${c.ic}`}>{c.ic === 'ok' ? '✓' : c.ic === 'coin' ? '₹' : c.ic === 'task' ? <Ico3 n="megaphone" size={26} /> : c.ic === 'shield' ? <Ico3 n="shield" size={26} /> : <Ico3 n="ico-invoice" fb="gift" size={26} />}</span>
      <span><b>{c.b}</b><small>{c.s}</small></span>
      {c.tag && <em>{c.tag}</em>}
    </div>
  );
}

export function AuthFrame({ children, tone }: { children: ReactNode; tone?: Tone }) {
  const c = COPY[tone ?? 'neutral'];
  return (
    <div className={`auth art2 art3${tone ? ` a-${tone}` : ''}`}>
      <aside className="art">
        <Link href="/" className="logo" style={{ padding: 0 }}><LogoMark />CreatorPayin</Link>
        <div className="af-copy">
          <h1>{c.h}</h1>
          <p>{c.p}</p>
          <ul className="art-pts">{c.pts.map((t) => <li key={t}><Icon n="check" />{t}</li>)}</ul>
        </div>
        <div className="af-stage" aria-hidden="true">
          <MiniCard c={c.cards[0]} k={1} />
          <MiniCard c={c.cards[1]} k={2} />
          <div className="af-arjun"><Arjun pose={c.pose} height={380} eager /></div>
        </div>
      </aside>
      <main className="formside">
        <div className="auth-top"><Link href="/" className="hm-brand" aria-label="CreatorPayin home"><LogoMark size={28} />CreatorPayin</Link><Link href="/" className="hm-link">Back to home</Link></div>
        {children}
      </main>
    </div>
  );
}
