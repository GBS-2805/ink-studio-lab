/**
 * PNG editor: a full-screen pixel editor for image nodes.
 *
 * Alpha is the contract: the checkerboard shows what is transparent, the
 * recolor tool shifts hue without ever touching a pixel's alpha, and the
 * export round-trips back onto the board (or out to Drive) as a real PNG
 * with its alpha channel intact.
 *
 * Working model: the base bitmap holds the user's destructive edits (brush
 * strokes, erasing). Recolor and adjustments stay live transforms; painting
 * while either is non-neutral bakes the current look into the base first,
 * so a stroke lands on exactly what the user sees.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { parseAbr, type AbrBrush } from '../services/abrImport';
import { Undo2, Redo2, X, Grid2x2, Droplet, Paintbrush, Eraser, SlidersHorizontal, Check, Lasso, Sparkles } from 'lucide-react';
import type { SceneNode } from '../types';

const MAX_DIM = 1024;
const UNDO_CAP = 8;

const SWATCHES = ['#EB631B', '#F59E0B', '#2563EB', '#059669', '#A7A6E8', '#F3B8C9', '#F4EFE6', '#13151A'];

type Tool = 'recolor' | 'brush' | 'erase' | 'mask' | 'adjust';

interface PngEditorProps {
  node: SceneNode;
  onClose: () => void;
  onCommit: (dataUrl: string, adjust?: { b: number; c: number; s: number }) => void;
  onDrive: (dataUrl: string, name: string) => void;
  onAnnounce: (msg: string) => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/* rgb -> hsl -> shift hue -> rgb, alpha untouched */
function shiftHue(r: number, g: number, b: number, deg: number, k: number): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  h = (h + deg / 360) % 1;
  if (h < 0) h += 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t; if (tt < 0) tt += 1; if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const out = s === 0 ? [l, l, l] : [hue2rgb(h + 1 / 3), hue2rgb(h), hue2rgb(h - 1 / 3)];
  return [
    Math.round((rn + (out[0] * 255 - rn) * k)),
    Math.round((gn + (out[1] * 255 - gn) * k)),
    Math.round((bn + (out[2] * 255 - bn) * k)),
  ];
}

const GUIDES: { title: string; steps: { tool: Tool; hint: string; hue?: number; strength?: number }[] }[] = [
  {
    title: 'Riso recolor',
    steps: [
      { tool: 'recolor', hue: 120, hint: 'Slide hue until the ink lands on your palette. Alpha stays untouched.' },
      { tool: 'adjust', hint: 'Nudge contrast if the riso ink feels flat, then commit.' },
    ],
  },
  {
    title: 'Swap one color',
    steps: [
      { tool: 'mask', hint: 'Paint pink over just the parts you want to change.' },
      { tool: 'recolor', hue: 120, hint: 'The hue now bites only inside your mask.' },
    ],
  },
  {
    title: 'Clean cutout',
    steps: [
      { tool: 'erase', hint: 'Trim the edge. The checkerboard shows what is truly gone.' },
      { tool: 'brush', hint: 'Touch up holes with the brush, then commit.' },
    ],
  },
];

