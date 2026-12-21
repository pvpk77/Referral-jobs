import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoMark } from '@/components/Logo';
import { Icon } from '@/components/ui';
import { AuthLinks } from '@/components/home/AuthLinks';
import { Calculator } from '@/components/home/Calculator';
import { HeroBlock } from '@/components/home/HeroBlock';
import { Plans } from '@/components/home/Plans';
import './home.css';

export const metadata: Metadata = {
  title: 'CreatorPayin: real views for brands, real pay for creators',
  description: 'A managed marketplace. Brands fund campaigns, each task goes to one creator, every visit is verified, and creators are paid by UPI or bank transfer on the 25th.',
};

const FACTS = [
  ['One view per visitor per day', 'Repeat visits, bots and traffic from outside India do not count.'],
  ['One creator per task', 'Nobody else gets the same task, so views are never split or paid twice.'],
  ['A person checks every claim', 'We review the traffic before any reward is approved.'],
  ['Paid on the 25th', 'Request a payout on the 24th or 25th. UPI or bank transfer, in rupees.'],
];

const STEPS = [
  ['A brand funds a campaign', 'Pick a plan, set a view target and a budget. The money is held for that campaign.'],
  ['We review it and post a task', 'An admin checks the campaign and sets the reward the creator will earn.'],
  ['One creator is assigned', 'Chosen for niche, audience and track record. No one else sees the task.'],
  ['The creator shares a tracked link', 'Every visit is checked. The bar fills as eligible views arrive.'],
  ['The target is reached and the reward is claimed', 'We verify the traffic. If it is clean, the reward lands in the creator’s wallet.'],
  ['The creator is paid out', 'On the 24th or 25th the creator requests a payout from the wallet and we transfer it.'],
];

const FAQ = [
  ['How do I join as a creator?', 'Register with your channels and follower counts. A person on our team checks your profile and approves you. Once you are approved, tasks can be assigned to you.'],
  ['What counts as a view?', 'One visit per person, per task, per day. Repeat visits, bots and traffic from outside India are left out. Visits after the task deadline do not count either.'],
  ['What happens if the target is missed?', 'The reward is cut in proportion to the views delivered. Below the minimum share of the target, the reward is zero, and the creator’s reliability score drops.'],
  ['When and how do I get paid?', 'Approved rewards go into your wallet. Request a payout on the 24th or 25th and it is sent by UPI or bank transfer. You can have one open request at a time.'],
  ['Can brands get unused money back?', 'Budget that was not used by a campaign goes back to your wallet. You can request a refund of your wallet balance on the 24th or 25th.'],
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
            <a href="#how">How it works</a><a href="#delivery">Missed targets</a><a href="#plans">Plans</a><a href="#payouts">Payouts</a><a href="#faq">FAQ</a>
          </nav>
          <div className="hm-auth"><AuthLinks /></div>
        </div>
      </header>

      <main id="main">
        <section className="hm-hero">
          <div className="hm-wrap hm-hero-in">
            <div className="hm-hero-copy">
              <h1>Brands pay for real views. Creators get paid for delivering them.</h1>
              <p className="hm-lead">CreatorPayin is a managed marketplace. Brands fund campaigns, we assign each one to a single creator, every visit is verified, and creators are paid by UPI or bank transfer on the 25th.</p>
              <div className="hm-cta">
                <Link className="btn lg" href="/register?as=creator">Join as a creator</Link>
                <Link className="btn lg sec" href="/register?as=brand">Promote my brand</Link>
              </div>
              <p className="hm-note">Every creator and brand is reviewed by a person before they start. Already registered? <Link href="/login" className="hm-link">Sign in</Link></p>
            </div>
            <HeroBlock />
          </div>
        </section>

        <section className="hm-facts" aria-label="How we keep it honest">
          <div className="hm-wrap">
            <ul>{FACTS.map(([t, d]) => <li key={t}><h2>{t}</h2><p>{d}</p></li>)}</ul>
          </div>
        </section>

        <section className="hm-sec" id="how">
          <div className="hm-wrap hm-split">
            <div className="hm-stick">
              <h2 className="hm-h2">How a task goes from a brand’s budget to a creator’s wallet</h2>
              <p className="hm-sub">Six steps, and a person is in the loop at each decision.</p>
            </div>
            <ol className="hm-steps">
              {STEPS.map(([t, d], i) => <li key={t}><span className="hm-step-n" aria-hidden="true">{i + 1}</span><div><h3>{t}</h3><p>{d}</p></div></li>)}
            </ol>
          </div>
        </section>

        <section className="hm-sec hm-ink dark" id="delivery">
          <div className="hm-wrap hm-split hm-calc-split">
            <div>
              <h2 className="hm-h2">What if the target is missed?</h2>
              <p className="hm-sub">Rewards follow delivery. Drag the slider to see how a task with a ₹300 budget, a ₹220 reward and a 1,000 view target would settle.</p>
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

        <section className="hm-sec">
          <div className="hm-wrap hm-two">
            <article className="hm-aud hm-cr">
              <span className="rc-ic cr big"><Icon n="person" /></span>
              <h2 className="hm-h2 sm">For creators</h2>
              <p className="hm-sub">You already have an audience. Get paid when it shows up.</p>
              <ul className="hm-list">
                <li><Tick />Get tasks assigned to you, matched to your niche and audience</li>
                <li><Tick />Watch each task’s bar fill in real time, with clicks and counted views</li>
                <li><Tick />Compare your earnings on the monthly leaderboard</li>
                <li><Tick />Wallet shows pending and approved earnings and every payout</li>
              </ul>
              <Link className="btn cr" href="/register?as=creator">Join as a creator</Link>
            </article>
            <article className="hm-aud hm-br">
              <span className="rc-ic br big"><Icon n="building" /></span>
              <h2 className="hm-h2 sm">For brands</h2>
              <p className="hm-sub">Traffic you can trust, and a budget that only pays for what arrives.</p>
              <ul className="hm-list">
                <li><Tick />Fund a wallet with a plan, then run campaigns from it</li>
                <li><Tick />See clicks, eligible views and which creator delivered them</li>
                <li><Tick />Unused budget returns to your wallet</li>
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
              <ol className="hm-cal" aria-label="Payout window, days 22 to 27 of each month">
                {[22, 23, 24, 25, 26, 27].map((d) => <li key={d} className={d === 24 || d === 25 ? 'win' : ''}><span className="d">{d}</span><span className="t">{d === 24 ? 'Requests open' : d === 25 ? 'Paid' : d === 26 ? 'Claims verified' : ''}</span></li>)}
              </ol>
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
          <div className="hm-wrap">
            <h2>Create your account. We will review it and get you started.</h2>
            <p>Creators are checked for profile and followers, brands for identity and website. Once you are approved you can earn or promote.</p>
            <div className="hm-cta">
              <Link className="btn lg w" href="/register?as=creator">Join as a creator</Link>
              <Link className="btn lg ghost" href="/register?as=brand">Promote my brand</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="hm-foot">
        <div className="hm-wrap">
          <span className="hm-brand"><LogoMark size={24} />CreatorPayin</span>
          <span className="mut">All amounts are in Indian rupees. Payments by UPI and bank transfer.</span>
          <span className="row" style={{ gap: 16 }}><Link href="/terms" className="hm-link">Terms</Link><Link href="/privacy" className="hm-link">Privacy</Link><Link href="/login" className="hm-link">Sign in</Link></span>
        </div>
      </footer>
    </div>
  );
}
