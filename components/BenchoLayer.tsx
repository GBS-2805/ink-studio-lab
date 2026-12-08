/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * BenchoLayer: mounts the REAL bencho blocks (cabralorenzo/bencho, MIT) as live
 * React components over the SVG scene. Each node carrying benchoBlock renders an
 * interactive HTML layer aligned with the camera transform; press pops, knobs and
 * sounds are the block's own. Drag on a block moves the node; press interacts.
 */
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getKitComponent } from '../services/benchoRegistry';
import { BENCHO_SETTINGS } from '../services/benchoSettings';
import { BlockIconCtx } from '../services/blockIcons';
import { collectBlockAtoms, applyDirectEdits, editsToCssRules, type BlockAtom } from '../services/blockAtoms';
import type { Artboard, SceneNode } from '../types';
import '../bencho/tokens-scope.css';

interface BenchoLayerProps {
  nodes: SceneNode[];
  selectedIds: string[];
  viewport: { panX: number; panY: number; zoom: number };
  artboard: Artboard;
  canvasSize: { w: number; h: number };
  onSelectIds: (ids: string[]) => void;
  onLiveUpdateNodes: (nodes: SceneNode[]) => void;
  onCommitNodes: (nodes: SceneNode[], historyLabel?: string, baselineNodes?: SceneNode[]) => void;
  onSwapBlockIcon?: (nodeId: string, iconName: string) => void;
  onAtomPick?: (nodeId: string, atomId: string | null, atom: BlockAtom | null) => void;
  iconPaths?: Record<string, string>;
}

interface DragState {
  id: string;
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  lx: number;
  ly: number;
  moved: boolean;
}

export const BenchoLayer: React.FC<BenchoLayerProps> = ({
  nodes,
  selectedIds,
  viewport,
  artboard,
  canvasSize,
  onSelectIds,
  onLiveUpdateNodes,
  onCommitNodes,
  onSwapBlockIcon,
  onAtomPick,
  iconPaths,
}) => {
  const [atomModeId, setAtomModeId] = useState<string | null>(null);
  const exitAtoms = useCallback(() => {
    setAtomModeId(null);
    if (onAtomPick) onAtomPick(atomModeId || '', null, null);
  }, [atomModeId, onAtomPick]);
  const benchoNodes = nodes.filter((n) => (n as { benchoBlock?: string }).benchoBlock);
  if (benchoNodes.length === 0) return null;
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
        {benchoNodes.map((node) => (
          <BenchoMount
            key={node.id}
            node={node}
            selected={selectedIds.includes(node.id)}
            zoom={viewport.zoom}
            artboard={artboard}
            atomsOpen={atomModeId === node.id}
            onOpenAtoms={() => setAtomModeId(node.id)}
            onExitAtoms={exitAtoms}
            nodes={nodes}
            onSelectIds={onSelectIds}
            onLiveUpdateNodes={onLiveUpdateNodes}
            onCommitNodes={onCommitNodes}
            onSwapBlockIcon={onSwapBlockIcon}
            onAtomPick={onAtomPick}
            iconPaths={iconPaths}
          />
        ))}
      </div>
    </div>
  );
};

