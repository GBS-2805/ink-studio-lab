/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FileCode,
  GitBranch,
  Image as ImageIcon,
  LayoutGrid,
  MousePointer,
  MousePointer2,
  Pencil,
  PenTool,
  Pipette,
  Redo2,
  Shapes,
  Trash2,
  Type,
  Undo2,
  Sticker,
} from 'lucide-react';
import {
  Artboard,
  BooleanOp,
  CanvasViewport,
  DesignTokens,
  EditorSnapshot,
  GridMode,
  MotionState,
  SceneNode,
  SheetTab,
  ToolId,
} from './types';
import {
  applyTokensToScene,
  ARTBOARD_PRESETS,
  COLOR_SYSTEMS,
  createInitialScene,
  STARTER_TOKENS,
} from './services/kitsData';
import type { AtomInfo } from './types';
import { BENCHO_BLOCKS, buildBenchoNodes, buildBlockssoNodes, buildBeuiNodes, type BenchoBlock } from './services/benchoKit';
import { NAT_W, NAT_H, STRIP_CSS, BG_STRIP_CSS } from './components/LKLayer';
import { liftFromIframe, scaleNodes } from './services/blockLift';
import { buildCardNodes, buildCatalogueNodes, materializeLkAtoms, type CatalogueItem, type CatalogueKitId } from './services/kitsCatalogue';
import { KIT_CATALOG } from './services/kitsData';
import { clamp, performBooleanOp, uid, anchorsToPathD, nodeToAnchors } from './services/vectorMath';
import type { BlockAtom } from './services/blockAtoms';
import { VectorCanvas } from './components/VectorCanvas';
import { TesterOverlay } from './components/TesterOverlay';
import { SwapIconSheet, type SwapTarget } from './components/SwapIconSheet';
import { ensureCatalog, getCatalog, type IconGeom } from './services/blockIcons';
import { GooeyToolWheel, WheelItem } from './components/GooeyToolWheel';
import { WheelSettingsSheet } from './components/WheelSettingsSheet';
import { exportPoster, exportPosterBlob, exportSvg } from './services/posterExport';
import { TopBar } from './components/TopBar';
import { StudioSheet } from './components/StudioSheet';
import { LayersPanel } from './components/LayersPanel';
import { SourcePanel } from './components/SourcePanel';
import { DsPanel, type DsEntry } from './components/DsPanel';
import { TimelinePocket } from './components/TimelinePocket';
import { loadWheelSettings, subscribeWheelSettings, WHEEL_ACCENTS } from './services/wheelSettings';
import { ArtboardPanel } from './components/ArtboardPanel';
import { BoardsScreen } from './components/BoardsScreen';
import { renderBoardThumb } from './services/boardThumb';
import { boardCloud, uploadPoster, type BoardMeta } from './services/boardCloud';
import { PngEditor } from './components/PngEditor';

const MAX_HISTORY = 100;

function sanitizeArtboards(raw: unknown, base: Artboard): Artboard[] {
  if (Array.isArray(raw)) {
    const list = (raw as Record<string, unknown>[])
      .filter((a) => a && typeof a === 'object' && typeof a.width === 'number' && typeof a.height === 'number')
      .map((a, i) => ({
        id: typeof a.id === 'string' && a.id ? a.id : `ab-${i}`,
        name: typeof a.name === 'string' ? a.name : `Artboard ${i + 1}`,
        x: typeof a.x === 'number' ? a.x : 0,
        y: typeof a.y === 'number' ? a.y : 0,
        width: a.width as number,
        height: a.height as number,
        background: typeof a.background === 'string' ? a.background : 'transparent',
        radius: typeof a.radius === 'number' ? a.radius : 16,
      })) as Artboard[];
    if (list.length > 0) return list;
  }
  const baseRadius = typeof base.radius === 'number' ? base.radius : 16;
  return [{ ...base, radius: baseRadius }];
}

// Local-first paint: the last saved board renders on the very first frame,
// so the demo scene never flashes while cloud sync resolves (bug fix, Dec 3, 2026).
const INITIAL_BOARD_ID = boardCloud.lastOpenId() || 'default';
const LOCAL_BOOT = boardCloud.localSnapshot(INITIAL_BOARD_ID);

