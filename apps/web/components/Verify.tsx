'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useApi, useAction, useToast, type Me } from '@/lib/hooks';
import { uploadPicture } from '@/lib/upload';
import { ArtImg, Avatar, Card, Icon, Page, Steps, type StepItem } from './ui';
import { useMe } from './Shell';

/** A photo (creators) or logo (brands) with one button to change it. Opens the camera on phones. */
export function PhotoPicker({ me, onDone, label }: { me: Me; onDone: () => void; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const isBrand = me.role === 'brand';
  return (
    <div className="photo">
      <Avatar role={me.role} name={me.displayName} size={84} src={me.avatarUrl} />
      <div className="col" style={{ gap: 6 }}>
        <b>{label ?? (isBrand ? 'Logo' : 'Profile photo')}</b>
        <small className="mut">{isBrand ? 'Square works best. Shown to creators and on your campaigns.' : 'A clear photo of your face. Brands see it on your profile card.'}</small>
        <div><button type="button" className="btn sec sm" disabled={busy} onClick={() => input.current?.click()}><Icon n="upload" />{busy ? 'Uploading…' : me.avatarUrl ? 'Change' : 'Upload'}</button></div>
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        setBusy(true);
        try { await uploadPicture(f, 'avatar'); toast(isBrand ? 'Logo saved' : 'Photo saved'); onDone(); }
        catch (err) { toast(err instanceof Error ? err.message : 'Upload failed', true); }
        finally { setBusy(false); }
      }} />
    </div>
  );
}

interface Gaps { status: Me['status']; submittedAt: string | null; reason: string | null; missing: string[] }

/** Where a new account finishes verification. Sign-up gets people in fast; this is the one form that unlocks everything. */
export function VerifyPage() {
  const { me, reload } = useMe();
  const g = useApi<Gaps>('/me/verification');
  const { run, busy } = useAction();
  if (!me) return null;
  const refresh = () => { reload(); g.reload(); };
  const role = me.role as 'creator' | 'brand';
  const missing = g.data?.missing ?? [];
  const sent = me.status === 'pending' && !!me.submittedAt;
  const steps: StepItem[] = [
    { label: 'Email confirmed', state: 'done', art: 'step-email' },
    { label: 'Your details', art: 'step-details', state: me.status === 'approved' || sent ? 'done' : missing.length ? 'now' : 'done' },
    { label: 'Sent to our team', art: 'step-review', state: me.status === 'approved' || sent ? 'done' : missing.length ? 'todo' : 'now' },
    { label: 'Verified', note: 'Everything unlocks', art: 'step-verified', state: me.status === 'approved' ? 'done' : sent ? 'now' : 'todo' },
  ];
  return (
    <Page title="Verify your account" icon="shield" tone={role}>
      <Card><Steps tone={role} items={steps} className="art" /></Card>
      {me.status === 'approved' && <div className="statuscard ok"><ArtImg art="account-approved" size={88} /><div><b>Your account is verified</b><p>Everything is unlocked. <Link href={`/${role}`} className="strong">Go to your dashboard</Link></p></div></div>}
      {sent && <div className="statuscard warn"><ArtImg art="verify-pending" size={88} /><div><b>Sent. Our team is checking your details</b><p>This usually takes a day. We will email you and you will see it here. You can keep looking around meanwhile.</p></div></div>}
      {me.status === 'rejected' && <div className="statuscard bad"><Icon n="flag" /><div><b>We could not verify your account yet</b><p>{me.reason ? `Reason: ${me.reason}. ` : ''}Fix the details below and send them again.</p></div></div>}
      {me.status !== 'approved' && (
        <div className="grid g2" style={{ alignItems: 'start' }}>
          <Card>
            <PhotoPicker me={me} onDone={refresh} />
          </Card>
          <Card title="What we check">
            <div className="col">
              {missing.length === 0
                ? <div className="row" style={{ gap: 10 }}><span className="ck2"><Icon n="check" /></span><span>All details are filled in.</span></div>
                : <ul className="checks">{missing.map((m) => <li key={m}><span className="ck"><Icon n="plus" /></span><Link href={m.includes('photo') ? '#' : `/${role}/profile`}>Add your {m}</Link></li>)}</ul>}
              <small className="mut">{role === 'creator' ? 'We open your channel links and compare followers and views.' : 'We check your business name, address and website. Invoices carry these details.'}</small>
              {!sent && <div className="row wrap" style={{ gap: 10 }}>
                <button className="btn" disabled={busy || missing.length > 0} onClick={async () => { if (await run(() => api('/me/verification', { body: {} }), 'Sent for verification')) refresh(); }}>{me.status === 'rejected' ? 'Send again' : 'Send for verification'}</button>
                <Link className="btn sec" href={`/${role}/profile`}>Edit details</Link>
              </div>}
            </div>
          </Card>
        </div>)}
    </Page>
  );
}
