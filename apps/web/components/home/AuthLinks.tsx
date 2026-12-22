'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

type Role = 'admin' | 'brand' | 'creator';

/** Sign-in state for the public header: signed-in people see their dashboard, everyone else sees sign in and join. */
export function AuthLinks() {
  const [role, setRole] = useState<Role | null | undefined>(undefined);
  useEffect(() => {
    api<{ user: { role: Role } | null }>('/auth/session').then(({ user }) => setRole(user?.role ?? null)).catch(() => setRole(null));
  }, []);
  if (role) return <Link className="btn sm gold" href={`/${role}`}>Open your dashboard</Link>;
  return (
    <>
      <Link className="hm-signin" href="/login">Sign in</Link>
      <Link className="btn sm gold hm-join" href="/register?as=creator">Join free</Link>
    </>
  );
}
