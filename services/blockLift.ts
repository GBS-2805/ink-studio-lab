/**
 * Bridge spike (Phase 2 item 1): lifts a blocks.so block's rendered DOM into
 * real SceneNodes so the block edits as itself — colors as fill/stroke,
 * text with real typeface fields, icons as editor-native icon nodes
 * (iconId + catalog anchors, so SWAP ICON and stroke recolor work natively).
 * Same-origin: reads the block iframe's contentDocument directly.
 */
import { uid } from './vectorMath';
import { ICON_CATALOG } from './iconCatalog';
import type { SceneNode } from '../types';

interface LiftEl {
  tag: string;
  rect: { x: number; y: number; w: number; h: number };
  bg: string | null;
  bgGrad: string | null;
  bgUrl: string | null;
  color: string | null;
  fs: string;
  fw: string;
  ff: string;
  radius: string | null;
  border: string | null;
  img: string | null;
  svgHtml: string | null;
  text: string | null;
  tw?: number;
  svgBox?: { x: number; y: number; w: number; h: number; vb: number } | null;
  sw?: number;
  lh?: number;
  baseDoc?: number;
  op: number;
  kids: LiftEl[];
}

/* ---- color normalization (rgb / oklch -> hex), ported from the lift extractor ---- */
const hexCh = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const srgb = (r: number, g: number, b: number) => {
  const g2 = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  return hexCh(g2(r), g2(g), g2(b));
};
const oklchToHex = (L: number, C: number, H: number) => {
  const hr = (H || 0) * Math.PI / 180;
  const A = C * Math.cos(hr), B = C * Math.sin(hr);
  const l_ = L + 0.3963377774 * A + 0.2158037574 * B;
  const m_ = L - 0.1055613458 * A - 0.0638541728 * B;
  const s_ = L - 0.0894841775 * A - 1.2914855480 * B;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return srgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
};
export const normColor = (c: string | null | undefined): string | null => {
  if (!c || c === 'none' || c === 'transparent') return null;
  let m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    const a = p.length > 3 ? p[3] : 1;
    if (!a) return null;
    return hexCh(p[0] / 255, p[1] / 255, p[2] / 255);
  }
  m = c.match(/oklch\(([^)]+)\)/);
  if (m) {
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    const a = p.length > 3 ? p[3] : 1;
    if (!a) return null;
    return oklchToHex(p[0] > 1 ? p[0] / 100 : p[0], p[1] || 0, p[2] || 0);
  }
  m = c.match(/^#([0-9a-f]{6})$/i);
  return m ? '#' + m[1] : null;
};

