/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LucideIcon } from 'lucide-react';
import { loadWheelSettings, subscribeWheelSettings, WheelSettings } from '../services/wheelSettings';

export interface WheelItem {
  id: string;
  label: string;
  icon: LucideIcon;
  active?: boolean;
  accent?: boolean;
}

interface GooeyToolWheelProps {
  id: string;
  side: 'left' | 'right';
  title: string;
  caption?: string;
  captionActionLabel?: string;
  onCaptionAction?: () => void;
  items: WheelItem[];
  reducedMotion: boolean;
  onSelect: (id: string) => void;
  onDoubleSelect?: (id: string) => void;
  onSnapSelect?: (id: string) => void;
}

const MAX_BLOBS = 34;

// Corner goo silhouette (Dec 5, approved v14 master): reservoir seeds that
// reproduce the reference mass filling each corner — [x from the screen edge,
// y up from the bottom, sigma, weight] in base units, left-wheel orientation.
const WHEEL_SILHOUETTE: Array<[number, number, number, number]> = [
  // Inner diagonal edge (organic lumps, from bottom terminus up to the shoulder)
  [133.8, 3.5, 12.1, 0.94],
  [106.9, 15.4, 9.0, 0.94],
  [95.7, 25.4, 9.0, 0.94],
  [86.5, 34.2, 9.0, 0.94],
  [96.0, 51.6, 9.0, 0.94],
  [91.3, 63.9, 9.6, 0.94],
  [73.2, 65.1, 9.0, 0.94],
  [67.1, 75.5, 9.0, 0.94],
  [67.8, 97.0, 9.0, 0.94],
  [56.2, 104.5, 9.8, 0.94],
  [37.1, 93.9, 9.0, 0.94],
  [26.2, 98.6, 9.0, 0.94],
  [15.4, 106.9, 9.0, 0.94],
  // Crest: kept organic, tip lowered to sit just above the caption row
  [3.8, 145.7, 10.5, 0.94],
  [8.0, 127.0, 10.0, 0.94],
  [3.5, 151.0, 7.0, 0.94],
  // Side-edge wall: the mass rests ON the screen edge from the crest to the corner
  [2.5, 6.0, 11.0, 0.94],
  [5.0, 34.0, 11.0, 0.94],
  [2.5, 62.0, 11.0, 0.94],
  [6.0, 90.0, 11.0, 0.94],
  [3.0, 118.0, 11.0, 0.94],
  [4.0, 140.0, 9.5, 0.94],
  // Bottom-edge row: the mass rests ON the screen bottom across the footprint
  [10.0, 2.5, 11.0, 0.94],
  [42.0, 2.5, 11.0, 0.94],
  [74.0, 2.5, 11.0, 0.94],
  [106.0, 2.5, 11.0, 0.94],
  [150.0, 2.5, 11.0, 0.94],
  // Soft interior fillers (body bulk)
  [24.0, 28.0, 16.0, 0.94],
  [66.0, 40.0, 16.0, 0.94],
  [30.0, 112.0, 16.0, 0.94],
  [108.0, 28.0, 16.0, 0.94],
  [78.0, 82.0, 16.0, 0.94],
  [36.0, 70.0, 16.0, 0.94],
];

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// True Bencho Heat-Word Gradient Physics (from Screenshot_20261130_113226_Freebuff):
// - Resting / outside reveal disc: clean matte neutral grey
// - Entering reveal disc (medium heat): cobalt/cyan-blue interior + yellow-gold transition + pink-coral outer contour
// - Peak heat under magnetic crest: red-orange incandescent interior + amber + blue halo + pink-magenta outer edge
const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;

uniform vec2 u_resolution;
uniform int u_count;
uniform vec4 u_blobs[${MAX_BLOBS}]; // xy = canvas px (top-left origin), z = sigma, w = weight
uniform vec3 u_hot;                 // xy = active reveal center px, z = reveal disc radius
uniform float u_heatOn;             // 0..1 reveal power
uniform float u_time;
uniform float u_cool[${MAX_BLOBS}]; // 0 = full heat orb, 1 = faded frosted orb
uniform float u_palette;            // 0 = goo gradient, 1 = heat thermal
uniform vec4 u_excl0;               // keep-out border: xy center canvas px, zw half extents (0 = off)
uniform vec4 u_excl1;               // second keep-out border (redo)

float evalField(vec2 p) {
  float f = 0.0;
  for (int i = 0; i < ${MAX_BLOBS}; i++) {
    if (i >= u_count) break;
    vec4 b = u_blobs[i];
    vec2 d = p - b.xy;
    float r2 = dot(d, d);
    float s2 = 2.0 * b.z * b.z;
    f += b.w * exp(-r2 / s2);
  }
  return f;
}

void evalFieldCool(vec2 p, out float f, out float coolMask) {
  float fAcc = 0.0;
  float cAcc = 0.0;
  for (int i = 0; i < ${MAX_BLOBS}; i++) {
    if (i >= u_count) break;
    vec4 b = u_blobs[i];
    vec2 d = p - b.xy;
    float g = b.w * exp(-dot(d, d) / (2.0 * b.z * b.z));
    fAcc += g;
    cAcc += u_cool[i] * g;
  }
  if (u_excl0.z > 0.0) {
    vec2 q0 = abs(p - u_excl0.xy) - u_excl0.zw;
    float d0 = length(max(q0, 0.0)) + min(max(q0.x, q0.y), 0.0);
    fAcc -= 1.4 * exp(-max(d0, 0.0) / 7.0);
  }
  if (u_excl1.z > 0.0) {
    vec2 q1 = abs(p - u_excl1.xy) - u_excl1.zw;
    float d1 = length(max(q1, 0.0)) + min(max(q1.x, q1.y), 0.0);
    fAcc -= 1.4 * exp(-max(d1, 0.0) / 7.0);
  }
  f = fAcc;
  coolMask = clamp(cAcc / max(fAcc, 0.0001), 0.0, 1.0);
}

