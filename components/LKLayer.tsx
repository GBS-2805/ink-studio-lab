/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * LKLayer: mounts LandingKit (designprompts.dev) items as REAL rendered,
 * INTERACTIVE components. Each node carrying lkSlug shows the item's live
 * preview with the browser frame stripped: the item itself fills the node.
 * Select and drag happen on the outer grab band around a selected node, or
 * anywhere on a not-yet-selected node's first tap. The "atoms" badge (or a
 * double-tap on the grab band) enters direct select: the item's atoms light
 * up dashed and a tap selects one.
 */
import React from 'react';
import { collectBlockAtoms, applyDirectEdits, editsToCssRules, type BlockAtom } from '../services/blockAtoms';
import type { Artboard, AtomInfo, SceneNode } from '../types';

export const NAT_W = 520;
export const NAT_H = 325;
const GRAB = 18; // outer grab band width in node px, used for drag when selected

// Scan a mounted item page for its selectable atoms and capture enough style
// to rebuild each one as a real studio node (fill, radius, border, text, icon).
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



interface AtomRect { x: number; y: number; w: number; h: number }

interface LKLayerProps {
  nodes: SceneNode[];
  selectedIds: string[];
  viewport: { panX: number; panY: number; zoom: number };
  artboard: Artboard;
  canvasSize: { w: number; h: number };
  onSelectIds: (ids: string[]) => void;
  onLiveUpdateNodes: (nodes: SceneNode[]) => void;
  onCommitNodes: (nodes: SceneNode[], label: string, baselineNodes?: SceneNode[]) => void;
  onAtomInfo?: (id: string, atoms: AtomInfo[]) => void;
  onNaturalSize?: (id: string, natH: number) => void;
  onAtomPick?: (nodeId: string, atomId: string | null, atom: BlockAtom | null) => void;
  onSourceEdit?: (nodeId: string, src: string) => void;
  iconPaths?: Record<string, string>;
}

// Strips the fake browser window (title bar + rim) inside the item pages so
// only the component itself shows.
export const STRIP_CSS = [
  '[data-hook="pane.window"] .rim > div:first-child{display:none!important}',
  '[data-hook="pane.window"] .rim{aspect-ratio:auto!important;border-radius:0!important;border-width:0!important;box-shadow:none!important}',
].join('');

// Clears the item's own dark demo backdrop so the component sits straight on
// the artboard paper (all kits).
export const BG_STRIP_CSS = [
  'html{color-scheme:light!important}',
  'html,body{background:transparent!important}',
  '[data-hook="pane.window"]{background:transparent!important}',
  '[data-hook="pane.window"] .rim{background:transparent!important}',
  '[data-hook="pane.window"] .rim > *{background:transparent!important}',
  '[data-hook="pane.window"] .rim [data-style]{background:transparent!important}',
  '[data-hook="pane.window"] .rim [data-ready]{background:transparent!important}',
].join('');

