'use client';
import { LogoMark } from '@/components/Logo';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="boot" id="main">
      <LogoMark size={44} />
      <h1 style={{ fontSize: 34 }}>Something went wrong</h1>
      <p className="mut" style={{ maxWidth: 420, textAlign: 'center' }}>This is on our side, and your money and data are safe. Try again, and if it keeps happening, tell us in a support ticket.</p>
      <button className="btn" onClick={reset}>Try again</button>
    </main>
  );
}