vec3 neonLut(float u) {
  // The bencho editor's shipped NEON ramp (editor gist 5d6e0f28), verbatim:
  // pink rim -> red -> gold -> teal -> blue -> deep blue core.
  if (u < 0.10) return mix(vec3(1.000, 0.588, 0.882), vec3(1.000, 0.353, 0.745), u / 0.10);
  if (u < 0.20) return mix(vec3(1.000, 0.353, 0.745), vec3(1.000, 0.196, 0.235), (u - 0.10) / 0.10);
  if (u < 0.32) return mix(vec3(1.000, 0.196, 0.235), vec3(1.000, 0.588, 0.157), (u - 0.20) / 0.12);
  if (u < 0.42) return mix(vec3(1.000, 0.588, 0.157), vec3(1.000, 0.894, 0.392), (u - 0.32) / 0.10);
  if (u < 0.54) return mix(vec3(1.000, 0.894, 0.392), vec3(0.471, 0.843, 1.000), (u - 0.42) / 0.12);
  if (u < 0.68) return mix(vec3(0.471, 0.843, 1.000), vec3(0.157, 0.471, 0.961), (u - 0.54) / 0.14);
  if (u < 0.84) return mix(vec3(0.157, 0.471, 0.961), vec3(0.047, 0.173, 0.588), (u - 0.68) / 0.16);
  return mix(vec3(0.047, 0.173, 0.588), vec3(0.024, 0.071, 0.314), clamp((u - 0.84) / 0.16, 0.0, 1.0));
}

vec3 thermalRamp(float t) {
  // Sampled from the approved thermal master (photo-67e836 / v14 mock), core -> rim:
  // red -> orange -> green -> teal -> blue -> indigo -> deep blue -> navy rim.
  if (t < 0.10) return vec3(1.000, 0.259, 0.224);
  if (t < 0.26) return mix(vec3(1.000, 0.259, 0.224), vec3(0.984, 0.576, 0.306), (t - 0.10) / 0.16);
  if (t < 0.40) return mix(vec3(0.984, 0.576, 0.306), vec3(0.533, 0.788, 0.431), (t - 0.26) / 0.14);
  if (t < 0.52) return mix(vec3(0.533, 0.788, 0.431), vec3(0.239, 0.737, 0.663), (t - 0.40) / 0.12);
  if (t < 0.66) return mix(vec3(0.239, 0.737, 0.663), vec3(0.337, 0.631, 0.820), (t - 0.52) / 0.11);
  if (t < 0.80) return mix(vec3(0.337, 0.631, 0.820), vec3(0.286, 0.439, 0.694), (t - 0.63) / 0.14);
  if (t < 0.92) return mix(vec3(0.286, 0.439, 0.694), vec3(0.192, 0.271, 0.514), (t - 0.77) / 0.13);
  return mix(vec3(0.192, 0.271, 0.514), vec3(0.153, 0.212, 0.451), clamp((t - 0.90) / 0.10, 0.0, 1.0));
}

