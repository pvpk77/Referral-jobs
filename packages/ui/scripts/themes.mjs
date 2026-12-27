// Builds src/themed.css: the whole of src/styles.css, plus a copy of every colour declaration from the green
// family recoloured for each extra theme. Each copy sits right after its original and keeps its specificity
// (the theme test is wrapped in :where()), so the cascade works exactly as it does in the green theme.
// Run: node packages/ui/scripts/themes.mjs        Check only: node packages/ui/scripts/themes.mjs --check
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '../src/styles.css');
const OUT = join(here, '../src/themed.css');

/** Target hue and saturation scale per theme. Lightness is kept, so contrast stays as it was in green. */
export const THEMES = { purple: { name: 'purple', hue: 262, sat: 1.0, lift: true }, blue: { name: 'blue', hue: 217, sat: 1.0, lift: true } };
/** Light themes: the near-black panels become a bright, medium shade. Text colours keep their darkness. */
export function liftL(l) { return l <= 0.5 ? 0.36 + (l / 0.5) * 0.19 : 0.55 + ((l - 0.5) / 0.5) * 0.45; }

// Selectors that mean "success" keep their green in every theme: a paid badge should still read as good news.
const KEEP = /\.(ok|good|paid|success|approved|pos|g|wa|whatsapp|pf-whatsapp|up|win|credit|in-ok|st-ok|t-ok)(?![\w-])|\[data-tone="?ok/;

// Declarations that set text colour keep their lightness, so body text stays dark and readable.
const TEXT_PROPS = /^(color|--ink|--mut|--mut-2|fill|-webkit-text-fill-color|caret-color|text-decoration-color)$/;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) return [l, l, l].map((x) => Math.round(x * 255));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const t = (x) => { x = x < 0 ? x + 1 : x > 1 ? x - 1 : x; return x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p; };
  return [t(h + 1 / 3), t(h), t(h - 1 / 3)].map((x) => Math.round(x * 255));
}
/** Greens and teals of any lightness, green-tinted greys, and the dark navy of the sidebar and ink. */
function inFamily(h, s, l) {
  if (s < 0.05) return false;
  if (h >= 85 && h <= 192) return true;
  return h > 192 && h <= 226 && l <= 0.26;
}
function mapRgb([r, g, b], t, text) {
  const [h, s, l] = rgbToHsl(r, g, b);
  if (!inFamily(h, s, l)) return null;
  const nh = t.hue + clamp(h - 150, -60, 60) * 0.3;
  if (t.lift && !text && l < 0.5) return hslToRgb(nh, clamp(Math.max(s, 0.62) * t.sat, 0, 1), liftL(l));
  return hslToRgb(nh, clamp(s * t.sat, 0, 1), l);
}
const hex2 = (n) => n.toString(16).padStart(2, '0').toUpperCase();
const COLOR = /#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*([\d.]+%?))?\s*\)/g;
// Background pictures with a recoloured copy per theme (made with scripts/recolor.py), named <name>-<theme>.webp.
const PICTURES = ['/scene/bg-emerald-dark', '/scene/bg-mint-light'];
export function mapValue(v, t, text = false) {
  let changed = false;
  const pics = v.replace(/url\((['"]?)([^)'"]+)\.webp\1\)/g, (m, q, path) => { if (!PICTURES.includes(path)) return m; changed = true; return `url(${path}-${t.name}.webp)`; });
  const out = pics.replace(COLOR, (m, hex, r, g, b, a) => {
    let rgb, alpha = null;
    if (hex) {
      const x = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
      rgb = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
      if (x.length === 8) alpha = x.slice(6, 8);
      const n = mapRgb(rgb, t, text); if (!n) return m;
      changed = true;
      return `#${n.map(hex2).join('')}${alpha ?? ''}`;
    }
    rgb = [Number(r), Number(g), Number(b)];
    const n = mapRgb(rgb, t, text); if (!n) return m;
    changed = true;
    return a !== undefined ? `rgba(${n.join(',')},${a})` : `rgb(${n.join(',')})`;
  });
  return changed ? out : null;
}
function scope(sel, name) {
  const w = `[data-theme="${name}"]`;
  const s = sel.trim();
  if (s.startsWith(':root')) return `:root:where(${w})${s.slice(5)}`;
  if (/^html(?![\w-])/.test(s)) return `html:where(${w})${s.slice(4)}`;
  return `:where(html${w}) ${s}`;
}

export function build(css) {
  const root = postcss.parse(css);
  // Green values of the colour variables, so success styles can keep them when a theme recolours the variable.
  const vars = new Map();
  root.walkRules((rule) => { if (rule.selector.trim() === ':root') rule.each((n) => { if (n.type === 'decl' && n.prop.startsWith('--')) vars.set(n.prop, n.value); }); });
  const t0 = Object.values(THEMES)[0];
  const greenVar = (v) => { const val = vars.get(v); return val && mapValue(val, t0) ? val : null; };
  const extra = [];
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    const keep = rule.selectors.some((s) => KEEP.test(s));
    let after = rule;
    for (const [name, t] of Object.entries(THEMES)) {
      const decls = [];
      rule.each((n) => {
        if (n.type !== 'decl') return;
        if (keep) {
          // Pin green: swap recoloured variables for their green value.
          let hit = false;
          const v = n.value.replace(/var\((--[\w-]+)\s*(?:,[^)]*)?\)/g, (m, name) => { const g = greenVar(name); if (g) { hit = true; return g; } return m; });
          if (hit) decls.push(n.clone({ value: v }));
          return;
        }
        const text = TEXT_PROPS.test(n.prop);
        const v = mapValue(n.value, t, text); if (v) decls.push(n.clone({ value: v }));
      });
      if (!decls.length) continue;
      const clone = postcss.rule({ selectors: rule.selectors.map((s) => scope(s, name)) });
      decls.forEach((d) => clone.append(d));
      extra.push([after, clone]);
      after = clone;
    }
  });
  for (const [a, c] of extra) a.after(c);
  return `/* Generated by packages/ui/scripts/themes.mjs from styles.css. Do not edit: change styles.css and run the script. */\n${root.toString()}`;
}

const out = build(readFileSync(SRC, 'utf8'));
if (process.argv.includes('--check')) {
  let cur = ''; try { cur = readFileSync(OUT, 'utf8'); } catch { /* missing */ }
  if (cur !== out) { console.error('themed.css is out of date. Run: node packages/ui/scripts/themes.mjs'); process.exit(1); }
  console.log('themed.css is up to date');
} else { writeFileSync(OUT, out); console.log(`themed.css written (${Math.round(out.length / 1024)} KB)`); }
