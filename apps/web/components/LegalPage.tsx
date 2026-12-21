import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from './Logo';

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <div className="legal">
      <header className="legal-top">
        <Link href="/" className="brand"><LogoMark size={24} />CreatorPayin</Link>
        <Link href="/login" className="go">Sign in</Link>
      </header>
      <main className="legal-body" id="main">
        <div className="legal-draft" role="note">
          <strong>Draft for review.</strong> This text is a working draft and is not legal advice. It will be replaced by the final terms from CreatorPayin and its lawyer before launch.
        </div>
        <h1>{title}</h1>
        <p className="mut">Draft version, {updated}</p>
        {children}
      </main>
    </div>
  );
}
