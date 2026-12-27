'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { compact } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { TImg, Async, Avatar, Empty, Icon, Page } from '@/components/ui';
import type { CreatorCard } from '@/components/CreatorCards';
import { CompareSheet, MkCard, TOPICS, TOPIC_ICON, cap, coverOf, proofOf } from '@/components/MediaKit';

const LANGS = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Punjabi'];

export default function FindCreators() {
  const [q, setQ] = useState(''); const [dq, setDq] = useState('');
  const [niche, setNiche] = useState(''); const [lang, setLang] = useState(''); const [sort, setSort] = useState('best'); const [saved, setSaved] = useState(false);
  const [picks, setPicks] = useState<string[]>([]); const [comparing, setComparing] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDq(q), 300); return () => clearTimeout(t); }, [q]);
  const qs = new URLSearchParams({ ...(dq ? { q: dq } : {}), ...(niche ? { niche } : {}), ...(lang ? { language: lang } : {}), sort, ...(saved ? { saved: '1' } : {}) }).toString();
  const list = useApi<CreatorCard[]>(`/brand/creators?${qs}`);
  const [rows, setRows] = useState<CreatorCard[] | null>(null);
  const [known, setKnown] = useState<Record<string, CreatorCard>>({});
  useEffect(() => { if (list.data) { setRows(list.data); setKnown((k) => ({ ...k, ...Object.fromEntries(list.data!.map((c) => [c.id, c])) })); } }, [list.data]);
  const mark = (id: string, s: boolean) => { setRows((r) => (r ?? []).map((c) => (c.id === id ? { ...c, saved: s } : c)).filter((c) => !saved || c.saved)); setKnown((k) => (k[id] ? { ...k, [id]: { ...k[id]!, saved: s } } : k)); };
  const pick = (id: string) => setPicks((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id]));
  const filtered = !!(dq || niche || lang || saved);
  const total = rows?.length ?? 0;

  return (
    <Page title="Find creators" icon="search" tone="brand">
      <div className="dxp fc">
        <section className="dx-pulse isl fc-hero">
          <div className="fc-hero-t">
            <span className="dp-l">Verified creators, checked by our team</span>
            <h2>{rows ? `${total} ${total === 1 ? 'creator' : 'creators'} ready to share your campaign` : 'Creators ready to share your campaign'}</h2>
            <span className="dp-s">Every channel is checked, and you pay only for real views they deliver.</span>
          </div>
          <label className="fc-search"><Icon n="search" /><input placeholder="Search by name, city or topic" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search creators" />{q && <button type="button" onClick={() => setQ('')} aria-label="Clear search"><Icon n="x" /></button>}</label>
        </section>

        <div className="fc-bar">
          <div className="fc-topics" role="group" aria-label="Topic">
            <button type="button" className={!niche ? 'on' : ''} onClick={() => setNiche('')}><Icon n="users" />All</button>
            {TOPICS.map((n) => <button type="button" key={n} className={niche === n ? 'on' : ''} onClick={() => setNiche(niche === n ? '' : n)}><Icon n={TOPIC_ICON[n]!} />{cap(n)}</button>)}
          </div>
          <div className="fc-filters">
            <select className="in" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language"><option value="">Any language</option>{LANGS.map((l) => <option key={l}>{l}</option>)}</select>
            <select className="in" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="best">Best match</option><option value="followers">Most followers</option><option value="reliability">Most reliable</option><option value="delivered">Most views delivered</option></select>
            <button type="button" className={`btn sec fc-saved${saved ? ' on' : ''}`} aria-pressed={saved} onClick={() => setSaved(!saved)}><Icon n="heart" />Saved</button>
          </div>
        </div>

        <Async state={{ ...list, data: rows }} sk="cards">{(r) => {
          if (r.length === 0) return <div className="dx-card"><Empty art="no-results" title={saved ? 'No saved creators yet' : 'No creators match'} hint={saved ? 'Tap the heart on a creator to save them for your campaigns.' : 'Try another topic or language.'} action={filtered ? <button className="btn sec" onClick={() => { setQ(''); setNiche(''); setLang(''); setSaved(false); }}>Clear filters</button> : undefined} /></div>;
          const spot = !filtered && sort === 'best' && r.length >= 6 ? r.slice(0, 3) : [];
          const rest = spot.length ? r.slice(3) : r;
          return (
            <>
              {spot.length > 0 && <>
                <div className="dx-h"><h2>Top picks right now</h2><span>Most reliable, with real results here</span></div>
                <div className="fc-spot">{spot.map((c, i) => (
                  <Link key={c.id} href={`/brand/creators/${c.id}`} className="fc-sp">
                    <TImg src={coverOf(c.niches)} alt="" />
                    <span className="fc-rank">{i + 1}</span>
                    <div className="fc-sp-b">
                      <Avatar role="creator" name={c.name} size={56} src={c.avatarUrl} />
                      <div><b>{c.name}</b><small>{c.niches.slice(0, 2).map(cap).join(', ')}{c.city ? `, ${c.city}` : ''}</small><em>{proofOf(c)}</em></div>
                      <span className="fc-sp-n"><b>{compact(c.followers)}</b><small>followers</small></span>
                    </div>
                  </Link>))}</div>
              </>}
              {rest.length > 0 && <>
                <div className="dx-h"><h2>{spot.length ? 'All creators' : niche ? `${cap(niche)} creators` : saved ? 'Saved creators' : 'Creators'}</h2><span>{spot.length ? `${rest.length} more` : `${r.length} found`}. Tap the layers icon to compare up to 3.</span></div>
                <div className="mk-grid">{rest.map((c) => <MkCard key={c.id} c={c} onSaved={(s) => mark(c.id, s)} picked={picks.includes(c.id)} onPick={() => pick(c.id)} />)}</div>
              </>}
            </>);
        }}</Async>

        {picks.length > 0 && (
          <div className="mk-cmpbar" role="region" aria-label="Compare">
            <div className="mk-cmp-avs">{picks.map((id) => known[id] && <Avatar key={id} role="creator" name={known[id]!.name} size={36} src={known[id]!.avatarUrl} />)}</div>
            <span>{picks.length} of 3 picked</span>
            <button className="btn sec sm" onClick={() => setPicks([])}>Clear</button>
            <button className="btn gold sm" disabled={picks.length < 2} onClick={() => setComparing(true)}>Compare{picks.length >= 2 ? ` ${picks.length}` : ''}</button>
          </div>)}
        {comparing && <CompareSheet people={picks.map((id) => known[id]).filter((x): x is CreatorCard => !!x)} onClose={() => setComparing(false)} onRemove={(id) => { const next = picks.filter((x) => x !== id); setPicks(next); if (next.length < 2) setComparing(false); }} />}
      </div>
    </Page>
  );
}
