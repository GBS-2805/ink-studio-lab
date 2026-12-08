/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ToolId =
  | 'select'
  | 'direct_select'
  | 'pen'
  | 'curvature_pen'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'polygon'
  | 'star'
  | 'text'
  | 'card'
  | 'blob'
  | 'eyedropper'
  | 'hand';

export type NodeType =
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'polygon'
  | 'star'
  | 'path'
  | 'text'
  | 'card'
  | 'blob'
  | 'image'
  | 'component';

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'difference';

export type GridMode = 'dots' | 'lines' | 'isometric' | 'none';

export type EasingType =
  | 'expo-out'
  | 'quint-out'
  | 'spring'
  | 'overshoot'
  | 'elastic';

export type MotionAtomType = 'metaball-goo' | 'thermal-heat' | 'ascii-matrix';

export type BooleanOp = 'union' | 'subtract' | 'intersect' | 'exclude';

export type SheetTab = 'shapes' | 'kits' | 'images' | 'icons' | 'figma' | 'import' | 'inspector' | 'colors' | 'layers' | 'motion' | 'settings' | null;

export interface PathAnchor {
  id: string;
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  mode: 'corner' | 'smooth' | 'symmetric';
  /* true: this anchor starts a new subpath (moveTo), not a segment from the previous anchor */
  gap?: boolean;
  /* true: this anchor ends a subpath that closes with a straight Z back to its start */
  close?: boolean;
}

export interface LinearGradientFill {
  type: 'linear';
  angle: number;
  stops: [
    { offset: number; color: string },
    { offset: number; color: string }
  ];
}

export type FillValue = string | LinearGradientFill;

export type KeyframeProperty = 'x' | 'y' | 'scale' | 'rotation' | 'opacity' | 'morph';

export interface Keyframe {
  id: string;
  timeMs: number;
  value: number;
  easing: EasingType;
  morphAnchors?: PathAnchor[];
}

export type KeyframeTracks = Partial<Record<KeyframeProperty, Keyframe[]>>;

export interface SceneNode {
  id: string;
  name: string;
  type: NodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  fill: FillValue;
  stroke: string;
  strokeWidth: number;
  opacity: number;
  blendMode: BlendMode;
  visible: boolean;
  locked: boolean;
  cornerRadius?: number;
  sides?: number;
  innerRadius?: number;
  pointsCount?: number;
  anchors?: PathAnchor[];
  anchorsModified?: boolean;
  evenOdd?: boolean;
  closed?: boolean;
  text?: string;
  fontSize?: number;
  letterSpacing?: string;
  lineHeight?: number;
  fontWeight?: number;
  fontFamily?: string;
  textColor?: string;
  shadow?: { x: number; y: number; blur: number; color: string };
  imageUrl?: string;
  imageAdjust?: { b: number; c: number; s: number };
  cardEyebrow?: string;
  cardTitle?: string;
  cardSubtitle?: string;
  cardAction?: string;
  cardMeta?: string;
  kitId?: string;
  benchoBlock?: string;
  iconId?: string;
  iconOverrides?: Record<string, import('./services/iconify').IconOverride>;
  lkSlug?: string;
  lkKit?: string;
  lkStyle?: string;
  lkAccent?: string;
  lkExplode?: boolean;
  groupId?: string;
  blockProps?: Record<string, unknown>;
  variantGroupId?: string;
  tokenBound?: boolean;
  effects: MotionAtomType[];
  keyframes: KeyframeTracks;
  staggerMs: number;
}

export interface InstalledPlugin {
  id: string;
  name: string;
  sourceUrl: string;
  kind: 'github' | 'figma-community' | 'json' | 'svg';
  description?: string;
  manifestJson?: string;
  codeJs?: string;
  uiHtml?: string;
  rawPayload?: string;
  author?: string;
  fetchedAt: number;
}

export interface Artboard {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  background: string;
  radius?: number;
}

export interface DesignTokens {
  name: string;
  primary: string;
  accent: string;
  surface: string;
  ink: string;
  muted: string;
  radius: number;
  spacing: number;
}

export interface CanvasViewport {
  panX: number;
  panY: number;
  zoom: number;
  rotation: number;
}

export interface SmartGuide {
  id: string;
  orientation: 'vertical' | 'horizontal';
  position: number;
  start: number;
  end: number;
  label?: string;
}

export interface EditorSnapshot {
  nodes: SceneNode[];
  selectedIds: string[];
  artboard: Artboard;
  artboards?: Artboard[];
  activeArtboardId?: string;
  tokens: DesignTokens;
}

export interface MotionState {
  isPlaying: boolean;
  currentTimeMs: number;
  durationMs: number;
  bpm: number;
  beatSnap: boolean;
  cutOnMotion: boolean;
  loop: boolean;
}
/* One selectable piece of a mounted LandingKit item page, captured with
   enough style to rebuild it as a real studio node. Coordinates are the
   page's natural 520x325 frame. */
export interface AtomInfo {
  x: number; y: number; w: number; h: number;
  kind: 'box' | 'text' | 'img' | 'svg';
  bg: string; bgAlpha: number; color: string;
  radius: number; stroke: string; strokeW: number;
  text: string; fontSize: number; fontWeight: string; fontFamily: string;
  src?: string;
  trx?: number; tryy?: number; trw?: number; trh?: number;
  opacity?: number;
  letterSpacing?: number;
  lineHeight?: number;
  textTransform?: string;
  shadow?: { x: number; y: number; blur: number; color: string };
  gradient?: { angle: number; stops: [{ offset: number; color: string }, { offset: number; color: string }] };
}
