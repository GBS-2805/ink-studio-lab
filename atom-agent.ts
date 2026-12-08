/**
 * ink-atom-agent: the in-page agent for Ink Studio's live block previews.
 *
 * Embedded in every kit preview page (Landkit, beUI, blocks.so). When the
 * studio runs on a different origin than the preview page (the single-file
 * gist build loads previews straight off gh-pages), the studio cannot reach
 * into this document, so this agent does the atom work in-page and talks to
 * the studio over postMessage: it strips the fake browser chrome itself,
 * reports the page's natural height, collects the selectable atoms, and
 * applies saved edits. Same-origin runs keep working unchanged: the studio
 * touches the DOM directly there, and this agent only ever acts on messages.
 *
 * @license SPDX-License-Identifier: Apache-2.0
 */
import { collectBlockAtoms, editsToCssRules, applyDirectEdits, type AtomEdits } from './services/blockAtoms';

const NAT_W = 520;
const NAT_H = 325;

// Mirrors LKLayer.tsx STRIP_CSS / BG_STRIP_CSS. Keep in sync.
const STRIP_CSS = [
  '[data-hook="pane.window"] .rim > div:first-child{display:none!important}',
  '[data-hook="pane.window"] .rim{aspect-ratio:auto!important;border-radius:0!important;border-width:0!important;box-shadow:none!important}',
].join('');

const BG_STRIP_CSS = [
  'html{color-scheme:light!important}',
  'html,body{background:transparent!important}',
  '[data-hook="pane.window"]{background:transparent!important}',
  '[data-hook="pane.window"] .rim{background:transparent!important}',
  '[data-hook="pane.window"] .rim > *{background:transparent!important}',
  '[data-hook="pane.window"] .rim [data-style]{background:transparent!important}',
  '[data-hook="pane.window"] .rim [data-ready]{background:transparent!important}',
].join('');

/** Mirrors LKLayer.tsx collectAtomInfos. Keep in sync. */
interface AtomInfo {
  x: number; y: number; w: number; h: number;
  kind: 'box' | 'img' | 'svg';
  bg: string; bgAlpha: number; color: string; radius: number;
  stroke: string; strokeW: number; text: string;
  fontSize: number; fontWeight: string; fontFamily: string;
  src?: string; trx?: number; tryy?: number; trw?: number; trh?: number;
  opacity?: number; letterSpacing?: number; lineHeight?: number; textTransform?: string;
  shadow?: { x: number; y: number; blur: number; color: string };
  gradient?: { angle: number; stops: [{ offset: number; color: string }, { offset: number; color: string }] };
}

// True when the item page's stylesheets have actually applied. Kit pages
// inject their CSS from JS after load, so a capture that runs too early
// reads UA-default styles (flat gray buttons, 13px serif-ish ink) and bakes
// them into the materialized pieces. The collector returns [] until styles
// are provably on; the retry ladder keeps calling until they are.
const stylesSettled = (win: Window, root: Element): boolean => {
  const doc = win.document;
  if (!doc.querySelector('style,link[rel="stylesheet"]')) return true;
  let rules = 0;
  for (const s of Array.from(doc.styleSheets)) {
    try { rules += s.cssRules.length; } catch { rules += 16; }
  }
  if (rules > 12) return true;
  const probe = (root.querySelector('[class]') || root) as Element | null;
  if (probe) {
    const cs = win.getComputedStyle(probe);
    const col = cs.color || '';
    const bgc = cs.backgroundColor || '';
    if (col && col !== 'rgb(0, 0, 0)' && col !== 'rgb(0, 0, 238)') return true;
    if (bgc && bgc !== 'rgba(0, 0, 0, 0)' && bgc !== 'rgb(255, 255, 255)') return true;
  }
  return false;
};

// First box-shadow with visible alpha (Tailwind's transparent ring stack
// reads as "none" here). Inset shadows are skipped.
const firstRealShadow = (boxShadow: string): { x: number; y: number; blur: number; color: string } | undefined => {
  if (!boxShadow || boxShadow === 'none') return undefined;
  const segs: string[] = [];
  let depth = 0, cur = '';
  for (const ch of boxShadow) {
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { segs.push(cur); cur = ''; } else cur += ch;
  }
  segs.push(cur);
  for (const seg of segs) {
    const s0 = seg.trim();
    if (/(^|\s)inset(\s|$)/.test(s0)) continue;
    const cm = s0.match(/(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/);
    if (!cm) continue;
    const am = cm[1].match(/rgba?\(([^)]*)\)/);
    let alpha = 1;
    if (am) { const parts = am[1].split(','); alpha = parts.length > 3 ? parseFloat(parts[3]) : 1; }
    if (!(alpha > 0.02)) continue;
    const nums = (s0.replace(cm[1], ' ').match(/-?[\d.]+px/g) || []).map((v) => parseFloat(v));
    if (nums.length < 3) continue;
    return { x: nums[0], y: nums[1], blur: nums[2], color: cm[1] };
  }
  return undefined;
};

