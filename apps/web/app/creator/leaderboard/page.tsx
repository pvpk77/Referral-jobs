'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inr } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Card, Empty, Page } from '@/components/ui';

interface Board { month: string; top: { rank: number; name: string; earnedPaise: number; tasks: number; isMe: boolean }[]; me: null | { rank: number; earnedPaise: number } }

export default function Leaderboard() {
  const b = useApi<Board>('/creator/leaderboard');
  const { run } = useAction();
  const earn = useApi<{ leaderboardOptOut: boolean }>('/creator/earnings');
  const [out, setOut] = useState<boolean | null>(null);
  const hidden = out ?? earn.data?.leaderboardOptOut ?? false;
  return (
    <Page title="Leaderboard" icon="trophy" tone="creator" sub="Top creators by approved earnings this month.">
      <Card className="pad0">
        <Async state={b}>{(d) => d.top.length === 0 ? <Empty title="No earnings yet this month" hint="Finish a task and get it approved to appear here." /> : (
          <div className="col" style={{ gap: 4, padding: 12 }}>
            {d.top.map((r) => (
              <div key={r.rank} className={`lbrow${r.isMe ? ' me' : ''}`}>
                <span className={`rank ${r.rank <= 3 ? `r${r.rank}` : ''}`}>{r.rank}</span><b>{r.name}{r.isMe ? ' (you)' : ''}</b><span className="mut">{r.tasks} {r.tasks === 1 ? 'task' : 'tasks'}</span><div className="sp" /><b>{inr(r.earnedPaise)}</b>
              </div>))}
            {d.me && d.me.rank > d.top.length && <div className="lbrow me"><span className="rank">{d.me.rank}</span><b>You</b><div className="sp" /><b>{inr(d.me.earnedPaise)}</b></div>}
          </div>)}
        </Async>
      </Card>
      <label className="row" style={{ gap: 8 }}>
        <input type="checkbox" checked={hidden} onChange={async (e) => { const v = e.target.checked; setOut(v); await run(() => api('/creator/leaderboard-opt-out', { method: 'PUT', body: { optOut: v } }), v ? 'You are hidden from the leaderboard' : 'You are on the leaderboard'); b.reload(); }} />
        <span>Hide me from the leaderboard</span>
      </label>
    </Page>
  );
}
