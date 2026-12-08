/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useRef, useState } from 'react';
import { loadWheelSettings, saveWheelSettings, subscribeWheelSettings, WHEEL_ACCENTS, type WheelPalette, type WheelSettings } from '../services/wheelSettings';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Circle,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileJson,
  Flame,
  FlipHorizontal,
  FlipVertical,
  Hexagon,
  Link2,
  Loader2,
  Lock,
  Minus,
  Pause,
  PenTool,
  Play,
  Plus,
  RotateCw,
  Sliders,
  Square,
  Star,
  Trash2,
  Unlock,
  Upload,
  Waves,
  X,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignVerticalDistributeCenter,
} from 'lucide-react';
import {
  Artboard,
  BlendMode,
  BooleanOp,
  DesignTokens,
  EasingType,
  GridMode,
  InstalledPlugin,
  KeyframeProperty,
  MotionAtomType,
  MotionState,
  SceneNode,
  SheetTab,
  ToolId,
} from '../types';
import {
  ARTBOARD_PRESETS,
  COLOR_SYSTEMS,
  MOTION_ATOMS,
  KIT_CATALOG,
} from '../services/kitsData';
import type { KitCategory } from '../services/kitsData';
import { BENCHO_BLOCKS, BENCHO_CATS, KIT_PURPOSES, kitPurposeOf, kitScreensOf, type KitPurpose, type KitScreen } from '../services/benchoKit';
import { CATALOGUE, CATALOGUE_TABS, CATALOGUE_ACCENT, type CatalogueKitId, type CatalogueItem } from '../services/kitsCatalogue';
import { KitPreview, KitDots } from './KitPreview';
import { LK_PREVIEWS } from '../services/lkPreviews';
import type { BenchoCat } from '../services/benchoKit';
import { BenchoLivePreview } from './BenchoLivePreview';
import {
  applyKineticPreset,
  applySpringBreathingPreset,
  exportGsapCode,
  exportLottieJson,
  KineticPresetId,
} from '../services/motionEngine';
import {
  exportFigmaPluginPackage,
  importFigmaJson,
  importSvgString,
  runFigmaPluginShim,
} from '../services/figmaBridge';
import {
  CURATED_GOOGLE_FONTS,
  ensureGoogleFontLoaded,
  getFontCssStack,
} from '../services/googleFonts';
import { anchorsToPathD, buildRegularPolygonAnchors, nodeToAnchors, uid } from '../services/vectorMath';
import type { IconEntry } from '../services/iconCatalog';
import { importDocumentFile, tryVectorDocumentImport } from '../services/fileImport';
import { tryPsdLayerImport } from '../services/psdImport';
import { DS_TYPEFACES, ensureDsFontLoaded } from '../services/dsFonts';

// ---- Plug-in link fetcher (client-side; GitHub Pages serves no API routes) ----
async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Couldn't load ${url} (HTTP ${res.status})`);
  return await res.text();
}

async function fetchPluginFromLink(rawUrl: string): Promise<InstalledPlugin> {
  const url = rawUrl.trim();
  const now = Date.now();
  // Raw file URLs: fetch the file itself.
  if (/raw\.githubusercontent\.com/.test(url) || /\.(json|svg)([?#]|$)/i.test(url)) {
    const text = await fetchText(url);
    if (text.trimStart().startsWith('<svg') || /\.svg([?#]|$)/i.test(url)) {
      const file = (url.split('/').pop() || '').split(/[?#]/)[0].replace(/\.svg$/i, '') || 'SVG import';
      return { id: `svg-${now}`, name: file, sourceUrl: url, kind: 'svg', rawPayload: text, fetchedAt: now };
    }
    let parsed: Record<string, unknown> | null = null;
    try { parsed = JSON.parse(text) as Record<string, unknown>; } catch { parsed = null; }
    if (parsed && typeof parsed.name === 'string' && typeof parsed.main === 'string') {
      // A plug-in manifest: pull its main source from next to it.
      const base = url.replace(/manifest\.json([?#].*)?$/i, '');
      let codeJs = '';
      try { codeJs = await fetchText(base + parsed.main); } catch { codeJs = ''; }
      return {
        id: `gh-${now}`,
        name: parsed.name,
        sourceUrl: url,
        kind: 'github',
        description: typeof parsed.description === 'string' ? parsed.description : undefined,
        manifestJson: text,
        codeJs,
        fetchedAt: now,
      };
    }
    return {
      id: `json-${now}`,
      name: parsed && typeof parsed.name === 'string' ? parsed.name : 'JSON import',
      sourceUrl: url,
      kind: 'json',
      rawPayload: text,
      fetchedAt: now,
    };
  }
  // GitHub repo (optionally /tree/<branch>/<folder>): manifest.json + main source.
  const gh = url.match(/^https?:\/\/github\.com\/([^/?#]+)\/([^/?#]+?)(?:\.git)?(?:\/tree\/([^/?#]+)(?:\/(.+))?)?\/?$/i);
  if (gh) {
    const owner = gh[1];
    const repo = gh[2];
    let branch = gh[3] || '';
    const sub = (gh[4] || '').replace(/\/+$/, '');
    if (!branch) {
      const meta = JSON.parse(await fetchText(`https://api.github.com/repos/${owner}/${repo}`)) as Record<string, unknown>;
      branch = typeof meta.default_branch === 'string' ? meta.default_branch : 'main';
    }
    const root = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/`;
    const dir = sub ? `${sub}/` : '';
    let manifestText = '';
    try {
      manifestText = await fetchText(`${root}${dir}manifest.json`);
    } catch {
      throw new Error(`No manifest.json found at ${dir || 'the repo root'}. Paste the /tree/<branch>/<folder> link to the folder that holds it, or a raw manifest.json URL.`);
    }
    const manifest = JSON.parse(manifestText) as Record<string, unknown>;
    let codeJs = '';
    if (typeof manifest.main === 'string') {
      try { codeJs = await fetchText(`${root}${dir}${manifest.main}`); } catch { codeJs = ''; }
    }
    return {
      id: `gh-${now}`,
      name: typeof manifest.name === 'string' ? manifest.name : repo,
      sourceUrl: url,
      kind: 'github',
      description: typeof manifest.description === 'string' ? manifest.description : undefined,
      manifestJson: manifestText,
      codeJs,
      author: owner,
      fetchedAt: now,
    };
  }
  // Figma Community pages aren't readable from the browser (no CORS-friendly endpoint).
  if (/figma\.com\/(community\/plugin|c\/plugin)/i.test(url)) {
    throw new Error("Figma Community pages can't be read from the browser. Paste the plug-in's GitHub repo, or a raw manifest.json / JSON / SVG URL.");
  }
  throw new Error('Unsupported link. Paste a GitHub repo, or a raw manifest.json / JSON / SVG URL.');
}

interface StudioSheetProps {
  activeTab: SheetTab;
  activeTool: ToolId;
  activeColor: string;
  nodes: SceneNode[];
  selectedIds: string[];
  artboard: Artboard;
  tokens: DesignTokens;
  gridMode: GridMode;
  snapToGrid: boolean;
  snapToPixel: boolean;
  smartGuides: boolean;
  motion: MotionState;
  onChangeTab: (tab: SheetTab) => void;
  onSelectTool: (tool: ToolId) => void;
  onUpdateNode: (id: string, patch: Partial<SceneNode>, commit?: boolean) => void;
  onOpenSource?: (id: string) => void;
  onCommitNodes: (nodes: SceneNode[], label?: string, baselineNodes?: SceneNode[]) => void;
  onSelectIds: (ids: string[]) => void;
  onBooleanOp: (op: BooleanOp) => void;
  onSetGridMode: (mode: GridMode) => void;
  onToggleSnapGrid: () => void;
  onToggleSnapPixel: () => void;
  onToggleSmartGuides: () => void;
  onChangeArtboard: (ab: Artboard) => void;
  onApplyTokens: (tokens: DesignTokens) => void;
  onDropBencho: (blockId: string) => void;
  onDropKit: (kitId: string) => void;
  onDropCatalogue: (kitId: CatalogueKitId, item: CatalogueItem) => void;
  onMotionChange: (patch: Partial<MotionState>) => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onGroupSelection?: () => void;
  onUngroupSelection?: () => void;
  onAnnounce: (msg: string) => void;
  onSwapBlockIcon?: (nodeId: string, iconName: string) => void;
  onOpenIconSearch?: (nodeId: string, atomId: string, iconName: string) => void;
  onEditPixels?: (id: string) => void;
  atomPick?: { nodeId: string; atomId: string; atom: BlockAtom } | null;
  onAtomEdit?: (nodeId: string, atomId: string, patch: { css?: Record<string, string>; text?: string; icon?: string; src?: string }) => void;
  onClearAtom?: () => void;
  iconPaths?: Record<string, string>;
}

import { BENCHO_SETTINGS } from '../services/benchoSettings';
import { BENCHO_COLOR_DEFAULTS } from '../services/benchoDefaults';
import type { BenchoPropSpec } from '../services/benchoSettings';
import { LK_STYLES } from '../services/lkStyles';
import type { BlockAtom } from '../services/blockAtoms';
import { getBlockIcons } from '../services/blockIcons';
import { BENCHO_TEXT } from '../services/benchoRegistry';

const SWATCHES = ['#000000', '#18181B', '#F4EFE6', '#EB631B', '#F59E0B', '#2563EB', '#059669', '#FFFFFF'];


/** One bencho block knob row, shared by Edit Item (look), Motion (motion) and Colors (color props). */
function BenchoPropRow({ p, bp, setProp }: {
  p: BenchoPropSpec;
  bp: Record<string, unknown>;
  setProp: (name: string, value: unknown) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <label className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 shrink-0">{p.label}</label>
      {p.kind === 'boolean' ? (
        <div className="flex gap-1">
          {[true, false].map((bval) => (
            <button
              key={String(bval)}
              type="button"
              onClick={() => setProp(p.name, bval)}
              className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold ${
                bp[p.name] === bval
                  ? 'bg-[var(--wheel-accent)] text-[#13151A] border-[var(--wheel-accent)]'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300'
              }`}
            >
              {bval ? 'On' : 'Off'}
            </button>
          ))}
        </div>
      ) : p.kind === 'choice' ? (
        <div className="flex gap-1">
          {(p.options || []).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setProp(p.name, opt)}
              className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-semibold ${
                bp[p.name] === opt
                  ? 'bg-[var(--wheel-accent)] text-[#13151A] border-[var(--wheel-accent)]'
                  : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      ) : p.kind === 'color' ? (
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(String(bp[p.name] || '')) ? String(bp[p.name]) : '#7c6cff'}
          onChange={(e) => setProp(p.name, e.target.value)}
          className="w-10 h-8 rounded-lg border border-slate-200 dark:border-white/15 bg-transparent cursor-pointer"
        />
      ) : p.kind === 'number' ? (
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <input
            type="range"
            min={p.min}
            max={p.max}
            step={p.max !== undefined && (p.max - (p.min || 0)) <= 12 ? 1 : 0.1}
            value={bp[p.name] === undefined ? Math.round(((p.min || 0) + (p.max || 100)) / 2) : Number(bp[p.name])}
            onChange={(e) => setProp(p.name, Number(e.target.value))}
            className="flex-1 min-w-0 h-8 accent-[var(--wheel-accent)] cursor-pointer"
          />
          <span className="w-12 text-right text-[11px] font-mono-tabular shrink-0 text-slate-500 dark:text-zinc-400">
            {bp[p.name] === undefined ? 'auto' : String(bp[p.name])}
          </span>
        </div>
      ) : (
        <>
          <input
            type="text"
            value={bp[p.name] === undefined ? '' : String(bp[p.name])}
            placeholder={p.placeholder || 'built-in'}
            list={p.options ? `bencho-opts-${p.name}` : undefined}
            onChange={(e) => setProp(p.name, e.target.value === '' ? undefined : e.target.value)}
            className="w-32 min-h-[34px] rounded-lg border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-2 text-xs text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
          />
          {p.options && (
            <datalist id={`bencho-opts-${p.name}`}>
              {p.options.map((o) => (
                <option key={o} value={o} />
              ))}
            </datalist>
          )}
        </>
      )}
    </div>
  );
}

export const StudioSheet: React.FC<StudioSheetProps> = ({
  activeTab,
  activeTool,
  activeColor,
  nodes,
  selectedIds,
  artboard,
  tokens,
  gridMode,
  snapToGrid,
  snapToPixel,
  smartGuides,
  motion,
  onChangeTab,
  onSelectTool,
  onUpdateNode,
  onOpenSource,
  onCommitNodes,
  onSelectIds,
  onBooleanOp,
  onSetGridMode,
  onToggleSnapGrid,
  onToggleSnapPixel,
  onToggleSmartGuides,
  onChangeArtboard,
  onApplyTokens,
  onDropBencho,
  onDropKit,
  onDropCatalogue,
  onSwapBlockIcon,
  onOpenIconSearch,
  onEditPixels,
  atomPick,
  onAtomEdit,
  onClearAtom,
  iconPaths,
  onMotionChange,
  onDuplicate,
  onGroupSelection,
  onUngroupSelection,
  onDelete,
  onAnnounce,
}) => {
  const [wheelCfg, setWheelCfg] = useState<WheelSettings>(loadWheelSettings());
  const wheelPal = wheelCfg.palette;
  useEffect(() => subscribeWheelSettings(() => setWheelCfg({ ...loadWheelSettings() })), []);
  const [sheetH, setSheetH] = useState(38);
  const [uniform, setUniform] = useState(false);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);
  const SNAP_HEIGHTS = [30, 60, 92];
  const snapSheetH = (h: number) => SNAP_HEIGHTS.reduce((a, b) => (Math.abs(b - h) < Math.abs(a - h) ? b : a));
  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startH: sheetH };
    e.preventDefault();
  };
  const onHandleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const { startY, startH } = dragRef.current;
    const vh = (((startH / 100) * window.innerHeight) + (startY - e.clientY)) / window.innerHeight * 100;
    setSheetH(Math.max(24, Math.min(92, vh)));
  };
  const onHandleUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setSheetH((h) => snapSheetH(h));
  };
  const alignDistribute = (mode: string) => {
    const sel = nodes.filter((n) => selectedIds.includes(n.id));
    if (sel.length < 2) return;
    if (mode.startsWith('dist')) {
      const axis = mode.endsWith('h') ? 'x' : 'y';
      const arr = [...sel].sort((a, b) => (axis === 'x' ? a.x - b.x : a.y - b.y));
      if (arr.length < 3) return;
      const first = arr[0];
      const last = arr[arr.length - 1];
      const start = axis === 'x' ? first.x : first.y;
      const end = axis === 'x' ? last.x + last.width : last.y + last.height;
      const sizes = arr.reduce((s, n) => s + (axis === 'x' ? n.width : n.height), 0);
      const gap = (end - start - sizes) / (arr.length - 1);
      let cursor = start;
      const next = nodes.map((n) => {
        const idx = arr.indexOf(n);
        if (idx === -1) return n;
        const pos = cursor;
        cursor += (axis === 'x' ? n.width : n.height) + gap;
        return axis === 'x' ? { ...n, x: pos } : { ...n, y: pos };
      });
      onCommitNodes(next, 'Distributed selection');
      return;
    }
    const minX = Math.min(...sel.map((n) => n.x));
    const maxX = Math.max(...sel.map((n) => n.x + n.width));
    const minY = Math.min(...sel.map((n) => n.y));
    const maxY = Math.max(...sel.map((n) => n.y + n.height));
    const boxFor = (n: SceneNode): Partial<SceneNode> => {
      switch (mode) {
        case 'left': return { x: minX };
        case 'hcenter': return { x: (minX + maxX) / 2 - n.width / 2 };
        case 'right': return { x: maxX - n.width };
        case 'top': return { y: minY };
        case 'vcenter': return { y: (minY + maxY) / 2 - n.height / 2 };
        default: return { y: maxY - n.height };
      }
    };
    onCommitNodes(
      nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, ...boxFor(n) } : n)),
      'Aligned selection'
    );
  };
  const [selectedEasing, setSelectedEasing] = useState<EasingType>('spring');
  const [kitFilter, setKitFilter] = useState<BenchoCat>('all');
  const [kitShelf, setKitShelf] = useState<KitPurpose>('inputs');
  const [bsFam, setBsFam] = useState<string>('all');
  const [buFam, setBuFam] = useState<string>('all');
  const [kitScreen, setKitScreen] = useState<'all' | KitScreen>('all');
  const BS_FAMS: [string, string][] = [
  ['all', 'All'],
  ['ai', 'AI'], ['chat', 'Chat'], ['command-menu', 'Command'], ['dashboard', 'Dashboard'],
  ['dialog', 'Dialog'], ['file-upload', 'File upload'], ['form-layout', 'Forms'], ['grid-list', 'Grid lists'],
  ['login', 'Login'], ['onboarding', 'Onboarding'], ['sidebar', 'Sidebar'], ['stats', 'Stats'], ['table', 'Tables'],
];

  const BU_FAMS: [string, string][] = [
    ['all', 'All'],
    ['components', 'Components'], ['blocks', 'Blocks'], ['charts', 'Charts'],
    ['agents', 'Agents'], ['micro', 'Micro'],
  ];

