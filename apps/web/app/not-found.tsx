import Link from 'next/link';
import { LogoMark } from '@/components/Logo';

export default function NotFound() {
  return (
    <main className="boot" id="main">
      <LogoMark size={44} />
      <h1 style={{ fontSize: 34 }}>We could not find that page</h1>
      <p className="mut" style={{ maxWidth: 420, textAlign: 'center' }}>The link may be old or mistyped. Your dashboard and everything in it is where you left it.</p>
      <div className="row"><Link className="btn" href="/login">Go to sign in</Link><Link className="btn sec" href="/">Back to home</Link></div>
    </main>
  );
}
