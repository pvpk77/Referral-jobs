'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api } from '@/lib/api';
import { Loading } from '@/components/ui';

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    api<{ user: { role: string } }>('/auth/me').then(({ user }) => router.replace(`/${user.role}`)).catch(() => router.replace('/login'));
  }, [router]);
  return <Loading />;
}
