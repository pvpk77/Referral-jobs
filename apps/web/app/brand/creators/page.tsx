'use client';
import { useEffect, useState } from 'react';
import { useApi } from '@/lib/hooks';
import { Async, Card, Empty, Icon, Page } from '@/components/ui';
import { CreatorTile, type CreatorCard } from '@/components/CreatorCards';

const NICHES = ['jobs', 'tech', 'fashion', 'food', 'travel', 'finance', 'education', 'gaming', 'lifestyle', 'business'];
const LANGS = ['English', 'Hindi', 'Telugu', 'Tamil', 'Kannada', 'Malayalam', 'Marathi', 'Bengali', 'Gujarati', 'Punjabi'];

export default function FindCreators() {
  const [q, setQ] = useState(''); const [dq, setDq] = useState('');
  const [niche, setNiche] = useState(''); const [lang, setLang] = useState(''); const [sort, setSort] = useState('best'); const [saved, setSaved] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDq(q), 300); return () => clearTimeout(t); }, [q]);
  const qs = new URLSearchParams({ ...(dq ? { q: dq } : {}), ...(niche ? { niche } : {}), ...(lang ? { language: lang } : {}), sort, ...(saved ? { saved: '1' } : {}) }).toString();
  const list = useApi<CreatorCard[]>(`/brand/creators?${qs}`);
  const [rows, setRows] = useState<CreatorCard[] | null>(null);
  useEffect(() => { if (list.data) setRows(list.data); }, [list.data]);
  const mark = (id: string, s: boolean) => setRows((r) => (r ?? []).map((c) => (c.id === id ? { ...c, saved: s } : c)).filter((c) => !saved || c.saved));

  return (
    <Page title="Find creators" icon="search" tone="brand">
      <div className="dirbar">
        <label className="dsearch"><Icon n="search" /><input className="in" placeholder="Search by name, city or topic" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search creators" /></label>
        <select className="in" value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language"><option value="">Any language</option>{LANGS.map((l) => <option key={l}>{l}</option>)}</select>
        <select className="in" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort"><option value="best">Best match</option><option value="followers">Most followers</option><option value="reliability">Most reliable</option><option value="delivered">Most views delivered</option></select>
        <button type="button" className={`btn sec${saved ? ' on' : ''}`} aria-pressed={saved} onClick={() => setSaved(!saved)}><Icon n="heart" />Saved</button>
      </div>
      <div className="chiprow" role="group" aria-label="Topic">
        <button type="button" className={!niche ? 'on' : ''} onClick={() => setNiche('')}>All topics</button>
        {NICHES.map((n) => <button type="button" key={n} className={niche === n ? 'on' : ''} onClick={() => setNiche(niche === n ? '' : n)}>{n}</button>)}
      </div>
      <Async state={{ ...list, data: rows }} sk="cards">{(r) => r.length === 0
        ? <Card><Empty art="no-results" title={saved ? 'No saved creators yet' : 'No creators match'} hint={saved ? 'Tap the heart on a creator to save them for your campaigns.' : 'Try another topic or language.'} /></Card>
        : <><small className="mut">{r.length} verified creator{r.length === 1 ? '' : 's'}</small><div className="cgrid">{r.map((c) => <CreatorTile key={c.id} c={c} onSaved={(s) => mark(c.id, s)} />)}</div></>}
      </Async>
    </Page>
  );
}
