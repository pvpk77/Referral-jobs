import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoMark } from '@/components/Logo';
import { AuthLinks } from '@/components/home/AuthLinks';
import { Calculator } from '@/components/home/Calculator';
import { HeroDemo } from '@/components/home/HeroDemo';
import { Reel } from '@/components/home/Reel';
import { Story } from '@/components/home/Story';
import { Arjun } from '@/components/home/Arjun';
import { Plans } from '@/components/home/Plans';
import { PhoneStory } from '@/components/home/PhoneStory';
import { MenuButton, Motion, StickyJoin } from '@/components/home/PhoneBits';
import { Audience } from '@/components/home/Audience';
import { PayoutDays } from '@/components/home/PayoutDays';
import './home.css';

export const metadata: Metadata = {
  title: 'CreatorPayin: real views for brands, real pay for creators',
  description: 'A managed marketplace. Brands fund campaigns, each task goes to one creator, every visit is verified, and creators are paid by UPI or bank transfer on the 25th.',
};

const FAQ = [
  ['How do I join?', 'Sign up in a minute and confirm your email with a code. You can look around straight away. Then add your photo and channel (or your business details) and send them to our team. Once we verify you, everything unlocks.'],
  ['Can brands choose a creator?', 'Yes. Browse verified creator profiles, save the ones you like and request them for a campaign. Our team assigns one of them when they are free and the campaign fits.'],
  ['What counts as a view?', 'One visit per person, per task, per day. Repeat visits, bots and traffic from other countries are left out. Visits after the task deadline do not count either.'],
  ['What happens if the target is missed?', 'The reward is cut in proportion to the views delivered. Below the minimum share of the target, the reward is zero, and the creator’s reliability score drops.'],
  ['When and how do I get paid?', 'Approved rewards go into your wallet. Request a payout on the 24th or 25th and it is sent by UPI or bank transfer. You can have one open request at a time.'],
  ['How does a brand pay?', 'Buy a plan; its price becomes credit in your wallet. When you send a campaign, your offer is reserved in the wallet. When it ends you are charged only for the views delivered. You can request a refund of unused credit on the 24th or 25th.'],
  ['Why is there a payout window?', 'We settle money in one batch each month so every payment is checked and recorded. No new tasks are assigned on those two days, but running tasks keep counting views.'],
  ['What if something goes wrong?', 'Open a support ticket from your dashboard. A person on our team replies in the ticket.'],
];

const Tick = () => <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>;

