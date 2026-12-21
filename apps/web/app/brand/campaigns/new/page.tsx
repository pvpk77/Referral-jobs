'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { inr, num, paiseToRupees, rupeesToPaise } from '@/lib/format';
import { useAction, useApi, useToast } from '@/lib/hooks';
import { Avatar, Card, Field, Icon, Modal, Page } from '@/components/ui';
import type { BrandCampaign } from '@/lib/brand';
import { uploadPicture } from '@/lib/upload';
import type { CreatorCard } from '@/components/CreatorCards';

interface Offer { minViews: number; viewsOk: boolean; offerOk: boolean }
interface Wallet { balancePaise: number; heldPaise: number; subscription: null | { campaignsLeft: number | null } }
const CATS = ['jobs', 'tech', 'fashion', 'food', 'travel', 'finance', 'education', 'gaming', 'lifestyle', 'business'];

export default function NewCampaign() {
  const router = useRouter();
  const wallet = useApi<Wallet>('/brand/wallet');
  const { run, busy } = useAction();
  const sp = useSearchParams();
  const from = sp.get('from');
  const want = sp.get('creator');
  const savedList = useApi<CreatorCard[]>('/brand/creators?saved=1');
  const wanted = useApi<CreatorCard>(want ? `/brand/creators/${want}` : null);
  const [pref, setPref] = useState<string[]>(want ? [want] : []);
  const old = useApi<BrandCampaign[]>(from ? '/brand/campaigns' : null);
  const [confirm, setConfirm] = useState(false);
  const [f, setF] = useState({ title: '', targetUrl: '', category: 'jobs', description: '' });
  const [views, setViews] = useState('3000');
  const [budget, setBudget] = useState('');
  const [offer, setOffer] = useState<Offer | null>(null);
  const [img, setImg] = useState<{ key: string; url: string } | null>(null);
  const [imgBusy, setImgBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    const c = old.data?.find((x) => x.id === from);
    if (!c) return;
    setF({ title: c.title, targetUrl: c.targetUrl, category: c.category ?? 'jobs', description: c.description ?? '' });
    setViews(String(c.viewsTarget)); setBudget(paiseToRupees(c.budgetPaise));
  }, [old.data, from]);
  const v = parseInt(views, 10) || 0;
  const budgetPaise = budget ? rupeesToPaise(budget) : 0;
  useEffect(() => {
    if (v <= 0 || budgetPaise <= 0) { setOffer(null); return; }
    const t = setTimeout(() => { api<Offer>(`/brand/offer-check?views=${v}&budget=${budgetPaise}`).then(setOffer).catch(() => {}); }, 300);
    return () => clearTimeout(t);
  }, [v, budgetPaise]);
  const bal = wallet.data?.balancePaise ?? 0;
  const held = wallet.data?.heldPaise ?? 0;
  const short = budgetPaise > bal;
  const fewViews = offer ? !offer.viewsOk : false;
  const low = offer ? offer.viewsOk && !offer.offerOk : false;
  const noPlan = wallet.data && !wallet.data.subscription;
  const badUrl = !!f.targetUrl && !/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(f.targetUrl.trim());
  const why = noPlan ? 'Choose a plan first.' : !f.title.trim() ? 'Give the campaign a name.' : !f.targetUrl.trim() ? 'Add the link people should visit.' : badUrl ? 'Enter the full link, starting with https://' : v <= 0 ? 'Enter how many views you want.' : fewViews ? `Ask for at least ${num(offer!.minViews)} views.` : !budgetPaise ? 'Enter what you will pay.' : low ? 'Raise your offer or lower the views.' : short ? 'Top up your wallet first.' : '';

  return (
    <Page title="New campaign" icon="plus" tone="brand">
      <div className="grid g21" style={{ alignItems: 'start' }}>
        <Card>
          <form className="col" style={{ gap: 18 }} onSubmit={async (e) => {
            e.preventDefault();
            if (!why) setConfirm(true);
          }}>
            <div className="sec-n" style={{ marginBottom: 0 }}><span className="n">1</span><h2>What are you promoting?</h2></div>
            <Field label="Campaign name"><input className="in" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Hiring: customer support" /></Field>
            <Field label="Link people should visit" hint={badUrl ? 'Enter the full link, starting with https://' : 'Your careers page, landing page or website.'}><input className="in" type="url" required aria-invalid={badUrl} value={f.targetUrl} onChange={(e) => setF({ ...f, targetUrl: e.target.value })} placeholder="https://" /></Field>
            <Field label="Category"><select className="in" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <div className="sec-n" style={{ marginBottom: 0, marginTop: 6 }}><span className="n">2</span><h2>How many views, and what will you pay?</h2></div>
            <Field label="Views you want" hint={fewViews ? `At least ${num(offer!.minViews)} views.` : 'Only real visitors count.'}>
              <div className="col" style={{ gap: 8 }}>
                <div className="presets" role="group" aria-label="Common view targets">{[1000, 3000, 5000, 10000, 25000].map((n) => <button type="button" key={n} className={v === n ? 'on' : ''} onClick={() => setViews(String(n))}>{num(n)}</button>)}</div>
                <input className="in" type="number" min={1} required value={views} onChange={(e) => setViews(e.target.value)} />
              </div>
            </Field>
            <Field label="What you will pay for these views, in ₹" hint="Our team reviews every offer. You are charged only for the views delivered.">
              <input className="in" inputMode="decimal" required placeholder="For example 5000" value={budget} onChange={(e) => setBudget(e.target.value)} />
            </Field>
            {low && <div className="err">This offer is too low for {num(v)} views. Increase your offer or lower the views.</div>}
            <div className="sec-n" style={{ marginBottom: 0, marginTop: 6 }}><span className="n">3</span><h2>Notes for creators</h2></div>
            <div className="lb"><span>Picture for creators to post (optional)</span>
              <div className="campimg">
                {img ? <img src={img.url} alt="Campaign picture" /> : <span className="ph"><Icon n="image" /></span>}
                <div className="col" style={{ gap: 6 }}>
                  <small className="mut">A poster or photo creators can share with your link. JPG or PNG.</small>
                  <div className="row" style={{ gap: 8 }}>
                    <label className="btn sec sm"><Icon n="upload" />{imgBusy ? 'Uploading…' : img ? 'Change' : 'Upload'}
                      <input type="file" accept="image/*" hidden disabled={imgBusy} onChange={async (e) => {
                        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
                        setImgBusy(true);
                        try { setImg(await uploadPicture(file, 'campaign')); } catch (err) { toast(err instanceof Error ? err.message : 'Upload failed', true); } finally { setImgBusy(false); }
                      }} /></label>
                    {img && <button type="button" className="linkbtn" onClick={() => setImg(null)}>Remove</button>}
                  </div>
                </div>
              </div>
            </div>
            {(() => {
              const pool = [...(wanted.data ? [wanted.data] : []), ...(savedList.data ?? []).filter((c) => c.id !== want)];
              return (
                <div className="lb"><span>Creators you would like (optional)</span>
                  {pool.length === 0
                    ? <small className="mut">Save creators in <Link href="/brand/creators" className="strong">Find creators</Link> to pick them here. Our team picks the best match otherwise.</small>
                    : <><div className="prefpick">{pool.map((c) => { const on = pref.includes(c.id); return (
                        <button type="button" key={c.id} aria-pressed={on} className={on ? 'on' : ''} disabled={!on && pref.length >= 5}
                          onClick={() => setPref(on ? pref.filter((x) => x !== c.id) : [...pref, c.id])}>
                          <Avatar role="creator" name={c.name} size={36} src={c.avatarUrl} /><span><b>{c.name}</b><small>{c.niches.slice(0, 2).join(', ')}</small></span>{on && <Icon n="check" />}
                        </button>); })}</div>
                      <small className="mut">Up to 5. Our team assigns one of them if they are free.</small></>}
                </div>);
            })()}
            <Field label="Anything creators should know? (optional)"><textarea className="in" rows={4} placeholder="Example: We are hiring 20 support agents in Pune. Freshers welcome. Mention that walk-in is on Saturday." value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <div className="row wrap" style={{ gap: 12 }}><button className="btn" disabled={busy || !!why}>Review and send</button><Link className="btn sec" href="/brand">Cancel</Link>{why && <small className="mut">{why}</small>}</div>
          </form>
        </Card>
        <div className="col">
          <Card title="Your campaign at a glance" className="sticky">
            <div className="col" style={{ gap: 8 }}>
              <div className="row"><span className="mut">Views</span><div className="sp" /><b>{num(v)}</b></div>
              <div className="row"><span className="mut">Your offer</span><div className="sp" /><b>{inr(budgetPaise)}</b></div>
              <div className="row"><span className="mut">Wallet</span><div className="sp" /><b>{inr(bal + held)}</b></div>
              <div className="row"><span className="mut">Free to use now</span><div className="sp" /><b>{inr(bal)}</b></div>
              <div className="row"><span className="mut">Free after this</span><div className="sp" /><b style={{ color: short ? 'var(--bad)' : undefined }}>{inr(bal - budgetPaise)}</b></div>
              <div className={`meter${short ? ' bad' : ''}`} aria-hidden="true"><i className="a" style={{ width: `${bal > 0 ? Math.min(100, (budgetPaise / bal) * 100) : 0}%` }} /></div>
              <small className="mut">{short ? 'More than you have free in your wallet.' : `${bal > 0 ? Math.round((budgetPaise / bal) * 100) : 0}% of what is free in your wallet`}</small>
            </div>
          </Card>
          {short && <div className="note bad">You have {inr(budgetPaise - bal)} too little free in your wallet. <Link href="/brand/plans" className="strong">Top up</Link></div>}
          {noPlan && <div className="note">You need an active plan first. <Link href="/brand/plans" className="strong">Choose a plan</Link></div>}
          <ol className="next"><li><Icon n="check" /><span>We review your campaign, usually within a day.</span></li><li><Icon n="check" /><span>We match it with a creator and set the deadline.</span></li><li><Icon n="check" /><span>Real visits are counted. You only pay for what is delivered.</span></li></ol>
          <div className="note info">Your offer stays in your wallet, reserved, until the campaign ends. Then you are charged for the views delivered and the rest is free again. If we reject the campaign, nothing is charged.</div>
        </div>
      </div>
      {confirm && (
        <Modal title="Send this campaign for review?" onClose={() => setConfirm(false)}>
          <div className="col">
            <div><b>{f.title}</b><div className="mut">{f.targetUrl}</div></div>
            <div className="grid g2"><div className="stat"><small>Views</small><b>{num(v)}</b></div><div className="stat"><small>Your offer</small><b>{inr(budgetPaise)}</b></div></div>
            <small className="mut">{inr(budgetPaise)} is reserved in your wallet while we review and while it runs. You are charged only for views delivered. If we reject it, nothing is charged.</small>
            <div className="row"><div className="sp" /><button className="btn sec" onClick={() => setConfirm(false)}>Back</button>
              <button className="btn" disabled={busy} onClick={async () => { if (await run(() => api('/brand/campaigns', { body: { ...f, description: f.description || undefined, viewsTarget: v, budgetPaise, imageKey: img?.key ?? null, preferredCreatorIds: pref } }), 'Campaign sent for review')) router.replace('/brand'); }}>Send for review</button></div>
          </div>
        </Modal>)}
    </Page>
  );
}
