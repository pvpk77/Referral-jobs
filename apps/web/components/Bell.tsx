'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { ago } from '@/lib/format';
import { Icon } from './ui';

interface Item { id: number; title: string; body: string; at: string; read: boolean; href: string | null }
interface Inbox { unread: number; items: Item[] }

/** The bell in the top bar. Shows what changed since the last visit; opening it marks everything as read. */
export function Bell() {
  const [box, setBox] = useState<Inbox | null>(null);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const load = useCallback(() => api<Inbox>('/me/notifications').then(setBox).catch(() => {}), []);

  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const toggle = async () => {
    const next = !open; setOpen(next);
    if (next && box && box.unread > 0) {
      await api('/me/notifications/read', { method: 'POST', body: {} }).catch(() => {});
      // keep the dots for this viewing, clear the count
      setBox({ ...box, unread: 0 });
    }
  };

  return (
    <div className="bellw" ref={wrap}>
      <button className="bellbtn" aria-label={box?.unread ? `Notifications, ${box.unread} new` : 'Notifications'} aria-expanded={open} onClick={toggle}>
        <Icon n="bell" />{box && box.unread > 0 && <span className="bellct">{box.unread > 9 ? '9+' : box.unread}</span>}
      </button>
      {open && (
        <div className="bellpanel" role="dialog" aria-label="Notifications">
          <div className="bp-h"><b>Notifications</b></div>
          {!box || box.items.length === 0
            ? <div className="bp-empty"><Icon n="bell" />Nothing yet. Task assignments, payments and replies show up here.</div>
            : <div className="bp-l">{box.items.map((i) => {
              const inner = <><span className={`bp-dot${i.read ? '' : ' new'}`} /><div><b>{i.title}</b>{i.body && <p>{i.body}</p>}<small>{ago(i.at)}</small></div></>;
              return i.href ? <Link key={i.id} href={i.href} className="bp-i" onClick={() => setOpen(false)}>{inner}</Link> : <div key={i.id} className="bp-i">{inner}</div>;
            })}</div>}
        </div>)}
    </div>
  );
}