export const App: React.FC = () => {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try { return localStorage.getItem('ink-studio-theme') === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
  });
  const [tokens, setTokens] = useState<DesignTokens>(() => {
    const t = LOCAL_BOOT?.tokens as Partial<DesignTokens> | undefined;
    return t ? { ...COLOR_SYSTEMS[0], ...t } : COLOR_SYSTEMS[0];
  });
  const [artboards, setArtboards] = useState<Artboard[]>(() =>
    sanitizeArtboards(
      (LOCAL_BOOT as { artboards?: unknown } | undefined)?.artboards,
      ((): Artboard => {
        const a = LOCAL_BOOT?.artboard as Partial<Artboard> | undefined;
        return a ? ({ ...ARTBOARD_PRESETS[0], ...a } as Artboard) : { ...ARTBOARD_PRESETS[0] };
      })()
    )
  );
  const [activeArtboardId, setActiveArtboardId] = useState<string>(() => artboards[0]?.id ?? ARTBOARD_PRESETS[0].id);
  const artboardsRef = useRef<Artboard[]>(artboards);
  artboardsRef.current = artboards;
  const artboard = useMemo<Artboard>(
    () => artboards.find((a) => a.id === activeArtboardId) ?? artboards[0],
    [artboards, activeArtboardId]
  );
  const activeArtboardIdRef = useRef(activeArtboardId);
  activeArtboardIdRef.current = activeArtboardId;
  const setArtboard = useCallback((updater: Artboard | ((prev: Artboard) => Artboard)) => {
    const id = activeArtboardIdRef.current;
    setArtboards((prev) =>
      prev.map((a) => (a.id === id ? (typeof updater === 'function' ? (updater as (p: Artboard) => Artboard)(a) : updater) : a))
    );
  }, []);
  const [artboardPanelId, setArtboardPanelId] = useState<string | null>(null);
  const [nodes, setNodes] = useState<SceneNode[]>(() => {
    const n = LOCAL_BOOT?.nodes;
    return Array.isArray(n) ? (n as unknown as SceneNode[]) : createInitialScene(STARTER_TOKENS);
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [activeTool, setActiveTool] = useState<ToolId>('select');
  const [activeAsset, setActiveAsset] = useState<'shapes' | 'kits' | 'images' | 'icons' | 'figma'>('shapes');
  const [activeSheet, setActiveSheet] = useState<SheetTab>(null);
  const [layersPanelOpen, setLayersPanelOpen] = useState(false);
  const [pngEditId, setPngEditId] = useState<string | null>(null);
  const [sourceFor, setSourceFor] = useState<string | null>(null);
  const [wheelSettingsOpen, setWheelSettingsOpen] = useState(false);
  const [wheelPalette, setWheelPalette] = useState<'goo' | 'heat' | 'frost'>(() => loadWheelSettings().palette);
  useEffect(() => subscribeWheelSettings(() => setWheelPalette(loadWheelSettings().palette)), []);
  const [activeColor, setActiveColor] = useState<string>(COLOR_SYSTEMS[0].primary);

  const openStudioSheet = useCallback((tab: SheetTab) => {
    if (tab === 'shapes' || tab === 'kits' || tab === 'images' || tab === 'figma') {
      setActiveAsset(tab);
    }
    setActiveSheet(tab);
  }, []);

  const toggleStudioSheet = useCallback((tab: Exclude<SheetTab, null>) => {
    if (tab === 'shapes' || tab === 'kits' || tab === 'images' || tab === 'figma') {
      setActiveAsset(tab);
    }
    setActiveSheet((curr) => (curr === tab ? null : tab));
  }, []);

  const [gridMode, setGridMode] = useState<GridMode>('dots');
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [snapToPixel, setSnapToPixel] = useState(true);
  const [smartGuides, setSmartGuides] = useState(true);

  const [viewport, setViewport] = useState<CanvasViewport>({
    panX: 0,
    panY: 16,
    zoom: 1,
    rotation: 0,
  });

  const [motion, setMotion] = useState<MotionState>(() => {
    const m = (LOCAL_BOOT?.motion ?? {}) as object;
    return {
      durationMs: 2400,
      bpm: 120,
      beatSnap: false,
      cutOnMotion: false,
      loop: true,
      ...m,
      isPlaying: false,
      currentTimeMs: 0,
    };
  });

  // Sync Tailwind class-based dark mode on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Theme persists across reloads (light mode toggle, Dec 4, 2026).
  useEffect(() => {
    try { localStorage.setItem('ink-studio-theme', theme); } catch { /* private mode */ }
  }, [theme]);

  // Accessibility: prefers-reduced-motion gating
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Live aria-live announcement
  const [announcement, setAnnouncement] = useState<string>('');
  const [atomPick, setAtomPick] = useState<{ nodeId: string; atomId: string; atom: BlockAtom } | null>(null);
  const [iconPaths, setIconPaths] = useState<Record<string, string>>({});
  useEffect(() => {
    let dead = false;
    Promise.all([import('./services/iconCatalog'), Promise.resolve({ anchorsToPathD })]).then(([ic, vm]) => {
      if (dead) return;
      const map: Record<string, string> = {};
      for (const e of ic.ICON_CATALOG) {
        try { map[e.name] = vm.anchorsToPathD(e.anchors, true); } catch { /* ignore */ }
      }
      setIconPaths(map);
    }).catch(() => undefined);
    return () => { dead = true; };
  }, []);
  const [selScreenBox, setSelScreenBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const announceTimerRef = useRef<number | null>(null);

  // ---- Phone (mobile-first) shell: boards list / canvas.
  // Desktop keeps the existing single-tree layout untouched.
  const [isPhone, setIsPhone] = useState<boolean>(() => window.matchMedia('(max-width: 699px)').matches);
  // Update reloads land back where the user was: the freshness check below saves
  // the phone screen before window.location.reload(), and boot restores it (Dec 6, 2026).
  const [phoneNav, setPhoneNav] = useState<'boards' | 'canvas'>(() => {
    let nav: 'boards' | 'canvas' = 'boards';
    try {
      if (sessionStorage.getItem('ink-studio-restore-nav') === 'canvas') nav = 'canvas';
      sessionStorage.removeItem('ink-studio-restore-nav');
    } catch { /* storage off: boards */ }
    return nav;
  });
  const phoneNavRef = useRef<'boards' | 'canvas'>(phoneNav);
  phoneNavRef.current = phoneNav;
  const [boards, setBoards] = useState<BoardMeta[]>(() => boardCloud.ensureIndex());
  const [activeBoardId, setActiveBoardId] = useState<string>(INITIAL_BOARD_ID);
  const activeBoardIdRef = useRef(INITIAL_BOARD_ID);
  const latestRef = useRef({ nodes, artboard, tokens, motion, artboards });
  latestRef.current = { nodes, artboard, tokens, motion, artboards };
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 699px)');
    const onChange = (): void => setIsPhone(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const announce = useCallback((msg: string) => {
    setAnnouncement(msg);
    if (announceTimerRef.current) window.clearTimeout(announceTimerRef.current);
    announceTimerRef.current = window.setTimeout(() => {
      setAnnouncement('');
    }, 2600);
  }, []);

  /* Deploy freshness: when the tab regains visibility, fetch the deployed shell
     network-first and compare its bundle name with the running one; a newer
     deploy reloads once so updates always reach the phone. */
  const lastUpdateCheckRef = useRef(0);
  const updatePendingRef = useRef<{ hash: string; at: number } | null>(null);
  useEffect(() => {
    let dead = false;
    const check = async () => {
      if (dead || document.visibilityState !== 'visible') return;
      try { if (sessionStorage.getItem('ink-studio-updated-once')) return; } catch { /* storage off */ }
      const now = Date.now();
      if (now - lastUpdateCheckRef.current < 15000) return;
      lastUpdateCheckRef.current = now;
      try {
        const res = await fetch(import.meta.env.BASE_URL, { cache: 'reload' });
        if (!res.ok) return;
        const html = await res.text();
        const m = html.match(/assets\/(main-[A-Za-z0-9_-]+\.js)/);
        const running = Array.from(document.querySelectorAll('script[src]'))
          .map((el) => (el as HTMLScriptElement).src)
          .join(' ');
        // Reload only when a newer deploy is confirmed twice, 20s apart, and never
        // more than once per session: a stale CDN/SW shell otherwise loops the app
        // into endless catch-up reloads (Dec 6, 2026).
        if (m && running.indexOf(m[1]) === -1) {
          const pending = updatePendingRef.current;
          if (pending && pending.hash === m[1] && now - pending.at > 20000) {
            try { sessionStorage.setItem('ink-studio-updated-once', '1'); } catch { /* storage off */ }
            try { sessionStorage.setItem('ink-studio-restore-nav', phoneNavRef.current); } catch { /* storage off */ }
            announce('New version available: updating');
            window.location.reload();
          } else if (!pending || pending.hash !== m[1]) {
            updatePendingRef.current = { hash: m[1], at: now };
          }
        } else if (m) {
          updatePendingRef.current = null;
        }
      } catch {
        /* offline: skip */
      }
    };
    document.addEventListener('visibilitychange', check);
    const t = window.setTimeout(check, 5000);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', check);
      window.clearTimeout(t);
    };
  }, [announce]);

  const handleExportPoster = useCallback(async () => {
    try {
      await exportPoster({ artboard });
      announce('Poster exported');
    } catch (e) {
      console.error('[poster-export]', e);
      announce(`Export failed: ${e instanceof Error ? e.message : 'unknown'}`);
    }
  }, [artboard, announce]);

  // 100-deep Undo / Redo History
  const undoStackRef = useRef<EditorSnapshot[]>([]);
  const redoStackRef = useRef<EditorSnapshot[]>([]);
  const [historyTick, setHistoryTick] = useState(0);

  const snapshotCurrent = useCallback((): EditorSnapshot => ({
    nodes: JSON.parse(JSON.stringify(nodes)),
    selectedIds: [...selectedIds],
    artboard: { ...artboard },
    artboards: JSON.parse(JSON.stringify(artboards)),
    activeArtboardId,
    tokens: { ...tokens },
  }), [nodes, selectedIds, artboard, artboards, activeArtboardId, tokens]);

  const commitNodes = useCallback(
    (nextNodes: SceneNode[], label?: string, baselineNodes?: SceneNode[]) => {
      const snap = snapshotCurrent();
      /* Gesture commits (drag/resize/rotate) arrive AFTER live updates already
         changed `nodes`, so snapshotCurrent() alone would snapshot the moved
         state and undo would restore it unchanged. A baseline passed by the
         gesture site is the true pre-gesture state to undo into. */
      if (baselineNodes) {
        snap.nodes = JSON.parse(JSON.stringify(baselineNodes));
      }
      undoStackRef.current.push(snap);
      if (undoStackRef.current.length > MAX_HISTORY) {
        undoStackRef.current.shift();
      }
      redoStackRef.current = [];
      setNodes(nextNodes);
      setHistoryTick((t) => t + 1);
      if (label) announce(label);
    },
    [snapshotCurrent, announce]
  );

  const handleUndo = useCallback(() => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    redoStackRef.current.push(snapshotCurrent());
    setNodes(prev.nodes);
    setSelectedIds(prev.selectedIds);
    if (prev.artboards) {
      setArtboards(JSON.parse(JSON.stringify(prev.artboards)));
      if (prev.activeArtboardId && prev.artboards.some((a) => a.id === prev.activeArtboardId)) {
        setActiveArtboardId(prev.activeArtboardId);
      }
    } else {
      setArtboard(prev.artboard);
    }
    setTokens(prev.tokens);
    setHistoryTick((t) => t + 1);
    announce('Undid last action');
  }, [snapshotCurrent, announce]);

  const handleRedo = useCallback(() => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push(snapshotCurrent());
    setNodes(next.nodes);
    setSelectedIds(next.selectedIds);
    if (next.artboards) {
      setArtboards(JSON.parse(JSON.stringify(next.artboards)));
      if (next.activeArtboardId && next.artboards.some((a) => a.id === next.activeArtboardId)) {
        setActiveArtboardId(next.activeArtboardId);
      }
    } else {
      setArtboard(next.artboard);
    }
    setTokens(next.tokens);
    setHistoryTick((t) => t + 1);
    announce('Redid action');
  }, [snapshotCurrent, announce]);

  const handleDuplicate = useCallback(() => {
    if (selectedIds.length === 0) return;
    const clones: SceneNode[] = [];
    const newIds: string[] = [];
    const cloneGid = nodes.some((n) => selectedIds.includes(n.id) && n.groupId)
      ? 'grp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
      : null;
    nodes.forEach((n) => {
      if (selectedIds.includes(n.id)) {
        const cloneId = uid(n.type);
        clones.push({
          ...JSON.parse(JSON.stringify(n)),
          id: cloneId,
          name: `${n.name} Copy`,
          x: n.x + 16,
          y: n.y + 16,
          ...(n.groupId && cloneGid ? { groupId: cloneGid } : {}),
        });
        newIds.push(cloneId);
      }
    });
    commitNodes([...nodes, ...clones], `Duplicated ${clones.length} object(s)`);
    setSelectedIds(newIds);
  }, [selectedIds, nodes, commitNodes]);

  /* Variants: a linked copy of one block type. Every member keeps its own
     icon, count and transform; the chip cycles the selected member's icon in
     place through the group's icon set (per-variant iconOverrides). */
  const [, bumpIconCatalogV] = useState(0);
  useEffect(() => {
    let on = true;
    ensureCatalog().then(() => { if (on) bumpIconCatalogV((t) => t + 1); });
    return () => { on = false; };
  }, []);

  const handleMakeVariant = useCallback(() => {
    if (selectedIds.length === 0) return;
    const clones: SceneNode[] = [];
    const newIds: string[] = [];
    const groupPatch = new Map<string, string>();
    nodes.forEach((n) => {
      if (selectedIds.includes(n.id)) {
        const gid = n.variantGroupId || uid('vargroup');
        if (!n.variantGroupId) groupPatch.set(n.id, gid);
        const cloneId = uid(n.type);
        clones.push({
          ...JSON.parse(JSON.stringify(n)),
          id: cloneId,
          variantGroupId: gid,
          name: `${n.name} Copy`,
          x: n.x + 16,
          y: n.y + 16,
        });
        newIds.push(cloneId);
      }
    });
    if (clones.length === 0) return;
    const next = nodes.map((n) => (groupPatch.has(n.id) ? { ...n, variantGroupId: groupPatch.get(n.id) } : n));
    commitNodes([...next, ...clones], `Created ${clones.length} variant(s)`);
    setSelectedIds(newIds);
    announce('Variant created');
  }, [selectedIds, nodes, commitNodes, announce]);

  const handleCycleVariant = useCallback((dir: 1 | -1) => {
    if (selectedIds.length !== 1) return;
    const sel = nodes.find((n) => n.id === selectedIds[0]);
    if (!sel || !sel.variantGroupId) return;
    const group = nodes.filter((n) => n.variantGroupId === sel.variantGroupId);
    const sig = (n: SceneNode) => JSON.stringify(n.iconOverrides || {});
    const configs: { sig: string; overrides: Record<string, string> }[] = [];
    for (const m of group) {
      const sg = sig(m);
      if (!configs.some((c) => c.sig === sg)) configs.push({ sig: sg, overrides: m.iconOverrides || {} });
    }
    if (configs.length < 2) return;
    const cur = sig(sel);
    const at = Math.max(0, configs.findIndex((c) => c.sig === cur));
    const pick = configs[(at + dir + configs.length) % configs.length];
    const nameOf = (ov: Record<string, string>) => {
      const vals = Object.values(ov);
      const g = vals.length ? getCatalog()?.get(vals[0]) : null;
      return g ? g.name : 'Original';
    };
    const label = nameOf(pick.overrides);
    commitNodes(
      nodes.map((n) => (n.id === sel.id ? { ...n, iconOverrides: { ...pick.overrides } } : n)),
      `Switched variant to ${label}`
    );
    announce(`Switched variant to ${label}`);
  }, [selectedIds, nodes, commitNodes, announce]);

  const variantChip = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    const sel = nodes.find((n) => n.id === selectedIds[0]);
    if (!sel || !sel.variantGroupId) return null;
    const group = nodes.filter((n) => n.variantGroupId === sel.variantGroupId);
    const sig = (n: SceneNode) => JSON.stringify(n.iconOverrides || {});
    const configs: { sig: string; overrides: Record<string, string> }[] = [];
    for (const m of group) {
      const sg = sig(m);
      if (!configs.some((c) => c.sig === sg)) configs.push({ sig: sg, overrides: m.iconOverrides || {} });
    }
    if (configs.length < 2) return null;
    const cur = sig(sel);
    const idx = Math.max(0, configs.findIndex((c) => c.sig === cur));
    const nameOf = (ov: Record<string, string>) => {
      const vals = Object.values(ov);
      const g = vals.length ? getCatalog()?.get(vals[0]) : null;
      return g ? g.name : 'Original';
    };
    return { idx, count: configs.length, label: nameOf(configs[idx].overrides) };
  }, [selectedIds, nodes, bumpIconCatalogV]);

  const [swapTarget, setSwapTarget] = useState<SwapTarget | null>(null);
  const handleSwapIconPick = useCallback((entry: IconGeom & { brand?: import('./services/iconify').BrandIconData }) => {
    if (!swapTarget) return;
    if (swapTarget.kind === 'path') {
      commitNodes(
        nodes.map((n) => (n.id === swapTarget.nodeId ? { ...n, anchors: entry.anchors, name: entry.name, iconId: entry.id } : n)),
        `Swapped icon to ${entry.name}`
      );
    } else if (swapTarget.kind === 'atom') {
      const n0 = nodes.find((x) => x.id === swapTarget.nodeId);
      if (!n0) { setSwapTarget(null); return; }
      const value = entry.brand ? entry.brand.ic : entry.id;
      if ((n0 as { srcSource?: string }).srcSource) {
        commitNodes(
          nodes.map((n) => (n.id === n0.id ? { ...n, iconOverrides: { ...(n.iconOverrides || {}), [swapTarget.iconName]: entry.brand || entry.id } } : n)),
          `Swapped icon to ${entry.name}`
        );
      } else {
        const cur = ((n0 as { atomEdits?: Record<string, unknown> }).atomEdits || {}) as Record<string, unknown>;
        commitNodes(
          nodes.map((n) => (n.id === n0.id ? {
            ...n,
            iconOverrides: entry.brand ? { ...(n.iconOverrides || {}), [value]: entry.brand } : n.iconOverrides,
            atomEdits: { ...cur, [swapTarget.atomId]: { ...(cur[swapTarget.atomId] || {}), icon: value } },
          } : n)),
          `Swapped icon to ${entry.name}`
        );
      }
    } else {
      const value = entry.brand ? entry.brand : entry.id;
      commitNodes(
        nodes.map((n) => (n.id === swapTarget.nodeId ? { ...n, iconOverrides: { ...(n.iconOverrides || {}), [swapTarget.iconName]: value } } : n)),
        `Swapped block icon to ${entry.name}`
      );
    }
    setSwapTarget(null);
  }, [swapTarget, nodes, commitNodes]);

  const handleDelete = useCallback(() => {
    if (selectedIds.length === 0) return;
    const count = selectedIds.length;
    const next = nodes.filter((n) => !selectedIds.includes(n.id));
    setSelectedIds([]);
    commitNodes(next, `Deleted ${count} object(s)`);
  }, [selectedIds, nodes, commitNodes]);

  const handleUpdateNode = useCallback(
    (id: string, patch: Partial<SceneNode>, commit = false) => {
      const next = nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
      if (commit) {
        commitNodes(next);
      } else {
        setNodes(next);
      }
    },
    [nodes, commitNodes]
  );

  const handleOpenSource = useCallback((id: string) => {
    setActiveSheet(null);
    setSourceFor(id);
  }, []);

  const handleApplySource = useCallback((id: string, text: string) => {
    handleUpdateNode(id, { srcSource: text }, true);
    setSourceFor(null);
    announce('Applied: the block re-rendered from its own source');
  }, [handleUpdateNode, announce]);

  const handleResetSource = useCallback((id: string) => {
    handleUpdateNode(id, { srcSource: undefined }, true);
    setSourceFor(null);
    announce("Source reset to the block's original");
  }, [handleUpdateNode, announce]);

  const handleBooleanOp = useCallback(
    (op: BooleanOp) => {
      if (selectedIds.length < 2) {
        announce('Select at least 2 overlapping shapes for Pathfinder');
        return;
      }
      const selectedList = nodes.filter((n) => selectedIds.includes(n.id));
      let acc = selectedList[0];
      for (let i = 1; i < selectedList.length; i++) {
        const merged = performBooleanOp(acc, selectedList[i], op);
        if (!merged) {
          announce(`Pathfinder ${op} produced an empty path`);
          return;
        }
        acc = merged;
      }
      const remaining = nodes.filter((n) => !selectedIds.includes(n.id));
      const next = [...remaining, acc];
      setSelectedIds([acc.id]);
      commitNodes(next, `Pathfinder ${op} applied`);
    },
    [selectedIds, nodes, commitNodes, announce]
  );

  const handleApplyTokens = useCallback(
    (nextTokens: DesignTokens) => {
      setTokens(nextTokens);
      setActiveColor(nextTokens.primary);
      const rethemed = applyTokensToScene(nodes, nextTokens);
      commitNodes(rethemed, `Applied ${nextTokens.name} tokens`);
    },
    [nodes, commitNodes]
  );

  /* Kit drops land where the user is looking: the center of the VISIBLE
     board area (phone chrome excluded), not the artboard's geometric
     center, which at phone widths maps off-screen. Reads the live camera
     transform off the canvas so the drop point matches what is actually
     rendered; falls back to the viewport-state math if it cannot. */
  const dropZone = useCallback(() => {
    const svg = typeof document !== 'undefined' ? document.getElementById('board-svg') : null;
    const cam = typeof document !== 'undefined' ? document.getElementById('camera-g') : null;
    const r = svg ? svg.getBoundingClientRect() : null;
    const nums = cam && r ? (cam.getAttribute('transform')?.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number) : [];
    const useCam = !!(r && r.width > 0 && nums.length >= 5 && nums[2] > 0.01);
    const cw = r && r.width > 0 ? r.width : window.innerWidth;
    const ch = r && r.height > 0 ? r.height : window.innerHeight;
    const T = (r ? r.left : 0) + (useCam ? nums[0] : cw / 2 + viewport.panX);
    const Ty = (r ? r.top : 0) + (useCam ? nums[1] : ch / 2 + viewport.panY);
    const z = useCam ? nums[2] : viewport.zoom;
    /* The camera's second translate is the NEGATED artboard center. */
    const cx = useCam ? -nums[3] : artboard.x + artboard.width / 2;
    const cy = useCam ? -nums[4] : artboard.y + artboard.height / 2;
    const toBoard = (sx: number, sy: number) => ({ x: (sx - T) / z + cx, y: (sy - Ty) / z + cy });
    const margin = 34;
    const yTop = Math.min(128, ch * 0.2);
    const yBottom = Math.max(ch - 206, ch * 0.6);
    const tl = toBoard((r ? r.left : 0) + margin, (r ? r.top : 0) + yTop);
    const br = toBoard((r ? r.left : 0) + cw - margin, (r ? r.top : 0) + yBottom);
    const center = toBoard((r ? r.left : 0) + cw / 2, (r ? r.top : 0) + (yTop + yBottom) / 2);
    return { center, keepVisible: { x1: tl.x, y1: tl.y, x2: br.x, y2: br.y } };
  }, [viewport.panX, viewport.panY, viewport.zoom, artboard.x, artboard.y, artboard.width, artboard.height]);

  /* Drop-as-default (Phase 2 item 1): a blocks.so block lands already lifted
     into real editable pieces. The raw block node is used only to compute
     placement and size; it is never committed, so the block frame and ATOMS
     chip never appear and no Lift button is needed. The offscreen iframe
     mirrors the live block frame exactly (NAT_W x NAT_H, same chrome strip)
     so the lift matches the proven spike. If the lift cannot run, the raw
     block lands instead so a drop never loses the piece. */
  const liftDropBs = useCallback(
    (block: BenchoBlock, center: { x: number; y: number }, keepVisible?: { x1: number; y1: number; x2: number; y2: number }) => {
      const raw = placeClearOf(nodesRef.current, buildBlockssoNodes(tokens, center, block), keepVisible);
      const target = raw[0];
      if (!target) return;
      const bsSlug = block.id.replace(/^bs-/, '');
      const host = document.createElement('div');
      host.setAttribute('aria-hidden', 'true');
      host.style.cssText = 'position:fixed;left:-20000px;top:0;width:560px;height:380px;pointer-events:none;overflow:hidden;';
      const ifr = document.createElement('iframe');
      ifr.setAttribute('title', 'ink lift probe');
      ifr.style.cssText = `width:${NAT_W}px;height:${NAT_H}px;border:0;display:block;`;
      ifr.src = `${import.meta.env.BASE_URL}blocksso/${bsSlug}.html`;
      host.appendChild(ifr);
      document.body.appendChild(host);
      void (async () => {
        try {
          await new Promise<void>((res) => {
            ifr.addEventListener('load', () => res(), { once: true });
            window.setTimeout(res, 6000);
          });
          const doc = ifr.contentDocument;
          if (!doc || !doc.body) throw new Error('block doc missing');
          /* the same chrome strip the live block frame applies, so layout
             metrics match the rendered block */
          if (!doc.getElementById('lk-strip')) {
            const st = doc.createElement('style');
            st.id = 'lk-strip';
            st.textContent = STRIP_CSS;
            (doc.head || doc.documentElement).appendChild(st);
            const st2 = doc.createElement('style');
            st2.id = 'lk-strip-bg';
            st2.textContent = BG_STRIP_CSS;
            (doc.head || doc.documentElement).appendChild(st2);
          }
          /* blocksso pages paint the body directly (#root is optional). The
             block's own script populates the root AFTER load, so a fixed wait
             can lift an empty shell: poll until the painted root has real
             height, then lift. */
          const rootEl = (doc.querySelector('#root') as HTMLElement) || doc.body;
          let painted = false;
          for (let i = 0; i < 40; i++) {
            if (rootEl.getBoundingClientRect().height > 8) { painted = true; break; }
            await new Promise((r) => window.setTimeout(r, 120));
          }
          if (!painted) throw new Error('block never painted');
          try { await doc.fonts.ready; } catch { /* ignore */ }
          await new Promise((r) => window.setTimeout(r, 120));
          /* the block's own script keeps working after paint: chat blocks
             stream their answers in and autoscroll the message list, so a
             lift fired early freezes half-typed text. Wait for the page to go
             quiet: sample a layout signature until it holds steady. */
          const signature = () => JSON.stringify([
            rootEl.getBoundingClientRect().height,
            doc.body.innerText.length,
            ...Array.from(doc.querySelectorAll('*'))
              .filter((e) => e.scrollHeight > (e.clientHeight || 0) + 2)
              .map((e) => e.scrollHeight + ':' + e.scrollTop),
          ]);
          let lastSig = signature();
          let stable = 0;
          for (let i = 0; i < 96 && stable < 12; i++) {
            await new Promise((r) => window.setTimeout(r, 250));
            const sig = signature();
            if (sig === lastSig) stable += 1; else { stable = 0; lastSig = sig; }
          }
          const res = liftFromIframe(ifr, bsSlug, target.width);
          if (!res || !res.nodes.length) throw new Error('lift produced no nodes');
          const sc = res.sc;
          const placed = scaleNodes(res.nodes, sc, target.x + res.offX * sc, target.y + res.offY * sc);
          commitNodes([...nodesRef.current, ...placed], `Dropped ${block.name} as editable pieces`);
          /* the pieces land unselected: the drop should look like the block simply arrived as itself */
          setSelectedIds([]);
        } catch (e) {
          console.warn('drop lift fallback:', (e as Error)?.message || String(e));
          commitNodes([...nodesRef.current, ...raw], `Added ${block.name} to board`);
          setSelectedIds(raw.map((c) => c.id));
        } finally {
          host.remove();
        }
      })();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tokens, commitNodes, setSelectedIds]
  );

  const handleDropBencho = useCallback(
    (blockId: string) => {
      const block = BENCHO_BLOCKS.find((b) => b.id === blockId);
      if (!block) return;
      const { center, keepVisible } = dropZone();
      if (block.kind === 'bs') {
        if (window.innerWidth < 768) setActiveSheet(null);
        liftDropBs(block, center, keepVisible);
        return;
      }
      if (block.kind === 'be') {
        const createdBu = placeClearOf(nodes, buildBeuiNodes(tokens, center, block), keepVisible);
        commitNodes([...nodes, ...createdBu], `Added ${block.name} to board`);
        setSelectedIds(createdBu.map((c) => c.id));
        if (window.innerWidth < 768) setActiveSheet(null);
        return;
      }
      const created = placeClearOf(nodes, buildBenchoNodes(tokens, center, block), keepVisible);
      commitNodes([...nodes, ...created], `Added ${block.name} to board`);
      setSelectedIds(created.map((c) => c.id));
      if (window.innerWidth < 768) {
        setActiveSheet(null);
      }
    },
    [artboard, tokens, nodes, commitNodes, dropZone, liftDropBs]
  );

  /* Bridge spike (Phase 2 item 1): lift a blocks.so block into true editable parts. */
  useEffect(() => {
    (window as unknown as { __inkLift?: (slug?: string, opts?: { select?: boolean }) => string }).__inkLift = (slug?: string, opts?: { select?: boolean }) => {
      const isBs = (n: SceneNode) => Boolean((n as { bsId?: string }).bsId);
      const target = slug
        ? nodes.find((n) => isBs(n) && (n as { bsId?: string }).bsId === slug)
        : selectedIds.map((id) => nodes.find((n) => n.id === id)).find(isBs);
      if (!target) return 'no blocksso node selected';
      const bsSlug = (target as { bsId?: string }).bsId as string;
      const ifr = Array.from(document.querySelectorAll('iframe')).find(
        (f) => (f as HTMLIFrameElement).src.includes(`blocksso/${bsSlug}.html`),
      ) as HTMLIFrameElement | undefined;
      if (!ifr || !ifr.contentDocument || !ifr.contentDocument.body) return 'block iframe not ready';
      const res = liftFromIframe(ifr, bsSlug, target.width);
      if (!res || !res.nodes.length) return 'lift produced no nodes';
      const sc = res.sc;
      const placed = scaleNodes(res.nodes, sc, target.x + res.offX * sc, target.y + res.offY * sc);
      commitNodes([...nodes.filter((n) => n.id !== target.id), ...placed], `Lifted ${target.name} to editable parts`);
      if (opts?.select !== false) setSelectedIds(placed.map((p) => p.id));
      else setSelectedIds([]);
      const dump = placed.map((p) => ({ t: p.type, n: (p.name || '').slice(0, 20), x: p.x, y: p.y, w: p.width, h: p.height, fs: p.fontSize, sx: p.scaleX, ic: (p as { iconId?: string }).iconId, tx: (p.type === 'text' ? (p.text || '').slice(0, 18) : undefined) }));
      return `lifted ${placed.length} nodes, ${res.icons} icons, ${res.raw} raw, scale ${sc.toFixed(3)}|JSON|` + JSON.stringify(dump);
    };
    (window as unknown as { __inkDrop?: (blockId: string) => void }).__inkDrop = (blockId: string) => handleDropBencho(blockId);
    (window as unknown as { __inkNodes?: () => SceneNode[] }).__inkNodes = () => nodesRef.current;
  }, [nodes, selectedIds, commitNodes, setSelectedIds, handleDropBencho]);


  const handleDropDs = useCallback(
    (e: DsEntry) => {
      const { center, keepVisible } = dropZone();
      const natW = e.w || 600;
      const natH = e.h || 600;
      const ratio = natW / Math.max(1, natH);
      let w = Math.min(300, artboard.width - 40);
      let h = Math.round(w / Math.max(0.25, ratio));
      if (h < 64) { h = 64; w = Math.round(h * ratio); }
      const node = {
        id: uid('ds'),
        name: (e.name || 'Asset').slice(0, 42),
        type: 'image',
        x: Math.round(center.x - w / 2),
        y: Math.round(center.y - h / 2),
        width: w,
        height: h,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        fill: '#18181B',
        stroke: 'transparent',
        strokeWidth: 0,
        opacity: 1,
        blendMode: 'normal',
        visible: true,
        locked: false,
        cornerRadius: 8,
        imageUrl: e.url,
        effects: [],
      } as unknown as SceneNode;
      const created = placeClearOf(nodes, [node], keepVisible);
      commitNodes([...nodes, ...created], `Dropped ${e.name}`);
      setSelectedIds(created.map((c) => c.id));
      announce(`Dropped ${e.name}`);
      if (window.innerWidth < 768) setDsOpen(false);
    },
    [artboard, nodes, commitNodes, dropZone]
  );

  const placeClearOf = useCallback(
    (existing: SceneNode[], created: SceneNode[], keepVisible?: { x1: number; y1: number; x2: number; y2: number }): SceneNode[] => {
      if (!created.length) return created;
      const box = (ns: SceneNode[]) => {
        const x1 = Math.min(...ns.map((n) => n.x));
        const y1 = Math.min(...ns.map((n) => n.y));
        const x2 = Math.max(...ns.map((n) => n.x + n.width));
        const y2 = Math.max(...ns.map((n) => n.y + n.height));
        return { x1, y1, x2, y2 };
      };
      const hit = (b: { x1: number; y1: number; x2: number; y2: number }) =>
        existing.some((n) => n.x < b.x2 - 8 && n.x + n.width > b.x1 + 8 && n.y < b.y2 - 8 && n.y + n.height > b.y1 + 8);
      const step = 64;
      const fits = (b: { x1: number; y1: number; x2: number; y2: number }) =>
        !keepVisible ||
        (b.x1 >= keepVisible.x1 + 2 && b.y1 >= keepVisible.y1 + 2 && b.x2 <= keepVisible.x2 - 2 && b.y2 <= keepVisible.y2 - 2);
      const offs: Array<{ dx: number; dy: number }> = [];
      for (let c = -12; c <= 12; c++) {
        for (let rw = -16; rw <= 16; rw++) offs.push({ dx: c * step, dy: rw * step });
      }
      offs.sort(
        (a, b) =>
          Math.max(Math.abs(a.dx), Math.abs(a.dy)) - Math.max(Math.abs(b.dx), Math.abs(b.dy)) ||
          a.dx * a.dx + a.dy * a.dy - (b.dx * b.dx + b.dy * b.dy) ||
          a.dy - b.dy ||
          a.dx - b.dx
      );
      let fallback: SceneNode[] | null = null;
      for (const o of offs) {
        const moved = created.map((n) => ({ ...n, x: n.x + o.dx, y: n.y + o.dy }));
        const b = box(moved);
        if (hit(b)) continue;
        if (fits(b)) return moved;
        if (!fallback) fallback = moved;
      }
      /* Nothing fits the visible band cleanly (a block larger than the band,
         or every fitting spot is taken): fall back to the clearest spot, then
         clamp it into the band so the block stays as visible as possible. */
      const clampInto = (ns: SceneNode[]) => {
        if (!keepVisible) return ns;
        const b = box(ns);
        const bw = keepVisible.x2 - keepVisible.x1;
        const bh = keepVisible.y2 - keepVisible.y1;
        /* A block wider or taller than the band can't be pushed inside; center
           its overflow on the band instead of pinning one edge off-screen. */
        const sx = b.x2 - b.x1 > bw
          ? (keepVisible.x1 + keepVisible.x2) / 2 - (b.x1 + b.x2) / 2
          : b.x1 < keepVisible.x1 ? keepVisible.x1 - b.x1 : b.x2 > keepVisible.x2 ? keepVisible.x2 - b.x2 : 0;
        const sy = b.y2 - b.y1 > bh
          ? (keepVisible.y1 + keepVisible.y2) / 2 - (b.y1 + b.y2) / 2
          : b.y1 < keepVisible.y1 ? keepVisible.y1 - b.y1 : b.y2 > keepVisible.y2 ? keepVisible.y2 - b.y2 : 0;
        return sx || sy ? ns.map((n) => ({ ...n, x: n.x + sx, y: n.y + sy })) : ns;
      };
      return clampInto(fallback ?? created);
    },
    []
  );

  const handleDropCatalogue = useCallback(
    (kitId: CatalogueKitId, item: CatalogueItem) => {
      const { center, keepVisible } = dropZone();
      const created = placeClearOf(nodes, buildCatalogueNodes(tokens, center, kitId, item), keepVisible);
      commitNodes([...nodes, ...created], `Added ${item.name} to board`);
      setSelectedIds(created.map((c) => c.id));
      if (window.innerWidth < 768) {
        setActiveSheet(null);
      }
    },
    [artboard, tokens, nodes, commitNodes, dropZone]
  );

  /* Live mirror of the nodes array: the mounted LandingKit page reports its
     atoms asynchronously, so handlers below must always read fresh state. */
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  /* Landkit Blocks and Interfaces land as EDITABLE GROUPS: the item page
     reports its atoms once, and the board swaps the live page for real nodes
     sharing one groupId. No embedded page, no demo backdrop, and every piece
     is a normal node the inspector can edit. */
  const handleMaterializeLk = useCallback(
    (nodeId: string, atoms: AtomInfo[]) => {
      const src = nodesRef.current.find((n) => n.id === nodeId && n.lkExplode);
      if (!src || !atoms.length) return;
      const pieces = materializeLkAtoms(src, atoms);
      if (!pieces.length) return;
      commitNodes(
        [...nodesRef.current.filter((n) => n.id !== nodeId), ...pieces],
        `Fetched ${src.name} as editable group`
      );
      setSelectedIds(pieces.map((p) => p.id));
      announce(`${src.name} landed as an editable group`);
    },
    [commitNodes, announce]
  );

  const handleAtomPick = useCallback((nodeId: string, atomId: string | null, atom: BlockAtom | null) => {
    if (nodeId && atomId && atom) {
      setAtomPick({ nodeId, atomId, atom });
      setActiveSheet('inspector');
    } else setAtomPick(null);
  }, []);

  const handleNaturalSize = useCallback((nodeId: string, natH: number) => {
    setNodes((prev) => {
      const n = prev.find((q) => q.id === nodeId);
      if (!n || !(n.lkSlug || (n as { bsId?: string }).bsId || (n as { buId?: string }).buId)) return prev;
      const h = Math.round(natH * (n.width / 520));
      if (Math.abs(h - n.height) <= 4) return prev;
      const next = prev.map((q) => (q.id === nodeId ? { ...q, height: h } : q));
      queueMicrotask(() => commitNodes(next, 'Fit block to content', prev));
      return next;
    });
  }, [commitNodes]);

  // Source-rail lands: the harness posts the rewritten source back after each
  // edit; persist it on the node (the edit IS the source now) and clear the
  // transient edit transport. An empty src means the source failed to mount.
  const handleSourceEdit = useCallback((nodeId: string, src: string) => {
    commitNodes(
      nodesRef.current.map((n) => {
        if (n.id !== nodeId) return n;
        if (!src) return { ...n, srcSource: undefined };
        return { ...n, srcSource: src, atomEdits: {} };
      }),
      src ? 'Block edit written into source' : 'Source render failed, reverted'
    );
  }, [commitNodes]);

  const handleAtomEdit = useCallback((nodeId: string, atomId: string, patch: { css?: Record<string, string>; text?: string; icon?: string; src?: string }) => {
    const src = nodesRef.current.find((n) => n.id === nodeId);
    if (!src) return;
    // Source-rail nodes: icon swaps ride the node's iconOverrides (the harness
    // re-applies them after every mount), not the source itself.
    if ((src as { srcSource?: string }).srcSource && patch.icon !== undefined) {
      const iconName = atomPick && atomPick.nodeId === nodeId && atomPick.atomId === atomId
        ? (atomPick.atom as { iconName?: string }).iconName
        : undefined;
      if (iconName) {
        const prev = ((src as { iconOverrides?: Record<string, string> }).iconOverrides || {}) as Record<string, string>;
        const nextOv = { ...prev };
        if (patch.icon) nextOv[iconName] = patch.icon; else delete nextOv[iconName];
        commitNodes(
          nodesRef.current.map((n) => (n.id === nodeId ? { ...n, iconOverrides: nextOv } : n)),
          patch.icon ? 'Swapped block icon' : 'Restored block icon'
        );
        if (atomPick && atomPick.nodeId === nodeId) setAtomPick({ ...atomPick, atom: { ...atomPick.atom } });
        return;
      }
    }
    const cur = ((src as { atomEdits?: Record<string, unknown> }).atomEdits || {}) as Record<string, unknown>;
    const prevEdit = (cur[atomId] || {}) as { css?: Record<string, string>; text?: string; icon?: string; src?: string };
    const next: Record<string, unknown> = { ...cur, [atomId]: { ...prevEdit, ...patch } };
    commitNodes(
      nodesRef.current.map((n) => (n.id === nodeId ? { ...n, atomEdits: next } : n)),
      'Edited block piece'
    );
    if (atomPick && atomPick.nodeId === nodeId) setAtomPick({ ...atomPick, atom: { ...atomPick.atom } });
  }, [commitNodes, atomPick]);

  const handleGroupSel = useCallback(() => {
    if (selectedIds.length < 2) return;
    const gid = 'grp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    commitNodes(nodesRef.current.map((n) => (selectedIds.includes(n.id) ? { ...n, groupId: gid } : n)), 'Grouped selection');
    announce('Grouped selection');
  }, [selectedIds, commitNodes, announce]);

  const handleUngroupSel = useCallback(() => {
    if (!selectedIds.length) return;
    const has = nodesRef.current.some((n) => selectedIds.includes(n.id) && n.groupId);
    if (!has) return;
    commitNodes(nodesRef.current.map((n) => (selectedIds.includes(n.id) ? { ...n, groupId: undefined } : n)), 'Ungrouped selection');
    announce('Ungrouped selection');
  }, [selectedIds, commitNodes, announce]);

  const handleLayersAddLayer = useCallback(() => {
    const w = 112;
    const h = 112;
    const raw: SceneNode = {
      id: uid('rect'),
      name: 'Rectangle',
      type: 'rect',
      x: Math.round(artboard.width / 2 - w / 2),
      y: Math.round(artboard.height / 2 - h / 2),
      width: w,
      height: h,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      fill: activeColor,
      stroke: 'transparent',
      strokeWidth: 0,
      opacity: 1,
      blendMode: 'normal',
      visible: true,
      locked: false,
      cornerRadius: 8,
      sides: 6,
      pointsCount: 5,
      innerRadius: 0.45,
      closed: true,
      effects: [],
      keyframes: {},
      staggerMs: 0,
    };
    const created: SceneNode = { ...raw, anchors: nodeToAnchors(raw).anchors };
    commitNodes([...nodesRef.current, created], 'Added Rectangle to board');
    setSelectedIds([created.id]);
    announce('Added Rectangle to board');
  }, [artboard, activeColor, commitNodes, announce]);

  const handleDropKit = useCallback(
    (kitId: string) => {
      const kit = KIT_CATALOG.find((k) => k.id === kitId);
      if (!kit) return;
      const { center, keepVisible } = dropZone();
      const created = placeClearOf(nodes, kit.buildNodes(tokens, center), keepVisible);
      commitNodes([...nodes, ...created], `Added ${kit.name} to board`);
      setSelectedIds(created.map((c) => c.id));
      // blocks.so / beUI blocks drop straight onto the source rail so every
      // block lands editable: fetch its public source and render from that.
      created.forEach((n) => {
        const buId = (n as { buId?: string }).buId;
        const bsId = (n as { bsId?: string }).bsId;
        if (!buId && !bsId) return;
        const url = `${import.meta.env.BASE_URL}${buId ? `beui-src/${buId}` : `blocksso/src/${bsId}`}.txt`;
        void (async () => {
          try {
            const r = await fetch(url);
            if (!r.ok) return;
            const txt = await r.text();
            commitNodes(nodesRef.current.map((m) => (m.id === n.id && !(m as { srcSource?: string }).srcSource ? { ...m, srcSource: txt } : m)), 'Block renders from its source');
          } catch { /* keep built render */ }
        })();
      });
      if (window.innerWidth < 768) {
        setActiveSheet(null);
      }
    },
    [artboard, tokens, nodes, commitNodes, dropZone]
  );

  const handleZoomToFit = useCallback(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight - 120;
    const fitZoom = clamp(Math.min((vw - 24) / artboard.width, (vh - 40) / artboard.height), 0.45, 2.2);
    setViewport({ panX: 0, panY: 0, zoom: fitZoom, rotation: 0 });
    announce('Zoomed to fit board');
  }, [artboard.width, artboard.height, announce]);

  const handleZoomToSelection = useCallback(() => {
    const sel = nodes.filter((n) => selectedIds.includes(n.id));
    if (sel.length === 0) {
      handleZoomToFit();
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of sel) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    const bw = Math.max(40, maxX - minX);
    const bh = Math.max(40, maxY - minY);
    const cx = (minX + maxX) / 2 - (artboard.x + artboard.width / 2);
    const cy = (minY + maxY) / 2 - (artboard.y + artboard.height / 2);
    const targetZoom = clamp(Math.min((window.innerWidth * 0.65) / bw, (window.innerHeight * 0.55) / bh), 0.5, 3);
    setViewport({
      panX: -cx * targetZoom,
      panY: -cy * targetZoom,
      zoom: targetZoom,
      rotation: 0,
    });
    announce('Zoomed to selection');
  }, [nodes, selectedIds, artboard.width, artboard.height, handleZoomToFit, announce]);

  // ---- Multi-board handlers (phone mobile-first shell) ---------------------

  /** Loads a board snapshot into studio state and makes it active. Never
   * saves the outgoing board: switchBoard saves first, so deleting the
   * active board can't resurrect its snapshot through a re-save. */
  const hydrateBoard = useCallback((id: string) => {
    const snap = boardCloud.localSnapshot(id);
    if (snap) {
      if (snap.nodes) setNodes(snap.nodes as unknown as SceneNode[]);
      const mergedBase: Artboard = snap.artboard
        ? ({ ...ARTBOARD_PRESETS[0], ...(snap.artboard as object) } as Artboard)
        : { ...ARTBOARD_PRESETS[0] };
      const list = sanitizeArtboards((snap as { artboards?: unknown }).artboards, mergedBase);
      setArtboards(list);
      setActiveArtboardId(list[0].id);
      if (snap.tokens) setTokens((prev) => ({ ...prev, ...(snap.tokens as object) }));
      if (snap.motion) setMotion((prev) => ({ ...prev, ...(snap.motion as object), isPlaying: false }));
    } else {
      setNodes([]);
      const fresh: Artboard = { ...ARTBOARD_PRESETS[0] };
      setArtboards([fresh]);
      setActiveArtboardId(fresh.id);
    }
    setSelectedIds([]);
    undoStackRef.current = [];
    redoStackRef.current = [];
    activeBoardIdRef.current = id;
    setActiveBoardId(id);
    boardCloud.setLastOpenId(id);
    // Cloud upgrade-if-newer, same rule as boot hydration. preSaved guards
    // against clobbering edits made while the cloud round trip was in air.
    const preSaved = boardCloud.localSnapshot(id)?.savedAt ?? 0;
    boardCloud.load(id).then((cloud) => {
      if (!cloud || activeBoardIdRef.current !== id) return;
      if ((cloud.savedAt ?? 0) <= preSaved) return;
      if (cloud.nodes) setNodes(cloud.nodes as unknown as SceneNode[]);
      const cloudAbs = (cloud as { artboards?: unknown }).artboards;
      if (cloud.artboard || Array.isArray(cloudAbs)) {
        const mergedBase: Artboard = cloud.artboard
          ? ({ ...ARTBOARD_PRESETS[0], ...(cloud.artboard as object) } as Artboard)
          : { ...ARTBOARD_PRESETS[0] };
        const list = sanitizeArtboards(cloudAbs, mergedBase);
        setArtboards(list);
        setActiveArtboardId((curId) => (list.some((a) => a.id === curId) ? curId : list[0].id));
      }
      if (cloud.tokens) setTokens((prev) => ({ ...prev, ...(cloud.tokens as object) }));
      if (cloud.motion) setMotion((prev) => ({ ...prev, ...(cloud.motion as object), isPlaying: false }));
    }).catch(() => {});
  }, []);

  const switchBoard = useCallback((id: string, nav: 'boards' | 'canvas') => {
    const from = activeBoardIdRef.current;
    if (id !== from) {
      const cur = latestRef.current;
      boardCloud.save(from, {
        nodes: JSON.parse(JSON.stringify(cur.nodes)),
        artboard: { ...cur.artboard },
        artboards: JSON.parse(JSON.stringify(cur.artboards)),
        tokens: { ...cur.tokens },
        motion: { durationMs: cur.motion.durationMs, loop: cur.motion.loop, cutOnMotion: cur.motion.cutOnMotion },
      });
      hydrateBoard(id);
    }
    setPhoneNav(nav);
  }, [hydrateBoard]);

  const handleSaveNow = useCallback(() => {
    const cur = latestRef.current;
    const id = activeBoardIdRef.current;
    boardCloud.save(id, {
      nodes: JSON.parse(JSON.stringify(cur.nodes)),
      artboard: { ...cur.artboard },
      artboards: JSON.parse(JSON.stringify(cur.artboards)),
      tokens: { ...cur.tokens },
      motion: { durationMs: cur.motion.durationMs, loop: cur.motion.loop, cutOnMotion: cur.motion.cutOnMotion },
    });
    boardCloud.saveNow();
    announce('Board saved');
  }, [announce]);

  const handleSaveAs = useCallback((name: string) => {
    const cur = latestRef.current;
    const id = `b${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
    boardCloud.save(id, {
      nodes: JSON.parse(JSON.stringify(cur.nodes)),
      artboard: { ...cur.artboard },
      artboards: JSON.parse(JSON.stringify(cur.artboards)),
      tokens: { ...cur.tokens },
      motion: { durationMs: cur.motion.durationMs, loop: cur.motion.loop, cutOnMotion: cur.motion.cutOnMotion },
    });
    boardCloud.upsertBoard({ id, name, createdAt: Date.now(), savedAt: Date.now(), w: cur.artboard.width, h: cur.artboard.height, boards: cur.artboards.length });
    setBoards(boardCloud.listBoards());
    hydrateBoard(id);
    announce(`Saved a copy as ${name}`);
  }, [announce, hydrateBoard]);

  const handleCreateBoard = useCallback(() => {
    const id = `b${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
    const taken = new Set(boardCloud.listBoards().map((b) => b.name));
    let name = 'Untitled board';
    let n = 2;
    while (taken.has(name)) { name = `Untitled board ${n++}`; }
    const ab = { id: 'ab-poster', name, x: 0, y: 0, width: 1080, height: 1080, background: 'transparent', radius: 16 } as Artboard;
    const cur = latestRef.current;
    boardCloud.save(id, {
      nodes: [],
      artboard: { ...ab },
      artboards: [{ ...ab }],
      tokens: { ...cur.tokens },
      motion: { durationMs: cur.motion.durationMs, loop: cur.motion.loop, cutOnMotion: cur.motion.cutOnMotion },
    });
    boardCloud.upsertBoard({ id, name, createdAt: Date.now(), savedAt: Date.now(), w: 1080, h: 1080, boards: 1 });
    setBoards(boardCloud.listBoards());
    setNodes([]);
    const freshList: Artboard[] = [{ ...ab }];
    artboardsRef.current = freshList;
    setArtboards(freshList);
    setActiveArtboardId(ab.id);
    setSelectedIds([]);
    undoStackRef.current = [];
    redoStackRef.current = [];
    activeBoardIdRef.current = id;
    setActiveBoardId(id);
    boardCloud.setLastOpenId(id);
    setPhoneNav('canvas');
    announce('New board started');
  }, [announce]);

  const handleRenameBoard = useCallback((id: string, name: string) => {
    const trimmed = name.trim().slice(0, 60);
    if (!trimmed) return;
    boardCloud.renameBoard(id, trimmed);
    setBoards(boardCloud.listBoards());
    announce('Board renamed');
  }, [announce]);

  const handleShareBoard = useCallback(async (id: string) => {
    const meta = boardCloud.listBoards().find((b) => b.id === id);
    const name = (meta?.name || 'Ink Studio board').trim();
    const safeName = name.replace(/[^\w\- ]+/g, '').trim() || 'board';
    const thumb = meta?.thumb;
    const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
    try {
      if (thumb && typeof nav.share === 'function') {
        const blob = await (await fetch(thumb)).blob();
        const file = new File([blob], `${safeName}.png`, { type: 'image/png' });
        if (!nav.canShare || nav.canShare({ files: [file] })) {
          await nav.share({ files: [file], title: name });
          announce('Board preview shared');
          return;
        }
      }
      if (thumb) {
        const a = document.createElement('a');
        a.href = thumb;
        a.download = `${safeName}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        announce('Board preview saved');
        return;
      }
      announce('Open the board once to build a preview');
    } catch {
      announce('Share closed');
    }
  }, [announce]);

  const handleDeleteBoard = useCallback(async (id: string) => {
    const meta = boardCloud.listBoards().find((b) => b.id === id);
    boardCloud.deleteBoard(id);
    const remaining = boardCloud.listBoards();
    setBoards(remaining);
    if (activeBoardIdRef.current === id) {
      if (remaining.length > 0) {
        hydrateBoard(remaining[0].id);
      } else {
        // Last board deleted: recreate one blank board so the list never
        // opens empty, and make it active without leaving the boards screen.
        const nid = `b${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
        const ab = { id: 'ab-poster', name: 'My first board', x: 0, y: 0, width: 1080, height: 1080, background: 'transparent', radius: 16 } as Artboard;
        const cur = latestRef.current;
        boardCloud.save(nid, {
          nodes: [],
          artboard: { ...ab },
          artboards: [{ ...ab }],
          tokens: { ...cur.tokens },
          motion: { durationMs: cur.motion.durationMs, loop: cur.motion.loop, cutOnMotion: cur.motion.cutOnMotion },
        });
        boardCloud.upsertBoard({ id: nid, name: 'My first board', createdAt: Date.now(), savedAt: Date.now(), w: 1080, h: 1080, boards: 1 });
        setBoards(boardCloud.listBoards());
        hydrateBoard(nid);
      }
    }
    announce(meta ? `Deleted ${meta.name}` : 'Board deleted');
  }, [announce, hydrateBoard]);

  const handleAddArtboard = useCallback(() => {
    const prev = artboardsRef.current;
    if (prev.length >= 12) {
      announce('Artboard limit reached');
      return;
    }
    const act = prev.find((a) => a.id === activeArtboardIdRef.current) ?? prev[0];
    const rightmost = prev.reduce((m, a) => Math.max(m, a.x + a.width), act.x + act.width);
    const ab: Artboard = {
      id: `ab-${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`,
      name: `My ${prev.length + 1}`,
      x: rightmost + 24,
      y: act.y,
      width: act.width,
      height: act.height,
      background: 'transparent',
      radius: act.radius ?? 16,
    };
    const next = [...prev, ab];
    artboardsRef.current = next;
    setArtboards(next);
    setActiveArtboardId(ab.id);
    setViewport((vp) => ({ ...vp, panX: 0, panY: 16 }));
    setArtboardPanelId(ab.id);
    announce(`Added ${ab.name}`);
  }, [announce]);

  const handleDeleteArtboard = useCallback((id: string) => {
    const prev = artboardsRef.current;
    if (prev.length <= 1) {
      announce('A board needs at least one artboard');
      return;
    }
    const idx = prev.findIndex((a) => a.id === id);
    if (idx < 0) return;
    const next = prev.filter((a) => a.id !== id);
    artboardsRef.current = next;
    setArtboards(next);
    if (id === activeArtboardIdRef.current) {
      const neighbor = next[Math.max(0, idx - 1)];
      setActiveArtboardId(neighbor.id);
      setViewport((vp) => ({ ...vp, panX: 0, panY: 16 }));
    }
    setArtboardPanelId(null);
    announce('Deleted artboard');
  }, [announce]);

  const handleUpdateArtboard = useCallback((id: string, patchArtboard: Partial<Artboard>) => {
    setArtboards((prev) => prev.map((a) => (a.id === id ? { ...a, ...patchArtboard } : a)));
  }, []);

  const handleOpenArtboardOptions = useCallback((id: string) => {
    setArtboardPanelId(id);
    if (id !== activeArtboardIdRef.current) {
      setActiveArtboardId(id);
      setViewport((vp) => ({ ...vp, panX: 0, panY: 16 }));
    }
  }, []);

  const handleSharePoster = useCallback(async () => {
    try {
      const png = await exportPosterBlob(artboard);
      const file = new File([png], `${artboard.name || 'board'}-poster.png`, { type: 'image/png' });
      const navAny = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (navAny.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: artboard.name });
        announce('Poster shared');
      } else {
        await exportPoster({ artboard });
        announce('Sharing unavailable; poster downloaded');
      }
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return;
      announce(`Share failed: ${e instanceof Error ? e.message : 'unknown'}`);
    }
  }, [artboard, announce]);

  const handleZoomOut = useCallback(() => {
    setViewport((v) => ({ ...v, zoom: clamp(v.zoom * 0.8, 0.1, 8) }));
  }, []);

  const handleZoomIn = useCallback(() => {
    setViewport((v) => ({ ...v, zoom: clamp(v.zoom * 1.25, 0.1, 8) }));
  }, []);

  // Fit artboard nicely on initial mount
  useEffect(() => {
    handleZoomToFit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Google sign-in state (studio settings menu row)
  const [authUser, setAuthUser] = useState<{ name: string; isGoogle: boolean } | null>(null);
  useEffect(() => boardCloud.onUser(setAuthUser), []);
  useEffect(
    () =>
      boardCloud.onAuthError((code) => {
        const msg =
          code === 'auth/operation-not-allowed'
            ? "Google sign-in isn't enabled in the Firebase project yet (Console > Authentication > Sign-in method)."
            : code === 'auth/unauthorized-domain'
              ? 'This site needs to be added to the Firebase authorized domains list.'
              : code === 'auth/popup-blocked'
                ? 'The sign-in window was blocked. Allow popups and try again.'
                : code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
                  ? 'Sign-in was cancelled.'
                  : code === 'auth/network-request-failed'
                    ? 'Network hiccup during sign-in. Try again.'
                    : code === 'auth/redirect-failed'
                      ? "Google sign-in didn't complete. The project's Google provider may not be enabled yet."
                      : code === 'auth/offline'
                        ? 'Sign-in needs a connection.'
                        : `Google sign-in failed (${code}).`;
        announce(msg);
      }),
    [announce],
  );
  const handleStudioSignIn = useCallback(() => {
    // Failures announce themselves through onAuthError with the real reason.
    void boardCloud.signIn();
  }, []);
  const handleStudioSignOut = useCallback(() => { boardCloud.signOut(); }, []);

  // Board persistence + cloud sync (sanctioned Firebase deviation)
  const hydratedRef = useRef(false);
  const editedRef = useRef(false);
  const firstRunRef = useRef(true);
  useEffect(() => {
    let cancelled = false;
    boardCloud.load(INITIAL_BOARD_ID).then((saved) => {
      if (cancelled) return;
      if (saved && !editedRef.current) {
        if (saved.nodes) setNodes(saved.nodes as unknown as SceneNode[]);
        if (saved.artboard) setArtboard((prev) => ({ ...prev, ...(saved.artboard as object) }));
        const savedAbs = (saved as { artboards?: unknown }).artboards;
        if (Array.isArray(savedAbs)) {
          const list = sanitizeArtboards(savedAbs, { ...ARTBOARD_PRESETS[0], ...(saved.artboard as object) } as Artboard);
          setArtboards(list);
          setActiveArtboardId((curId) => (list.some((a) => a.id === curId) ? curId : list[0].id));
        }
        if (saved.tokens) setTokens((prev) => ({ ...prev, ...(saved.tokens as object) }));
        if (saved.motion) setMotion((prev) => ({ ...prev, ...(saved.motion as object), isPlaying: false }));
      }
      hydratedRef.current = true;
    }).catch(() => {
      hydratedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const motionSettingsKey = `${motion.durationMs}|${motion.loop}|${motion.cutOnMotion}`;
  useEffect(() => {
    if (firstRunRef.current) {
      firstRunRef.current = false;
      return;
    }
    editedRef.current = true;
    if (!hydratedRef.current) return;
    const t = window.setTimeout(() => {
      const id = activeBoardIdRef.current;
      boardCloud.save(id, {
        nodes: JSON.parse(JSON.stringify(nodes)),
        artboard: { ...artboard },
        artboards: JSON.parse(JSON.stringify(artboards)),
        tokens: { ...tokens },
        motion: { durationMs: motion.durationMs, loop: motion.loop, cutOnMotion: motion.cutOnMotion },
      });
      boardCloud.upsertBoard({
        id,
        name: artboards[0].name,
        savedAt: Date.now(),
        w: artboard.width,
        h: artboard.height,
        boards: artboards.length,
        thumb: renderBoardThumb(nodes, artboard, { size: 120, bg: '#1B1B22' }),
      });
      setBoards(boardCloud.listBoards());
    }, 900);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, artboards, artboard, tokens, motionSettingsKey]);

  // 60fps Motion Engine Playback Loop
  useEffect(() => {
    if (!motion.isPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setMotion((prev) => {
        if (!prev.isPlaying) return prev;
        let nextTime = prev.currentTimeMs + (reducedMotion ? dt * 0.25 : dt);
        if (prev.cutOnMotion) {
          const step = 1000 / 12;
          nextTime = Math.floor(nextTime / step) * step + (dt > step ? 0 : dt);
        }
        if (nextTime >= prev.durationMs) {
          nextTime = prev.loop ? nextTime % prev.durationMs : prev.durationMs;
        }
        return { ...prev, currentTimeMs: nextTime };
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [motion.isPlaying, reducedMotion]);

  // Secondary Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicate();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDelete();
      } else if (e.key.toLowerCase() === 'v') {
        setActiveTool('select');
      } else if (e.key.toLowerCase() === 'a') {
        setActiveTool('direct_select');
      } else if (e.key.toLowerCase() === 'p') {
        setActiveTool('pen');
      } else if (e.key.toLowerCase() === 'r') {
        setActiveTool('rect');
      } else if (e.key.toLowerCase() === 'o') {
        setActiveTool('ellipse');
      } else if (e.key.toLowerCase() === 'l') {
        setActiveTool('line');
      } else if (e.key.toLowerCase() === 't') {
        setActiveTool('text');
      } else if (e.key.toLowerCase() === 'i') {
        setActiveTool('eyedropper');
      } else if (e.key.toLowerCase() === 'h') {
        setActiveTool('hand');
      } else if (e.key === ' ') {
        e.preventDefault();
        setMotion((m) => ({ ...m, isPlaying: !m.isPlaying }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleDuplicate, handleDelete]);

  // LEFT Corner Thermal Wheel: ASSETS (Shapes, Kits, Images, Plug-ins)
  const isDrawingShape = ['rect', 'ellipse', 'polygon', 'star', 'line', 'blob', 'card'].includes(activeTool);
  const effectiveAsset =
    activeSheet === 'shapes' || activeSheet === 'kits' || activeSheet === 'images' || activeSheet === 'icons' || activeSheet === 'figma'
      ? activeSheet
      : isDrawingShape
      ? 'shapes'
      : activeAsset;

  const leftWheelItems: WheelItem[] = useMemo(
    () => [
      { id: 'shapes', label: 'Shapes', icon: Shapes, active: effectiveAsset === 'shapes' },
      { id: 'kits', label: 'Kits', icon: LayoutGrid, active: effectiveAsset === 'kits' },
      { id: 'images', label: 'Images', icon: ImageIcon, active: effectiveAsset === 'images' },
      { id: 'icons', label: 'Icons', icon: Sticker, active: effectiveAsset === 'icons' },
      { id: 'figma', label: 'Plug-ins', icon: FileCode, active: effectiveAsset === 'figma' },
    ],
    [effectiveAsset]
  );

  // RIGHT Corner Thermal Wheel: TOOLS (Select <-> Direct Select on double-tap, Pen, Text, Color Picker)
  const isSelectOrDirect = activeTool === 'select' || activeTool === 'direct_select';
  const rightWheelItems: WheelItem[] = useMemo(
    () => [
      {
        id: 'select_mode',
        label:
          activeTool === 'direct_select'
            ? 'Direct Select (double-tap for Select)'
            : 'Select (double-tap for Direct Select)',
        icon: activeTool === 'direct_select' ? MousePointer2 : MousePointer,
        active: isSelectOrDirect,
      },
      {
        id: 'pen',
        label: 'Pen Tool',
        icon: PenTool,
        active: activeTool === 'pen' || activeTool === 'curvature_pen',
        accent: true,
      },
      { id: 'text', label: 'Text', icon: Type, active: activeTool === 'text' },
      { id: 'eyedropper', label: 'Color Picker', icon: Pipette, active: activeTool === 'eyedropper' },
    ],
    [activeTool, isSelectOrDirect]
  );



  // Header import: the export/import side tab flips the header arrow, and in
  // import mode the arrow picks a local image and drops it centered on the
  // board (same insertion the assets sheet uses).
  const [dsOpen, setDsOpen] = useState(false);

  const importImageRef = useRef<HTMLInputElement>(null);
  const handleImportImagePick = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const ratio = img.width / Math.max(1, img.height);
        const w = Math.min(260, artboard.width - 48);
        const h = Math.max(64, Math.round(w / Math.max(0.25, ratio)));
        const imgNode = {
          id: uid('img'),
          name: file.name.replace(/\.[^.]+$/, '') || 'Image',
          type: 'image',
          x: Math.round(artboard.x + artboard.width / 2 - w / 2),
          y: Math.round(artboard.y + artboard.height / 2 - h / 2),
          width: w,
          height: h,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          fill: '#18181B',
          stroke: 'transparent',
          strokeWidth: 0,
          opacity: 1,
          blendMode: 'normal',
          visible: true,
          locked: false,
          cornerRadius: 12,
          imageUrl: dataUrl,
          effects: [],
        } as unknown as SceneNode;
        commitNodes([...nodes, imgNode], `Imported ${imgNode.name}`);
        setSelectedIds([imgNode.id]);
        announce(`Imported ${imgNode.name}`);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  }, [artboard, nodes, commitNodes, announce]);

  const canUndo = undoStackRef.current.length > 0 || historyTick < 0;
  const canRedo = redoStackRef.current.length > 0;

  if (isPhone && phoneNav === 'boards') {
    return (
      <div className="relative w-full h-full overflow-hidden bg-[#0A0A0D]">
        <BoardsScreen
          theme={theme}
          boards={boards}
          activeId={activeBoardId}
          onOpenBoard={(id) => switchBoard(id, 'canvas')}
          onNewBoard={handleCreateBoard}
          onRenameBoard={handleRenameBoard}
          onShareBoard={handleShareBoard}
          onDeleteBoard={handleDeleteBoard}
        />
        {announcement && (
          <div role="status" aria-live="polite" className="pointer-events-none fixed bottom-8 left-1/2 -translate-x-1/2 z-50 px-3 w-full max-w-[380px]">
            <div className="px-3 py-1 rounded-full bg-[#8A8A8A]/85 dark:bg-[#222228]/90 text-[10px] font-medium tracking-wider uppercase text-white backdrop-blur-md text-center shadow-sm">
              {announcement}
            </div>
          </div>
        )}
      </div>
    );
  }


  return (
    <div className="relative w-full h-full overflow-hidden bg-[#F5F5F5] dark:bg-[#161616] text-[#13151A] dark:text-[#F4EFE6]">
      {/* Floating Top Utility Bar */}
      <TopBar
        artboard={artboard}
        user={authUser}
        onSignIn={handleStudioSignIn}
        onSignOut={handleStudioSignOut}
        theme={theme}
        hasSelection={selectedIds.length > 0}
        zoom={viewport.zoom}
        gridMode={gridMode}
        onSelectArtboard={(ab) => {
          /* Keep the artboard's own id: replacing it with the preset id
             desyncs activeArtboardId and every later pick/update no-ops. */
          setArtboard((prev) => ({ ...prev, name: ab.name, width: ab.width, height: ab.height }));
          announce(`Switched board to ${ab.name}`);
        }}
        onToggleTheme={() => {
          setTheme((prev) => {
            const next = prev === 'dark' ? 'light' : 'dark';
            announce(`Switched to ${next} mode`);
            return next;
          });
        }}
        onOpenSheet={(tab) => {
          if (tab === 'layers') setLayersPanelOpen((v) => !v);
          else if (tab) toggleStudioSheet(tab);
          else setActiveSheet(null);
        }}
        onZoomFit={handleZoomToFit}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onCycleGrid={() => {
          const order: GridMode[] = ['dots', 'lines', 'isometric', 'none'];
          const next = order[(order.indexOf(gridMode) + 1) % order.length];
          setGridMode(next);
          announce(`Grid: ${next}`);
        }}
        onOpenWheelSettings={() => setWheelSettingsOpen(true)}
        onExportPoster={handleExportPoster}
        onExportSvg={() => { void exportSvg(artboard); }}
        onSave={handleSaveNow}
        onSaveAs={handleSaveAs}
        variant={isPhone ? 'phone' : 'desktop'}
        onBack={() => { setAnnouncement(null); setPhoneNav('boards'); }}
        onImportImage={() => importImageRef.current?.click()}
        onShare={handleSharePoster}
      />

      <input
        ref={importImageRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleImportImagePick(f);
          e.target.value = '';
        }}
      />

      {/* Top Timeline Strip directly under TopBar */}
      {!isPhone && (<TimelinePocket
        nodes={nodes}
        selectedIds={selectedIds}
        motion={motion}
        sheetOpen={activeSheet !== null}
        onMotionChange={(patch) => setMotion((prev) => ({ ...prev, ...patch }))}
        onSelectIds={setSelectedIds}
        onUpdateNode={handleUpdateNode}
        onEditPixels={(id) => setPngEditId(id)}
        onOpenMotionSheet={() => setActiveSheet('motion')}
        onAnnounce={announce}
      />)}

      {/* Full-Viewport Infinite Dotted SVG Canvas */}
      <main className="w-full h-full">
        <VectorCanvas
          nodes={nodes}
          selectedIds={selectedIds}
          artboard={artboard}
          artboards={artboards}
          activeArtboardId={activeArtboardId}
          onOpenArtboardOptions={handleOpenArtboardOptions}
          onAddArtboard={handleAddArtboard}
          viewport={viewport}
          onSelectionScreenBox={setSelScreenBox}
          onSwapIcon={(nodeId) => setSwapTarget({ kind: 'path', nodeId })}
          onSwapBlockIcon={(nodeId, iconName) => setSwapTarget({ kind: 'block', nodeId, iconName })}
        activeTool={activeTool}
          gridMode={gridMode}
          snapToGrid={snapToGrid}
          snapToPixel={snapToPixel}
          smartGuidesEnabled={smartGuides}
          currentTimeMs={motion.currentTimeMs}
          isPlaying={motion.isPlaying}
          activeColor={activeColor}
          reducedMotion={reducedMotion}
          theme={theme}
          palette={wheelPalette}
          onViewportChange={setViewport}
          onSelectIds={setSelectedIds}
          onCommitNodes={commitNodes}
          onLiveUpdateNodes={setNodes}
          onAtomInfo={handleMaterializeLk}
          onAtomPick={handleAtomPick}
          onSourceEdit={handleSourceEdit}
          onNaturalSize={handleNaturalSize}
          iconPaths={iconPaths}
          onToolReturnSelect={() => setActiveTool('select')}
          onSampleColor={(hex) => {
            setActiveColor(hex);
            if (selectedIds.length > 0) {
              commitNodes(
                nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, fill: hex } : n)),
                `Applied color ${hex}`
              );
            }
          }}
          onAnnounce={announce}
          onZoomToSelection={handleZoomToSelection}
          onOpenEditSheet={() => setActiveSheet('inspector')}
        />

        {/* Accessibility tester: bencho block ecosystem only */}
        <TesterOverlay nodes={nodes} selectedIds={selectedIds} underSheet={activeSheet !== null} />
        {/* PNG editor: full-screen pixel editing for image nodes */}
        {(() => {
          const pn = pngEditId ? nodes.find((n) => n.id === pngEditId && n.type === 'image') : null;
          if (!pn) return null;
          return (
            <PngEditor
              node={pn}
              onClose={() => setPngEditId(null)}
              onCommit={(dataUrl, adjust) => {
                handleUpdateNode(pn.id, { imageUrl: dataUrl, imageAdjust: adjust }, true);
                announce('Edited pixels back on the board');
                setPngEditId(null);
              }}
              onDrive={(dataUrl, name) => {
                const a = document.createElement('a');
                a.href = dataUrl;
                a.download = name;
                document.body.appendChild(a);
                a.click();
                a.remove();
                void uploadPoster(name, dataUrl, 0, 0);
                announce('PNG downloaded');
              }}
              onAnnounce={announce}
            />
          );
        })()}
        {!dsOpen && (
          <button
            onClick={() => setDsOpen(true)}
            aria-label="Open asset yard"
            className="absolute right-0 top-[38%] z-40 flex h-9 w-8 items-center justify-center rounded-l-xl border border-r-0 border-[rgba(242,241,238,0.16)] bg-[rgba(12,13,16,0.72)] text-[#f2f1ee]/80 backdrop-blur-md active:bg-[rgba(227,180,245,0.25)]"
          >
            <ImageIcon size={15} strokeWidth={1.75} />
          </button>
        )}
        <DsPanel open={dsOpen} onClose={() => setDsOpen(false)} onDrop={handleDropDs} />
      </main>

      <LayersPanel
        open={layersPanelOpen}
        onToggle={() => setLayersPanelOpen((v) => !v)}
        nodes={nodes}
        selectedIds={selectedIds}
        boardName={artboard.name}
        onSelectIds={setSelectedIds}
        onUpdateNode={handleUpdateNode}
        onGroupSelection={handleGroupSel}
        onAddLayer={handleLayersAddLayer}
      />

      {(() => {
        const panelAb = artboardPanelId ? artboards.find((a) => a.id === artboardPanelId) ?? null : null;
        if (!panelAb) return null;
        const aCx = artboard.x + artboard.width / 2;
        const aCy = artboard.y + artboard.height / 2;
        const tagSx = window.innerWidth / 2 + viewport.panX + (panelAb.x - aCx) * viewport.zoom;
        const tagSy = window.innerHeight / 2 + viewport.panY + (panelAb.y - aCy) * viewport.zoom;
        return (
          <ArtboardPanel
            artboard={panelAb}
            accent={WHEEL_ACCENTS[wheelPalette].dot}
            canDelete={artboards.length > 1}
            x={tagSx - 4}
            y={tagSy + 30}
            onChange={(patchArtboard) => handleUpdateArtboard(panelAb.id, patchArtboard)}
            onDelete={() => handleDeleteArtboard(panelAb.id)}
            onClose={() => setArtboardPanelId(null)}
          />
        );
      })()}

{/* Live Status Cue when present */}
      {announcement && activeSheet === null && (
        <div
          role="status"
          aria-live="polite"
          className={`pointer-events-none fixed ${
            selectedIds.length > 0 ? 'bottom-[212px]' : 'bottom-[208px]'
          } left-1/2 -translate-x-1/2 z-20 px-3`}
        >
          <div className="px-3 py-1 rounded-full bg-[#8A8A8A]/85 dark:bg-[#222228]/90 text-[10px] font-medium tracking-wider uppercase text-white backdrop-blur-md whitespace-nowrap shadow-sm">
            {announcement}
          </div>
        </div>
      )}

      {/* Bottom Center Thumb Pocket: Undo / Redo nestled cleanly between Left & Right Wheels (user's placement) */}
      {!isPhone && (<div className="fixed bottom-3.5 left-1/2 -translate-x-1/2 pb-safe z-30 flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#8A8A8A]/85 dark:bg-[#222228]/90 backdrop-blur-md text-white flex items-center justify-center disabled:opacity-35 shadow-lg focus-ring"
        >
          <Undo2 size={16} />
        </button>
        <button
          type="button"
          onClick={handleRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#8A8A8A]/85 dark:bg-[#222228]/90 text-white flex items-center justify-center disabled:opacity-35 shadow-lg focus-ring"
        >
          <Redo2 size={16} />
        </button>
      </div>)}

      {/* Selection Action Row: edit / duplicate / delete with a selection.
          Sits above the corner wheels so the wheels never eat its taps (approved fix). */}
      {(() => {
        const firstSel = nodes.find((n) => n.id === selectedIds[0]);
        const editLabel =
          selectedIds.length > 1
            ? `Edit ${selectedIds.length} Items`
            : firstSel
            ? `Edit ${firstSel.type.charAt(0).toUpperCase() + firstSel.type.slice(1)}`
            : 'Edit Item';
        const hasSel = selectedIds.length > 0 && activeSheet === null;
        if (!hasSel || isPhone) return null;
        const bh = 44 + (variantChip ? 50 : 0), bw = variantChip ? 420 : 380;
        const vw = window.innerWidth, vh = window.innerHeight;
        let bubbleTop = vh - 150 - bh, bubbleLeft = vw / 2;
        if (selScreenBox) {
          bubbleLeft = Math.min(Math.max(selScreenBox.x + selScreenBox.w / 2, bw / 2 + 12), vw - bw / 2 - 12);
          /* below the frame: the rotate stem lives above it, so a bubble up there buried the handle */
          bubbleTop = Math.max(Math.min(selScreenBox.y + selScreenBox.h + 10, vh - bh - 158), 122);
        }
        return (
          <div
            className="fixed z-50"
            style={{ left: bubbleLeft, top: bubbleTop, transform: 'translateX(-50%)' }}
          >
            <div className="sel-bubble-pop flex flex-col items-center gap-1.5">
              {variantChip && (
                <div className="flex items-center gap-0.5 rounded-full bg-[#8A8A8A]/85 shadow-lg" style={{ padding: '0 2px' }}>
                  <button type="button" onClick={() => handleCycleVariant(-1)} aria-label="Previous variant" className="min-w-[40px] min-h-[40px] rounded-full text-white flex items-center justify-center focus-ring"><ChevronLeft size={14} /></button>
                  <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-white/90" style={{ minWidth: 74, textAlign: 'center' }}>{variantChip.label}</span>
                  <span className="text-[9px] font-mono-tabular font-bold text-[#13151A] bg-[#EE6B7F] rounded-full px-1.5 py-0.5">{variantChip.idx + 1}/{variantChip.count}</span>
                  <button type="button" onClick={() => handleCycleVariant(1)} aria-label="Next variant" className="min-w-[40px] min-h-[40px] rounded-full text-white flex items-center justify-center focus-ring"><ChevronRight size={14} /></button>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSheet('inspector')}
                  className="min-h-[40px] px-4 rounded-full bg-[var(--wheel-accent)] text-[#13151A] text-xs font-bold flex items-center gap-1.5 active:scale-[0.97] transition-transform whitespace-nowrap shadow-lg focus-ring"
                >
                  <Pencil size={13} strokeWidth={2.4} />
                  <span>{editLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDuplicate}
                  aria-label="Duplicate selection"
                  title="Duplicate"
                  className="min-w-[40px] min-h-[40px] rounded-full bg-[#8A8A8A]/85 text-white flex items-center justify-center shadow-lg focus-ring"
                >
                  <Copy size={14} />
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  aria-label="Delete selection"
                  title="Delete"
                  className="min-w-[40px] min-h-[40px] rounded-full bg-[#8A8A8A]/85 text-rose-500 flex items-center justify-center shadow-lg focus-ring"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Phone thumb pocket: undo/redo nestled between the wheels (user's placement, restored) */}
      {isPhone && (
        <div className="fixed bottom-[4px] left-1/2 -translate-x-1/2 pb-safe z-40 flex items-center gap-4">
          <button type="button" onClick={handleUndo} disabled={!canUndo} aria-label="Undo" className={`w-10 h-10 flex items-center justify-center ${theme === 'dark' ? 'text-[#C9C9CF]' : 'text-[#3A3A42]'} disabled:opacity-35 focus-ring`}>
            <Undo2 size={22} />
          </button>
          <button type="button" onClick={handleRedo} disabled={!canRedo} aria-label="Redo" className={`w-10 h-10 flex items-center justify-center ${theme === 'dark' ? 'text-[#C9C9CF]' : 'text-[#3A3A42]'} disabled:opacity-35 focus-ring`}>
            <Redo2 size={22} />
          </button>
        </div>
      )}

      {/* Phone action row: zoom pill centered; edit / duplicate / delete join while something is selected. */}
      {isPhone && (() => {
        const hasSelRow = selectedIds.length > 0 && activeSheet === null;
        const pillInk = theme === 'dark' ? '#A8A8B2' : '#FFFFFF';
        return (
          <div className="fixed bottom-[87px] left-1/2 -translate-x-1/2 pb-safe z-40 flex items-center gap-2">
            <div style={{ display: 'flex', gap: 20, alignItems: 'center', background: theme === 'dark' ? 'rgba(38,38,44,0.94)' : 'rgba(155,155,161,0.94)', borderRadius: 999, padding: '10px 16px', boxShadow: theme === 'dark' ? '0 8px 20px rgba(0,0,0,0.35)' : '0 8px 20px rgba(0,0,0,0.18)' }}>
              <button type="button" onClick={handleZoomOut} aria-label="Zoom out" className="focus-ring"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={pillInk} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 12h12" /></svg></button>
              <button type="button" onClick={handleZoomToFit} aria-label="Zoom to fit" className="focus-ring"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={pillInk} strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="3.4" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /></svg></button>
              <button type="button" onClick={handleZoomIn} aria-label="Zoom in" className="focus-ring"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={pillInk} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14" /><path d="M5 12h14" /></svg></button>
            </div>
          </div>
        );
      })()}

      {/* Phone selection bubble: edit / duplicate / delete pop near the selected item. */}
      {isPhone && (() => {
        const hasSelB = selectedIds.length > 0 && activeSheet === null;
        if (!hasSelB) return null;
        const selNodes = nodes.filter((n) => selectedIds.includes(n.id));
        const selOneGroup = selNodes.length > 0 && selNodes.every((n) => n.groupId) && new Set(selNodes.map((n) => n.groupId)).size === 1;
        const canGroup = selNodes.length >= 2 && !selOneGroup;
        const canUngroup = selOneGroup;
        const extraB = canGroup || canUngroup ? 1 : 0;
        const bh = 40 + (variantChip ? 46 : 0), bw = (variantChip ? 252 : 140) + extraB * 48;
        const vw = window.innerWidth, vh = window.innerHeight;
        let bubbleTop = vh - 87 - bh, bubbleLeft = vw / 2;
        if (selScreenBox) {
          bubbleLeft = Math.min(Math.max(selScreenBox.x + selScreenBox.w / 2, bw / 2 + 10), vw - bw / 2 - 10);
          /* below the frame: the rotate stem lives above it, so a bubble up there buried the handle */
          bubbleTop = Math.max(Math.min(selScreenBox.y + selScreenBox.h + 8, vh - 87 - bh - 8), 118);
        }
        return (
          <div className="fixed z-50" style={{ left: bubbleLeft, top: bubbleTop, transform: 'translateX(-50%)' }}>
            <div className="sel-bubble-pop flex flex-col items-center gap-1.5">
              {variantChip && (
                <div className="flex items-center gap-0.5 rounded-full bg-[#222228]/90 shadow-lg" style={{ padding: '0 2px' }}>
                  <button type="button" onClick={() => handleCycleVariant(-1)} aria-label="Previous variant" className="min-w-[40px] min-h-[40px] rounded-full text-white flex items-center justify-center focus-ring"><ChevronLeft size={14} /></button>
                  <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-white/90" style={{ minWidth: 74, textAlign: 'center' }}>{variantChip.label}</span>
                  <span className="text-[9px] font-mono-tabular font-bold text-[#13151A] bg-[#EE6B7F] rounded-full px-1.5 py-0.5">{variantChip.idx + 1}/{variantChip.count}</span>
                  <button type="button" onClick={() => handleCycleVariant(1)} aria-label="Next variant" className="min-w-[40px] min-h-[40px] rounded-full text-white flex items-center justify-center focus-ring"><ChevronRight size={14} /></button>
                </div>
              )}
              <div className="flex items-center gap-2">
              <button type="button" onClick={() => setActiveSheet('inspector')} aria-label="Edit selection" className="min-w-[40px] min-h-[40px] rounded-full bg-[#222228]/90 text-white flex items-center justify-center shadow-lg focus-ring">
                <Pencil size={14} />
              </button>
              <button type="button" onClick={handleDuplicate} aria-label="Duplicate selection" className="min-w-[40px] min-h-[40px] rounded-full bg-[#222228]/90 text-white flex items-center justify-center shadow-lg focus-ring">
                <Copy size={14} />
              </button>
              {canGroup && (
                <button type="button" onClick={handleGroupSel} aria-label="Group selection" className="min-w-[40px] min-h-[40px] rounded-full bg-[#222228]/90 text-white flex items-center justify-center shadow-lg focus-ring">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12.5 11.5H21.5V21.5H11.5V12.5" /><rect x="3" y="3" width="9.5" height="9.5" rx="1" /></svg>
                </button>
              )}
              {canUngroup && (
                <button type="button" onClick={handleUngroupSel} aria-label="Ungroup selection" className="min-w-[40px] min-h-[40px] rounded-full bg-[#222228]/90 text-white flex items-center justify-center shadow-lg focus-ring">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="9.5" height="9.5" rx="1" /><path d="M12.5 12.5L14.8 14.8" /><rect x="14.8" y="14.8" width="7" height="7" rx="1" /></svg>
                </button>
              )}
              <button type="button" onClick={handleDelete} aria-label="Delete selection" className="min-w-[40px] min-h-[40px] rounded-full bg-[#222228]/90 text-rose-400 flex items-center justify-center shadow-lg focus-ring">
                <Trash2 size={14} />
              </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Left Corner Thermal Wheel: ASSETS (Shapes, Kits, Images, Plug-ins) — 100% same wheel mechanics as Right Tools wheel */}
      <GooeyToolWheel
        id="assets"
        side="left"
        title="Assets"
        caption="ASSETS"
        captionActionLabel={
          effectiveAsset === 'figma'
            ? 'Plug-ins ↗'
            : `${effectiveAsset.charAt(0).toUpperCase() + effectiveAsset.slice(1)} ↗`
        }
        onCaptionAction={() => openStudioSheet(effectiveAsset)}
        items={leftWheelItems}
        reducedMotion={reducedMotion}
        onSelect={(itemId) => {
          // Single tap opens the sheet for that asset (tap again to close). No double-tap.
          const tab = itemId as 'shapes' | 'kits' | 'images' | 'icons' | 'figma';
          const label = tab === 'figma' ? 'Plug-ins' : tab === 'icons' ? 'Icons' : tab;
          setActiveAsset(tab);
          toggleStudioSheet(tab);
          announce(activeSheet === tab ? `Closed ${label}` : `Opened ${label}`);
        }}
        onSnapSelect={(itemId) => {
          const tab = itemId as 'shapes' | 'kits' | 'images' | 'icons' | 'figma';
          const label = tab === 'figma' ? 'Plug-ins' : tab === 'icons' ? 'Icons' : tab;
          setActiveAsset(tab);
          announce(`Asset locked: ${label}`);
        }}
      />

      {/* Right Corner Thermal Wheel: TOOLS (Select/Direct Select double-tap, Pen, Text, Color Picker) */}
      <GooeyToolWheel
        id="tools"
        side="right"
        title="Tools"
        caption="TOOLS"
        items={rightWheelItems}
        reducedMotion={reducedMotion}
        onSelect={(itemId) => {
          if (itemId === 'select_mode') {
            setActiveTool((curr) => {
              if (curr === 'select' || curr === 'direct_select') return curr;
              announce('Tool: Select (double-tap for Direct Select)');
              return 'select';
            });
            return;
          }
          const t = itemId as ToolId;
          setActiveTool((curr) => {
            const next = curr === t ? 'select' : t;
            announce(`Tool: ${next.replace('_', ' ')}`);
            return next;
          });
        }}
        onDoubleSelect={(itemId) => {
          if (itemId === 'select_mode') {
            setActiveTool((curr) => {
              const next: ToolId = curr === 'direct_select' ? 'select' : 'direct_select';
              announce(
                next === 'direct_select'
                  ? 'Direct Select: pull vertices & Bezier handles'
                  : 'Select mode'
              );
              return next;
            });
          } else if (itemId === 'pen') {
            setActiveTool((curr) => {
              const next: ToolId = curr === 'curvature_pen' ? 'pen' : 'curvature_pen';
              announce(next === 'curvature_pen' ? 'Curvature Pen mode' : 'Pen tool mode');
              return next;
            });
          }
        }}
        onSnapSelect={(itemId) => {
          if (itemId === 'select_mode') {
            setActiveTool((curr) => {
              const next: ToolId = curr === 'direct_select' ? 'direct_select' : 'select';
              announce(next === 'direct_select' ? 'Direct Select active' : 'Select active');
              return next;
            });
          } else {
            const t = itemId as ToolId;
            setActiveTool(t);
            announce(`Tool locked: ${t.replace('_', ' ')}`);
          }
        }}
      />

      <SwapIconSheet
        target={swapTarget}
        nodes={nodes}
        onClose={() => setSwapTarget(null)}
        onPick={handleSwapIconPick}
      />

      {sourceFor ? (() => {
        const srcNode = nodes.find((x) => x.id === sourceFor);
        if (!srcNode) return null;
        const srcSlug = (srcNode as { bsId?: string }).bsId || (srcNode as { buId?: string }).buId || '';
        if (!srcSlug) return null;
        const srcIsBeui = !(srcNode as { bsId?: string }).bsId;
        return (
          <SourcePanel
            slug={srcSlug}
            kit={srcIsBeui ? 'beUI' : 'blocks.so'}
            initialSource={(srcNode as { srcSource?: string }).srcSource ?? null}
            originalUrl={`${import.meta.env.BASE_URL}${srcIsBeui ? 'beui-src' : 'blocksso/src'}/${srcSlug}.txt`}
            onApply={(t) => handleApplySource(srcNode.id, t)}
            onReset={() => handleResetSource(srcNode.id)}
            onClose={() => setSourceFor(null)}
          />
        );
      })() : null}

      {/* Responsive Slide-Up Bottom Sheet / Desktop Drawer (Contextual per item + Asset browsers) */}
      <StudioSheet
        activeTab={activeSheet}
        activeTool={activeTool}
        activeColor={activeColor}
        nodes={nodes}
        selectedIds={selectedIds}
        artboard={artboard}
        tokens={tokens}
        gridMode={gridMode}
        snapToGrid={snapToGrid}
        snapToPixel={snapToPixel}
        smartGuides={smartGuides}
        motion={motion}
        onChangeTab={setActiveSheet}
        onSelectTool={(t) => {
          setActiveTool(t);
        }}
        onUpdateNode={handleUpdateNode}
        onEditPixels={(id) => setPngEditId(id)}
        onOpenSource={handleOpenSource}
        onCommitNodes={commitNodes}
        onSelectIds={setSelectedIds}
        onBooleanOp={handleBooleanOp}
        onGroupSelection={handleGroupSel}
        onUngroupSelection={handleUngroupSel}
        onSetGridMode={(m) => {
          setGridMode(m);
          announce(`Grid: ${m}`);
        }}
        onToggleSnapGrid={() => {
          setSnapToGrid((v) => !v);
          announce(`Snap to grid ${!snapToGrid ? 'enabled' : 'disabled'}`);
        }}
        onToggleSnapPixel={() => {
          setSnapToPixel((v) => !v);
          announce(`Snap to pixel ${!snapToPixel ? 'enabled' : 'disabled'}`);
        }}
        onToggleSmartGuides={() => {
          setSmartGuides((v) => !v);
          announce(`Smart guides ${!smartGuides ? 'enabled' : 'disabled'}`);
        }}
        onChangeArtboard={(ab) => {
          /* Keep the artboard's own id (same desync guard as the top bar):
             adopting the preset id strands activeArtboardId and later
             size updates stop matching anything. */
          setArtboard((prev) => ({ ...prev, name: ab.name, width: ab.width, height: ab.height }));
          announce(`Artboard set to ${ab.name}`);
        }}
        onApplyTokens={handleApplyTokens}
        onDropBencho={handleDropBencho}
        onDropCatalogue={handleDropCatalogue}
        atomPick={atomPick}
        onAtomEdit={handleAtomEdit}
        onOpenIconSearch={(nodeId, atomId, iconName) => setSwapTarget({ kind: 'atom', nodeId, atomId, iconName })}
        onClearAtom={() => setAtomPick(null)}
        iconPaths={iconPaths}
        onSwapBlockIcon={(nodeId, iconName) => setSwapTarget({ kind: 'block', nodeId, iconName })}
        onDropKit={handleDropKit}
        onMotionChange={(patch) => setMotion((prev) => ({ ...prev, ...patch }))}
        onDuplicate={handleDuplicate}
        onDelete={handleDelete}
        onAnnounce={announce}
      />

      <WheelSettingsSheet open={wheelSettingsOpen} onClose={() => setWheelSettingsOpen(false)} theme={theme} />
    </div>
  );
};

export default App;