const RB_COUNT = BENCHO_BLOCKS.filter((b) => b.source === 'reactbits').length;
  const benchoVisible = BENCHO_BLOCKS.filter(
    (b) => b.source !== 'reactbits' && kitPurposeOf(b.id) === kitShelf && (kitScreen === 'all' || kitScreensOf(b).includes(kitScreen)),
  );
  const rbVisible = BENCHO_BLOCKS.filter(
    (b) => b.source === 'reactbits' && kitPurposeOf(b.id) === kitShelf && (kitScreen === 'all' || kitScreensOf(b).includes(kitScreen)),
  );
  const [industrialFilter, setIndustrialFilter] = useState<'all' | KitCategory>('all');
  const [catKit, setCatKit] = useState<'bencho' | 'reactbits' | 'landingkit' | 'blocksso' | 'beui'>('bencho');
  const [lkStyle, setLkStyle] = useState<CatalogueKitId>('industrial');
  const lkKit: CatalogueKitId = lkStyle;
  const [catFilter, setCatFilter] = useState<'all' | 'Primitive' | 'Block' | 'Interface'>('all');
  const [customFontInput, setCustomFontInput] = useState('');
  const [iconData, setIconData] = useState<{ cats: readonly string[]; list: IconEntry[] } | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [polygonCreateSides, setPolygonCreateSides] = useState(6);
  const [pluginUrlInput, setPluginUrlInput] = useState('');
  const [fetchingPlugin, setFetchingPlugin] = useState(false);
  const [pluginError, setPluginError] = useState<string | null>(null);
  const [activePluginUi, setActivePluginUi] = useState<InstalledPlugin | null>(null);
  const [installedPlugins, setInstalledPlugins] = useState<InstalledPlugin[]>(() => {
    try {
      const saved = localStorage.getItem('ink-studio-plugins-v1');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (activeTab === 'icons' && !iconData) {
      let alive = true;
      import('../services/iconCatalog').then((m) => {
        if (alive) setIconData({ cats: m.ICON_CATEGORIES, list: m.ICON_CATALOG });
      });
      return () => { alive = false; };
    }
  }, [activeTab, iconData]);

  useEffect(() => {
    try {
      localStorage.setItem('ink-studio-plugins-v1', JSON.stringify(installedPlugins));
    } catch {}
  }, [installedPlugins]);

  const [exportOutput, setExportOutput] = useState<{ title: string; code: string; filename: string } | null>(null);
  const [figmaInput, setFigmaInput] = useState(
    JSON.stringify(
      {
        name: 'Figma Hero Card',
        type: 'FRAME',
        width: 390,
        height: 700,
        children: [
          {
            name: 'Hero Button',
            type: 'RECTANGLE',
            x: 75,
            y: 120,
            width: 240,
            height: 64,
            cornerRadius: 8,
            fills: [{ type: 'SOLID', color: { r: 0.92, g: 0.39, b: 0.11 } }],
          },
          {
            name: 'Imported Heading',
            type: 'TEXT',
            x: 75,
            y: 210,
            width: 240,
            height: 40,
            characters: 'From Figma JSON',
            style: { fontSize: 24, fontWeight: 700 },
            fills: [{ type: 'SOLID', color: { r: 0.96, g: 0.94, b: 0.9 } }],
          },
        ],
      },
      null,
      2
    )
  );
  const [copiedFlag, setCopiedFlag] = useState(false);
  // Swallow the ghost click that the same finger-tap dispatches right after the sheet mounts:
  // the wheel's pointerup opens the panel, then the browser's click event lands on whatever
  // sheet button sits under the finger and fires it (pen tool bug). Ignore clicks for 300ms.
  const openedAtRef = useRef(0);
  useEffect(() => {
    if (activeTab) openedAtRef.current = performance.now();
  }, [activeTab]);
  useEffect(() => {
    if (!activeTab) return;
    DS_TYPEFACES.forEach((f) => ensureDsFontLoaded(f.id));
  }, [activeTab]);
  const swallowJustOpenedClick = (e: React.MouseEvent) => {
    if (performance.now() - openedAtRef.current < 300) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  if (!activeTab) return null;

  const selectedNode = nodes.find((n) => n.id === selectedIds[0]) || null;
  const selNodes = nodes.filter((n) => selectedIds.includes(n.id));
  const selOneGroup = selNodes.length > 0 && selNodes.every((n) => n.groupId) && new Set(selNodes.map((n) => n.groupId)).size === 1;
  const isBencho = !!selectedNode && selectedNode.type === 'card' && (selectedNode as { kitId?: string }).kitId === 'bencho-block';
  const isLk = !!selectedNode && !!(selectedNode as { lkSlug?: string }).lkSlug;
  const isBs = !!selectedNode && !!(selectedNode as { bsId?: string }).bsId;
  const isBu = !!selectedNode && !!(selectedNode as { buId?: string }).buId;

  const benchoSpec = (() => {
    if (!isBencho) return null;
    const dir = (selectedNode as { benchoBlock?: string }).benchoBlock || '';
    return dir ? BENCHO_SETTINGS[dir] || null : null;
  })();
  const benchoColorTab = !!benchoSpec && ((benchoSpec.swatches?.length || 0) > 0 || benchoSpec.props.some((p) => p.kind === 'color' || ['colors', 'palette', 'confetti'].includes(p.name)));

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedFlag(true);
      onAnnounce(`Copied ${label}`);
      setTimeout(() => setCopiedFlag(false), 1600);
    });
  };

  const downloadFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    onAnnounce(`Downloaded ${filename}`);
  };

  const toggleAtomOnSelected = (atom: MotionAtomType) => {
    if (!selectedNode) {
      onAnnounce('Select an object first to attach a motion preset');
      return;
    }
    const exists = selectedNode.effects.includes(atom);
    const nextEffects = exists
      ? selectedNode.effects.filter((e) => e !== atom)
      : [...selectedNode.effects, atom];
    onUpdateNode(selectedNode.id, { effects: nextEffects }, true);
    onAnnounce(`${exists ? 'Removed' : 'Applied'} ${atom} preset`);
  };

  const addKeyframeAtPlayhead = (prop: KeyframeProperty) => {
    if (!selectedNode) return;
    const t = Math.round(motion.currentTimeMs);
    const existing = selectedNode.keyframes[prop] || [];
    let val = 1;
    let morphAnchors = undefined;
    if (prop === 'x') val = selectedNode.x;
    if (prop === 'y') val = selectedNode.y;
    if (prop === 'scale') val = 1;
    if (prop === 'rotation') val = selectedNode.rotation;
    if (prop === 'opacity') val = selectedNode.opacity;
    if (prop === 'morph') {
      morphAnchors = nodeToAnchors(selectedNode).anchors;
    }

    const filtered = existing.filter((k) => Math.abs(k.timeMs - t) > 25);
    const nextTrack = [...filtered, { id: uid('kf'), timeMs: t, value: val, easing: selectedEasing, morphAnchors }].sort(
      (a, b) => a.timeMs - b.timeMs
    );
    onUpdateNode(
      selectedNode.id,
      { keyframes: { ...selectedNode.keyframes, [prop]: nextTrack } },
      true
    );
    onAnnounce(`Added ${prop} keyframe at ${(t / 1000).toFixed(2)}s`);
  };

  const beatTimes = Array.from({ length: Math.floor(motion.durationMs / (60000 / motion.bpm)) + 1 }).map(
    (_, i) => Math.round(i * (60000 / motion.bpm))
  );

  return (
    <aside
      aria-label="Studio panel"
      style={{ '--sheet-h': `${sheetH}vh` } as React.CSSProperties}
      onClickCapture={swallowJustOpenedClick}
      className="fixed bottom-0 inset-x-0 md:inset-x-auto md:right-4 md:bottom-4 md:top-16 md:w-96 z-40 bg-white/95 dark:bg-[#222227]/95 backdrop-blur-lg border-t md:border border-slate-200 dark:border-white/10 text-[#13151A] dark:text-[#F4EFE6] rounded-t-3xl md:rounded-2xl shadow-2xl flex flex-col h-[var(--sheet-h)] max-h-[92vh] md:h-auto md:max-h-none pb-safe"
    >
      {/* Mobile Drag Handle */}
      <div
        className="md:hidden w-full flex justify-center pt-2.5 pb-1.5 shrink-0 touch-none select-none cursor-grab active:cursor-grabbing"
        onPointerDown={onHandleDown}
        onPointerMove={onHandleMove}
        onPointerUp={onHandleUp}
        onPointerCancel={onHandleUp}
        aria-label="Resize panel"
        role="separator"
      >
        <div className="w-10 h-1.5 rounded-full" style={{ background: WHEEL_ACCENTS[wheelPal].handle }} />
      </div>

      {/* Sheet Header + Tabs */}
      <div className="px-3 pt-2 pb-2 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto studio-scroll min-w-0 flex-1">
          {(
            [
              ['import', 'Import'],
              [
                'inspector',
                selectedIds.length === 1 && selectedNode
                  ? 'Edit Item'
                  : selectedIds.length >= 2
                  ? `${selectedIds.length} Selected`
                  : 'Board',
              ],
              ...(benchoColorTab ? [['colors', 'Colors'] as [SheetTab, string]] : []),
              ['shapes', 'Shapes'],
              ['kits', 'Kits'],
              ['images', 'Images'],
              ['icons', 'Icons'],
              ['figma', 'Plug-ins'],
              ['layers', 'Layers'],
              ['motion', 'Motion'],
            ] as [SheetTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTab(id)}
              className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-ring ${
                activeTab === id
                  ? 'bg-[var(--wheel-accent)] text-[#13151A]'
                  : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => onChangeTab(null)}
          aria-label="Close panel"
          className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-white/5 shrink-0 focus-ring"
        >
          <X size={18} />
        </button>
      </div>

      {/* Scrollable Sheet Body */}
      <div className="flex-1 overflow-y-auto studio-scroll p-4 space-y-5">
        {/* ================= TRUE SOURCE (blocks.so) ================= */}
        {(isBs || isBu) && activeTab === 'inspector' ? (
          <section className="space-y-2 rounded-xl border border-[#EB631B]/30 bg-[#EB631B]/5 p-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-600 dark:text-zinc-300">True source</h3>
              <span className="rounded-full bg-black/5 px-2 py-0.5 font-mono-tabular text-[10px] uppercase tracking-wider text-slate-500 dark:bg-white/10 dark:text-zinc-400">{isBs ? 'blocks.so' : 'beUI'}</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">This is the block's own public code. Editing it re-renders the block from it.</p>
            <button type="button" onClick={() => onOpenSource?.(selectedNode.id)} className="h-10 w-full rounded-lg bg-[#EB631B] text-[11px] font-semibold uppercase tracking-wider text-white">
              {(selectedNode as { srcSource?: string }).srcSource ? 'Edit source' : 'Open source'}
            </button>
          </section>
        ) : null}
        {/* ================= PER-ITEM CONTEXTUAL EDITOR TAB ================= */}
        {atomPick && activeTab === 'inspector' && (() => {
          const atom = atomPick.atom;
          const selNode = nodes.find((n) => n.id === atomPick.nodeId);
          const saved = ((selNode as { atomEdits?: Record<string, Record<string, unknown>> })?.atomEdits || {})[atomPick.atomId] as { css?: Record<string, string>; text?: string; icon?: string; src?: string } | undefined;
          const css = saved?.css || {};
          const setCss = (prop: string, value: string | undefined) => {
            const next = { ...css };
            if (value === undefined) delete next[prop]; else next[prop] = value;
            onAtomEdit?.(atomPick.nodeId, atomPick.atomId, { css: Object.keys(next).length ? next : undefined });
          };
          const setText = (v: string) => onAtomEdit?.(atomPick.nodeId, atomPick.atomId, { text: v || undefined });
          const hexRow = (label: string, cur: string, onHex: (v: string) => void) => (
            <div className="flex items-center gap-2">
              <span className="w-16 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">{label}</span>
              <label className="relative h-7 w-7 shrink-0 overflow-hidden rounded-md border border-black/15" style={{ background: cur }} title={cur}>
                <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(cur) ? cur : '#888888'} onChange={(e) => onHex(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
              </label>
              <input defaultValue={/^#[0-9a-fA-F]{6}$/.test(cur) ? cur : ''} placeholder="hex" onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} onBlur={(e) => { const raw0 = e.target.value.trim().replace(/^#/, ''); const raw = /^[0-9a-fA-F]{3}$/.test(raw0) ? raw0.split('').map((c) => c + c).join('') : raw0; const v = /^[0-9a-fA-F]{6}$/.test(raw) ? '#' + raw.toLowerCase() : raw0; if (/^#[0-9a-fA-F]{6}$/.test(v) && v.toLowerCase() !== cur.toLowerCase()) onHex(v); }} className="min-w-0 flex-1 rounded-md border border-black/10 bg-white/70 px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-zinc-800/70 dark:text-zinc-100" />
            </div>
          );
          const rangeRow = (label: string, value: number, min: number, max: number, onV: (v: number) => void, suffix = '', mul = suffix === '%' ? 100 : 1) => {
            const clamped = Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
            return (
            <div className="flex items-center gap-2">
              <span className="w-16 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">{label}</span>
              <input type="range" min={min} max={max} step={1} value={clamped} onChange={(e) => onV(parseFloat(e.target.value))} className="min-w-0 flex-1 accent-[#E3B4F5]" />
              <span className="w-12 text-right text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-400">{Math.round(clamped * mul)}{suffix}</span>
            </div>
          );
          };
          const popularIcons = ['Arrow Right', 'Check', 'Plus', 'X', 'Star', 'Heart', 'Search', 'Bell', 'Mail', 'Trash 2', 'Download', 'Play', 'Settings', 'Calendar', 'User', 'Lock'];
          return (
            <section className="space-y-3 rounded-xl border border-[#E3B4F5]/40 bg-[#E3B4F5]/5 p-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-600 dark:text-zinc-300">Block piece</h3>
                <button type="button" onClick={() => onClearAtom?.()} className="rounded-full px-2 py-0.5 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-200">done</button>
              </div>
              <p className="truncate text-[11px] text-slate-500 dark:text-zinc-400">{atom.tag} · {atom.text || atom.kind}</p>
              {atom.kind === 'text' || atom.text ? (
                <div className="flex items-center gap-2">
                  <span className="w-16 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">text</span>
                  <input defaultValue={saved?.text ?? atom.text} onBlur={(e) => setText(e.target.value)} placeholder={atom.text} className="min-w-0 flex-1 rounded-md border border-black/10 bg-white/70 px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-zinc-800/70 dark:text-zinc-100" />
                </div>
              ) : null}
              {atom.kind === 'text' || atom.text ? (
                <div className="flex items-center gap-2">
                  <span className="w-16 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">font size</span>
                  <input type="range" min={8} max={72} step={1} value={Math.max(8, Math.min(72, parseFloat(String(css['font-size'] ?? atom.fontSize)) || atom.fontSize))} onChange={(e) => setCss('font-size', e.target.value + 'px')} className="min-w-0 flex-1 accent-[#E3B4F5]" />
                  <span className="w-10 text-right text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-400">{Math.round(Math.max(8, Math.min(72, parseFloat(String(css['font-size'] ?? atom.fontSize)) || atom.fontSize)))}px</span>
                </div>
              ) : null}
              {atom.kind === 'text' || atom.text ? (
                <div className="flex items-center gap-1.5">
                  <span className="w-16 shrink-0 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">weight</span>
                  {['300', '400', '500', '600', '700'].map((w) => (
                    <button key={w} type="button" onClick={() => setCss('font-weight', w === String(css['font-weight'] ?? atom.fontWeight) ? undefined : w)} className={'rounded-md px-2 py-1 text-[11px] ' + (String(css['font-weight'] ?? atom.fontWeight) === w ? 'bg-[#E3B4F5] text-zinc-900' : 'bg-black/5 text-slate-600 dark:bg-white/10 dark:text-zinc-300')}>{w}</button>
                  ))}
                </div>
              ) : null}
              {hexRow('text color', css.color || atom.color, (v) => setCss('color', v === atom.color ? undefined : v))}
              {!atom.gradient && hexRow('fill', css['background-color'] || atom.bg, (v) => setCss('background-color', v === atom.bg ? undefined : v))}
              {rangeRow('radius', parseFloat(String(css['border-radius'] ?? atom.radius)) || 0, 0, 48, (v) => setCss('border-radius', v ? v + 'px' : undefined), 'px')}
              {rangeRow('border', parseFloat(String(css['border-width'] ?? atom.strokeW)) || 0, 0, 8, (v) => setCss('border-width', v ? v + 'px' : undefined), 'px')}
              {parseFloat(String(css['border-width'] ?? atom.strokeW)) > 0 && hexRow('border color', css['border-color'] || (atom.stroke === 'transparent' ? '#888888' : atom.stroke), (v) => setCss('border-color', v))}
              {rangeRow('opacity', (() => { const o = parseFloat(String(css.opacity ?? atom.opacity)) || 1; return o <= 1 ? o * 100 : o; })(), 10, 100, (v) => setCss('opacity', v >= 100 ? undefined : String(v / 100)), '%', 1)}
              {atom.kind === 'icon' && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">swap icon</span>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => onOpenIconSearch?.(atomPick.nodeId, atomPick.atomId, (atomPick.atom as { iconName?: string }).iconName || '')}
                      className="mb-1.5 inline-flex h-7 items-center gap-1.5 rounded-md bg-black/5 px-2 text-[10px] font-semibold text-slate-600 dark:bg-white/10 dark:text-zinc-300"
                    >
                      All libraries
                    </button>
                    {popularIcons.map((name) => {
                      const active = saved?.icon === name;
                      return (
                        <button key={name} type="button" title={name} onClick={() => onAtomEdit?.(atomPick.nodeId, atomPick.atomId, { icon: active ? undefined : name })} className={'flex h-8 w-8 items-center justify-center rounded-md ' + (active ? 'bg-[#E3B4F5] text-zinc-900' : 'bg-black/5 text-slate-600 dark:bg-white/10 dark:text-zinc-300')}>
                          {iconPaths && iconPaths[name] ? (
                            <svg viewBox="0 0 96 96" className="h-4 w-4"><path d={iconPaths[name]} fill="none" stroke="currentColor" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" /></svg>
                          ) : <span className="text-[9px]">{name.slice(0, 2)}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {atom.kind === 'image' && (
                <div className="flex items-center gap-2">
                  <span className="w-16 text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">image url</span>
                  <input defaultValue={saved?.src ?? atom.src ?? ''} onBlur={(e) => onAtomEdit?.(atomPick.nodeId, atomPick.atomId, { src: e.target.value.trim() || undefined })} placeholder="https://..." className="min-w-0 flex-1 rounded-md border border-black/10 bg-white/70 px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-zinc-800/70 dark:text-zinc-100" />
                </div>
              )}
            </section>
          );
        })()}

        {activeTab === 'inspector' && (
          <>
            {/* STATE 1: Nothing selected -> Canvas Board & Grid settings only */}
            {selectedIds.length === 0 && (
              <div className="space-y-4">
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      Board &amp; Grid
                    </h3>
                    <span className="text-[11px] font-mono-tabular text-slate-400 dark:text-zinc-500">
                      {artboard.width}×{artboard.height}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
                    {(['dots', 'lines', 'isometric', 'none'] as GridMode[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => onSetGridMode(m)}
                        className={`min-h-[40px] rounded-lg text-xs font-medium capitalize focus-ring ${
                          gridMode === m
                            ? 'bg-white dark:bg-[#27272A] text-[#13151A] dark:text-[#F4EFE6] shadow-sm'
                            : 'text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        {m === 'isometric' ? 'Iso' : m}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={onToggleSnapGrid}
                      className={`min-h-[44px] px-2 rounded-xl text-xs font-medium border focus-ring ${
                        snapToGrid
                          ? 'bg-slate-100 dark:bg-white/10 border-[var(--wheel-accent)] text-[var(--wheel-accent)]'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-400'
                      }`}
                    >
                      Snap Grid
                    </button>
                    <button
                      type="button"
                      onClick={onToggleSnapPixel}
                      className={`min-h-[44px] px-2 rounded-xl text-xs font-medium border focus-ring ${
                        snapToPixel
                          ? 'bg-slate-100 dark:bg-white/10 border-[var(--wheel-accent)] text-[var(--wheel-accent)]'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-400'
                      }`}
                    >
                      Snap Pixel
                    </button>
                    <button
                      type="button"
                      onClick={onToggleSmartGuides}
                      className={`min-h-[44px] px-2 rounded-xl text-xs font-medium border focus-ring ${
                        smartGuides
                          ? 'bg-slate-100 dark:bg-white/10 border-[var(--wheel-accent)] text-[var(--wheel-accent)]'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-400'
                      }`}
                    >
                      Guides
                    </button>
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    Artboard Frame
                  </h3>
                  <div className="grid grid-cols-3 gap-2">
                    {ARTBOARD_PRESETS.map((ab) => (
                      <button
                        key={ab.id}
                        type="button"
                        onClick={() => onChangeArtboard(ab)}
                        className={`min-h-[44px] px-2 rounded-xl border text-xs font-medium focus-ring ${
                          artboard.id === ab.id
                            ? 'border-[var(--wheel-accent)] bg-[var(--wheel-accent)] text-[#13151A] font-semibold'
                            : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300'
                        }`}
                      >
                        {ab.name.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </section>

                <div className="py-4 px-3 text-center text-xs text-slate-500 dark:text-zinc-400 border border-dashed border-slate-200 dark:border-white/15 rounded-xl">
                  Tap any item on the board to display editing settings for that item only.
                </div>
              </div>
            )}

            {/* STATE 2: Multi-Selection (2+ items) -> Pathfinder Booleans & Group Opacity */}
            {selectedIds.length >= 2 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-white/10">
                  <div>
                    <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--wheel-accent)]">
                      MULTI-SELECTION
                    </div>
                    <div className="text-sm font-bold text-[#13151A] dark:text-[#F4EFE6]">
                      {selectedIds.length} Items Selected
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onDuplicate && (
                      <button
                        type="button"
                        onClick={onDuplicate}
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold focus-ring"
                      >
                        Duplicate
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        onClick={onDelete}
                        className="min-h-[40px] px-3 rounded-xl border border-rose-500/30 text-rose-500 text-xs font-semibold focus-ring"
                      >
                        Delete
                      </button>
                    )}
                    {onGroupSelection && !selOneGroup && (
                      <button
                        type="button"
                        onClick={onGroupSelection}
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold focus-ring"
                      >
                        Group
                      </button>
                    )}
                    {onUngroupSelection && selOneGroup && (
                      <button
                        type="button"
                        onClick={onUngroupSelection}
                        className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold focus-ring"
                      >
                        Ungroup
                      </button>
                    )}
                  </div>
                </div>

                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Pathfinder Booleans</h3>
                  <div className="grid grid-cols-4 gap-2">
                    {(['union', 'subtract', 'intersect', 'exclude'] as BooleanOp[]).map((op) => (
                      <button
                        key={op}
                        type="button"
                        onClick={() => onBooleanOp(op)}
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold capitalize hover:bg-slate-50 dark:hover:bg-white/5 focus-ring"
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Align &amp; Distribute</h3>
                  <div className="grid grid-cols-4 gap-2">
                    {([
                      ['left', AlignStartHorizontal, 'Align left edges'],
                      ['hcenter', AlignCenterHorizontal, 'Align horizontal centers'],
                      ['right', AlignEndHorizontal, 'Align right edges'],
                      ['disth', AlignHorizontalDistributeCenter, 'Distribute horizontally'],
                      ['top', AlignStartVertical, 'Align top edges'],
                      ['vcenter', AlignCenterVertical, 'Align vertical centers'],
                      ['bottom', AlignEndVertical, 'Align bottom edges'],
                      ['distv', AlignVerticalDistributeCenter, 'Distribute vertically'],
                    ] as const).map(([mode, Icon, label]) => (
                      <button
                        key={mode}
                        type="button"
                        aria-label={label}
                        title={label}
                        disabled={mode.startsWith('dist') && selectedIds.length < 3}
                        onClick={() => alignDistribute(mode)}
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center hover:bg-slate-50 dark:hover:bg-white/5 focus-ring disabled:opacity-40"
                      >
                        <Icon size={16} />
                      </button>
                    ))}
                  </div>
                </section>

                {selectedNode && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600 dark:text-zinc-300">Group Opacity</span>
                      <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                        {Math.round(selectedNode.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={selectedNode.opacity}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        onCommitNodes(
                          nodes.map((n) => (selectedIds.includes(n.id) ? { ...n, opacity: val } : n)),
                          'Updated group opacity'
                        );
                      }}
                      className="w-full accent-[var(--wheel-accent)]"
                    />
                  </section>
                )}
              </div>
            )}

            {/* STATE 3: Single Item Selected -> Strictly controls matching selectedNode.type */}
            {selectedIds.length === 1 && selectedNode && (
              <div className="space-y-4">
                {/* Item Header + Quick Actions */}
                <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-white/10 gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--wheel-accent)]">
                      {selectedNode.type} · {Math.round(selectedNode.width)}×{Math.round(selectedNode.height)}
                    </div>
                    <div className="text-sm font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">
                      {selectedNode.name}
                    </div>
                  </div>
                  
                </div>

                {/* DIMENSIONS (Width for every item; Height only where height is a real property) */}
                {selectedNode.type !== 'text' && (
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono-tabular uppercase text-slate-500 dark:text-zinc-400">
                      Uniform scale
                    </span>
                    <button
                      type="button"
                      onClick={() => setUniform(!uniform)}
                      aria-label="Toggle uniform scale"
                      className={`min-h-[36px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 focus-ring ${
                        uniform
                          ? 'bg-[var(--wheel-accent)] text-[#13151A] border-transparent'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {uniform ? <Lock size={13} /> : <Unlock size={13} />}
                      {uniform ? 'Linked' : 'Free'}
                    </button>
                  </div>
                )}
                <div className={`grid ${selectedNode.type === 'text' ? 'grid-cols-1' : 'grid-cols-2'} gap-2`}>
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono-tabular uppercase text-slate-500 dark:text-zinc-400">
                      Width (px)
                    </label>
                    <input
                      type="number"
                      min={8}
                      max={2400}
                      value={Math.round(selectedNode.width)}
                      onChange={(e) => {
                        const w = Math.max(8, parseInt(e.target.value, 10) || 8);
                        if (uniform && selectedNode.width > 0) {
                          onUpdateNode(selectedNode.id, { width: w, height: Math.max(4, Math.round((w * selectedNode.height) / selectedNode.width)) }, true);
                        } else {
                          onUpdateNode(selectedNode.id, { width: w }, true);
                        }
                      }}
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-xs font-mono-tabular text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                    />
                  </div>
                  {selectedNode.type !== 'text' && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-mono-tabular uppercase text-slate-500 dark:text-zinc-400">
                      Height (px)
                    </label>
                    <input
                      type="number"
                      min={4}
                      max={2400}
                      value={Math.round(selectedNode.height)}
                      onChange={(e) => {
                        const h = Math.max(4, parseInt(e.target.value, 10) || 4);
                        if (uniform && selectedNode.height > 0) {
                          onUpdateNode(selectedNode.id, { height: h, width: Math.max(8, Math.round((h * selectedNode.width) / selectedNode.height)) }, true);
                        } else {
                          onUpdateNode(selectedNode.id, { height: h }, true);
                        }
                      }}
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-xs font-mono-tabular text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                    />
                  </div>
                  )}
                </div>

                {/* TEXT-ONLY COPY */}
                {selectedNode.type === 'text' && (
                  <section className="space-y-2">
                    <label className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Text Content</label>
                    <textarea
                      rows={2}
                      value={selectedNode.text || ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { text: e.target.value }, true)}
                      className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 py-2 text-sm text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)] resize-none"
                    />
                  </section>
                )}

                {/* CARD-ONLY COPY */}
                {selectedNode.type === 'card' && (
                  <section className="space-y-2.5">
                    {selectedNode.cardEyebrow !== undefined && !isBencho && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-mono-tabular uppercase text-slate-500 dark:text-zinc-400">
                          Eyebrow Tag
                        </label>
                        <input
                          type="text"
                          value={selectedNode.cardEyebrow || ''}
                          onChange={(e) => onUpdateNode(selectedNode.id, { cardEyebrow: e.target.value }, true)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-xs font-mono-tabular text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                        />
                      </div>
                    )}
                    {(!isBencho || selectedNode.cardTitle !== undefined || BENCHO_TEXT[(selectedNode as { benchoBlock?: string }).benchoBlock || ''] !== undefined) && (<div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{isBencho ? 'Block text' : 'Title'}</label>
                      <input
                        type="text"
                        value={selectedNode.cardTitle || ''}
                        onChange={(e) => onUpdateNode(selectedNode.id, { cardTitle: e.target.value }, true)}
                        className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-sm text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                      />
                    </div>)}
                    {selectedNode.cardSubtitle !== undefined && !isBencho && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">Subtitle</label>
                        <textarea
                          rows={2}
                          value={selectedNode.cardSubtitle || ''}
                          onChange={(e) => onUpdateNode(selectedNode.id, { cardSubtitle: e.target.value }, true)}
                          className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 py-2 text-xs text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)] resize-none"
                        />
                      </div>
                    )}
                    {selectedNode.cardAction !== undefined && !isBencho && (
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">Action Link</label>
                        <input
                          type="text"
                          value={selectedNode.cardAction || ''}
                          onChange={(e) => onUpdateNode(selectedNode.id, { cardAction: e.target.value }, true)}
                          className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-xs font-mono-tabular text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                        />
                      </div>
                    )}
                  </section>
                )}

                {/* GOOGLE FONTS, SIZE & WEIGHT (for both Text & Card items) */}
                {(selectedNode.type === 'text' || selectedNode.type === 'card') && !isBencho && (
                  <section className="space-y-3 pt-1 border-t border-slate-200 dark:border-white/10">
                    {/* DS-ASSETS TYPEFACES */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Typefaces (ds-assets)</h3>
                        <span className="text-[11px] font-mono-tabular text-[var(--wheel-accent)] truncate max-w-[160px]">
                          {selectedNode.fontFamily || 'Plus Jakarta Sans'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                        {DS_TYPEFACES.map((df) => {
                          const isCurr =
                            (selectedNode.fontFamily || 'Plus Jakarta Sans') === df.family;
                          return (
                            <button
                              key={df.id}
                              type="button"
                              onClick={() => {
                                const loaded = ensureDsFontLoaded(df.id);
                                onUpdateNode(selectedNode.id, { fontFamily: loaded }, true);
                                onAnnounce(`Loaded typeface: ${df.label}`);
                              }}
                              style={{ fontFamily: `"${df.family}", cursive` }}
                              className={`min-h-[38px] px-3 rounded-xl border text-xs whitespace-nowrap shrink-0 transition-colors focus-ring ${
                                isCurr
                                  ? 'bg-[var(--wheel-accent)] text-[#13151A] border-[var(--wheel-accent)] font-bold'
                                  : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-white/5'
                              }`}
                            >
                              {df.label}
                            </button>
                          );
                        })}
                      </div>
                      {(() => {
                        const sel = DS_TYPEFACES.find(
                          (f) => f.family === (selectedNode.fontFamily || '')
                        );
                        if (!sel) return null;
                        return (
                          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-white/5 px-3 py-2 space-y-0.5">
                            <div className="text-[10px] uppercase tracking-widest text-slate-400 dark:text-zinc-500">
                              {sel.label} · {sel.source}
                            </div>
                            <div
                              className="text-2xl leading-snug text-[#13151A] dark:text-[#F4EFE6] truncate"
                              style={{ fontFamily: `"${sel.family}", cursive` }}
                            >
                              Sample 0123
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Google Fonts</h3>
                      <span className="text-[11px] font-mono-tabular text-[var(--wheel-accent)] truncate max-w-[160px]">
                        {selectedNode.fontFamily || 'Plus Jakarta Sans'}
                      </span>
                    </div>

                    {/* Curated Google Fonts Carousel */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                      {CURATED_GOOGLE_FONTS.map((gf) => {
                        const isCurr =
                          (selectedNode.fontFamily || 'Plus Jakarta Sans').toLowerCase() ===
                          gf.family.toLowerCase();
                        return (
                          <button
                            key={gf.family}
                            type="button"
                            onClick={() => {
                              const loaded = ensureGoogleFontLoaded(gf.family);
                              onUpdateNode(selectedNode.id, { fontFamily: loaded }, true);
                            }}
                            style={{ fontFamily: getFontCssStack(gf.family) }}
                            className={`min-h-[38px] px-3 rounded-xl border text-xs whitespace-nowrap shrink-0 transition-colors focus-ring ${
                              isCurr
                                ? 'bg-[var(--wheel-accent)] text-[#13151A] border-[var(--wheel-accent)] font-bold'
                                : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-200 hover:bg-slate-50 dark:hover:bg-white/5'
                            }`}
                          >
                            {gf.family}
                          </button>
                        );
                      })}
                    </div>

                    {/* Load Any Google Font by Name */}
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Load any Google Font (e.g. Bebas Neue)"
                        value={customFontInput}
                        onChange={(e) => setCustomFontInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && customFontInput.trim()) {
                            const loaded = ensureGoogleFontLoaded(customFontInput);
                            onUpdateNode(selectedNode.id, { fontFamily: loaded }, true);
                            setCustomFontInput('');
                            onAnnounce(`Loaded Google Font: ${loaded}`);
                          }
                        }}
                        className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-xs text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!customFontInput.trim()) return;
                          const loaded = ensureGoogleFontLoaded(customFontInput);
                          onUpdateNode(selectedNode.id, { fontFamily: loaded }, true);
                          setCustomFontInput('');
                          onAnnounce(`Loaded Google Font: ${loaded}`);
                        }}
                        className="min-h-[40px] px-3 rounded-xl bg-slate-100 dark:bg-white/10 text-xs font-semibold text-[#13151A] dark:text-[#F4EFE6] focus-ring"
                      >
                        Load
                      </button>
                    </div>

                    {/* Font Size Slider */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-600 dark:text-zinc-300">
                          {selectedNode.type === 'card' ? 'Title Size' : 'Font Size'}
                        </span>
                        <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                          {selectedNode.fontSize || (selectedNode.type === 'card' ? 18 : 24)}px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={72}
                        step={1}
                        value={selectedNode.fontSize || (selectedNode.type === 'card' ? 18 : 24)}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, { fontSize: parseInt(e.target.value, 10) }, true)
                        }
                        className="w-full accent-[var(--wheel-accent)]"
                      />
                    </div>

                    {/* Weight Buttons */}
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600 dark:text-zinc-300">Weight</span>
                      <div className="flex gap-1.5">
                        {[400, 600, 700].map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => onUpdateNode(selectedNode.id, { fontWeight: w }, true)}
                            className={`min-h-[38px] px-3 rounded-lg font-mono-tabular border focus-ring ${
                              (selectedNode.fontWeight || 700) === w
                                ? 'bg-[var(--wheel-accent)] text-[#13151A] border-[var(--wheel-accent)] font-bold'
                                : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300'
                            }`}
                          >
                            {w}
                          </button>
                        ))}
                      </div>
                    </div>
                  </section>
                )}

                {/* STAR-ONLY GEOMETRY */}
                {selectedNode.type === 'star' && (
                  <section className="space-y-3">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-600 dark:text-zinc-300">Star Points</span>
                        <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                          {selectedNode.pointsCount || 5}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={16}
                        step={1}
                        value={selectedNode.pointsCount || 5}
                        onChange={(e) => {
                          const pts = parseInt(e.target.value, 10);
                          onUpdateNode(selectedNode.id, { pointsCount: pts, anchors: undefined }, true);
                        }}
                        className="w-full accent-[var(--wheel-accent)]"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-600 dark:text-zinc-300">Inner Radius Ratio</span>
                        <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                          {Math.round((selectedNode.innerRadius || 0.45) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.2}
                        max={0.85}
                        step={0.05}
                        value={selectedNode.innerRadius || 0.45}
                        onChange={(e) => {
                          const ratio = parseFloat(e.target.value);
                          onUpdateNode(selectedNode.id, { innerRadius: ratio, anchors: undefined }, true);
                        }}
                        className="w-full accent-[var(--wheel-accent)]"
                      />
                    </div>
                  </section>
                )}

                {/* POLYGON-ONLY GEOMETRY (3–24 real vertices) */}
                {selectedNode.type === 'polygon' && (
                  <section className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-600 dark:text-zinc-300">Polygon Sides</span>
                      <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                        {selectedNode.sides || 6} pts
                      </span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={24}
                      step={1}
                      value={selectedNode.sides || 6}
                      onChange={(e) => {
                        const sides = parseInt(e.target.value, 10);
                        const nextAnchors = buildRegularPolygonAnchors(
                          selectedNode.width,
                          selectedNode.height,
                          sides
                        );
                        onUpdateNode(
                          selectedNode.id,
                          { sides, anchors: nextAnchors, anchorsModified: false },
                          true
                        );
                      }}
                      className="w-full accent-[var(--wheel-accent)]"
                    />
                  </section>
                )}

                {/* IMAGE SOURCE CONTROLS */}
                {selectedNode.type === 'image' && (
                  <section className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => onEditPixels?.(selectedNode.id)}
                      className="mb-2 flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#EB631B] text-[13px] font-bold text-white active:brightness-95"
                    >
                      Edit pixels
                    </button>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Image Asset</span>
                      <label className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-semibold text-[#13151A] dark:text-[#F4EFE6] flex items-center gap-1 cursor-pointer">
                        <Upload size={13} /> Replace
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = () => {
                              onUpdateNode(selectedNode.id, { imageUrl: String(reader.result || '') }, true);
                              onAnnounce('Updated image asset');
                            };
                            reader.readAsDataURL(file);
                          }}
                        />
                      </label>
                    </div>
                    <input
                      type="url"
                      placeholder="https://... or data:image/..."
                      value={selectedNode.imageUrl || ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { imageUrl: e.target.value }, true)}
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-xs text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                    />
                  </section>
                )}

                {/* BLOCK ICONS (bencho blocks: every icon is a swappable atom) */}
                {isBencho && (
                  <section className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/10">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Block Icons</h3>
                      <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">swap here; block taps stay with the block</span>
                    </div>
                    {(() => {
                      const dir = (selectedNode as { benchoBlock?: string }).benchoBlock || '';
                      const names = getBlockIcons(dir);
                      const ov = (selectedNode as { iconOverrides?: Record<string, string> }).iconOverrides;
                      if (names.length === 0) return (
                        <p className="text-xs text-slate-400 dark:text-zinc-500">
                          This block has no icons to swap.
                        </p>
                      );
                      return (
                        <div className="grid grid-cols-2 gap-1.5">
                          {names.map((nm) => (
                            <button
                              key={nm}
                              type="button"
                              onClick={() => onSwapBlockIcon?.(selectedNode.id, nm)}
                              className="flex items-center justify-between gap-2 min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                            >
                              <span className="font-mono-tabular text-[#13151A] dark:text-[#F4EFE6] truncate">
                                {(() => {
                                  const raw = ov ? (ov as Record<string, unknown>)[nm] : undefined;
                                  if (raw && typeof raw === 'object') {
                                    const bid = (raw as { ic?: string }).ic;
                                    return bid ? String(bid).replace(/^[^:]+\//, '') : nm;
                                  }
                                  return (raw as string) || nm;
                                })()}
                              </span>
                              <span className="text-[10px] font-semibold text-[var(--wheel-accent)] shrink-0">Swap</span>
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </section>
                )}

                {/* BLOCK SETTINGS (each block's own real knobs, from its real component signature) */}
                {isBencho && (() => {
                  const dir = (selectedNode as { benchoBlock?: string }).benchoBlock || '';
                  const spec = BENCHO_SETTINGS[dir];
                  if (!spec) return null;
                  const bp = ((selectedNode as { blockProps?: Record<string, unknown> }).blockProps || {}) as Record<string, unknown>;
                  const setProp = (name: string, value: unknown) =>
                    onUpdateNode(selectedNode.id, { blockProps: { ...bp, [name]: value } }, true);
                  const lookProps = spec.props.filter((p) => p.group !== 'motion' && p.kind !== 'color' && !['colors', 'palette', 'confetti'].includes(p.name));
                  return (
                    <section className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/10">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">{spec.name} settings</h3>
                        <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">{spec.cat}</span>
                      </div>
                      <p className="text-[11px] leading-snug text-slate-500 dark:text-zinc-400">{spec.desc}</p>
                      {spec.props.length === 0 && (
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                          {spec.swatches?.length ? 'Its colors live on the Colors tab.' : spec.colors.length > 0 ? 'Built-in palette, no editable knobs yet.' : 'This block runs on its built-in settings.'}
                        </p>
                      )}
                      {lookProps.length === 0 && spec.props.length > 0 && (
                        <p className="text-[11px] text-slate-400 dark:text-zinc-500">
                          Color and motion knobs live on the Colors and Motion tabs.
                        </p>
                      )}
                      {lookProps.map((p) => (
                        <BenchoPropRow key={p.name} p={p} bp={bp} setProp={setProp} />
                      ))}
                    </section>
                  );
                })()}

                {/* LANDINGKIT SETTINGS (kit items: token accent + style variant, live into the bundled component) */}
                {isLk && (() => {
                  const kit = (selectedNode as { lkKit?: string }).lkKit || 'industrial';
                  const st = (selectedNode as { lkStyle?: string }).lkStyle || '';
                  const acc = (selectedNode as { lkAccent?: string }).lkAccent || '';
                  const idx = LK_STYLES.findIndex((x) => x.id === st);
                  return (
                    <section className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/10">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Kit settings</h3>
                        <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">{kit}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 shrink-0">Accent color</label>
                        <input
                          type="color"
                          value={acc || '#F59E0B'}
                          onChange={(e) => onUpdateNode(selectedNode.id, { lkAccent: e.target.value }, true)}
                          className="w-10 h-8 rounded-lg border border-slate-200 dark:border-white/15 bg-transparent cursor-pointer"
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400 shrink-0">Style variant</label>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onUpdateNode(selectedNode.id, { lkStyle: LK_STYLES[idx <= 0 ? LK_STYLES.length - 1 : idx - 1].id }, true)}
                            className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-zinc-300 focus-ring"
                          >
                            Prev
                          </button>
                          <span className="text-[11px] font-mono-tabular text-[#13151A] dark:text-[#F4EFE6] min-w-[70px] text-center capitalize">
                            {st || 'kit default'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateNode(selectedNode.id, { lkStyle: LK_STYLES[idx < 0 ? 0 : (idx + 1) % LK_STYLES.length].id }, true)}
                            className="min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-white/10 text-[11px] font-semibold text-slate-600 dark:text-zinc-300 focus-ring"
                          >
                            Next
                          </button>
                        </div>
                      </div>
                      <p className="text-[11px] leading-snug text-slate-500 dark:text-zinc-400">
                        Accent recolors the component's accent tokens live; style swaps one of the 21 core token themes.
                      </p>
                    </section>
                  );
                })()}

                {/* RECT / CARD / IMAGE CORNER RADIUS */}
                {(selectedNode.type === 'rect' || selectedNode.type === 'card' || selectedNode.type === 'image') && !isBencho && (
                  <section className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-600 dark:text-zinc-300">Corner Radius</span>
                      <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                        {selectedNode.cornerRadius ?? 0}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={48}
                      step={1}
                      value={selectedNode.cornerRadius ?? 0}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, { cornerRadius: parseInt(e.target.value, 10) }, true)
                      }
                      className="w-full accent-[var(--wheel-accent)]"
                    />
                  </section>
                )}

                {/* COLOR PICKER + SWATCHES (Fill/Surface for shapes & cards, Ink for text, Stroke for lines) */}
                {selectedNode.type !== 'image' && !isBencho && (
                <section className="space-y-2.5 pt-1 border-t border-slate-200 dark:border-white/10">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                      {selectedNode.type === 'line'
                        ? 'Stroke Color'
                        : selectedNode.type === 'card'
                        ? 'Surface Color'
                        : selectedNode.type === 'text'
                        ? 'Text Color'
                        : 'Fill Color'}
                    </h3>
                    {selectedNode.type !== 'line' && selectedNode.type !== 'text' && (
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof selectedNode.fill === 'string') {
                            onUpdateNode(
                              selectedNode.id,
                              {
                                fill: {
                                  type: 'linear',
                                  angle: 135,
                                  stops: [
                                    { offset: 0, color: selectedNode.fill },
                                    { offset: 1, color: '#2563EB' },
                                  ],
                                },
                              },
                              true
                            );
                          } else {
                            onUpdateNode(
                              selectedNode.id,
                              { fill: selectedNode.fill.stops[0].color },
                              true
                            );
                          }
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-semibold text-[#13151A] dark:text-[#F4EFE6] focus-ring"
                      >
                        {typeof selectedNode.fill === 'string' ? 'Make Gradient' : 'Solid Fill'}
                      </button>
                    )}
                  </div>

                  {/* Native Color Picker + Swatches */}
                  {(() => {
                    const activeHex =
                      selectedNode.type === 'line'
                        ? selectedNode.stroke === 'transparent'
                          ? 'var(--wheel-accent)'
                          : selectedNode.stroke
                        : selectedNode.type === 'text' && selectedNode.textColor
                        ? selectedNode.textColor
                        : typeof selectedNode.fill === 'string'
                        ? selectedNode.fill
                        : selectedNode.fill.stops[0].color;
                    const applyPrimaryHex = (hex: string) => {
                      if (selectedNode.type === 'line') {
                        onUpdateNode(selectedNode.id, { stroke: hex }, true);
                      } else if (selectedNode.type === 'text') {
                        onUpdateNode(selectedNode.id, { fill: hex, textColor: hex }, true);
                      } else if (typeof selectedNode.fill === 'string') {
                        onUpdateNode(selectedNode.id, { fill: hex }, true);
                      } else {
                        onUpdateNode(
                          selectedNode.id,
                          {
                            fill: {
                              ...selectedNode.fill,
                              stops: [{ offset: 0, color: hex }, selectedNode.fill.stops[1]],
                            },
                          },
                          true
                        );
                      }
                    };
                    return (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <label className="relative w-10 h-10 rounded-xl border border-slate-300 dark:border-white/15 overflow-hidden shrink-0 cursor-pointer">
                            <input
                              type="color"
                              aria-label="Pick custom color"
                              value={activeHex.startsWith('#') && activeHex.length === 7 ? activeHex : 'var(--wheel-accent)'}
                              onChange={(e) => applyPrimaryHex(e.target.value)}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            />
                            <span
                              className="block w-full h-full"
                              style={{ backgroundColor: activeHex }}
                            />
                          </label>
                          <input
                            type="text"
                            aria-label="Hex color value"
                            value={activeHex}
                            onChange={(e) => applyPrimaryHex(e.target.value)}
                            className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-xs font-mono-tabular uppercase text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                          />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          {SWATCHES.map((hex) => (
                            <button
                              key={hex}
                              type="button"
                              aria-label={`Set color ${hex}`}
                              onClick={() => applyPrimaryHex(hex)}
                              className="w-9 h-9 rounded-xl border border-slate-300 dark:border-white/15 focus-ring"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Separate Ink / Text Color Picker for Cards */}
                  {selectedNode.type === 'card' && (
                    <div className="pt-2 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Text Ink Color</span>
                        {selectedNode.textColor && (
                          <button
                            type="button"
                            onClick={() => onUpdateNode(selectedNode.id, { textColor: undefined }, true)}
                            className="text-[11px] font-mono-tabular text-[var(--wheel-accent)] hover:underline"
                          >
                            Reset Auto
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <label className="relative w-9 h-9 rounded-xl border border-slate-300 dark:border-white/15 overflow-hidden shrink-0 cursor-pointer">
                          <input
                            type="color"
                            aria-label="Pick card ink color"
                            value={selectedNode.textColor || '#FFFFFF'}
                            onChange={(e) => onUpdateNode(selectedNode.id, { textColor: e.target.value }, true)}
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                          />
                          <span
                            className="block w-full h-full"
                            style={{ backgroundColor: selectedNode.textColor || '#FFFFFF' }}
                          />
                        </label>
                        {['#111214', '#F4F4F5', '#FFFFFF', 'var(--wheel-accent)', '#F59E0B'].map((ink) => (
                          <button
                            key={ink}
                            type="button"
                            aria-label={`Set ink ${ink}`}
                            onClick={() => onUpdateNode(selectedNode.id, { textColor: ink }, true)}
                            className="w-9 h-9 rounded-xl border border-slate-300 dark:border-white/15 focus-ring"
                            style={{ backgroundColor: ink }}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </section>
                )}

                {/* STROKE COLOR & WEIGHT (available for shapes, cards, lines, paths, blobs, and text) */}
                <section className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/10">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 dark:text-zinc-300">Stroke Weight</span>
                    <div className="flex items-center gap-2">
                      {selectedNode.type !== 'line' && (
                        <label className="relative w-7 h-7 rounded-lg border border-slate-300 dark:border-white/15 overflow-hidden cursor-pointer">
                          <input
                            type="color"
                            aria-label="Pick stroke color"
                            value={
                              selectedNode.stroke && selectedNode.stroke !== 'transparent'
                                ? selectedNode.stroke
                                : 'var(--wheel-accent)'
                            }
                            onChange={(e) =>
                              onUpdateNode(
                                selectedNode.id,
                                {
                                  stroke: e.target.value,
                                  strokeWidth: Math.max(1, selectedNode.strokeWidth || 2),
                                },
                                true
                              )
                            }
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                          />
                          <span
                            className="block w-full h-full"
                            style={{
                              backgroundColor:
                                selectedNode.stroke && selectedNode.stroke !== 'transparent'
                                  ? selectedNode.stroke
                                  : 'transparent',
                            }}
                          />
                        </label>
                      )}
                      <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                        {selectedNode.strokeWidth}px
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={selectedNode.type === 'line' ? 1 : 0}
                    max={16}
                    step={1}
                    value={selectedNode.strokeWidth}
                    onChange={(e) => {
                      const w = parseInt(e.target.value, 10);
                      const patch: Partial<SceneNode> = { strokeWidth: w };
                      if (w > 0 && selectedNode.stroke === 'transparent') {
                        patch.stroke = 'var(--wheel-accent)';
                      }
                      onUpdateNode(selectedNode.id, patch, true);
                    }}
                    className="w-full accent-[var(--wheel-accent)]"
                  />
                </section>

                {/* TRANSFORM (only for geometric shapes, paths & blobs — omitted for cards/text clutter) */}
                {(selectedNode.type === 'rect' ||
                  selectedNode.type === 'polygon' ||
                  selectedNode.type === 'star' ||
                  selectedNode.type === 'line' ||
                  selectedNode.type === 'path' ||
                  selectedNode.type === 'blob' ||
                  selectedNode.type === 'ellipse' ||
                  selectedNode.type === 'image') && (
                  <section className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Transform</h3>
                    <div className={`grid ${selectedNode.type === 'line' ? 'grid-cols-2' : 'grid-cols-4'} gap-2`}>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateNode(selectedNode.id, { rotation: (selectedNode.rotation + 15) % 360 }, true)
                        }
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 dark:text-[#F4EFE6] dark:hover:bg-white/5 text-xs font-medium flex items-center justify-center gap-1 focus-ring"
                      >
                        <RotateCw size={14} /> +15°
                      </button>
                      {selectedNode.type !== 'line' && (
                      <>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateNode(selectedNode.id, { scaleX: (selectedNode.scaleX || 1) * -1 }, true)
                        }
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 dark:text-[#F4EFE6] dark:hover:bg-white/5 text-xs font-medium flex items-center justify-center gap-1 focus-ring"
                      >
                        <FlipHorizontal size={14} /> Flip X
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateNode(selectedNode.id, { scaleY: (selectedNode.scaleY || 1) * -1 }, true)
                        }
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 dark:text-[#F4EFE6] dark:hover:bg-white/5 text-xs font-medium flex items-center justify-center gap-1 focus-ring"
                      >
                        <FlipVertical size={14} /> Flip Y
                      </button>
                      </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateNode(selectedNode.id, { rotation: 0, scaleX: 1, scaleY: 1 }, true)
                        }
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-white/10 dark:text-[#F4EFE6] dark:hover:bg-white/5 text-xs font-medium focus-ring"
                      >
                        Reset
                      </button>
                    </div>
                  </section>
                )}

                {/* MOTION EFFECT ATOMS (only for blobs, paths & shapes) */}
                {(selectedNode.type === 'blob' ||
                  selectedNode.type === 'path' ||
                  selectedNode.type === 'ellipse' ||
                  selectedNode.type === 'star') && (
                  <section className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                      Liquid &amp; Thermal FX
                    </h3>
                    <div className="grid grid-cols-3 gap-1.5">
                      {MOTION_ATOMS.map((atom) => {
                        const active = selectedNode.effects.includes(atom.id);
                        return (
                          <button
                            key={atom.id}
                            type="button"
                            onClick={() => toggleAtomOnSelected(atom.id)}
                            className={`min-h-[42px] px-2 rounded-xl border text-[11px] font-semibold focus-ring ${
                              active
                                ? 'border-[var(--wheel-accent)] bg-slate-100 dark:bg-white/10 text-[var(--wheel-accent)]'
                                : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300'
                            }`}
                          >
                            {atom.name.split(' ')[0]}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* OPACITY (universal, plus Blend Mode for non-text) */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 dark:text-zinc-300">Opacity</span>
                    <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">
                      {Math.round(selectedNode.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.05}
                    value={selectedNode.opacity}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, { opacity: parseFloat(e.target.value) }, true)
                    }
                    className="w-full accent-[var(--wheel-accent)]"
                  />

                  {selectedNode.type !== 'text' && selectedNode.type !== 'card' && (
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-600 dark:text-zinc-300">Blend Mode</span>
                      <select
                        value={selectedNode.blendMode}
                        onChange={(e) =>
                          onUpdateNode(
                            selectedNode.id,
                            { blendMode: e.target.value as BlendMode },
                            true
                          )
                        }
                        className="min-h-[40px] rounded-xl border border-slate-200 dark:border-white/10 px-2.5 text-xs bg-white dark:bg-[#222226] text-[#13151A] dark:text-[#F4EFE6] focus-ring"
                      >
                        {(
                          ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'difference'] as BlendMode[]
                        ).map((bm) => (
                          <option key={bm} value={bm}>
                            {bm}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}

        {/* ================= SHAPES ASSET TAB (UNIFIED PATH PRIMITIVES) ================= */}
        {activeTab === 'shapes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Unified Vector Shapes
              </h3>
              <span className="text-[10px] font-mono-tabular text-[var(--wheel-accent)]">REAL PATH NODES</span>
            </div>

            {/* Polygon Sides Pre-Selector */}
            <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/5 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600 dark:text-zinc-300">Polygon Default Sides</span>
                <span className="font-mono-tabular text-[var(--wheel-accent)] font-bold">{polygonCreateSides} pts</span>
              </div>
              <input
                type="range"
                min={3}
                max={24}
                step={1}
                value={polygonCreateSides}
                onChange={(e) => setPolygonCreateSides(parseInt(e.target.value, 10))}
                className="w-full accent-[var(--wheel-accent)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'rect', label: 'Rectangle', meta: '4-pt path', icon: Square },
                  { id: 'polygon', label: 'Polygon', meta: `${polygonCreateSides}-pt · scrub 3–24`, icon: Hexagon },
                  { id: 'ellipse', label: 'Ellipse', meta: '4-pt cubic', icon: Circle },
                  { id: 'star', label: 'Star', meta: '10-pt star', icon: Star },
                  { id: 'line', label: 'Line', meta: '2-pt stroke', icon: Minus },
                  { id: 'blob', label: 'Organic Blob', meta: 'Goo path', icon: Waves },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const isActive = activeTool === item.id;
                const dropShapeAtCenter = () => {
                  const w = item.id === 'line' ? 160 : 112;
                  const h = item.id === 'line' ? 4 : 112;
                  const raw: SceneNode = {
                    id: uid(item.id),
                    name: item.label,
                    type: item.id,
                    x: Math.round(artboard.width / 2 - w / 2),
                    y: Math.round(artboard.height / 2 - h / 2),
                    width: w,
                    height: h,
                    rotation: 0,
                    scaleX: 1,
                    scaleY: 1,
                    fill: item.id === 'line' ? 'transparent' : activeColor,
                    stroke: item.id === 'line' ? activeColor : 'transparent',
                    strokeWidth: item.id === 'line' ? 3 : 0,
                    opacity: 1,
                    blendMode: 'normal',
                    visible: true,
                    locked: false,
                    cornerRadius: item.id === 'rect' ? 8 : 0,
                    sides: item.id === 'polygon' ? polygonCreateSides : 6,
                    pointsCount: 5,
                    innerRadius: 0.45,
                    closed: item.id !== 'line',
                    effects: item.id === 'blob' ? ['metaball-goo'] : [],
                    keyframes: {},
                    staggerMs: 0,
                  };
                  const created: SceneNode = {
                    ...raw,
                    anchors: nodeToAnchors(raw).anchors,
                  };
                  onCommitNodes([...nodes, created], `Added ${item.label} to board`);
                  onSelectIds([created.id]);
                  onSelectTool('select');
                  if (window.innerWidth < 768) onChangeTab(null);
                };
                return (
                  <div
                    key={item.id}
                    className={`p-2.5 rounded-xl border flex flex-col gap-2 transition-colors ${
                      isActive
                        ? 'border-[var(--wheel-accent)] bg-slate-100 dark:bg-white/10'
                        : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0">
                        <Icon size={16} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{item.label}</div>
                        <div className="text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-400">
                          {item.meta}
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={dropShapeAtCenter}
                        className="min-h-[36px] rounded-lg bg-[var(--wheel-accent)] text-[#13151A] text-[11px] font-bold focus-ring"
                      >
                        Drop
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTool(item.id);
                          onChangeTab(null);
                          onAnnounce(`Drag on board to draw ${item.label}`);
                        }}
                        className="min-h-[36px] rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-semibold focus-ring"
                      >
                        Draw
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                onSelectTool('pen');
                onChangeTab(null);
                onAnnounce('Pen tool active — tap points on canvas');
              }}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-white/5 focus-ring"
            >
              <PenTool size={15} /> Start Freehand Pen Path
            </button>

            <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
              Every shape stores real path vertices underneath. Double-tap <strong className="text-[#13151A] dark:text-[#F4EFE6]">Select</strong> on the right wheel to switch to Direct Select and pull any vertex or handle.
            </p>
          </div>
        )}

        {/* ================= ICONS ASSET TAB ================= */}
        {activeTab === 'icons' && (() => {
          const dropIconAtCenter = (icon: IconEntry) => {
            const created: SceneNode = {
              id: uid(icon.id),
              name: icon.name,
              type: 'path',
              x: Math.round(artboard.width / 2 - 48),
              y: Math.round(artboard.height / 2 - 48),
              width: 96,
              height: 96,
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
              fill: 'transparent',
              stroke: activeColor,
              strokeWidth: 8,
              opacity: 1,
              blendMode: 'normal',
              visible: true,
              locked: false,
              cornerRadius: 0,
              sides: 6,
              pointsCount: 5,
              innerRadius: 0.45,
              closed: false,
              effects: [],
              keyframes: {},
              staggerMs: 0,
              anchors: icon.anchors,
              iconId: icon.id,
            };
            onCommitNodes([...nodes, created], `Added ${icon.name} icon`);
            onSelectIds([created.id]);
            onSelectTool('select');
            if (window.innerWidth < 768) onChangeTab(null);
          };
          return (
            <div className="space-y-4">
              <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                Monoline marks on a 24 grid. Tap one to drop it at the board center as a real vector path, then pull its vertices in direct select.
              </p>
              {!iconData ? (
                <div className="text-[11px] text-slate-500 dark:text-slate-400 py-4 text-center">Loading icons…</div>
              ) : iconData.cats.map((cat) => (
                <div key={cat} className="space-y-2">
                  <div className="text-[10px] font-semibold tracking-widest uppercase text-slate-400 dark:text-slate-500">
                    {cat}
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {iconData.list.filter((i) => i.category === cat).map((icon) => (
                      <button
                        key={icon.id}
                        type="button"
                        onClick={() => dropIconAtCenter(icon)}
                        className="p-2 pt-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-white/5 flex flex-col items-center gap-1.5 hover:border-[var(--wheel-accent)] hover:bg-slate-100 dark:hover:bg-white/10 active:scale-95 transition-colors"
                      >
                        <svg viewBox="0 0 96 96" className="w-8 h-8 text-slate-700 dark:text-slate-200" aria-hidden="true">
                          <path
                            d={anchorsToPathD(icon.anchors, false)}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={8}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                        <span className="text-[9px] leading-none text-slate-500 dark:text-slate-400 truncate max-w-full">
                          {icon.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {activeTab === 'images' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Images &amp; Media
              </h3>
              <span className="text-[10px] font-mono-tabular text-[var(--wheel-accent)]">UPLOAD · URL · PLACARDS</span>
            </div>

            {/* Upload Local Image */}
            <label className="w-full min-h-[52px] rounded-xl border-2 border-dashed border-slate-300 dark:border-white/20 hover:border-[var(--wheel-accent)] px-4 py-3 flex items-center justify-center gap-2 text-xs font-semibold cursor-pointer transition-colors">
              <Upload size={16} className="text-[var(--wheel-accent)]" />
              <span>Upload PNG, JPG, WebP, or SVG</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    const dataUrl = String(reader.result || '');
                    const img = new Image();
                    img.onload = () => {
                      const ratio = img.width / Math.max(1, img.height);
                      const w = Math.min(260, artboard.width - 48);
                      const h = Math.max(64, Math.round(w / Math.max(0.25, ratio)));
                      const imgNode: SceneNode = {
                        id: uid('img'),
                        name: file.name.replace(/\.[^.]+$/, '') || 'Image',
                        type: 'image',
                        x: Math.round(artboard.width / 2 - w / 2),
                        y: Math.round(artboard.height / 2 - h / 2),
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
                        keyframes: {},
                        staggerMs: 0,
                      };
                      onCommitNodes([...nodes, imgNode], `Added image: ${imgNode.name}`);
                      onSelectIds([imgNode.id]);
                      if (window.innerWidth < 768) onChangeTab(null);
                    };
                    img.src = dataUrl;
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>

            {/* Paste Image URL */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Insert Image from URL</label>
              <div className="flex gap-1.5">
                <input
                  type="url"
                  placeholder="https://images.unsplash.com/..."
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] px-3 text-xs text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                />
                <button
                  type="button"
                  disabled={!imageUrlInput.trim()}
                  onClick={() => {
                    const url = imageUrlInput.trim();
                    if (!url) return;
                    const imgNode: SceneNode = {
                      id: uid('img'),
                      name: 'Linked Image',
                      type: 'image',
                      x: Math.round(artboard.width / 2 - 120),
                      y: Math.round(artboard.height / 2 - 80),
                      width: 240,
                      height: 160,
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
                      imageUrl: url,
                      effects: [],
                      keyframes: {},
                      staggerMs: 0,
                    };
                    onCommitNodes([...nodes, imgNode], 'Added image from URL');
                    onSelectIds([imgNode.id]);
                    setImageUrlInput('');
                    if (window.innerWidth < 768) onChangeTab(null);
                  }}
                  className="min-h-[42px] px-3.5 rounded-xl bg-[var(--wheel-accent)] text-[#13151A] text-xs font-bold disabled:opacity-40 focus-ring shrink-0"
                >
                  Insert
                </button>
              </div>
            </div>

            {/* Starter Procedural Graphic Plates */}
            <section className="space-y-2 pt-1 border-t border-slate-200 dark:border-white/10">
              <h4 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Starter Graphic Plates</h4>
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    title: 'Thermal Bloom',
                    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><defs><radialGradient id="g" cx="50%" cy="50%" r="55%"><stop offset="0%" stop-color="#FA451C"/><stop offset="45%" stop-color="#FAD147"/><stop offset="75%" stop-color="#59B8EB"/><stop offset="100%" stop-color="#13151A"/></radialGradient></defs><rect width="320" height="200" fill="url(#g)"/><circle cx="160" cy="100" r="46" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="2"/></svg>`,
                  },
                  {
                    title: 'Grid Blueprint',
                    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#0F172A"/><path d="M0 40H320M0 80H320M0 120H320M0 160H320M40 0V200M80 0V200M120 0V200M160 0V200M200 0V200M240 0V200M280 0V200" stroke="#38BDF8" stroke-opacity="0.22"/><circle cx="160" cy="100" r="48" stroke="var(--wheel-accent)" stroke-width="3" fill="none"/></svg>`,
                  },
                  {
                    title: 'Studio Mono',
                    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#18181B"/><rect x="36" y="34" width="248" height="132" rx="18" fill="#27272A" stroke="#F4EFE6" stroke-opacity="0.25"/><circle cx="96" cy="100" r="28" fill="var(--wheel-accent)"/><rect x="144" y="82" width="108" height="12" rx="6" fill="#F4EFE6"/><rect x="144" y="106" width="76" height="10" rx="5" fill="#71717A"/></svg>`,
                  },
                ].map((plate) => {
                  const dataUri = `data:image/svg+xml;utf8,${encodeURIComponent(plate.svg)}`;
                  return (
                    <button
                      key={plate.title}
                      type="button"
                      onClick={() => {
                        const imgNode: SceneNode = {
                          id: uid('img'),
                          name: plate.title,
                          type: 'image',
                          x: Math.round(artboard.width / 2 - 120),
                          y: Math.round(artboard.height / 2 - 75),
                          width: 240,
                          height: 150,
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
                          imageUrl: dataUri,
                          effects: [],
                          keyframes: {},
                          staggerMs: 0,
                        };
                        onCommitNodes([...nodes, imgNode], `Added ${plate.title}`);
                        onSelectIds([imgNode.id]);
                        if (window.innerWidth < 768) onChangeTab(null);
                      }}
                      className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden bg-slate-900 flex flex-col text-left hover:border-[var(--wheel-accent)] transition-colors focus-ring"
                    >
                      <img src={dataUri} alt={plate.title} width={160} height={56} className="w-full h-14 object-cover" />
                      <span className="px-2 py-1.5 text-[10px] font-semibold text-zinc-200 truncate w-full">
                        {plate.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ================= LAYERS TAB ================= */}
        {activeTab === 'layers' && (
          <div className="space-y-4">
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Artboard Frame</h3>
              <div className="grid grid-cols-3 gap-2">
                {ARTBOARD_PRESETS.map((ab) => (
                  <button
                    key={ab.id}
                    type="button"
                    onClick={() => onChangeArtboard(ab)}
                    className={`min-h-[44px] px-2 rounded-xl border text-xs font-medium focus-ring ${
                      artboard.id === ab.id
                        ? 'border-[var(--wheel-accent)] bg-[var(--wheel-accent)] text-[#13151A] font-semibold'
                        : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300'
                    }`}
                  >
                    {ab.name.split(' ')[0]}
                  </button>
                ))}
              </div>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Scene Stack ({nodes.length})</h3>
              <div className="space-y-1.5">
                {[...nodes].reverse().map((node, revIdx) => {
                  const actualIdx = nodes.length - 1 - revIdx;
                  const isSel = selectedIds.includes(node.id);
                  return (
                    <div
                      key={node.id}
                      className={`min-h-[52px] px-3 py-1.5 rounded-xl border flex items-center justify-between gap-2 ${
                        isSel
                          ? 'border-[var(--wheel-accent)] bg-slate-100 dark:bg-white/10'
                          : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/5'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectIds([node.id])}
                        className="flex-1 text-left min-w-0 py-1 focus-ring rounded"
                      >
                        <div className="text-xs font-semibold text-[#13151A] dark:text-[#F4EFE6] truncate">
                          {node.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono-tabular">
                          {node.type} · {Math.round(node.opacity * 100)}% · {node.blendMode}
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label="Move layer up"
                          disabled={actualIdx >= nodes.length - 1}
                          onClick={() => {
                            const copy = [...nodes];
                            const [item] = copy.splice(actualIdx, 1);
                            copy.splice(actualIdx + 1, 0, item);
                            onCommitNodes(copy, 'Reordered layers');
                          }}
                          className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-zinc-300 disabled:opacity-25 focus-ring"
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label="Move layer down"
                          disabled={actualIdx <= 0}
                          onClick={() => {
                            const copy = [...nodes];
                            const [item] = copy.splice(actualIdx, 1);
                            copy.splice(actualIdx - 1, 0, item);
                            onCommitNodes(copy, 'Reordered layers');
                          }}
                          className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-zinc-300 disabled:opacity-25 focus-ring"
                        >
                          <ArrowDown size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label={node.visible ? 'Hide layer' : 'Show layer'}
                          onClick={() => onUpdateNode(node.id, { visible: !node.visible }, true)}
                          className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-zinc-300 focus-ring"
                        >
                          {node.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                        </button>
                        <button
                          type="button"
                          aria-label={node.locked ? 'Unlock layer' : 'Lock layer'}
                          onClick={() => onUpdateNode(node.id, { locked: !node.locked }, true)}
                          className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-slate-600 dark:text-zinc-300 focus-ring"
                        >
                          {node.locked ? <Lock size={15} /> : <Unlock size={15} />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* ================= MOTION ENGINE TAB ================= */}
        {activeTab === 'colors' && (
          <div className="space-y-4">
            {isBencho && benchoSpec ? (() => {
              const bp = ((selectedNode as { blockProps?: Record<string, unknown> }).blockProps || {}) as Record<string, unknown>;
              const dir = (selectedNode as { benchoBlock?: string }).benchoBlock || '';
              const setProp = (name: string, value: unknown) =>
                onUpdateNode(selectedNode.id, { blockProps: { ...bp, [name]: value } }, true);
              const swatches = benchoSpec.swatches || [];
              const colorProps = benchoSpec.props.filter((p) => p.kind === 'color');
              const paletteProps = benchoSpec.props.filter((p) => ['colors', 'palette', 'confetti'].includes(p.name));
              const ov = (bp.colors || {}) as Record<string, string>;
              const setSw = (key: string, hex: string | null) => {
                const next = { ...ov };
                if (hex) next[key] = hex; else delete next[key];
                setProp('colors', Object.keys(next).length ? next : undefined);
              };
              return (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">{benchoSpec.name} colors</h3>
                    <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400 dark:text-zinc-500">{benchoSpec.cat}</span>
                  </div>
                  {swatches.length === 0 && colorProps.length === 0 && paletteProps.length === 0 && (
                    <p className="text-[11px] text-slate-400 dark:text-zinc-500">This block runs on its built-in colors.</p>
                  )}
                  {swatches.map((sw) => {
                    const cur = ov[sw.key] || sw.hex;
                    const pickable = /^#[0-9a-fA-F]{6}$/.test(cur) ? cur : sw.hex;
                    return (
                      <div key={sw.key} className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="color"
                            value={pickable}
                            onChange={(e) => setSw(sw.key, e.target.value)}
                            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/15 bg-transparent cursor-pointer p-0"
                          />
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{sw.label}</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono-tabular text-slate-400 dark:text-zinc-500">{cur.toUpperCase()}</span>
                          {ov[sw.key] ? (
                            <button
                              type="button"
                              onClick={() => setSw(sw.key, null)}
                              className="text-[10px] font-semibold text-[var(--wheel-accent)]"
                            >
                              Reset
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                  {colorProps.map((p) => {
                    const swatchVal = (key: string) => {
                      const row = swatches.find((w) => w.key === key);
                      const o = (bp.colors as Record<string, unknown> | undefined)?.[key];
                      const h = typeof o === 'string' && /^#[0-9a-fA-F]{6}$/.test(o) ? o : row?.hex;
                      return h || null;
                    };
                    const rawDef = (BENCHO_COLOR_DEFAULTS[dir] || {})[p.name];
                    const def = typeof rawDef === 'string'
                      ? rawDef
                      : (rawDef && typeof rawDef === 'object' && 'swatch' in rawDef ? swatchVal(rawDef.swatch) : null);
                    const raw = bp[p.name];
                    const overridden = typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw);
                    const cur = overridden ? (raw as string) : (def || null);
                    return (
                      <div key={p.name} className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 cursor-pointer">
                          {cur ? (
                            <input
                              type="color"
                              value={cur}
                              onChange={(e) => setProp(p.name, e.target.value)}
                              className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/15 bg-transparent cursor-pointer p-0"
                            />
                          ) : (
                            <span className="w-8 h-8 rounded-lg border border-dashed border-slate-300 dark:border-white/20 bg-slate-100 dark:bg-white/5" aria-hidden="true" />
                          )}
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{p.label}</span>
                        </label>
                        <div className="flex items-center gap-2">
                          {cur ? (
                            <span className="text-[10px] font-mono-tabular text-slate-400 dark:text-zinc-500">{cur.toUpperCase()}</span>
                          ) : null}
                          {overridden ? (
                            <button
                              type="button"
                              onClick={() => {
                                const next = { ...bp };
                                delete next[p.name];
                                onUpdateNode(selectedNode.id, { blockProps: next }, true);
                              }}
                              className="text-[10px] font-semibold text-[var(--wheel-accent)]"
                            >
                              Reset
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                  {paletteProps.map((p) => {
                    const raw = String(bp[p.name] ?? '');
                    const hexes = raw.match(/#[0-9a-fA-F]{6}/g) || [];
                    const setHexes = (list: string[]) => setProp(p.name, list.length ? list.join(', ') : undefined);
                    return (
                      <div key={p.name} className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-white/10">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">{p.label}</span>
                          <label className="text-[10px] font-semibold text-[var(--wheel-accent)] cursor-pointer">
                            Add
                            <input
                              type="color"
                              value="#7c6cff"
                              onChange={(e) => setHexes([...hexes, e.target.value])}
                              className="sr-only"
                            />
                          </label>
                        </div>
                        {hexes.length === 0 && (
                          <p className="text-[11px] text-slate-400 dark:text-zinc-500">Built-in palette. Add colors to override.</p>
                        )}
                        {hexes.map((hx, i) => (
                          <div key={`${hx}-${i}`} className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="color"
                                value={hx}
                                onChange={(e) => setHexes(hexes.map((h, k) => (k === i ? e.target.value : h)))}
                                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-white/15 bg-transparent cursor-pointer p-0"
                              />
                              <span className="text-[10px] font-mono-tabular text-slate-400 dark:text-zinc-500">{hx.toUpperCase()}</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => setHexes(hexes.filter((_, k) => k !== i))}
                              className="text-[10px] font-semibold text-slate-400 dark:text-zinc-500"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </section>
              );
            })() : null}
          </div>
        )}
        {activeTab === 'motion' && (
          <div className="space-y-4">
            {isBencho && benchoSpec ? (() => {
              const bp = ((selectedNode as { blockProps?: Record<string, unknown> }).blockProps || {}) as Record<string, unknown>;
              const setProp = (name: string, value: unknown) =>
                onUpdateNode(selectedNode.id, { blockProps: { ...bp, [name]: value } }, true);
              const motionProps = benchoSpec.props.filter((p) => p.group === 'motion');
              if (motionProps.length === 0) return null;
              return (
                <section className="p-3 rounded-2xl bg-[#13151A] text-white space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-300">{benchoSpec.name} motion</h3>
                    <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500">{benchoSpec.cat}</span>
                  </div>
                  {motionProps.map((p) => (
                    <BenchoPropRow key={p.name} p={p} bp={bp} setProp={setProp} />
                  ))}
                </section>
              );
            })() : null}
            {/* Transport & Scrubbable Playhead with Beat Grid */}
            <section className="p-3 rounded-2xl bg-[#13151A] text-white space-y-3">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onMotionChange({ isPlaying: !motion.isPlaying })}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--wheel-accent)] text-[#13151A] text-xs font-semibold flex items-center gap-1.5 focus-ring"
                >
                  {motion.isPlaying ? <Pause size={15} /> : <Play size={15} />}
                  {motion.isPlaying ? 'Pause' : 'Play'}
                </button>
                <span className="font-mono-tabular text-xs text-slate-300">
                  {(motion.currentTimeMs / 1000).toFixed(2)}s / {(motion.durationMs / 1000).toFixed(2)}s
                </span>
                <button
                  type="button"
                  onClick={() => onMotionChange({ cutOnMotion: !motion.cutOnMotion })}
                  className={`min-h-[40px] px-2.5 rounded-lg text-xs font-medium focus-ring ${
                    motion.cutOnMotion ? 'bg-blue-600 text-white' : 'bg-white/10 text-slate-300'
                  }`}
                >
                  Cut-on-Motion
                </button>
              </div>

              {/* Beat Grid + Playhead Scrubber */}
              <div className="relative pt-2">
                <div className="flex justify-between px-1 mb-1">
                  {beatTimes.map((bt) => (
                    <button
                      key={bt}
                      type="button"
                      aria-label={`Jump to beat ${bt}ms`}
                      onClick={() => onMotionChange({ currentTimeMs: bt })}
                      className="w-2 h-3 rounded-full bg-white/25 hover:bg-[var(--wheel-accent)]"
                    />
                  ))}
                </div>
                <input
                  type="range"
                  min={0}
                  max={motion.durationMs}
                  step={motion.beatSnap ? Math.round(60000 / motion.bpm) : 20}
                  value={motion.currentTimeMs}
                  onChange={(e) =>
                    onMotionChange({
                      isPlaying: false,
                      currentTimeMs: parseFloat(e.target.value),
                    })
                  }
                  aria-label="Timeline playhead"
                  className="w-full accent-[var(--wheel-accent)]"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Beat Grid: {motion.bpm} BPM</span>
                <button
                  type="button"
                  onClick={() => onMotionChange({ beatSnap: !motion.beatSnap })}
                  className="px-2.5 py-1 rounded-lg bg-white/10 text-xs font-medium"
                >
                  Beat Snap: {motion.beatSnap ? 'On' : 'Off'}
                </button>
              </div>
            </section>

            {/* Easing Library & Stagger */}
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Non-Linear Easing &amp; Stagger</h3>
              <div className="grid grid-cols-3 gap-1.5">
                {(['spring', 'expo-out', 'quint-out', 'overshoot', 'elastic'] as EasingType[]).map(
                  (ez) => (
                    <button
                      key={ez}
                      type="button"
                      onClick={() => setSelectedEasing(ez)}
                      className={`min-h-[40px] rounded-xl border text-xs font-medium capitalize focus-ring ${
                        selectedEasing === ez
                          ? 'border-[var(--wheel-accent)] bg-[var(--wheel-accent)] text-[#13151A] font-semibold'
                          : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300'
                      }`}
                    >
                      {ez}
                    </button>
                  )
                )}
              </div>
              {selectedNode && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-600 dark:text-zinc-400 font-medium">Stagger Preset</span>
                  <div className="flex gap-1.5">
                    {[0, 30, 50, 80].map((ms) => (
                      <button
                        key={ms}
                        type="button"
                        onClick={() => onUpdateNode(selectedNode.id, { staggerMs: ms }, true)}
                        className={`min-h-[36px] px-2.5 rounded-lg text-xs font-mono-tabular border focus-ring ${
                          selectedNode.staggerMs === ms
                            ? 'bg-[var(--wheel-accent)] text-[#13151A] border-[var(--wheel-accent)] font-semibold'
                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-400'
                        }`}
                      >
                        {ms}ms
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Keyframing & Presets */}
            {selectedNode ? (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                    Keyframes · {selectedNode.name}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = applySpringBreathingPreset(selectedNode, selectedEasing);
                      onCommitNodes(
                        nodes.map((n) => (n.id === selectedNode.id ? updated : n)),
                        'Applied Spring Breathing'
                      );
                      onMotionChange({ isPlaying: true });
                      onAnnounce('Applied spring breathing keyframes');
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-[var(--wheel-accent)] text-[#13151A] text-xs font-semibold flex items-center gap-1 focus-ring"
                  >
                    <Flame size={14} /> Spring Breath
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {(['x', 'y', 'scale', 'rotation', 'opacity', 'morph'] as KeyframeProperty[]).map(
                    (prop) => {
                      const count = selectedNode.keyframes[prop]?.length || 0;
                      return (
                        <button
                          key={prop}
                          type="button"
                          onClick={() => addKeyframeAtPlayhead(prop)}
                          className="min-h-[44px] px-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium flex items-center justify-between focus-ring"
                        >
                          <span className="capitalize">{prop}</span>
                          <span className="font-mono-tabular text-[11px] text-[var(--wheel-accent)]">
                            +{count}
                          </span>
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Kinetic Type & Motion Presets */}
                <div className="space-y-1.5 pt-1">
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Kinetic Presets</h4>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['split-rise', 'Split Rise'],
                        ['thermal-pulse', 'Thermal Pulse'],
                        ['elastic-pop', 'Elastic Pop'],
                        ['wave-stagger', 'Wave Stagger'],
                      ] as [KineticPresetId, string][]
                    ).map(([pid, label]) => (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => {
                          const updated = applyKineticPreset(selectedNode, pid);
                          onCommitNodes(
                            nodes.map((n) => (n.id === selectedNode.id ? updated : n)),
                            `Applied ${label}`
                          );
                          onMotionChange({ isPlaying: true });
                          onAnnounce(`Applied ${label} preset`);
                        }}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-left hover:bg-slate-50 dark:hover:bg-white/5 focus-ring"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>
            ) : (
              <div className="py-4 text-center text-xs text-slate-500 dark:text-zinc-400 border border-dashed border-slate-200 dark:border-white/15 rounded-xl">
                Select an object to add keyframes or apply spring breathing.
              </div>
            )}

            {/* GSAP & Lottie Export */}
            <section className="space-y-2 pt-1">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Export Timeline</h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const code = exportGsapCode(nodes, motion.durationMs);
                    setExportOutput({ title: 'GSAP 3 Timeline Code', code, filename: 'timeline.ts' });
                    onAnnounce('Generated GSAP timeline code');
                  }}
                  className="min-h-[48px] px-3 rounded-xl bg-[var(--wheel-accent)] text-[#13151A] text-xs font-semibold flex items-center justify-center gap-1.5 focus-ring"
                >
                  <Code2 size={15} /> Export GSAP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const code = exportLottieJson(nodes, artboard, motion.durationMs);
                    setExportOutput({ title: 'Lottie JSON (v5.7)', code, filename: 'animation.json' });
                    onAnnounce('Generated Lottie JSON');
                  }}
                  className="min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-white/15 text-[#13151A] dark:text-[#F4EFE6] text-xs font-semibold flex items-center justify-center gap-1.5 focus-ring"
                >
                  <FileJson size={15} /> Export Lottie
                </button>
              </div>
            </section>
          </div>
        )}

        {/* ================= KITS TAB ================= */}
        {activeTab === 'kits' && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                {([['bencho', 'Bencho'], ['reactbits', 'Reactbits'], ['landingkit', 'Landkit'], ['blocksso', 'Blocks.so'], ['beui', 'beUI']] as const).map(([bid, blabel]) => (
                  <button
                    key={bid}
                    type="button"
                    onClick={() => { setCatKit(bid); setCatFilter('all'); setKitScreen('all'); setKitShelf(bid === 'bencho' ? 'inputs' : bid === 'reactbits' ? 'textfx' : 'inputs'); setBsFam('all'); setBuFam('all'); }}
                    className={`min-h-[36px] px-3.5 rounded-full text-[12px] font-semibold whitespace-nowrap border transition-colors focus-ring ${
                      catKit === bid
                        ? 'bg-[var(--wheel-accent)] text-[#18181B] border-[var(--wheel-accent)]'
                        : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] text-slate-600 dark:text-zinc-300'
                    }`}
                  >
                    {blabel}
                  </button>
                ))}
              </div>
            </section>

            {catKit === 'bencho' && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Block Kit // bencho
                </h3>
                <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-500">bencho.dev</span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                {KIT_PURPOSES.map(([pid, plabel]) => {
                  const n = BENCHO_BLOCKS.filter((b) => b.source !== 'reactbits' && kitPurposeOf(b.id) === pid).length;
                  if (n === 0) return null;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => { setKitShelf(pid); if (kitFilter === 'sounds') setKitFilter('all'); }}
                      className={`min-h-[36px] px-2.5 rounded-full text-[11px] font-mono-tabular font-semibold whitespace-nowrap border transition-colors focus-ring ${
                        kitShelf === pid
                          ? 'bg-[var(--wheel-accent)] text-[#18181B] border-[var(--wheel-accent)]'
                          : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {plabel} {n}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                {([['all', 'All'], ['touch', 'touch'], ['hover', 'hover-only'], ['self', 'self-running']] as ['all' | KitScreen, string][]).map(([sid, slabel]) => (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => setKitScreen(sid)}
                    className={`min-h-[28px] px-2.5 rounded-full text-[10px] font-mono-tabular font-semibold whitespace-nowrap border transition-colors focus-ring ${
                      kitScreen === sid
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-[#18181B] dark:border-[#18181B]'
                        : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] text-slate-600 dark:text-zinc-300'
                    }`}
                  >
                    {slabel}
                  </button>
                ))}
              </div>

              <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-500">
                <button type="button" onClick={() => setKitFilter('all')} className={`font-mono-tabular transition-colors ${kitFilter !== 'sounds' ? 'text-[var(--wheel-accent)] font-semibold' : ''}`}>{BENCHO_BLOCKS.length - RB_COUNT} bencho</button>
                {' · '}
                <button type="button" onClick={() => setKitFilter('sounds')} className={`font-mono-tabular transition-colors ${kitFilter === 'sounds' ? 'text-[var(--wheel-accent)] font-semibold' : ''}`}>30 sounds</button>
                {' · '}MIT · props are the knobs
              </p>

              {kitFilter === 'sounds' ? (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] p-3.5 space-y-2">
                  <div className="text-xs font-bold text-[#13151A] dark:text-[#F4EFE6]">30 synthesised sounds</div>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    play(&quot;tick&quot;) · one file, no audio assets · drawn from the bencho.dev sound set.
                  </p>
                  <code className="block text-[10px] font-mono-tabular text-amber-500">npx shadcn@latest add https://bencho.dev/r/like.json</code>
                </div>
              ) : benchoVisible.length === 0 ? (
                <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-500 py-6 text-center">
                  Nothing on this shelf yet, the next bencho wave lands here
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {benchoVisible.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onDropBencho(b.id)}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] hover:border-[var(--wheel-accent)] overflow-hidden text-left transition-colors focus-ring"
                    >
                      <div className="relative m-1.5 mb-0 h-[86px] rounded-lg bg-[#CBCBCB] border border-black/5 overflow-hidden">
                        <BenchoLivePreview id={b.id} name={b.name} />
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full text-[8px] font-mono-tabular bg-[#18181B]/90 text-[#F4EFE6] border border-white/40">{b.source === 'reactbits' ? 'reactbits' : 'bencho'}</span>
                      </div>
                      <div className="px-2 pt-1.5 pb-2">
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-xs font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">{b.name}</span>
                          <span className="text-[9px] font-mono-tabular uppercase text-amber-500 shrink-0">{b.cat}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">{b.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
            )}
            {catKit === 'reactbits' && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Block Kit // reactbits
                </h3>
                <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-500">reactbits.dev</span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                {KIT_PURPOSES.map(([pid, plabel]) => {
                  const n = BENCHO_BLOCKS.filter((b) => b.source === 'reactbits' && kitPurposeOf(b.id) === pid).length;
                  if (n === 0) return null;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => { setKitShelf(pid); if (kitFilter === 'sounds') setKitFilter('all'); }}
                      className={`min-h-[36px] px-2.5 rounded-full text-[11px] font-mono-tabular font-semibold whitespace-nowrap border transition-colors focus-ring ${
                        kitShelf === pid
                          ? 'bg-[var(--wheel-accent)] text-[#18181B] border-[var(--wheel-accent)]'
                          : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {plabel} {n}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                {([['all', 'All'], ['touch', 'touch'], ['hover', 'hover-only'], ['self', 'self-running']] as ['all' | KitScreen, string][]).map(([sid, slabel]) => (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => setKitScreen(sid)}
                    className={`min-h-[28px] px-2.5 rounded-full text-[10px] font-mono-tabular font-semibold whitespace-nowrap border transition-colors focus-ring ${
                      kitScreen === sid
                        ? 'bg-slate-900 text-white border-slate-900 dark:bg-[#18181B] dark:border-[#18181B]'
                        : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] text-slate-600 dark:text-zinc-300'
                      }`}
                  >
                    {slabel}
                  </button>
                ))}
              </div>
              <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-500">
                {RB_COUNT} reactbits · MIT · Commons Clause · props are the knobs
              </p>
              {rbVisible.length === 0 ? (
                <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-500 py-6 text-center">
                  Nothing on this shelf yet, the next reactbits wave lands here
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {rbVisible.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onDropBencho(b.id)}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] hover:border-[var(--wheel-accent)] overflow-hidden text-left transition-colors focus-ring"
                    >
                      <div className="relative m-1.5 mb-0 h-[86px] rounded-lg bg-[#CBCBCB] border border-black/5 overflow-hidden">
                        <BenchoLivePreview id={b.id} name={b.name} />
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full text-[8px] font-mono-tabular bg-[#18181B]/90 text-[#F4EFE6] border border-white/40">reactbits</span>
                      </div>
                      <div className="px-2 pt-1.5 pb-2">
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-xs font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">{b.name}</span>
                          <span className="text-[9px] font-mono-tabular uppercase text-amber-500 shrink-0">{b.cat}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">{b.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
            )}
        {catKit === 'blocksso' && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Block Kit // blocks.so
                </h3>
                <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-500">blocks.so</span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                {BS_FAMS.map(([fid, flabel]) => {
                  const n = BENCHO_BLOCKS.filter((b) => b.source === 'blocksso' && b.cat === fid).length;
                  if (n === 0) return null;
                  return (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => setBsFam(fid)}
                      className={`min-h-[36px] px-2.5 rounded-full text-[11px] font-mono-tabular font-semibold whitespace-nowrap border transition-colors focus-ring ${
                        bsFam === fid
                          ? 'bg-[var(--wheel-accent)] text-[#18181B] border-[var(--wheel-accent)]'
                          : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {flabel} {n}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-500">
                81 blocks · MIT · full sections, live on the board, atoms editable
              </p>
              {(() => {
                const bsVisible = BENCHO_BLOCKS.filter((b) => b.source === 'blocksso' && (bsFam === 'all' || b.cat === bsFam));
                return (
                <div className="grid grid-cols-2 gap-2">
                  {bsVisible.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onDropBencho(b.id)}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] hover:border-[var(--wheel-accent)] overflow-hidden text-left transition-colors focus-ring"
                    >
                      <div className="relative m-1.5 mb-0 h-[86px] rounded-lg bg-white border border-black/5 overflow-hidden flex items-center justify-center">
                        <span className="text-[10px] font-mono-tabular text-slate-400">{b.cats?.[0] || b.cat}</span>
                        <img
                          src={`${import.meta.env.BASE_URL}blocksso/t/${b.id.replace(/^bs-/, '')}.jpg`}
                          alt={b.name}
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover object-top"
                        />
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full text-[8px] font-mono-tabular bg-[#18181B]/90 text-[#F4EFE6] border border-white/40">blocks.so</span>
                      </div>
                      <div className="px-2 pt-1.5 pb-2">
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-xs font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">{b.name}</span>
                          <span className="text-[9px] font-mono-tabular uppercase text-amber-500 shrink-0">{b.cat}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">{b.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
                );
              })()}
            </section>
            )}
        {catKit === 'beui' && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Block Kit // beUI
                </h3>
                <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-500">beui.dev</span>
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                {BU_FAMS.map(([fid, flabel]) => {
                  const n = BENCHO_BLOCKS.filter((b) => b.source === 'beui' && b.cat === fid).length;
                  if (n === 0) return null;
                  return (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => setBuFam(fid)}
                      className={`min-h-[36px] px-2.5 rounded-full text-[11px] font-mono-tabular font-semibold whitespace-nowrap border transition-colors focus-ring ${
                        buFam === fid
                          ? 'bg-[var(--wheel-accent)] text-[#18181B] border-[var(--wheel-accent)]'
                          : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {flabel} {n}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-500">
                136 components · MIT · animated React, live on the board, atoms editable
              </p>
              {(() => {
                const buVisible = BENCHO_BLOCKS.filter((b) => b.source === 'beui' && (buFam === 'all' || b.cat === buFam));
                return (
                <div className="grid grid-cols-2 gap-2">
                  {buVisible.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onDropBencho(b.id)}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] hover:border-[var(--wheel-accent)] overflow-hidden text-left transition-colors focus-ring"
                    >
                      <div className="relative m-1.5 mb-0 h-[86px] rounded-lg overflow-hidden border border-black/5 bg-white">
                        <img
                          src={`${import.meta.env.BASE_URL}beui/t/${b.id.replace(/^be-/, '')}.jpg`}
                          alt={b.name}
                          loading="lazy"
                          className="absolute inset-0 h-full w-full object-cover object-top"
                        />
                        <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full text-[8px] font-mono-tabular bg-[#18181B]/90 text-[#F4EFE6] border border-white/40">beUI</span>
                      </div>
                      <div className="px-2 pt-1.5 pb-2">
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-xs font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">{b.name}</span>
                          <span className="text-[9px] font-mono-tabular uppercase text-amber-500 shrink-0">{b.cat}</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-zinc-400 truncate">{b.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
                );
              })()}
            </section>
            )}
        {catKit === 'landingkit' && (
          <>
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                {CATALOGUE_TABS.filter((t) => t.id !== 'bencho').map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => { setLkStyle(t.id); setCatFilter('all'); }}
                    className={`min-h-[36px] px-3.5 rounded-full text-[12px] font-semibold whitespace-nowrap border transition-colors focus-ring ${
                      lkStyle === t.id
                        ? 'bg-[var(--wheel-accent)] text-[#18181B] border-[var(--wheel-accent)]'
                        : 'border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] text-slate-600 dark:text-zinc-300'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </section>

              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                    LandingKit // {lkKit.charAt(0).toUpperCase() + lkKit.slice(1)}
                  </h3>
                  <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-500">designprompts.dev</span>
                </div>
                <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-zinc-500">
                  98 items in {lkKit.charAt(0).toUpperCase() + lkKit.slice(1)}: 37 Primitives, 58 Blocks, 3 Interfaces
                </p>
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll">
                  {([['all', 'All 98'], ['Primitive', 'Primitives 37'], ['Block', 'Blocks 58'], ['Interface', 'Interfaces 3']] as ['all' | 'Primitive' | 'Block' | 'Interface', string][]).map(([fid, flabel]) => (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => setCatFilter(fid)}
                      className={`min-h-[36px] px-2.5 rounded-full text-[11px] font-mono-tabular font-semibold whitespace-nowrap border transition-colors focus-ring ${
                        catFilter === fid
                          ? 'border-[var(--wheel-accent)] text-[var(--wheel-accent)] bg-[var(--wheel-accent)]/10'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300'
                      }`}
                    >
                      {flabel}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {CATALOGUE[lkKit].filter((it) => catFilter === 'all' || it.type === catFilter).map((item) => (
                    <button
                      key={item.slug}
                      type="button"
                      onClick={() => onDropCatalogue(lkKit, item)}
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] hover:border-[var(--wheel-accent)] overflow-hidden text-left transition-colors focus-ring"
                    >
                      <div className="m-1.5 mb-0 h-[86px] rounded-lg bg-[#F4EFE6] border border-black/5 overflow-hidden">
                        {(LK_PREVIEWS[lkKit] || []).includes(item.slug) ? (
                          <img
                            src={`${import.meta.env.BASE_URL}lk/${lkKit}/${item.slug}.jpg`}
                            alt={`${item.name} preview`}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <svg viewBox="0 0 160 90" className="h-full w-full" role="img" aria-label={`${item.name} preview`}>
                            <KitPreview slug={item.slug} accent={CATALOGUE_ACCENT[lkKit]} />
                          </svg>
                        )}
                      </div>
                      <div className="px-2 pt-1.5 pb-2">
                        <div className="text-xs font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">{item.name}</div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-mono-tabular text-[var(--wheel-accent)]">{item.type}</span>
                          <KitDots />
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            {lkKit === 'industrial' && (
            <>
            {/* Industrial Color & Token Systems */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Industrial Tokens
                </h3>
                <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-amber-500/15 text-amber-500">
                  RADIUS {tokens.radius}PX
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {COLOR_SYSTEMS.map((sys) => (
                  <button
                    key={sys.name}
                    type="button"
                    onClick={() => onApplyTokens(sys)}
                    className={`min-h-[52px] p-2.5 rounded border text-left flex items-center gap-2.5 focus-ring ${
                      tokens.name === sys.name
                        ? 'border-[#F59E0B] bg-amber-500/10'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <div className="flex -space-x-1 shrink-0">
                      <span
                        className="w-4 h-4 rounded-sm border border-white/30"
                        style={{ backgroundColor: sys.surface }}
                      />
                      <span
                        className="w-4 h-4 rounded-sm border border-white/30"
                        style={{ backgroundColor: sys.primary }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#13151A] dark:text-[#F4EFE6] truncate">
                        {sys.name}
                      </div>
                      <div className="text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-400">
                        {sys.radius}px corner
                      </div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Live Radius Token Slider */}
              <div className="pt-2 space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-600 dark:text-zinc-400">Global Corner Radius</span>
                  <span className="font-mono-tabular text-slate-500 dark:text-zinc-400">{tokens.radius}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={2}
                  value={tokens.radius}
                  onChange={(e) => onApplyTokens({ ...tokens, radius: parseInt(e.target.value, 10) })}
                  className="w-full accent-[#F59E0B]"
                />
              </div>
            </section>

            {/* Category Tabs + Industrial Catalogue */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  LandingKit // Industrial
                </h3>
                <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-zinc-500">
                  ACME PLATFORM SPEC
                </span>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {(
                  [
                    ['all', 'All'],
                    ['hero', 'Hero & Split'],
                    ['metrics', 'Metrics'],
                    ['pricing', 'Pricing'],
                    ['controls', 'Controls'],
                    ['shapes', 'Marks'],
                  ] as ['all' | KitCategory, string][]
                ).map(([catId, label]) => (
                  <button
                    key={catId}
                    type="button"
                    onClick={() => setIndustrialFilter(catId)}
                    className={`min-h-[36px] px-2.5 rounded text-[11px] font-mono-tabular font-semibold whitespace-nowrap border transition-colors focus-ring ${
                      industrialFilter === catId
                        ? 'bg-[#F59E0B] text-[#111214] border-[#F59E0B]'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-zinc-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                {KIT_CATALOG.filter((k) => industrialFilter === 'all' || k.category === industrialFilter).map((kit) => (
                  <button
                    key={kit.id}
                    type="button"
                    onClick={() => onDropKit(kit.id)}
                    className="w-full min-h-[72px] p-3 rounded border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] hover:border-[#F59E0B] flex items-center justify-between gap-3 text-left transition-colors focus-ring"
                  >
                    {/* Crisp Structural Mini-Schematic Preview */}
                    <div className="w-16 h-12 rounded-sm border border-slate-300 dark:border-zinc-700 bg-slate-100 dark:bg-[#18181B] p-1.5 shrink-0 flex flex-col justify-between">
                      {kit.id === 'ind-hero' && (
                        <>
                          <div className="w-6 h-1 rounded-sm bg-[#F59E0B]" />
                          <div className="w-11 h-1.5 rounded-sm bg-zinc-400 dark:bg-zinc-200" />
                          <div className="flex gap-1">
                            <div className="w-5 h-2 rounded-sm bg-[#F59E0B]" />
                            <div className="w-5 h-2 rounded-sm border border-zinc-500" />
                          </div>
                        </>
                      )}
                      {kit.id === 'ind-split' && (
                        <div className="grid grid-cols-2 gap-1 h-full">
                          <div className="flex flex-col justify-center gap-1">
                            <div className="w-full h-1 bg-zinc-400 dark:bg-zinc-300" />
                            <div className="w-4/5 h-1 bg-zinc-500" />
                          </div>
                          <div className="border border-zinc-600 bg-amber-500/25 rounded-sm" />
                        </div>
                      )}
                      {kit.id === 'ind-metrics' && (
                        <div className="grid grid-cols-3 gap-1 h-full">
                          <div className="border border-zinc-600 rounded-sm bg-zinc-800/40" />
                          <div className="border border-[#F59E0B] rounded-sm bg-amber-500/20" />
                          <div className="border border-zinc-600 rounded-sm bg-zinc-800/40" />
                        </div>
                      )}
                      {kit.id === 'ind-pricing' && (
                        <div className="grid grid-cols-2 gap-1 h-full">
                          <div className="border border-zinc-600 rounded-sm" />
                          <div className="border border-[#F59E0B] rounded-sm bg-amber-500/15" />
                        </div>
                      )}
                      {kit.id === 'ind-command' && (
                        <div className="flex items-center gap-1 my-auto">
                          <div className="flex-1 h-3 border border-zinc-500 rounded-sm" />
                          <div className="w-4 h-3 bg-[#F59E0B] rounded-sm" />
                        </div>
                      )}
                      {kit.id === 'ind-tabs' && (
                        <div className="flex items-center gap-0.5 border border-zinc-600 p-0.5 my-auto rounded-sm">
                          <div className="w-4 h-2 bg-[#F59E0B] rounded-sm" />
                          <div className="w-4 h-2 bg-zinc-700 rounded-sm" />
                          <div className="w-4 h-2 bg-zinc-700 rounded-sm" />
                        </div>
                      )}
                      {(kit.id === 'shape-starburst' || kit.id === 'shape-blob') && (
                        <div className="w-6 h-6 m-auto rounded-full bg-amber-500/30 border border-[#F59E0B]" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="text-[10px] font-mono-tabular font-semibold text-[#F59E0B] tracking-wider">
                        {kit.tag}
                      </div>
                      <div className="text-xs font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">
                        {kit.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                        {kit.subtitle}
                      </div>
                    </div>

                    <span className="min-w-[36px] min-h-[36px] rounded bg-slate-200/80 dark:bg-white/10 flex items-center justify-center text-[#13151A] dark:text-[#F4EFE6] shrink-0">
                      <Plus size={16} />
                    </span>
                  </button>
                ))}
              </div>
            </section>
            </>
            )}
          </>
        )}
          </div>
        )}

        {/* ================= PLUG-INS TAB (LINK FETCHER, SANDBOX & FIGMA BRIDGE) ================= */}
        {/* ================= IMPORT (SVG / AI / PDF / PSD / JSON files) ================= */}
        {activeTab === 'import' && (
          <div className="space-y-4">
            {/* Upload Local File (.json / .svg) or Paste JSON/SVG */}
            <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Import JSON, SVG, PDF, AI or PSD</h3>
                <label className="min-h-[34px] px-2.5 rounded-lg bg-slate-100 dark:bg-white/10 text-xs font-semibold text-[#13151A] dark:text-[#F4EFE6] flex items-center gap-1 cursor-pointer">
                  <Upload size={13} /> Upload File
                  <input
                    type="file"
                    accept=".json,.svg,.ai,.eps,.psd,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (/\.(ai|psd|pdf)$/i.test(file.name)) {
                        const importAsImage = (img: { dataUrl: string; name: string; width: number; height: number; source: string }) => {
                          const ratio = img.width / Math.max(1, img.height);
                          const w = Math.min(420, artboard.width - 48);
                          const h = Math.max(64, Math.round(w / Math.max(0.25, ratio)));
                          const imgNode: SceneNode = {
                            id: uid('img'),
                            name: img.name,
                            type: 'image',
                            x: Math.round(artboard.width / 2 - w / 2),
                            y: Math.round(artboard.height / 2 - h / 2),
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
                            imageUrl: img.dataUrl,
                            effects: [],
                            keyframes: {},
                            staggerMs: 0,
                          };
                          onCommitNodes([...nodes, imgNode], `Imported ${img.source.toUpperCase()}: ${img.name}`);
                          onSelectIds([imgNode.id]);
                          if (window.innerWidth < 768) onChangeTab(null);
                        };
                        // Try TRUE vector extraction first: real editable shapes.
                        tryVectorDocumentImport(file).then((vec) => {
                          if (vec) {
                            const created = importSvgString(vec.svg);
                            if (created.length) {
                              const xs = created.map((n) => n.x);
                              const ys = created.map((n) => n.y);
                              const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
                              const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
                              const dx = Math.round(artboard.width / 2 - cx);
                              const dy = Math.round(artboard.height / 2 - cy);
                              const shifted = created.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
                              onCommitNodes([...nodes, ...shifted], `Imported ${shifted.length} vector shapes: ${file.name}`);
                              onSelectIds(shifted.map((n) => n.id));
                              if (window.innerWidth < 768) onChangeTab(null);
                              return;
                            }
                          }
                          if (/\.psd$/i.test(file.name)) {
                            // True PSD first: real layers as editable nodes.
                            tryPsdLayerImport(file, Math.min(420, artboard.width - 48)).then((res) => {
                              if (res && res.nodes.length) {
                                const xs = res.nodes.map((n) => n.x);
                                const ys = res.nodes.map((n) => n.y);
                                const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
                                const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
                                const dx = Math.round(artboard.width / 2 - cx);
                                const dy = Math.round(artboard.height / 2 - cy);
                                const shifted = res.nodes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
                                onCommitNodes([...nodes, ...shifted], `Imported ${shifted.length} PSD layers: ${file.name}`);
                                onSelectIds(shifted.map((n) => n.id));
                                if (window.innerWidth < 768) onChangeTab(null);
                                return;
                              }
                              importDocumentFile(file).then(importAsImage).catch((err) => {
                                onAnnounce(err instanceof Error ? err.message : 'Could not read that file');
                              });
                            }).catch(() => {
                              importDocumentFile(file).then(importAsImage).catch((err) => {
                                onAnnounce(err instanceof Error ? err.message : 'Could not read that file');
                              });
                            });
                            return;
                          }
                          importDocumentFile(file).then(importAsImage).catch((err) => {
                            onAnnounce(err instanceof Error ? err.message : 'Could not read that file');
                          });
                        }).catch((err) => {
                          onAnnounce(err instanceof Error ? err.message : 'Could not read that file');
                        });
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => {
                        const content = String(reader.result || '');
                        setFigmaInput(content);
                        try {
                          if (file.name.endsWith('.svg') || content.trim().startsWith('<svg')) {
                            const created = importSvgString(content);
                            if (created.length > 0) {
                              onCommitNodes([...nodes, ...created], `Imported ${created.length} SVG shapes`);
                              onSelectIds(created.map((n) => n.id));
                            }
                          } else {
                            const res = importFigmaJson(content);
                            if (res.count > 0) {
                              onCommitNodes([...nodes, ...res.nodes], `Imported ${res.count} JSON layers`);
                              onSelectIds(res.nodes.map((n) => n.id));
                            }
                          }
                        } catch {
                          onAnnounce('Loaded file into editor — check format');
                        }
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>
              </div>
              <textarea
                rows={4}
                value={figmaInput}
                onChange={(e) => setFigmaInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#161616] p-2.5 text-xs font-mono-tabular text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
              />
              <button
                type="button"
                onClick={() => {
                  try {
                    if (figmaInput.trim().startsWith('<svg')) {
                      const created = importSvgString(figmaInput);
                      if (created.length === 0) {
                        onAnnounce('No SVG shapes found');
                        return;
                      }
                      onCommitNodes([...nodes, ...created], `Imported ${created.length} SVG layers`);
                      onSelectIds(created.map((n) => n.id));
                    } else {
                      const res = importFigmaJson(figmaInput);
                      if (res.count === 0) {
                        onAnnounce('No Figma vector nodes found in JSON');
                        return;
                      }
                      onCommitNodes([...nodes, ...res.nodes], 'Imported Figma JSON');
                      onSelectIds(res.nodes.map((n) => n.id));
                      onAnnounce(`Imported ${res.count} layers`);
                    }
                  } catch {
                    onAnnounce('Invalid JSON or SVG format');
                  }
                }}
                className="w-full min-h-[44px] rounded-xl bg-slate-100 dark:bg-white/10 text-[#13151A] dark:text-[#F4EFE6] text-xs font-semibold flex items-center justify-center gap-2 focus-ring"
              >
                <Upload size={15} /> Map JSON / SVG to Board
              </button>
            </section>
          </div>
        )}
        {activeTab === 'figma' && (
          <div className="space-y-4">
            {/* Automatic Plugin Link Fetcher */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Fetch Plugin from Link
                </h3>
                <span className="text-[10px] font-mono-tabular text-[var(--wheel-accent)]">GITHUB · FIGMA · RAW</span>
              </div>
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <Link2 size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type="url"
                    placeholder="https://github.com/owner/figma-plugin or figma.com/community/plugin/..."
                    value={pluginUrlInput}
                    onChange={(e) => setPluginUrlInput(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-[#161616] pl-8 pr-3 text-xs text-[#13151A] dark:text-[#F4EFE6] focus:outline-none focus:ring-2 focus:ring-[var(--wheel-accent)]"
                  />
                </div>
                <button
                  type="button"
                  disabled={fetchingPlugin || !pluginUrlInput.trim()}
                  onClick={async () => {
                    setFetchingPlugin(true);
                    setPluginError(null);
                    try {
                      const fetched = await fetchPluginFromLink(pluginUrlInput);
                      setInstalledPlugins((prev) => [
                        fetched,
                        ...prev.filter((p) => p.sourceUrl !== fetched.sourceUrl),
                      ]);
                      setPluginUrlInput('');
                      onAnnounce(`Fetched plug-in: ${fetched.name}`);
                    } catch (err) {
                      setPluginError((err as Error)?.message || 'Could not fetch plugin from that link.');
                    } finally {
                      setFetchingPlugin(false);
                    }
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[var(--wheel-accent)] text-[#13151A] text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 focus-ring shrink-0"
                >
                  {fetchingPlugin ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
                  Fetch
                </button>
              </div>
              {pluginError && (
                <p className="text-xs text-rose-500 font-medium">{pluginError}</p>
              )}
            </section>

            {/* Installed Plug-ins Shelf */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">
                  Installed Plug-ins ({installedPlugins.length})
                </h3>
              </div>
              {installedPlugins.length === 0 ? (
                <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-white/15 text-xs text-slate-500 dark:text-zinc-400">
                  Paste a GitHub plug-in repo (or a raw manifest.json / JSON / SVG URL) above to pull it into this shelf.
                </div>
              ) : (
                <div className="space-y-2">
                  {installedPlugins.map((plug) => (
                    <div
                      key={plug.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-[#111214] space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">
                              {plug.name}
                            </span>
                            <span className="text-[10px] font-mono-tabular uppercase px-1.5 py-0.5 rounded bg-orange-500/15 text-[var(--wheel-accent)]">
                              {plug.kind}
                            </span>
                          </div>
                          {plug.description && (
                            <p className="text-[11px] text-slate-500 dark:text-zinc-400 line-clamp-2 mt-0.5">
                              {plug.description}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove ${plug.name}`}
                          onClick={() =>
                            setInstalledPlugins((prev) => prev.filter((p) => p.id !== plug.id))
                          }
                          className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 shrink-0 focus-ring"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(plug.codeJs || plug.rawPayload) && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                if (plug.rawPayload) {
                                  if (plug.kind === 'svg' || plug.rawPayload.trim().startsWith('<svg')) {
                                    const created = importSvgString(plug.rawPayload);
                                    if (created.length === 0) {
                                      onAnnounce('No SVG shapes found in payload');
                                      return;
                                    }
                                    onCommitNodes([...nodes, ...created], `Imported ${created.length} SVG layers`);
                                    onSelectIds(created.map((n) => n.id));
                                  } else {
                                    const res = importFigmaJson(plug.rawPayload);
                                    onCommitNodes([...nodes, ...res.nodes], `Imported ${res.count} JSON layers`);
                                    onSelectIds(res.nodes.map((n) => n.id));
                                  }
                                } else if (plug.codeJs) {
                                  const res = await runFigmaPluginShim(
                                    plug.codeJs,
                                    nodes,
                                    selectedIds,
                                    artboard,
                                    (html) => setActivePluginUi({ ...plug, uiHtml: html })
                                  );
                                  if (res.createdNodes.length > 0) {
                                    onCommitNodes(
                                      [...nodes, ...res.createdNodes],
                                      res.notice || `Ran ${plug.name} (+${res.createdNodes.length} layers)`
                                    );
                                    onSelectIds(res.createdNodes.map((n) => n.id));
                                  } else {
                                    onAnnounce(res.notice || `Executed ${plug.name}`);
                                  }
                                }
                              } catch (err: any) {
                                onAnnounce(`Plugin note: ${err?.message || 'Could not execute plugin script'}`);
                              }
                            }}
                            className="min-h-[36px] px-3 rounded-lg bg-[var(--wheel-accent)] text-[#13151A] text-xs font-bold flex items-center gap-1 focus-ring"
                          >
                            <Play size={13} /> Run on Board
                          </button>
                        )}

                        {plug.uiHtml && (
                          <button
                            type="button"
                            onClick={() => setActivePluginUi(plug)}
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-semibold flex items-center gap-1 focus-ring"
                          >
                            <ExternalLink size={13} /> Open UI
                          </button>
                        )}

                        {(plug.codeJs || plug.manifestJson) && (
                          <button
                            type="button"
                            onClick={() =>
                              setExportOutput({
                                title: `${plug.name} Source`,
                                code: plug.codeJs || plug.manifestJson || '',
                                filename: plug.codeJs ? 'code.js' : 'manifest.json',
                              })
                            }
                            className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-white/15 text-xs font-semibold flex items-center gap-1 focus-ring"
                          >
                            <Code2 size={13} /> Code
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>


            {/* Export Board as Figma Desktop Plugin */}
            <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400">Export Figma Plugin Package</h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const pkg = exportFigmaPluginPackage(nodes, artboard);
                    setExportOutput({
                      title: 'Figma Plugin code.ts',
                      code: pkg.pluginCodeTs,
                      filename: 'code.ts',
                    });
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold flex items-center justify-center gap-1.5 focus-ring"
                >
                  <Code2 size={15} /> View code.ts
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pkg = exportFigmaPluginPackage(nodes, artboard);
                    setExportOutput({
                      title: 'Figma manifest.json',
                      code: pkg.manifestJson,
                      filename: 'manifest.json',
                    });
                  }}
                  className="min-h-[44px] rounded-xl border border-slate-300 dark:border-white/15 text-xs font-semibold flex items-center justify-center gap-1.5 focus-ring"
                >
                  <Sliders size={15} /> View manifest
                </button>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Sandboxed Plugin UI Preview Modal */}
      {activePluginUi?.uiHtml && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#222227] rounded-2xl shadow-2xl border border-slate-200 dark:border-white/10 overflow-hidden flex flex-col max-h-[78vh]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <span className="text-sm font-bold text-[#13151A] dark:text-[#F4EFE6] truncate">
                {activePluginUi.name} · UI Preview
              </span>
              <button
                type="button"
                onClick={() => setActivePluginUi(null)}
                aria-label="Close plugin UI"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 dark:text-zinc-400 focus-ring"
              >
                <X size={18} />
              </button>
            </div>
            <iframe
              title={`${activePluginUi.name} sandbox UI`}
              sandbox="allow-scripts"
              srcDoc={activePluginUi.uiHtml}
              className="w-full h-96 bg-white border-0"
            />
          </div>
        </div>
      )}

      {/* Code / JSON Export Modal Overlay */}
      {exportOutput && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white dark:bg-[#222227] rounded-xl shadow-2xl border border-slate-200 dark:border-white/10 overflow-hidden flex flex-col max-h-[80vh]">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between">
              <span className="text-sm font-bold text-[#13151A] dark:text-[#F4EFE6]">{exportOutput.title}</span>
              <button
                type="button"
                onClick={() => setExportOutput(null)}
                aria-label="Close export preview"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 dark:text-zinc-400 focus-ring"
              >
                <X size={18} />
              </button>
            </div>
            <pre className="p-4 overflow-auto text-xs font-mono-tabular bg-slate-950 text-slate-100 flex-1">
              {exportOutput.code}
            </pre>
            <div className="p-3 border-t border-slate-200 dark:border-white/10 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => copyText(exportOutput.code, exportOutput.title)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-white/15 dark:text-[#F4EFE6] text-xs font-semibold flex items-center gap-1.5 focus-ring"
              >
                {copiedFlag ? <Check size={15} /> : <Copy size={15} />}
                {copiedFlag ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={() => downloadFile(exportOutput.code, exportOutput.filename)}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--wheel-accent)] text-[#13151A] text-xs font-semibold flex items-center gap-1.5 focus-ring"
              >
                <Download size={15} /> Download {exportOutput.filename}
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