// First linear-gradient background layer, mapped onto the studio's
// LinearGradientFill. Canvas defs draw app angle A as CSS angle A+90deg,
// so a captured CSS angle is stored minus 90.
const firstLinearGradient = (bgImage: string): { angle: number; stops: [{ offset: number; color: string }, { offset: number; color: string }] } | undefined => {
  if (!bgImage || bgImage === 'none') return undefined;
  const start = bgImage.indexOf('linear-gradient(');
  if (start < 0) return undefined;
  let depth = 0, end = -1;
  for (let i = start + 'linear-gradient('.length; i < bgImage.length; i++) {
    const ch = bgImage[i];
    if (ch === '(') depth++;
    else if (ch === ')') { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end < 0) return undefined;
  const inner = bgImage.slice(start + 'linear-gradient('.length, end);
  const parts: string[] = [];
  let d = 0, cur = '';
  for (const ch of inner) {
    if (ch === '(') d++;
    else if (ch === ')') d--;
    if (ch === ',' && d === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  let angle = 180;
  let stopParts = parts;
  const first = parts[0] || '';
  const dm = first.match(/^([-\d.]+)(deg|turn|rad|grad)$/i);
  if (dm) {
    const v = parseFloat(dm[1]);
    const unit = dm[2].toLowerCase();
    angle = unit === 'deg' ? v : unit === 'turn' ? v * 360 : unit === 'rad' ? (v * 180) / Math.PI : v * 0.9;
    stopParts = parts.slice(1);
  } else if (/^to\s+/i.test(first)) {
    const side = first.toLowerCase().replace(/^to\s+/, '');
    const single: Record<string, number> = { top: 0, right: 90, bottom: 180, left: 270 };
    const words = side.split(/\s+/);
    if (words.length === 1) angle = single[words[0]] ?? 180;
    else angle = words.includes('top') && words.includes('right') ? 45 : words.includes('bottom') && words.includes('right') ? 135 : words.includes('bottom') && words.includes('left') ? 225 : 315;
    stopParts = parts.slice(1);
  }
  const stops = stopParts.map((sp) => {
    const cm = sp.match(/(rgba?\([^)]*\)|#[0-9a-fA-F]{3,8})/);
    const color = cm ? cm[1] : 'rgb(0,0,0)';
    const rest = cm ? sp.replace(cm[1], '').trim() : sp.trim();
    const pm = rest.match(/^([\d.]+)(%|px)?$/);
    let offset = -1;
    if (pm) offset = pm[2] === '%' ? parseFloat(pm[1]) / 100 : pm[2] === 'px' ? parseFloat(pm[1]) : parseFloat(pm[1]) || 0;
    return { color, offset };
  });
  if (stops.length === 0) return undefined;
  const maxPx = Math.max(...stops.map((s) => s.offset));
  const n = stops.length;
  const out = stops.map((s, i) => {
    let off = s.offset;
    if (off < 0) off = n === 1 ? 0 : i / (n - 1);
    else if (maxPx > 1.001) off = off / maxPx;
    return { offset: Math.max(0, Math.min(1, off)), color: s.color };
  });
  const pick = (i: number) => ({ offset: out[i].offset, color: out[i].color }) as { offset: number; color: string };
  return { angle: Math.round(((angle - 90) % 360 + 360) % 360), stops: [pick(0), pick(out.length - 1)] };
};

const collectAtomInfos = (win: Window, root: Element, baseHref: string): AtomInfo[] => {
  if (!stylesSettled(win, root)) return [];
  const inlineish = (el: Element) => { const cs = win.getComputedStyle(el); return cs.display.startsWith('inline'); };
  const styledBox = (el: Element) => {
    const cs = win.getComputedStyle(el);
    const bw = parseFloat(cs.borderTopWidth) || 0;
    const m = (cs.backgroundColor || '').match(/rgba?\(([^)]+)\)/);
    let a = 0;
    if (m) { const p = m[1].split(',').map((v) => parseFloat(v.trim())); a = p.length > 3 ? p[3] : 1; }
    return bw > 0.5 || a >= 0.06;
  };
  const cands: { el: Element; r: DOMRect }[] = [];
  root.querySelectorAll('*').forEach((el) => {
    const tag = el.tagName.toLowerCase();
    const kids = el.childElementCount;
    let keep = false;
    if (kids === 0) keep = true;
    else if (tag === 'svg' || tag === 'button' || tag === 'a' || tag === 'input' || tag === 'select' || tag === 'textarea' || tag === 'label' || tag === 'img') {
      keep = Array.prototype.every.call(el.children, (c: Element) => inlineish(c) || c.tagName.toLowerCase() === 'svg') || styledBox(el);
    }
    if (!keep) return;
    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    if (r.width < 10 || r.height < 8) return;
    if (r.width > NAT_W * 0.96 && r.height > NAT_H * 0.8) return;
    cands.push({ el, r });
  });
  const infos: AtomInfo[] = [];
  for (const c of cands) {
    const inside = cands.some((o) => o !== c && o.r.left <= c.r.left + 1 && o.r.top <= c.r.top + 1 && o.r.right >= c.r.right - 1 && o.r.bottom >= c.r.bottom - 1);
    if (inside) continue;
    if (infos.some((q) => Math.abs(q.x - c.r.left) < 2 && Math.abs(q.y - c.r.top) < 2 && Math.abs(q.w - c.r.width) < 2 && Math.abs(q.h - c.r.height) < 2)) continue;
    const tag = c.el.tagName.toLowerCase();
    const cs = win.getComputedStyle(c.el);
    const elOpacity = Math.max(0, Math.min(1, parseFloat(cs.opacity) || 1));
    const lsRaw = cs.letterSpacing;
    const elLetterSpacing = lsRaw && lsRaw !== 'normal' && lsRaw.endsWith('px') ? parseFloat(lsRaw) : undefined;
    const lhRaw = cs.lineHeight;
    const elLineHeight = lhRaw && lhRaw !== 'normal' && lhRaw.endsWith('px') ? parseFloat(lhRaw) : undefined;
    const ttRaw = cs.textTransform;
    const elTextTransform = ttRaw && ttRaw !== 'none' ? ttRaw : undefined;
    const bgRaw = cs.backgroundColor;
    const bgm = bgRaw.match(/rgba?\(([^)]+)\)/);
    let bg = 'transparent';
    let bgAlpha = 0;
    if (bgm) {
      const parts = bgm[1].split(',').map((s) => parseFloat(s.trim()));
      bgAlpha = parts.length > 3 ? parts[3] : 1;
      bg = 'rgb(' + Math.round(parts[0]) + ',' + Math.round(parts[1]) + ',' + Math.round(parts[2]) + ')';
    }
    const strokeW = parseFloat(cs.borderTopWidth) || 0;
    const radius = Math.min(...[cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => parseFloat(v) || 0));
    const text = (c.el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 120);
    let kind: AtomInfo['kind'] = 'box';
    let src: string | undefined;
    if (tag === 'img') {
      kind = 'img';
      const raw = c.el.getAttribute('src') || c.el.getAttribute('data-src') || '';
      try { src = raw ? new URL(raw, baseHref).href : undefined; } catch { src = raw || undefined; }
    } else if (!text) {
      const svgEl = tag === 'svg' ? c.el : c.el.querySelector('svg');
      if (svgEl) {
        kind = 'svg';
        try { src = 'data:image/svg+xml;utf8,' + encodeURIComponent(svgEl.outerHTML); } catch { /* ignore */ }
      }
    }
    if (kind === 'box' && bgAlpha < 0.06 && strokeW <= 0.5 && !text) continue;
    let tr: DOMRect | null = null;
    const walkEls: Element[] = c.el.childElementCount === 0 ? [c.el] : Array.from(c.el.querySelectorAll('*'));
    walkEls.forEach((d) => {
      if (d.childElementCount === 0 && (d.textContent || '').trim()) {
        const dr = d.getBoundingClientRect();
        tr = tr
          ? new DOMRect(Math.min((tr as DOMRect).left, dr.left), Math.min((tr as DOMRect).top, dr.top), Math.max((tr as DOMRect).right, dr.right) - Math.min((tr as DOMRect).left, dr.left), Math.max((tr as DOMRect).bottom, dr.bottom) - Math.min((tr as DOMRect).top, dr.top))
          : dr;
      }
    });
    infos.push({
      x: Math.round(c.r.left), y: Math.round(c.r.top), w: Math.round(c.r.width), h: Math.round(c.r.height),
      kind, bg, bgAlpha,
      color: cs.color,
      radius, stroke: strokeW > 0.5 ? cs.borderTopColor : 'transparent', strokeW,
      text, fontSize: parseFloat(cs.fontSize) || 12, fontWeight: cs.fontWeight,
      fontFamily: (cs.fontFamily.split(',')[0] || 'sans-serif').replace(/["']/g, ''),
      src,
      opacity: elOpacity,
      letterSpacing: elLetterSpacing,
      lineHeight: elLineHeight,
      textTransform: elTextTransform,
      shadow: firstRealShadow(cs.boxShadow),
      gradient: firstLinearGradient(cs.backgroundImage),
      trx: tr ? Math.round((tr as DOMRect).left) : undefined,
      tryy: tr ? Math.round((tr as DOMRect).top) : undefined,
      trw: tr ? Math.round((tr as DOMRect).width) : undefined,
      trh: tr ? Math.round((tr as DOMRect).height) : undefined,
    });
  }
  return infos;
};

if ((window.parent as Window) !== window) {
  const post = (payload: unknown) => { try { window.parent.postMessage(payload, '*'); } catch { /* ignore */ } };

  const injectStrips = () => {
    try {
      const doc = document;
      if (!doc.getElementById('lk-strip')) {
        const st = doc.createElement('style');
        st.id = 'lk-strip';
        st.textContent = STRIP_CSS;
        (doc.head || doc.documentElement).appendChild(st);
      }
      if (!doc.getElementById('lk-strip-bg')) {
        const st2 = doc.createElement('style');
        st2.id = 'lk-strip-bg';
        st2.textContent = BG_STRIP_CSS;
        (doc.head || doc.documentElement).appendChild(st2);
      }
    } catch { /* ignore */ }
  };

  const natHeight = () => Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0);

  const rootEl = (): Element | null => {
    const pane = document.querySelector('[data-hook="pane.window"]');
    const rim = pane && pane.querySelector('.rim');
    return ((rim && rim.lastElementChild) || pane || document.body) as Element | null;
  };

  const pendingEdits: { edits: AtomEdits; iconPaths?: Record<string, string> }[] = [];
  const applyEdits = (edits: AtomEdits, iconPaths?: Record<string, string>) => {
    if (!document.body) { pendingEdits.push({ edits, iconPaths }); return; }
    try {
      const doc = document;
      collectBlockAtoms(window, rootEl() || document.body, doc.baseURI || location.href, NAT_W, natHeight());
      let st = doc.getElementById('ink-edits') as HTMLStyleElement | null;
      if (!st) {
        st = doc.createElement('style');
        st.id = 'ink-edits';
        (doc.head || doc.documentElement).appendChild(st);
      }
      st.textContent = editsToCssRules(edits, '');
      applyDirectEdits(doc.body, edits, iconPaths);
      post({ inkAtom: { type: 'editsAck' } });
    } catch { /* ignore */ }
  };

  injectStrips();

  window.addEventListener('message', (e: MessageEvent) => {
    const d = e.data as {
      inkAtomPing?: { token?: string };
      inkAtomCollect?: { token?: string; wantInfo?: boolean };
      inkEdits?: { token?: string; edits?: AtomEdits; iconPaths?: Record<string, string> };
    } | null;
    if (!d || typeof d !== 'object') return;
    if (d.inkAtomPing) {
      injectStrips();
      post({ inkAtom: { type: 'natH', token: d.inkAtomPing.token, natH: natHeight() } });
      return;
    }
    if (d.inkAtomCollect) {
      injectStrips();
      const root = rootEl();
      if (!root) return;
      try {
        if (d.inkAtomCollect.wantInfo) {
          post({ inkAtom: { type: 'infos', token: d.inkAtomCollect.token, infos: collectAtomInfos(window, root, document.baseURI || location.href) } });
        } else {
          post({ inkAtom: { type: 'atoms', token: d.inkAtomCollect.token, natH: natHeight(), atoms: collectBlockAtoms(window, root, document.baseURI || location.href, NAT_W, natHeight()) } });
        }
      } catch { /* ignore */ }
      return;
    }
    if (d.inkEdits) applyEdits(d.inkEdits.edits || {}, d.inkEdits.iconPaths);
  });

  const drain = window.setInterval(() => {
    if (pendingEdits.length && document.body) {
      const p = pendingEdits.shift();
      if (p) applyEdits(p.edits, p.iconPaths);
    }
    if (!pendingEdits.length) window.clearInterval(drain);
  }, 250);
  window.setTimeout(() => window.clearInterval(drain), 15000);
}
