'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { inr } from '@/lib/format';
import { useAction, useApi } from '@/lib/hooks';
import { Async, Avatar, Card, Empty, Icon, Page } from '@/components/ui';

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
    <Page title="Leaderboard" icon="trophy" tone="creator" sub="Top creators by approved earnings this month. A friendly race, and a way to see what is possible.">
      <Async state={b}>{(d) => {
        if (d.top.length === 0) return <Card><Empty title="No earnings yet this month" hint="Finish a task and get it approved to appear here. The first approved reward puts you on the board." /></Card>;
        const meRow = d.top.find((r) => r.isMe);
        const myRank = meRow?.rank ?? d.me?.rank;
        const ahead = myRank && myRank > 1 ? d.top.find((r) => r.rank === myRank - 1) : null;
        const myEarned = meRow?.earnedPaise ?? d.me?.earnedPaise ?? 0;
        const [p1, p2, p3] = d.top;
        return (
          <>
            {myRank && (
              <Card><div className="youcard">
                <Avatar role="creator" name={meRow?.name ?? 'You'} size={52} />
                <span className="rk">#{myRank}</span>
                <div style={{ flex: 1, minWidth: 200 }}><b>You are #{myRank} this month with {inr(myEarned)}</b>
                  <div className="mut">{ahead ? `${inr(ahead.earnedPaise - myEarned)} more passes ${ahead.name}.` : myRank === 1 ? 'You are in front. Keep it up.' : 'Keep finishing tasks to climb.'}</div></div>
              </div></Card>)}
            <Card>
              <div className="podium">
                {p2 ? <Pod r={p2} place={2} /> : <span />}
                <Pod r={p1} place={1} />
                {p3 ? <Pod r={p3} place={3} /> : <span />}
              </div>
            </Card>
            {d.top.length > 3 && (
              <Card className="pad0"><div className="col" style={{ gap: 2, padding: 10 }}>
                {d.top.slice(3).map((r) => (
                  <div key={r.rank} className={`lbrow${r.isMe ? ' me' : ''}`}>
                    <span className="rank">{r.rank}</span><Avatar role="creator" name={r.name} size={36} /><b>{r.name}{r.isMe ? ' (you)' : ''}</b><span className="mut">{r.tasks} {r.tasks === 1 ? 'task' : 'tasks'}</span><div className="sp" /><b>{inr(r.earnedPaise)}</b>
                  </div>))}
                {d.me && d.me.rank > d.top.length && <div className="lbrow me"><span className="rank">{d.me.rank}</span><Avatar role="creator" name="You" size={36} /><b>You</b><div className="sp" /><b>{inr(d.me.earnedPaise)}</b></div>}
              </div></Card>)}
          </>);
      }}</Async>
      <label className="row" style={{ gap: 8 }}>
        <input type="checkbox" checked={hidden} onChange={async (e) => { const v = e.target.checked; setOut(v); await run(() => api('/creator/leaderboard-opt-out', { method: 'PUT', body: { optOut: v } }), v ? 'You are hidden from the leaderboard' : 'You are on the leaderboard'); b.reload(); }} />
        <span>Hide me from the leaderboard</span>
      </label>
      <small className="mut" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Icon n="eye" />Only your first name, earnings and task count are shown to other creators.</small>
    </Page>
  );
}
