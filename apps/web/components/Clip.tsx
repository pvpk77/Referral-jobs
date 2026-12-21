'use client';
import { useEffect, useRef, useState } from 'react';

/** A short muted video from public/video with its still as the poster. It starts when it scrolls into view,
 *  pauses when it leaves, and stays a still for reduced motion and data saver. */
export function Clip({ name, loop = false, className = '', label }: { name: string; loop?: boolean; className?: string; label: string }) {
  const v = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = v.current; if (!el) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || conn?.saveData) return;
    let loaded = false;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        if (!loaded) { el.src = el.canPlayType('video/webm; codecs="vp9"') ? `/video/${name}.webm` : `/video/${name}.mp4`; loaded = true; }
        void el.play().then(() => setOn(true)).catch(() => {});
      } else el.pause();
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [name]);
  return (
    <div className={`clip${on ? ' on' : ''} ${className}`}>
      <video ref={v} muted playsInline loop={loop} preload="none" poster={`/video/${name}.webp`} aria-label={label} />
    </div>
  );
}
