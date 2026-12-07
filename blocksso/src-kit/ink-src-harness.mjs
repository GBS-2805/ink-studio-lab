/* Ink Studio true-source harness: mounts a blocks.so / beUI block from its
   real public source AND makes its atoms editable. Atoms (text, icons,
   images) are collected from the live render and mapped to their exact
   literals in the source; an inspector edit rewrites that literal, the
   source is recompiled and the component remounts. The edit IS the source,
   so it survives every re-render, reload and cloud sync, and it persists in
   the node's srcSource. */
import { transform } from './sucrase.mjs';

window.__inkModuleBase = import.meta.url;
const el = document.getElementById('root');
let manifest = null;
let relmap = {};
let beuiMeta = null;
let slug = '';
let root = null;
let currentSrc = '';
let lastGood = '';
let token = '';
let mappings = new Map();
let overrides = {};

const cache = new Map();
const loaded = new Map();
function chunkUrl(spec) {
  let url = manifest && manifest.imports && manifest.imports[spec];
  if (!url && spec.startsWith('.')) {
    const rm = slug && relmap[slug];
    if (rm && rm[spec]) url = rm[spec];
  }
  return url || null;
}
async function prime(specs) {
  await Promise.all(specs.map(async (spec) => {
    const url = chunkUrl(spec);
    if (!url) throw new Error('ink-src: cannot resolve "' + spec + '"');
    if (!cache.has(url)) {
      cache.set(url, import(url).then((m) => {
        const base = m.__ns || m;
        const out = Object.assign({}, base, { __esModule: true });
        out.default = m.default !== undefined ? m.default : (base.default !== undefined ? base.default : base);
        loaded.set(url, out);
        return out;
      }));
    }
    await cache.get(url);
  }));
}
function showErr(e) {
  document.body.innerHTML = '<pre style="padding:12px;color:#b91c1c;white-space:pre-wrap">' + String(e && e.message || e) + '</pre>';
}
function post(msg) {
  try { window.parent.postMessage({ inkAtom: Object.assign({ token }, msg) }, '*'); } catch { /* ignore */ }
}
const settle = () => new Promise((res) => requestAnimationFrame(() => setTimeout(res, 520)));

