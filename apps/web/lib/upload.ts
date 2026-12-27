import { api } from './api';

/** Shrinks a photo in the browser before sending, so a 12 MB phone picture uploads as ~200 KB even on mobile data. */
async function shrink(file: File, max: number): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose a picture file (JPG, PNG or WebP).');
  if (file.size > 25 * 1024 * 1024) throw new Error('That picture is over 25 MB. Choose a smaller one.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('That picture could not be opened. Try a JPG or PNG.')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.88);
  } finally { URL.revokeObjectURL(url); }
}

export async function uploadPicture(file: File, kind: 'avatar' | 'campaign' | 'proof'): Promise<{ key: string; url: string }> {
  const data = await shrink(file, kind === 'avatar' ? 960 : kind === 'proof' ? 1800 : 2000);
  return api<{ key: string; url: string }>('/me/uploads', { body: { kind, data } });
}
