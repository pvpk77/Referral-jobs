'use client';
import { useRef, useState } from 'react';
import { api, errorText } from '@/lib/api';
import { ago, num } from '@/lib/format';
import { useApi, useToast } from '@/lib/hooks';
import { uploadPicture } from '@/lib/upload';
import { Icon } from './ui';

export interface PostLink { id: string; url: string; platform: string | null; addedAt: string }
export interface ViewReport { id: string; views: number; approvedViews: number | null; status: string; proofUrl: string | null; note: string | null; reason: string | null; byAdmin: boolean; at: string; decidedAt: string | null }
export interface PostViewsData { posts: PostLink[]; reports: ViewReport[]; reportedViews: number; linkViews: number }

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\.|^m\./, ''); } catch { return u; } };
const short = (u: string) => { try { const x = new URL(u); return `${x.hostname.replace(/^www\.|^m\./, '')}${x.pathname.length > 1 ? x.pathname.slice(0, 26) + (x.pathname.length > 26 ? '…' : '') : ''}`; } catch { return u; } };
const mark = (p: string | null) => (p ?? '•').slice(0, 2);

function Split({ d, admin }: { d: PostViewsData; admin?: boolean }) {
  return (
    <div className="pv2-split">
      <div><Icon n="link" /><span><b>{num(d.linkViews)}</b><small>{admin ? 'Through the link, counted automatically' : 'From your link, counted by us'}</small></span></div>
      <div><Icon n="eye" /><span><b>{num(d.reportedViews)}</b><small>{admin ? 'From the post, checked by you' : 'From your post, checked by our team'}</small></span></div>
    </div>
  );
}

function PostList({ posts, onRemove }: { posts: PostLink[]; onRemove?: (id: string) => void }) {
  if (!posts.length) return null;
  return (
    <ul className="pv2-posts">
      {posts.map((p) => (
        <li key={p.id}>
          <span className={`pv2-pf pf-${(p.platform ?? 'web').toLowerCase()}`} aria-hidden="true">{mark(p.platform)}</span>
          <a href={p.url} target="_blank" rel="noreferrer noopener"><b>{p.platform ?? host(p.url)}</b><small>{short(p.url)}</small></a>
          {onRemove && <button className="pv2-x" aria-label={`Remove ${p.platform ?? 'post'} link`} onClick={() => onRemove(p.id)}><Icon n="x" /></button>}
        </li>))}
    </ul>
  );
}

function History({ reports }: { reports: ViewReport[] }) {
  const done = reports.filter((r) => r.status !== 'pending').slice(0, 4);
  if (!done.length) return null;
  return (
    <ul className="pv2-hist">
      {done.map((r) => (
        <li key={r.id} className={r.status}>
          <Icon n={r.status === 'approved' ? 'check' : 'x'} />
          <span>{r.status === 'approved'
            ? <>{r.byAdmin ? 'Set by our team' : 'Accepted'}: <b>{num(r.approvedViews ?? r.views)}</b> views{!r.byAdmin && r.approvedViews !== null && r.approvedViews !== r.views ? ` (you sent ${num(r.views)})` : ''}</>
            : <>Not accepted: {num(r.views)} views{r.reason ? `. ${r.reason}` : ''}</>}</span>
          <small>{ago(r.decidedAt ?? r.at)}</small>
        </li>))}
    </ul>
  );
}