/* ---- DOM walk -> LiftEl tree (mirrors the offline extractor 1:1) ---- */
export function extractTree(doc: Document): LiftEl | null {
  const root = (doc.querySelector('#root') as HTMLElement) || doc.body;
  let measureCtx: CanvasRenderingContext2D | null = null;
  const measureText = (text: string, fw: string, fs: string, fam: string) => {
    if (!measureCtx) measureCtx = doc.createElement('canvas').getContext('2d');
    if (!measureCtx) return 0;
    try { measureCtx.font = `${parseInt(fw) || 400} ${parseFloat(fs)}px ${fam}`; } catch { /* keep prior font */ }
    return measureCtx.measureText(text).width;
  };
  if (!root) return null;
  /* the block page can sit scrolled (a chat input autofocuses its iframe):
     zero every scroll position first or every measured rect shifts up. */
  const se = doc.scrollingElement;
  if (se) { se.scrollTop = 0; se.scrollLeft = 0; }
  for (const el of [doc.documentElement, doc.body, root] as HTMLElement[]) {
    if (el) { el.scrollTop = 0; el.scrollLeft = 0; }
  }
  root.getBoundingClientRect(); /* force reflow at the zeroed scroll */
  const rr = root.getBoundingClientRect();
  let mctx: CanvasRenderingContext2D | null = null;
  const metricsFor = (fw: string, fsCss: string, fam: string) => {
    try {
      if (!mctx) mctx = document.createElement('canvas').getContext('2d');
      if (!mctx) return null;
      mctx.font = `${fw} ${fsCss} ${fam}`;
      const m = mctx.measureText('X');
      const fba = m.fontBoundingBoxAscent, fbd = m.fontBoundingBoxDescent;
      if (!Number.isFinite(fba) || !Number.isFinite(fbd) || !fbd) return null;
      return { fba, fbd };
    } catch { return null; }
  };
  const walk = (el: Element, parentOp = 1, clip?: { x1: number; y1: number; x2: number; y2: number }): LiftEl | null => {
    const cs = doc.defaultView!.getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    /* WYSIWYG: the lift maps only the visible window. Content scrolled out of
       an inner scroller (a chat list autoscrolls to its last message) or laid
       out past the block's own box is clipped in the live block and must not
       lift, or it spills dark text above the card onto the board. */
    if (clip && (r.right <= clip.x1 + 1 || r.left >= clip.x2 - 1 || r.bottom <= clip.y1 + 1 || r.top >= clip.y2 - 1)) return null;
    /* the live block hides pieces at rest (the chat scroll-to-bottom pill sits
       at opacity 0 until scrolled): a hidden subtree must not lift at all.
       The old floor clamped 0 to 0.02 and the pill lifted fully visible. */
    const rawOp = parseFloat(cs.opacity);
    if ((Number.isFinite(rawOp) && rawOp < 0.05) || cs.visibility === 'hidden') return null;
    const op = Number.isFinite(parseFloat(cs.opacity)) ? Math.max(0.02, parseFloat(cs.opacity)) : 1;
    const ownText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => (n.textContent || '').trim())
      .filter(Boolean)
      .join(' ');
    const kids: LiftEl[] = [];
    /* a scrolled inner container narrows the visible window for its children:
       their rects are viewport-relative, so scrolled-out rows measure outside
       the scroller's client box and are skipped by the clip check above */
    let childClip = clip;
    if (el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0) {
      const cr = el.getBoundingClientRect();
      childClip = {
        x1: Math.max(clip ? clip.x1 : -1e9, cr.left),
        y1: Math.max(clip ? clip.y1 : -1e9, cr.top),
        x2: Math.min(clip ? clip.x2 : 1e9, cr.right),
        y2: Math.min(clip ? clip.y2 : 1e9, cr.bottom),
      };
    }
    for (const ch of Array.from(el.children)) { const k = walk(ch, op, childClip); if (k) kids.push(k); }
    const bgImg = cs.backgroundImage;
    const bgUrl = bgImg && bgImg.includes('url(')
      ? bgImg.slice(bgImg.indexOf('url(') + 4, bgImg.lastIndexOf(')')).replace(/["']/g, '') : null;
    let svgHtml: string | null = null;
    let svgBox: LiftEl['svgBox'] = null;
    let sw: number | undefined;
    if (el.tagName === 'svg') {
      svgHtml = el.outerHTML;
      /* the block svg's own ink geometry: getBBox is user units (paths only, no
         stroke); the viewBox width converts user units to the element's CSS px */
      try {
        const bb = (el as SVGElement).getBBox();
        const vbA = (el as SVGElement).viewBox?.baseVal;
        const vb = vbA && vbA.width > 0 ? vbA.width : 0;
        svgBox = { x: bb.x, y: bb.y, w: bb.width, h: bb.height, vb };
        sw = parseFloat(cs.strokeWidth) || undefined;
      } catch { /* detached svg: fall back to catalog proportions */ }
    }
    let lh: number | undefined; let baseDoc: number | undefined;
    if (ownText) {
      const fsPx = parseFloat(cs.fontSize);
      const met = metricsFor(cs.fontWeight, cs.fontSize, mapFamily(cs.fontFamily.split(',')[0]));
      if (met && fsPx > 0) {
        const lhRaw = cs.lineHeight;
        const lhPx = lhRaw && lhRaw.endsWith('px') ? parseFloat(lhRaw) : met.fba + met.fbd;
        const padTop = parseFloat(cs.paddingTop) || 0;
        baseDoc = (r.y - rr.y) + padTop + (lhPx - (met.fba + met.fbd)) / 2 + met.fba;
        lh = Math.max(0.8, Math.min(3, lhPx / fsPx));
      }
    }
    return {
      op: op,
      tag: el.tagName.toLowerCase(),
      rect: { x: r.x - rr.x, y: r.y - rr.y, w: r.width, h: r.height },
      svgBox,
      sw,
      lh, baseDoc,
      bg: normColor(cs.backgroundColor),
      bgGrad: bgImg && bgImg.startsWith('linear-gradient') ? bgImg : null,
      bgUrl,
      color: normColor(cs.color),
      fs: cs.fontSize, fw: cs.fontWeight, ff: cs.fontFamily.split(',')[0],
      tw: ownText ? measureText(ownText, cs.fontWeight, cs.fontSize, mapFamily(cs.fontFamily.split(',')[0])) : undefined,
      radius: cs.borderRadius === '0px' ? null : cs.borderRadius,
      border: cs.borderStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0 ? cs.borderTopWidth + ' ' + cs.borderTopColor : null,
      img: el.tagName === 'IMG' ? (el as HTMLImageElement).src : null,
      svgHtml,
      text: ownText || (el.tagName === 'INPUT' ? ((el as HTMLInputElement).placeholder || '') : null) || null,
      kids,
    };
  };
  return walk(root, 1, { x1: rr.left, y1: rr.top, x2: rr.right, y2: rr.bottom });
}

/* ---- icon matching: tabler/lucide class names -> catalog icon nodes ---- */
const ALIAS: Record<string, string> = {
  'thumb-up': 'thumbs-up', 'thumb-down': 'thumbs-down', refresh: 'refresh-cw',
  trash: 'trash-2', edit: 'pencil', photo: 'image',
  message: 'message-circle', 'more-vertical': 'ellipsis-vertical', 'dots-vertical': 'ellipsis-vertical',
  dots: 'ellipsis-vertical', adjustments: 'sliders-horizontal', world: 'globe',
  volume: 'volume-2', microphone: 'mic', 'player-play': 'play', 'player-pause': 'pause',
  'circle-check': 'check', 'square-check': 'check',
};
const iconFor = (svgHtml: string) => {
  const cls = (svgHtml.match(/(?:tabler-icon-|lucide-)([a-z0-9-]+)/) || [])[1];
  if (!cls) return null;
  for (const t of [cls, ALIAS[cls]].filter(Boolean) as string[]) {
    const e = ICON_CATALOG.find((i) => i.id === t);
    if (e) return e;
  }
  return null;
};

/* keep the block's real family so the app's wrap matches the live block's;
   system keyword tokens (-apple-system, BlinkMacSystemFont) are invalid in a
   canvas font string, so system stacks resolve to their concrete members */
const SYSTEM_STACK = 'Roboto, "Segoe UI", "Helvetica Neue", Arial, sans-serif';
const mapFamily = (ff: string | null) =>
  !ff || /system|apple|segoe|roboto|helvetica|arial/i.test(ff) ? SYSTEM_STACK : ff;

/* ---- tree -> SceneNode[] in the block's own doc space ---- */
export function toNodes(tree: LiftEl, groupId: string, sceneScale = 1): { nodes: SceneNode[]; icons: number; raw: number } {
  const nodes: SceneNode[] = [];
  let icons = 0, raw = 0, n = 0;
  const base = () => ({
    rotation: 0, scaleX: 1, scaleY: 1, opacity: 1, blendMode: 'normal' as const,
    visible: true, locked: false, groupId, effects: [] as never[], keyframes: {} as Record<string, never>, staggerMs: 0,
  });
  const walk = (el: LiftEl) => {
    const r = el.rect;
    const skip = el.tag === 'html' || el.tag === 'body';
    const x = r.x, y = r.y;
    const w = Math.max(1, r.w), h = Math.max(1, r.h);
    const painted = !skip && !!(el.bg || el.bgGrad || el.bgUrl || el.border || el.img);
    if (el.svgHtml) {
      const e = iconFor(el.svgHtml);
      base.opacity = el.op;
      if (e) {
        let mnx = 9999, mxx = -9999, mny = 9999, mxy = -9999;
        for (const a of e.anchors) {
          mnx = Math.min(mnx, a.x); mxx = Math.max(mxx, a.x);
          mny = Math.min(mny, a.y); mxy = Math.max(mxy, a.y);
        }
        const inkCx = (mnx + mxx) / 2, inkCy = (mny + mxy) / 2;
        /* size the glyph so the RENDERED ink matches the live svg's ink: the
           catalog ink (catInk, 96-space, +8 for its own stroke) must come out
           equal to the block svg's path bbox scaled into doc px, plus the live
           stroke. Sizing from the element box alone assumed the glyph filled
           its viewBox like the catalog's does, which oversize icons drawn in a
           padded 24-viewBox. */
        const catInk = mxx - mnx;
        const sb = el.svgBox;
        let sx: number, cx: number, cy: number, strokeW = 8;
        if (sb && sb.w > 0 && catInk > 0) {
          const ds = sb.vb > 0 ? r.w / sb.vb : 1;
          const liveStroke = (el.sw || 0) * ds;
          sx = Math.max(0.02, (sb.w * ds + liveStroke) / (catInk + 8));
          if (liveStroke > 0) strokeW = Math.min(12, Math.max(2, liveStroke / sx));
          cx = x + (sb.x + sb.w / 2) * ds;
          cy = y + (sb.y + sb.h / 2) * ds;
        } else {
          const targetW = Math.max(6, r.w);
          const inkW = catInk + 8;
          sx = Math.max(0.02, targetW * 96 / inkW / 96);
          cx = x + targetW / 2;
          cy = y + targetW / 2;
        }
        /* the canvas pivots icon ink at node.x + 48 in SCENE space, which does
           not scale, so the doc-space box must park the pivot at cx - 48/sc */
        const piv = 48 / sceneScale;
        icons++;
        nodes.push({ id: uid('blk'), name: e.name, type: 'path',
          x: cx - piv - sx * (inkCx - 48), y: cy - piv - sx * (inkCy - 48),
          width: 96, height: 96,
          ...base(), scaleX: sx, scaleY: sx,
          fill: 'transparent', stroke: el.color || '#17171C', strokeWidth: strokeW,
          cornerRadius: 0, closed: false, anchors: e.anchors, iconId: e.id });
      } else {
        raw++;
        nodes.push({ id: uid('blk'), name: 'icon (raw)', type: 'image', x, y, width: w, height: h,
          ...base(), fill: 'transparent', stroke: 'transparent', strokeWidth: 0,
          cornerRadius: 0, imageUrl: `svg:${el.color || '#17171C'}`,
          svgHtml: el.svgHtml } as unknown as SceneNode);
      }
    } else if (el.img) {
      base.opacity = el.op;
      nodes.push({ id: uid('blk'), name: 'image', type: 'image', x, y, width: w, height: h,
        ...base(), fill: 'transparent', stroke: 'transparent', strokeWidth: 0,
        cornerRadius: 0, imageUrl: el.img } as unknown as SceneNode);
    }
    if (el.text) {
      const fs = Math.max(4, parseFloat(el.fs) || 12);
      base.opacity = el.op;
      /* an input's placeholder is vertically centered in the live control, but a
         text node renders from its box top: lift it at the line's centered spot */
      const lhN = el.lh || 1.15;
      const lines = Math.max(1, Math.round(h / (fs * lhN)));
      const ty = el.baseDoc != null ? el.baseDoc - 0.95 * fs
        : (el.tag === 'input' ? y + (h - fs * 1.15) / 2 : y);
      /* a one-line box needs no exact width: the app's font metrics differ a
         hair from the block's, and an exact width lets a borderline line wrap
         that the live block fits. One-line boxes get slack; a box the text
         truly wraps in keeps its exact width so the live line breaks survive.
         Line count comes from the box height, not a canvas measure, so a
         failed measure can't silently strip the slack. */
      const oneLine = h <= fs * 1.6;
      const tw = el.tag === 'input' ? w : oneLine ? w + 12 : w;
      nodes.push({ id: uid('blk'), name: (el.tag === 'input' ? 'Placeholder ' : '') + (el.text.slice(0, 20) || 'Label'), type: 'text',
        x, y: ty, width: tw, height: Math.max(h, lines * fs * lhN + fs * 0.35) + 1, ...base(),
        fill: el.color || '#17171C', textColor: el.color || '#17171C',
        stroke: 'transparent', strokeWidth: 0, cornerRadius: 0,
        text: el.text, fontSize: fs, fontWeight: parseInt(el.fw) || 500,
        letterSpacing: '0em', lineHeight: el.lh, fontFamily: mapFamily(el.ff) });
    }
    if (painted) {
      const bcol = el.border ? normColor(el.border.split(' ').slice(1).join(' ')) : null;
      base.opacity = el.op;
      nodes.push({ id: uid('blk'), name: `${el.tag} frame`, type: 'rect',
        x, y, width: w, height: h, ...base(),
        fill: el.bg || (el.bgGrad ? (el.bgGrad as unknown as string) : 'transparent'),
        stroke: bcol || 'transparent', strokeWidth: el.border ? parseFloat(el.border) || 1 : 0,
        cornerRadius: el.radius ? Math.round(parseFloat(el.radius)) : 0 });
    }
    for (const k of el.kids) walk(k);
  };
  walk(tree);
  return { nodes, icons, raw };
}

/* ---- scale doc-space nodes onto a placed node rect ---- */
export function scaleNodes(nodes: SceneNode[], s: number, dx: number, dy: number): SceneNode[] {
  return nodes.map((nd) => {
    const o: SceneNode = { ...nd, x: dx + nd.x * s, y: dy + nd.y * s };
    if (nd.type === 'path' && nd.iconId) {
      o.scaleX = (nd.scaleX || 1) * s;
      o.scaleY = (nd.scaleY || 1) * s;
      o.x = dx + nd.x * s; o.y = dy + nd.y * s;
    } else {
      o.width = Math.max(1, nd.width * s);
      o.height = Math.max(1, nd.height * s);
      /* fractional font size: the lift must wrap text exactly like the live
         block, and rounding font sizes flips marginal wraps */
      if (nd.fontSize) o.fontSize = Math.max(5, Math.round(nd.fontSize * s * 100) / 100);
      if (nd.cornerRadius) o.cornerRadius = Math.round(nd.cornerRadius * s);
    }
    return o;
  });
}

export interface LiftResult { groupId: string; nodes: SceneNode[]; rootW: number; rootH: number; icons: number; raw: number; offX: number; offY: number; sc: number; }

export function liftFromIframe(iframe: HTMLIFrameElement, blockId: string, targetWidth?: number): LiftResult | null {
  const doc = iframe.contentDocument;
  if (!doc || !doc.body) return null;
  const rootEl = (doc.querySelector('#root') as HTMLElement) || doc.body;
  const rr = rootEl.getBoundingClientRect();
  const tree = extractTree(doc);
  if (!tree) return null;
  const groupId = `lift_${blockId}`;
  /* the scene shows the block at targetWidth, so the lift must know the scene
     scale up front: icon pivot placement is scale-dependent */
  const sc = targetWidth && tree.rect.w ? targetWidth / tree.rect.w : 1;
  const { nodes, icons, raw } = toNodes(tree, groupId, sc);
  /* rr is where the block's root sits inside the iframe viewport: the placed
     nodes must keep that gap so the lifted render lines up with the live one. */
  return { groupId, nodes, rootW: tree.rect.w, rootH: tree.rect.h, icons, raw, offX: rr.x, offY: rr.y, sc };
}
