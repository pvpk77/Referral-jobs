import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Refund and cancellation policy' };

export default function RefundPolicy() {
  return (
    <LegalPage title="Refund and cancellation policy" updated="December 2026">
      <h2>1. What a brand pays for</h2>
      <p>A plan adds its full price as credit to your CreatorPayin wallet. You spend that credit on campaigns. When you send a campaign, its budget is reserved in your wallet; it is not spent yet.</p>
      <h2>2. Campaigns that are rejected or withdrawn</h2>
      <p>If our team does not approve a campaign, or you withdraw it before it is approved, the whole reserved amount goes back to your wallet straight away.</p>
      <h2>3. Campaigns that fall short</h2>
      <p>When a campaign ends you are charged only for the real views delivered. The undelivered part of the budget goes back to your wallet. [Rule for deliveries below the minimum share to be confirmed.]</p>
      <h2>4. Refunding unused credit to your bank</h2>
      <p>You can ask for unused wallet credit to be refunded to your bank account or UPI ID on the 24th or 25th of each month, from the Refunds page in your account. We pay approved refunds within [number] working days. [Minimum refund amount and any fees to be confirmed.]</p>
      <h2>5. Plan fees</h2>
      <p>[Whether the plan price itself is refundable, and within how many days of purchase, to be confirmed.] Upgrading a plan charges only the difference, and that difference is added to your wallet as credit.</p>
      <h2>6. Payment problems</h2>
      <p>If you were charged but the credit did not reach your wallet, raise a support ticket from your account with the payment reference. We check it with our payment partner and fix it within [number] working days.</p>
      <h2>7. Creators</h2>
      <p>Creator rewards are paid after the traffic is verified. Rewards cancelled for invalid traffic are not paid. See the terms of service for details.</p>
      <h2>8. Contact</h2>
      <p>Questions about a refund: raise a support ticket from your account, or see the contact page. [Company name and support email to be added.]</p>
    </LegalPage>
  );
}
