'use client';
import { useEffect, useState } from 'react';
import { Progress } from '@/components/ui';
import { inr, num } from '@/lib/format';

const TARGET = 1000;
const FINAL = 612;

/** A live example of the product's core object: one task, one creator, a bar that fills as eligible views arrive. */
export function HeroBlock() {
  const [views, setViews] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setViews(FINAL); return; }
    let raf = 0; const t0 = performance.now() + 250;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / 1800));
      setViews(Math.round(FINAL * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <figure className="hm-block" aria-label="Example task with progress">
      <div className="hm-block-top">
        <span className="pill info">Example task</span>
        <span className="mut">Closes in 6 days</span>
      </div>
      <h2 className="hm-block-title">Hiring: customer support team</h2>
      <p className="mut">Northwind Careers · careers page promotion</p>
      <div className="hm-block-who"><span className="ava" aria-hidden="true">AK</span><span>Assigned to <b>Asha K.</b></span><code>/r/x7k2m9a</code></div>
      <div className="hm-block-count">
        <b className="num">{num(views)}</b>
        <span className="mut">of {num(TARGET)} eligible views</span>
      </div>
      <Progress pct={(views / TARGET) * 100} />
      <dl className="hm-block-facts">
        <div><dt>Reward</dt><dd>{inr(22000)}</dd></div>
        <div><dt>Visits so far</dt><dd className="num">640</dd></div>
        <div><dt>Counted</dt><dd className="num">{Math.round((612 / 640) * 100)}%</dd></div>
      </dl>
      <button className="btn" disabled>Claim reward at {num(TARGET)} views</button>
    </figure>
  );
}
