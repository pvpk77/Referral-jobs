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
export const THEMES = { purple: { name: 'purple', hue: 262, sat: 1.0, lift: true, light: true }, blue: { name: 'blue', hue: 217, sat: 1.0, lift: true } };
/** Dark panels that a light theme turns white: inside them every colour is flipped to its light counterpart. */
export const ISLANDS = ['.side', '.mnav', '.dx-pulse', '.celebrate', '.pay-card', '.po-gauge', '.uh-cover', '.bcp', '.nc-prev', '.stx-bar-in', '.aux-act'];
/** Light themes: the near-black panels become a bright, medium shade. Text colours keep their darkness. */
export function liftL(l) { return l <= 0.5 ? 0.36 + (l / 0.5) * 0.19 : 0.55 + ((l - 0.5) / 0.5) * 0.45; }

// Selectors that mean "success" keep their green in every theme: a paid badge should still read as good news.
// Every theme recolours everything, success colours included (the client asked for no green at all), except the WhatsApp brand colour.
const KEEP = /\.(wa|whatsapp|pf-whatsapp)(?![\w-])/;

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
/** Light-theme flip for colours inside a dark panel: dark backgrounds become near-white, light text becomes dark. */
function invertRgb([r, g, b], t, shadow) {
  let [h, s, l] = rgbToHsl(r, g, b);
  const fam = inFamily(h, s, l) || s < 0.05;
  if (shadow) return fam && s >= 0.05 ? hslToRgb(t.hue + clamp(h - 150, -60, 60) * 0.3, s, l) : null;
  if (fam) { h = s < 0.05 ? t.hue : t.hue + clamp(h - 150, -60, 60) * 0.3; if (s < 0.05) s = 0.35; }
  const nl = l < 0.5 ? 1 - l * 0.55 : clamp(1 - l, 0.13, 1);
  const ns = nl > 0.85 ? Math.min(s, 0.55) : s;
  return hslToRgb(h, ns, nl);
}
const hex2 = (n) => n.toString(16).padStart(2, '0').toUpperCase();
const COLOR = /#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*([\d.]+%?))?\s*\)/g;
// Background pictures with a recoloured copy per theme (made with scripts/recolor.py), named <name>-<theme>.webp.
const PICTURES = ['/scene/bg-emerald-dark', '/scene/bg-mint-light'];
export function invertValue(v, t, shadow = false) {
  const pics = v.replace(/url\((['"]?)\/scene\/bg-emerald-dark\.webp\1\)/g, () => `url(/scene/bg-mint-light-${t.name}.webp)`);
  return pics.replace(COLOR, (m, hex, r, g, b, a) => {
    if (hex) {
      const x = hex.length <= 4 ? [...hex].map((c) => c + c).join('') : hex;
      const n = invertRgb([0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)), t, shadow); if (!n) return m;
      return `#${n.map(hex2).join('')}${x.length === 8 ? x.slice(6, 8) : ''}`;
    }
    const n = invertRgb([Number(r), Number(g), Number(b)], t, shadow); if (!n) return m;
    return a !== undefined ? `rgba(${n.join(',')},${a})` : `rgb(${n.join(',')})`;
  }).replace(/\b(white|#fff)\b(?![\w-])/gi, () => `#${invertRgb([255, 255, 255], t, shadow)?.map(hex2).join('') ?? 'FFFFFF'}`);
}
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

// Panels carry the class "isl" next to their own class (see ISLANDS), which keeps these selectors short.
// White cards that sit on those panels: everything inside them keeps its normal (unflipped) colours.
export const LIGHT_CARDS = ['.np-card', '.fc-search', '.bcp-card', '.po-cal', '.tgl'];
const ISL_SUFFIX = `:where(.isl,.isl *):not(:where(${LIGHT_CARDS.join(',')}) *)`;
/** The same selector, matching only inside (or on) a dark panel, with no added specificity. */
function islandScope(sel, name) {
  const s0 = sel.trim();
  if (/^(:root|html|body|\*)(?![\w-])/.test(s0) || /^::?[\w-]+$/.test(s0)) return null;
  if (/\.lm-/.test(s0)) return null; // the logo keeps its solid colours
  const m = s0.match(/(::?(before|after|placeholder|selection|marker|-webkit-[\w-]+))+$/);
  const head = m ? s0.slice(0, m.index) : s0, tail = m ? m[0] : '';
  return `:where(html[data-theme="${name}"]) ${head}${ISL_SUFFIX}${tail}`;
}
export function build(css) {
  const root = postcss.parse(css);
  // Green values of the colour variables, so success styles can keep them when a theme recolours the variable.
  const vars = new Map();
  root.walkRules((rule) => { if (rule.selector.trim() === ':root') rule.each((n) => { if (n.type === 'decl' && n.prop.startsWith('--')) vars.set(n.prop, n.value); }); });
  const t0 = Object.values(THEMES)[0];
  const greenVar = (v) => { const val = vars.get(v); return val && mapValue(val, t0) ? val : null; };
  // White cards that sit on a dark panel (search boxes, tooltips, white buttons) stay white in a light theme,
  // with their own dark text: their classes are left out of the flip.
  const lightKeys = new Set();
  const STATE = new Set(['.on', '.top', '.main', '.sel', '.big', '.full', '.open', '.has', '.drag', '.you', '.new', '.warn', '.info', '.neutral', '.wait', '.more', '.off', '.neg', '.tint', '.split', '.card', '.ok', '.bad', '.sec', '.danger', '.pill', '.badge', '.chip', '.seg', '.note', '.alert', '.rank', '.strip', '.plan', '.quote', '.chan', '.pipe', '.match', '.pick', '.caption', '.sheet']);
  const isLightBg = (v) => {
    const raw = v.replace(/var\((--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (m0, vn, fb) => vars.get(vn) ?? fb ?? m0);
    if (/(^|[^\w#])(white|#fff(fff)?)(?![\w])/i.test(raw) && !/gradient/.test(raw)) return true;
    const m = raw.match(/^#([0-9a-f]{6})$/i) || raw.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/i);
    if (!m) return false;
    let r, g, b, a = 1;
    if (m.length === 2) { [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); } else { r = +m[1]; g = +m[2]; b = +m[3]; a = m[4] === undefined ? 1 : +m[4]; }
    return a >= 0.85 && rgbToHsl(r, g, b)[2] >= 0.9;
  };
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    rule.each((n) => {
      if (n.type === 'decl' && (n.prop === 'background' || n.prop === 'background-color') && isLightBg(n.value.trim()))
        for (const sel of rule.selectors) {
          const last = sel.trim().split(/[\s>+~]+/).pop() ?? '';
          const cls = last.match(/\.[\w-]+/g);
          // Only a component's own class counts (".fc-search"), never state or role classes like .on or .ok.
          if (cls?.length === 1 && !/:/.test(last) && cls[0].length > 3 && !STATE.has(cls[0])) lightKeys.add(cls[0]);
        }
    });
  });
  for (const k of ISLANDS) lightKeys.delete(k);
  lightKeys.delete('.isl');
  if (process.env.SHOW_KEYS) console.error([...lightKeys].join(" "));
  // Dark variants (".dk", ".dark") and rules written for a panel itself are still flipped.
  const hasLightKey = (sel) => !/\.(dk|dark)(?![\w-])/.test(sel) && !ISLANDS.some((c) => new RegExp(`\\${c}(?![\\w-])`).test(sel))
    && (sel.match(/\.[\w-]+/g) ?? []).some((c) => lightKeys.has(c));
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
      if (decls.length) {
        const clone = postcss.rule({ selectors: rule.selectors.map((s) => scope(s, name)) });
        decls.forEach((d) => clone.append(d));
        extra.push([after, clone]);
        after = clone;
      }
      if (t.light) {
        // A rule written for a dark background (light text, see-through white fills) is flipped even on a white card's class.
        let darkCtx = false;
        rule.each((n) => {
          if (n.type !== 'decl') return;
          const raw = n.value.replace(/var\((--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (m0, vn, fb) => vars.get(vn) ?? fb ?? m0);
          if (n.prop === 'color' && (/(^|[^\w#])(white|#fff(fff)?)(?![\w])/i.test(raw) || (() => { const m = raw.match(/#([0-9a-f]{6})/i); return m && rgbToHsl(...[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)))[2] >= 0.7; })())) darkCtx = true;
          if (/background/.test(n.prop) && /rgba\(255,\s*255,\s*255,\s*0?\.[0-4]/.test(raw)) darkCtx = true;
        });
        const sels = rule.selectors.filter((x) => darkCtx || !hasLightKey(x)).map((x) => islandScope(x, name)).filter(Boolean);
        if (!sels.length) continue;
        const inv = [];
        rule.each((n) => {
          if (n.type !== 'decl' || n.prop.startsWith('--')) return;
          // Resolve colour variables to their green value first, then flip them.
          const raw = n.value.replace(/var\((--[\w-]+)\s*(?:,\s*([^)]*))?\)/g, (m0, vn, fb) => { const val = vars.get(vn) ?? fb; return val && /#|rgb/.test(val) ? val : m0; });
          if (!/#|rgb|url\(\/scene\/bg-emerald-dark|\bwhite\b/i.test(raw)) return;
          const v = invertValue(raw, t, /shadow/.test(n.prop));
          if (v !== n.value) inv.push(n.clone({ value: v }));
        });
        if (!inv.length) continue;
        const ic = postcss.rule({ selectors: sels });
        inv.forEach((d) => ic.append(d));
        extra.push([after, ic]);
        after = ic;
      }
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