void main() {
  vec2 px = vec2(v_uv.x, 1.0 - v_uv.y) * u_resolution;
  float field;
  float coolMask;
  evalFieldCool(px, field, coolMask);

  float edge = 0.40;
  float fw = u_palette > 1.5 ? 0.085 : mix(0.085, 0.042, u_palette);
  float alpha = smoothstep(edge - fw, edge + fw, field);
  if (alpha <= 0.004) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Normalized interior depth (0 at silhouette edge, 1 deep inside puddle/orb)
  float bodyDepth = clamp((field - edge) / 0.38, 0.0, 1.0);

  // Circular thermal reveal disc centered on active orb / crest
  vec2 dh = px - u_hot.xy;
  float rHot = max(16.0, u_hot.z);
  float distH = length(dh);
  float disc = exp(-(distH * distH) / (2.0 * rHot * rHot));
  float breath = 1.0 + 0.02 * sin(u_time * 2.2 + dh.x * 0.06);
  float reveal = clamp(disc * u_heatOn * breath, 0.0, 1.0);

  vec3 colOut;
  if (u_palette > 1.5) {
    // Frost (emotchi milk): flat warm-milk body with a shaded rim, faint riso
    // grain, and the board's dot grid ghosting through the mass.
    vec3 milk = vec3(0.878, 0.835, 0.773); // #E0D5C5
    float rimBand = smoothstep(0.0, 0.30, edge - field); // 0 deep inside, 1 at silhouette
    float rimDark = 1.0 - 0.16 * rimBand;
    colOut = milk * rimDark * (1.0 - 0.08 * bodyDepth);
    vec2 cell = mod(px, 34.0) - vec2(17.0);
    float dg = 1.0 - smoothstep(3.0, 5.0, length(cell));
    // Frozen grain: seeded by pixel position only, so the speckle never moves.
    float gn = fract(sin(dot(px, vec2(12.9898, 78.233))) * 43758.5453);
    colOut = colOut * (1.0 - 0.06 * dg) * (0.97 + 0.06 * gn);
    colOut *= 1.0 + 0.05 * reveal;
  } else if (u_palette > 0.5) {
    // Approved thermal master (photo-67e836 + the v14 mock the user signed off):
    // the ramp fills the WHOLE goo — navy rim through blue, teal, green, gold
    // and orange into the red cores under the icons. Heat is a full-mass field
    // (body depth + wide soft core falloff); no hard-edged reveal disc anywhere.
    vec2 dhb = px - u_hot.xy;
    float rCore = max(12.0, u_hot.z * 0.35);
    float coreFall = exp(-dot(dhb, dhb) / (2.0 * rCore * rCore));
    // Mock-matched thermal fill: the ramp radiates from the crest core across
    // the whole mass — red core, gold ring, teal/green body, blue-navy rim.
    float R = max(90.0, u_hot.z * 4.2);
    float h = clamp(1.0 - length(dhb) / R, 0.0, 1.0) + 0.26 * coreFall * u_heatOn * u_heatOn;
    colOut = thermalRamp(pow(clamp(1.0 - h, 0.0, 1.0), 0.90)) * (0.85 + 0.15 * u_heatOn);
    // riso grain so the field reads printed, not plastic
    // Frozen grain: same speckle field as frost, pinned to pixel position.
    float gn = fract(sin(dot(px, vec2(12.9898, 78.233))) * 43758.5453);
    colOut *= 0.94 + 0.12 * gn;
  } else {
    // Goo palette (photo-d41623): soft multi-stop gradient cloud under the
    // cursor and icons — pale lavender edge out to a warm pink core, feathered.
    // The docked orb's heat deepens its core slightly.
    // photo-d41623 ramp: pink core (#FFC4D2 -> #F4A0C8) out through lilac
    // (#C9A6E8 -> #B88EE0), feathered; the gradient spans the whole body,
    // not just the deep orb interiors.
    float d = clamp((field - edge) / 0.22 + reveal * 0.15, 0.0, 1.0);
    vec3 cRim   = vec3(0.722, 0.557, 0.878); // #B88EE0 deep lilac
    vec3 cLilac = vec3(0.788, 0.651, 0.909); // #C9A6E8
    vec3 cPink  = vec3(0.957, 0.627, 0.784); // #F4A0C8
    vec3 cCore  = vec3(1.0, 0.769, 0.824);   // #FFC4D2
    vec3 orbCol = mix(cRim, cLilac, smoothstep(0.0, 0.30, d));
    orbCol = mix(orbCol, cPink, smoothstep(0.30, 0.62, d));
    orbCol = mix(orbCol, cCore, smoothstep(0.62, 1.0, d));
    colOut = orbCol;
  }

  float alphaOut = alpha * mix(1.0, 0.62, coolMask) * (u_palette > 1.5 ? 0.92 : 1.0);

  gl_FragColor = vec4(colOut * alphaOut, alphaOut);
}
`;

function shadeCpuPixel(
  field: number,
  edge: number,
  reveal: number,
  palette: 'goo' | 'heat' | 'frost',
  heatPower: number
): [number, number, number] {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const ss = (e0: number, e1: number, x: number) => {
    const v = clamp01((x - e0) / (e1 - e0));
    return v * v * (3 - 2 * v);
  };
  const mix3 = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];

  const bodyDepth = clamp01((field - edge) / 0.38);
  if (palette === 'frost') {
    // CPU fallback mirrors the GLSL frost branch: warm milk, soft rim shade,
    // faint grain, dot-grid ghost showing through.
    const milk: [number, number, number] = [224, 213, 197];
    const edgeBand = 1 - clamp01((edge - field) / 0.30);   // 0 at edge, 1 inside
    const rimDark = 1.0 - 0.16 * (1 - edgeBand);
    let mul = rimDark * (1 - 0.08 * bodyDepth);
    const grain = (Math.sin(field * 937.0 + reveal * 511.0) % 1.0) * 0.055;
    return [
      Math.round((milk[0] * mul + grain * 255)),
      Math.round((milk[1] * mul + grain * 255)),
      Math.round((milk[2] * mul + grain * 255)),
    ];
  }
  if (palette === 'heat') {
    // Approved thermal master: the ramp fills the whole goo (matches the
    // GLSL branch — navy rim through blue, teal, green, gold, orange, red core).
    const thermalRamp = (t: number): [number, number, number] => {
      const stops: Array<[number, [number, number, number]]> = [
        [0, [255, 66, 57]], [0.10, [255, 66, 57]], [0.26, [251, 147, 78]], [0.40, [136, 201, 110]],
        [0.52, [61, 188, 169]], [0.63, [86, 161, 209]], [0.77, [73, 112, 177]],
        [0.90, [49, 69, 131]], [1, [39, 54, 115]],
      ];
      let k = 0;
      while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      const [t0, c0] = stops[k];
      const [t1, c1] = stops[k + 1];
      const f = clamp01((t - t0) / (t1 - t0));
      return mix3(c0, c1, f);
    };
    // Call site passes the crest-radial heat (GLSL branch mirrored): red core,
    // gold ring, teal body, navy rim.
    const h = Math.min(1, reveal);
    const mut = 0.85 + 0.15 * heatPower;
    return thermalRamp(Math.pow(1 - h, 0.90)).map((c) => c * mut) as [number, number, number];
  }
  const d = clamp01((field - edge) / 0.22 + reveal * 0.15);
  const cRimC: [number, number, number] = [184, 142, 224];   // #B88EE0
  const cLilacC: [number, number, number] = [201, 166, 232]; // #C9A6E8
  const cMidC: [number, number, number] = [244, 160, 200];   // #F4A0C8
  const cCoreC: [number, number, number] = [255, 196, 210];  // #FFC4D2
  let col = mix3(cRimC, cLilacC, ss(0, 0.30, d));
  col = mix3(col, cMidC, ss(0.30, 0.62, d));
  col = mix3(col, cCoreC, ss(0.62, 1.0, d));
  return col;
}

function wrapAngleDeg(a: number): number {
  return (((a + 180) % 360) + 360) % 360 - 180;
}

export const GooeyToolWheel: React.FC<GooeyToolWheelProps> = ({
  side,
  title,
  caption,
  captionActionLabel,
  onCaptionAction,
  items,
  reducedMotion,
  onSelect,
  onDoubleSelect,
  onSnapSelect,
}) => {
  const [ws, setWs] = useState<WheelSettings>(() => loadWheelSettings());
  useEffect(() => subscribeWheelSettings(() => setWs({ ...loadWheelSettings() })), []);
    // Endless 12-slot circular wheel (30 deg spacing) when <= 5 items: exactly three
    // orbs stay inside the corner — the docked main plus its two arc neighbors —
    // while the rest queue around the corner until a flick brings them in.
  const slots = useMemo(() => {
    if (items.length > 0 && items.length <= 5) {
      return [...items, ...items, ...items];
    }
    return items;
  }, [items]);

  const s = ws.wheelSize;
  const cd = ws.cornerDistance;
  const width = Math.round(172 * s);
  const height = Math.round(210 * s);
  const pivotX = side === 'left' ? cd : width - cd;
  const pivotY = height - cd;
  const baseOrbit = 92 * s;
  const dockOrbit = 58 * s;
  const magneticCrestDeg = side === 'left' ? -50 : -130;

  // Approved wheel treatment: the wheel hugs the corner, the docked orb rides the
  // diagonal, and unused orbs fan along the corner arc. Radius eases between the
  // dock circle and the outer arc by angular distance from the crest.
  const radiusForDeg = (thetaDeg: number) => {
    const d = Math.abs(wrapAngleDeg(thetaDeg - magneticCrestDeg));
    return baseOrbit - (baseOrbit - dockOrbit) * Math.exp(-Math.pow(d / 16, 2));
  };

  // Fade + frost peak where unused orbs queue around the corner and clear toward
  // the selected orb (approved gradient).
  const coolForDeg = (thetaDeg: number, isCrest: boolean) => {
    if (isCrest || !ws.fadeUnused) return 0;
    const dSign = wrapAngleDeg(thetaDeg - magneticCrestDeg);
    const towardQueue = side === 'left' ? dSign < 0 : dSign > 0;
    return towardQueue ? 1.0 : 0.55;
  };

  const findNearestMatchingSlot = (list: WheelItem[], curOffset: number) => {
    const activeIds = new Set(list.filter((i) => i.active).map((i) => i.id));
    if (activeIds.size === 0) return -1;
    let bestIdx = -1;
    let bestAbsDiff = 999;
    list.forEach((slot, idx) => {
      if (!activeIds.has(slot.id)) return;
      const desired = magneticCrestDeg - (idx / list.length) * 360;
      const d = Math.abs(wrapAngleDeg(desired - curOffset));
      if (d < bestAbsDiff) {
        bestAbsDiff = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  };

  const computeInitialOffset = () => {
    const firstActive = slots.findIndex((s) => s.active);
    const idx = Math.max(0, firstActive);
    return magneticCrestDeg - (idx / Math.max(1, slots.length)) * 360;
  };

  const [visibleMask, setVisibleMask] = useState<boolean[]>(() => slots.map(() => false));

  const angleOffsetRef = useRef<number>(computeInitialOffset());
  const slotsRef = useRef(slots);
  const onSnapSelectRef = useRef(onSnapSelect);
  const velocityRef = useRef(0);
  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const wasDraggedRef = useRef(false);
  const pointerCapturedRef = useRef(false);
  const pointerDownXYRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastAngleRef = useRef(0);
  const lastTimeRef = useRef(0);
  const snapTargetOffsetRef = useRef<number | null>(null);
  const lastLockedItemIdRef = useRef<string | null>(null);
  const lastClickRef = useRef<{ id: string; time: number; x: number; y: number }>({
    id: '',
    time: 0,
    x: 0,
    y: 0,
  });
  const downSlotRef = useRef<{ idx: number; id: string } | null>(null);
  const handledByPointerRef = useRef<number>(0);
  const heatLevelRef = useRef<number>(slots.some((s) => s.active) ? 1 : 0);
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const prevVisKeyRef = useRef<string>('');
  const latestPosRef = useRef<{ x: number; y: number; visible: boolean; scale: number }[]>(
    slots.map(() => ({ x: pivotX, y: pivotY, visible: false, scale: 1 }))
  );

  useEffect(() => {
    slotsRef.current = slots;
    const idx = findNearestMatchingSlot(slots, angleOffsetRef.current);
    if (idx >= 0) {
      lastLockedItemIdRef.current = slots[idx].id;
      const desired = magneticCrestDeg - (idx / slots.length) * 360;
      const diff = wrapAngleDeg(desired - angleOffsetRef.current);
      if (!draggingRef.current && Math.abs(diff) > 1.0 && ws.magneticDock) {
        snapTargetOffsetRef.current = angleOffsetRef.current + diff;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots]);

  useEffect(() => {
    onSnapSelectRef.current = onSnapSelect;
  }, [onSnapSelect]);

  const computeBlobState = (nowMs: number, curAngleDeg: number, vel: number) => {
    const t = reducedMotion ? 0 : nowMs * 0.001;
    const list = slotsRef.current;

    const blobs: { x: number; y: number; sigma: number; weight: number; cool: number }[] = [];
    const iconPositions: { x: number; y: number; visible: boolean; scale: number }[] = [];

    // 1. Corner Reservoir — Dec 5 shape pass: the goo fills each corner out to
    // the approved master silhouette, mirrored per side. Shape-only change:
    // physics, palettes and frost behavior untouched.
    const anchorX = side === 'left' ? 20 : width - 20;
    const anchorY = height - 5;
    WHEEL_SILHOUETTE.forEach(([bx0, byb, sig, wt], i) => {
      const wx = reducedMotion ? 0 : Math.sin(t * 1.1 + i * 0.9) * 1.0;
      const wy = reducedMotion ? 0 : Math.cos(t * 0.9 + i * 1.3) * 0.8;
      blobs.push({
        x: (side === 'left' ? bx0 : width - bx0) * s + (side === 'left' ? wx : -wx),
        y: height - byb * s + wy,
        sigma: sig * s,
        weight: wt,
        cool: 0,
      });
    });

    // Nearest slot to the outer magnetic selection crest
    let nearestIdx = 0;
    let nearestDistDeg = 999;
    list.forEach((_, idx) => {
      const thetaDeg = (idx / list.length) * 360 + curAngleDeg;
      const d = wrapAngleDeg(magneticCrestDeg - thetaDeg);
      if (Math.abs(d) < Math.abs(nearestDistDeg)) {
        nearestDistDeg = d;
        nearestIdx = idx;
      }
    });

    // Also locate the closest visible ACTIVE slot so thermal NEVER gets lost mid-snap
    let activeIdx = -1;
    let activeBestAbs = 999;
    list.forEach((slot, idx) => {
      if (!slot.active) return;
      const thetaDeg = (idx / list.length) * 360 + curAngleDeg;
      const d = Math.abs(wrapAngleDeg(magneticCrestDeg - thetaDeg));
      if (d < activeBestAbs) {
        activeBestAbs = d;
        activeIdx = idx;
      }
    });

    // Hard three-orb cap: the docked main plus its two arc neighbors, at all
    // times, on both wheels. Rank slots by angular distance to the crest and
    // keep exactly the nearest three; everything else stays out of the goo and
    // off the icon layer until a rotation brings it into the window.
    const slotDists: { idx: number; d: number }[] = list.map((_, idx) => {
      const thetaDeg = (idx / list.length) * 360 + curAngleDeg;
      return { idx, d: Math.abs(wrapAngleDeg(magneticCrestDeg - thetaDeg)) };
    });
    slotDists.sort((a, b) => a.d - b.d);
    const show3 = new Set(slotDists.slice(0, Math.min(3, list.length)).map((sd) => sd.idx));

    const visiblePoints: { x: number; y: number; isCrest: boolean; cool: number }[] = [];
    const crestX = pivotX + Math.cos((magneticCrestDeg * Math.PI) / 180) * dockOrbit;
    const crestY = pivotY + Math.sin((magneticCrestDeg * Math.PI) / 180) * dockOrbit;

    // Rest-state trio layout (approved Dec 5 screenshot) made continuous:
    // each visible orb slides along the straight diagonal between the dock
    // notch and its side's parked slot, so the icons flow with the rotation -
    // the bottom orb rises and swells as it nears the active orb, the active
    // orb shrinks as it travels the ~45 deg diagonal out toward the top slot,
    // and queue orbs extrapolate past the slots and cull at the window edge.
    const trioUpAngle = magneticCrestDeg + (side === 'left' ? -37.6 : 37.6);
    const trioDownAngle = magneticCrestDeg + (side === 'left' ? 46.1 : -46.1);
    const trioUpSpot = {
      x: pivotX + Math.cos((trioUpAngle * Math.PI) / 180) * 79.3 * s,
      y: pivotY + Math.sin((trioUpAngle * Math.PI) / 180) * 79.3 * s,
    };
    const trioDownSpot = {
      x: pivotX + Math.cos((trioDownAngle * Math.PI) / 180) * 45.1 * s,
      y: pivotY + Math.sin((trioDownAngle * Math.PI) / 180) * 45.1 * s,
    };
    const trioFlowFor = (idx2: number) => {
      const sepT = wrapAngleDeg((idx2 / list.length) * 360 + curAngleDeg - magneticCrestDeg);
      const up = side === 'left' ? sepT < 0 : sepT > 0;
      const span = up ? (side === 'left' ? -30 : 30) : (side === 'left' ? 30 : -30);
      const t = Math.max(0, Math.min(2.2, sepT / span));
      const spot = up ? trioUpSpot : trioDownSpot;
      return {
        x: crestX + (spot.x - crestX) * t,
        y: crestY + (spot.y - crestY) * t,
        scale: 0.95 + 0.35 * Math.exp(-(sepT * sepT) / 484),
      };
    };

    let hotX = crestX;
    let hotY = crestY;
    let nearestX = crestX;
    let nearestY = crestY;
    let activeSpotFound = false;

    list.forEach((slot, idx) => {
      const thetaDeg = (idx / list.length) * 360 + curAngleDeg;
      const theta = (thetaDeg * Math.PI) / 180;
      const rSlot = radiusForDeg(thetaDeg);

      const wx = reducedMotion ? 0 : Math.sin(t * 1.25 + idx * 1.7) * 1.0;
      const wy = reducedMotion ? 0 : Math.cos(t * 1.05 + idx * 2.1) * 1.0;

      let bx = pivotX + Math.cos(theta) * rSlot + wx;
      let by = pivotY + Math.sin(theta) * rSlot + wy;
      let orbScale = 1;
      if (show3.has(idx)) {
        const flow = trioFlowFor(idx);
        orbScale = flow.scale;
        if (idx !== nearestIdx) {
          bx = flow.x + wx;
          by = flow.y + wy;
        }
      }

      const inWindow = bx >= -14 && bx <= width + 14 && by >= 4 && by <= height + 16;
      // Icons ride their orbs, capped to show3, and cull on the loose window
      // instead of tight pixel bounds so they stop popping out mid-rotation.
      const visible = show3.has(idx) && inWindow;
      iconPositions.push({ x: bx, y: by, visible, scale: orbScale });

      if (show3.has(idx) && inWindow) {
        const isNearest = idx === nearestIdx;
        const crestWeight = isNearest ? Math.max(0, 1 - Math.abs(nearestDistDeg) / 18) : 0;
        const cool = coolForDeg(thetaDeg, isNearest);
        blobs.push({
          x: bx,
          y: by,
          sigma: (11.5 + crestWeight * 8.0) * s * orbScale,
          weight: 0.80 + crestWeight * 0.18,
          cool,
        });
        if (visible) {
          visiblePoints.push({ x: bx, y: by, isCrest: isNearest, cool });
        }
        if (isNearest) {
          nearestX = crestX * 0.25 + bx * 0.75;
          nearestY = crestY * 0.25 + by * 0.75;
        }
        if (idx === activeIdx) {
          hotX = bx;
          hotY = by;
          activeSpotFound = true;
        }
      }
    });

    if (!activeSpotFound || (draggingRef.current && movedRef.current)) {
      hotX = nearestX;
      hotY = nearestY;
    }

    // 2. Silky Viscous Tendril Bridges between genuinely adjacent visible orbs
    const speedNorm = Math.min(1, Math.abs(vel) / 6.0);
    const trailShiftRad = -vel * 0.032;
    for (let i = 0; i < visiblePoints.length; i++) {
      for (let j = i + 1; j < visiblePoints.length; j++) {
        const a = visiblePoints[i];
        const b = visiblePoints[j];
        const distAB = Math.hypot(b.x - a.x, b.y - a.y);
        if (distAB < 72 && blobs.length < MAX_BLOBS - 3) {
          const mx = (a.x + b.x) * 0.5 + (reducedMotion ? 0 : Math.sin(t * 1.8 + i + j) * 1.1);
          const my = (a.y + b.y) * 0.5 + (reducedMotion ? 0 : Math.cos(t * 1.5 + i + j) * 1.1);
          blobs.push({
            x: mx,
            y: my,
            sigma: (11.4 + speedNorm * 3.4) * s,
            weight: 0.58 + speedNorm * 0.24,
            cool: (a.cool + b.cool) / 2,
          });
        }
      }
    }

    // Bridge between magnetic crest orb & corner puddle
    if (blobs.length < MAX_BLOBS - 2) {
      const pullX = anchorX * 0.46 + hotX * 0.54 + trailShiftRad * 16;
      const pullY = anchorY * 0.46 + hotY * 0.54;
      blobs.push({
        x: pullX,
        y: pullY,
        sigma: (14.5 + speedNorm * 2.4) * s,
        weight: 0.74,
        cool: 0,
      });
    }

    if (!reducedMotion && blobs.length < MAX_BLOBS) {
      const satAngle = ((magneticCrestDeg + (side === 'left' ? 28 : -28) + Math.sin(t * 0.85) * 10) * Math.PI) / 180;
      blobs.push({
        x: pivotX + Math.cos(satAngle) * (radiusForDeg(satAngle) - 26),
        y: pivotY + Math.sin(satAngle) * (radiusForDeg(satAngle) - 26),
        sigma: 8.8 * s,
        weight: 0.60,
        cool: 0.55,
      });
    }

    // Guaranteed Thermal Retention:
    // Whenever ANY tool/asset on this wheel is active, heat stays locked at 1.0 and follows that orb.
    // While actively dragging an inactive wheel, reveal warms under the crest so you see the blue->gold->pink scan.
    const hasAnyActive = activeIdx >= 0;
    const lockProximity = Math.max(0, 1 - Math.abs(nearestDistDeg) / 16);
    const targetHeat = hasAnyActive
      ? 1.0
      : draggingRef.current && movedRef.current
      ? 0.58 + 0.34 * lockProximity
      : 0.0;

    heatLevelRef.current += (targetHeat - heatLevelRef.current) * (reducedMotion ? 1 : 0.24);

    return {
      blobs,
      iconPositions,
      hot: { x: hotX, y: hotY, radius: 33.0 * s },
      heatOn: heatLevelRef.current,
      time: t,
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    let gl: WebGLRenderingContext | null = null;
    let program: WebGLProgram | null = null;
    let uRes: WebGLUniformLocation | null = null;
    let uCount: WebGLUniformLocation | null = null;
    let uBlobs: WebGLUniformLocation | null = null;
    let uHot: WebGLUniformLocation | null = null;
    let uHeatOn: WebGLUniformLocation | null = null;
    let uTime: WebGLUniformLocation | null = null;
    let uCool: WebGLUniformLocation | null = null;
    let uPalette: WebGLUniformLocation | null = null;
        let uExcl0: WebGLUniformLocation | null = null;
        let uExcl1: WebGLUniformLocation | null = null;

    try {
      gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true });
      if (gl) {
        const compile = (type: number, src: string) => {
          const sh = gl!.createShader(type)!;
          gl!.shaderSource(sh, src);
          gl!.compileShader(sh);
          if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) {
            throw new Error(gl!.getShaderInfoLog(sh) || 'shader err');
          }
          return sh;
        };
        const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
        const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
        program = gl.createProgram()!;
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(program) || 'program link err');
        }
        gl.useProgram(program);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
          gl.STATIC_DRAW
        );
        const loc = gl.getAttribLocation(program, 'a_pos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        uRes = gl.getUniformLocation(program, 'u_resolution');
        uCount = gl.getUniformLocation(program, 'u_count');
        uBlobs = gl.getUniformLocation(program, 'u_blobs[0]');
        uHot = gl.getUniformLocation(program, 'u_hot');
        uHeatOn = gl.getUniformLocation(program, 'u_heatOn');
        uTime = gl.getUniformLocation(program, 'u_time');
        uCool = gl.getUniformLocation(program, 'u_cool[0]');
        uPalette = gl.getUniformLocation(program, 'u_palette');
        uExcl0 = gl.getUniformLocation(program, 'u_excl0');
        uExcl1 = gl.getUniformLocation(program, 'u_excl1');
      }
    } catch {
      gl = null;
    }

    let ctx2d: CanvasRenderingContext2D | null = null;
    let offscreen: HTMLCanvasElement | null = null;
    let offCtx: CanvasRenderingContext2D | null = null;
    const cpuW = Math.max(60, Math.round(width / 1.9));
    const cpuH = Math.max(46, Math.round(height / 2.6));
    if (!gl) {
      ctx2d = canvas.getContext('2d');
      offscreen = document.createElement('canvas');
      offscreen.width = cpuW;
      offscreen.height = cpuH;
      offCtx = offscreen.getContext('2d');
    }

    let rafId = 0;

    let exclList: { x: number; y: number; hx: number; hy: number }[] = [];
    let exclTick = 0;

    const renderFrame = (now: number) => {
      // Keep-out border around the undo/redo controls: the goo carves itself
      // around them instead of covering the buttons (user ask, Dec 5).
      exclTick++;
      if (exclTick % 30 === 1) {
        try {
          const rect = canvas.getBoundingClientRect();
          const found: { x: number; y: number; hx: number; hy: number }[] = [];
          document.querySelectorAll('button, [role="button"]').forEach((el) => {
            const label = (el.getAttribute('aria-label') || el.title || '').toLowerCase();
            if (label !== 'undo' && label !== 'redo') return;
            const r = el.getBoundingClientRect();
            if (!r.width) return;
            const cx = r.left + r.width / 2 - rect.left;
            const cy = r.top + r.height / 2 - rect.top;
            if (cx < -80 || cx > width + 80 || cy < -80 || cy > height + 80) return;
            found.push({ x: cx, y: cy, hx: r.width / 2 + 7, hy: r.height / 2 + 7 });
          });
          exclList = found.slice(0, 2);
        } catch {
          exclList = [];
        }
      }

      if (!draggingRef.current) {
        if (snapTargetOffsetRef.current !== null && ws.magneticDock) {
          const diff = snapTargetOffsetRef.current - angleOffsetRef.current;
          if (Math.abs(diff) < 0.2) {
            angleOffsetRef.current = snapTargetOffsetRef.current;
            snapTargetOffsetRef.current = null;
          } else {
            angleOffsetRef.current += diff * (reducedMotion ? 1 : 0.28);
          }
          velocityRef.current = 0;
        } else if (ws.magneticDock) {
          if (!reducedMotion && Math.abs(velocityRef.current) > 0.08) {
            angleOffsetRef.current += velocityRef.current;
            velocityRef.current *= 0.85;
          } else {
            velocityRef.current = 0;
          }

          if (Math.abs(velocityRef.current) < 2.4 || reducedMotion) {
            const list = slotsRef.current;
            let bestDiff = 999;
            let bestIdx = 0;
            list.forEach((_, idx) => {
              const thetaDeg = (idx / list.length) * 360 + angleOffsetRef.current;
              const d = wrapAngleDeg(magneticCrestDeg - thetaDeg);
              if (Math.abs(d) < Math.abs(bestDiff)) {
                bestDiff = d;
                bestIdx = idx;
              }
            });

            if (Math.abs(bestDiff) > 0.18) {
              const pullStrength = reducedMotion ? 1 : 0.26;
              angleOffsetRef.current += bestDiff * pullStrength;
            } else {
              angleOffsetRef.current += bestDiff;
            }

            if (Math.abs(bestDiff) < 2.4 && wasDraggedRef.current) {
              const lockedItem = list[bestIdx];
              if (lockedItem && lastLockedItemIdRef.current !== lockedItem.id) {
                lastLockedItemIdRef.current = lockedItem.id;
                wasDraggedRef.current = false;
                if (onSnapSelectRef.current) {
                  onSnapSelectRef.current(lockedItem.id);
                }
              }
            }
          }
        } else {
          // Magnetic dock off: no pull to the notch; keep the fling if enabled.
          if (ws.flingInertia && !reducedMotion && Math.abs(velocityRef.current) > 0.08) {
            angleOffsetRef.current += velocityRef.current;
            velocityRef.current *= 0.85;
          } else {
            velocityRef.current = 0;
          }
        }
      }

      const { blobs, iconPositions, hot, heatOn, time } = computeBlobState(
        now,
        angleOffsetRef.current,
        velocityRef.current
      );
      latestPosRef.current = iconPositions;

      const visKey = iconPositions.map((p) => (p.visible ? '1' : '0')).join('');
      if (visKey !== prevVisKeyRef.current) {
        prevVisKeyRef.current = visKey;
        setVisibleMask(iconPositions.map((p) => p.visible));
      }

      for (let i = 0; i < iconPositions.length; i++) {
        const el = btnRefs.current[i];
        const p = iconPositions[i];
        if (el && p.visible) {
          el.style.transform = `translate3d(${(p.x - 22).toFixed(1)}px, ${(p.y - 22).toFixed(1)}px, 0)`;
          el.style.setProperty('--orb-s', (p.scale || 1).toFixed(3));
        }
      }

      if (gl && program) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uRes, width, height);
        const count = Math.min(blobs.length, MAX_BLOBS);
        gl.uniform1i(uCount, count);
        const flat = new Float32Array(MAX_BLOBS * 4);
        for (let i = 0; i < count; i++) {
          flat[i * 4 + 0] = blobs[i].x;
          flat[i * 4 + 1] = blobs[i].y;
          flat[i * 4 + 2] = blobs[i].sigma;
          flat[i * 4 + 3] = blobs[i].weight;
        }
        gl.uniform4fv(uBlobs, flat);
        gl.uniform3f(uHot, hot.x, hot.y, hot.radius);
        gl.uniform1f(uHeatOn, heatOn);
        gl.uniform1f(uTime, time);
        gl.uniform1f(uPalette, ws.palette === 'heat' ? 1 : ws.palette === 'frost' ? 2 : 0);
        const e0 = exclList[0];
        const e1 = exclList[1];
        gl.uniform4f(uExcl0, e0 ? e0.x : 0, e0 ? e0.y : 0, e0 ? e0.hx : 0, e0 ? e0.hy : 0);
        gl.uniform4f(uExcl1, e1 ? e1.x : 0, e1 ? e1.y : 0, e1 ? e1.hx : 0, e1 ? e1.hy : 0);
        const coolFlat = new Float32Array(MAX_BLOBS);
        for (let i = 0; i < count; i++) coolFlat[i] = blobs[i].cool || 0;
        gl.uniform1fv(uCool, coolFlat);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } else if (ctx2d && offCtx && offscreen) {
        const img = offCtx.createImageData(cpuW, cpuH);
        const data = img.data;
        const sx = width / cpuW;
        const sy = height / cpuH;
        const edge = 0.40;

        const fieldAt = (x: number, y: number) => {
          let f = 0;
          for (let i = 0; i < blobs.length; i++) {
            const b = blobs[i];
            const dx = x - b.x;
            const dy = y - b.y;
            f += b.weight * Math.exp(-(dx * dx + dy * dy) / (2 * b.sigma * b.sigma));
          }
          for (const e of exclList) {
            const qx = Math.abs(x - e.x) - e.hx;
            const qy = Math.abs(y - e.y) - e.hy;
            const dx = Math.max(qx, 0);
            const dy = Math.max(qy, 0);
            const d = Math.sqrt(dx * dx + dy * dy) + Math.min(Math.max(qx, qy), 0);
            f -= 1.4 * Math.exp(-Math.max(d, 0) / 7);
          }
          return f;
        };

        const coolAt = (x: number, y: number) => {
          let c = 0;
          let wsum = 0;
          for (let i = 0; i < blobs.length; i++) {
            const b = blobs[i];
            const dx = x - b.x;
            const dy = y - b.y;
            const g = b.weight * Math.exp(-(dx * dx + dy * dy) / (2 * b.sigma * b.sigma));
            c += (b.cool || 0) * g;
            wsum += g;
          }
          return wsum > 0 ? Math.max(0, Math.min(1, c / wsum)) : 0;
        };

        for (let py = 0; py < cpuH; py++) {
          const y = (py + 0.5) * sy;
          for (let px = 0; px < cpuW; px++) {
            const x = (px + 0.5) * sx;
            const field = fieldAt(x, y);
            const idx = (py * cpuW + px) * 4;
            const cpuFw = ws.palette === 'heat' ? 0.042 : 0.085;
            const aNorm = Math.max(0, Math.min(1, (field - (edge - cpuFw)) / (cpuFw * 2)));
            const alpha = aNorm * aNorm * (3 - 2 * aNorm);
            if (alpha > 0.01) {
              const dxH = x - hot.x;
              const dyH = y - hot.y;
              const distH = Math.hypot(dxH, dyH);
              const disc = Math.exp(-(distH * distH) / (2 * hot.radius * hot.radius));
              const rCore = Math.max(12, hot.radius * 0.35);
              const coreFall = Math.exp(-(distH * distH) / (2 * rCore * rCore));
              const R = Math.max(90, hot.radius * 4.2);
              const radial = Math.max(0, Math.min(1, 1 - distH / R));
              const reveal = ws.palette === 'heat'
                ? Math.min(1, radial + 0.26 * coreFall * heatOn * heatOn)
                : Math.max(0, Math.min(1, disc * heatOn));
              const cm = coolAt(x, y);
              const [r, g, b] = shadeCpuPixel(field, edge, reveal, ws.palette, heatOn);
              data[idx] = r;
              data[idx + 1] = g;
              data[idx + 2] = b;
              data[idx + 3] = Math.round(alpha * 255 * (1 - 0.38 * cm));
            }
          }
        }
        offCtx.putImageData(img, 0, 0);
        ctx2d.clearRect(0, 0, canvas.width, canvas.height);
        ctx2d.imageSmoothingEnabled = true;
        ctx2d.drawImage(offscreen, 0, 0, canvas.width, canvas.height);
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, slots.length, ws.wheelSize, ws.cornerDistance, ws.palette, ws.fadeUnused, ws.flingInertia, ws.magneticDock]);

  const computePointerAngle = (clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const cx = rect.left + pivotX;
    const cy = rect.top + pivotY;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const findTappedSlot = (clientX: number, clientY: number): { idx: number; id: string } | null => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const lx = clientX - rect.left;
    const ly = clientY - rect.top;
    const list = slotsRef.current;
    const positions = latestPosRef.current;
    let bestIdx = -1;
    let bestDist = 42;
    for (let i = 0; i < list.length; i++) {
      const p = positions[i];
      if (!p || !p.visible) continue;
      const d = Math.hypot(lx - p.x, ly - p.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && list[bestIdx]) {
      return { idx: bestIdx, id: list[bestIdx].id };
    }
    return null;
  };

  const triggerSlotTap = (idx: number, itemId: string, clientX: number, clientY: number) => {
    lastLockedItemIdRef.current = itemId;
    const list = slotsRef.current;
    const desired = magneticCrestDeg - (idx / Math.max(1, list.length)) * 360;
    const diff = wrapAngleDeg(desired - angleOffsetRef.current);
    if (ws.magneticDock && Math.abs(diff) > 1.0) {
      snapTargetOffsetRef.current = angleOffsetRef.current + diff;
    }

    const now = performance.now();
    const tapDist = Math.hypot(clientX - lastClickRef.current.x, clientY - lastClickRef.current.y);
    const withinWindow = now - lastClickRef.current.time < 480;
    const isDouble =
      Boolean(onDoubleSelect) &&
      withinWindow &&
      (lastClickRef.current.id === itemId || (tapDist < 40 && Boolean(lastClickRef.current.id)));

    if (isDouble) {
      const targetId = lastClickRef.current.id || itemId;
      lastClickRef.current = { id: '', time: 0, x: 0, y: 0 };
      onDoubleSelect!(targetId);
    } else {
      lastClickRef.current = { id: itemId, time: now, x: clientX, y: clientY };
      onSelect(itemId);
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    draggingRef.current = true;
    movedRef.current = false;
    wasDraggedRef.current = false;
    pointerCapturedRef.current = false;
    pointerDownXYRef.current = { x: e.clientX, y: e.clientY };
    downSlotRef.current = findTappedSlot(e.clientX, e.clientY);
    snapTargetOffsetRef.current = null;
    lastLockedItemIdRef.current = null;
    velocityRef.current = 0;
    lastAngleRef.current = computePointerAngle(e.clientX, e.clientY);
    lastTimeRef.current = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current) return;
    const travel = Math.hypot(
      e.clientX - pointerDownXYRef.current.x,
      e.clientY - pointerDownXYRef.current.y
    );
    if (!movedRef.current) {
      if (travel < 12) return;
      movedRef.current = true;
      wasDraggedRef.current = true;
      if (!pointerCapturedRef.current) {
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          pointerCapturedRef.current = true;
        } catch {
          // Ignore
        }
      }
      lastAngleRef.current = computePointerAngle(e.clientX, e.clientY);
      lastTimeRef.current = performance.now();
      return;
    }

    const nextAngle = computePointerAngle(e.clientX, e.clientY);
    let delta = nextAngle - lastAngleRef.current;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    const now = performance.now();
    const dt = Math.max(8, now - lastTimeRef.current);
    velocityRef.current = (delta / dt) * 16;
    lastAngleRef.current = nextAngle;
    lastTimeRef.current = now;
    angleOffsetRef.current += delta;
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const wasDragging = draggingRef.current;
    const didMove = movedRef.current;
    draggingRef.current = false;
    if (pointerCapturedRef.current) {
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      pointerCapturedRef.current = false;
    }

    if (wasDragging && !didMove && e.type === 'pointerup') {
      const hit = findTappedSlot(e.clientX, e.clientY) || downSlotRef.current;
      if (hit) {
        handledByPointerRef.current = performance.now();
        triggerSlotTap(hit.idx, hit.id, e.clientX, e.clientY);
      }
    }
    downSlotRef.current = null;
  };

  return (
    <div
      ref={containerRef}
      style={{ width, height, pointerEvents: 'none', bottom: 'calc(env(safe-area-inset-bottom, 0px) * -1)' }}
      className={`fixed z-30 select-none overflow-hidden ${
        side === 'left' ? 'left-0' : 'right-0'
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      aria-label={`${title} magnetic thermal wheel`}
    >
      {/* Radial hit layer: only the corner goo region captures gestures; taps
          elsewhere in the box fall through to the canvas (approved fix). */}
      <div
        className={`absolute bottom-0 pointer-events-auto touch-none ${
          side === 'left' ? 'left-0 rounded-tr-full' : 'right-0 rounded-tl-full'
        }`}
        style={{ width: Math.round(166 * s), height: Math.round(196 * s) }}
      />

      {/* Subtle Corner Header inside Wheel Section (ASSETS / TOOLS) */}
      {caption && (
        <div
          className={`absolute z-10 flex items-center gap-1.5 ${
            side === 'left' ? 'left-2.5' : 'right-2.5 pointer-events-none'
          }`}
          style={{ bottom: Math.round(128 * s) }}
        >
          <span className="pointer-events-none text-[9px] font-mono-tabular font-semibold tracking-[0.2em] uppercase ${theme === 'dark' ? 'text-[#E3B4F5]/80' : 'text-[#3B1F4A]/75'}">
            {caption}
          </span>
        </div>
      )}

      {/* Bencho Heat-Word Thermal Contour Shader */}
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full"
        aria-hidden="true"
      />

      {/* Interactive 44px Hit Targets for Visible Orbs */}
      {slots.map((item, idx) => {
        if (!visibleMask[idx]) return null;
        const pos = latestPosRef.current[idx] || { x: pivotX, y: pivotY };
        const Icon = item.icon;
        return (
          <button
            key={`${item.id}-${idx}`}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            aria-label={item.label}
            aria-pressed={item.active}
            title={item.label}
            onClick={(e) => {
              e.stopPropagation();
              // Pointer taps & double-taps are handled directly in handlePointerUp for reliable mobile touch response.
              // Keep onClick as fallback for keyboard activation (Enter/Space) or assistive clicks.
              if (performance.now() - handledByPointerRef.current < 500) return;
              if (!movedRef.current) {
                triggerSlotTap(idx, item.id, e.clientX || pos.x, e.clientY || pos.y);
              }
            }}
            style={{
              left: 0,
              top: 0,
              transform: `translate3d(${(pos.x - 22).toFixed(1)}px, ${(pos.y - 22).toFixed(1)}px, 0)`,
            }}
            className={`pointer-events-auto touch-none absolute min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center focus-ring will-change-transform ${
              item.active
                ? 'text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]'
                : 'text-[#ECEEF4]/60 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]'
            }`}
          >
            {ws.showIcons && (
              <span
                className="inline-block will-change-transform"
                style={{ transform: 'scale(var(--orb-s, 1))' }}
              >
                <Icon size={item.active ? 19 : 16} strokeWidth={item.active ? 2.5 : 2.1} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
