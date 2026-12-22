import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoMark } from '@/components/Logo';
import { Ico3, Icon, type Icon3D } from '@/components/ui';
import { AuthLinks } from '@/components/home/AuthLinks';
import { Calculator } from '@/components/home/Calculator';
import { Hero, HeroBackdrop } from '@/components/home/Hero';
import { Story } from '@/components/home/Story';
import { Arjun } from '@/components/home/Arjun';
import { Plans } from '@/components/home/Plans';
import { PhoneStory } from '@/components/home/PhoneStory';
import { AudienceSwitch, Clip, MenuButton, Motion, StickyJoin } from '@/components/home/PhoneBits';
import { ArjunFace } from '@/components/home/Arjun';
import './home.css';

export const metadata: Metadata = {
  title: 'CreatorPayin: real views for brands, real pay for creators',
  description: 'A managed marketplace. Brands fund campaigns, each task goes to one creator, every visit is verified, and creators are paid by UPI or bank transfer on the 25th.',
};

const FACTS: [string, string, Icon3D][] = [
  ['One view per visitor per day', 'Repeat visits, bots and traffic from other countries do not count.', 'eye'],
  ['One creator per task', 'Nobody else gets the same task, so views are never split or paid twice.', 'people'],
  ['A person checks every claim', 'We review the traffic before any reward is approved.', 'shield'],
  ['Paid on the 25th', 'Request a payout on the 24th or 25th. UPI or bank transfer, in rupees.', 'coin'],
];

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
        <section className="hm-hero dark hv-hero">
          <HeroBackdrop />
          <div className="hm-wrap hm-hero-in">
            <div className="hm-hero-copy">
              <h1>Brands pay for <span className="hl">real views</span>. Creators get paid for bringing them.</h1>
              <p className="hm-lead">Verified creators share brand campaigns. Every visit is checked, brands pay only for real views, and creators are paid by UPI.</p>
              <div className="hm-cta">
                <Link className="btn lg gold" href="/register?as=creator">Start earning</Link>
                <Link className="btn lg glass" href="/register?as=brand">Promote my brand</Link>
              </div>
              <p className="hm-note">Free to join. Look around first, verify when you are ready. <Link href="/login" className="hm-link">Sign in</Link></p>
              <div className="hm-hero-m" aria-hidden="true">
                <div className="hm-hello"><ArjunFace size={40} /><span>Hi, I&apos;m <b>Arjun</b>. Scroll down and I&apos;ll show you how it works.</span></div>
                <div className="hm-live"><i /><b data-count="860" data-pre="+₹">+₹860</b>paid by UPI</div>
              </div>
            </div>
            <Hero />
          </div>
        </section>

        <section className="hm-facts" aria-label="How we keep it honest">
          <div className="hm-wrap">
            <ul>{FACTS.map(([t, d, ic]) => <li key={t} className="rv"><Ico3 n={ic} size={52} /><h2>{t}</h2><p>{d}</p></li>)}</ul>
          </div>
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

        <section className="hm-sec" id="for">
          <div className="hm-wrap show-ph"><h2 className="hm-h2">Built for both sides</h2><AudienceSwitch /></div>
          <div className="hm-wrap hm-two hide-ph">
            <article className="hm-aud hm-cr">
              <Ico3 n="people" size={64} />
              <h2 className="hm-h2 sm">For creators</h2>
              <p className="hm-sub">You already have an audience. Get paid when it shows up.</p>
              <ul className="hm-list">
                <li><Tick />A profile card brands can find, with your reach and results</li><li><Tick />Tasks matched to your niche, with a ready caption, QR code and WhatsApp share</li>
                <li><Tick />Watch each task’s bar fill in real time, with clicks and counted views</li>
                <li><Tick />Compare your earnings on the monthly leaderboard</li>
                <li><Tick />Wallet shows pending and approved earnings and every payout</li>
              </ul>
              <Link className="btn cr" href="/register?as=creator">Join as a creator</Link>
            </article>
            <article className="hm-aud hm-br">
              <Ico3 n="building" size={64} />
              <h2 className="hm-h2 sm">For brands</h2>
              <p className="hm-sub">Traffic you can trust, and you only pay for what arrives.</p>
              <ul className="hm-list">
                <li><Tick />Browse verified creators and request the ones you like</li><li><Tick />Say what you will pay for the views you want</li>
                <li><Tick />See clicks, eligible views and which creator delivered them</li>
                <li><Tick />Pay only for views delivered; the rest is never spent</li>
                <li><Tick />GST invoices for every plan and top-up</li>
              </ul>
              <Link className="btn br" href="/register?as=brand">Promote my brand</Link>
            </article>
          </div>
        </section>

        <section className="hm-sec hm-white" id="plans">
          <div className="hm-wrap">
            <h2 className="hm-h2">Brand plans</h2>
            <p className="hm-sub hm-narrow">The price of your plan becomes campaign credit in your wallet. Run one campaign with all of it, or many campaigns up to your plan’s limit.</p>
            <Plans />
          </div>
        </section>

        <section className="hm-sec" id="payouts">
          <div className="hm-wrap hm-split">
            <div className="hm-stick">
              <h2 className="hm-h2">Payouts happen on the 24th and 25th</h2>
              <p className="hm-sub">One settlement window a month, so every payment is checked and recorded.</p>
            </div>
            <div>
              <Clip name="payout-celebrate" loop label="Arjun celebrates as his payout arrives" className="hm-pay-clip show-ph" />
              <div className="hm-cal-box rv">
                <i className="hm-cal-coin" aria-hidden="true" />
                <ol className="hm-cal" aria-label="Payout window, days 22 to 27 of each month">
                  {[22, 23, 24, 25, 26, 27].map((d) => <li key={d} className={d === 24 || d === 25 ? 'win' : ''}><span className="d">{d}</span><span className="t">{d === 24 ? 'Requests open' : d === 25 ? 'Paid' : d === 26 ? 'Claims verified' : ''}</span></li>)}
                </ol>
              </div>
              <ul className="hm-list">
                <li><Tick />Request a payout from your wallet on the 24th or 25th, once at a time</li>
                <li><Tick />Rewards claimed during the window are verified on the 26th</li>
                <li><Tick />No new tasks are assigned on the 24th and 25th. Running tasks keep counting views.</li>
              </ul>
            </div>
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
            <div>
            <h2>Join in a minute. Verify when you are ready.</h2>
            <p>Look around your dashboard straight away. Send your details when you are ready, and our team verifies you, usually within a day.</p>
            <div className="hm-cta">
              <Link className="btn lg w" href="/register?as=creator">Join as a creator</Link>
              <Link className="btn lg glass" href="/register?as=brand">Promote my brand</Link>
            </div>
            </div>
            <Arjun pose="thumbs" height={420} className="hm-final-aj hide-ph" />
            <Clip name="arjun-wave-loop" loop label="Arjun waves goodbye" className="hm-final-clip show-ph" />
          </div>
        </section>
      </main>

      <footer className="hm-foot">
        <div className="hm-wrap">
          <span className="hm-brand"><LogoMark size={24} />CreatorPayin</span>
          <span className="mut">All amounts are in Indian rupees. Payments by UPI and bank transfer.</span>
          <span className="hm-foot-links"><a href="#how" className="hm-link">About</a><Link href="/contact" className="hm-link">Contact</Link><Link href="/refund-policy" className="hm-link">Refunds</Link><Link href="/terms" className="hm-link">Terms</Link><Link href="/privacy" className="hm-link">Privacy</Link><Link href="/login" className="hm-link">Sign in</Link></span>
        </div>
      </footer>
      <StickyJoin />
      <Motion />
    </div>
  );
}
