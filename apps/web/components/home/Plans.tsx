'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { inr } from '@/lib/format';
import { Ico3, type Icon3D } from '@/components/ui';

/** Cheapest to dearest: a first flight, steady growth, the trophy. */
const PLAN_ICON: Icon3D[] = ['plane', 'chart', 'trophy'];

interface Plan { id: string; name: string; pricePaise: number; validityMonths: number; campaignLimit: number | null }

/** Plans come from the platform, so the page always shows whatever the admin has configured. */
export function Plans() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => { api<{ plans: Plan[] }>('/plans').then((r) => setPlans(r.plans)).catch(() => setPlans([])); }, []);
  // On phones the plans sit side by side as swipe cards; start on the recommended middle one.
  useEffect(() => {
    const r = row.current; if (!r || !plans || plans.length < 3 || !window.matchMedia('(max-width: 900px)').matches) return;
    const c = r.children[1] as HTMLElement | undefined; if (c) r.scrollLeft = c.offsetLeft - (r.clientWidth - c.clientWidth) / 2;
  }, [plans]);
  if (plans === null) return <div className="hm-plans" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="hm-plan hm-skel" />)}</div>;
  if (!plans.length) return <p className="mut">Plans will be listed here soon. <Link href="/register?as=brand" className="hm-link">Register your brand</Link> and we will be in touch.</p>;
  return (
    <div className="hm-plans" ref={row}>
      {plans.map((p, i) => (
        <article key={p.id} className={`hm-plan${plans.length === 3 && i === 1 ? ' hm-pick' : ''}`}>
          {plans.length === 3 && i === 1 && <span className="hm-plan-tag">Recommended</span>}
          <Ico3 n={PLAN_ICON[i] ?? 'gift'} size={60} />
          <h3>{p.name}</h3>
          <p className="hm-plan-price num">{inr(p.pricePaise)}</p>
          <p className="mut">becomes {inr(p.pricePaise)} of campaign credit</p>
          <ul>
            <li>{p.campaignLimit === null ? 'Unlimited campaigns' : `Up to ${p.campaignLimit} campaigns`}</li>
            <li>Valid for {p.validityMonths} months</li>
            <li>Upgrade any time by paying the difference</li>
          </ul>
          <Link className="btn sec" href="/register?as=brand">Start with {p.name}</Link>
        </article>
      ))}
    </div>
  );
}
