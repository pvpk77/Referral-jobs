'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { compact, inr, num, paiseToRupees, rupeesToPaise } from '@/lib/format';
import { useAction, useApi, useToast } from '@/lib/hooks';
import { useMe } from '@/components/Shell';
import { Avatar, Icon, Ico3, Modal, type Icon3D } from '@/components/ui';
import { Clip } from '@/components/Clip';
import type { BrandCampaign } from '@/lib/brand';
import { uploadPicture } from '@/lib/upload';
import type { CreatorCard } from '@/components/CreatorCards';

type Tier = 'low' | 'fair' | 'good' | 'great';
interface Offer { minViews: number; viewsOk: boolean; offerOk: boolean; tier?: Tier }
interface Wallet { balancePaise: number; heldPaise: number; subscription: null | { plan: string; campaignsLeft: number | null } }
interface BrandProfile { businessName?: string | null }

const TOPICS: { k: string; label: string; icon: string }[] = [
  { k: 'jobs', label: 'Jobs', icon: 'building' }, { k: 'tech', label: 'Tech', icon: 'layers' }, { k: 'fashion', label: 'Fashion', icon: 'tag' },
  { k: 'food', label: 'Food', icon: 'heart' }, { k: 'travel', label: 'Travel', icon: 'globe' }, { k: 'finance', label: 'Finance', icon: 'wallet' },
  { k: 'education', label: 'Education', icon: 'idcard' }, { k: 'gaming', label: 'Gaming', icon: 'trophy' }, { k: 'lifestyle', label: 'Lifestyle', icon: 'star' },
  { k: 'business', label: 'Business', icon: 'chart' },
];
const VIEWS = [1000, 3000, 5000, 10000, 25000];
const STEPS: { label: string; title: string; sub: string; art: Icon3D }[] = [
  { label: 'Your link', title: 'What are you promoting?', sub: 'The page people land on, and what creators should say about it.', art: 'form-link' },
  { label: 'Views and budget', title: 'How many real views, for how much?', sub: 'Your offer is reserved, and you pay only for views delivered.', art: 'form-budget' },
  { label: 'Creators', title: 'Who should share it?', sub: 'Let us match a verified creator, or ask for the ones you like.', art: 'form-creators' },
  { label: 'Review', title: 'Check and send', sub: 'Our team reviews it, usually within a day.', art: 'form-review' },
];
const TIER: Record<Tier, { label: string; note: string }> = {
  low: { label: 'Too low', note: 'Raise the offer or ask for fewer views to send it.' },
  fair: { label: 'Fair', note: 'Accepted. A higher offer gets picked up by creators faster.' },
  good: { label: 'Good', note: 'A solid offer. Creators usually pick these up quickly.' },
  great: { label: 'Great', note: 'Top offer. Our best creators see it first.' },
};
const domainOf = (u: string) => { try { return new URL(u.trim()).hostname.replace(/^www\./, ''); } catch { return ''; } };

type Draft = { at: number; step: number; seen: number; f: { title: string; targetUrl: string; category: string; description: string }; views: string; budget: string; img: { key: string; url: string } | null; pick: 'us' | 'me'; pref: string[]; extra?: CreatorCard[] };