export default function Home() {
  return (
    <div className="hm">
      <header className="hm-nav">
        <div className="hm-wrap hm-nav-in">
          <Link href="/" className="hm-brand" aria-label="CreatorPayin home"><LogoMark size={32} />CreatorPayin</Link>
          <nav aria-label="Sections" className="hm-links">
            <a href="#how">How it works</a><a href="#for">Who it is for</a><a href="#delivery">Missed targets</a><a href="#plans">Plans</a><a href="#payouts">Payouts</a><a href="#faq">FAQ</a>
          </nav>
          <div className="hm-auth"><AuthLinks /><MenuButton /></div>
        </div>
      </header>

      <main id="main">
        <section className="hm-hero dark hd-hero">
          <div className="hm-wrap hm-hero-in">
            <div className="hm-hero-copy">
              <h1>Brands pay for <span className="hl">real views</span>. Creators get paid for them.</h1>
              <p className="hm-lead">Every visit is checked as it happens. Bots and repeat visits are filtered out, brands pay only for what is counted, and creators are paid by UPI.</p>
              <div className="hm-cta">
                <Link className="btn lg gold" href="/register?as=creator">Start earning</Link>
                <Link className="btn lg glass" href="/register?as=brand">Promote my brand</Link>
              </div>
              <p className="hm-note">Free to join. Look around first, verify when you are ready. <Link href="/login" className="hm-link">Sign in</Link></p>
            </div>
            <HeroDemo />
          </div>
        </section>

        <section className="hm-reel" aria-label="How CreatorPayin works, in one loop">
          <div className="hm-wrap"><Reel /></div>
        </section>

        <section className="hm-sec hm-story" id="how">
          <div className="hm-wrap">
            <h2 className="hm-h2">From an offer to a payout, in six steps</h2>
            <p className="hm-sub hide-ph">Keep scrolling. Arjun walks you through the same screens brands and creators use.</p>
            <p className="hm-sub show-ph">Swipe through, or let it play.</p>
            <div className="hide-ph"><Story /></div>
            <PhoneStory />
          </div>
        </section>

        <section className="hm-sec hm-ink dark" id="delivery">
          <div className="hm-wrap hm-split hm-calc-split">
            <div>
              <h2 className="hm-h2">What if the target is missed?</h2>
              <p className="hm-sub">Rewards follow delivery. Drag the slider to see how a task with a ₹300 offer, a ₹220 reward and a 1,000 view target would settle.</p>
              <ul className="hm-rules">
                <li><Tick />Reward and charge both scale with the views delivered.</li>
                <li><Tick />Under the minimum share (30% by default), the creator earns nothing.</li>
                <li><Tick />Whatever the brand did not use goes back to its wallet.</li>
              </ul>
              <p className="hm-fine">Example figures. Each task has its own reward and target.</p>
            </div>
            <Calculator />
          </div>
        </section>

        <section className="hm-sec hm-for" id="for">
          <div className="hm-wrap">
            <h2 className="hm-h2">Built for both sides</h2>
            <p className="hm-sub hm-narrow">Creators share one link and get paid for the real people who open it. Brands see every visit checked and pay only for what was counted.</p>
            <Audience />
          </div>
        </section>

        <section className="hm-sec hm-white" id="plans">
          <div className="hm-wrap">
            <h2 className="hm-h2">Brand plans</h2>
            <p className="hm-sub hm-narrow">The price of your plan becomes campaign credit in your wallet. Run one campaign with all of it, or many campaigns up to your plan’s limit.</p>
            <Plans />
          </div>
        </section>

        <section className="hm-sec hm-pay" id="payouts">
          <div className="hm-wrap hm-split">
            <div className="hm-stick">
              <h2 className="hm-h2">Payouts happen on the 24th and 25th</h2>
              <p className="hm-sub">One settlement window a month, so every payment is checked and recorded.</p>
              <ul className="hm-list">
                <li><Tick />Request a payout from your wallet on the 24th or 25th, one at a time</li>
                <li><Tick />Rewards claimed during the window are verified on the 26th</li>
                <li><Tick />No new tasks are assigned on the 24th and 25th. Running tasks keep counting views.</li>
              </ul>
            </div>
            <PayoutDays />
          </div>
        </section>

        <section className="hm-sec hm-white" id="faq">
          <div className="hm-wrap hm-split">
            <div className="hm-stick"><h2 className="hm-h2">Questions people ask first</h2><p className="hm-sub">Something missing? Ask in a support ticket once you have signed in.</p></div>
            <div className="hm-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
          </div>
        </section>

        <section className="hm-final dark">
          <div className="hm-wrap hm-final-in">
            <div className="hm-final-t">
              <h2>Join in a minute. Verify when you are ready.</h2>
              <p>Look around your dashboard straight away. Send your details when you are ready, and our team verifies you, usually within a day.</p>
              <div className="hm-cta">
                <Link className="btn lg gold" href="/register?as=creator">Join as a creator</Link>
                <Link className="btn lg glass" href="/register?as=brand">Promote my brand</Link>
              </div>
              <ul className="hm-final-ticks"><li><Tick />Free to join</li><li><Tick />Every account checked by a person</li><li><Tick />Paid in rupees by UPI</li></ul>
            </div>
            <div className="hm-final-aj"><Arjun pose="thumbs" height={440} /></div>
          </div>
        </section>
      </main>

      <footer className="hm-foot2">
        <div className="hm-wrap">
          <div className="hf-top">
            <div className="hf-brand">
              <span className="hm-brand"><LogoMark size={30} />CreatorPayin</span>
              <p>Brands pay for real views. Creators get paid for them. Every visit checked, every payment recorded.</p>
            </div>
            <nav className="hf-cols" aria-label="Footer">
              <div><b>Product</b><a href="#how">How it works</a><a href="#for">Who it is for</a><a href="#plans">Plans</a><a href="#payouts">Payouts</a><a href="#faq">Questions</a></div>
              <div><b>Company</b><a href="#how">About</a><Link href="/contact">Contact</Link><Link href="/login">Sign in</Link><Link href="/register?as=creator">Join free</Link></div>
              <div><b>Policies</b><Link href="/terms">Terms of service</Link><Link href="/privacy">Privacy policy</Link><Link href="/refund-policy">Refunds and cancellations</Link></div>
            </nav>
          </div>
          <div className="hf-bot"><span>© {new Date().getFullYear()} CreatorPayin</span><span>All amounts in Indian rupees. Payments by UPI and bank transfer.</span></div>
        </div>
      </footer>
      <StickyJoin />
      <Motion />
    </div>
  );
}
