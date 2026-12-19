import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Privacy policy' };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="December 2026">
      <h2>What we collect</h2>
      <p>Account details (name, email, phone), business or channel details you give us for approval, payout details (UPI or bank), wallet and payment records, and support messages.</p>
      <h2>Views and visitors</h2>
      <p>When someone opens a tracked link we record the time, a coarse country, and a one-way hash of the visitor so we can count each visitor once per day. We do not store visitors' names or contact details.</p>
      <h2>How we use it</h2>
      <p>To run the platform: approve accounts, count views, pay rewards, issue invoices, stop fraud, and send service emails such as approvals and payout notices.</p>
      <h2>Payout details</h2>
      <p>UPI and bank details are stored encrypted and shown only to admin staff who process payouts.</p>
      <h2>Payments</h2>
      <p>Card, UPI and netbanking payments for plans are handled by Razorpay. We do not store card numbers.</p>
      <h2>Sharing, retention and your rights</h2>
      <p>We share data only with service providers needed to run the platform (payments, email, hosting) and where the law requires. You can ask for a copy or a correction through the support desk. Financial records are kept as long as the law requires. [Retention periods, data officer and contact details to be confirmed.]</p>
    </LegalPage>
  );
}
