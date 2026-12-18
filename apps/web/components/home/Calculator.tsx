'use client';
import { useState } from 'react';
import { Progress } from '@/components/ui';
import { inr, num } from '@/lib/format';

const TARGET = 1000, REWARD = 22000, BUDGET = 30000, MIN_PCT = 30;

/** Mirrors the platform's settlement rule so creators and brands can see what a missed target means before they commit. */
export function Calculator() {
  const [views, setViews] = useState(600);
  const fraction = Math.min(1, views / TARGET);
  const pct = Math.floor(fraction * 100);
  const below = pct < MIN_PCT;
  const creator = below ? 0 : Math.floor(REWARD * fraction);
  const brandPays = Math.floor(BUDGET * fraction);
  const refund = BUDGET - brandPays;
  const verdict = views >= TARGET ? 'Target reached. The creator earns the full reward.'
    : below ? `Under ${MIN_PCT}% delivered. The creator earns nothing and their reliability score drops.`
    : 'The reward is cut in proportion to the views delivered.';
  return (
    <div className="hm-calc dark">
      <label htmlFor="calc-views" className="hm-calc-label">Eligible views delivered by the deadline</label>
      <div className="hm-calc-views"><b className="num">{num(views)}</b><span>of {num(TARGET)}</span></div>
      <input id="calc-views" type="range" min={0} max={TARGET} step={10} value={views} onChange={(e) => setViews(Number(e.target.value))} aria-describedby="calc-verdict" />
      <div className="hm-calc-presets" role="group" aria-label="Quick values">
        {[1000, 600, 300, 200].map((v) => <button key={v} type="button" className={views === v ? 'on' : ''} onClick={() => setViews(v)}>{num(v)}</button>)}
      </div>
      <Progress pct={pct} mark={MIN_PCT} />
      <p id="calc-verdict" className="hm-calc-verdict" aria-live="polite">{verdict}</p>
      <dl className="hm-calc-out">
        <div><dt>Creator earns</dt><dd className="num">{inr(creator)}</dd><small>of {inr(REWARD)}</small></div>
        <div><dt>Brand pays</dt><dd className="num">{inr(brandPays)}</dd><small>of {inr(BUDGET)} budget</small></div>
        <div><dt>Back to the brand</dt><dd className="num">{inr(refund)}</dd><small>returned to the wallet</small></div>
      </dl>
    </div>
  );
}
