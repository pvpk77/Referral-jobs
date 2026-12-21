'use client';
import { useEffect, useRef, useState } from 'react';
import { Arjun, type Pose } from './Arjun';

/** The whole flow, told by Arjun while the phone shows the real screens. Scroll drives it; nothing auto-plays. */
const STEPS: { who: 'Brand' | 'CreatorPayin' | 'Creator'; title: string; say: string; pose: Pose }[] = [
  { who: 'Brand', title: 'A brand makes an offer', say: 'Say a company is hiring in Pune. They ask for 5,000 views and say what they will pay. The money stays in their wallet, reserved.', pose: 'point' },
  { who: 'CreatorPayin', title: 'We check it and pick a creator', say: 'My team reviews every offer. Then we match it with one verified creator whose audience fits. The brand can request favourites.', pose: 'phone' },
  { who: 'Creator', title: 'The creator shares one link', say: 'The creator gets a personal link, a ready caption and a QR code. One tap shares it on WhatsApp or Instagram.', pose: 'point' },
  { who: 'CreatorPayin', title: 'Only real views count', say: 'Every visit is checked. Bots, repeat visits and other countries are left out. The bar fills live, for the brand and the creator.', pose: 'phone' },
  { who: 'Creator', title: 'The creator gets paid', say: 'When the target is reached, we verify the traffic and the reward lands in the wallet. Payouts go out by UPI on the 25th.', pose: 'cheer' },
  { who: 'Brand', title: 'The brand pays only for what arrived', say: 'If a campaign falls short, the brand is charged only for the views it got. The rest is never spent.', pose: 'wave' },
];

function Screen({ i, live }: { i: number; live: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!live || i !== 3) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(4120); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / 1600); setN(Math.round(4120 * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [live, i]);
  switch (i) {
    case 0: return (
      <div className="sc">
        <div className="sc-h">New campaign</div>
        <label>Campaign</label><div className="sc-in">Walk-in drive, Pune</div>
        <label>Views you want</label><div className="sc-chips"><span>1,000</span><span>3,000</span><span className="on">5,000</span></div>
        <label>What you will pay</label><div className="sc-in big">₹1,200</div>
        <div className="sc-note">Reserved in your wallet. Charged only for views delivered.</div>
        <div className="sc-btn">Review and send</div>
      </div>);
    case 1: return (
      <div className="sc">
        <div className="sc-h">Campaign review</div>
        <div className="sc-stamp">Approved</div>
        <div className="sc-card"><span className="sc-av a">AK</span><div><b>Asha Kumar</b><small>Pune · Jobs, Tech</small></div><span className="sc-tick">✓</span></div>
        <div className="sc-stats"><div><b>48K</b><small>Followers</small></div><div><b>3.2K</b><small>Avg views</small></div><div><b>92</b><small>Reliable</small></div></div>
        <div className="sc-note">Requested by the brand, and free this week.</div>
      </div>);
    case 2: return (
      <div className="sc">
        <div className="sc-h">Share your link</div>
        <div className="sc-in mono">cpay.in/r/K7Q2M</div>
        <div className="sc-btn wa">Share on WhatsApp</div>
        <div className="sc-qr" aria-hidden="true">{Array.from({ length: 49 }, (_, k) => <i key={k} className={(k * 7 + (k % 5)) % 3 ? 'on' : ''} />)}</div>
        <div className="sc-note">Walk-in drive in Pune this Saturday. Take a look!</div>
      </div>);
    case 3: return (
      <div className="sc">
        <div className="sc-h">Walk-in drive, Pune</div>
        <div className="sc-count"><b>{n.toLocaleString('en-IN')}</b><small>of 5,000 views</small></div>
        <div className="sc-bar"><i style={{ width: `${(n / 5000) * 100}%` }} /></div>
        <ul className="sc-why"><li><span>Counted</span><b>{n.toLocaleString('en-IN')}</b></li><li><span>Repeat visits</span><b>312</b></li><li><span>Bots</span><b>87</b></li><li><span>Other countries</span><b>19</b></li></ul>
      </div>);
    case 4: return (
      <div className="sc dark">
        <div className="sc-h">Ready to withdraw</div>
        <div className="sc-money">₹860</div>
        <div className="sc-pop">+ ₹860 reward approved</div>
        <div className="sc-row"><span>Payout by UPI</span><b>25 Dec</b></div>
        <div className="sc-btn gold">Withdraw</div>
      </div>);
    default: return (
      <div className="sc">
        <div className="sc-h">Final result</div>
        <div className="sc-count"><b>82%</b><small>of the target delivered</small></div>
        <div className="sc-bar"><i style={{ width: '82%' }} /></div>
        <div className="sc-row"><span>Charged</span><b>₹984</b></div>
        <div className="sc-row"><span>Never spent</span><b className="ok">₹216</b></div>
        <div className="sc-note">GST invoice in your account.</div>
      </div>);
  }
}

export function Story() {
  const [at, setAt] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver((es) => {
      for (const e of es) if (e.isIntersecting) setAt(Number((e.target as HTMLElement).dataset.i));
    }, { rootMargin: '-45% 0px -45% 0px' });
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  return (
    <div className="story">
      <div className="story-stage" aria-hidden="true">
        <div className="story-phone">
          <div className="phone-notch" />
          {STEPS.map((_, i) => <div key={i} className={`phone-screen${at === i ? ' on' : ''}`}><Screen i={i} live={at === i} /></div>)}
        </div>
        <div className="story-guide"><Arjun pose={STEPS[at]!.pose} size={150} /></div>
        <ol className="story-dots">{STEPS.map((_, i) => <li key={i} className={i === at ? 'on' : i < at ? 'done' : ''} />)}</ol>
      </div>
      <ol className="story-steps">
        {STEPS.map((s, i) => (
          <li key={i} data-i={i} ref={(el) => { refs.current[i] = el; }} className={at === i ? 'on' : ''}>
            <span className={`who w-${s.who === 'Brand' ? 'br' : s.who === 'Creator' ? 'cr' : 'cp'}`}>{s.who}</span>
            <h3><span className="n">{i + 1}</span>{s.title}</h3>
            <div className="say-row"><span className="say-mini" aria-hidden="true"><Arjun pose={s.pose} size={58} /></span><p className="say">{s.say}</p></div>
            <div className="story-inline" aria-hidden="true"><div className="story-phone sm"><div className="phone-screen on"><Screen i={i} live={at === i} /></div></div></div>
          </li>))}
      </ol>
    </div>
  );
}
