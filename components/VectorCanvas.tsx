/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WHEEL_ACCENTS } from '../services/wheelSettings';
import { Check, Plus, Scissors, X } from 'lucide-react';
import {
  Artboard,
  AtomInfo,
  CanvasViewport,
  GridMode,
  PathAnchor,
  SceneNode,
  SmartGuide,
  ToolId,
} from '../types';
import {
  anchorsToPathD,
  buildRegularPolygonAnchors,
  clamp,
  computeSnap,
  degToRad,
  fitCatmullRomAnchors,
  generateBlobAnchors,
  getPolygonSidesHandleLocal,
  insertAnchorAtSegment,
  nodeToAnchors,
  normalizeNodeFromAnchors,
  Point2D,
  snapAngle15,
  toggleAnchorCornerSmooth,
  uid,
} from '../services/vectorMath';
import { evaluateNodeAtTime } from '../services/motionEngine';
import { ensureGoogleFontLoaded, getFontCssStack } from '../services/googleFonts';

import { BenchoLayer } from './BenchoLayer';
import { LKLayer } from './LKLayer';
import { ensureCatalog, matchCatalogAnchors } from '../services/blockIcons';

/* Text layout: real wrapping for SVG text. SVG <text> never breaks lines, so a
   text node rendered as one long line no matter what its box said. Lines are
   measured on a canvas 2D context with the node's own font stack and wrapped to
   the box width; the cache clears when webfonts finish loading so ds-assets
   typefaces re-measure with their real metrics. */
let textMeasureCtx: CanvasRenderingContext2D | null = null;
const textLayoutCache = new Map<string, { lines: string[]; width: number }>();
export function layoutTextLines(
  text: string,
  fontCss: string,
  fontSize: number,
  maxWidth: number,
  weight?: number,
  letterSpacing?: string
): { lines: string[]; width: number } {
  const max = Math.max(24, Math.round(maxWidth));
  const key = `${text}\u0000${fontCss}\u0000${fontSize.toFixed(2)}\u0000${max}\u0000${weight || 700}\u0000${letterSpacing || ''}`;
  const hit = textLayoutCache.get(key);
  if (hit) return hit;
  if (!textMeasureCtx && typeof document !== 'undefined') {
    textMeasureCtx = document.createElement('canvas').getContext('2d');
  }
  if (textMeasureCtx) {
    try { textMeasureCtx.font = `${weight || 700} ${fontSize}px ${fontCss}`; } catch { /* keep prior font */ }
    try {
      /* canvas letterSpacing keeps measure in step with the SVG render; '0em' is
         the no-tracking case (lifted blocks carry the source block's spacing) */
      (textMeasureCtx as unknown as { letterSpacing?: string }).letterSpacing = letterSpacing || '0px';
    } catch { /* older engines: measure without tracking */ }
  }
  const measure = (s: string) =>
    textMeasureCtx ? textMeasureCtx.measureText(s).width : s.length * fontSize * 0.62;
  const lines: string[] = [];
  let width = 0;
  for (const rawLine of (text || 'Text').split('\n')) {
    const words = rawLine.split(' ');
    let cur = '';
    for (const w of words) {
      if (!cur) {
        if (measure(w) > max && w.length > 1) {
          let piece = '';
          for (const ch of w) {
            if (piece && measure(piece + ch) > max) {
              lines.push(piece);
              width = Math.max(width, measure(piece));
              piece = ch;
            } else piece += ch;
          }
          cur = piece;
        } else cur = w;
      } else {
        const cand = `${cur} ${w}`;
        if (measure(cand) <= max) cur = cand;
        else {
          lines.push(cur);
          width = Math.max(width, measure(cur));
          cur = w;
        }
      }
    }
    lines.push(cur);
    width = Math.max(width, measure(cur));
  }
  const out = { lines, width };
  if (textLayoutCache.size > 600) textLayoutCache.clear();
  textLayoutCache.set(key, out);
  return out;
}

interface VectorCanvasProps {
  nodes: SceneNode[];
  selectedIds: string[];
  artboard: Artboard;
  artboards: Artboard[];
  activeArtboardId: string;
  onOpenArtboardOptions: (id: string) => void;
  onAddArtboard: () => void;
  viewport: CanvasViewport;
  activeTool: ToolId;
  gridMode: GridMode;
  snapToGrid: boolean;
  snapToPixel: boolean;
  smartGuidesEnabled: boolean;
  currentTimeMs: number;
  isPlaying: boolean;
  activeColor: string;
  reducedMotion: boolean;
  theme: 'dark' | 'light';
  palette?: 'goo' | 'heat';
  onViewportChange: (vp: CanvasViewport) => void;
  onSelectIds: (ids: string[]) => void;
  onCommitNodes: (nodes: SceneNode[], historyLabel?: string, baselineNodes?: SceneNode[]) => void;
  onLiveUpdateNodes: (nodes: SceneNode[]) => void;
  onAtomInfo?: (id: string, atoms: AtomInfo[]) => void;
  onAtomPick?: (nodeId: string, atomId: string | null, atom: import('../services/blockAtoms').BlockAtom | null) => void;
  onNaturalSize?: (nodeId: string, natH: number) => void;
  onSourceEdit?: (nodeId: string, src: string) => void;
  iconPaths?: Record<string, string>;
  onToolReturnSelect: () => void;
  onSampleColor: (hex: string) => void;
  onAnnounce: (msg: string) => void;
  onZoomToSelection: () => void;
  onOpenEditSheet?: () => void;
  onSelectionScreenBox?: (box: { x: number; y: number; w: number; h: number } | null) => void;
  onSwapIcon?: (nodeId: string) => void;
  onSwapBlockIcon?: (nodeId: string, iconName: string) => void;
}

interface DraftShape {
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}

interface PenSession {
  anchors: PathAnchor[];
  rawPoints: Point2D[];
  isDraggingHandle: boolean;
  hoverStart: boolean;
}

interface ActivePointer {
  id: number;
  x: number;
  y: number;
}

/* stored per-image adjust state renders live as an SVG filter attribute */
function imageAdjustFilter(a?: { b: number; c: number; s: number }): string | undefined {
  if (!a) return undefined;
  if (a.b === 100 && a.c === 100 && a.s === 100) return undefined;
  return `brightness(${a.b}%) contrast(${a.c}%) saturate(${a.s}%)`;
}