/** Search every creator without leaving the form. */
function CreatorFinder({ topic, picked, onToggle, onClose }: { topic: string; picked: string[]; onToggle: (c: CreatorCard) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [deb, setDeb] = useState('');
  useEffect(() => { const t = setTimeout(() => setDeb(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  const list = useApi<CreatorCard[]>(`/brand/creators?sort=best${all ? '' : `&niche=${topic}`}${deb ? `&q=${encodeURIComponent(deb)}` : ''}`);
  const label = TOPICS.find((t) => t.k === topic)?.label ?? topic;
  return (
    <Modal title="Find creators" onClose={onClose}>
      <div className="ncf">
        <label className="ncf-q"><Icon n="search" /><input className="in" autoFocus placeholder="Search by name, city or topic" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search creators" /></label>
        <div className="ncf-scope" role="tablist" aria-label="Which creators">
          <button type="button" role="tab" aria-selected={!all} className={!all ? 'on' : ''} onClick={() => setAll(false)}>{label}</button>
          <button type="button" role="tab" aria-selected={all} className={all ? 'on' : ''} onClick={() => setAll(true)}>All topics</button>
        </div>
        <div className="ncf-list">
          {list.loading && !list.data ? <p className="mut">Loading creators…</p>
            : !list.data?.length ? <p className="mut">No creators match. Try another name or All topics.</p>
            : list.data.map((c) => { const on = picked.includes(c.id); return (
              <button type="button" key={c.id} aria-pressed={on} className={`nc-cr${on ? ' on' : ''}`} disabled={!on && picked.length >= 5} onClick={() => onToggle(c)}>
                <span className="ncr-av"><Avatar role="creator" name={c.name} size={44} src={c.avatarUrl} />{on && <i><Icon n="check" /></i>}</span>
                <span className="ncr-t"><b>{c.name}</b><small>{[c.city, c.niches.slice(0, 2).join(', ')].filter(Boolean).join(', ')}</small>
                  <span className="ncr-s"><span><b>{c.followers ? compact(c.followers) : '—'}</b> followers</span><span><b>{c.reliability}</b> reliability</span></span></span>
              </button>); })}
        </div>
        <div className="ncf-foot"><span className="mut">{picked.length} of 5 picked</span><button type="button" className="btn" onClick={onClose}>Done</button></div>
      </div>
    </Modal>
  );
}

export default function NewCampaign() {
  const router = useRouter();
  const sp = useSearchParams();
  const from = sp.get('from');
  const want = sp.get('creator');
  const { me } = useMe();
  const toast = useToast();
  const { run, busy } = useAction();
  const wallet = useApi<Wallet>('/brand/wallet');
  const prof = useApi<BrandProfile>('/me/profile');
  const savedList = useApi<CreatorCard[]>('/brand/creators?saved=1');
  const wanted = useApi<CreatorCard>(want ? `/brand/creators/${want}` : null);
  const old = useApi<BrandCampaign[]>(from ? '/brand/campaigns' : null);

  const [step, setStep] = useState(0);
  const [seen, setSeen] = useState(0);
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({ title: '', targetUrl: '', category: 'jobs', description: '' });
  const [views, setViews] = useState('3000');
  const [budget, setBudget] = useState('');
  const [offer, setOffer] = useState<Offer | null>(null);
  const [img, setImg] = useState<{ key: string; url: string } | null>(null);
  const [imgBusy, setImgBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [pick, setPick] = useState<'us' | 'me'>(want ? 'me' : 'us');
  const [pref, setPref] = useState<string[]>(want ? [want] : []);
  const [extra, setExtra] = useState<CreatorCard[]>([]);
  const [finder, setFinder] = useState(false);
  const [restored, setRestored] = useState(false);
  const [ready, setReady] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const draftKey = me ? `rj:draft:campaign:${me.id}` : null;

  // Keep a draft so leaving the form (to find creators, top up, anything) never loses the work.
  useEffect(() => {
    if (!draftKey || ready) return;
    if (!from) {
      try {
        const d = JSON.parse(localStorage.getItem(draftKey) || 'null') as Draft | null;
        if (d && Date.now() - d.at < 14 * 864e5 && (d.f.title || d.f.targetUrl || d.budget || d.pref.length)) {
          setF(d.f); setViews(d.views); setBudget(d.budget); setImg(d.img); setExtra(d.extra ?? []);
          setPick(want ? 'me' : d.pick); setPref(want ? [...new Set([...d.pref, want])].slice(0, 5) : d.pref);
          setStep(want ? 2 : d.step); setSeen(Math.max(d.seen, want ? 2 : 0)); setRestored(true);
        }
      } catch { /* storage blocked: start fresh */ }
    }
    setReady(true);
  }, [draftKey, ready, from, want]);
  useEffect(() => {
    if (!draftKey || !ready || sent) return;
    const d: Draft = { at: Date.now(), step, seen, f, views, budget, img, pick, pref, extra: extra.filter((c) => pref.includes(c.id)) };
    try { localStorage.setItem(draftKey, JSON.stringify(d)); } catch { /* ignore */ }
  }, [draftKey, ready, sent, step, seen, f, views, budget, img, pick, pref, extra]);
  const clearDraft = () => { try { if (draftKey) localStorage.removeItem(draftKey); } catch { /* ignore */ } };
  const startOver = () => { clearDraft(); setRestored(false); setStep(0); setSeen(0); setF({ title: '', targetUrl: '', category: 'jobs', description: '' }); setViews('3000'); setBudget(''); setImg(null); setPref([]); setExtra([]); setPick('us'); };
  const matches = useApi<CreatorCard[]>(step >= 2 ? `/brand/creators?niche=${f.category}&sort=best` : null);

  useEffect(() => {
    const c = old.data?.find((x) => x.id === from);
    if (!c) return;
    setF({ title: c.title, targetUrl: c.targetUrl, category: c.category ?? 'jobs', description: c.description ?? '' });
    setViews(String(c.viewsTarget)); setBudget(paiseToRupees(c.budgetPaise));
  }, [old.data, from]);

  const v = parseInt(views, 10) || 0;
  const budgetPaise = budget ? rupeesToPaise(budget) || 0 : 0;
  useEffect(() => {
    if (v <= 0 || budgetPaise <= 0) { setOffer(null); return; }
    const t = setTimeout(() => { api<Offer>(`/brand/offer-check?views=${v}&budget=${budgetPaise}`).then(setOffer).catch(() => {}); }, 250);
    return () => clearTimeout(t);
  }, [v, budgetPaise]);

  const bal = wallet.data?.balancePaise ?? 0;
  const short = budgetPaise > bal;
  const noPlan = !!wallet.data && !wallet.data.subscription;
  const badUrl = !!f.targetUrl && !/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(f.targetUrl.trim());
  const per1000 = v > 0 && budgetPaise > 0 ? Math.round((budgetPaise * 1000) / v) : 0;
  const tier: Tier | null = offer ? (offer.tier ?? (offer.offerOk ? 'fair' : 'low')) : null;
  const block = [
    !f.title.trim() ? 'Give the campaign a name.' : !f.targetUrl.trim() ? 'Add the link people should visit.' : badUrl ? 'Enter the full link, starting with https://' : '',
    v <= 0 ? 'Choose how many views you want.' : offer && !offer.viewsOk ? `Ask for at least ${num(offer.minViews)} views.` : !budgetPaise ? 'Enter your offer.' : offer && !offer.offerOk ? 'Raise the offer or ask for fewer views.' : short ? 'Your offer is more than you have free in your wallet.' : '',
    pick === 'me' && pref.length === 0 ? 'Pick at least one creator, or let us match one.' : '',
    noPlan ? 'Choose a plan first.' : '',
  ];
  const firstBlocked = block.findIndex((b) => b);
  const go = (n: number) => { setStep(n); setSeen((s) => Math.max(s, n)); top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const next = () => { if (block[step]) { toast(block[step]!, true); return; } go(step + 1); };
  const send = async () => {
    if (firstBlocked >= 0) { go(firstBlocked); toast(block[firstBlocked]!, true); return; }
    const ok = await run(() => api('/brand/campaigns', { body: { ...f, title: f.title.trim(), targetUrl: f.targetUrl.trim(), description: f.description || undefined, viewsTarget: v, budgetPaise, imageKey: img?.key ?? null, preferredCreatorIds: pick === 'me' ? pref : [] } }));
    if (ok) { clearDraft(); setSent(true); top.current?.scrollIntoView({ behavior: 'smooth' }); }
  };
  const upload = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Choose a JPG or PNG picture.', true); return; }
    setImgBusy(true);
    try { setImg(await uploadPicture(file, 'campaign')); } catch (err) { toast(err instanceof Error ? err.message : 'Upload failed', true); } finally { setImgBusy(false); }
  };

  const brandName = prof.data?.businessName || me?.displayName || 'Your business';
  const pool = (() => {
    const seenIds = new Set<string>(); const out: CreatorCard[] = [];
    for (const c of [...(wanted.data ? [wanted.data] : []), ...extra, ...(savedList.data ?? []), ...(matches.data ?? [])]) if (!seenIds.has(c.id)) { seenIds.add(c.id); out.push(c); }
    const picked = out.filter((c) => pref.includes(c.id));
    return [...picked, ...out.filter((c) => !pref.includes(c.id))].slice(0, Math.max(9, picked.length));
  })();

  if (sent) return (
    <div className="page dxp nc" ref={top}>
      <section className="nc-sent">
        <Clip name="form-sent-loop" loop label="A paper plane flies out of a megaphone with gold coins" className="nc-sent-clip" />
        <h1>Sent for review</h1>
        <p>{f.title} is with our team. We usually review within a day, then match a verified creator and start counting real views.</p>
        <ol className="nc-after">
          <li><b>Review</b><span>Within a day. Nothing is charged if we reject it.</span></li>
          <li><b>Creator matched</b><span>{pick === 'me' && pref.length ? 'We ask the creators you picked first.' : 'A verified creator who fits the topic.'}</span></li>
          <li><b>Views counted live</b><span>Watch them arrive on your dashboard.</span></li>
        </ol>
        <div className="nc-sent-act"><Link className="btn" href="/brand">Go to the dashboard</Link><button className="btn sec" onClick={() => { setSent(false); setStep(0); setSeen(0); setF({ title: '', targetUrl: '', category: f.category, description: '' }); setImg(null); setPref([]); setPick('us'); wallet.reload(); }}>Start another campaign</button></div>
      </section>
    </div>
  );

  return (
    <div className="page dxp nc" ref={top}>
      <div className="nc-head">
        <div><span className="dx-date">{from ? 'Running a campaign again' : 'New campaign'}</span><h1>{STEPS[step]!.title}</h1></div>
        <Link href="/brand" className="btn sec sm">Cancel</Link>
      </div>
      {restored && <div className="nc-draft"><Icon n="check" /><span>We kept your draft from last time.</span><button type="button" className="linkbtn" onClick={startOver}>Start over</button></div>}
      <ol className="nc-rail" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s.label} className={i === step ? 'now' : i < step || i <= seen ? 'done' : ''}>
            <button type="button" disabled={i > seen} onClick={() => go(i)} aria-current={i === step ? 'step' : undefined}>
              <span className="nr-n">{i < step || (i <= seen && i !== step && !block[i]) ? <Icon n="check" /> : i + 1}</span><span className="nr-l">{s.label}</span>
            </button>
          </li>))}
      </ol>
      {noPlan && <div className="note warn">You need an active plan before sending a campaign. <Link href="/brand/plans" className="strong">Choose a plan</Link></div>}

      <div className="nc-grid">
        <section className="nc-card" aria-labelledby="nc-step">
          <div className="nc-step-h"><Ico3 n={STEPS[step]!.art} size={64} /><div><h2 id="nc-step">{STEPS[step]!.label}</h2><p>{STEPS[step]!.sub}</p></div></div>

          {step === 0 && <div className="nc-fields">
            <label className="nc-f"><span>Campaign name</span>
              <input className="in lg" autoFocus value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Hiring: customer support team, Pune" /></label>
            <label className="nc-f"><span>Link people should visit</span>
              <div className={`nc-url${badUrl ? ' neg' : domainOf(f.targetUrl) ? ' ok' : ''}`}><Icon n="globe" /><input className="in lg" type="url" inputMode="url" value={f.targetUrl} onChange={(e) => setF({ ...f, targetUrl: e.target.value })} onBlur={() => { const t = f.targetUrl.trim(); if (t && !/^https?:\/\//i.test(t) && /\./.test(t)) setF({ ...f, targetUrl: `https://${t}` }); }} placeholder="https://yourcompany.com/careers" />
                {domainOf(f.targetUrl) && !badUrl && <a href={f.targetUrl.trim()} target="_blank" rel="noreferrer" className="nc-test">Test<Icon n="link" /></a>}</div>
              <small className={badUrl ? 'neg' : ''}>{badUrl ? 'Enter the full link, starting with https://' : 'Your careers page, landing page or shop. Check it opens before you send.'}</small></label>
            <div className="nc-f"><span>Topic</span>
              <div className="nc-topics" role="radiogroup" aria-label="Topic">{TOPICS.map((t) => (
                <button type="button" role="radio" aria-checked={f.category === t.k} key={t.k} className={f.category === t.k ? 'on' : ''} onClick={() => setF({ ...f, category: t.k })}><Icon n={t.icon} />{t.label}</button>))}</div>
              <small>We match creators who post about this.</small></div>
            <div className="nc-f"><span>Picture for creators to post <em>optional</em></span>
              <label className={`nc-drop${drag ? ' drag' : ''}${img ? ' has' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void upload(e.dataTransfer.files?.[0]); }}>
                <input type="file" accept="image/*" hidden disabled={imgBusy} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void upload(file); }} />
                {img ? <img src={img.url} alt="Campaign picture" /> : <span className="nd-ic"><Icon n="upload" /></span>}
                <span className="nd-t">{imgBusy ? 'Uploading…' : img ? <><b>Picture added</b><small>Tap to change it</small></> : <><b>Drop a poster or photo here</b><small>or tap to choose. JPG or PNG. Creators post it with your link.</small></>}</span>
                {img && <button type="button" className="nd-x" aria-label="Remove picture" onClick={(e) => { e.preventDefault(); setImg(null); }}><Icon n="x" /></button>}
              </label></div>
            <label className="nc-f"><span>What creators should say <em>optional</em></span>
              <textarea className="in" rows={4} maxLength={1000} placeholder="We are hiring 20 support agents in Pune. Freshers welcome. Walk-in on Saturday, 10 am to 4 pm." value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
              <small>{f.description.length}/1000. The key facts in a line or two work best.</small></label>
          </div>}

          {step === 1 && <div className="nc-fields">
            <div className="nc-f"><span>Real views you want</span>
              <div className="nc-views">{VIEWS.map((n) => (
                <button type="button" key={n} className={v === n ? 'on' : ''} onClick={() => setViews(String(n))}><b>{compact(n)}</b><small>real views</small></button>))}
                <label className={`nc-vc${!VIEWS.includes(v) ? ' on' : ''}`}><small>Other</small><input inputMode="numeric" value={VIEWS.includes(v) ? '' : views} placeholder="e.g. 7,500" onChange={(e) => setViews(e.target.value.replace(/[^0-9]/g, ''))} /></label>
              </div>
              <small className={offer && !offer.viewsOk ? 'neg' : ''}>{offer && !offer.viewsOk ? `At least ${num(offer.minViews)} views.` : 'One view per person per day. Bots and repeat visits never count.'}</small></div>
            <div className="nc-f"><span>Your offer for {num(v)} views</span>
              <div className="nc-money"><em>₹</em><input inputMode="decimal" value={budget} placeholder="0" onChange={(e) => setBudget(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
              <input type="range" className="nc-range" min={0} max={Math.max(10000, Math.ceil(bal / 100 / 1000) * 1000, (budgetPaise / 100) * 1.5)} step={100} value={budgetPaise / 100} onChange={(e) => setBudget(e.target.value)} aria-label="Offer in rupees" />
              <div className={`nc-tier t-${tier ?? 'none'}`} aria-live="polite">
                <div className="nt-bar">{(['low', 'fair', 'good', 'great'] as Tier[]).map((t, i) => <i key={t} className={tier && ['low', 'fair', 'good', 'great'].indexOf(tier) >= i ? 'on' : ''} />)}</div>
                <div className="nt-t"><b>{tier ? TIER[tier].label : 'Enter an offer'}</b><span>{tier ? TIER[tier].note : 'We tell you at once if it is enough.'}</span></div>
              </div></div>
            <div className="nc-wallet">
              <div><small>Free in your wallet</small><b>{inr(bal)}</b></div>
              <div><small>Reserved for this</small><b>{inr(budgetPaise)}</b></div>
              <div><small>Free after</small><b className={short ? 'neg' : ''}>{inr(bal - budgetPaise)}</b></div>
              <div className="nw-bar"><i style={{ width: `${bal > 0 ? Math.min(100, (budgetPaise / bal) * 100) : budgetPaise ? 100 : 0}%` }} className={short ? 'neg' : ''} /></div>
              {short && <p className="neg">You need {inr(budgetPaise - bal)} more free credit. <Link href="/brand/plans" className="strong">Top up</Link></p>}
            </div>
          </div>}

          {step === 2 && <div className="nc-fields">
            <div className="nc-pick" role="radiogroup" aria-label="Who picks the creator">
              <button type="button" role="radio" aria-checked={pick === 'us'} className={pick === 'us' ? 'on' : ''} onClick={() => setPick('us')}><Icon n="verified" /><span><b>Match me with a creator</b><small>Recommended. We pick a verified creator who posts about {TOPICS.find((t) => t.k === f.category)?.label.toLowerCase()} and is free now.</small></span></button>
              <button type="button" role="radio" aria-checked={pick === 'me'} className={pick === 'me' ? 'on' : ''} onClick={() => setPick('me')}><Icon n="users" /><span><b>I&apos;ll suggest creators</b><small>Pick up to 5. We ask them first, then match someone else if they are busy.</small></span></button>
            </div>
            {pick === 'me' && (pool.length === 0
              ? <div className="nc-empty">No creators to show yet. <button type="button" className="linkbtn strong" onClick={() => setFinder(true)}>Search all creators</button></div>
              : <><div className="nc-creators">{pool.map((c) => { const on = pref.includes(c.id); return (
                  <button type="button" key={c.id} aria-pressed={on} className={`nc-cr${on ? ' on' : ''}`} disabled={!on && pref.length >= 5} onClick={() => setPref(on ? pref.filter((x) => x !== c.id) : [...pref, c.id])}>
                    <span className="ncr-av"><Avatar role="creator" name={c.name} size={48} src={c.avatarUrl} />{on && <i><Icon n="check" /></i>}</span>
                    <span className="ncr-t"><b>{c.name}</b><small>{[c.city, c.niches.slice(0, 2).join(', ')].filter(Boolean).join(', ')}</small>
                      <span className="ncr-s"><span><b>{c.followers ? compact(c.followers) : '—'}</b> followers</span><span><b>{c.reliability}</b> reliability</span>{c.tasksDone > 0 && <span><b>{c.tasksDone}</b> done</span>}</span></span>
                    {c.saved && <em className="ncr-saved"><Icon n="heart" /></em>}
                  </button>); })}</div>
                <small className="mut">{pref.length} of 5 picked. <button type="button" className="linkbtn strong" onClick={() => setFinder(true)}>Find more creators</button></small></>)}
            {finder && <CreatorFinder topic={f.category} picked={pref} onClose={() => setFinder(false)}
              onToggle={(c) => { if (pref.includes(c.id)) setPref(pref.filter((x) => x !== c.id)); else if (pref.length < 5) { setPref([...pref, c.id]); setExtra((e) => e.some((x) => x.id === c.id) ? e : [...e, c]); } else toast('You can pick up to 5 creators.', true); }} />}
          </div>}

          {step === 3 && <div className="nc-fields nc-review">
            {[
              { i: 0, h: 'Your link', rows: [['Name', f.title], ['Link', f.targetUrl], ['Topic', TOPICS.find((t) => t.k === f.category)?.label ?? f.category], ['Picture', img ? 'Added' : 'None'], ['Note', f.description || 'None']] },
              { i: 1, h: 'Views and budget', rows: [['Real views', num(v)], ['Your offer', inr(budgetPaise)], ['Per 1,000 views', per1000 ? inr(per1000) : '—'], ['Offer', tier ? TIER[tier].label : '—']] },
              { i: 2, h: 'Creators', rows: [['Who shares it', pick === 'us' ? 'We match a verified creator' : pool.filter((c) => pref.includes(c.id)).map((c) => c.name).join(', ') || 'None picked']] },
            ].map((g) => (
              <div key={g.h} className={`nr-g${block[g.i] ? ' neg' : ''}`}>
                <div className="nr-h"><b>{g.h}</b><button type="button" className="linkbtn" onClick={() => go(g.i)}>Edit</button></div>
                <dl>{g.rows.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}</dl>
                {block[g.i] && <p className="neg">{block[g.i]}</p>}
              </div>))}
            <div className="note info">{inr(budgetPaise)} is reserved in your wallet while we review and while it runs. When it ends you pay only for the real views delivered and the rest is free again. If we reject it, nothing is charged.</div>
          </div>}

          <div className="nc-nav">
            {step > 0 ? <button type="button" className="btn sec" onClick={() => go(step - 1)}>Back</button> : <span />}
            {step < 3
              ? <button type="button" className="btn" onClick={next}>Continue<Icon n="chev" /></button>
              : <button type="button" className="btn nc-send" disabled={busy} onClick={send}><Icon n="megaphone" />{busy ? 'Sending…' : 'Send for review'}</button>}
          </div>
        </section>

        <aside className={`nc-side${step === 3 ? ' show' : ''}`}>
          <div className="nc-prev">
            <small className="np-cap">How creators see it</small>
            <div className="np-card">
              <div className="np-img">{img ? <img src={img.url} alt="" /> : <img className="cov" src={`/covers/cover-${f.category}.webp`} alt="" />}<em>{TOPICS.find((t) => t.k === f.category)?.label}</em></div>
              <div className="np-b">
                <div className="np-brand"><Avatar role="brand" name={brandName} size={26} src={me?.avatarUrl} /><span>{brandName}</span></div>
                <b className="np-title">{f.title || 'Your campaign name'}</b>
                <p>{f.description || 'Your note to creators shows here.'}</p>
                <div className="np-link"><Icon n="globe" />{domainOf(f.targetUrl) || 'yourcompany.com'}</div>
              </div>
            </div>
          </div>
          <div className="nc-sum">
            <div className="ns-row"><span>Real views</span><b>{num(v)}</b></div>
            <div className="ns-row"><span>Your offer</span><b>{inr(budgetPaise)}</b></div>
            <div className="ns-row"><span>Per 1,000 views</span><b>{per1000 ? inr(per1000) : '—'}</b></div>
            <div className={`ns-tier t-${tier ?? 'none'}`}><span>Offer</span><b>{tier ? TIER[tier].label : '—'}</b></div>
            <p>You pay only for views delivered. The rest of the offer comes back to your wallet.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
