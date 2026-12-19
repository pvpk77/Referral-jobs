'use client';
import Link from 'next/link';
import { Icon } from './ui';

export interface CreatorProfile { displayName: string; phone: string | null; city?: string | null; niches?: string[]; channels?: { url: string }[]; audienceNotes?: string | null; avgViews?: number | null; languages?: string[]; hasPan?: boolean }
export interface Check { key: string; label: string; ok: string; done: boolean; href: string }

/** What a complete creator profile looks like. Drives the meter on Profile and the empty state on Home. */
export function profileChecks(p: CreatorProfile, hasPayout: boolean): Check[] {
  return [
    { key: 'phone', ok: 'Phone number added', label: 'Add your phone number', done: !!p.phone?.trim(), href: '/creator/profile' },
    { key: 'channel', ok: 'Channel linked', label: 'Add a channel with its link', done: (p.channels ?? []).some((c) => c.url?.trim()), href: '/creator/profile' },
    { key: 'niches', ok: 'Topics chosen', label: 'Pick what you post about', done: (p.niches ?? []).length > 0, href: '/creator/profile' },
    { key: 'views', ok: 'Average views added', label: 'Tell us your average views', done: !!p.avgViews, href: '/creator/profile' },
    { key: 'audience', ok: 'Audience described', label: 'Describe your audience', done: !!p.audienceNotes?.trim(), href: '/creator/profile' },
    { key: 'payout', ok: 'Payout details saved', label: 'Save where we pay you', done: hasPayout, href: '/creator/payouts' },
  ];
}

export const completeness = (c: Check[]) => Math.round((c.filter((x) => x.done).length * 100) / c.length);

export function ChecklistView({ checks }: { checks: Check[] }) {
  return (
    <ul className="checks">
      {checks.map((c) => (
        <li key={c.key} className={c.done ? 'done' : ''}>
          <span className="ck"><Icon n={c.done ? 'check' : 'plus'} /></span>
          {c.done ? <span>{c.ok}</span> : <Link href={c.href}>{c.label}</Link>}
        </li>))}
    </ul>
  );
}
