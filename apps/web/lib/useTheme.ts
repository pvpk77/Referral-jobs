'use client';
import { useSyncExternalStore } from 'react';

export type ThemeName = 'green' | 'purple' | 'blue';
const read = (): ThemeName => {
  const t = typeof document === 'undefined' ? undefined : document.documentElement.dataset.theme;
  return t === 'purple' || t === 'blue' ? t : 'green';
};
function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => mo.disconnect();
}
/** The dashboard theme now on the page; components re-render when it changes. */
export const useTheme = (): ThemeName => useSyncExternalStore(subscribe, read, () => 'green');

/** Icons, covers and illustrations have recoloured copies under /t/<theme>/ (see packages/ui/scripts/recolor-pictures.py). */
export function themed(src: string, theme: ThemeName): string {
  if (theme === 'green' || !/^\/(icons3d|covers|art)\//.test(src)) return src;
  return `/t/${theme}${src}`;
}
/** Use in onError: if a themed copy is missing, fall back to the original once. */
export function themedFallback(e: { currentTarget: HTMLImageElement }) {
  const el = e.currentTarget; const m = el.getAttribute('src')?.match(/^\/t\/(purple|blue)(\/.*)$/);
  if (m && !el.dataset.tfb) { el.dataset.tfb = '1'; el.src = m[2]!; }
}
