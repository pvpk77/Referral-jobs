'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clip } from '@/components/Clip';

const Tick = () => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>;

const SIDES = {
  creator: {
    tab: 'I’m a creator', clip: 'creator-explainer', label: 'Real views fill a phone and coins fly to a wallet',
    title: 'Get paid when your audience shows up',
    points: ['Tasks matched to your niche, with a caption, QR code and WhatsApp share', 'Watch each task’s bar fill live, view by view', 'Paid by UPI or bank transfer on the 25th'],
    cta: 'Join as a creator', href: '/register?as=creator',
  },
  brand: {
    tab: 'I’m a brand', clip: 'brand-explainer', label: 'A megaphone sends out a campaign',
    title: 'Traffic you can trust, paid by delivery',
    points: ['Browse verified creators and request the ones you like', 'Pay only for views delivered. The rest is never spent', 'A GST invoice for every plan and top-up'],
    cta: 'Promote my brand', href: '/register?as=brand',
  },
} as const;
type Side = keyof typeof SIDES;

/** Phones only: one card with a creator / brand switch instead of two long lists. */
export function AudienceSwitch() {
  const [side, setSide] = useState<Side>('creator');
  const s = SIDES[side];
  return (
    <div className="as">
      <div className="as-tabs" role="tablist" aria-label="Who are you?">
        {(Object.keys(SIDES) as Side[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={side === k} className={side === k ? 'on' : ''} onClick={() => setSide(k)}>{SIDES[k].tab}</button>))}
      </div>
      <div className="as-card" key={side}>
        <Clip name={s.clip} loop label={s.label} className={`as-clip as-${side}`} />
        <div className="as-t">
          <h3>{s.title}</h3>
          <ul>{s.points.map((p) => <li key={p}><Tick />{p}</li>)}</ul>
          <Link className="btn lg as-cta" href={s.href}>{s.cta}</Link>
        </div>
      </div>
    </div>
  );
}

const LINKS: [string, string][] = [['#how', 'How it works'], ['#for', 'Who it is for'], ['#delivery', 'Missed targets'], ['#plans', 'Plans'], ['#payouts', 'Payouts'], ['#faq', 'Questions']];

/** Phones only: a menu button in the top bar that opens the section links. */
export function MenuButton() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', k); document.body.style.overflow = 'hidden'; document.documentElement.classList.add('menu-open');
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = ''; document.documentElement.classList.remove('menu-open'); };
  }, [open]);
  return (
    <>
      <button type="button" className="hm-menu" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" aria-hidden="true">{open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</svg>
      </button>
      {mounted && open && createPortal(
        <div className="hm-sheet-scrim" onClick={() => setOpen(false)}>
          <nav className="hm-sheet" aria-label="Sections" onClick={(e) => e.stopPropagation()}>
            {LINKS.map(([h, t]) => <a key={h} href={h} onClick={() => setOpen(false)}>{t}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg></a>)}
            <div className="hm-sheet-cta">
              <Link className="btn lg gold" href="/register?as=creator">Start earning</Link>
              <Link className="btn lg sec" href="/register?as=brand">Promote my brand</Link>
              <Link className="hm-sheet-in" href="/login">Already have an account? <b>Sign in</b></Link>
            </div>
          </nav>
        </div>, document.body)}
    </>
  );
}

/** Phones only: once the hero is gone, a slim bar keeps the two ways in within reach. It hides again near the final call. */
export function StickyJoin() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const hero = document.querySelector('.hm-hero'), end = document.querySelector('.hm-final');
    if (!hero || !end) return;
    let pastHero = false, atEnd = false;
    const io = new IntersectionObserver((es) => {
      for (const e of es) { if (e.target === hero) pastHero = !e.isIntersecting && e.boundingClientRect.top < 0; else atEnd = e.isIntersecting; }
      setShow(pastHero && !atEnd);
    });
    io.observe(hero); io.observe(end);
    return () => io.disconnect();
  }, []);
  return (
    <div className={`hm-stickyjoin${show ? ' on' : ''}`} aria-hidden={!show}>
      <Link className="btn gold" href="/register?as=creator" tabIndex={show ? 0 : -1}>Start earning</Link>
      <Link className="btn glass" href="/register?as=brand" tabIndex={show ? 0 : -1}>Promote my brand</Link>
    </div>
  );
}

/** Lights up `.rv` elements once as they come into view and counts up `[data-count]` numbers. Nothing moves for people
 *  who turn off motion. */
export function Motion() {
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>('.rv, [data-count]');
    const root = document.documentElement;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { els.forEach((e) => e.classList.add('in')); return; }
    root.classList.add('mo');
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      const el = e.target as HTMLElement; el.classList.add('in'); io.unobserve(el);
      if (el.dataset.count) count(el);
    }), { threshold: 0.3 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return null;
}
function count(el: HTMLElement) {
  const to = Number(el.dataset.count), pre = el.dataset.pre ?? '', t0 = performance.now();
  const step = (t: number) => { const k = Math.min(1, (t - t0) / 1400); el.textContent = pre + Math.round(to * (1 - (1 - k) ** 3)).toLocaleString('en-IN'); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

export { Clip };
