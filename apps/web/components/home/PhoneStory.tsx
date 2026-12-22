'use client';
import { useEffect, useRef, useState } from 'react';
import { Clip } from '@/components/Clip';

/** Which short loop plays for each step. Swap a name here when a new clip arrives (see the home page prompts doc). */
const STEPS: { who: 'Brand' | 'CreatorPayin' | 'Creator'; title: string; say: string; clip: string; label: string }[] = [
  { who: 'Brand', title: 'A brand makes an offer', say: 'It asks for real views and names a price. The money waits in its wallet, reserved.', clip: 'brand-explainer', label: 'A megaphone sends out the campaign' },
  { who: 'CreatorPayin', title: 'We check it and pick a creator', say: 'Our team reviews every offer, then matches one verified creator whose audience fits.', clip: 'intro/intro-creator-2', label: 'A task card lands on Arjun’s phone' },
  { who: 'Creator', title: 'The creator shares one link', say: 'A personal link, a ready caption and a QR code. One tap shares it on WhatsApp or Instagram.', clip: 'intro/intro-creator-3', label: 'Arjun shares a link to his channels' },
  { who: 'CreatorPayin', title: 'Only real views count', say: 'Bots, repeat visits and other countries are left out. The bar fills live for both sides.', clip: 'intro/intro-creator-4', label: 'Real visitors pass the shield, bots bounce off' },
  { who: 'Creator', title: 'The creator gets paid', say: 'At the target, the reward lands in the wallet and goes out by UPI on the 25th.', clip: 'intro/intro-creator-5', label: 'Coins pour into the wallet and on to the bank' },
  { who: 'Brand', title: 'The brand pays only for what arrived', say: 'Short of the target? The brand is charged only for the views it got. The rest stays in its wallet.', clip: 'pay-success-loop', label: 'Coins drop back into a green wallet' },
];
const STEP_MS = 7000;
const GAP = 12;
/** Distance from one card to the next: the card's width plus the gap between cards. */
const pitch = (t: HTMLElement) => ((t.firstElementChild as HTMLElement | null)?.offsetWidth ?? t.clientWidth) + GAP;

/** Phones only: the six steps as swipeable story cards. Each card plays its loop while it is on screen; the cards move on by
 *  themselves while the section is in view, and stop for a while after the person swipes or taps. */
export function PhoneStory() {
  const track = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  const [seen, setSeen] = useState(false);
  const idle = useRef(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setAuto(false);
    const el = box.current; if (!el) return;
    const io = new IntersectionObserver(([e]) => setSeen(!!e?.isIntersecting), { threshold: 0.5 });
    io.observe(el); return () => io.disconnect();
  }, []);

  useEffect(() => {
    const t = track.current; if (!t) return;
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setI(Math.max(0, Math.min(STEPS.length - 1, Math.round(t.scrollLeft / pitch(t)))))); };
    t.addEventListener('scroll', on, { passive: true });
    return () => { t.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    if (!auto || !seen) return;
    const id = window.setTimeout(() => go(i + 1 >= STEPS.length ? 0 : i + 1, false), STEP_MS);
    return () => window.clearTimeout(id);
  }, [i, auto, seen]);

  const go = (n: number, byHand = true) => {
    const t = track.current; if (!t) return;
    t.scrollTo({ left: n * pitch(t), behavior: 'smooth' });
    if (byHand) pause();
  };
  const pause = () => {
    setAuto(false); window.clearTimeout(idle.current);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) idle.current = window.setTimeout(() => setAuto(true), 15000);
  };

  return (
    <div className="ps" ref={box}>
      <div className="ps-bars" role="tablist" aria-label="Steps">
        {STEPS.map((s, n) => (
          <button key={s.title} type="button" role="tab" aria-selected={n === i} aria-label={`Step ${n + 1}: ${s.title}`} onClick={() => go(n)}
            className={n < i ? 'done' : n === i ? (auto && seen ? 'now run' : 'now') : ''}>
            <i style={{ ['--d' as string]: `${STEP_MS}ms` }} />
          </button>))}
      </div>
      <div className="ps-track" ref={track} onTouchStart={pause} onPointerDown={pause}>
        {STEPS.map((s, n) => (
          <article key={s.title} className="ps-card" aria-roledescription="slide" aria-label={`${n + 1} of ${STEPS.length}`}>
            <Clip name={s.clip} loop label={s.label} className="ps-clip" />
            <div className="ps-t">
              <span className={`ps-who w-${s.who === 'CreatorPayin' ? 'cp' : s.who.toLowerCase()}`}><b>{n + 1}</b>{s.who}</span>
              <h3>{s.title}</h3>
              <p>{s.say}</p>
            </div>
          </article>))}
      </div>
      <div className="ps-nav">
        <button type="button" className="ps-arrow" aria-label="Previous step" disabled={i === 0} onClick={() => go(i - 1)}><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" /></svg></button>
        <span>{i + 1} of {STEPS.length}</span>
        <button type="button" className="ps-arrow" aria-label="Next step" disabled={i === STEPS.length - 1} onClick={() => go(i + 1)}><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" /></svg></button>
      </div>
    </div>
  );
}