export const VectorCanvas: React.FC<VectorCanvasProps> = ({
  nodes,
  selectedIds,
  artboard,
  artboards,
  activeArtboardId,
  onOpenArtboardOptions,
  onAddArtboard,
  viewport,
  activeTool,
  gridMode,
  snapToGrid,
  snapToPixel,
  smartGuidesEnabled,
  currentTimeMs,
  isPlaying,
  activeColor,
  reducedMotion,
  theme,
  palette = 'goo',
  onViewportChange,
  onSelectIds,
  onCommitNodes,
  onLiveUpdateNodes,
  onAtomInfo,
  onAtomPick,
  onNaturalSize,
  onSourceEdit,
  iconPaths,
  onToolReturnSelect,
  onSampleColor,
  onAnnounce,
  onZoomToSelection,
  onOpenEditSheet,
  onSelectionScreenBox,
  onSwapIcon,
  onSwapBlockIcon,
}) => {
  useEffect(() => {
    nodes.forEach((n) => {
      if (n.fontFamily) ensureGoogleFontLoaded(n.fontFamily);
    });
  }, [nodes]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 800,
    h: typeof window !== 'undefined' ? window.innerHeight : 600,
  }));
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setCanvasSize({ w: el.clientWidth, h: el.clientHeight });
      }
    };
    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateSize);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);
  const pointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const multiTouchStartRef = useRef<{
    dist: number;
    angle: number;
    midX: number;
    midY: number;
    vp: CanvasViewport;
  } | null>(null);

  const [draftShape, setDraftShape] = useState<DraftShape | null>(null);
  const [marquee, setMarquee] = useState<DraftShape | null>(null);
  const [guides, setGuides] = useState<SmartGuide[]>([]);
  const [snapBadge, setSnapBadge] = useState<string | null>(null);

  // Pen & Curvature Pen session state
  const [penSession, setPenSession] = useState<PenSession | null>(null);
  const penDragIdxRef = useRef<number | null>(null);

  // Direct select active anchor
  const [selectedAnchorIdx, setSelectedAnchorIdx] = useState<number | null>(null);
  const lastAnchorTapRef = useRef<{ idx: number; time: number }>({ idx: -1, time: 0 });

  // Inline text editor state (protected against mobile virtual keyboard resize)
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingTextVal, setEditingTextVal] = useState('');
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number; nodeId: string | null }>({
    time: 0,
    x: 0,
    y: 0,
    nodeId: null,
  });

  // Interaction mode refs
  const interactionRef = useRef<{
    mode:
      | 'none'
      | 'pan'
      | 'move'
      | 'resize'
      | 'rotate'
      | 'marquee'
      | 'draw'
      | 'pen'
      | 'anchor'
      | 'handle_in'
      | 'handle_out'
      | 'polygon_sides';
    startScreen: Point2D;
    startWorld: Point2D;
    startVp: CanvasViewport;
    initialNodes: SceneNode[];
    resizeCorner?: 'nw' | 'ne' | 'se' | 'sw';
    anchorNodeId?: string;
    anchorIdx?: number;
    polygonBaseSides?: number;
    moved: boolean;
    fromEmptySelect?: boolean;
  }>({
    mode: 'none',
    startScreen: { x: 0, y: 0 },
    startWorld: { x: 0, y: 0 },
    startVp: viewport,
    initialNodes: nodes,
    moved: false,
  });

  // Reset pen session if switching away from pen tools
  useEffect(() => {
    if (activeTool !== 'pen' && activeTool !== 'curvature_pen') {
      setPenSession(null);
    }
    if (activeTool !== 'direct_select') {
      setSelectedAnchorIdx(null);
    }
  }, [activeTool]);

  // Keep text editor caret safe across mobile virtual keyboard viewport resizes
  useEffect(() => {
    if (!editingTextId) return;
    const el = textAreaRef.current;
    if (el) {
      el.focus({ preventScroll: true });
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
    const handleViewportResize = () => {
      if (textAreaRef.current && document.activeElement !== textAreaRef.current) {
        textAreaRef.current.focus({ preventScroll: true });
      }
    };
    window.visualViewport?.addEventListener('resize', handleViewportResize);
    return () => window.visualViewport?.removeEventListener('resize', handleViewportResize);
  }, [editingTextId]);

  const commitInlineText = useCallback(() => {
    if (!editingTextId) return;
    const nextNodes = nodes.map((n) => {
      if (n.id !== editingTextId) return n;
      if (n.type === 'card') return { ...n, cardTitle: editingTextVal };
      return { ...n, text: editingTextVal };
    });
    onCommitNodes(nextNodes, 'Edited text');
    setEditingTextId(null);
    onAnnounce('Updated text');
  }, [editingTextId, editingTextVal, nodes, onCommitNodes, onAnnounce]);

  /* Re-measure when webfonts land so ds-assets typefaces re-wrap with real metrics */
  const [fontTick, setFontTick] = useState(0);
  useEffect(() => {
    const bump = () => { textLayoutCache.clear(); setFontTick((t) => t + 1); };
    document.fonts?.addEventListener?.('loadingdone', bump);
    return () => document.fonts?.removeEventListener?.('loadingdone', bump);
  }, []);

  /* Fit text frames to their measured content (grow-only): SVG text ignores the
     box, so a font swap used to leave glyphs spilling past the frame. Skipped
     while fingers are down so it never fights an active drag. */
  useEffect(() => {
    if (editingTextId || pointersRef.current.size > 0) return;
    const fixes: { id: string; width: number; height: number }[] = [];
    for (const n of nodes) {
      if (n.type !== 'text') continue;
      const fs = n.fontSize || 24;
      const laid = layoutTextLines(n.text || 'Text', getFontCssStack(n.fontFamily, 'sans'), fs, Math.max(24, n.width), n.fontWeight, (n as { letterSpacing?: string }).letterSpacing);
      const natW = Math.ceil(laid.width);
      const lineH = fs * (n.lineHeight || 1.15);
      const natH = Math.ceil(laid.lines.length * lineH + fs * 0.2);
      // A single-line label that wrapped mid-word hides its true width from
      // laid.width (the widest FRAGMENT fits by definition). Re-measure the
      // text unwrapped; when the frame only had room for one line, grow the
      // frame to the single line instead of leaving the mid-word break.
      let growW = 0;
      if (laid.lines.length > 1 && n.height < lineH * 2) {
        const unwrapped = layoutTextLines(n.text || 'Text', getFontCssStack(n.fontFamily, 'sans'), fs, 100000, n.fontWeight, (n as { letterSpacing?: string }).letterSpacing);
        if (Math.ceil(unwrapped.width) > n.width + 1) growW = Math.ceil(unwrapped.width);
      }
      const natHFinal = growW ? Math.ceil(lineH + fs * 0.2) : natH;
      if (growW || natW > n.width + 1 || natHFinal > n.height + 1) {
        fixes.push({ id: n.id, width: Math.max(n.width, growW || natW), height: Math.max(n.height, natHFinal) });
      }
    }
    if (!fixes.length) return;
    onCommitNodes(
      nodes.map((n) => {
        const f = fixes.find((x) => x.id === n.id);
        return f ? { ...n, width: f.width, height: f.height } : n;
      }),
      'Fit text box'
    );
  }, [nodes, editingTextId, onCommitNodes, fontTick]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): Point2D => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: clientX, y: clientY };
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      return {
        x: (clientX - rect.left - cx - viewport.panX) / viewport.zoom + artboard.x + artboard.width / 2,
        y: (clientY - rect.top - cy - viewport.panY) / viewport.zoom + artboard.y + artboard.height / 2,
      };
    },
    [viewport.panX, viewport.panY, viewport.zoom, artboard.x, artboard.y, artboard.width, artboard.height]
  );

  // Hit-testing in reverse layer order (top-most first)
  const hitTestNode = useCallback(
    (wp: Point2D): SceneNode | null => {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (!n.visible || n.locked) continue;
        // Transform wp into node's unrotated box
        const cx = n.x + n.width / 2;
        const cy = n.y + n.height / 2;
        const rad = -degToRad(n.rotation || 0);
        const dx = wp.x - cx;
        const dy = wp.y - cy;
        const lx = dx * Math.cos(rad) - dy * Math.sin(rad) + n.width / 2;
        const ly = dx * Math.sin(rad) + dy * Math.cos(rad) + n.height / 2;
        const pad = 6 / viewport.zoom;
        if (lx >= -pad && lx <= n.width + pad && ly >= -pad && ly <= n.height + pad) {
          return n;
        }
      }
      return null;
    },
    [nodes, viewport.zoom]
  );

  const commitPenPath = useCallback(
    (closed: boolean) => {
      if (!penSession || penSession.anchors.length < 2) {
        setPenSession(null);
        return;
      }
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const a of penSession.anchors) {
        minX = Math.min(minX, a.x, a.inX, a.outX);
        minY = Math.min(minY, a.y, a.inY, a.outY);
        maxX = Math.max(maxX, a.x, a.inX, a.outX);
        maxY = Math.max(maxY, a.y, a.inY, a.outY);
      }
      const w = Math.max(12, maxX - minX);
      const h = Math.max(12, maxY - minY);
      const localAnchors: PathAnchor[] = penSession.anchors.map((a) => ({
        ...a,
        x: a.x - minX,
        y: a.y - minY,
        inX: a.inX - minX,
        inY: a.inY - minY,
        outX: a.outX - minX,
        outY: a.outY - minY,
      }));

      const newNode: SceneNode = {
        id: uid('path'),
        name: closed ? 'Vector Path' : 'Open Stroke',
        type: 'path',
        x: minX,
        y: minY,
        width: w,
        height: h,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        fill: closed ? activeColor : 'transparent',
        stroke: closed ? '#13151A' : activeColor,
        strokeWidth: closed ? 0 : 3,
        opacity: 1,
        blendMode: 'normal',
        visible: true,
        locked: false,
        anchors: localAnchors,
        closed,
        effects: [],
        keyframes: {},
        staggerMs: 0,
      };

      const next = [...nodes, newNode];
      onCommitNodes(next, 'Created vector path');
      onSelectIds([newNode.id]);
      setPenSession(null);
      onToolReturnSelect();
      onAnnounce(`Committed ${closed ? 'closed' : 'open'} path · Switched to Select`);
    },
    [penSession, activeColor, nodes, onCommitNodes, onSelectIds, onToolReturnSelect, onAnnounce]
  );

  // Wheel zoom (desktop & trackpad)
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
        if (e.shiftKey) {
          onViewportChange({
            ...viewport,
            panX: viewport.panX - e.deltaY,
          });
        } else if (e.ctrlKey || !e.deltaX) {
          const factor = e.deltaY > 0 ? 0.92 : 1.08;
          const nextZoom = clamp(viewport.zoom * factor, 0.2, 5);
          onViewportChange({ ...viewport, zoom: nextZoom });
        } else {
          onViewportChange({
            ...viewport,
            panX: viewport.panX - e.deltaX,
            panY: viewport.panY - e.deltaY,
          });
        }
      }
    },
    [viewport, onViewportChange]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent) => {
      // Do not steal focus or place vector points if inline text editor or canvas HUD is tapped
      if (editingTextId) return;
      if ((e.target as HTMLElement)?.closest?.('[data-canvas-hud="true"]')) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      pointersRef.current.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY });

      // Two-finger pan + focal pinch zoom (rotation locked to 0)
      if (pointersRef.current.size === 2) {
        const pts = Array.from(pointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        if (interactionRef.current.mode === 'move' || interactionRef.current.mode === 'resize' || interactionRef.current.mode === 'rotate') {
          onLiveUpdateNodes(interactionRef.current.initialNodes);
        }
        multiTouchStartRef.current = { dist, angle: 0, midX, midY, vp: { ...viewport, rotation: 0 } };
        interactionRef.current.mode = 'none';
        setDraftShape(null);
        setMarquee(null);
        setGuides([]);
        setSnapBadge(null);
        return;
      }

      const wp = screenToWorld(e.clientX, e.clientY);

      // Eyedropper
      if (activeTool === 'eyedropper') {
        const hit = hitTestNode(wp);
        if (hit) {
          const sampled = typeof hit.fill === 'string' ? hit.fill : hit.fill.stops[0].color;
          onSampleColor(sampled);
          onAnnounce(`Sampled color ${sampled}`);
        } else {
          // Empty canvas: sample the board background itself
          const bg = artboard.background && artboard.background !== 'transparent'
            ? artboard.background
            : theme === 'dark' ? '#161616' : '#F7F7F8';
          onSampleColor(bg);
          onAnnounce(`Sampled background ${bg}`);
        }
        onToolReturnSelect();
        return;
      }

      // Hand pan
      if (activeTool === 'hand' || e.button === 1) {
        interactionRef.current = {
          mode: 'pan',
          startScreen: { x: e.clientX, y: e.clientY },
          startWorld: wp,
          startVp: { ...viewport },
          initialNodes: nodes,
          moved: false,
        };
        return;
      }

      // Pen / Curvature Pen
      if (activeTool === 'pen' || activeTool === 'curvature_pen') {
        const snapRes = computeSnap(
          { x: wp.x, y: wp.y, width: 0, height: 0 },
          nodes,
          artboard,
          activeTool,
          { snapToGrid, snapToPixel, smartGuides: smartGuidesEnabled }
        );
        const sx = snapRes.x;
        const sy = snapRes.y;
        setGuides(snapRes.guides);

        if (penSession && penSession.anchors.length >= 3) {
          const first = penSession.anchors[0];
          const distToStart = Math.hypot(sx - first.x, sy - first.y);
          if (distToStart < 14 / viewport.zoom) {
            commitPenPath(true);
            return;
          }
        }

        if (activeTool === 'curvature_pen') {
          const nextRaw = [...(penSession?.rawPoints || []), { x: sx, y: sy }];
          const smoothAnchors = fitCatmullRomAnchors(nextRaw, false);
          setPenSession({
            anchors: smoothAnchors,
            rawPoints: nextRaw,
            isDraggingHandle: false,
            hoverStart: false,
          });
          onAnnounce(`Added curve point ${nextRaw.length}`);
        } else {
          const newAnchor: PathAnchor = {
            id: uid('a'),
            x: sx,
            y: sy,
            inX: sx,
            inY: sy,
            outX: sx,
            outY: sy,
            mode: 'symmetric',
          };
          const nextAnchors = [...(penSession?.anchors || []), newAnchor];
          penDragIdxRef.current = nextAnchors.length - 1;
          setPenSession({
            anchors: nextAnchors,
            rawPoints: nextAnchors.map((a) => ({ x: a.x, y: a.y })),
            isDraggingHandle: true,
            hoverStart: false,
          });
          interactionRef.current = {
            mode: 'pen',
            startScreen: { x: e.clientX, y: e.clientY },
            startWorld: { x: sx, y: sy },
            startVp: { ...viewport },
            initialNodes: nodes,
            moved: false,
          };
          onAnnounce(`Anchor ${nextAnchors.length} placed`);
        }
        return;
      }

      // Shape / Text / Card / Blob creation by drag
      if (activeTool !== 'select' && activeTool !== 'direct_select') {
        const snapRes = computeSnap(
          { x: wp.x, y: wp.y, width: 0, height: 0 },
          nodes,
          artboard,
          activeTool,
          { snapToGrid, snapToPixel, smartGuides: smartGuidesEnabled }
        );
        setDraftShape({ startX: snapRes.x, startY: snapRes.y, currX: snapRes.x, currY: snapRes.y });
        interactionRef.current = {
          mode: 'draw',
          startScreen: { x: e.clientX, y: e.clientY },
          startWorld: { x: snapRes.x, y: snapRes.y },
          startVp: { ...viewport },
          initialNodes: nodes,
          moved: false,
        };
        return;
      }

      // Select / Direct Select
      const hit = hitTestNode(wp);
      const now = Date.now();
      const distFromLastTap = Math.hypot(e.clientX - lastTapRef.current.x, e.clientY - lastTapRef.current.y);
      const withinDoubleTapWindow = now - lastTapRef.current.time < 380 && distFromLastTap < 32;

      if (hit) {
        const isHitDoubleTap = withinDoubleTapWindow && lastTapRef.current.nodeId === hit.id;
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY, nodeId: hit.id };

        if (isHitDoubleTap) {
          if (hit.type === 'text') {
            onSelectIds([hit.id]);
            setEditingTextId(hit.id);
            setEditingTextVal(hit.text || '');
            return;
          } else if (hit.type === 'card' && onOpenEditSheet) {
            onSelectIds([hit.id]);
            onOpenEditSheet();
            return;
          } else {
            if (!selectedIds.includes(hit.id)) onSelectIds([hit.id]);
            onZoomToSelection();
            return;
          }
        }

        let nextSelected = selectedIds;
        if (e.shiftKey) {
          nextSelected = selectedIds.includes(hit.id)
            ? selectedIds.filter((id) => id !== hit.id)
            : [...selectedIds, hit.id];
          onSelectIds(nextSelected);
        } else if (!e.shiftKey) {
          /* A fetched block lands grouped: tapping one piece selects the whole group.
             Direct Select taps through the group to the single atom, for per-atom edit. */
          const gid = (hit as { groupId?: string }).groupId;
          const members = gid && activeTool !== 'direct_select'
            ? nodes.filter((n) => (n as { groupId?: string }).groupId === gid).map((n) => n.id)
            : [];
          const want = members.length > 1 ? members : [hit.id];
          const already = selectedIds.length === want.length && want.every((id) => selectedIds.includes(id));
          if (!already) {
            nextSelected = want;
            onSelectIds(nextSelected);
          }
        }

        // Convert primitive shape to anchors on direct_select if needed
        const isPathEditable = ['rect', 'ellipse', 'polygon', 'star', 'line', 'blob', 'path'].includes(hit.type);
        if (activeTool === 'direct_select' && isPathEditable && (!hit.anchors || hit.anchors.length === 0)) {
          const { anchors, closed } = nodeToAnchors(hit);
          const converted = nodes.map((n) => (n.id === hit.id ? { ...n, anchors, closed } : n));
          onCommitNodes(converted, 'Converted shape to vector anchors');
        }

        interactionRef.current = {
          mode: 'move',
          startScreen: { x: e.clientX, y: e.clientY },
          startWorld: wp,
          startVp: { ...viewport },
          initialNodes: nodes,
          moved: false,
        };
      } else if (withinDoubleTapWindow && lastTapRef.current.nodeId === null) {
        // One tap followed immediately by another tap/drag in the same spot enables selection box drag
        lastTapRef.current = { time: 0, x: e.clientX, y: e.clientY, nodeId: null };
        setMarquee({ startX: wp.x, startY: wp.y, currX: wp.x, currY: wp.y });
        setSnapBadge('Selection box');
        interactionRef.current = {
          mode: 'marquee',
          startScreen: { x: e.clientX, y: e.clientY },
          startWorld: wp,
          startVp: { ...viewport },
          initialNodes: nodes,
          moved: false,
        };
      } else {
        // Single-finger drag on empty space pans the view; tapping without dragging clears selection
        lastTapRef.current = { time: 0, x: e.clientX, y: e.clientY, nodeId: null };
        interactionRef.current = {
          mode: 'pan',
          startScreen: { x: e.clientX, y: e.clientY },
          startWorld: wp,
          startVp: { ...viewport },
          initialNodes: nodes,
          moved: false,
          fromEmptySelect: !e.shiftKey,
        };
      }
    },
    [
      editingTextId,
      viewport,
      screenToWorld,
      activeTool,
      hitTestNode,
      onSampleColor,
      onAnnounce,
      onToolReturnSelect,
      nodes,
      artboard,
      snapToGrid,
      snapToPixel,
      smartGuidesEnabled,
      penSession,
      commitPenPath,
      selectedIds,
      onSelectIds,
      onZoomToSelection,
      onCommitNodes,
      onLiveUpdateNodes,
    ]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (pointersRef.current.has(e.pointerId)) {
        pointersRef.current.set(e.pointerId, { id: e.pointerId, x: e.clientX, y: e.clientY });
      }

      // Two-finger Pan + Focal Pinch Zoom (no viewport twist rotation)
      if (pointersRef.current.size === 2 && multiTouchStartRef.current) {
        const pts = Array.from(pointersRef.current.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        const start = multiTouchStartRef.current;

        const scaleFactor = dist / Math.max(10, start.dist);
        const nextZoom = clamp(start.vp.zoom * scaleFactor, 0.25, 4);
        const rect = containerRef.current?.getBoundingClientRect();
        const cx = rect ? rect.left + rect.width / 2 : 0;
        const cy = rect ? rect.top + rect.height / 2 : 0;
        const ratio = nextZoom / start.vp.zoom;
        const offsetX = start.midX - cx - start.vp.panX;
        const offsetY = start.midY - cy - start.vp.panY;

        onViewportChange({
          panX: midX - cx - offsetX * ratio,
          panY: midY - cy - offsetY * ratio,
          zoom: nextZoom,
          rotation: 0,
        });
        return;
      }

      const st = interactionRef.current;
      if (st.mode === 'none') return;

      const wp = screenToWorld(e.clientX, e.clientY);
      const distScreen = Math.hypot(e.clientX - st.startScreen.x, e.clientY - st.startScreen.y);
      const threshold = st.mode === 'pan' || st.mode === 'marquee' ? 7 : 3;
      if (distScreen > threshold) st.moved = true;

      if (st.mode === 'pan') {
        if (st.moved) {
          onViewportChange({
            ...viewport,
            panX: st.startVp.panX + (e.clientX - st.startScreen.x),
            panY: st.startVp.panY + (e.clientY - st.startScreen.y),
          });
        }
        return;
      }

      if (st.mode === 'pen' && penDragIdxRef.current !== null && penSession) {
        const idx = penDragIdxRef.current;
        const updated = penSession.anchors.map((a, i) => {
          if (i !== idx) return a;
          const dx = wp.x - a.x;
          const dy = wp.y - a.y;
          return {
            ...a,
            outX: a.x + dx,
            outY: a.y + dy,
            inX: a.x - dx,
            inY: a.y - dy,
          };
        });
        setPenSession({ ...penSession, anchors: updated });
        return;
      }

      if (st.mode === 'draw' && draftShape) {
        const snapRes = computeSnap(
          { x: wp.x, y: wp.y, width: 0, height: 0 },
          nodes,
          artboard,
          activeTool,
          { snapToGrid, snapToPixel, smartGuides: smartGuidesEnabled }
        );
        setGuides(snapRes.guides);
        setSnapBadge(snapRes.snappedLabel);
        setDraftShape({ ...draftShape, currX: snapRes.x, currY: snapRes.y });
        return;
      }

      if (st.mode === 'marquee' && marquee) {
        setMarquee({ ...marquee, currX: wp.x, currY: wp.y });
        return;
      }

      if (st.mode === 'move' && selectedIds.length > 0 && st.moved) {
        const dx = wp.x - st.startWorld.x;
        const dy = wp.y - st.startWorld.y;

        const primaryInit = st.initialNodes.find((n) => n.id === selectedIds[0]);
        if (!primaryInit) return;
        const others = st.initialNodes.filter((n) => !selectedIds.includes(n.id));

        const snapRes = computeSnap(
          {
            x: primaryInit.x + dx,
            y: primaryInit.y + dy,
            width: primaryInit.width,
            height: primaryInit.height,
          },
          others,
          artboard,
          activeTool,
          { snapToGrid, snapToPixel, smartGuides: smartGuidesEnabled }
        );

        const finalDx = snapRes.x - primaryInit.x;
        const finalDy = snapRes.y - primaryInit.y;
        setGuides(snapRes.guides);
        setSnapBadge(snapRes.snappedLabel);

        const nextNodes = st.initialNodes.map((n) =>
          selectedIds.includes(n.id) ? { ...n, x: n.x + finalDx, y: n.y + finalDy } : n
        );
        onLiveUpdateNodes(nextNodes);
        return;
      }

      if (st.mode === 'resize' && selectedIds.length === 1 && st.resizeCorner) {
        const initNode = st.initialNodes.find((n) => n.id === selectedIds[0]);
        if (!initNode) return;
        const dx = wp.x - st.startWorld.x;
        const dy = wp.y - st.startWorld.y;
        let { x, y, width, height } = initNode;
        const c = st.resizeCorner;
        /* Corner-drag keeps proportions by default (the dominant axis drives the
           scale); hold Shift for a free one-axis stretch. */
        if (!e.shiftKey) {
          const sx = (initNode.width + (c.includes('e') ? dx : -dx)) / Math.max(1, initNode.width);
          const sy = (initNode.height + (c.includes('s') ? dy : -dy)) / Math.max(1, initNode.height);
          let s = Math.max(sx, sy);
          s = Math.max(s, 12 / initNode.width, 12 / initNode.height, 0.01);
          if (snapToGrid) {
            const sw = Math.max(8, Math.round((initNode.width * s) / 8) * 8);
            s = sw / Math.max(1, initNode.width);
          }
          width = initNode.width * s;
          height = initNode.height * s;
          if (c.includes('w')) x = initNode.x + (initNode.width - width);
          if (c.includes('n')) y = initNode.y + (initNode.height - height);
        } else {
          if (c.includes('e')) width = Math.max(12, initNode.width + dx);
          if (c.includes('s')) height = Math.max(12, initNode.height + dy);
          if (c.includes('w')) {
            const nw = Math.max(12, initNode.width - dx);
            x = initNode.x + (initNode.width - nw);
            width = nw;
          }
          if (c.includes('n')) {
            const nh = Math.max(12, initNode.height - dy);
            y = initNode.y + (initNode.height - nh);
            height = nh;
          }
          if (snapToGrid) {
            width = Math.max(8, Math.round(width / 8) * 8);
            height = Math.max(8, Math.round(height / 8) * 8);
          }
        }
        /* Text frames scale their type with the frame so glyphs track the box */
        const textFs = initNode.type === 'text'
          ? Math.min(512, Math.max(6, Math.round(
              (initNode.fontSize || 24) *
              ((c.includes('n') || c.includes('s'))
                ? height / Math.max(1, initNode.height)
                : width / Math.max(1, initNode.width))))
            )
          : undefined;
        const scaleRatioX = width / Math.max(1, initNode.width);
        const scaleRatioY = height / Math.max(1, initNode.height);
        const nextNodes = st.initialNodes.map((n) => {
          if (n.id !== initNode.id) return n;
          const scaledAnchors = n.anchors?.map((a) => ({
            ...a,
            x: a.x * scaleRatioX,
            y: a.y * scaleRatioY,
            inX: a.inX * scaleRatioX,
            inY: a.inY * scaleRatioY,
            outX: a.outX * scaleRatioX,
            outY: a.outY * scaleRatioY,
          }));
          return { ...n, x, y, width, height, anchors: scaledAnchors, ...(textFs !== undefined ? { fontSize: textFs } : {}) };
        });
        setSnapBadge(`${Math.round(width)} × ${Math.round(height)}pt`);
        onLiveUpdateNodes(nextNodes);
        return;
      }

      if (st.mode === 'rotate' && selectedIds.length === 1) {
        const initNode = st.initialNodes.find((n) => n.id === selectedIds[0]);
        if (!initNode) return;
        const cx = initNode.x + initNode.width / 2;
        const cy = initNode.y + initNode.height / 2;
        const rawAngle = (Math.atan2(wp.y - cy, wp.x - cx) * 180) / Math.PI + 90;
        const snapped = snapAngle15(rawAngle);
        setSnapBadge(`${snapped}°`);
        const nextNodes = st.initialNodes.map((n) =>
          n.id === initNode.id ? { ...n, rotation: snapped } : n
        );
        onLiveUpdateNodes(nextNodes);
        return;
      }

      if (st.mode === 'polygon_sides' && st.anchorNodeId) {
        const initNode = st.initialNodes.find((n) => n.id === st.anchorNodeId);
        if (!initNode) return;
        const baseSides = st.polygonBaseSides ?? (initNode.sides || 6);
        const deltaDrag = (wp.x - st.startWorld.x) - (wp.y - st.startWorld.y);
        const nextSides = clamp(Math.round(baseSides + deltaDrag / 14), 3, 24);
        const nextAnchors = buildRegularPolygonAnchors(initNode.width, initNode.height, nextSides);
        setSnapBadge(`${nextSides} sides`);
        const nextNodes = st.initialNodes.map((n) =>
          n.id === initNode.id
            ? { ...n, sides: nextSides, anchors: nextAnchors, anchorsModified: false }
            : n
        );
        onLiveUpdateNodes(nextNodes);
        return;
      }

      if (
        (st.mode === 'anchor' || st.mode === 'handle_in' || st.mode === 'handle_out') &&
        st.anchorNodeId &&
        st.anchorIdx !== undefined
      ) {
        const initNode = st.initialNodes.find((n) => n.id === st.anchorNodeId);
        if (!initNode || !initNode.anchors) return;
        const cx = initNode.x + initNode.width / 2;
        const cy = initNode.y + initNode.height / 2;
        const rad = -degToRad(initNode.rotation || 0);
        const dxW = wp.x - cx;
        const dyW = wp.y - cy;
        const lx = dxW * Math.cos(rad) - dyW * Math.sin(rad) + initNode.width / 2;
        const ly = dxW * Math.sin(rad) + dyW * Math.cos(rad) + initNode.height / 2;

        const nextAnchors = initNode.anchors.map((a, idx) => {
          if (idx !== st.anchorIdx) return a;
          if (st.mode === 'anchor') {
            const dx = lx - a.x;
            const dy = ly - a.y;
            return {
              ...a,
              x: lx,
              y: ly,
              inX: a.inX + dx,
              inY: a.inY + dy,
              outX: a.outX + dx,
              outY: a.outY + dy,
            };
          }
          if (st.mode === 'handle_in') {
            const dx = lx - a.x;
            const dy = ly - a.y;
            return {
              ...a,
              inX: lx,
              inY: ly,
              outX: a.mode === 'symmetric' ? a.x - dx : a.outX,
              outY: a.mode === 'symmetric' ? a.y - dy : a.outY,
            };
          }
          const dx = lx - a.x;
          const dy = ly - a.y;
          return {
            ...a,
            outX: lx,
            outY: ly,
            inX: a.mode === 'symmetric' ? a.x - dx : a.inX,
            inY: a.mode === 'symmetric' ? a.y - dy : a.inY,
          };
        });

        const nextNodes = st.initialNodes.map((n) =>
          n.id === initNode.id ? { ...n, anchors: nextAnchors, anchorsModified: true } : n
        );
        onLiveUpdateNodes(nextNodes);
      }
    },
    [
      viewport,
      onViewportChange,
      screenToWorld,
      penSession,
      draftShape,
      nodes,
      artboard,
      activeTool,
      snapToGrid,
      snapToPixel,
      smartGuidesEnabled,
      marquee,
      selectedIds,
      onLiveUpdateNodes,
    ]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent) => {
      pointersRef.current.delete(e.pointerId);
      if (pointersRef.current.size < 2) {
        multiTouchStartRef.current = null;
      }

      const st = interactionRef.current;
      const mode = st.mode;
      interactionRef.current.mode = 'none';
      penDragIdxRef.current = null;
      setGuides([]);
      setSnapBadge(null);

      if (mode === 'draw' && draftShape) {
        const minX = Math.min(draftShape.startX, draftShape.currX);
        const minY = Math.min(draftShape.startY, draftShape.currY);
        let w = Math.abs(draftShape.currX - draftShape.startX);
        let h = Math.abs(draftShape.currY - draftShape.startY);
        // Tap-create fallback for mobile ergonomics
        if (w < 12 && h < 12) {
          w = activeTool === 'card' ? 220 : activeTool === 'text' ? 180 : 96;
          h = activeTool === 'card' ? 112 : activeTool === 'text' ? 44 : activeTool === 'line' ? 4 : 96;
        }
        const x = draftShape.currX < draftShape.startX && w === 96 ? draftShape.startX - w / 2 : minX;
        const y = draftShape.currY < draftShape.startY && h === 96 ? draftShape.startY - h / 2 : minY;

        const rawNode: SceneNode = {
          id: uid(activeTool),
          name: activeTool.charAt(0).toUpperCase() + activeTool.slice(1),
          type:
            activeTool === 'ellipse'
              ? 'ellipse'
              : activeTool === 'line'
              ? 'line'
              : activeTool === 'polygon'
              ? 'polygon'
              : activeTool === 'star'
              ? 'star'
              : activeTool === 'text'
              ? 'text'
              : activeTool === 'card'
              ? 'card'
              : activeTool === 'blob'
              ? 'blob'
              : 'rect',
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(w),
          height: Math.round(h),
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          fill: activeTool === 'card' ? '#FFFFFF' : activeTool === 'line' ? 'transparent' : activeColor,
          stroke: activeTool === 'line' ? activeColor : activeTool === 'card' ? '#CBD5E1' : 'transparent',
          strokeWidth: activeTool === 'line' ? 3 : activeTool === 'card' ? 1.5 : 0,
          opacity: 1,
          blendMode: 'normal',
          visible: true,
          locked: false,
          cornerRadius: activeTool === 'card' ? 14 : activeTool === 'rect' ? 8 : 0,
          sides: 6,
          pointsCount: 5,
          innerRadius: 0.45,
          closed: activeTool !== 'line',
          text: activeTool === 'text' ? 'Double-tap to edit' : undefined,
          fontSize: 22,
          fontWeight: 600,
          cardTitle: activeTool === 'card' ? 'Vector Card' : undefined,
          cardSubtitle: activeTool === 'card' ? 'Double-tap title to edit' : undefined,
          effects: activeTool === 'blob' ? ['metaball-goo'] : [],
          keyframes: {},
          staggerMs: 0,
        };

        // Every geometric shape stores real path anchors underneath right at creation
        const isPathPrimitive =
          rawNode.type === 'rect' ||
          rawNode.type === 'ellipse' ||
          rawNode.type === 'polygon' ||
          rawNode.type === 'star' ||
          rawNode.type === 'line' ||
          rawNode.type === 'blob';
        const baseNode: SceneNode = isPathPrimitive
          ? { ...rawNode, anchors: nodeToAnchors(rawNode).anchors }
          : rawNode;

        const next = [...nodes, baseNode];
        onCommitNodes(next, `Created ${baseNode.name}`);
        onSelectIds([baseNode.id]);
        setDraftShape(null);
        onToolReturnSelect();
        onAnnounce(`Created ${baseNode.name} · Switched to Select`);
        return;
      }

      if (mode === 'pan') {
        if (!st.moved && st.fromEmptySelect) {
          onSelectIds([]);
          lastTapRef.current = {
            time: Date.now(),
            x: st.startScreen.x,
            y: st.startScreen.y,
            nodeId: null,
          };
        }
        return;
      }

      if (mode === 'marquee' && marquee) {
        if (!st.moved) {
          setMarquee(null);
          onZoomToSelection();
          return;
        }
        const minX = Math.min(marquee.startX, marquee.currX);
        const maxX = Math.max(marquee.startX, marquee.currX);
        const minY = Math.min(marquee.startY, marquee.currY);
        const maxY = Math.max(marquee.startY, marquee.currY);
        const hits = nodes
          .filter(
            (n) =>
              n.visible &&
              !n.locked &&
              n.x + n.width >= minX &&
              n.x <= maxX &&
              n.y + n.height >= minY &&
              n.y <= maxY
          )
          .map((n) => n.id);
        onSelectIds(hits);
        setMarquee(null);
        if (hits.length > 0) onAnnounce(`Selected ${hits.length} objects`);
        return;
      }

      if (mode === 'polygon_sides' && st.moved) {
        onCommitNodes(nodes, 'Updated polygon sides', st.initialNodes);
        return;
      }

      if ((mode === 'anchor' || mode === 'handle_in' || mode === 'handle_out') && st.moved && st.anchorNodeId) {
        const normalized = nodes.map((n) =>
          n.id === st.anchorNodeId ? normalizeNodeFromAnchors(n) : n
        );
        onCommitNodes(normalized, 'Edited path vertices', st.initialNodes);
        return;
      }

      if ((mode === 'move' || mode === 'resize' || mode === 'rotate') && st.moved) {
        onCommitNodes(nodes, `Updated ${mode}`, st.initialNodes);
      }
    },
    [
      draftShape,
      marquee,
      activeTool,
      activeColor,
      nodes,
      onCommitNodes,
      onSelectIds,
      onToolReturnSelect,
      onAnnounce,
      onZoomToSelection,
    ]
  );

  // Selected bounding box & direct-select anchors
  const selectedNodes = useMemo(
    () => nodes.filter((n) => selectedIds.includes(n.id)),
    [nodes, selectedIds]
  );

  /* Icon-swap: a lone selected path node that is a catalog icon gets the swap chip. */
  const [, bumpIconCatalog] = useState(0);
  useEffect(() => {
    let on = true;
    ensureCatalog().then(() => { if (on) bumpIconCatalog((t) => t + 1); });
    return () => { on = false; };
  }, []);
  const iconGeomOf = useCallback((n: SceneNode) => {
    const withIcon = n as { iconId?: string };
    if (n.type !== 'path') return null;
    if (withIcon.iconId) return matchCatalogAnchors(n.anchors) ?? null;
    return matchCatalogAnchors(n.anchors);
  }, []);

  const selAccent = palette === 'heat' ? '#FB4F8F' : '#C98FE0';
  const selectionBox = useMemo(() => {
    if (selectedNodes.length === 0) return null;
    if (selectedNodes.length === 1) {
      const n = selectedNodes[0];
      return { x: n.x, y: n.y, width: n.width, height: n.height, rotation: n.rotation };
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of selectedNodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY, rotation: 0 };
  }, [selectedNodes]);

  // Screen-space AABB of the selection, for UI anchored to the item (edit bubble).
  const selScreenBox = useMemo(() => {
    if (!selectionBox) return null;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const zoom = viewport.zoom;
    const toX = (wx: number) =>
      rect.left + rect.width / 2 + viewport.panX + (wx - (artboard.x + artboard.width / 2)) * zoom;
    const toY = (wy: number) =>
      rect.top + rect.height / 2 + viewport.panY + (wy - (artboard.y + artboard.height / 2)) * zoom;
    const { x, y, width, height, rotation } = selectionBox;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const rad = ((rotation || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [wx, wy] of [[x, y], [x + width, y], [x, y + height], [x + width, y + height]] as const) {
      const dx = wx - cx;
      const dy = wy - cy;
      const sx = toX(cx + dx * cos - dy * sin);
      const sy = toY(cy + dx * sin + dy * cos);
      if (sx < minX) minX = sx;
      if (sy < minY) minY = sy;
      if (sx > maxX) maxX = sx;
      if (sy > maxY) maxY = sy;
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }, [selectionBox, viewport.panX, viewport.panY, viewport.zoom, canvasSize.w, canvasSize.h, artboard.x, artboard.y, artboard.width, artboard.height, selectedNodes]);

  useEffect(() => {
    onSelectionScreenBox?.(selScreenBox);
  }, [selScreenBox, onSelectionScreenBox]);

  // Dotted grid fade on zoom out
  const dotGridOpacity = clamp((viewport.zoom - 0.35) * 0.75, 0, 0.3);
  const editingNode = nodes.find((n) => n.id === editingTextId);

  const SELECTION_CHROME = (<>
{/* Selection Bounding Box + Touch Resize/Rotate Handles */}
          {selectionBox && activeTool === 'select' && !isPlaying && (
            <g
              transform={`translate(${selectionBox.x + selectionBox.width / 2}, ${
                selectionBox.y + selectionBox.height / 2
              }) rotate(${selectionBox.rotation}) translate(${-selectionBox.width / 2}, ${
                -selectionBox.height / 2
              })`}
            >
                            {(() => {
                const w = selectionBox.width, h = selectionBox.height;
                const arm = Math.min(24, Math.max(6, Math.min(w, h) * 0.22)) / viewport.zoom;
                const off = Math.min(6, Math.max(2, Math.min(w, h) * 0.1)) / viewport.zoom;
                const b = (x: number, y: number, sx: number, sy: number) =>
                  `M ${x + sx * arm} ${y} L ${x} ${y} L ${x} ${y + sy * arm}`;
                const dPath = `${b(-off, -off, 1, 1)} ${b(w + off, -off, -1, 1)} ${b(w + off, h + off, -1, -1)} ${b(-off, h + off, 1, -1)}`;
                return (
                  <>
                    <path d={dPath} fill="none" stroke={selAccent} strokeWidth={4 / viewport.zoom} opacity={0.3} pointerEvents="none" />
                    <path d={dPath} fill="none" stroke={selAccent} strokeWidth={1.5 / viewport.zoom} pointerEvents="none" />
                  </>
                );
              })()}
              {/* Icon swap chip: a lone selected icon path */}
              {selectedNodes.length === 1 && onSwapIcon && (() => {
                const g0 = iconGeomOf(selectedNodes[0]);
                if (!g0) return null;
                const z = viewport.zoom;
                return (
                  <g
                    transform={`translate(${selectionBox.width / 2}, ${selectionBox.height + 34 / z})`}
                    style={{ cursor: 'pointer', pointerEvents: 'auto' } as React.CSSProperties}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => { e.stopPropagation(); onSwapIcon(selectedNodes[0].id); }}
                  >
                    <rect x={-56 / z} y={-15 / z} width={112 / z} height={30 / z} rx={15 / z} fill="rgba(22,22,28,0.94)" stroke="#a78bfa" strokeOpacity={0.8} strokeWidth={1 / z} />
                    <g stroke="#a78bfa" strokeWidth={1.4 / z} fill="none" strokeLinecap="round" strokeLinejoin="round">
                      <path d={`M ${-45 / z} ${-4 / z} H ${-37 / z} M ${-39 / z} ${-6.4 / z} L ${-37 / z} ${-4 / z} L ${-39 / z} ${-1.6 / z}`} />
                      <path d={`M ${-45 / z} ${4 / z} H ${-37 / z} M ${-43 / z} ${1.6 / z} L ${-45 / z} ${4 / z} L ${-43 / z} ${6.4 / z}`} />
                    </g>
                    <text x={-33 / z} y={4.5 / z} fontSize={12 / z} fontWeight="bold" fill="#ffffff" style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}>swap icon</text>
                  </g>
                );
              })()}

              {/* Fine crosshair at the selection center */}
              <g pointerEvents="none" opacity={0.9}>
                <line x1={selectionBox.width / 2 - 9 / viewport.zoom} y1={selectionBox.height / 2} x2={selectionBox.width / 2 + 9 / viewport.zoom} y2={selectionBox.height / 2} stroke={selAccent} strokeWidth={1.2 / viewport.zoom} />
                <line x1={selectionBox.width / 2} y1={selectionBox.height / 2 - 9 / viewport.zoom} x2={selectionBox.width / 2} y2={selectionBox.height / 2 + 9 / viewport.zoom} stroke={selAccent} strokeWidth={1.2 / viewport.zoom} />
                <circle cx={selectionBox.width / 2} cy={selectionBox.height / 2} r={2 / viewport.zoom} fill={selAccent} />
              </g>

              {/* Single-selection Rotation Stem & Handle */}
              {selectedNodes.length === 1 && (
                <g>
                  <line x1={selectionBox.width / 2} y1={0} x2={selectionBox.width / 2} y2={-24 / viewport.zoom} stroke={selAccent} strokeOpacity={0.75} strokeWidth={1.2 / viewport.zoom} />
                  <circle
                    cx={selectionBox.width / 2}
                    cy={-24 / viewport.zoom}
                    r={22 / viewport.zoom}
                    fill="transparent" pointerEvents="auto"
                    className="cursor-grab"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic ids */ }
                      const wp = screenToWorld(e.clientX, e.clientY);
                      interactionRef.current = {
                        mode: 'rotate',
                        startScreen: { x: e.clientX, y: e.clientY },
                        startWorld: wp,
                        startVp: { ...viewport },
                        initialNodes: nodes,
                        moved: false,
                      };
                    }}
                  />
                  <circle cx={selectionBox.width / 2} cy={-24 / viewport.zoom} r={3.5 / viewport.zoom} fill={selAccent} pointerEvents="none" />
                </g>
              )}

              {/* 4 Corner Resize Handles with 44px touch hitboxes */}
              {selectedNodes.length === 1 &&
                (['nw', 'ne', 'se', 'sw'] as const).map((corner) => {
                  const hx = corner.includes('e') ? selectionBox.width : 0;
                  const hy = corner.includes('s') ? selectionBox.height : 0;
                  return (
                    <g key={corner}>
                      <circle
                        cx={hx}
                        cy={hy}
                        r={22 / viewport.zoom}
                        fill="transparent" pointerEvents="auto"
                        className="cursor-nwse-resize"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* synthetic ids */ }
                          const wp = screenToWorld(e.clientX, e.clientY);
                          interactionRef.current = {
                            mode: 'resize',
                            startScreen: { x: e.clientX, y: e.clientY },
                            startWorld: wp,
                            startVp: { ...viewport },
                            initialNodes: nodes,
                            resizeCorner: corner,
                            moved: false,
                          };
                        }}
                      />
                      </g>
                  );
                })}

              {/* Figma-Style On-Canvas Polygon Sides Handle (Scrub 3 to 24 sides) */}
              {selectedNodes.length === 1 &&
                selectedNodes[0].type === 'polygon' &&
                !selectedNodes[0].anchorsModified &&
                (() => {
                  const polyNode = selectedNodes[0];
                  const hp = getPolygonSidesHandleLocal(polyNode);
                  return (
                    <g>
                      <circle
                        cx={hp.x}
                        cy={hp.y}
                        r={22 / viewport.zoom}
                        fill="transparent" pointerEvents="auto"
                        className="cursor-ew-resize"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const wp = screenToWorld(e.clientX, e.clientY);
                          interactionRef.current = {
                            mode: 'polygon_sides',
                            startScreen: { x: e.clientX, y: e.clientY },
                            startWorld: wp,
                            startVp: { ...viewport },
                            initialNodes: nodes,
                            anchorNodeId: polyNode.id,
                            polygonBaseSides: polyNode.sides || 6,
                            moved: false,
                          };
                          setSnapBadge(`${polyNode.sides || 6} sides`);
                        }}
                      />
                      <circle
                        cx={hp.x}
                        cy={hp.y}
                        r={6.5 / viewport.zoom}
                        fill="#FF4D1A"
                        stroke="#FFFFFF"
                        strokeWidth={2 / viewport.zoom}
                        pointerEvents="none"
                      />
                    </g>
                  );
                })()}
            </g>
          )}
  </>);  const BEZIER_CHROME = (<>
{/* Direct Select Anchor & Bezier Handle Editor (runs through one unified path system) */}
          {activeTool === 'direct_select' &&
            selectedNodes.length === 1 &&
            ['rect', 'ellipse', 'polygon', 'star', 'line', 'blob', 'path'].includes(selectedNodes[0].type) &&
            (() => {
              const target = selectedNodes[0];
              const anchors = target.anchors && target.anchors.length > 0 ? target.anchors : nodeToAnchors(target).anchors;
              const cx = target.width / 2;
              const cy = target.height / 2;
              const sidesHandle = target.type === 'polygon' && !target.anchorsModified ? getPolygonSidesHandleLocal(target) : null;
              return (
                <g
                  transform={`translate(${target.x + cx}, ${target.y + cy}) rotate(${target.rotation || 0}) translate(${-cx}, ${-cy})`}
                >
                  {anchors.map((a, idx) => (
                    <g key={a.id}>
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={a.inX}
                        y2={a.inY}
                        stroke="#FF4D1A"
                        strokeWidth={1.2 / viewport.zoom}
                      />
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={a.outX}
                        y2={a.outY}
                        stroke="#FF4D1A"
                        strokeWidth={1.2 / viewport.zoom}
                      />
                      {/* In Handle */}
                      <circle
                        cx={a.inX}
                        cy={a.inY}
                        r={18 / viewport.zoom}
                        fill="transparent" pointerEvents="auto"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedAnchorIdx(idx);
                          interactionRef.current = {
                            mode: 'handle_in',
                            startScreen: { x: e.clientX, y: e.clientY },
                            startWorld: screenToWorld(e.clientX, e.clientY),
                            startVp: { ...viewport },
                            initialNodes: nodes.map((n) => (n.id === target.id && !n.anchors ? { ...n, anchors } : n)),
                            anchorNodeId: target.id,
                            anchorIdx: idx,
                            moved: false,
                          };
                        }}
                      />
                      <circle
                        cx={a.inX}
                        cy={a.inY}
                        r={3.5 / viewport.zoom}
                        fill="#FF4D1A"
                        pointerEvents="none"
                      />
                      {/* Out Handle */}
                      <circle
                        cx={a.outX}
                        cy={a.outY}
                        r={18 / viewport.zoom}
                        fill="transparent" pointerEvents="auto"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedAnchorIdx(idx);
                          interactionRef.current = {
                            mode: 'handle_out',
                            startScreen: { x: e.clientX, y: e.clientY },
                            startWorld: screenToWorld(e.clientX, e.clientY),
                            startVp: { ...viewport },
                            initialNodes: nodes.map((n) => (n.id === target.id && !n.anchors ? { ...n, anchors } : n)),
                            anchorNodeId: target.id,
                            anchorIdx: idx,
                            moved: false,
                          };
                        }}
                      />
                      <circle
                        cx={a.outX}
                        cy={a.outY}
                        r={3.5 / viewport.zoom}
                        fill="#FF4D1A"
                        pointerEvents="none"
                      />
                      {/* Anchor Point (drag to pull vertex, double-tap to toggle Corner <-> Smooth) */}
                      <circle
                        cx={a.x}
                        cy={a.y}
                        r={20 / viewport.zoom}
                        fill="transparent" pointerEvents="auto"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const nowTap = Date.now();
                          if (
                            lastAnchorTapRef.current.idx === idx &&
                            nowTap - lastAnchorTapRef.current.time < 340
                          ) {
                            lastAnchorTapRef.current = { idx: -1, time: 0 };
                            const toggled = toggleAnchorCornerSmooth(anchors, idx, target.closed !== false);
                            onCommitNodes(
                              nodes.map((n) =>
                                n.id === target.id ? { ...n, anchors: toggled, anchorsModified: true } : n
                              ),
                              'Toggled corner / smooth anchor'
                            );
                            return;
                          }
                          lastAnchorTapRef.current = { idx, time: nowTap };
                          setSelectedAnchorIdx(idx);
                          interactionRef.current = {
                            mode: 'anchor',
                            startScreen: { x: e.clientX, y: e.clientY },
                            startWorld: screenToWorld(e.clientX, e.clientY),
                            startVp: { ...viewport },
                            initialNodes: nodes.map((n) => (n.id === target.id && !n.anchors ? { ...n, anchors } : n)),
                            anchorNodeId: target.id,
                            anchorIdx: idx,
                            moved: false,
                          };
                        }}
                      />
                      <rect
                        x={a.x - 4.5 / viewport.zoom}
                        y={a.y - 4.5 / viewport.zoom}
                        width={9 / viewport.zoom}
                        height={9 / viewport.zoom}
                        fill={selectedAnchorIdx === idx ? '#2563EB' : '#FFFFFF'}
                        stroke="#2563EB"
                        strokeWidth={1.8 / viewport.zoom}
                        pointerEvents="none"
                      />
                    </g>
                  ))}

                  {/* Polygon Sides Handle also works in Direct Select before vertex edits */}
                  {sidesHandle && (
                    <g>
                      <circle
                        cx={sidesHandle.x}
                        cy={sidesHandle.y}
                        r={22 / viewport.zoom}
                        fill="transparent" pointerEvents="auto"
                        className="cursor-ew-resize"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const wp = screenToWorld(e.clientX, e.clientY);
                          interactionRef.current = {
                            mode: 'polygon_sides',
                            startScreen: { x: e.clientX, y: e.clientY },
                            startWorld: wp,
                            startVp: { ...viewport },
                            initialNodes: nodes,
                            anchorNodeId: target.id,
                            polygonBaseSides: target.sides || 6,
                            moved: false,
                          };
                          setSnapBadge(`${target.sides || 6} sides`);
                        }}
                      />
                      <circle
                        cx={sidesHandle.x}
                        cy={sidesHandle.y}
                        r={6.5 / viewport.zoom}
                        fill="#FF4D1A"
                        stroke="#FFFFFF"
                        strokeWidth={2 / viewport.zoom}
                        pointerEvents="none"
                      />
                    </g>
                  )}
                </g>
              );
            })()}
  </>);  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden touch-none select-none bg-[#F7F7F8] dark:bg-[#161616] transition-colors"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      role="application"
      aria-label="Vector and motion design canvas"
    >
      {/* Main Infinite SVG Viewport */}
      <svg id="board-svg" className="w-full h-full block">
        <defs>
          {/* 8pt Dotted Grid */}
          <pattern id="grid-dots" width="8" height="8" patternUnits="userSpaceOnUse">
            <circle
              cx="1"
              cy="1"
              r={clamp(0.75 / Math.sqrt(viewport.zoom), 0.45, 1.2)}
              fill={theme === 'dark' ? 'rgba(244,239,230,0.5)' : '#13151A'}
            />
          </pattern>

          {/* 8pt / 32pt Line Grid */}
          <pattern id="grid-lines" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke={theme === 'dark' ? 'rgba(244,239,230,0.13)' : 'rgba(128,128,140,0.16)'} strokeWidth="0.75" />
            <path d="M 8 0 V 32 M 16 0 V 32 M 24 0 V 32 M 0 8 H 32 M 0 16 H 32 M 0 24 H 32" fill="none" stroke={theme === 'dark' ? 'rgba(244,239,230,0.06)' : 'rgba(128,128,140,0.06)'} strokeWidth="0.5" />
          </pattern>

          {/* Isometric Grid */}
          <pattern id="grid-iso" width="27.71" height="16" patternUnits="userSpaceOnUse">
            <path
              d="M 0 8 L 13.856 0 L 27.712 8 L 13.856 16 Z"
              fill="none"
              stroke={theme === 'dark' ? 'rgba(244,239,230,0.13)' : 'rgba(128,128,140,0.16)'}
              strokeWidth="0.7"
            />
          </pattern>

          {/* Metaball Goo SVG Filter — softer wide alpha ramp & earlier lava-lamp merge */}
          <filter id="scene-metaball-goo" x="-45%" y="-45%" width="190%" height="190%">
            <feGaussianBlur in="SourceGraphic" stdDeviation={reducedMotion ? 0 : 14} result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 10 -2.4"
              result="goo"
            />
            <feComponentTransfer in="goo" result="gooSoft">
              <feFuncA type="table" tableValues="0 0.94" />
            </feComponentTransfer>
          </filter>

          {/* Thermal Heat-Word SVG Filter — true FLIR thermal camera colormap LUT */}
          <filter id="scene-thermal-heat" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur in="SourceAlpha" stdDeviation={reducedMotion ? 3 : 8} result="alphaBlur" />
            <feComponentTransfer in="alphaBlur" result="thermalBody">
              <feFuncR type="table" tableValues="0.08 0.16 0.98 1.0 0.88 1.0 1.0" />
              <feFuncG type="table" tableValues="0.20 0.45 0.86 0.42 0.08 0.25 0.96" />
              <feFuncB type="table" tableValues="0.72 0.98 0.22 0.02 0.02 0.04 0.86" />
              <feFuncA type="table" tableValues="0 0.35 0.82 0.96 1 1 1" />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode in="thermalBody" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Per-node Linear Gradients */}
          {nodes.map((n) => {
            if (typeof n.fill === 'string') return null;
            const angleRad = degToRad(n.fill.angle);
            const x1 = 50 - Math.cos(angleRad) * 50;
            const y1 = 50 - Math.sin(angleRad) * 50;
            const x2 = 50 + Math.cos(angleRad) * 50;
            const y2 = 50 + Math.sin(angleRad) * 50;
            return (
              <linearGradient
                key={`grad-${n.id}`}
                id={`grad-${n.id}`}
                x1={`${x1}%`}
                y1={`${y1}%`}
                x2={`${x2}%`}
                y2={`${y2}%`}
              >
                <stop offset={`${n.fill.stops[0].offset * 100}%`} stopColor={n.fill.stops[0].color} />
                <stop offset={`${n.fill.stops[1].offset * 100}%`} stopColor={n.fill.stops[1].color} />
              </linearGradient>
            );
          })}
          {/* Findings: goo reads as a soft multi-stop gradient cloud */}
          {nodes.map((n) => {
            if (!n.effects || !n.effects.includes('metaball-goo')) return null;
            return (
              <radialGradient key={`goo-grad-${n.id}`} id={`goo-grad-${n.id}`} cx="50%" cy="42%" r="72%">
                <stop offset="0%" stopColor="#FFC4C8" />
                <stop offset="38%" stopColor="#F6B3D4" />
                <stop offset="68%" stopColor="#D9A6E6" />
                <stop offset="100%" stopColor="#C98FE0" />
              </radialGradient>
            );
          })}
        </defs>

        {/* Camera Transform Group */}
        <g
          id="camera-g"
          transform={`translate(${canvasSize.w / 2 + viewport.panX}, ${
            canvasSize.h / 2 + viewport.panY
          }) scale(${viewport.zoom}) translate(${-(artboard.x + artboard.width / 2)}, ${-(artboard.y + artboard.height / 2)})`}
        >
          {/* Infinite Dotted / Line / Iso Field */}
          {gridMode !== 'none' && (
            <rect
              id="board-grid"
              x={-4000}
              y={-4000}
              width={8000}
              height={8000}
              fill={
                gridMode === 'dots'
                  ? 'url(#grid-dots)'
                  : gridMode === 'lines'
                  ? 'url(#grid-lines)'
                  : 'url(#grid-iso)'
              }
              opacity={gridMode === 'dots' ? dotGridOpacity : 0.85}
              pointerEvents="none"
            />
          )}

          {/* Artboard Frames (multi-artboard: one per artboard, active brightest) */}
          {artboards.map((ab) => (
            <rect
              key={ab.id}
              id={ab.id === activeArtboardId ? 'artboard-frame' : undefined}
              data-ab={ab.id}
              x={ab.x}
              y={ab.y}
              width={ab.width}
              height={ab.height}
              rx={ab.radius ?? 16}
              fill={ab.background === 'transparent' ? 'none' : ab.background}
              stroke={
                theme === 'dark'
                  ? (ab.background === 'transparent' ? 'rgba(244,239,230,0.10)' : 'rgba(244,239,230,0.14)')
                  : (ab.background === 'transparent' ? 'rgba(19,21,26,0.08)' : 'rgba(19,21,26,0.12)')
              }
              strokeWidth={1 / viewport.zoom}
              opacity={ab.id === activeArtboardId ? 1 : 0.55}
              pointerEvents="none"
            />
          ))}

          {/* Scene Objects */}
          {nodes.map((node, index) => {
            if (!node.visible) return null;
            const evalT = isPlaying || currentTimeMs > 0 ? evaluateNodeAtTime(node, currentTimeMs, index) : null;
            const nx = evalT ? evalT.x : node.x;
            const ny = evalT ? evalT.y : node.y;
            const sx = evalT ? evalT.scaleX : node.scaleX;
            const sy = evalT ? evalT.scaleY : node.scaleY;
            const rot = evalT ? evalT.rotation : node.rotation;
            const op = evalT ? evalT.opacity : node.opacity;
            const activeAnchors = evalT?.anchors || node.anchors;

            const hasGoo = node.effects.includes('metaball-goo');
            const paintFill = hasGoo ? `url(#goo-grad-${node.id})` : typeof node.fill === 'string' ? node.fill : `url(#grad-${node.id})`;
            const hasThermal = node.effects.includes('thermal-heat');
            const hasAscii = node.effects.includes('ascii-matrix');
            const filterAttr = hasGoo
              ? 'url(#scene-metaball-goo)'
              : hasThermal
              ? 'url(#scene-thermal-heat)'
              : undefined;

            const shadowBox = (node as { shadow?: { x: number; y: number; blur: number; color: string } }).shadow;
            const dropShadowCss = shadowBox && !filterAttr ? `drop-shadow(${shadowBox.x}px ${shadowBox.y}px ${shadowBox.blur}px ${shadowBox.color})` : undefined;
            const cx = node.width / 2;
            const cy = node.height / 2;

            return (
              <g
                key={node.id}
                id={node.id}
                opacity={op}
                filter={filterAttr}
                style={{ mixBlendMode: node.blendMode, filter: dropShadowCss }}
                transform={`translate(${nx + cx}, ${ny + cy}) rotate(${rot}) scale(${sx}, ${sy}) translate(${-cx}, ${-cy})`}
              >
                {(node.type === 'rect' ||
                  node.type === 'ellipse' ||
                  node.type === 'path' ||
                  node.type === 'blob' ||
                  node.type === 'polygon' ||
                  node.type === 'star' ||
                  node.type === 'line') && (
                  <path
                    d={anchorsToPathD(
                      activeAnchors && activeAnchors.length > 0
                        ? activeAnchors
                        : nodeToAnchors(node).anchors,
                      node.type !== 'line' && node.closed !== false,
                      node.type === 'rect' || node.type === 'polygon' ? node.cornerRadius || 0 : 0
                    )}
                    fill={node.type === 'line' ? 'none' : paintFill}
                    fillRule={node.evenOdd ? 'evenodd' : undefined}
                    stroke={node.stroke}
                    strokeWidth={node.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {node.type === 'image' && (
                  <g>
                    <defs>
                      <clipPath id={`clip-img-${node.id}`}>
                        <rect
                          x={0}
                          y={0}
                          width={node.width}
                          height={node.height}
                          rx={node.cornerRadius || 8}
                        />
                      </clipPath>
                    </defs>
                    {node.imageUrl ? (
                      <image
                        href={node.imageUrl}
                        crossOrigin={typeof node.imageUrl === 'string' && node.imageUrl.startsWith('http') ? 'anonymous' : undefined}
                        x={0}
                        y={0}
                        width={node.width}
                        height={node.height}
                        preserveAspectRatio="xMidYMid slice"
                        clipPath={`url(#clip-img-${node.id})`}
                        filter={imageAdjustFilter(node.imageAdjust)}
                      />
                    ) : (
                      <rect
                        x={0}
                        y={0}
                        width={node.width}
                        height={node.height}
                        rx={node.cornerRadius || 8}
                        fill="#27272A"
                      />
                    )}
                    {node.stroke !== 'transparent' && node.strokeWidth > 0 && (
                      <rect
                        x={0}
                        y={0}
                        width={node.width}
                        height={node.height}
                        rx={node.cornerRadius || 8}
                        fill="none"
                        stroke={node.stroke}
                        strokeWidth={node.strokeWidth}
                      />
                    )}
                  </g>
                )}

                {node.type === 'text' && (() => {
                  const fs = node.fontSize || 24;
                  const fontCss = getFontCssStack(node.fontFamily, 'sans');
                  const laid = layoutTextLines(node.text || 'Text', fontCss, fs, Math.max(24, node.width), node.fontWeight, node.letterSpacing);
                  return (
                    <text
                      x={0}
                      y={fs * 0.95}
                      fontSize={fs}
                      fontWeight={node.fontWeight || 700}
                      fill={
                        node.textColor
                          ? node.textColor
                          : theme === 'light' && paintFill === '#F4EFE6'
                          ? '#18181B'
                          : paintFill
                      }
                      stroke={node.stroke !== 'transparent' ? node.stroke : undefined}
                      strokeWidth={node.stroke !== 'transparent' && node.strokeWidth > 0 ? node.strokeWidth : undefined}
                      style={{
                        fontFamily: fontCss,
                        letterSpacing: node.letterSpacing || (fs < 16 ? '0.08em' : '-0.025em'),
                      }}
                    >
                      {laid.lines.map((ln, i) => (
                        <tspan key={i} x={0} dy={i === 0 ? 0 : fs * (node.lineHeight || 1.15)}>
                          {ln === '' ? ' ' : ln}
                        </tspan>
                      ))}
                    </text>
                  );
                })()}

                {node.type === 'card' && !node.benchoBlock && !(node as { lkSlug?: string }).lkSlug && (() => {
                  const isDarkCard =
                    paintFill === '#18181B' ||
                    paintFill === '#0F172A' ||
                    paintFill === '#111214' ||
                    paintFill === '#27272A' ||
                    paintFill === '#111827' ||
                    paintFill === '#13151A';
                  const isAmberOrBlue =
                    paintFill === '#F59E0B' ||
                    paintFill === '#EB631B' ||
                    paintFill === '#FF4D1A' ||
                    paintFill === '#1D4ED8' ||
                    paintFill === '#2563EB' ||
                    paintFill === '#3B82F6';
                  const isAmber = paintFill === '#F59E0B' || paintFill === '#EB631B';
                  const defaultTitleColor = isAmber ? '#111214' : isDarkCard || isAmberOrBlue ? '#F4F4F5' : '#18181B';
                  const titleColor = node.textColor || defaultTitleColor;
                  const subtitleColor = node.textColor ? node.textColor : isDarkCard ? '#D4D4D8' : '#52525B';
                  const actionColor = isAmber
                    ? '#111214'
                    : isAmberOrBlue
                    ? '#FFFFFF'
                    : isDarkCard
                    ? '#F59E0B'
                    : '#EB631B';
                  const eyebrowColor = isDarkCard ? '#F59E0B' : '#EB631B';
                  const hasSub = Boolean(node.cardSubtitle);
                  const hasEye = Boolean(node.cardEyebrow);
                  const isCompactButton = !hasSub && !hasEye && node.height <= 56;
                  const titleY = hasEye ? 48 : hasSub ? 34 : node.height / 2 + 5;
                  const padX = node.width < 130 ? 12 : 18;
                  const cardTitleSize =
                    node.fontSize ||
                    (isCompactButton ? 12.5 : node.width < 130 ? 18 : hasEye ? 18 : 17);
                  const cardFontCss = node.fontFamily
                    ? getFontCssStack(node.fontFamily, isCompactButton ? 'mono' : 'sans')
                    : isCompactButton
                    ? 'JetBrains Mono, monospace'
                    : 'Plus Jakarta Sans, sans-serif';

                  return (
                    <g>
                      <rect
                        x={0}
                        y={0}
                        width={node.width}
                        height={node.height}
                        rx={node.cornerRadius ?? 16}
                        fill={paintFill}
                        stroke={
                          node.stroke === 'transparent' && theme === 'light' && paintFill === '#F4EFE6'
                            ? '#E2DDD3'
                            : node.stroke
                        }
                        strokeWidth={
                          node.stroke === 'transparent' && theme === 'light' && paintFill === '#F4EFE6'
                            ? 1
                            : node.strokeWidth
                        }
                      />
                      {hasEye && (
                        <text
                          x={padX}
                          y={23}
                          fontSize={node.width < 130 ? 8.5 : 9.5}
                          fontWeight={600}
                          fill={eyebrowColor}
                          style={{ fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.08em' }}
                        >
                          {node.cardEyebrow}
                        </text>
                      )}
                      {node.cardMeta && node.width >= 150 && (
                        <text
                          x={node.width - padX}
                          y={23}
                          fontSize={8.5}
                          fontWeight={600}
                          textAnchor="end"
                          fill={isDarkCard ? '#A1A1AA' : '#52525B'}
                          style={{ fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.06em' }}
                        >
                          {node.cardMeta}
                        </text>
                      )}
                      <text
                        x={padX}
                        y={titleY}
                        fontSize={cardTitleSize}
                        fontWeight={node.fontWeight || 700}
                        fill={titleColor}
                        style={{
                          fontFamily: cardFontCss,
                          letterSpacing: isCompactButton ? '0.06em' : '-0.02em',
                        }}
                      >
                        {node.cardTitle || 'Card'}
                      </text>
                      {hasSub && (
                        <foreignObject
                          x={padX}
                          y={hasEye ? 58 : 44}
                          width={Math.max(40, node.width - padX * 2)}
                          height={Math.max(24, node.height - (hasEye ? 88 : 76))}
                        >
                          <div
                            className="text-[11.5px] leading-[1.35] font-normal select-none overflow-hidden"
                            style={{
                              color: subtitleColor,
                              opacity: node.textColor ? 0.84 : 1,
                              fontFamily: node.fontFamily ? getFontCssStack(node.fontFamily, 'sans') : undefined,
                            }}
                          >
                            {node.cardSubtitle}
                          </div>
                        </foreignObject>
                      )}
                      {node.cardAction && (
                        <text
                          x={isCompactButton ? node.width - padX : padX}
                          y={isCompactButton ? node.height / 2 + 4 : node.height - 15}
                          fontSize={11}
                          fontWeight={700}
                          textAnchor={isCompactButton ? 'end' : 'start'}
                          fill={actionColor}
                          style={{ fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.05em' }}
                        >
                          {node.cardAction}
                        </text>
                      )}
                    </g>
                  );
                })()}

                {/* ASCII Matrix Effect Atom */}
                {hasAscii && (
                  <g pointerEvents="none">
                    <rect
                      x={0}
                      y={0}
                      width={node.width}
                      height={node.height}
                      rx={node.cornerRadius || 4}
                      fill="#13151A"
                      fillOpacity={0.88}
                    />
                    {Array.from({ length: Math.max(2, Math.floor(node.height / 14)) }).map((_, row) => (
                      <text
                        key={row}
                        x={6}
                        y={13 + row * 14}
                        fontSize={10}
                        fill="#FF6B2C"
                        style={{ fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.15em' }}
                      >
                        {':.:*#@%+=*:.'.repeat(Math.max(1, Math.ceil(node.width / 72))).slice(0, Math.max(3, Math.floor(node.width / 8)))}
                      </text>
                    ))}
                  </g>
                )}
              </g>
            );
          })}

          {/* Draft Shape Preview */}
          {draftShape && (
            <rect
              x={Math.min(draftShape.startX, draftShape.currX)}
              y={Math.min(draftShape.startY, draftShape.currY)}
              width={Math.max(4, Math.abs(draftShape.currX - draftShape.startX))}
              height={Math.max(4, Math.abs(draftShape.currY - draftShape.startY))}
              rx={activeTool === 'ellipse' ? 999 : 4}
              fill="rgba(37, 99, 235, 0.14)"
              stroke="#2563EB"
              strokeWidth={1.5 / viewport.zoom}
              strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
            />
          )}

          {/* Marquee Selection Box */}
          {marquee && (
            <rect
              x={Math.min(marquee.startX, marquee.currX)}
              y={Math.min(marquee.startY, marquee.currY)}
              width={Math.abs(marquee.currX - marquee.startX)}
              height={Math.abs(marquee.currY - marquee.startY)}
              fill="rgba(37, 99, 235, 0.08)"
              stroke="#2563EB"
              strokeWidth={1.2 / viewport.zoom}
            />
          )}

          {/* Active Pen / Curvature Pen Preview */}
          {penSession && penSession.anchors.length > 0 && (
            <g>
              <path
                d={anchorsToPathD(penSession.anchors, false)}
                fill="none"
                stroke="#2563EB"
                strokeWidth={2 / viewport.zoom}
              />
              {penSession.anchors.map((a, idx) => (
                <g key={a.id}>
                  <line
                    x1={a.inX}
                    y1={a.inY}
                    x2={a.outX}
                    y2={a.outY}
                    stroke="#FF4D1A"
                    strokeWidth={1 / viewport.zoom}
                  />
                  <circle
                    cx={a.inX}
                    cy={a.inY}
                    r={3 / viewport.zoom}
                    fill="#FF4D1A"
                  />
                  <circle
                    cx={a.outX}
                    cy={a.outY}
                    r={3 / viewport.zoom}
                    fill="#FF4D1A"
                  />
                  <circle
                    cx={a.x}
                    cy={a.y}
                    r={(idx === 0 ? 6 : 4.5) / viewport.zoom}
                    fill={idx === 0 ? '#FF4D1A' : '#FFFFFF'}
                    stroke="#2563EB"
                    strokeWidth={1.8 / viewport.zoom}
                  />
                </g>
              ))}
            </g>
          )}

          {/* Smart Guides & Distance Readouts */}
          {guides.map((g) => (
            <g key={g.id} pointerEvents="none">
              {g.orientation === 'vertical' ? (
                <line
                  x1={g.position}
                  y1={g.start - 16}
                  x2={g.position}
                  y2={g.end + 16}
                  stroke="#FF4D1A"
                  strokeWidth={1.2 / viewport.zoom}
                  strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
                />
              ) : (
                <line
                  x1={g.start - 16}
                  y1={g.position}
                  x2={g.end + 16}
                  y2={g.position}
                  stroke="#FF4D1A"
                  strokeWidth={1.2 / viewport.zoom}
                  strokeDasharray={`${4 / viewport.zoom} ${3 / viewport.zoom}`}
                />
              )}
              {g.label && (
                <text
                  x={g.orientation === 'vertical' ? g.position + 6 / viewport.zoom : (g.start + g.end) / 2}
                  y={g.orientation === 'vertical' ? (g.start + g.end) / 2 : g.position - 6 / viewport.zoom}
                  fontSize={10 / viewport.zoom}
                  fontWeight={600}
                  fill="#FF4D1A"
                  style={{ fontFamily: 'JetBrains Mono, monospace' }}
                >
                  {g.label}
                </text>
              )}
            </g>
          ))}

          {/* Findings: dial-rim tick arc around each goo blob */}
          {nodes
            .filter((n) => n.visible && n.effects.includes('metaball-goo'))
            .map((n) => {
              const cxw = n.x + n.width / 2;
              const cyw = n.y + n.height / 2;
              const rT = Math.max(n.width, n.height) * 0.6 + 18 / viewport.zoom;
              return (
                <g key={`tickarc-${n.id}`} pointerEvents="none">
                  {Array.from({ length: 15 }, (_, i) => {
                    const deg = 100 + i * 7;
                    const a = (deg * Math.PI) / 180;
                    const x0 = cxw + rT * Math.cos(a);
                    const y0 = cyw - rT * Math.sin(a);
                    const x1 = cxw + (rT + 14 / viewport.zoom) * Math.cos(a);
                    const y1 = cyw - (rT + 14 / viewport.zoom) * Math.sin(a);
                    return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={theme === 'dark' ? 'rgba(244,239,230,0.55)' : '#4A4A4A'} strokeWidth={1.5 / viewport.zoom} opacity={0.7} />;
                  })}
                </g>
              );
            })}
          {/* Artboard tags: Illustrator-style label chips hanging off each frame border */}
          {artboards.map((ab) => {
            const label = (ab.name.split(' ')[0] || 'AB').toUpperCase().slice(0, 6);
            const tagW = 16 + label.length * 6.2;
            const abActive = ab.id === activeArtboardId;
            const accentDot = WHEEL_ACCENTS[palette].dot;
            return (
              <g key={`tag-${ab.id}`} transform={`translate(${ab.x}, ${ab.y}) scale(${1 / viewport.zoom})`}>
                <g
                  id={`artboard-tag-${ab.id}`}
                  style={{ cursor: 'pointer' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onOpenArtboardOptions(ab.id);
                  }}
                >
                  <rect
                    x={0}
                    y={-26}
                    width={tagW}
                    height={24}
                    rx={7}
                    fill={abActive ? accentDot : '#2C2C31'}
                    stroke={abActive ? 'none' : 'rgba(255,255,255,0.12)'}
                    strokeWidth={1}
                  />
                  <text
                    x={8}
                    y={-14}
                    fontSize={10}
                    dominantBaseline="central"
                    style={{ fontFamily: "'JetBrains Mono', monospace", fontWeight: 500, letterSpacing: '0.04em' }}
                    fill={abActive ? '#13151A' : '#A8A5AF'}
                  >
                    {label}
                  </text>
                </g>
                {abActive && (
                  <g
                    id="artboard-add-chip"
                    style={{ cursor: 'pointer' }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onAddArtboard();
                    }}
                  >
                    <rect
                      x={tagW + 6}
                      y={-26}
                      width={24}
                      height={24}
                      rx={7}
                      fill="#2C2C31"
                      stroke="rgba(255,255,255,0.12)"
                      strokeWidth={1}
                    />
                    <line x1={tagW + 12} y1={-14} x2={tagW + 24} y2={-14} stroke={accentDot} strokeWidth={2} strokeLinecap="round" />
                    <line x1={tagW + 18} y1={-20} x2={tagW + 18} y2={-8} stroke={accentDot} strokeWidth={2} strokeLinecap="round" />
                  </g>
                )}
              </g>
            );
          })}
          {/* Selection + bezier chrome render in the overlay svg below (above the blocks layer) */}
        </g>
      </svg>

      {/* Selection chrome overlay: ABOVE the bencho blocks layer so rotation and handles never hide behind objects */}
      <svg
        className="absolute inset-0 w-full h-full"
        style={{ zIndex: 30, pointerEvents: 'none' } as React.CSSProperties}
        aria-hidden="true"
      >
        <g
          transform={`translate(${canvasSize.w / 2 + viewport.panX}, ${
            canvasSize.h / 2 + viewport.panY
          }) scale(${viewport.zoom}) translate(${-(artboard.x + artboard.width / 2)}, ${-(artboard.y + artboard.height / 2)})`}
        >
          {SELECTION_CHROME}
          {BEZIER_CHROME}
        </g>
      </svg>

      {/* Real bencho blocks: live components mounted over the SVG scene */}
      <BenchoLayer
        nodes={nodes}
        selectedIds={selectedIds}
        viewport={viewport}
        artboard={artboard}
        canvasSize={canvasSize}
        onSelectIds={onSelectIds}
        onLiveUpdateNodes={onLiveUpdateNodes}
        onCommitNodes={onCommitNodes}
        onSwapBlockIcon={onSwapBlockIcon}
        onAtomPick={onAtomPick}
        iconPaths={iconPaths}
      />

      {/* Real LandingKit items: bundled live previews mounted over the SVG scene */}
      <LKLayer
        nodes={nodes}
        selectedIds={selectedIds}
        viewport={viewport}
        artboard={artboard}
        canvasSize={canvasSize}
        onSelectIds={onSelectIds}
        onLiveUpdateNodes={onLiveUpdateNodes}
        onCommitNodes={onCommitNodes}
        onAtomInfo={onAtomInfo}
        onAtomPick={onAtomPick}
        onNaturalSize={onNaturalSize}
        onSourceEdit={onSourceEdit}
        iconPaths={iconPaths}
      />

      {/* Live Snap / Transform Readout */}
      {snapBadge && (
        <div
          className="pointer-events-none absolute top-[118px] sm:top-[122px] left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-lg bg-[#13151A] text-white text-xs font-mono-tabular shadow-lg z-20"
        >
          {snapBadge}
        </div>
      )}

      {/* Color Picker Quick Bar when Color Picker Tool is Active */}
      {activeTool === 'eyedropper' && (
        <div
          data-canvas-hud="true"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="absolute top-[118px] sm:top-[122px] left-1/2 -translate-x-1/2 flex items-center gap-2 bg-white/95 dark:bg-[#222227]/95 text-[#13151A] dark:text-[#F4EFE6] px-3 py-1.5 rounded-2xl shadow-xl backdrop-blur-md z-20 border border-slate-200 dark:border-white/15"
        >
          <label className="relative w-8 h-8 rounded-full border border-slate-300 dark:border-white/20 overflow-hidden cursor-pointer shrink-0">
            <input
              type="color"
              aria-label="Pick custom color"
              value={activeColor.startsWith('#') && activeColor.length === 7 ? activeColor : '#C98FE0'}
              onChange={(e) => onSampleColor(e.target.value)}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <span className="block w-full h-full" style={{ backgroundColor: activeColor }} />
          </label>
          {['#C98FE0', '#F59E0B', '#2563EB', '#10B981', '#F4EFE6', '#18181B'].map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={`Apply color ${hex}`}
              onClick={() => onSampleColor(hex)}
              className="w-7 h-7 rounded-full border border-slate-300 dark:border-white/20 shrink-0 focus-ring"
              style={{ backgroundColor: hex }}
            />
          ))}
          <button
            type="button"
            onClick={onToolReturnSelect}
            className="min-h-[34px] px-2.5 rounded-xl bg-[#EB631B] text-[#13151A] text-xs font-bold whitespace-nowrap"
          >
            Done
          </button>
        </div>
      )}

      {/* Touch Pen Commit / Close HUD */}
      {(activeTool === 'pen' || activeTool === 'curvature_pen') && penSession && (
        <div
          data-canvas-hud="true"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          className="absolute top-[118px] sm:top-[122px] left-1/2 -translate-x-1/2 flex items-center gap-2 bg-[#13151A]/95 text-white px-2.5 py-1.5 rounded-xl z-20 border border-white/10"
        >
          <span className="text-xs font-mono-tabular px-2 text-slate-300 whitespace-nowrap">
            {penSession.anchors.length} pts
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              commitPenPath(false);
            }}
            disabled={penSession.anchors.length < 2}
            className="min-h-[44px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 focus-ring whitespace-nowrap"
          >
            <Check size={16} />
            Done
          </button>
          {penSession.anchors.length >= 3 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                commitPenPath(true);
              }}
              className="min-h-[44px] px-3 rounded-xl bg-[#EB631B] text-[#13151A] text-xs font-bold whitespace-nowrap focus-ring"
            >
              Close Path
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setPenSession(null);
            }}
            aria-label="Cancel pen path"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 text-slate-200 flex items-center justify-center focus-ring"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Direct Select Anchor Add / Delete HUD */}
      {activeTool === 'direct_select' &&
        selectedNodes.length === 1 &&
        ['rect', 'ellipse', 'polygon', 'star', 'line', 'blob', 'path'].includes(selectedNodes[0].type) &&
        (() => {
          const target = selectedNodes[0];
          const targetAnchors =
            target.anchors && target.anchors.length > 0 ? target.anchors : nodeToAnchors(target).anchors;
          return (
            <div
              data-canvas-hud="true"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              className="absolute top-[118px] sm:top-[122px] left-1/2 -translate-x-1/2 flex items-center gap-2 bg-[#13151A]/95 text-white px-2.5 py-1.5 rounded-xl z-20 border border-white/10"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const idx = selectedAnchorIdx ?? 0;
                  const nextAnchors = insertAnchorAtSegment(
                    targetAnchors,
                    idx,
                    target.closed !== false
                  );
                  onCommitNodes(
                    nodes.map((n) =>
                      n.id === target.id ? { ...n, anchors: nextAnchors, anchorsModified: true } : n
                    ),
                    'Added anchor point'
                  );
                  onAnnounce('Added anchor point');
                }}
                className="min-h-[44px] px-3 rounded-xl bg-white/10 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap focus-ring"
              >
                <Plus size={15} />
                Add Anchor
              </button>
              <button
                type="button"
                disabled={targetAnchors.length <= 2 || selectedAnchorIdx === null}
                onClick={(e) => {
                  e.stopPropagation();
                  if (selectedAnchorIdx === null || targetAnchors.length <= 2) return;
                  const nextAnchors = targetAnchors.filter((_, i) => i !== selectedAnchorIdx);
                  onCommitNodes(
                    nodes.map((n) =>
                      n.id === target.id ? { ...n, anchors: nextAnchors, anchorsModified: true } : n
                    ),
                    'Deleted anchor point'
                  );
                  setSelectedAnchorIdx(null);
                  onAnnounce('Deleted anchor point');
                }}
                className="min-h-[44px] px-3 rounded-xl bg-white/10 text-xs font-medium flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap focus-ring"
              >
                <Scissors size={15} />
                Delete Anchor
              </button>
            </div>
          );
        })()}

      {/* Keyboard-Safe Inline Text Editor Overlay (placed cleanly below TopBar) */}
      {editingNode && (
        <div
          data-canvas-hud="true"
          className="absolute inset-x-0 top-[118px] sm:top-[122px] z-40 flex justify-center px-4"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-md bg-white dark:bg-[#222227] border border-slate-300 dark:border-white/15 rounded-2xl shadow-2xl p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-zinc-300">
                Edit {editingNode.type === 'card' ? 'Card Title' : 'Text'}
              </span>
              <div className="flex items-center gap-1.5">
                {onOpenEditSheet && (
                  <button
                    type="button"
                    onClick={() => {
                      commitInlineText();
                      onOpenEditSheet();
                    }}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold text-[#13151A] dark:text-[#F4EFE6] focus-ring"
                  >
                    Fonts &amp; Style
                  </button>
                )}
                <button
                  type="button"
                  onClick={commitInlineText}
                  className="min-h-[40px] px-4 rounded-xl bg-[#13151A] dark:bg-[#EB631B] text-white dark:text-[#13151A] text-xs font-semibold focus-ring"
                >
                  Done
                </button>
              </div>
            </div>
            <textarea
              ref={textAreaRef}
              rows={2}
              value={editingTextVal}
              onChange={(e) => setEditingTextVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitInlineText();
                }
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 py-2 text-sm text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[#EB631B] resize-none"
            />
          </div>
        </div>
      )}
    </div>
  );
};
