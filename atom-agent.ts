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
}

const collectAtomInfos = (win: Window, root: Element, baseHref: string): AtomInfo[] => {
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
