'use client';
import { useEffect, useRef } from 'react';
import { Arjun } from './Arjun';

/** Arjun in front of a tilted dashboard. The card follows the pointer a little on desktop; phones get a gentle float. */
export function Hero() {
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = card.current; if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches) return;
    const move = (e: PointerEvent) => {
      const x = e.clientX / window.innerWidth - 0.5, y = e.clientY / window.innerHeight - 0.5;
      el.style.setProperty('--rx', `${10 - y * 8}deg`); el.style.setProperty('--ry', `${-16 + x * 14}deg`);
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => window.removeEventListener('pointermove', move);
  }, []);
  return (
    <div className="h3d">
      <div className="h3d-scene">
        <div className="h3d-card" ref={card}>
          <div className="h3d-top"><span className="dotr" /><span className="dotr" /><span className="dotr" /><b>Walk-in drive, Pune</b></div>
          <div className="h3d-big">4,120<small> of 5,000 views</small></div>
          <div className="h3d-bar"><i /></div>
          <div className="h3d-grid">
            <div><small>Creator</small><b>Asha K.</b></div><div><small>Reward</small><b>₹860</b></div><div><small>Bots removed</small><b>87</b></div>
          </div>
          <div className="h3d-spark" aria-hidden="true">{[18, 30, 24, 40, 36, 52, 48, 66, 60, 78].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div>
        </div>
        <div className="h3d-chip c1"><span className="ok">✓</span>Verified creator</div>
        <div className="h3d-chip c2"><b>+₹860</b> paid by UPI</div>
        <div className="h3d-chip c3"><b>87</b> bot visits filtered</div>
      </div>
      <div className="h3d-arjun">
        <div className="bubble">Hi, I&apos;m <b>Arjun</b>. I built CreatorPayin. Scroll down and I&apos;ll show you how it works.</div>
        <Arjun pose="wave" height={400} eager />
      </div>
    </div>
  );
}
