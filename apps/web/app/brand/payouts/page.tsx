'use client';
import { PayoutPage } from '@/components/Payout';
import { useApi } from '@/lib/hooks';

export default function BrandPayouts() {
  const w = useApi<{ balancePaise: number }>('/brand/wallet');
  return <PayoutPage role="brand" available={w.data?.balancePaise ?? 0} />;
}
