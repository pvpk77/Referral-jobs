'use client';
import { useEffect, useRef, useState } from 'react';

/** The hero: one phone running an example CreatorPayin task. Real views count up, bots and repeat visits are caught and
 *  labelled, the bar fills, and the reward is sent by UPI. A small card shows the same campaign from the brand's side.
 *  Everything is drawn in code. It plays only while on screen, and holds the finished state for reduced motion. */

const TARGET = 1000, START = 380, REWARD = 860, BUDGET = 1200, START_FILTERED = 61;
type Kind = 'ok' | 'repeat' | 'bot';
interface Visit { id: number; kind: Kind; where: string }
const CITIES = ['Pune', 'Mumbai', 'Nagpur', 'Nashik', 'Hyderabad', 'Bengaluru', 'Indore', 'Kolhapur', 'Thane', 'Aurangabad'];
const VIA = ['WhatsApp', 'Instagram', 'WhatsApp', 'QR code', 'Instagram story'];
// A fixed, repeating pattern so the demo looks the same every time: mostly real visits, now and then a repeat or a bot.
const PATTERN: Kind[] = ['ok', 'ok', 'ok', 'bot', 'ok', 'ok', 'repeat', 'ok', 'ok', 'ok', 'ok', 'bot', 'ok', 'ok', 'repeat', 'ok'];
const TICK_MS = 420, HOLD_MS = 4200;
const inr = (n: number) => Math.round(n).toLocaleString('en-IN');

export function HeroDemo() {
  const box = useRef<HTMLDivElement>(null);
  const [counted, setCounted] = useState(START);
  const [filtered, setFiltered] = useState(START_FILTERED);
  const [feed, setFeed] = useState<Visit[]>([]);
  const [done, setDone] = useState(false);
  const [paid, setPaid] = useState(false);
  const [live, setLive] = useState(false);
  const n = useRef(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCounted(TARGET); setFiltered(214); setDone(true); setPaid(true);
      setFeed([{ id: 3, kind: 'ok', where: 'Pune · WhatsApp' }, { id: 2, kind: 'bot', where: 'Data centre' }, { id: 1, kind: 'ok', where: 'Nashik · Instagram' }]);
      return;
    }
    const el = box.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setLive(!!e?.isIntersecting && !document.hidden), { threshold: 0.25 });
    const vis = () => setLive(!document.hidden && el.getBoundingClientRect().bottom > 0 && el.getBoundingClientRect().top < innerHeight);
    io.observe(el); document.addEventListener('visibilitychange', vis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, []);

  useEffect(() => {
    if (!live) return;
    if (done) {
      const a = window.setTimeout(() => setPaid(true), 700);
      const b = window.setTimeout(() => { setDone(false); setPaid(false); setCounted(START); setFiltered(START_FILTERED); setFeed([]); }, HOLD_MS);
      return () => { window.clearTimeout(a); window.clearTimeout(b); };
    }
    const id = window.setInterval(() => {
      const i = n.current++;
      const kind = PATTERN[i % PATTERN.length]!;
      const city = CITIES[(i * 7) % CITIES.length]!;
      const v: Visit = { id: i, kind, where: kind === 'bot' ? 'Data centre' : `${city} · ${VIA[i % VIA.length]}` };
      setFeed((f) => [v, ...f].slice(0, 4));
      if (kind === 'ok') setCounted((c) => { const next = Math.min(TARGET, c + 31 + ((i * 13) % 17)); if (next >= TARGET) setDone(true); return next; });
      else setFiltered((x) => x + 3 + (i % 4));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [live, done]);

  const pct = counted / TARGET;
  const earning = pct >= 0.3 ? REWARD * pct : 0;
  const R = 34, C = 2 * Math.PI * R;
  return (
    <div className="hd" ref={box} role="img" aria-label="Example: a creator's task on CreatorPayin. Real views count up live, bots and repeat visits are filtered out, and when the target is reached the ₹860 reward is sent by UPI.">
      <div className="hd-phone" aria-hidden="true">
        <div className="hd-screen">
          <div className="hd-status"><b>9:41</b><span><i /><i /><i /></span></div>
          <div className="hd-top"><span className="hd-logo"><i /><i /><i /></span>My task<em className={done ? 'gold' : ''}><s />{done ? 'Target reached' : 'Live'}</em></div>
          <div className={`hd-task${done ? ' done' : ''}`}>
            <div className="hd-task-h">
              <svg className="hd-ring" viewBox="0 0 80 80"><circle cx="40" cy="40" r={R} className="bg" /><circle cx="40" cy="40" r={R} className="fg" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - pct) }} /></svg>
              <b className="hd-pct">{Math.floor(pct * 100)}<small>%</small></b>
              <div><small>Northwind Careers</small><h4>Walk-in drive in Pune</h4></div>
            </div>
            <div className="hd-nums">
              <div><small>Real views</small><b>{inr(counted)}<i>/ {inr(TARGET)}</i></b></div>
              <div><small>Filtered out</small><b className="m">{inr(filtered)}</b></div>
            </div>
            <div className="hd-earn"><span>Earning <b>₹{inr(earning)}</b></span><span>₹{inr(REWARD)} at 100%</span></div>
          </div>
          <div className="hd-feed-h">Live visits<span>one per person per day</span></div>
          <ul className="hd-feed">
            {feed.map((v) => (
              <li key={v.id} className={`k-${v.kind}`}>
                <i>{v.kind === 'ok' ? '✓' : v.kind === 'bot' ? '✕' : '↺'}</i>
                <span>{v.kind === 'ok' ? 'New visitor' : v.kind === 'bot' ? 'Bot' : 'Same person again'}<small>{v.kind === 'repeat' ? 'Already counted today' : v.where}</small></span>
                <em>{v.kind === 'ok' ? '+1' : 'Not counted'}</em>
              </li>))}
          </ul>
          <div className={`hd-paid${paid ? ' on' : ''}`}><span className="c">₹</span><div><b>₹{inr(REWARD)} sent to your UPI</b><small>asha***@okhdfc · reward approved</small></div></div>
        </div>
      </div>
      <div className="hd-brand" aria-hidden="true">
        <small>Northwind Careers sees</small>
        <div className="hd-brand-row"><span>Real views</span><b>{inr(counted)}</b></div>
        <div className="hd-brand-row"><span>Bots and repeats</span><b className="m">{inr(filtered)} filtered</b></div>
        <div className="hd-brand-bar"><i style={{ width: `${pct * 100}%` }} /></div>
        <div className="hd-brand-row tot"><span>Charged so far</span><b>₹{inr(BUDGET * pct)}<i> of ₹{inr(BUDGET)}</i></b></div>
      </div>
    </div>
  );
}
