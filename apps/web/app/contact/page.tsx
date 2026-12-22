import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Contact us' };

export default function Contact() {
  return (
    <LegalPage title="Contact us" updated="December 2026">
      <h2>Fastest way: a support ticket</h2>
      <p>If you have an account, <Link href="/login">sign in</Link> and open Support. A person on our team replies in the ticket, usually within a day, and you get an email when they do.</p>
      <h2>Email and phone</h2>
      <p>Email: [support email to be added]<br />Phone: [support phone to be added], Monday to Saturday, 10 am to 6 pm IST</p>
      <h2>Registered office</h2>
      <p>[Registered company name]<br />[Registered address]<br />GSTIN: [to be added]</p>
      <h2>Grievance officer</h2>
      <p>For complaints about your personal data or how we handled a request: [name], [email]. We acknowledge every complaint within 48 hours.</p>
    </LegalPage>
  );
}