const LkFrame: React.FC<{
  node: SceneNode;
  atomMode?: boolean;
  onSourceEdit?: (nodeId: string, src: string) => void;
  onAtoms?: (id: string, atoms: BlockAtom[], natH: number) => void;
  onAtomInfo?: (id: string, atoms: AtomInfo[]) => void;
  onNaturalSize?: (id: string, natH: number) => void;
  iconPaths?: Record<string, string>;
}> = ({ node, atomMode, onAtoms, onAtomInfo, onNaturalSize, onSourceEdit, iconPaths }) => {
  const ref = React.useRef<HTMLIFrameElement>(null);
  const loaded = React.useRef(false);
  const [natH, setNatH] = React.useState<number | null>(null);
  // Cross-origin bridge (single-file gist build): the preview page sits on
  // another origin there, so direct document access is blocked. The in-page
  // agent (ink-atom-agent.js) does the atom work and reports over postMessage.
  const tokenRef = React.useRef(`lk${Math.random().toString(36).slice(2)}`);
  const crossRef = React.useRef(false);
  const readyRef = React.useRef(false);
  const pingTimersRef = React.useRef<number[]>([]);
  const natHRef = React.useRef<number | null>(null);
  const editsRef = React.useRef<Record<string, unknown> | null>(null);
  const iconPathsRef = React.useRef<Record<string, string> | undefined>(undefined);
  React.useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { inkAtom?: { type: string; token?: string; natH?: number; atoms?: BlockAtom[]; infos?: AtomInfo[] } } | null;
      if (!d || typeof d !== 'object' || !d.inkAtom) return;
      if (d.inkAtom.token !== tokenRef.current) return;
      if (d.inkAtom.type === 'natH' && typeof d.inkAtom.natH === 'number') {
        const h = d.inkAtom.natH;
        if (!readyRef.current) {
          readyRef.current = true;
          pingTimersRef.current.forEach((t) => window.clearTimeout(t));
          pingTimersRef.current = [];
          const edits = editsRef.current;
          if (edits && Object.keys(edits).length) {
            try { (ref.current as HTMLIFrameElement | null)?.contentWindow?.postMessage({ inkEdits: { token: tokenRef.current, edits, iconPaths: iconPathsRef.current } }, '*'); } catch { /* ignore */ }
          }
        }
        if (h > NAT_H + 4 && h < 4200 && h !== natHRef.current) {
          natHRef.current = h;
          setNatH(h);
          if (onNaturalSize) onNaturalSize(node.id, h);
        }
      }
      if (d.inkAtom.type === 'source' && onSourceEdit && typeof (d.inkAtom as { src?: string }).src === 'string') onSourceEdit(node.id, (d.inkAtom as { src?: string }).src as string);
      if (d.inkAtom.type === 'mountFail' && onSourceEdit) onSourceEdit(node.id, '');
      if (d.inkAtom.type === 'atoms' && onAtoms) onAtoms(node.id, d.inkAtom.atoms || [], d.inkAtom.natH || natHRef.current || NAT_H);
      if (d.inkAtom.type === 'infos' && onAtomInfo) onAtomInfo(node.id, d.inkAtom.infos || []);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id, onAtoms, onAtomInfo, onNaturalSize]);
  const lkAccent = (node as { lkAccent?: string }).lkAccent;
  const lkStyle = (node as { lkStyle?: string }).lkStyle;
  const kit = (node as { lkKit?: string }).lkKit || 'industrial';
  const slug = (node as { lkSlug?: string }).lkSlug;
  const bsId = (node as { bsId?: string }).bsId;
  const buId = (node as { buId?: string }).buId;
  const srcSource = (node as { srcSource?: string }).srcSource;
  React.useEffect(() => {
    const f = ref.current;
    if (!f) return;
    const send = () => {
      try { f.contentWindow?.postMessage({ lkBridge: { lkAccent, lkStyle } }, '*'); } catch { /* ignore */ }
    };
    if (loaded.current) send();
    f.addEventListener('load', send);
    return () => f.removeEventListener('load', send);
  }, [lkAccent, lkStyle, kit, slug]);
  // True-source harness: a node edited at the source level renders its own
  // public code in src.html. Send the current source on load and on change.
  React.useEffect(() => {
    if (!srcSource || (!bsId && !buId)) return;
    const f = ref.current;
    if (!f) return;
    const send = () => {
      try { f.contentWindow?.postMessage({ inkSource: { src: srcSource } }, '*'); } catch { /* ignore */ }
    };
    if (loaded.current) send();
    f.addEventListener('load', send);
    return () => f.removeEventListener('load', send);
  }, [srcSource, bsId, buId]);
  // Strip the browser chrome from the mounted page (same-origin iframe).
  React.useEffect(() => {
    const f = ref.current;
    if (!f) return;
    const pingAgent = () => {
      const send = () => { try { f.contentWindow?.postMessage({ inkAtomPing: { token: tokenRef.current } }, '*'); } catch { /* ignore */ } };
      send();
      const t1 = window.setTimeout(send, 400);
      const t2 = window.setTimeout(send, 1200);
      const t3 = window.setTimeout(send, 2600);
      pingTimersRef.current = [t1, t2, t3];
    };
    const strip = () => {
      let doc: Document | null = null;
      try { doc = f.contentDocument; } catch { doc = null; }
      if (!doc) {
        crossRef.current = true;
        readyRef.current = false;
        pingAgent();
        return;
      }
      try {
        if (doc.getElementById('lk-strip')) return;
        const st = doc.createElement('style');
        st.id = 'lk-strip';
        st.textContent = STRIP_CSS;
        (doc.head || doc.documentElement).appendChild(st);
        if (!doc.getElementById('lk-strip-bg')) {
          const st2 = doc.createElement('style');
          st2.id = 'lk-strip-bg';
          st2.textContent = BG_STRIP_CSS;
          (doc.head || doc.documentElement).appendChild(st2);
        }
      } catch { /* ignore */ }
    };
    if (loaded.current) strip();
    f.addEventListener('load', strip);
    return () => f.removeEventListener('load', strip);
  }, [kit, slug]);
  // Fit the node to the page's real content height once loaded (many blocks
  // are taller than the 16/10 preview window), so a block lands complete.
  React.useEffect(() => {
    const f = ref.current;
    if (!f) return;
    let done = false;
    const measure = () => {
      if (done) return;
      if (crossRef.current) return; // natural height arrives from the in-page agent
      try {
        const doc = f.contentDocument;
        if (!doc || !doc.body) return;
        const h = Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight);
        if (h > NAT_H + 4 && h < 4200) {
          done = true;
          setNatH(h);
          if (onNaturalSize) onNaturalSize(node.id, h);
        }
      } catch { /* ignore */ }
    };
    const t1 = window.setTimeout(measure, 260);
    const t2 = window.setTimeout(measure, 1400);
    const t3 = window.setTimeout(measure, 2600);
    const t4 = window.setTimeout(measure, 4500);
    f.addEventListener('load', measure);
    return () => { done = true; window.clearTimeout(t1); window.clearTimeout(t2); window.clearTimeout(t3); window.clearTimeout(t4); f.removeEventListener('load', measure); };
  }, [kit, slug, node.id, onNaturalSize]);

  // Apply saved atom edits into the live page: one style tag for CSS
  // overrides, direct writes for text/icon/image swaps. Runs on load and
  // whenever the edits change.
  const editsKey = JSON.stringify((node as { atomEdits?: Record<string, unknown> }).atomEdits || {});
  React.useEffect(() => {
    if (srcSource) {
      // source-rail nodes: edits rewrite the block's public source in the
      // harness, which recompiles, remounts and posts the new source back.
      const f = ref.current;
      if (!f) return;
      const edits = (node as { atomEdits?: Record<string, unknown> }).atomEdits as Record<string, { text?: string; src?: string }> | undefined;
      if (!edits || !Object.keys(edits).length) return;
      const send = () => { try { f.contentWindow?.postMessage({ inkEdits: { token: tokenRef.current, edits } }, '*'); } catch { /* ignore */ } };
      if (loaded.current) send();
      f.addEventListener('load', send);
      return () => f.removeEventListener('load', send);
    }
    const f = ref.current;
    if (!f) return;
    const edits = (node as { atomEdits?: Record<string, unknown> }).atomEdits as Record<string, { css?: Record<string, string>; text?: string; icon?: string; src?: string }> | undefined;
    if (!edits || !Object.keys(edits).length) return;
    const run = () => {
      if (crossRef.current) {
        editsRef.current = edits as Record<string, unknown>;
        iconPathsRef.current = iconPaths;
        try { f.contentWindow?.postMessage({ inkEdits: { token: tokenRef.current, edits, iconPaths } }, '*'); } catch { /* ignore */ }
        return;
      }
      try {
        const doc = f.contentDocument;
        if (!doc || !doc.body) return;
        // tag atoms so edits can find their elements
        collectBlockAtoms(f.contentWindow as Window, doc.body, doc.baseURI || f.src, NAT_W, natH || NAT_H);
        let st = doc.getElementById('ink-edits') as HTMLStyleElement | null;
        if (!st) {
          st = doc.createElement('style');
          st.id = 'ink-edits';
          (doc.head || doc.documentElement).appendChild(st);
        }
        st.textContent = editsToCssRules(edits, '');
        const overrideMap: Record<string, unknown> = { ...(iconPaths as Record<string, unknown>) };
        for (const [k, v] of Object.entries(((node as { iconOverrides?: Record<string, unknown> }).iconOverrides || {}))) {
          if (v && typeof v === 'object') overrideMap[k] = v;
        }
        applyDirectEdits(doc.body, edits, overrideMap as Record<string, string>);
      } catch { /* ignore */ }
    };
    const t1 = window.setTimeout(run, 300);
    f.addEventListener('load', run);
    return () => { window.clearTimeout(t1); f.removeEventListener('load', run); };
  }, [editsKey, kit, slug, natH, iconPaths]);

  // Source-rail icon swaps ride the harness: overrides re-apply after every
  // mount, keyed by the lucide name the svg reports.
  const ovKey = JSON.stringify((node as { iconOverrides?: Record<string, string> }).iconOverrides || {});
  React.useEffect(() => {
    if (!srcSource) return;
    const f = ref.current;
    if (!f) return;
    const map = (node as { iconOverrides?: Record<string, string> }).iconOverrides || {};
    const send = () => { try { f.contentWindow?.postMessage({ inkOverrides: { token: tokenRef.current, map } }, '*'); } catch { /* ignore */ } };
    if (loaded.current) send();
    f.addEventListener('load', send);
    return () => f.removeEventListener('load', send);
  }, [ovKey, srcSource]);

  // Collect the item's selectable atoms while direct select is open, and, for
  // items flagged to land as an editable group, capture their styled specs
  // once so the board can swap the live page for real nodes.
  React.useEffect(() => {
    const wantRects = !!atomMode && !!onAtoms;
    const wantInfo = !!(node as { lkExplode?: boolean }).lkExplode && !!onAtomInfo;
    if (srcSource) {
      if (!wantRects) return;
      const f = ref.current;
      if (!f) return;
      const attempt = () => { try { f.contentWindow?.postMessage({ inkAtomCollect: { token: tokenRef.current } }, '*'); } catch { /* ignore */ } };
      const t0 = window.setTimeout(attempt, 250);
      f.addEventListener('load', attempt);
      return () => { window.clearTimeout(t0); f.removeEventListener('load', attempt); };
    }
    if (!wantRects && !wantInfo) return;
    const f = ref.current;
    if (!f) return;
    let infoSent = false;
    let lastCount = -1;
    const attempt = () => {
      if (infoSent) return;
      if (!loaded.current) return; // a half-painted page would materialize a broken group
      if (crossRef.current) {
        try { f.contentWindow?.postMessage({ inkAtomCollect: { token: tokenRef.current, wantInfo } }, '*'); } catch { /* ignore */ }
        return;
      }
      try {
        const doc = f.contentDocument;
        if (!doc || doc.readyState !== 'complete') return;
        const pane = doc.querySelector('[data-hook="pane.window"]');
        const rim = pane && pane.querySelector('.rim');
        const root = (rim && rim.lastElementChild) || pane || doc.body;
        if (!root) return;
        const win = doc.defaultView;
        if (!win) return;
        const baseHref = f.contentWindow && f.contentWindow.location ? f.contentWindow.location.href : '';
        if (wantRects && onAtoms) {
          const atoms = collectBlockAtoms(win, root, baseHref, NAT_W, natH || NAT_H);
          onAtoms(node.id, atoms, natH || NAT_H);
          return;
        }
        const infos = collectAtomInfos(win, root, baseHref);
        // Send only when the count has settled across two passes, so a
        // mid-render snapshot never materializes a partial group.
        if (wantInfo && onAtomInfo && infos.length) {
          if (infos.length === lastCount) {
            infoSent = true;
            onAtomInfo(node.id, infos);
          } else lastCount = infos.length;
        }
      } catch { /* ignore */ }
    };
    const t1 = window.setTimeout(attempt, wantInfo ? 450 : 80);
    let t2: number | undefined;
    let t3: number | undefined;
    let t4: number | undefined;
    let t5: number | undefined;
    let t6: number | undefined;
    let t7: number | undefined;
    if (wantInfo) {
      t2 = window.setTimeout(attempt, 1150);
      t3 = window.setTimeout(attempt, 1900);
      t4 = window.setTimeout(attempt, 3000);
      t5 = window.setTimeout(attempt, 4500);
      t6 = window.setTimeout(attempt, 6500);
      t7 = window.setTimeout(attempt, 9000);
    }
    return () => {
      infoSent = true;
      window.clearTimeout(t1);
      if (t2) window.clearTimeout(t2);
      if (t3) window.clearTimeout(t3);
      if (t4) window.clearTimeout(t4);
      if (t5) window.clearTimeout(t5);
      if (t6) window.clearTimeout(t6);
      if (t7) window.clearTimeout(t7);
    };
  }, [atomMode, node.id, onAtoms, onAtomInfo]);
  return (
    <iframe
      ref={ref}
      onLoad={() => { loaded.current = true; }}
      title={node.name}
      src={buId ? (srcSource ? `${import.meta.env.BASE_URL}blocksso/src.html?kit=beui&slug=${buId}` : `${import.meta.env.BASE_URL}beui/${buId}.html`) : bsId ? (srcSource ? `${import.meta.env.BASE_URL}blocksso/src.html?slug=${bsId}` : `${import.meta.env.BASE_URL}blocksso/${bsId}.html`) : `${import.meta.env.BASE_URL}lk/${kit}/${slug}.html`}
      loading="lazy"
      style={{
        width: NAT_W,
        height: NAT_H,
        border: 'none',
        transform: `scale(${node.width / NAT_W}, ${node.height / NAT_H})`,
        transformOrigin: '0 0',
        display: 'block',
        pointerEvents: 'auto',
      }}
    />
  );
};

