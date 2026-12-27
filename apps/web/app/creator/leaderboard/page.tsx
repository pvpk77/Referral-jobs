'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inr } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Empty, Icon, Ico3, Page } from '@/components/ui';
import { istDate } from '@/components/live';

interface Row { rank: number; name: string; earnedPaise: number; tasks: number; isMe: boolean }
interface Board { month: string; top: Row[]; me: null | { rank: number; earnedPaise: number } }

const Pod = ({ r, place }: { r: Row; place: 1 | 2 | 3 }) => (
  <div className={`pod p${place}`}>
    <div className="wrap"><Avatar role="creator" name={r.name} size={place === 1 ? 72 : 58} /><span className="medal">{place}</span></div>
    <b>{r.name}{r.isMe ? ' (you)' : ''}</b>
    <span className="strong">{inr(r.earnedPaise)}</span>
    <small className="mut">{r.tasks} {r.tasks === 1 ? 'task' : 'tasks'}</small>
    <div className="base">{place}</div>
  </div>
);

export default function Leaderboard() {
  const b = useApi<Board>('/creator/leaderboard');
  const { run } = useAction();
  const earn = useApi<{ leaderboardOptOut: boolean }>('/creator/earnings');
  const [out, setOut] = useState<boolean | null>(null);
  const hidden = out ?? earn.data?.leaderboardOptOut ?? false;
  return (
    <Page title="Leaderboard" icon="trophy" tone="creator">
      <div className="dxp t-cr" style={{ gap: 16 }}><Async state={b}>{(d) => {
        if (d.top.length === 0) return <Card><Empty title="No earnings yet this month" hint="Finish a task and get it approved to appear here. The first approved reward puts you on the board." /></Card>;
        const meRow = d.top.find((r) => r.isMe);
        const myRank = meRow?.rank ?? d.me?.rank;
        const ahead = myRank && myRank > 1 ? d.top.find((r) => r.rank === myRank - 1) : null;
        const myEarned = meRow?.earnedPaise ?? d.me?.earnedPaise ?? 0;
        const [p1, p2, p3] = d.top;
        return (
          <>
            {myRank && (
              <section className="dx-pulse isl lb-hero" aria-label="Your place this month">
                <div className="lb-top">
                  <Ico3 n="trophy" size={64} />
                  <div><span className="dp-l">Your place in {istDate(`${d.month}-15T12:00:00+05:30`, { month: 'long' })}</span><div className="dp-big">#{myRank}</div>
                    <span className="dp-s">{inr(myEarned)} earned{d.top.length > 1 ? `, out of ${d.top.length} creators on the board` : ''}</span></div>
                </div>
                {ahead ? (
                  <div className="lb-chase">
                    <div className="lb-ct"><span>You <b>{inr(myEarned)}</b></span><span>{ahead.name.replace(/\.$/, '')} <b>{inr(ahead.earnedPaise)}</b></span></div>
                    <div className="lb-bar"><i style={{ width: `${Math.max(4, Math.min(100, (myEarned / Math.max(1, ahead.earnedPaise)) * 100))}%` }} /></div>
                    <small>{inr(ahead.earnedPaise - myEarned + 100)} more in approved rewards moves you to #{myRank - 1}</small>
                  </div>) : <div className="lb-chase"><small>{myRank === 1 ? 'You are in front this month. Keep finishing tasks to stay there.' : 'Keep finishing tasks to climb.'}</small></div>}
              </section>)}
            {d.top.length >= 3 && (
              <Card>
                <div className="podium">
                  <Pod r={p2!} place={2} />
                  <Pod r={p1!} place={1} />
                  <Pod r={p3!} place={3} />
                </div>
              </Card>)}
            {(d.top.length < 3 || d.top.length > 3) && (
              <Card className="pad0"><div className="col" style={{ gap: 2, padding: 10 }}>
                {(d.top.length < 3 ? d.top : d.top.slice(3)).map((r) => (
                  <div key={r.rank} className={`lbrow${r.isMe ? ' me' : ''}`}>
                    <span className="rank">{r.rank}</span><Avatar role="creator" name={r.name} size={36} /><b>{r.name}{r.isMe ? ' (you)' : ''}</b><span className="mut">{r.tasks} {r.tasks === 1 ? 'task' : 'tasks'}</span><div className="sp" /><b>{inr(r.earnedPaise)}</b>
                  </div>))}
                {d.me && d.me.rank > d.top.length && <div className="lbrow me"><span className="rank">{d.me.rank}</span><Avatar role="creator" name="You" size={36} /><b>You</b><div className="sp" /><b>{inr(d.me.earnedPaise)}</b></div>}
              </div></Card>)}
          </>);
      }}</Async></div>
      <label className="row" style={{ gap: 8 }}>
        <input type="checkbox" checked={hidden} onChange={async (e) => { const v = e.target.checked; setOut(v); await run(() => api('/creator/leaderboard-opt-out', { method: 'PUT', body: { optOut: v } }), v ? 'You are hidden from the leaderboard' : 'You are on the leaderboard'); b.reload(); }} />
        <span>Hide me from the leaderboard</span>
      </label>
      <small className="mut" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Icon n="eye" />Only your first name, earnings and task count are shown to other creators.</small>
    </Page>
  );
}
