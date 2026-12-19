export interface BrandCampaign {
  id: string; title: string; targetUrl: string; category: string | null; description: string | null; viewsTarget: number; budgetPaise: number; status: string; rejectionReason: string | null; createdAt: string;
  task: null | { status: string; eligibleViews: number; deadlineAt: string };
  result: null | { deliveryPct: number; chargePaise: number; returnedPaise: number };
}

/** Where a campaign stands, in words a brand can act on. */
export function guide(c: BrandCampaign): string {
  if (c.status === 'rejected') return 'Not approved. Your budget went back to your wallet.';
  if (c.status === 'cancelled') return 'Withdrawn. Your budget went back to your wallet.';
  if (c.status === 'submitted') return 'Waiting for our team to review it, usually within a day.';
  if (c.status === 'completed') return 'Finished and settled.';
  const t = c.task?.status;
  if (!c.task || t === 'posted') return 'Approved. We are matching it with a creator.';
  if (t === 'assigned' || t === 'in_progress') return 'A creator is sharing your link. Views are counting.';
  if (t === 'target_reached' || t === 'claim_requested') return 'Target reached. We are checking the traffic before settling.';
  return '';
}

export type Bucket = 'running' | 'review' | 'finished';
export const bucket = (c: BrandCampaign): Bucket => (c.status === 'submitted' ? 'review' : ['completed', 'rejected', 'cancelled'].includes(c.status) ? 'finished' : 'running');
