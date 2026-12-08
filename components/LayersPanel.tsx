import { useMemo, useState, type CSSProperties } from 'react';
import type { SceneNode } from '../types';
import {
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  Square,
  Minus,
  Star,
  Circle as CircleIcon,
  Image as ImageIcon,
  Type as TypeIcon,
} from './lucideShim';

/* Layers side-tab panel — riso styling per mock_layers4_hi.png (approved Dec 7, 2026).
   Effects and color only: riso grain, muted inks, misregistered plates, speck ticks.
   No sigils, no corner markers, no purple gradient, no theme beyond color + effects. */

const PANEL_W = 300;

const GRAIN_BG =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E\")";

const grainStyle: CSSProperties = {
  backgroundImage: GRAIN_BG,
  opacity: 0.14,
  mixBlendMode: 'multiply',
  pointerEvents: 'none',
};

const PAIRS = [
  { base: '#DFA6C2', ink: '#45203A', plate: '#C77FA8' },
  { base: '#AEAEE0', ink: '#35355A', plate: '#8F8FC7' },
];

function hashStr(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function RisoSwatch({ seed }: { seed: string }) {
  const p = PAIRS[hashStr(seed) % PAIRS.length];
  return (
    <span
      className="relative inline-block overflow-hidden shrink-0"
      style={{ width: 18, height: 18, borderRadius: 6, background: p.base, boxShadow: `inset 0 0 0 1.5px ${p.ink}` }}
    >
      <span
        className="absolute"
        style={{ inset: 0, borderRadius: 6, background: p.plate, transform: 'translate(2px,-2px)', opacity: 0.85 }}
      />
      <span className="absolute" style={{ ...grainStyle, borderRadius: 6 }} />
    </span>
  );
}

function TypeGlyph({ node }: { node: SceneNode }) {
  const cls = 'w-[22px] h-[22px] rounded-[7px] flex items-center justify-center shrink-0';
  const bg = 'rgba(255,255,255,0.08)';
  if (node.type === 'text') {
    return (
      <span className={cls} style={{ background: bg }}>
        <TypeIcon size={12} className="text-zinc-300" />
      </span>
    );
  }
  const Icon =
    node.type === 'ellipse'
      ? CircleIcon
      : node.type === 'image'
      ? ImageIcon
      : node.type === 'line'
      ? Minus
      : node.type === 'star' || node.type === 'polygon'
      ? Star
      : Square;
  return (
    <span className={cls} style={{ background: bg }}>
      <Icon size={12} className="text-zinc-300" />
    </span>
  );
}

const BLOB_D =
  'M62 6 C92 2 114 24 110 50 C107 74 96 100 66 106 C40 111 14 94 10 64 C6 36 28 10 62 6 Z';
const CRESCENT_D =
  'M58 18 C80 15 98 30 96 48 C84 37 62 33 46 39 C50 26 52 20 58 18 Z';

function GooBlob() {
  return (
    <div className="absolute pointer-events-none" style={{ left: -42, bottom: -40, zIndex: 0 }}>
      <svg width="86" height="80" viewBox="0 0 120 112" fill="none">
        <defs>
          <filter id="gooGrainF" x="0" y="0" width="120" height="112">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
          </filter>
          <clipPath id="gooBlobClip">
            <path d={BLOB_D} />
          </clipPath>
        </defs>
        <path d={BLOB_D} transform="translate(3,3) rotate(2 60 56)" stroke="#AEAEE0" strokeWidth="1.5" opacity="0.9" />
        <path d={BLOB_D} fill="#D9A6BE" stroke="#45203A" strokeWidth="3" />
        <path d={CRESCENT_D} fill="#C77FA8" opacity="0.5" />
        <rect width="120" height="112" filter="url(#gooGrainF)" opacity="0.14" style={{ mixBlendMode: 'multiply' }} clipPath="url(#gooBlobClip)" />
      </svg>
    </div>
  );
}

function PullTab({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={open ? 'Close layers panel' : 'Open layers panel'}
      aria-expanded={open}
      onClick={onToggle}
      className="absolute focus-ring"
      style={{
        left: -24,
        top: '50%',
        transform: 'translateY(-50%)',
        width: 24,
        height: 56,
        background: '#D9A6BE',
        border: '1.5px solid #45203A',
        borderRight: 'none',
        borderRadius: '13px 0 0 13px',
        zIndex: 3,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        boxShadow: '2px 2px 8px rgba(0,0,0,0.35)',
      }}
    >
      <span style={{ width: 12, height: 3, background: '#45203A', borderRadius: 2 }} />
      <span style={{ width: 8, height: 3, background: '#7E4663', borderRadius: 2 }} />
      <span style={{ width: 12, height: 3, background: '#45203A', borderRadius: 2 }} />
      <span style={{ position: 'absolute', bottom: 6, left: 6, width: 3, height: 3, background: '#45203A', borderRadius: 1 }} />
      <span style={{ position: 'absolute', bottom: 6, right: 6, width: 3, height: 3, background: '#45203A', borderRadius: 1 }} />
      <span style={{ ...grainStyle, position: 'absolute', inset: 0, borderRadius: '13px 0 0 13px' }} />
    </button>
  );
}

export interface LayersPanelProps {
  open: boolean;
  onToggle: () => void;
  nodes: SceneNode[];
  selectedIds: string[];
  boardName: string;
  onSelectIds: (ids: string[]) => void;
  onUpdateNode: (id: string, patch: Partial<SceneNode>, commit?: boolean) => void;
  onGroupSelection: () => void;
  onAddLayer: () => void;
}

type Row =
  | { kind: 'block'; gid: string; name: string; members: SceneNode[] }
  | { kind: 'layer'; node: SceneNode; inBlock: boolean };

export function LayersPanel({
  open,
  onToggle,
  nodes,
  selectedIds,
  boardName,
  onSelectIds,
  onUpdateNode,
  onGroupSelection,
  onAddLayer,
}: LayersPanelProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const { rows, blockCount, looseCount } = useMemo(() => {
    const rows: Row[] = [];
    const emitted = new Set<string>();
    const reversed = [...nodes].reverse();
    for (const n of reversed) {
      if (n.groupId) {
        if (emitted.has(n.groupId)) continue;
        emitted.add(n.groupId);
        const members = nodes.filter((m) => m.groupId === n.groupId).reverse();
        rows.push({ kind: 'block', gid: n.groupId, name: n.name, members });
        if (!collapsed.has(n.groupId)) {
          for (const m of members) rows.push({ kind: 'layer', node: m, inBlock: true });
        }
      } else {
        rows.push({ kind: 'layer', node: n, inBlock: false });
      }
    }
    const blockCount = new Set(nodes.map((n) => n.groupId).filter(Boolean)).size;
    const looseCount = nodes.filter((n) => !n.groupId).length;
    return { rows, blockCount, looseCount };
  }, [nodes, collapsed]);

  const toggleCollapse = (gid: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(gid)) next.delete(gid);
      else next.add(gid);
      return next;
    });

  return (
    <div
      className="fixed z-[45]"
      style={{
        right: 0,
        top: 76,
        width: PANEL_W,
        transform: open ? 'translateX(0)' : `translateX(${PANEL_W}px)`,
        transition: 'transform 340ms cubic-bezier(0.32,0.72,0.24,1)',
      }}
    >
      <PullTab open={open} onToggle={onToggle} />

      <div
        className="relative flex flex-col"
        style={{
          background: '#17141B',
          border: '1px solid rgba(255,255,255,0.09)',
          borderRight: 'none',
          borderRadius: '24px 0 0 24px',
          maxHeight: '62vh',
          boxShadow: '0 18px 60px rgba(0,0,0,0.55)',
        }}
      >
        <GooBlob />

        {/* Header */}
        <div className="px-5 pt-5 pb-3 shrink-0">
          <div className="flex items-baseline justify-between">
            <span className="text-[26px] font-bold leading-none" style={{ color: '#F4EFE6' }}>
              Layers
            </span>
            <span className="text-[13px] font-mono-tabular" style={{ color: '#6F6A78' }}>
              {nodes.length}
            </span>
          </div>
          <div className="mt-1.5 text-[12px] font-medium" style={{ color: '#A8A48C' }}>
            {boardName} · {blockCount} block{blockCount === 1 ? '' : 's'} · {looseCount} loose
          </div>
        </div>

        {/* Rows */}
        <div className="flex-1 overflow-y-auto px-3 pb-2 studio-scroll min-h-0">
          {rows.length === 0 && (
            <div className="px-3 py-8 text-[12px]" style={{ color: '#6F6A78' }}>
              Nothing on the board yet.
            </div>
          )}
          {rows.map((row) => {
            if (row.kind === 'block') {
              const blockSel = row.members.length > 0 && row.members.every((m) => selectedIds.includes(m.id));
              const isCollapsed = collapsed.has(row.gid);
              return (
                <div
                  key={`b_${row.gid}`}
                  className="flex items-center gap-1.5 min-h-[48px] pl-1 pr-2 rounded-xl mb-1"
                  style={{
                    background: blockSel ? '#332C3B' : '#221D29',
                    border: '1px solid rgba(255,255,255,0.05)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => toggleCollapse(row.gid)}
                    aria-label={isCollapsed ? `Expand ${row.name}` : `Collapse ${row.name}`}
                    aria-expanded={!isCollapsed}
                    className="w-9 h-11 flex items-center justify-center shrink-0 focus-ring rounded-lg"
                  >
                    {isCollapsed ? (
                      <ChevronRight size={14} className="text-zinc-500" />
                    ) : (
                      <ChevronDown size={14} className="text-zinc-500" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectIds(row.members.map((m) => m.id))}
                    className="flex-1 flex items-center gap-2.5 min-w-0 min-h-[44px] text-left focus-ring rounded"
                  >
                    <RisoSwatch seed={row.gid} />
                    <span className="text-[13px] font-semibold truncate" style={{ color: '#F4EFE6' }}>
                      {row.name}
                    </span>
                  </button>
                  <span
                    className="text-[9px] font-bold tracking-[0.08em] px-2 py-1 rounded-md shrink-0"
                    style={{ background: 'rgba(255,255,255,0.07)', color: '#B9B3C4' }}
                  >
                    {row.members.length} LAYERS
                  </span>
                </div>
              );
            }
            const node = row.node;
            const isSel = selectedIds.includes(node.id);
            return (
              <div
                key={node.id}
                className="relative flex items-center gap-2.5 min-h-[46px] pl-3 pr-1 rounded-xl mb-0.5"
                style={{
                  background: isSel ? '#383040' : 'transparent',
                  marginLeft: row.inBlock ? 12 : 0,
                }}
              >
                {isSel && (
                  <span
                    className="absolute left-0 top-1/2 -translate-y-1/2 rounded-full"
                    style={{ width: 4, height: 26, background: 'linear-gradient(180deg,#DFA6C2,#F4EFE6 55%,#AEAEE0)' }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => onSelectIds([node.id])}
                  className="flex-1 flex items-center gap-2.5 min-w-0 min-h-[40px] text-left focus-ring rounded"
                >
                  <TypeGlyph node={node} />
                  <span
                    className="text-[13px] truncate"
                    style={{ color: node.visible ? '#E9E4DC' : '#6F6A78' }}
                  >
                    {node.name}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={node.visible ? 'Hide layer' : 'Show layer'}
                  onClick={() => onUpdateNode(node.id, { visible: !node.visible }, true)}
                  className="w-10 h-10 flex items-center justify-center shrink-0 focus-ring rounded-lg"
                  style={{ color: node.visible ? '#B9B3C4' : '#55505E' }}
                >
                  {node.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-3 pt-2 pb-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onGroupSelection}
            disabled={selectedIds.length < 2}
            className="min-h-[44px] rounded-xl text-[13px] font-bold flex items-center justify-center gap-1.5 focus-ring disabled:opacity-35"
            style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#F4EFE6' }}
          >
            <Plus size={14} />
            Block
          </button>
          <button
            type="button"
            onClick={onAddLayer}
            className="min-h-[44px] rounded-xl text-[13px] font-bold flex items-center justify-center gap-1.5 focus-ring"
            style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#F4EFE6' }}
          >
            <Plus size={14} />
            Layer
          </button>
        </div>
      </div>
    </div>
  );
}