/** Creator: add the post's link and send its view count with a screenshot. */
export function CreatorPostViews({ taskId, live, onChanged }: { taskId: string; live: boolean; onChanged: () => void }) {
  const d = useApi<PostViewsData>(`/creator/tasks/${taskId}/posts`);
  const toast = useToast();
  const [url, setUrl] = useState(''); const [views, setViews] = useState(''); const [note, setNote] = useState('');
  const [proof, setProof] = useState<{ key: string; url: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  if (!d.data) return null;
  const x = d.data;
  const pending = x.reports.find((r) => r.status === 'pending');
  const act = async (k: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(k);
    try { await fn(); toast(ok); d.reload(); onChanged(); return true; } catch (e) { toast(errorText(e), true); return false; } finally { setBusy(null); }
  };
  const pick = async (f?: File) => {
    if (!f) return;
    setBusy('up');
    try { setProof(await uploadPicture(f, 'proof')); } catch (e) { toast(e instanceof Error ? e.message : errorText(e), true); } finally { setBusy(null); if (file.current) file.current.value = ''; }
  };
  const n = Number(views.replace(/[^0-9]/g, ''));
  return (
    <section className="dx-card pv2" aria-labelledby="pv2-h">
      <h3 id="pv2-h">Views on your post</h3>
      <p className="pv2-lead">Posted on Instagram, YouTube or another app? Add the post&apos;s link and send its view count with a screenshot. Our team checks it and adds it to your total.</p>
      <Split d={x} />
      <PostList posts={x.posts} onRemove={live ? (id) => act('rm', () => api(`/creator/tasks/${taskId}/posts/${id}`, { method: 'DELETE' }), 'Link removed') : undefined} />
      {live && x.posts.length < 5 && (
        <form className="pv2-add" onSubmit={async (e) => { e.preventDefault(); if (await act('add', () => api(`/creator/tasks/${taskId}/posts`, { body: { url } }), 'Post link added')) setUrl(''); }}>
          <label className="sr-only" htmlFor="pv2-url">Link to your post</label>
          <input id="pv2-url" className="in" inputMode="url" autoComplete="off" placeholder="Paste the link to your post" value={url} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn sec" disabled={!url.trim() || busy === 'add'}><Icon n="plus" />Add</button>
        </form>)}
      {live && x.posts.length > 0 && (pending ? (
        <div className="pv2-wait">
          {pending.proofUrl && <a href={pending.proofUrl} target="_blank" rel="noreferrer"><img src={pending.proofUrl} alt="Your screenshot" /></a>}
          <span><b>{num(pending.views)} views sent</b><small>Our team is checking it. Sent {ago(pending.at)}.</small></span>
          <Icon n="clock" />
        </div>
      ) : (
        <form className="pv2-rep" onSubmit={async (e) => { e.preventDefault(); if (proof && await act('send', () => api(`/creator/tasks/${taskId}/view-reports`, { body: { views: n, proofKey: proof.key, note: note.trim() || undefined } }), 'Sent. We will check it soon.')) { setViews(''); setNote(''); setProof(null); } }}>
          <div className="pv2-row">
            <label><span className="lbl2">Total views on your post now</span>
              <input className="in" inputMode="numeric" placeholder="e.g. 1,240" value={views} onChange={(e) => setViews(e.target.value.replace(/[^0-9,]/g, ''))} /></label>
            <div><span className="lbl2">Screenshot showing the views</span>
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
              {proof
                ? <span className="pv2-proof"><img src={proof.url} alt="Screenshot to send" /><button type="button" className="btn ghost sm" onClick={() => file.current?.click()}>Change</button></span>
                : <button type="button" className="btn sec pv2-pick" disabled={busy === 'up'} onClick={() => file.current?.click()}><Icon n="upload" />{busy === 'up' ? 'Adding…' : 'Add screenshot'}</button>}
            </div>
          </div>
          <label><span className="lbl2">Note (optional)</span><input className="in" maxLength={500} placeholder="Anything our team should know" value={note} onChange={(e) => setNote(e.target.value)} /></label>
          <button className="btn" disabled={!(n > 0) || !proof || busy === 'send'}><Icon n="check" />Send view count</button>
        </form>))}
      <History reports={x.reports} />
    </section>
  );
}

/** Admin: see the post links, check a waiting count against its screenshot, or set the post views directly. */
export function AdminPostViews({ taskId, canEdit, onChanged }: { taskId: string; canEdit: boolean; onChanged: () => void }) {
  const d = useApi<PostViewsData>(`/admin/tasks/${taskId}/posts`);
  const toast = useToast();
  const [edit, setEdit] = useState<string | null>(null); const [why, setWhy] = useState(''); const [rejecting, setRejecting] = useState(false);
  const [setTo, setSetTo] = useState(''); const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  if (!d.data) return null;
  const x = d.data;
  const pending = x.reports.find((r) => r.status === 'pending');
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); d.reload(); onChanged(); window.dispatchEvent(new Event('rj:changed')); return true; } catch (e) { toast(errorText(e), true); return false; } finally { setBusy(false); }
  };
  const val = edit ?? String(pending?.views ?? '');
  const n = Number(val.replace(/[^0-9]/g, ''));
  return (
    <div className="ws-box pv2 pv2-admin">
      <Split d={x} admin />
      {x.posts.length ? <PostList posts={x.posts} /> : <small className="mut">The creator has not added a post link yet.</small>}
      {pending && (
        <div className="pv2-check">
          <div className="pv2-check-h"><b>Count waiting for you</b><small>{ago(pending.at)}</small></div>
          <div className="pv2-check-in">
            {pending.proofUrl && <a className="pv2-shot" href={pending.proofUrl} target="_blank" rel="noreferrer" aria-label="Open the screenshot full size"><img src={pending.proofUrl} alt="Creator's screenshot of the post views" /></a>}
            <div className="col" style={{ gap: 10, flex: 1, minWidth: 0 }}>
              <div className="pv2-from"><span><small>Counted now</small><b>{num(x.reportedViews)}</b></span><Icon n="arrow" /><span><small>Creator says</small><b>{num(pending.views)}</b></span></div>
              {pending.note && <p className="pv2-note">&ldquo;{pending.note}&rdquo;</p>}
              {!rejecting ? <>
                <label><span className="lbl2">Views to count (change if the screenshot shows less)</span><input className="in" inputMode="numeric" value={val} onChange={(e) => setEdit(e.target.value.replace(/[^0-9,]/g, ''))} /></label>
                <div className="row wrap" style={{ gap: 8 }}>
                  <button className="btn" disabled={busy || !(n >= 0) || val === ''} onClick={() => act(() => api(`/admin/view-reports/${pending.id}/decision`, { body: { decision: 'approve', views: n } }), `${num(n)} post views counted`).then((ok) => ok && setEdit(null))}><Icon n="check" />Count {num(n)} views</button>
                  <button className="btn sec" onClick={() => setRejecting(true)}>Reject</button>
                </div>
              </> : <>
                <label><span className="lbl2">Why is it not accepted?</span><input className="in" autoFocus value={why} onChange={(e) => setWhy(e.target.value)} placeholder="For example: the screenshot does not show the views" /></label>
                <div className="row wrap" style={{ gap: 8 }}>
                  <button className="btn danger" disabled={busy || !why.trim()} onClick={() => act(() => api(`/admin/view-reports/${pending.id}/decision`, { body: { decision: 'reject', reason: why.trim() } }), 'Count rejected').then((ok) => ok && (setRejecting(false), setWhy('')))}>Reject count</button>
                  <button className="btn sec" onClick={() => setRejecting(false)}>Back</button>
                </div>
              </>}
            </div>
          </div>
        </div>)}
      {canEdit && (
        <details className="pv2-set">
          <summary>Set post views yourself</summary>
          <div className="col" style={{ gap: 8, marginTop: 10 }}>
            <div className="row" style={{ gap: 8 }}>
              <input className="in" inputMode="numeric" placeholder={`Now ${num(x.reportedViews)}`} aria-label="Post views" value={setTo} onChange={(e) => setSetTo(e.target.value.replace(/[^0-9,]/g, ''))} />
              <button className="btn sec" disabled={busy || setTo === ''} onClick={async () => { if (await act(() => api(`/admin/tasks/${taskId}/reported-views`, { body: { views: Number(setTo.replace(/[^0-9]/g, '')), note: note.trim() || undefined } }), 'Post views updated')) { setSetTo(''); setNote(''); } }}>Save</button>
            </div>
            <input className="in" placeholder="Note for the record (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <small className="mut">This replaces the post views. Views counted through the link stay as they are.</small>
          </div>
        </details>)}
      <History reports={x.reports} />
    </div>
  );
}
