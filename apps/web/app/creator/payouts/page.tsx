'use client';
import { PayoutPage } from '@/components/Payout';
import { useApi } from '@/lib/hooks';

export default function CreatorPayouts() {
  const e = useApi<{ availablePaise: number }>('/creator/earnings');
  return <PayoutPage role="creator" available={e.data?.availablePaise ?? 0} />;
}
