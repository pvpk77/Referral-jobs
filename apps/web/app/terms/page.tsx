import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Terms of service' };

export default function Terms() {
  return (
    <LegalPage title="Terms of service" updated="December 2026">
      <h2>1. Who these terms are for</h2>
      <p>These terms apply to brands who buy plans and fund campaigns, and to creators who deliver views on assigned tasks. Admin staff run the platform and approve every account before it goes live.</p>
      <h2>2. Accounts and approval</h2>
      <p>Every registration is reviewed by our team. For creators we check the profile, channels and followers. For brands we check business identity and website. We can approve or reject an account, and we give a reason when we reject one.</p>
      <h2>3. Brands: plans, wallet and campaigns</h2>
      <p>A plan adds credit to your wallet and sets how many campaigns you can run and for how long. A campaign budget is held from your wallet when you submit it. If a campaign is rejected, or views are not fully delivered, the unused part of the budget returns to your wallet. All amounts are in Indian rupees (INR).</p>
      <h2>4. Creators: tasks, views and rewards</h2>
      <p>Tasks are assigned by admin. Only eligible views count: one per visitor per task per day, from allowed countries, and not from bots or self-clicks. If the target is not reached by the deadline, the reward is reduced in proportion to the views delivered. Below the minimum delivery set for the task, the reward is zero, and your reliability score goes down.</p>
      <h2>5. Payouts and refunds</h2>
      <p>Redemption requests can be made on the 24th and 25th of each month. Payouts are made by UPI or bank transfer in INR. Only one request can be open at a time. Admin can review a request after the window closes.</p>
      <h2>6. Invoices and taxes</h2>
      <p>GST invoices are issued for plan and top-up payments. Creators are responsible for their own tax on earnings. [Final text on TDS to be confirmed.]</p>
      <h2>7. Acceptable use</h2>
      <p>No fake traffic, bots, incentivised clicks, self-clicks or misleading promotion. We can cancel earnings, remove tasks and close accounts for invalid traffic.</p>
      <h2>8. Contact and disputes</h2>
      <p>Use the support desk in your account. [Company name, address, grievance officer and governing law to be added.]</p>
    </LegalPage>
  );
}
