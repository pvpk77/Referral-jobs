'use client';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { inr } from '@/lib/format';
import { useToast } from '@/lib/hooks';
import { Icon } from './ui';

/** Everything a creator needs to push a link out: copy, WhatsApp, a ready caption and a QR code. */
export function ShareTools({ link, title, brand, rewardPaise }: { link: string; title: string; brand: string | null; rewardPaise?: number }) {
  const toast = useToast();
  const [copied, setCopied] = useState('');
  const [qr, setQr] = useState('');
  const caption = `${title}${brand ? ` at ${brand}` : ''}. Take a look: ${link}`;
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 320, color: { dark: '#0B1B2B', light: '#ffffff' } }).then(setQr).catch(() => setQr('')); }, [link]);
  const copy = async (what: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 2000); toast(what === 'link' ? 'Link copied' : 'Caption copied'); }
    catch { toast('Could not copy. Select the text and copy it by hand.', true); }
  };
  return (
    <div className="share">
      <div className="share-main">
        <div className="linkrow"><input className="in" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Your link" />
          <button className="btn" onClick={() => copy('link', link)}><Icon n={copied === 'link' ? 'check' : 'copy'} />{copied === 'link' ? 'Copied' : 'Copy link'}</button></div>
        <div className="row wrap" style={{ gap: 10 }}>
          <a className="btn wa" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(caption)}`}><Icon n="whatsapp" />Share on WhatsApp</a>
          <button className="btn sec" onClick={() => copy('caption', caption)}><Icon n={copied === 'caption' ? 'check' : 'copy'} />{copied === 'caption' ? 'Copied' : 'Copy caption'}</button>
        </div>
        <div className="caption"><small className="mut">Ready caption{rewardPaise ? ` (earns you ${inr(rewardPaise)})` : ''}</small><p>{caption}</p></div>
      </div>
      {qr && <div className="share-qr"><img src={qr} alt="QR code for your link" width={132} height={132} /><a className="btn sec sm" href={qr} download={`${title.replace(/[^A-Za-z0-9]+/g, '-')}-qr.png`}><Icon n="download" />Save QR</a></div>}
    </div>
  );
}