export function PngEditor({ node, onClose, onCommit, onDrive, onAnnounce }: PngEditorProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const dispRef = useRef<HTMLCanvasElement | null>(null);
  const workRef = useRef<HTMLCanvasElement | null>(null);   // base bitmap (destructive edits)
  const recolRef = useRef<HTMLCanvasElement | null>(null);  // recolored cache
  const stampTintRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);   // painted mask (white strokes)
  const tintRef = useRef<HTMLCanvasElement | null>(null);   // magenta tint of the mask, for the overlay
  const tmpRef = useRef<HTMLCanvasElement | null>(null);    // composite scratch
  const undoRef = useRef<ImageData[]>([]);
  const redoRef = useRef<ImageData[]>([]);
  const paintingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  const [tool, setTool] = useState<Tool>('recolor');
  const [hue, setHue] = useState(0);
  const [strength, setStrength] = useState(1);
  const [brushSize, setBrushSize] = useState(28);
  const [brushColor, setBrushColor] = useState('#EB631B');
  const [adj, setAdj] = useState(() => (node.imageAdjust ? { ...node.imageAdjust } : { b: 100, c: 100, s: 100 }));
  const [checker, setChecker] = useState(true);
  const [maskOn, setMaskOn] = useState(true);
  const [maskHasPaint, setMaskHasPaint] = useState(false);
  const [maskTick, setMaskTick] = useState(0);
  const [abrBrushes, setAbrBrushes] = useState<AbrBrush[] | null>(null);
  const [abrStamp, setAbrStamp] = useState<number | null>(null);
  const [abrThumbs, setAbrThumbs] = useState<string[]>([]);
  const [abrErr, setAbrErr] = useState('');
  const [guide, setGuide] = useState<{ title: string; step: number } | null>(null);
  const [guidesOpen, setGuidesOpen] = useState(false);
  const [dims, setDims] = useState({ w: 0, h: 0 });
  const [histTick, setHistTick] = useState(0); // re-render undo/redo availability
  const [loaded, setLoaded] = useState(false);

  const name = (node.name || 'image').replace(/\.[a-z]+$/i, '');

  const filterCss = `brightness(${adj.b}%) contrast(${adj.c}%) saturate(${adj.s}%)`;
  const transformActive = hue !== 0 || strength !== 1 || adj.b !== 100 || adj.c !== 100 || adj.s !== 100;
  const maskActive = maskOn && maskHasPaint;

  /* ── load the bitmap ── */
  useEffect(() => {
    let dead = false;
    const src = node.imageUrl || '';
    const im = new Image();
    if (src.startsWith('http')) im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (dead) return;
      const scale = Math.min(1, MAX_DIM / Math.max(im.naturalWidth, im.naturalHeight));
      const w = Math.max(1, Math.round(im.naturalWidth * scale));
      const h = Math.max(1, Math.round(im.naturalHeight * scale));
      const work = document.createElement('canvas');
      work.width = w; work.height = h;
      const wctx = work.getContext('2d', { willReadFrequently: true });
      if (!wctx) return;
      wctx.drawImage(im, 0, 0, w, h);
      workRef.current = work;
      const rec = document.createElement('canvas');
      rec.width = w; rec.height = h;
      recolRef.current = rec;
      const mk = document.createElement('canvas');
      mk.width = w; mk.height = h;
      maskRef.current = mk;
      const tn = document.createElement('canvas');
      tn.width = w; tn.height = h;
      tintRef.current = tn;
      const tp = document.createElement('canvas');
      tp.width = w; tp.height = h;
      tmpRef.current = tp;
      setMaskHasPaint(false);
      try {
        undoRef.current = [wctx.getImageData(0, 0, w, h)];
      } catch { undoRef.current = []; }
      redoRef.current = [];
      setDims({ w, h });
      setHistTick((t) => t + 1);
      setLoaded(true);
    };
    im.onerror = () => { if (!dead) onAnnounce('Could not open that image'); };
    im.src = src;
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id]);

  /* ── recolor cache: base + hue shift, alpha preserved ── */
  const applyRecolor = useCallback(() => {
    const work = workRef.current, rec = recolRef.current;
    if (!work || !rec) return;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    const rctx = rec.getContext('2d', { willReadFrequently: true });
    if (!wctx || !rctx) return;
    const src = wctx.getImageData(0, 0, work.width, work.height);
    const dst = rctx.createImageData(work.width, work.height);
    const s = src.data, d = dst.data;
    const k = strength;
    /* when a mask is active, hue only reaches the painted region */
    const mctx = maskActive && maskRef.current
      ? maskRef.current.getContext('2d', { willReadFrequently: true })
      : null;
    const md = mctx ? mctx.getImageData(0, 0, work.width, work.height).data : null;
    for (let i = 0; i < s.length; i += 4) {
      const a = s[i + 3];
      d[i + 3] = a;
      if (a === 0) { d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; continue; }
      if (hue === 0 || k === 0 || (md && md[i + 3] <= 8)) {
        d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2];
      } else {
        const [r, g, b] = shiftHue(s[i], s[i + 1], s[i + 2], hue, k);
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
    }
    rctx.putImageData(dst, 0, 0);
  }, [hue, strength, maskActive]);

  /* ── .abr stamp brushes ── */
  const stampCanvas = useCallback((idx: number, color: string): HTMLCanvasElement | null => {
    const list = abrBrushes;
    if (!list || idx < 0 || idx >= list.length) return null;
    const key = `${idx}:${color}`;
    if (stampTintRef.current && stampTintRef.current.key === key) return stampTintRef.current.canvas;
    const tip = list[idx];
    const c = document.createElement('canvas');
    c.width = tip.width; c.height = tip.height;
    const x = c.getContext('2d');
    if (!x) return null;
    const [r, g, b] = hexToRgb(color);
    const img = x.createImageData(tip.width, tip.height);
    for (let i = 0; i < tip.alpha.length; i++) {
      img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = tip.alpha[i];
    }
    x.putImageData(img, 0, 0);
    stampTintRef.current = { key, canvas: c };
    return c;
  }, [abrBrushes]);

  const loadAbr = useCallback(async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const res = await parseAbr(buf);
      setAbrBrushes(res.brushes);
      setAbrStamp(0);
      setAbrErr('');
      const thumbs = res.brushes.slice(0, 24).map((t) => {
        const c = document.createElement('canvas');
        const sc = Math.min(1, 28 / Math.max(t.width, t.height));
        c.width = Math.max(1, Math.round(t.width * sc));
        c.height = Math.max(1, Math.round(t.height * sc));
        const x = c.getContext('2d');
        if (!x) return '';
        const img = x.createImageData(c.width, c.height);
        for (let y = 0; y < c.height; y++) {
          for (let px = 0; px < c.width; px++) {
            const si = Math.min(t.alpha.length - 1, Math.floor(y / sc) * t.width + Math.floor(px / sc));
            const di = (y * c.width + px) * 4;
            img.data[di] = 244; img.data[di + 1] = 239; img.data[di + 2] = 230;
            img.data[di + 3] = t.alpha[si];
          }
        }
        x.putImageData(img, 0, 0);
        return c.toDataURL('image/png');
      });
      setAbrThumbs(thumbs);
    } catch (e) {
      setAbrErr(e instanceof Error ? e.message : 'That file did not read as a brush pack');
      setAbrBrushes(null);
      setAbrStamp(null);
      setAbrThumbs([]);
    }
  }, []);

  const applyGuideStep = (i: number) => {
    const g = GUIDES.find((x) => x.title === guide?.title);
    if (!g) return;
    const st = g.steps[i];
    setTool(st.tool);
    if (st.hue !== undefined) setHue(st.hue);
    if (st.strength !== undefined) setStrength(st.strength);
  };

  const startGuide = (title: string) => {
    setGuide({ title, step: 0 });
    const g = GUIDES.find((x) => x.title === title);
    if (g) {
      const st = g.steps[0];
      setTool(st.tool);
      if (st.hue !== undefined) setHue(st.hue);
      if (st.strength !== undefined) setStrength(st.strength);
    }
  };

  const nextGuide = () => {
    if (!guide) return;
    const g = GUIDES.find((x) => x.title === guide.title);
    if (!g) return;
    if (guide.step + 1 >= g.steps.length) {
      setGuide(null);
      onAnnounce('Guide done');
    } else {
      setGuide({ ...guide, step: guide.step + 1 });
      applyGuideStep(guide.step + 1);
    }
  };

  /* ── composite: unfiltered base + the effect clipped to the mask on top ── */
  const drawComposite = useCallback((tctx: CanvasRenderingContext2D, srcC: HTMLCanvasElement, dx: number, dy: number, dw: number, dh: number, fOverride?: string) => {
    const f = fOverride !== undefined ? fOverride : filterCss;
    const mask = maskRef.current, tmp = tmpRef.current;
    if (!maskActive || !mask || !tmp) {
      tctx.filter = f;
      tctx.drawImage(srcC, dx, dy, dw, dh);
      tctx.filter = 'none';
      return;
    }
    tctx.filter = 'none';
    tctx.drawImage(srcC, dx, dy, dw, dh);
    const t2 = tmp.getContext('2d');
    if (!t2) return;
    t2.clearRect(0, 0, tmp.width, tmp.height);
    t2.filter = f;
    t2.drawImage(srcC, 0, 0);
    t2.filter = 'none';
    t2.globalCompositeOperation = 'destination-in';
    t2.drawImage(mask, 0, 0);
    t2.globalCompositeOperation = 'source-over';
    tctx.drawImage(tmp, dx, dy, dw, dh);
  }, [filterCss, maskActive]);

  /* ── display render ── */
  const render = useCallback(() => {
    const disp = dispRef.current, rec = recolRef.current;
    if (!disp || !rec) return;
    const dctx = disp.getContext('2d');
    if (!dctx) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const cw = wrap.clientWidth, ch = wrap.clientHeight;
    if (disp.width !== cw || disp.height !== ch) { disp.width = cw; disp.height = ch; }
    dctx.clearRect(0, 0, cw, ch);
    const scale = Math.min(cw / rec.width, ch / rec.height) * 0.92;
    const w = rec.width * scale, h = rec.height * scale;
    const x = (cw - w) / 2, y = (ch - h) / 2;
    dctx.imageSmoothingEnabled = true;
    dctx.imageSmoothingQuality = 'high';
    /* while transforms are neutral the strokes just painted live on the base;
       draw that, so the user sees their stroke immediately */
    const work = workRef.current;
    const srcC = transformActive ? rec : (work || rec);
    drawComposite(dctx, srcC, x, y, w, h);
    /* magenta mask overlay while the mask tool is out */
    if (tool === 'mask' && maskRef.current) {
      const tint = tintRef.current;
      const tctx2 = tint ? tint.getContext('2d') : null;
      if (tint && tctx2) {
        tctx2.clearRect(0, 0, tint.width, tint.height);
        tctx2.fillStyle = 'rgba(243,120,180,0.55)';
        tctx2.fillRect(0, 0, tint.width, tint.height);
        tctx2.globalCompositeOperation = 'destination-in';
        tctx2.drawImage(maskRef.current, 0, 0);
        tctx2.globalCompositeOperation = 'source-over';
        dctx.drawImage(tint, x, y, w, h);
      }
    }
    disp.dataset.scale = String(scale);
    disp.dataset.ox = String(x);
    disp.dataset.oy = String(y);
  }, [filterCss, transformActive, drawComposite, tool, maskTick]);

  useEffect(() => {
    if (!loaded) return;
    applyRecolor();
    render();
  }, [loaded, applyRecolor, render]);

  /* re-render on resize */
  useEffect(() => {
    if (!loaded) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => render());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [loaded, render]);

  /* ── history ── */
  const pushUndo = useCallback(() => {
    const work = workRef.current;
    if (!work) return;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    if (!wctx) return;
    try {
      undoRef.current.push(wctx.getImageData(0, 0, work.width, work.height));
      if (undoRef.current.length > UNDO_CAP + 1) undoRef.current.shift();
      redoRef.current = [];
      setHistTick((t) => t + 1);
    } catch { /* tainted */ }
  }, []);

  const bakeTransforms = useCallback(() => {
    /* paint lands on what the user sees: bake recolor + adjustments into base */
    const work = workRef.current, rec = recolRef.current;
    if (!work || !rec || !transformActive) return;
    pushUndo();
    const wctx = work.getContext('2d', { willReadFrequently: true });
    if (!wctx) return;
    wctx.save();
    wctx.filter = filterCss;
    wctx.clearRect(0, 0, work.width, work.height);
    wctx.drawImage(rec, 0, 0);
    wctx.restore();
    setHue(0); setStrength(1); setAdj({ b: 100, c: 100, s: 100 });
  }, [transformActive, filterCss, pushUndo]);

  const undo = useCallback(() => {
    const work = workRef.current;
    if (!work || undoRef.current.length <= 1) return;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    if (!wctx) return;
    try {
      const cur = wctx.getImageData(0, 0, work.width, work.height);
      const prev = undoRef.current[undoRef.current.length - 1];
      undoRef.current.pop();
      redoRef.current.push(cur);
      wctx.putImageData(prev, 0, 0);
      setHue(0); setStrength(1); setAdj({ b: 100, c: 100, s: 100 });
      setHistTick((t) => t + 1);
      applyRecolor();
      render();
    } catch { /* tainted */ }
  }, [applyRecolor, render]);

  const redo = useCallback(() => {
    const work = workRef.current;
    if (!work || redoRef.current.length === 0) return;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    if (!wctx) return;
    try {
      const cur = wctx.getImageData(0, 0, work.width, work.height);
      const next = redoRef.current[redoRef.current.length - 1];
      redoRef.current.pop();
      undoRef.current.push(cur);
      wctx.putImageData(next, 0, 0);
      setHistTick((t) => t + 1);
      applyRecolor();
      render();
    } catch { /* tainted */ }
  }, [applyRecolor, render]);

  /* ── painting ── */
  const toNatural = (e: PointerEvent | React.PointerEvent) => {
    const disp = dispRef.current;
    if (!disp) return null;
    const r = disp.getBoundingClientRect();
    const scale = parseFloat(disp.dataset.scale || '1');
    const ox = parseFloat(disp.dataset.ox || '0');
    const oy = parseFloat(disp.dataset.oy || '0');
    return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale };
  };

  const strokeTo = useCallback((pt: { x: number; y: number }) => {
    const work = tool === 'mask' ? maskRef.current : workRef.current;
    if (!work) return;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    if (!wctx) return;
    if (tool === 'brush' && abrStamp !== null && abrBrushes) {
      /* stamp brush: dab the .abr tip along the path, tinted with the brush color */
      const tip = abrBrushes[abrStamp];
      const tc = stampCanvas(abrStamp, brushColor);
      if (!tc) return;
      const scale = brushSize / Math.max(tip.width, tip.height);
      const w = tip.width * scale, h = tip.height * scale;
      const step = Math.max(2, brushSize / 4);
      const dab = (x: number, y: number) => wctx.drawImage(tc, x - w / 2, y - h / 2, w, h);
      const last = lastPtRef.current;
      if (last) {
        const dx = pt.x - last.x, dy = pt.y - last.y;
        const dist = Math.hypot(dx, dy);
        const n = Math.max(1, Math.round(dist / step));
        for (let i = 1; i <= n; i++) dab(last.x + (dx * i) / n, last.y + (dy * i) / n);
      } else {
        dab(pt.x, pt.y);
      }
      lastPtRef.current = pt;
      return;
    }
    if (tool === 'mask') {
      /* mask strokes: opaque white into the mask canvas */
      wctx.save();
      wctx.lineCap = 'round';
      wctx.lineJoin = 'round';
      wctx.lineWidth = brushSize;
      wctx.strokeStyle = 'rgba(255,255,255,1)';
      wctx.beginPath();
      const last = lastPtRef.current;
      if (last) { wctx.moveTo(last.x, last.y); wctx.lineTo(pt.x, pt.y); }
      else wctx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      wctx.stroke();
      wctx.restore();
      lastPtRef.current = pt;
      setMaskHasPaint(true);
      return;
    }
    const last = lastPtRef.current;
    wctx.save();
    wctx.lineCap = 'round';
    wctx.lineJoin = 'round';
    wctx.lineWidth = brushSize;
    if (tool === 'erase') {
      wctx.globalCompositeOperation = 'destination-out';
      wctx.strokeStyle = 'rgba(0,0,0,1)';
      wctx.beginPath();
      if (last) { wctx.moveTo(last.x, last.y); wctx.lineTo(pt.x, pt.y); }
      else wctx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      wctx.stroke();
    } else {
      wctx.strokeStyle = brushColor;
      wctx.beginPath();
      if (last) { wctx.moveTo(last.x, last.y); wctx.lineTo(pt.x, pt.y); }
      else wctx.arc(pt.x, pt.y, brushSize / 2, 0, Math.PI * 2);
      wctx.stroke();
    }
    wctx.restore();
    lastPtRef.current = pt;
  }, [tool, brushSize, brushColor]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (tool !== 'brush' && tool !== 'erase' && tool !== 'mask') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool !== 'mask') {
      bakeTransforms();
      pushUndo();
    }
    paintingRef.current = true;
    lastPtRef.current = null;
    const pt = toNatural(e);
    if (pt) strokeTo(pt);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!paintingRef.current) return;
    const pt = toNatural(e);
    if (pt) strokeTo(pt);
    if (transformActive) applyRecolor();
    render();
  };
  const endStroke = () => {
    const wasMask = paintingRef.current && tool === 'mask';
    paintingRef.current = false;
    lastPtRef.current = null;
    if (wasMask) {
      /* the mask now gates the recolor; re-derive */
      applyRecolor();
      render();
    }
  };

  /* ── export ── */
  const exportDataUrl = useCallback((withFilter: boolean): string | null => {
    const work = workRef.current;
    if (!work) return null;
    try {
      const out = document.createElement('canvas');
      out.width = work.width; out.height = work.height;
      const octx = out.getContext('2d');
      if (!octx) return null;
      applyRecolor();
      drawComposite(octx, recolRef.current || work, 0, 0, work.width, work.height, withFilter ? filterCss : '');
      return out.toDataURL('image/png');
    } catch {
      return null;
    }
  }, [applyRecolor, drawComposite, filterCss]);

  const commit = () => {
    /* recolor + mask + strokes bake into the pixels; brightness/contrast/saturation
       ride along as a live, re-editable adjustment layer on the node */
    const url = exportDataUrl(false);
    if (!url) { onAnnounce('Export blocked: that image came from another site'); return; }
    const neutral = adj.b === 100 && adj.c === 100 && adj.s === 100;
    onCommit(url, neutral ? undefined : { ...adj });
  };

  const toDrive = () => {
    const url = exportDataUrl(true);
    if (!url) { onAnnounce('Export blocked: that image came from another site'); return; }
    onDrive(url, `${name}-edited.png`);
  };

  const canUndo = undoRef.current.length > 1 && loaded;
  const canRedo = redoRef.current.length > 0 && loaded;
  void histTick;

  const label = (t: Tool) => t === 'recolor' ? 'Recolor' : t === 'brush' ? 'Brush' : t === 'erase' ? 'Erase' : t === 'mask' ? 'Mask' : 'Adjust';

  return (
    <div className="fixed inset-0 z-[95] flex flex-col bg-[#141416] text-[#F4EFE6]" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      {/* header */}
      <div className="flex items-start justify-between px-5 pt-3 pb-1">
        <div>
          <h2 className="text-[17px] font-bold tracking-tight">PNG editor</h2>
          <p className="mt-0.5 font-mono-tabular text-[10px] uppercase tracking-wider text-[#FF7A45]">
            {name}.png · {dims.w}×{dims.h} · RGBA
          </p>
        </div>
        <div className="flex items-center gap-1 pt-0.5">
          <button type="button" aria-label="Undo" disabled={!canUndo} onClick={undo}
            className="grid h-9 w-9 place-items-center rounded-xl disabled:opacity-30 active:bg-white/10">
            <Undo2 size={17} strokeWidth={1.75} />
          </button>
          <button type="button" aria-label="Redo" disabled={!canRedo} onClick={redo}
            className="grid h-9 w-9 place-items-center rounded-xl disabled:opacity-30 active:bg-white/10">
            <Redo2 size={17} strokeWidth={1.75} />
          </button>
          <button type="button" aria-label="Toggle checkerboard" onClick={() => setChecker((c) => !c)}
            className={`grid h-9 w-9 place-items-center rounded-xl active:bg-white/10 ${checker ? 'text-[#F4EFE6]' : 'opacity-40'}`}>
            <Grid2x2 size={17} strokeWidth={1.75} />
          </button>
          <button type="button" aria-label="Guides" onClick={() => setGuidesOpen((o) => !o)}
            className={`grid h-9 w-9 place-items-center rounded-xl active:bg-white/10 ${guidesOpen || guide ? 'text-[#FF7A45]' : ''}`}>
            <Sparkles size={17} strokeWidth={1.75} />
          </button>
          <button type="button" aria-label="Close editor" onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-xl active:bg-white/10">
            <X size={19} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* canvas */}
      <div ref={wrapRef} className="relative mx-3 min-h-0 flex-1 overflow-hidden rounded-2xl"
        style={checker ? {
          backgroundColor: '#2C2C31',
          backgroundImage: 'linear-gradient(45deg, #38383E 25%, transparent 25%, transparent 75%, #38383E 75%), linear-gradient(45deg, #38383E 25%, transparent 25%, transparent 75%, #38383E 75%)',
          backgroundSize: '20px 20px',
          backgroundPosition: '0 0, 10px 10px',
        } : { backgroundColor: '#2C2C31' }}>
        <canvas
          ref={dispRef}
          className="absolute inset-0 h-full w-full touch-none"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
        />
        <span className="absolute bottom-2 right-3 font-mono-tabular text-[10px] tracking-wider text-[#F4EFE6]/70">FIT · 100%</span>
      </div>

      {/* tool rail */}
      <div className="flex gap-2 px-3 pt-3">
        {(['recolor', 'brush', 'erase', 'mask', 'adjust'] as Tool[]).map((t) => {
          const active = tool === t;
          const Icon = t === 'recolor' ? Droplet : t === 'brush' ? Paintbrush : t === 'erase' ? Eraser : t === 'mask' ? Lasso : SlidersHorizontal;
          return (
            <button key={t} type="button" onClick={() => { setTool(t); }}
              className={`flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold ${active ? 'bg-[#EB631B] text-white' : 'bg-white/[0.06] text-[#F4EFE6]'}`}>
              <Icon size={14} strokeWidth={2} />
              {label(t)}
            </button>
          );
        })}
      </div>

      {/* tool panel */}
      <div className="px-3 pt-2.5">
        {tool === 'recolor' && (
          <div className="rounded-2xl bg-white/[0.05] px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">Recolor</span>
              <span className="flex items-center gap-1.5 rounded-full bg-[#1E2E20] px-2.5 py-1 font-mono-tabular text-[9px] uppercase tracking-wider text-[#BEF0C8]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#78DC8C]" /> alpha safe
              </span>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <input type="range" min={-180} max={180} value={hue}
                onChange={(e) => setHue(Number(e.target.value))}
                className="min-h-[34px] flex-1 accent-[#EB631B]" />
              <span className="w-14 font-mono-tabular text-[11px] text-[#9A9892]">{hue}°</span>
            </div>
            <div className="mt-1 flex items-center gap-3">
              <input type="range" min={0} max={100} value={Math.round(strength * 100)}
                onChange={(e) => setStrength(Number(e.target.value) / 100)}
                className="min-h-[34px] flex-1 accent-[#EB631B]" />
              <span className="w-14 font-mono-tabular text-[11px] text-[#9A9892]">str {Math.round(strength * 100)}%</span>
            </div>
            <div className="mt-2 flex gap-2">
              {SWATCHES.map((c) => (
                <button key={c} type="button" aria-label={`Set hue from ${c}`}
                  onClick={() => {
                    const [r, g, b] = hexToRgb(c);
                    // find the hue that carries the current ink to this swatch
                    const [, hh] = (() => {
                      const mx = Math.max(r, g, b) / 255, mn = Math.min(r, g, b) / 255;
                      let h0 = 0;
                      if (mx !== mn) {
                        const rr = r / 255, gg = g / 255, bb = b / 255, d = mx - mn;
                        if (mx === rr) h0 = ((gg - bb) / d + (gg < bb ? 6 : 0)) / 6;
                        else if (mx === gg) h0 = ((bb - rr) / d + 2) / 6;
                        else h0 = ((rr - gg) / d + 4) / 6;
                      }
                      return [0, h0 * 360];
                    })();
                    setHue(Math.round(hh));
                    setStrength(1);
                  }}
                  className="h-7 w-7 rounded-lg border border-white/10"
                  style={{ backgroundColor: c }} />
              ))}
            </div>
          </div>
        )}
        {guidesOpen && (
          <div className="absolute right-3 top-[54px] z-20 w-52 rounded-2xl border border-white/10 bg-[#1C1C1F] p-1.5 shadow-2xl">
            <p className="px-2.5 pb-1 pt-1.5 font-mono-tabular text-[9px] uppercase tracking-wider text-[#9A9892]">Guided edits</p>
            {GUIDES.map((g) => (
              <button key={g.title} type="button"
                onClick={() => { startGuide(g.title); setGuidesOpen(false); }}
                className="block w-full rounded-xl px-2.5 py-2 text-left text-[13px] font-medium active:bg-white/5">
                {g.title}
              </button>
            ))}
          </div>
        )}
        {guide && (() => {
          const g = GUIDES.find((x) => x.title === guide.title);
          if (!g) return null;
          const st = g.steps[guide.step];
          return (
            <div className="mx-3 mb-2 rounded-2xl bg-[#FF7A45]/10 px-4 py-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-[#FF7A45]">{g.title} · {guide.step + 1}/{g.steps.length}</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={nextGuide}
                    className="rounded-full bg-[#FF7A45]/20 px-3 py-1 text-[11px] font-bold text-[#FF7A45] active:bg-[#FF7A45]/30">Next</button>
                  <button type="button" aria-label="End guide" onClick={() => setGuide(null)}
                    className="grid h-7 w-7 place-items-center rounded-full active:bg-white/10">
                    <X size={13} strokeWidth={2} />
                  </button>
                </div>
              </div>
              <p className="mt-0.5 text-[12px] leading-snug text-[#F4EFE6]">{st.hint}</p>
            </div>
          );
        })()}
        {(tool === 'brush' || tool === 'erase') && (
          <div className="rounded-2xl bg-white/[0.05] px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">{tool === 'brush' ? 'Brush' : 'Erase'}</span>
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#9A9892]">{brushSize}px</span>
            </div>
            <input type="range" min={2} max={120} value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="mt-1 min-h-[34px] w-full accent-[#EB631B]" />
            {tool === 'brush' && (
              <div className="mt-1.5 flex gap-2">
                {SWATCHES.map((c) => (
                  <button key={c} type="button" aria-label={`Brush ${c}`}
                    onClick={() => setBrushColor(c)}
                    className={`h-7 w-7 rounded-lg border ${brushColor === c ? 'border-[#EB631B] ring-1 ring-[#EB631B]' : 'border-white/10'}`}
                    style={{ backgroundColor: c }} />
                ))}
              </div>
            )}
            {tool === 'brush' && (
              <div className="mt-2 rounded-xl bg-white/[0.04] px-3 py-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold">.abr stamps</span>
                  <label className="cursor-pointer rounded-full bg-white/10 px-2.5 py-1 font-mono-tabular text-[9px] uppercase tracking-wider active:bg-white/20">
                    {abrBrushes ? 'Swap pack' : 'Load .abr'}
                    <input type="file" accept=".abr" className="hidden"
                      onChange={(e) => { const f = e.target.files && e.target.files[0]; if (f) void loadAbr(f); e.currentTarget.value = ''; }} />
                  </label>
                </div>
                {abrErr && <p className="mt-1 text-[10px] leading-snug text-[#F9C7DF]">{abrErr}</p>}
                {abrBrushes && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {abrBrushes.slice(0, 24).map((b, i) => (
                      <button key={i} type="button" aria-label={`Stamp ${b.name}`}
                        onClick={() => setAbrStamp(i)}
                        title={b.name}
                        className={`flex h-9 w-9 items-center justify-center rounded-lg border ${abrStamp === i ? 'border-[#EB631B] ring-1 ring-[#EB631B]' : 'border-white/10'}`}>
                        {abrThumbs[i] && <img src={abrThumbs[i]} alt="" className="max-h-7 max-w-7" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
        {tool === 'mask' && (
          <div className="rounded-2xl bg-white/[0.05] px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">Mask</span>
              <span className="font-mono-tabular text-[10px] uppercase tracking-wider text-[#9A9892]">{brushSize}px</span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-[#9A9892]">
              Paint where recolor and adjust should bite. Everything outside the pink stays untouched.
            </p>
            <input type="range" min={2} max={120} value={brushSize}
              onChange={(e) => setBrushSize(Number(e.target.value))}
              className="mt-1 min-h-[34px] w-full accent-[#EB631B]" />
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={() => setMaskOn((v) => !v)}
                className={`min-h-[36px] flex-1 rounded-full text-[12px] font-semibold ${maskActive ? 'bg-[#F378B4]/25 text-[#F9C7DF]' : 'bg-white/10 text-[#F4EFE6]'}`}>
                {maskActive ? 'Mask on' : 'Mask off'}
              </button>
              <button type="button" onClick={() => {
                const m = maskRef.current;
                const mctx = m ? m.getContext('2d') : null;
                if (m && mctx) mctx.clearRect(0, 0, m.width, m.height);
                setMaskHasPaint(false);
                applyRecolor();
                render();
              }}
                className="min-h-[36px] flex-1 rounded-full bg-white/10 text-[12px] font-semibold active:bg-white/20">
                Clear mask
              </button>
            </div>
          </div>
        )}
        {tool === 'adjust' && (
          <div className="rounded-2xl bg-white/[0.05] px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold">Adjust</span>
              <button type="button" onClick={() => setAdj({ b: 100, c: 100, s: 100 })}
                className="rounded-full bg-white/10 px-2.5 py-1 font-mono-tabular text-[9px] uppercase tracking-wider">reset</button>
            </div>
            {([['b', 'Brightness'], ['c', 'Contrast'], ['s', 'Saturation']] as const).map(([k, lbl]) => (
              <div key={k} className="mt-1.5 flex items-center gap-3">
                <span className="w-20 text-[11px] text-[#9A9892]">{lbl}</span>
                <input type="range" min={20} max={200} value={adj[k]}
                  onChange={(e) => setAdj({ ...adj, [k]: Number(e.target.value) })}
                  className="min-h-[34px] flex-1 accent-[#EB631B]" />
                <span className="w-10 font-mono-tabular text-[11px] text-[#9A9892]">{adj[k]}%</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* export row */}
      <div className="flex items-center gap-2.5 px-3 pb-3 pt-3" style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}>
        <button type="button" onClick={commit}
          className="flex min-h-[48px] flex-[1.3] items-center justify-center gap-1.5 rounded-full bg-[#EB631B] text-[15px] font-bold text-white active:brightness-95">
          <Check size={16} strokeWidth={2.25} /> Back on the board
        </button>
        <button type="button" onClick={toDrive}
          className="flex min-h-[48px] flex-1 items-center justify-center rounded-full bg-white/[0.06] text-[15px] font-semibold active:bg-white/10">
          PNG to Drive
        </button>
      </div>
    </div>
  );
}
