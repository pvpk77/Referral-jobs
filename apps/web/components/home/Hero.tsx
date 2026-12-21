'use client';
import { useEffect, useRef, useState } from 'react';
import { Arjun } from './Arjun';

/** The looping scene behind the hero: a phone filling up with real views and coins flowing to the wallet.
 *  A still shows first; the video fades in once it plays. It stays a still for people who turn off motion or save data,
 *  and pauses whenever the hero is off screen. */
export function HeroBackdrop() {
  const box = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const v = vid.current, b = box.current; if (!v || !b) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || conn?.saveData) return;
    const phone = window.matchMedia('(max-width: 900px)').matches;
    const base = phone ? '/video/hero-loop-mobile' : '/video/hero-loop';
    v.src = v.canPlayType('video/webm; codecs="vp9"') ? `${base}.webm` : `${base}.mp4`;
    const playing = () => setOn(true);
    v.addEventListener('playing', playing);
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) void v.play().catch(() => {}); else v.pause(); });
    io.observe(b);
    return () => { io.disconnect(); v.removeEventListener('playing', playing); };
  }, []);
  return (
    <div className={`hv${on ? ' on' : ''}`} ref={box} aria-hidden="true">
      <picture>
        <source media="(max-width: 900px)" srcSet="/scene/hero-scene-mobile.webp" />
        <img src="/scene/hero-scene.webp" alt="" fetchPriority="high" decoding="async" />
      </picture>
      <video ref={vid} muted playsInline loop preload="none" />
      <div className="hv-shade" />
    </div>
  );
}

/** Arjun says hello in front of the scene, with the three promises floating beside him. */
export function Hero() {
  return (
    <div className="hv-stage">
      <div className="hv-chip c1"><span className="ok">✓</span>Verified creator</div>
      <div className="hv-chip c2"><b>+₹860</b> paid by UPI</div>
      <div className="hv-chip c3"><b>87</b> bot visits filtered</div>
      <div className="hv-arjun">
        <div className="hv-bubble">Hi, I&apos;m <b>Arjun</b>. I built CreatorPayin. Scroll down and I&apos;ll show you how it works.</div>
        <Arjun pose="wave" height={420} eager />
      </div>
    </div>
  );
}