export const LKLayer: React.FC<LKLayerProps> = ({
  nodes, selectedIds, viewport, artboard, canvasSize,
  onSelectIds, onLiveUpdateNodes, onCommitNodes, onAtomInfo, onNaturalSize, onAtomPick, onSourceEdit, iconPaths,
}) => {
  const lkNodes = nodes.filter((n) => (n as { lkSlug?: string }).lkSlug || (n as { bsId?: string }).bsId || (n as { buId?: string }).buId);
  const zoomRef = React.useRef(viewport.zoom);
  zoomRef.current = viewport.zoom;
  const nodesRef = React.useRef(nodes);
  nodesRef.current = nodes;
  const dragRef = React.useRef<{ id: string; sx: number; sy: number; ox: number; oy: number; lx: number; ly: number; moved: boolean } | null>(null);
  const [atomModeId, setAtomModeId] = React.useState<string | null>(null);
  const [atomSel, setAtomSel] = React.useState<string | null>(null);
  const [atomRects, setAtomRects] = React.useState<Record<string, BlockAtom[]>>({});
  const lastTapRef = React.useRef<{ t: number; id: string }>({ t: 0, id: '' });
  const onAtoms = React.useCallback((id: string, atoms: BlockAtom[], natH: number) => {
    setAtomRects((m) => {
      const prev = m[id];
      if (prev && prev.length === atoms.length && prev[0] === atoms[0]) return m;
      return { ...m, [id]: atoms };
    });
    setNatHs((mm) => (mm[id] === natH ? mm : { ...mm, [id]: natH }));
  }, []);
  const [natHs, setNatHs] = React.useState<Record<string, number>>({});
  React.useEffect(() => {
    if (atomModeId && !selectedIds.includes(atomModeId)) { setAtomModeId(null); setAtomSel(null); }
  }, [selectedIds, atomModeId]);

  const handleMove = React.useCallback((e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6) d.moved = true;
    if (!d.moved) return;
    d.lx = e.clientX;
    d.ly = e.clientY;
    const nx = Math.round(d.ox + (e.clientX - d.sx) / zoomRef.current);
    const ny = Math.round(d.oy + (e.clientY - d.sy) / zoomRef.current);
    onLiveUpdateNodes(nodesRef.current.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)));
  }, [onLiveUpdateNodes]);

  const handleUp = React.useCallback(() => {
    const d = dragRef.current;
    window.removeEventListener('pointermove', handleMove, true);
    window.removeEventListener('pointerup', handleUp, true);
    dragRef.current = null;
    if (d && d.moved) {
      const nx = Math.round(d.ox + (d.lx - d.sx) / zoomRef.current);
      const ny = Math.round(d.oy + (d.ly - d.sy) / zoomRef.current);
      onCommitNodes(
        nodesRef.current.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)),
        'Moved kit block',
        nodesRef.current.map((n) => (n.id === d.id ? { ...n, x: d.ox, y: d.oy } : n))
      );
    }
  }, [handleMove, onCommitNodes]);

  const openAtoms = (id: string) => { setAtomModeId(id); setAtomSel(null); if (onAtomPick) onAtomPick(id, null, null); };
  const exitAtoms = () => { setAtomModeId(null); setAtomSel(null); if (onAtomPick) onAtomPick(atomModeId || '', null, null); };

  const handleDown = (node: SceneNode) => (e: React.PointerEvent) => {
    e.stopPropagation();
    const now = Date.now();
    const lt = lastTapRef.current;
    if (now - lt.t < 380 && lt.id === node.id) {
      openAtoms(node.id);
      lastTapRef.current = { t: 0, id: '' };
      return;
    }
    lastTapRef.current = { t: now, id: node.id };
    onSelectIds([node.id]);
    dragRef.current = { id: node.id, sx: e.clientX, sy: e.clientY, ox: node.x, oy: node.y, lx: e.clientX, ly: e.clientY, moved: false };
    window.addEventListener('pointermove', handleMove, true);
    window.addEventListener('pointerup', handleUp, true);
  };

  const handleAtomTap = (node: SceneNode, natH?: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    const now = Date.now();
    const lt = lastTapRef.current;
    if (now - lt.t < 380 && lt.id === node.id) {
      exitAtoms();
      if (onAtomPick) onAtomPick(node.id, null, null);
      lastTapRef.current = { t: 0, id: '' };
      return;
    }
    lastTapRef.current = { t: now, id: node.id };
    const el = e.currentTarget as HTMLElement;
    const r = el.getBoundingClientRect();
    const lx = ((e.clientX - r.left) / r.width) * NAT_W;
    const ly = ((e.clientY - r.top) / r.height) * NAT_H;
    const rects = atomRects[node.id] || [];
    const natLocal = natH || NAT_H;
    const ux = ((e.clientX - r.left) / r.width) * NAT_W;
    const uy = ((e.clientY - r.top) / r.height) * natLocal;
    let hit: BlockAtom | null = null;
    for (let i = rects.length - 1; i >= 0; i--) {
      const q = rects[i];
      if (ux >= q.x - 6 && ux <= q.x + q.w + 6 && uy >= q.y - 6 && uy <= q.y + q.h + 6) { hit = q; break; }
    }
    if (hit) {
      setAtomSel(`${node.id}:${hit.id}`);
      if (onAtomPick) onAtomPick(node.id, hit.id, hit);
    } else {
      exitAtoms();
      if (onAtomPick) onAtomPick(node.id, null, null);
    }
  };

  if (lkNodes.length === 0) return null;
  return (
    <div className="absolute inset-0" style={{ pointerEvents: 'none', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          transformOrigin: '0 0',
          transform: `translate(${canvasSize.w / 2 + viewport.panX}px, ${
            canvasSize.h / 2 + viewport.panY
          }px) scale(${viewport.zoom}) translate(${-(artboard.x + artboard.width / 2)}px, ${-(artboard.y + artboard.height / 2)}px)`,
        }}
      >
        {lkNodes.map((node) => {
          const selected = selectedIds.includes(node.id);
          const atomsOpen = atomModeId === node.id && selected;
          const rects = atomRects[node.id] || [];
          const natLocal = natHs[node.id] || NAT_H;
          return (
            <div
              key={node.id}
              style={{
                position: 'absolute',
                left: node.x,
                top: node.y,
                width: node.width,
                height: node.height,
                transform: `rotate(${node.rotation}deg) scale(${node.scaleX}, ${node.scaleY})`,
                transformOrigin: '50% 50%',
                pointerEvents: 'auto',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  overflow: 'hidden',
                  borderRadius: node.cornerRadius ? `${node.cornerRadius}px` : undefined,
                  background: (node as { buId?: string }).buId || (node as { bsId?: string }).bsId ? '#ffffff' : ((node as { lkKit?: string }).lkKit || 'industrial') === 'cyberpunk' ? 'transparent' : '#141414',
                }}
              >
                <LkFrame node={node} atomMode={atomsOpen} onAtoms={onAtoms} onAtomInfo={onAtomInfo} onNaturalSize={onNaturalSize} onSourceEdit={onSourceEdit} iconPaths={iconPaths} />
              </div>
              {atomsOpen && (
                <div
                  style={{ position: 'absolute', inset: 0, pointerEvents: 'auto', touchAction: 'none' }}
                  onPointerDown={handleAtomTap(node, natLocal)}
                >
                  {rects.map((q) => {
                    const on = atomSel === `${node.id}:${q.id}`;
                    const sx = node.width / NAT_W;
                    const sy = node.height / natLocal;
                    return (
                      <div
                        key={q.id}
                        style={{
                          position: 'absolute',
                          left: q.x * sx,
                          top: q.y * sy,
                          width: q.w * sx,
                          height: q.h * sy,
                          borderRadius: 4,
                          border: on ? '2px solid var(--wheel-accent, #E3B4F5)' : '1.5px dashed var(--wheel-accent, #E3B4F5)',
                          opacity: on ? 1 : 0.65,
                          background: on ? 'color-mix(in srgb, var(--wheel-accent, #E3B4F5) 12%, transparent)' : 'transparent',
                          pointerEvents: 'none',
                        }}
                      />
                    );
                  })}
                </div>
              )}
              {selected && !atomsOpen && (
                <>
                  <div onPointerDown={handleDown(node)} style={{ position: 'absolute', left: -GRAB, right: -GRAB, top: -GRAB, height: GRAB, pointerEvents: 'auto', touchAction: 'none', cursor: 'grab' }} />
                  <div onPointerDown={handleDown(node)} style={{ position: 'absolute', left: -GRAB, right: -GRAB, bottom: -GRAB, height: GRAB, pointerEvents: 'auto', touchAction: 'none', cursor: 'grab' }} />
                  <div onPointerDown={handleDown(node)} style={{ position: 'absolute', left: -GRAB, top: 0, bottom: 0, width: GRAB, pointerEvents: 'auto', touchAction: 'none', cursor: 'grab' }} />
                  <div onPointerDown={handleDown(node)} style={{ position: 'absolute', right: -GRAB, top: 0, bottom: 0, width: GRAB, pointerEvents: 'auto', touchAction: 'none', cursor: 'grab' }} />
                  <button
                    type="button"
                    onPointerDown={(e) => { e.stopPropagation(); openAtoms(node.id); }}
                    style={{
                      position: 'absolute',
                      top: -30,
                      left: 30,
                      minHeight: 24,
                      padding: '2px 9px',
                      borderRadius: 999,
                      fontSize: 9,
                      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      fontWeight: 700,
                      color: 'var(--wheel-accent, #E3B4F5)',
                      background: 'rgba(19,21,26,0.82)',
                      border: '1px solid color-mix(in srgb, var(--wheel-accent, #E3B4F5) 55%, transparent)',
                      pointerEvents: 'auto',
                      touchAction: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    atoms
                  </button>
                </>
              )}
              {!selected && !atomsOpen && (
                <div
                  onPointerDown={handleDown(node)}
                  style={{ position: 'absolute', inset: 0, pointerEvents: 'auto', touchAction: 'none' }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
