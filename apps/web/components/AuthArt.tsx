'use client';
import { Clip } from './Clip';

/** Behind the sign-up text: Arjun with the platform's icons. On sign-in he waves from a short clip at the bottom of the panel. */
export function AuthArt({ video }: { video: boolean }) {
  if (video) return <Clip name="arjun-wave-loop" loop label="Arjun waving hello" className="wide auth-clip" />;
  return <div className="auth-art" aria-hidden="true"><img src="/scene/auth-side.webp" alt="" decoding="async" /></div>;
}