const BenchoMount: React.FC<{
  node: SceneNode;
  selected: boolean;
  zoom: number;
  artboard: Artboard;
  atomsOpen?: boolean;
  onOpenAtoms?: () => void;
  onExitAtoms?: () => void;
  nodes: SceneNode[];
  onSelectIds: (ids: string[]) => void;
  onLiveUpdateNodes: (nodes: SceneNode[]) => void;
  onCommitNodes: (nodes: SceneNode[], historyLabel?: string) => void;
  onSwapBlockIcon?: (nodeId: string, iconName: string) => void;
  onAtomPick?: (nodeId: string, atomId: string | null, atom: BlockAtom | null) => void;
  iconPaths?: Record<string, string>;
}> = ({ node, selected, zoom, artboard, atomsOpen, onOpenAtoms, onExitAtoms, nodes, onSelectIds, onLiveUpdateNodes, onCommitNodes, onSwapBlockIcon, onAtomPick, iconPaths }) => {
  const dir = (node as { benchoBlock?: string }).benchoBlock as string;
  const blockText = (node as { cardTitle?: string }).cardTitle;
  const Comp = getKitComponent(dir);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const appliedRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  /* Z-order press rule: when any higher-stacked scene node (visible, unlocked)
     overlaps this block's rotated bounding box, the block yields its presses to
     the canvas hit test so the topmost vector wins. Blocks stay fully
     interactive whenever nothing sits above them. */
  const occluded = useMemo(() => {
    const aabb = (r: SceneNode) => {
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      const rad = ((r.rotation || 0) * Math.PI) / 180;
      const c = Math.abs(Math.cos(rad));
      const sn = Math.abs(Math.sin(rad));
      const w = r.width * c + r.height * sn;
      const h = r.width * sn + r.height * c;
      return { x0: cx - w / 2, y0: cy - h / 2, x1: cx + w / 2, y1: cy + h / 2 };
    };
    const myIdx = nodes.findIndex((n) => n.id === node.id);
    if (myIdx < 0) return false;
    const a = aabb(node);
    for (let i = nodes.length - 1; i > myIdx; i--) {
      const n = nodes[i];
      if (!n.visible || n.locked) continue;
      const b = aabb(n);
      if (b.x0 < a.x1 && b.x1 > a.x0 && b.y0 < a.y1 && b.y1 > a.y0) return true;
    }
    return false;
  }, [nodes, node.id, node.x, node.y, node.width, node.height, node.rotation]);

  /* fresh measurement when the block under this node changes */
  useEffect(() => {
    appliedRef.current = false;
    setNat(null);
  }, [dir, blockText]);

  /* atom direct-edit state */
  const [atoms, setAtoms] = useState<BlockAtom[]>([]);
  const [atomSel, setAtomSel] = useState<string | null>(null);

  /* collect + tag atoms and apply saved edits into the live DOM */
  const edits = (node as { atomEdits?: Record<string, unknown> }).atomEdits as Record<string, { css?: Record<string, string>; text?: string; icon?: string; src?: string }> | undefined;
  const editsKey = JSON.stringify(edits || {});
  useEffect(() => {
    const el = contentRef.current;
    if (!el || !nat) return;
    const run = () => {
      try {
        const next = collectBlockAtoms(window, el, window.location.href, nat.w, nat.h);
        setAtoms(next);
        if (edits && Object.keys(edits).length) applyDirectEdits(el, edits, iconPaths);
      } catch { /* ignore */ }
    };
    run();
    /* animated blocks (reactbits staggers) are invisible at mount; keep
       re-collecting until they settle so the atoms list is never empty */
    const ts = [420, 1500, 3500, 7000].map((ms) => window.setTimeout(run, ms));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [nat, editsKey, iconPaths, dir, blockText]);

  /* fit the scene node to the block's REAL size. Bencho blocks self-size
     (a fixed CSS frame or a JS-set root), so the scope's fit-content resolves
     to the true block size once the lazy component mounts; the mount resolves
     through Suspense without re-rendering this component, so watch the scope
     with a ResizeObserver and write the size back the moment it appears. */
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    let ro: ResizeObserver | null = null;
    const fit = () => {
      if (appliedRef.current) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w > 8 && h > 8) {
        appliedRef.current = true;
        if (ro) ro.disconnect();
        setNat({ w, h });
        if (Math.abs(w - node.width) > 1 || Math.abs(h - node.height) > 1) {
          /* grow/shrink around the center, then keep the fitted block on the
             artboard so a fresh kit drop never pops half off-canvas */
          onCommitNodes(
            nodesRef.current.map((n) => {
              if (n.id !== node.id) return n;
              let nx = Math.round(n.x + (n.width - w) / 2);
              let ny = Math.round(n.y + (n.height - h) / 2);
              const ax = artboard.x;
              const ay = artboard.y;
              const ax2 = artboard.x + artboard.width;
              const ay2 = artboard.y + artboard.height;
              nx = Math.min(Math.max(nx, ax), Math.max(ax, ax2 - w));
              ny = Math.min(Math.max(ny, ay), Math.max(ay, ay2 - h));
              return { ...n, x: nx, y: ny, width: w, height: h };
            }),
            'Fit bencho block'
          );
        }
      }
    };
    fit();
    ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => {
      if (ro) ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id, dir, blockText]);

  const handleMove = useCallback((e: PointerEvent) => {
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

  const handleUp = useCallback(() => {
    const d = dragRef.current;
    window.removeEventListener('pointermove', handleMove, true);
    window.removeEventListener('pointerup', handleUp, true);
    dragRef.current = null;
    if (d && d.moved) {
      const nx = Math.round(d.ox + (d.lx - d.sx) / zoomRef.current);
      const ny = Math.round(d.oy + (d.ly - d.sy) / zoomRef.current);
      onCommitNodes(
        nodesRef.current.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)),
        'Moved bencho block',
        nodesRef.current.map((n) => (n.id === d.id ? { ...n, x: d.ox, y: d.oy } : n))
      );
    }
  }, [handleMove, onCommitNodes]);

  const handleDown = (e: React.PointerEvent) => {
    if (atomsOpen) return;
    onSelectIds([node.id]);
    e.stopPropagation();
    dragRef.current = { id: node.id, sx: e.clientX, sy: e.clientY, ox: node.x, oy: node.y, lx: e.clientX, ly: e.clientY, moved: false };
    window.addEventListener('pointermove', handleMove, true);
    window.addEventListener('pointerup', handleUp, true);
  };

  const sx = nat ? node.width / nat.w : 1;
  const sy = nat ? node.height / nat.h : 1;

  // Per-block swatch overrides (blockProps.colors) re-declare the block's own
  // CSS custom properties and any hardcoded color rules, scoped to this node.
  const colorOv = ((node as { blockProps?: Record<string, unknown> }).blockProps?.colors || {}) as Record<string, string>;
  const swSpec = node.benchoBlock ? (BENCHO_SETTINGS[node.benchoBlock]?.swatches || []) : [];
  const scopeSel = `[data-bencho-node="${node.id}"] .bencho-scope`;
  const swatchCss = swSpec
    .filter((sw) => colorOv[sw.key])
    .map((sw) => {
      const c = colorOv[sw.key];
      if (sw.cssVar) return sw.cssVar.split(/\s+/).filter(Boolean).map((v) => `${scopeSel} { ${v}: ${c}; }`).join('\n');
      if (sw.cssRule) return `${scopeSel} ${sw.cssRule} { ${sw.cssProp || 'color'}: ${c} !important; }`;
      return '';
    })
    .join('\n');
  const atomRules = editsToCssRules(edits, scopeSel);

  return (
    <div
      onPointerDown={handleDown}
      data-bencho-node={node.id}
      style={{
        position: 'absolute',
        left: node.x,
        top: node.y,
        width: node.width,
        height: node.height,
        transform: `rotate(${node.rotation}deg) scale(${node.scaleX}, ${node.scaleY})`,
        transformOrigin: '50% 50%',
        pointerEvents: occluded ? 'none' : 'auto',
        cursor: 'default',
        outline: selected ? '1px dashed rgba(235,99,27,0.45)' : 'none',
        outlineOffset: 3,
      }}
    >
      {swatchCss || atomRules ? <style>{swatchCss + '\n' + atomRules}</style> : null}
      <div
        ref={contentRef}
        className="bencho-scope"
        style={{
          width: nat ? nat.w : 'fit-content',
          height: nat ? nat.h : 'fit-content',
          transform: `scale(${sx}, ${sy})`,
          transformOrigin: '0 0',
        }}
      >
        {Comp ? (
          <Suspense fallback={null}>
            <BlockIconCtx.Provider
              value={{
                dir: node.benchoBlock,
                overrides: (node as { iconOverrides?: Record<string, string> }).iconOverrides,
              }}
            >
              <Comp text={blockText} {...(node as { blockProps?: Record<string, unknown> }).blockProps} />
            </BlockIconCtx.Provider>
          </Suspense>
        ) : null}
      </div>
      {atomsOpen && (
        <div
          style={{ position: 'absolute', inset: 0, pointerEvents: 'auto', touchAction: 'none' }}
          onPointerDown={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            const ux = ((e.clientX - r.left) / r.width) * (nat ? nat.w : node.width);
            const uy = ((e.clientY - r.top) / r.height) * (nat ? nat.h : node.height);
            let hit: BlockAtom | null = null;
            for (let i = atoms.length - 1; i >= 0; i--) {
              const q = atoms[i];
              if (ux >= q.x - 6 && ux <= q.x + q.w + 6 && uy >= q.y - 6 && uy <= q.y + q.h + 6) { hit = q; break; }
            }
            if (hit) {
              setAtomSel(hit.id);
              if (onAtomPick) onAtomPick(node.id, hit.id, hit);
            } else {
              setAtomSel(null);
              if (onExitAtoms) onExitAtoms();
            }
          }}
        >
          {atoms.map((q) => {
            const on = atomSel === q.id;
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
        <button
          type="button"
          onPointerDown={(e) => { e.stopPropagation(); if (onOpenAtoms) onOpenAtoms(); }}
          onPointerUp={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => { e.stopPropagation(); if (onOpenAtoms) onOpenAtoms(); }}
          onTouchEnd={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            bottom: -36,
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
      )}
    </div>
  );
};
