'use client';
import Link from 'next/link';
import { useState } from 'react';

const Tick = () => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>;

/** What a creator sees: their task filling with real views, ready to share. Drawn in code; the bar fills once on view. */
function CreatorPreview() {
  return (
    <div className="au-pv au-pv-cr rv" aria-hidden="true">
      <div className="pv-who"><span className="pv-av">AK</span><span><b>Asha Kumar</b><small>Pune · Jobs, Tech</small></span><em>✓ Verified</em></div>
      <div className="pv-task">
        <small>Northwind Careers</small>
        <b>Walk-in drive in Pune</b>
        <div className="pv-bar"><i /></div>
        <div className="pv-row"><span><b>730</b> of 1,000 real views</span><span className="g">₹628 earned</span></div>
      </div>
      <div className="pv-share"><span className="wa">WhatsApp</span><span>Instagram</span><span>QR code</span></div>
      <div className="pv-paid"><span className="c">₹</span><span><b>₹860 sent to your UPI</b><small>on the 25th, after the target</small></span></div>
    </div>
  );
}

/** What a brand sees: the campaign report, with what was counted, what was filtered and what it cost. */
function BrandPreview() {
  const days = [18, 34, 52, 61, 74, 88, 100];
  return (
    <div className="au-pv au-pv-br rv" aria-hidden="true">
      <div className="pv-h"><span><small>Campaign report</small><b>Walk-in drive in Pune</b></span><em>Finished</em></div>
      <div className="pv-stats">
        <div><small>Real views</small><b>1,000</b></div>
        <div><small>Filtered out</small><b className="m">214</b></div>
        <div><small>Charged</small><b>₹1,200</b></div>
      </div>
      <div className="pv-chart">{days.map((h, i) => <i key={i} style={{ ['--h' as string]: `${h}%`, ['--d' as string]: `${i * 70}ms` }} />)}</div>
      <div className="pv-by"><span className="pv-av">AK</span><span>Shared by <b>Asha Kumar</b></span><em>Receipt ready</em></div>
    </div>
  );
}

const SIDES = {
  creator: {
    tab: 'I’m a creator', h: 'For creators', sub: 'Get paid when your audience shows up.', Preview: CreatorPreview,
    points: ['Tasks matched to your niche, with a ready caption, link and QR code', 'Watch every real view arrive, live', 'Paid by UPI or bank transfer on the 25th'],
    cta: 'Join as a creator', href: '/register?as=creator', btn: 'gold',
  },
  brand: {
    tab: 'I’m a brand', h: 'For brands', sub: 'Traffic you can trust, paid by delivery.', Preview: BrandPreview,
    points: ['Browse verified creators and request the ones you like', 'See real views, filtered traffic and who delivered them', 'Pay only for views delivered, with a receipt for every payment'],
    cta: 'Promote my brand', href: '/register?as=brand', btn: 'em',
  },
} as const;
type Side = keyof typeof SIDES;

/** Who it is for: both sides next to each other on wide screens, and a switch between them on phones. */
export function Audience() {
  const [side, setSide] = useState<Side>('creator');
  return (
    <div className="au">
      <div className="au-tabs" role="tablist" aria-label="Who are you?">
        {(Object.keys(SIDES) as Side[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={side === k} className={side === k ? 'on' : ''} onClick={() => setSide(k)}>{SIDES[k].tab}</button>))}
      </div>
      <div className="au-grid">
        {(Object.keys(SIDES) as Side[]).map((k) => {
          const s = SIDES[k]; const P = s.Preview;
          return (
            <article key={k} className={`au-card au-${k}${side === k ? ' on' : ''}`}>
              <P />
              <div className="au-t">
                <h3>{s.h}</h3>
                <p>{s.sub}</p>
                <ul>{s.points.map((t) => <li key={t}><Tick />{t}</li>)}</ul>
                <Link className={`btn lg au-cta ${s.btn}`} href={s.href}>{s.cta}</Link>
              </div>
            </article>);
        })}
      </div>
    </div>
  );
}
