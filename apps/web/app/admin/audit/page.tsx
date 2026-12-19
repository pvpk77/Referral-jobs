'use client';
import { useState } from 'react';
import { date, dateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Icon, Page } from '@/components/ui';
import { describeAction, PersonLink } from '@/components/adminbits';

interface A { id: number; action: string; entity: string; entityId: string | null; reason: string | null; before: unknown; after: unknown; at: string; actor: string | null; target: string | null; targetUserId: string | null; targetRole: 'creator' | 'brand' | null }
const show = (v: unknown) => v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v);

export default function Audit() {
  const a = useApi<A[]>('/admin/audit');
  const [q, setQ] = useState('');
  return (
    <Page title="Audit log" icon="list" tone="work">
      <div className="filters"><label style={{ position: 'relative', flex: 1 }}><span style={{ position: 'absolute', left: 12, top: 11, color: 'var(--mut)' }}><Icon n="search" /></span>
        <input className="in" style={{ paddingLeft: 40 }} placeholder="Search by person, action or reason" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
      <Async state={a}>{(all) => {
        const n = q.trim().toLowerCase();
        const rows = all.filter((r) => !n || `${r.actor ?? ''} ${r.target ?? ''} ${r.reason ?? ''} ${r.action} ${describeAction(r.action).verb}`.toLowerCase().includes(n));
        if (rows.length === 0) return <Card><Empty title={n ? 'Nothing matches' : 'Nothing recorded yet'} /></Card>;
        const days: [string, A[]][] = [];
        for (const r of rows) { const d = date(r.at); const last = days[days.length - 1]; if (last && last[0] === d) last[1].push(r); else days.push([d, [r]]); }
        return days.map(([d, items]) => (
          <section key={d}><h3 className="day">{d}</h3>
            <Card className="pad0"><div className="feed" style={{ padding: '0 18px' }}>{items.map((r) => { const x = describeAction(r.action); const isSetting = r.entity === 'setting'; return (
              <div key={r.id} className="fi"><span className={`ic2 ac-${x.icon}`}><Icon n={x.icon} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row wrap" style={{ gap: 8 }}><b>{r.actor ?? 'System'}</b><span>{x.verb}</span>
                    {r.targetUserId && r.targetRole ? <PersonLink id={r.targetUserId} role={r.targetRole} name={r.target ?? 'Account'} size={24} /> : r.target ? <b>{r.target}</b> : null}</div>
                  {r.reason && <q>{r.reason}</q>}
                  {isSetting && <small className="mut" style={{ display: 'block' }}>{show((r.before as { value?: unknown } | null)?.value ?? r.before)} → {show((r.after as { value?: unknown } | null)?.value ?? r.after)}</small>}
                </div>
                <small className="mut nowrap">{dateTime(r.at).split(',').pop()?.trim()}</small>
              </div>); })}</div></Card></section>));
      }}</Async>
    </Page>
  );
}