/* ---------------- atom collection (port of services/blockAtoms.ts) ------ */
const TEXTY = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'a', 'button', 'label', 'li', 'td', 'th', 'strong', 'em', 'small', 'code', 'blockquote', 'figcaption', 'summary', 'div']);
const inlineKids = (elx) => {
  for (const c of elx.children) {
    const cs = getComputedStyle(c);
    if (!(cs.display.startsWith('inline') || c.tagName.toLowerCase() === 'svg' || c.tagName.toLowerCase() === 'br')) return false;
  }
  return true;
};
function collectAtoms() {
  const rr = el.getBoundingClientRect();
  const natW = rr.width || window.innerWidth || 520;
  const natH = Math.max(el.scrollHeight, document.documentElement.scrollHeight);
  const cands = [];
  const scan = (relaxed) => {
    for (const tel of el.querySelectorAll('*')) {
      const tag = tel.tagName.toLowerCase();
      const cs = getComputedStyle(tel);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
      const r = tel.getBoundingClientRect();
      if (r.width < 8 || r.height < 6) continue;
      const hasText = (tel.textContent || '').trim().length > 0;
      const isTextRun = hasText && tel.childElementCount > 0 && inlineKids(tel);
      if (r.width > natW * 0.98 && r.height > natH * 0.9 && !(relaxed && isTextRun)) continue;
      if (['script', 'style', 'noscript', 'br', 'path', 'circle', 'rect', 'line', 'g'].includes(tag)) continue;
      if (tag === 'button' && (tel.textContent || '').trim().toLowerCase() === 'atoms') continue;
      const kids = tel.childElementCount;
      if (!hasText && tel.querySelector('svg')) continue; /* svg-bearing wrappers become icon atoms below */
      let keep = false, textRun = false;
      if (tag === 'img' || tag === 'input' || tag === 'textarea' || tag === 'select') keep = true;
      else if (tag === 'svg') keep = r.width >= 10 && r.height >= 10;
      else if (kids === 0) keep = hasText || cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || (parseFloat(cs.borderTopWidth) || 0) > 0.5;
      else if (TEXTY.has(tag)) keep = inlineKids(tel);
      else if (relaxed && kids >= 2 && isTextRun) { keep = true; textRun = true; }
      if (!keep) continue;
      cands.push({ el: tel, r, textRun });
    }
  };
  scan(false);
  if (!cands.length) scan(true);
  cands.sort((a, b) => (b.r.width * b.r.height) - (a.r.width * a.r.height));
  const kept = [];
  for (const c of cands) {
    const inside = kept.some((k) => k.r.left <= c.r.left + 1 && k.r.top <= c.r.top + 1 && k.r.right >= c.r.right - 1 && k.r.bottom >= c.r.bottom - 1);
    if (!inside) kept.push(c);
  }
  /* icon pass: one atom per visible lucide svg, so icons are always editable even
     when a bigger kept box surrounds them */
  const seenSvg = new Set(kept.filter((c) => c.el.tagName.toLowerCase() === 'svg').map((c) => c.el));
  const iconCands = [];
  for (const svgEl of el.querySelectorAll('svg')) {
    if (seenSvg.has(svgEl)) continue;
    const cls = (svgEl.className && svgEl.className.animVal) || svgEl.getAttribute('class') || '';
    if (!/lucide-([a-z0-9-]+)/.test(cls)) continue;
    const r = svgEl.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) continue;
    const cs = getComputedStyle(svgEl);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
    iconCands.push({ el: svgEl, r, textRun: false });
  }
  kept.push(...iconCands);
  const atoms = [];
  kept.forEach((c, i) => {
    const id = 'a' + i;
    try { c.el.setAttribute('data-ink-atom', id); } catch { /* ignore */ }
    const tag = c.el.tagName.toLowerCase();
    const cs = getComputedStyle(c.el);
    const bgm = (cs.backgroundColor || '').match(/rgba?\(([^)]+)\)/);
    let bg = 'transparent', bgAlpha = 0;
    if (bgm) {
      const p = bgm[1].split(',').map((s) => parseFloat(s.trim()));
      bgAlpha = p.length > 3 ? p[3] : 1;
      bg = 'rgb(' + Math.round(p[0]) + ',' + Math.round(p[1]) + ',' + Math.round(p[2]) + ')';
    }
    const text = (c.el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 140);
    let kind = 'box', src, iconName;
    if (tag === 'img') {
      kind = 'image';
      const raw = c.el.getAttribute('src') || c.el.getAttribute('data-src') || '';
      try { src = raw ? new URL(raw, location.href).href : undefined; } catch { src = raw || undefined; }
    } else if (!text) {
      const svgEl = tag === 'svg' ? c.el : c.el.querySelector('svg');
      if (svgEl) {
        kind = 'icon';
        const cls = (svgEl.className && svgEl.className.animVal) || svgEl.getAttribute('class') || '';
        const m = cls.match(/lucide-([a-z0-9-]+)/);
        if (m) iconName = overrides[m[1]] || m[1];
      }
    } else if (TEXTY.has(tag) || tag === 'svg' || c.textRun) {
      kind = 'text';
    }
    const atom = {
      id,
      x: Math.round(c.r.left), y: Math.round(c.r.top), w: Math.round(c.r.width), h: Math.round(c.r.height),
      kind, tag, text, bg, bgAlpha,
      gradient: !!(cs.backgroundImage && cs.backgroundImage !== 'none'),
      color: cs.color,
      radius: Math.min(...['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => parseFloat(cs[k]) || 0)),
      stroke: (parseFloat(cs.borderTopWidth) || 0) > 0.5 ? cs.borderTopColor : 'transparent',
      strokeW: parseFloat(cs.borderTopWidth) || 0,
      fontSize: parseFloat(cs.fontSize) || 12, fontWeight: cs.fontWeight,
      fontFamily: (cs.fontFamily.split(',')[0] || 'sans-serif').replace(/["']/g, ''),
      opacity: parseFloat(cs.opacity) || 1,
    };
    if (src) atom.src = src;
    if (iconName) atom.iconName = iconName;
    atoms.push(atom);
  });
  return atoms;
}

/* ---------------- mapping atoms to their source literals ---------------- */
const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
const pascal = (kebab) => kebab.split('-').map((s) => (s ? s[0].toUpperCase() + s.slice(1) : '')).join('');
function findTextLiterals(src) {
  const out = [];
  let m;
  const reQ = /(['"])((?:\\.|(?!\1)[^\\])*)\1/g;
  while ((m = reQ.exec(src))) out.push({ start: m.index + 1, end: m.index + 1 + m[2].length, kind: 'q', q: m[1], raw: m[2] });
  const reJ = />([^<>{}]+)</g;
  while ((m = reJ.exec(src))) out.push({ start: m.index + 1, end: m.index + 1 + m[1].length, kind: 'j', raw: m[1] });
  return out;
}
function mapAtoms(src, atoms) {
  const lits = findTextLiterals(src);
  const used = new Set();
  mappings = new Map();
  for (const a of atoms) {
    if (a.kind === 'text') {
      const t = norm(a.text);
      if (!t) { a.mapped = false; continue; }
      let best = -1, bestLen = Infinity;
      lits.forEach((L, i) => {
        if (used.has(i)) return;
        const lt = norm(L.raw);
        if (lt && lt === t && L.raw.length < bestLen) { best = i; bestLen = L.raw.length; }
      });
      if (best < 0) {
        lits.forEach((L, i) => {
          if (used.has(i)) return;
          const lt = norm(L.raw);
          if (lt && lt.includes(t) && t.length >= 3 && L.raw.length < bestLen) { best = i; bestLen = L.raw.length; }
        });
      }
      if (best >= 0) { used.add(best); a.mapped = true; mappings.set(a.id, { kind: 'text', range: lits[best], q: lits[best].q, rawKind: lits[best].kind }); }
      else a.mapped = false;
    } else if (a.kind === 'image' && a.src) {
      let at = src.indexOf(a.src);
      let len = a.src.length;
      if (at < 0) {
        try {
          const u = new URL(a.src);
          const tail = u.pathname + (u.search || '');
          at = src.indexOf(tail); len = tail.length;
        } catch { at = -1; }
      }
      if (at >= 0) { a.mapped = true; mappings.set(a.id, { kind: 'image', range: { start: at, end: at + len } }); }
      else a.mapped = false;
    } else a.mapped = false;
  }
}
let ovHost = null;
async function applyOverrides() {
  const keys = Object.keys(overrides || {});
  if (!keys.length) return;
  try {
    await prime(['react', 'react-dom/client', 'lucide-react']);
    const R = await cache.get(chunkUrl('react'));
    const RDC = await cache.get(chunkUrl('react-dom/client'));
    const luc = loaded.get(chunkUrl('lucide-react'));
    if (!R || !RDC || !luc) return;
    if (!ovHost) { ovHost = document.createElement('div'); ovHost.style.display = 'none'; document.body.appendChild(ovHost); }
    const htmlCache = new Map();
    const brandCache = new Map();
    let catJson = null;
    for (const v of new Set(keys.map((k) => overrides[k]))) {
      if (v && typeof v === 'object' && v.body) { brandCache.set(v.ic, v); continue; }
      const kebab = v;
      if (htmlCache.has(kebab)) continue;
      if (!catJson) {
        try { catJson = await (await fetch(new URL('icon-svg.json', import.meta.url).href, { cache: 'force-cache' })).json(); } catch { catJson = {}; }
      }
      if (catJson[kebab]) { htmlCache.set(kebab, catJson[kebab]); continue; }
      const Comp = luc ? luc[pascal(kebab)] : null;
      if (!Comp) continue;
      const host = document.createElement('div');
      ovHost.appendChild(host);
      const r = RDC.createRoot(host);
      r.render(R.createElement(Comp));
      await new Promise((res) => requestAnimationFrame(res));
      const svg = host.querySelector('svg');
      if (svg) htmlCache.set(kebab, svg.innerHTML);
      try { r.unmount(); } catch { /* ignore */ }
      host.remove();
    }
    document.querySelectorAll('svg[class*="lucide-"]').forEach((svg) => {
      const cls = svg.getAttribute('class') || '';
      const m = cls.match(/lucide-([a-z0-9-]+)/);
      if (!m) return;
      const want = overrides[m[1]];
      if (!want) return;
      if (want && typeof want === 'object' && want.body) {
        const b = brandCache.get(want.ic);
        if (b) { svg.innerHTML = b.body; svg.setAttribute('viewBox', b.vb); }
        return;
      }
      const paths = htmlCache.get(want);
      if (paths !== undefined) svg.innerHTML = paths;
    });
  } catch { /* ignore */ }
}

function postAtoms(reason) {
  const atoms = collectAtoms();
  mapAtoms(currentSrc, atoms);
  const natH = Math.max(el.scrollHeight, document.documentElement.scrollHeight);
  post({ type: 'atoms', atoms, natH });
}

/* ---------------- edits: rewrite the source, recompile, remount --------- */
function quoteFor(rawKind, q, text) {
  if (rawKind === 'j') {
    if (!/[<>{}]/.test(text)) return text;
    return "{'" + text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'}";
  }
  return text.replace(/\\/g, '\\\\').replace(new RegExp(q === '"' ? '"' : "'", 'g'), (q === '"' ? '\\"' : "\\'")).replace(/\n/g, '\\n');
}
async function applyEdits(edits) {
  if (!currentSrc) return;
  const src = currentSrc;
  const ranges = [];
  let changed = false;
  for (const [id, e] of Object.entries(edits || {})) {
    const mp = mappings.get(id);
    if (!mp) { post({ type: 'editErr', id, reason: 'atom not mapped to source' }); continue; }
    if (e.text !== undefined && mp.kind !== 'text') { post({ type: 'editErr', id, reason: 'atom kind ' + mp.kind + ' does not take text' }); continue; }
    if (e.src !== undefined && mp.kind !== 'image') { post({ type: 'editErr', id, reason: 'atom kind ' + mp.kind + ' does not take an image' }); continue; }
    if (e.text !== undefined && mp.kind === 'text') {
      ranges.push({ start: mp.range.start, end: mp.range.end, text: quoteFor(mp.rawKind, mp.q, String(e.text)) });
      changed = true;
    } else if (e.src !== undefined && mp.kind === 'image') {
      ranges.push({ start: mp.range.start, end: mp.range.end, text: String(e.src) });
      changed = true;
    } else if (e.icon !== undefined && mp.kind === 'icon') {
      const newName = pascal(String(e.icon));
      const luc = loaded.get(chunkUrl('lucide-react'));
      if (!luc || typeof luc[newName] !== 'function' && !(luc[newName] && luc[newName].$$typeof)) {
        post({ type: 'editErr', id, reason: 'icon ' + newName + ' is not in this kit\'s icon set' });
        continue;
      }
      ranges.push({ start: mp.range.start, end: mp.range.end, text: newName });
      const im = src.match(/import\s*\{([^}]*)\}\s*from\s*['"]lucide-react['"]/);
      if (im && !new RegExp('\\b' + newName + '\\b').test(im[1])) {
        ranges.push({ start: im.index + im[1].length, end: im.index + im[1].length, text: ', ' + newName });
      }
      changed = true;
    }
  }
  if (!changed) return;
  ranges.sort((a, b) => b.start - a.start);
  let out = src;
  for (const r of ranges) out = out.slice(0, r.start) + r.text + out.slice(r.end);
  currentSrc = out;
  await mount(out, true);
  post({ type: 'source', src: out });
}

async function mount(src, fromEdit) {
  try {
    const clean = src.replace(/\s(with|assert)\s*\{\s*type:\s*['"]json['"]\s*\}/g, '');
    const specs = [...new Set([...clean.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1]))];
    specs.push('react/jsx-runtime');
    await prime(specs);
    const out = transform(clean, { transforms: ['imports', 'typescript', 'jsx'], jsxRuntime: 'automatic', production: true });
    const mod = { exports: {} };
    const fn = new Function('require', 'module', 'exports', '__filename', out.code);
    fn((spec) => {
      const url = chunkUrl(spec);
      if (!url || !loaded.has(url)) throw new Error('ink-src: not preloaded: ' + spec);
      return loaded.get(url);
    }, mod, mod.exports, '/' + slug + '.tsx');
    const ex = mod.exports;
    let Comp = (beuiMeta && beuiMeta.exports && beuiMeta.exports[slug] && ex[beuiMeta.exports[slug]]) || ex.default || Object.values(ex).find((v) => typeof v === 'function' || (v && typeof v === 'object' && (typeof v.render === 'function' || !!v.$$typeof)));
    if (!Comp) throw new Error('ink-src: no component found in source');
    if (root) { try { root.unmount(); } catch { /* ignore */ } root = null; }
    await prime(['react', 'react-dom/client']);
    const R = await cache.get(chunkUrl('react'));
    const RDC = await cache.get(chunkUrl('react-dom/client'));
    root = RDC.createRoot(el);
    root.render(R.createElement(Comp));
    currentSrc = src;
    lastGood = src;
    await settle();
    await applyOverrides();
    postAtoms(fromEdit ? 'remount' : 'mount');
    setTimeout(() => { if (currentSrc === src) postAtoms('settle2'); }, 1800);
  } catch (e) {
    showErr(e);
    currentSrc = '';
    post({ type: 'mountFail', reason: String(e && e.message || e) });
    if (fromEdit && lastGood) { currentSrc = lastGood; }
  }
}

/* Messages can arrive before the import map finishes loading (the parent
   posts on the iframe's load event), so park them and mount once ready. */
let pendingSrc = null;
let pendingMount = false;
window.addEventListener('message', (ev) => {
  const d = ev.data;
  if (!d || typeof d !== 'object') return;
  if (d.inkAtomPing && d.inkAtomPing.token) { token = d.inkAtomPing.token; if (currentSrc) postAtoms('ping'); return; }
  if (d.inkAtomCollect && d.inkAtomCollect.token) { token = d.inkAtomCollect.token; if (currentSrc) postAtoms('collect'); return; }
  if (d.inkEdits && d.inkEdits.token) { token = d.inkEdits.token; if (currentSrc) applyEdits(d.inkEdits.edits || {}); return; }
  if (d.inkOverrides && d.inkOverrides.token) {
    token = d.inkOverrides.token;
    overrides = d.inkOverrides.map || {};
    if (currentSrc) applyOverrides().then(() => postAtoms('overrides'));
    return;
  }
  if (d.inkSource && typeof d.inkSource.src === 'string') {
    if (d.inkSource.src === currentSrc) return;
    if (manifest) { pendingMount = true; const s = d.inkSource.src; mount(s); }
    else pendingSrc = d.inkSource.src;
  }
});

try {
  const base = new URL('.', import.meta.url).href;
  const kit = new URLSearchParams(location.search).get('kit') || 'blocksso';
  const kitDir = kit === 'beui' ? 'beui/' : '';
  manifest = await (await fetch(base + kitDir + 'importmap.json', { cache: 'no-store' })).json();
  if (kitDir) {
    for (const k in manifest.imports) manifest.imports[k] = './' + kitDir + manifest.imports[k].slice(2);
    try { beuiMeta = await (await fetch(base + kitDir + 'beui-meta.json', { cache: 'no-store' })).json(); } catch { beuiMeta = {}; }
  } else {
    try { relmap = await (await fetch(base + 'relmap.json', { cache: 'no-store' })).json(); } catch { relmap = {}; }
  }
  slug = new URLSearchParams(location.search).get('slug') || '';
  window.__inkHarnessReady = true;
  if (pendingSrc) { const s = pendingSrc; pendingSrc = null; mount(s); }
} catch (e) {
  window.__inkHarnessErr = String((e && e.message) || e);
  showErr(e);
}
