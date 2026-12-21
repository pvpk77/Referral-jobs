'use client';
import { useState } from 'react';
import { ARJUN_LQ } from './arjunLq';

/** Arjun, who built CreatorPayin and walks visitors through it. 3D character art, one WebP per pose. */
const POSES = {
  wave: [221, 492], point: [588, 1200], phone: [524, 1200], magnify: [469, 1200],
  cheer: [793, 1200], thumbs: [413, 1200], laptop: [706, 1100],
} as const;
export type Pose = keyof typeof POSES;
const SAYS: Record<Pose, string> = {
  wave: 'Arjun waving hello', point: 'Arjun pointing to the screen', phone: 'Arjun showing his phone',
  magnify: 'Arjun checking with a magnifying glass', cheer: 'Arjun celebrating with gold coins',
  thumbs: 'Arjun giving a thumbs up', laptop: 'Arjun working on a laptop',
};
/** Sitting poses are shorter than standing ones, so they get a smaller box. */
const SCALE: Partial<Record<Pose, number>> = { laptop: 0.72, cheer: 0.95 };

export function Arjun({ pose = 'wave', height = 300, eager = false, className = '' }: { pose?: Pose; height?: number; eager?: boolean; className?: string }) {
  const [w, h] = POSES[pose];
  const H = Math.round(height * (SCALE[pose] ?? 1));
  // A tiny preview fills the box until the full picture arrives, then it is removed.
  const [ld, setLd] = useState(false);
  return (
    <img className={`arjun${ld ? ' ld' : ' lq'} ${className}`} src={`/arjun/${pose}.webp`} width={Math.round((w * H) / h)} height={H}
      style={ld ? undefined : { backgroundImage: `url(${ARJUN_LQ[pose]})` }}
      onLoad={() => setLd(true)} ref={(el) => { if (el?.complete && el.naturalWidth) setLd(true); }}
      alt={SAYS[pose]} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} />
  );
}

/** Every pose stacked in one spot; only the current one shows, so switching is a crossfade with nothing to load. */
export function ArjunStage({ pose, height = 300 }: { pose: Pose; height?: number }) {
  const all = Object.keys(POSES) as Pose[];
  return (
    <div className="aj-stage" style={{ height }}>
      {all.map((p) => <Arjun key={p} pose={p} height={height} className={p === pose ? 'on' : ''} />)}
    </div>
  );
}

export function ArjunFace({ size = 44 }: { size?: number }) {
  return <img className="aj-face" src="/arjun/face.webp" width={size} height={size} alt="" aria-hidden="true" loading="lazy" />;
}
