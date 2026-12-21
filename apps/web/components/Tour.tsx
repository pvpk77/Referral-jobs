'use client';
/* A short welcome tour: Arjun acts out how the platform works, one clip per step, with our own captions. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMe } from './Shell';
import { Icon } from './ui';

export interface TourStep { clip: string; title: string; text: string }
type TourRole = 'creator' | 'brand';

/** Clips live in /video/intro. A role with no steps has no tour yet. */
export const TOURS: Record<TourRole, { steps: TourStep[]; done: string }> = {
  creator: {
    done: 'Start earning',
    steps: [
      { clip: 'intro-creator-1', title: 'Welcome to CreatorPayin', text: 'Brands pay you to share their campaigns with your audience.' },
      { clip: 'intro-creator-2', title: 'Tasks come to you', text: 'We match you with campaigns that fit your channel. You get a notification when one arrives.' },
      { clip: 'intro-creator-3', title: 'Share your link', text: 'Post your link on your channels. One tap opens your phone’s share sheet.' },
      { clip: 'intro-creator-4', title: 'Only real views count', text: 'Every real visitor fills your bar. Bots and repeat visits never count.' },
      { clip: 'intro-creator-5', title: 'Get paid', text: 'Reach the target, claim your reward, and withdraw it to your bank on payout days.' },
    ],
  },
  brand: { done: 'Create a campaign', steps: [] },
};

const seenKey = (role: string, id: string) => `rj:tour:${role}:${id}`;
/** Off until version 2: the clips and captions stay ready, nothing opens or shows a button. */
export const TOURS_ENABLED = false;
export const hasTour = (role?: string | null) => TOURS_ENABLED && !!role && (TOURS[role as TourRole]?.steps.length ?? 0) > 0;

/** Opens the tour once on a person's first visit, and on demand after that. */
export function useTour(role: TourRole) {
  const { me } = useMe();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!me || !hasTour(role)) return;
    // Automated browsers (tests, screenshots) never get the tour on their own.
    if (typeof navigator !== 'undefined' && (navigator as Navigator & { webdriver?: boolean }).webdriver) return;
    try { if (localStorage.getItem(seenKey(role, me.id))) return; } catch { return; }
    const t = setTimeout(() => setOpen(true), 700);
    return () => clearTimeout(t);
  }, [me, role]);
  const close = useCallback(() => {
    setOpen(false);
    try { if (me) localStorage.setItem(seenKey(role, me.id), '1'); } catch { /* storage blocked */ }
  }, [me, role]);
  return { open, show: () => setOpen(true), close, available: hasTour(role) };
}

/** The "How it works" button that replays the tour. */
export const TourButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="btn sec sm tour-btn" onClick={onClick}><span className="tb-play" aria-hidden="true" />How it works</button>
);

export function Tour({ role, onClose }: { role: TourRole; onClose: () => void }) {
  const { steps, done } = TOURS[role];
  const [i, setI] = useState(0);
  const [pct, setPct] = useState(0);
  const [paused, setPaused] = useState(false);
  const v = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const step = steps[i]!;
  const last = i === steps.length - 1;

  const go = useCallback((n: number) => { if (n < 0) return; if (n >= steps.length) { onClose(); return; } setI(n); setPct(0); setPaused(false); }, [steps.length, onClose]);

  const toggle = () => { const el = v.current; if (!el) return; if (el.paused) { void el.play(); setPaused(false); } else { el.pause(); setPaused(true); } };

  useEffect(() => {
    const el = v.current; if (!el) return;
    el.currentTime = 0;
    if (!reduce) void el.play().catch(() => setPaused(true));
  }, [i, reduce]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(i + 1);
      else if (e.key === 'ArrowLeft') go(i - 1);
      else if (e.key === ' ') { e.preventDefault(); toggle(); }
    };
    window.addEventListener('keydown', key);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    box.current?.focus();
    return () => { window.removeEventListener('keydown', key); document.body.style.overflow = prev; };
  });


  return createPortal(
    <div className="tour" role="dialog" aria-modal="true" aria-label="How CreatorPayin works" onClick={onClose}>
      <div className="tour-card" ref={box} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="tour-bars" aria-hidden="true">{steps.map((_, k) => <i key={k}><b style={{ width: `${k < i ? 100 : k === i ? pct : 0}%` }} /></i>)}</div>
        <button type="button" className="tour-x" onClick={onClose} aria-label="Close the tour"><Icon n="x" /></button>
        <div className="tour-media">
          <video key={step.clip} ref={v} muted playsInline preload="auto" poster={`/video/intro/${step.clip}.webp`} src={`/video/intro/${step.clip}.mp4`}
            onTimeUpdate={(e) => { const el = e.currentTarget; if (el.duration) setPct(Math.min(100, (el.currentTime / el.duration) * 100)); }}
            onEnded={() => { setPct(100); if (!last) setTimeout(() => go(i + 1), 350); else setPaused(true); }} />
          <button type="button" className="tour-tap prev" aria-label="Previous step" onClick={() => go(i - 1)} disabled={i === 0} />
          <button type="button" className="tour-tap next" aria-label={paused ? 'Play' : 'Pause'} onClick={toggle} />
          {paused && <span className="tour-paused" aria-hidden="true"><span className="tb-play big" /></span>}
          {steps[i + 1] && <link rel="preload" as="video" href={`/video/intro/${steps[i + 1]!.clip}.mp4`} />}
        </div>
        <div className="tour-body">
          <small>Step {i + 1} of {steps.length}</small>
          <h2 key={`t${i}`}>{step.title}</h2>
          <p key={`p${i}`}>{step.text}</p>
        </div>
        <div className="tour-nav">
          <button type="button" className="btn sec" onClick={() => go(i - 1)} disabled={i === 0}>Back</button>
          <button type="button" className="linkbtn" onClick={onClose}>{last ? 'Close' : 'Skip the tour'}</button>
          <button type="button" className={`btn${last ? ' gold' : ''}`} onClick={() => go(i + 1)}>{last ? done : 'Next'}{!last && <Icon n="chev" />}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
