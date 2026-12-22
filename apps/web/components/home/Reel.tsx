'use client';
import { useEffect, useRef, useState } from 'react';
import { Arjun } from './Arjun';

/** The looping scene (a phone filling with real views, coins flowing to the wallet), shown large just below the hero.
 *  A still shows first and the video fades in once it plays. It loads only when close to the screen, pauses when it
 *  scrolls away, and stays a still for people who turn off motion or save data. Phones get the tall cut. */
export function Reel() {
  const box = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const v = vid.current, b = box.current; if (!v || !b) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || conn?.saveData) return;
    const base = window.matchMedia('(max-width: 900px)').matches ? '/video/hero-loop-mobile' : '/video/hero-loop';
    let loaded = false;
    const playing = () => setOn(true);
    v.addEventListener('playing', playing);
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) { v.pause(); return; }
      if (!loaded) { v.src = v.canPlayType('video/webm; codecs="vp9"') ? `${base}.webm` : `${base}.mp4`; loaded = true; }
      void v.play().catch(() => {});
    }, { rootMargin: '200px 0px' });
    io.observe(b);
    return () => { io.disconnect(); v.removeEventListener('playing', playing); };
  }, []);
  return (
    <div className={`reel${on ? ' on' : ''}`} ref={box}>
      <picture>
        <source media="(max-width: 900px)" srcSet="/scene/hero-scene-mobile.webp" />
        <img src="/scene/hero-scene.webp" alt="" decoding="async" loading="lazy" />
      </picture>
      <video ref={vid} muted playsInline loop preload="none" aria-label="A phone fills up with real views while coins flow into a wallet" />
      <div className="reel-stage">
        <div className="reel-chip c1"><span className="ok">✓</span>Verified creator</div>
        <div className="reel-chip c2"><b>+₹860</b> paid by UPI</div>
        <div className="reel-chip c3"><b>87</b> bot visits filtered</div>
        <div className="reel-bubble">Hi, I&apos;m <b>Arjun</b>.<span className="hide-ph"> I built CreatorPayin.</span> Scroll down and I&apos;ll show you how it works.</div>
        <div className="reel-arjun">
          <Arjun pose="wave" height={500} />
        </div>
      </div>
    </div>
  );
}
