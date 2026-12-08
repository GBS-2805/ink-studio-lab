/**
 * Regenerates services/iconCatalog.ts from lucide-react icon nodes.
 * Usage: node scripts/genIconCatalog.mjs
 *
 * Correctness notes:
 * - Full SVG path parser (M/L/H/V/C/S/Q/T/A/Z, absolute + relative, implicit repeats).
 * - Arcs (A, circle, ellipse, rounded rect) convert to cubic beziers (<=90 deg each),
 *   so every curve lands as real editable anchors with correct in/out handles.
 * - in/out handles follow walk direction: p_i.out = c1, p_{i+1}.in = c2.
 * - gap:true starts a subpath, close:true ends one (renders Z with node.closed=false).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ICONS_DIR = path.join(ROOT, 'node_modules/lucide-react/dist/esm/icons');

const EPS = 1e-6;
const K = 0.5522847498307936; // circle kappa

function snap(v) {
  const r = Math.round(v * 100) / 100;
  return Math.abs(r - Math.round(r)) < 0.01 ? Math.round(r) : r;
}

// ---------- SVG path parsing ----------
function tokenize(d) {
  const tokens = [];
  const re = /[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/g;
  let m;
  while ((m = re.exec(d))) tokens.push(m[0]);
  return tokens;
}

function parsePath(d) {
  const tokens = tokenize(d);
  let i = 0;
  const peek = () => tokens[i];
  const nextNum = () => parseFloat(tokens[i++]);
  const isNum = (t) => t !== undefined && /[0-9.+-]/.test(t[0]);

  let cx = 0, cy = 0;          // current point
  let sx = 0, sy = 0;          // subpath start
  let prevC2x = 0, prevC2y = 0; // last cubic control 2 (for S)
  let prevQx = 0, prevQy = 0;   // last quad control (for T)
  let cmd = null;

  const subs = []; // {points: [{x,y,inX,inY,outX,outY}], closed, startOut}
  let cur = null;
  const startSub = (x, y) => {
    cur = { points: [{ x, y, inX: x, inY: y, outX: x, outY: y }], closed: false, startIdx: 0 };
    subs.push(cur);
    sx = x; sy = y; cx = x; cy = y;
    prevC2x = x; prevC2y = y; prevQx = x; prevQy = y;
  };
  const ensure = () => { if (!cur) startSub(cx, cy); };
  const setOut = (x, y) => {
    const p = cur.points[cur.points.length - 1];
    p.outX = x; p.outY = y;
  };
  const addPoint = (x, y, inX, inY) => {
    cur.points.push({ x, y, inX, inY, outX: x, outY: y });
    cx = x; cy = y;
  };
  const cubic = (c1x, c1y, c2x, c2y, ex, ey) => {
    ensure();
    setOut(c1x, c1y);
    addPoint(ex, ey, c2x, c2y);
    prevC2x = c2x; prevC2y = c2y;
  };
  const line = (ex, ey) => { ensure(); addPoint(ex, ey, ex, ey); };

  const arcToCubics = (rx, ry, phiDeg, fa, fs, x2, y2) => {
    const x1 = cx, y1 = cy;
    if (Math.abs(x2 - x1) < EPS && Math.abs(y2 - y1) < EPS) return;
    rx = Math.abs(rx); ry = Math.abs(ry);
    if (rx < EPS || ry < EPS) { line(x2, y2); return; }
    const phi = (phiDeg * Math.PI) / 180;
    const cosP = Math.cos(phi), sinP = Math.sin(phi);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    const x1p = cosP * dx + sinP * dy;
    const y1p = -sinP * dx + cosP * dy;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
    let sign = fa !== fs ? 1 : -1;
    let num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    let den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    const co = sign * Math.sqrt(Math.max(0, num / den));
    const cxp2 = (co * rx * y1p) / ry;
    const cyp2 = (-co * ry * x1p) / rx;
    const cxp = cosP * cxp2 - sinP * cyp2 + (x1 + x2) / 2;
    const cyp = sinP * cxp2 + cosP * cyp2 + (y1 + y2) / 2;
    const ang = (ux, uy, vx, vy) => {
      const dot = ux * vx + uy * vy;
      const len = Math.sqrt(ux * ux + uy * uy) * Math.sqrt(vx * vx + vy * vy);
      let a = Math.acos(Math.min(1, Math.max(-1, dot / (len || 1))));
      if (ux * vy - uy * vx < 0) a = -a;
      return a;
    };
    const th1 = ang(1, 0, (x1p - cxp2) / rx, (y1p - cyp2) / ry);
    let dth = ang((x1p - cxp2) / rx, (y1p - cyp2) / ry, (-x1p - cxp2) / rx, (-y1p - cyp2) / ry);
    if (!fs && dth > 0) dth -= 2 * Math.PI;
    if (fs && dth < 0) dth += 2 * Math.PI;
    const nSeg = Math.ceil(Math.abs(dth) / (Math.PI / 2) - EPS);
    const delta = dth / nSeg;
    const t = (4 / 3) * Math.tan(delta / 4);
    let th = th1;
    const pt = (a) => {
      const c = Math.cos(a), s = Math.sin(a);
      return [rx * c * cosP - ry * s * sinP + cxp, rx * c * sinP + ry * s * cosP + cyp];
    };
    const deriv = (a) => {
      const c = Math.cos(a), s = Math.sin(a);
      return [-rx * s * cosP - ry * c * sinP, -rx * s * sinP + ry * c * cosP];
    };
    for (let k = 0; k < nSeg; k++) {
      const [x0, y0] = pt(th);
      const [dx0, dy0] = deriv(th);
      const th2 = th + delta;
      const [x3, y3] = pt(th2);
      const [dx3, dy3] = deriv(th2);
      // t = (4/3)tan(delta/4) already carries the correct handle scale for a
      // circular arc; dividing by 3 shrank every arc handle to a third, which
      // sagged arcs into flat chords (the "square circle" defect).
      const c1x = x0 + t * dx0, c1y = y0 + t * dy0;
      const c2x = x3 - t * dx3, c2y = y3 - t * dy3;
      cubic(c1x, c1y, c2x, c2y, x3, y3);
      th = th2;
    }
  };

  while (i < tokens.length) {
    let t = tokens[i];
    if (!isNum(t) && t.length === 1 && /[a-zA-Z]/.test(t)) { cmd = t; i++; }
    else if (!cmd) break;

    switch (cmd) {
      case 'M': case 'm': {
        const x = nextNum(), y = nextNum();
        const ax = cmd === 'M' ? x : cx + x, ay = cmd === 'M' ? y : cy + y;
        startSub(ax, ay);
        cmd = cmd === 'M' ? 'L' : 'l';
        break;
      }
      case 'L': case 'l': {
        const x = nextNum(), y = nextNum();
        line(cmd === 'L' ? x : cx + x, cmd === 'L' ? y : cy + y);
        break;
      }
      case 'H': case 'h': {
        const x = nextNum();
        line(cmd === 'H' ? x : cx + x, cy);
        break;
      }
      case 'V': case 'v': {
        const y = nextNum();
        line(cx, cmd === 'V' ? y : cy + y);
        break;
      }
      case 'C': case 'c': {
        const a = nextNum(), b = nextNum(), c = nextNum(), e = nextNum(), f = nextNum(), g = nextNum();
        let c1x, c1y, c2x, c2y, ex, ey;
        if (cmd === 'C') { c1x = a; c1y = b; c2x = c; c2y = e; ex = f; ey = g; }
        else { c1x = cx + a; c1y = cy + b; c2x = cx + c; c2y = cy + e; ex = cx + f; ey = cy + g; }
        cubic(c1x, c1y, c2x, c2y, ex, ey);
        break;
      }
      case 'S': case 's': {
        const c = nextNum(), e = nextNum(), f = nextNum(), g = nextNum();
        const r1x = 2 * cx - prevC2x, r1y = 2 * cy - prevC2y;
        let c2x, c2y, ex, ey;
        if (cmd === 'S') { c2x = c; c2y = e; ex = f; ey = g; }
        else { c2x = cx + c; c2y = cy + e; ex = cx + f; ey = cy + g; }
        cubic(r1x, r1y, c2x, c2y, ex, ey);
        break;
      }
      case 'Q': case 'q': {
        const a = nextNum(), b = nextNum(), c = nextNum(), e = nextNum();
        let qx, qy, ex, ey;
        if (cmd === 'Q') { qx = a; qy = b; ex = c; ey = e; }
        else { qx = cx + a; qy = cy + b; ex = cx + c; ey = cy + e; }
        cubic(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey);
        prevQx = qx; prevQy = qy;
        break;
      }
      case 'T': case 't': {
        const c = nextNum(), e = nextNum();
        let ex, ey;
        if (cmd === 'T') { ex = c; ey = e; } else { ex = cx + c; ey = cy + e; }
        const qx = 2 * cx - prevQx, qy = 2 * cy - prevQy;
        cubic(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey);
        prevQx = qx; prevQy = qy;
        break;
      }
      case 'A': case 'a': {
        let guard = 0;
        do {
          const rx = nextNum(), ry = nextNum(), rot = nextNum(), fa = nextNum(), fs = nextNum(), x = nextNum(), y = nextNum();
          const ex = cmd === 'A' ? x : cx + x, ey = cmd === 'A' ? y : cy + y;
          arcToCubics(rx, ry, rot, fa, fs, ex, ey);
        } while (i < tokens.length && isNum(tokens[i]) && ++guard < 64);
        break;
      }
      case 'Z': case 'z': {
        ensure();
        cur.closed = true;
        const first = cur.points[0];
        const last = cur.points[cur.points.length - 1];
        if (cur.points.length > 1) last.close = true;
        cx = first.x; cy = first.y;
        cur = null;
        break;
      }
      default:
        i++;
    }
  }
  return subs;
}

// ---------- primitive elements ----------
function circleSubs(cx, cy, rx, ry = rx) {
  const kx = K * rx, ky = K * ry;
  return [{
    closed: true,
    points: [
      { x: cx + rx, y: cy, inX: cx + rx, inY: cy - ky, outX: cx + rx, outY: cy + ky },
      { x: cx, y: cy + ry, inX: cx + kx, inY: cy + ry, outX: cx - kx, outY: cy + ry },
      { x: cx - rx, y: cy, inX: cx - rx, inY: cy + ky, outX: cx - rx, outY: cy - ky },
      { x: cx, y: cy - ry, inX: cx - kx, inY: cy - ry, outX: cx + kx, outY: cy - ry, close: true },
    ],
  }];
}

function roundedRectSubs(x, y, w, h, rx, ry) {
  if (!rx || !ry) {
    return [{
      closed: true,
      points: [
        { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h, close: true },
      ].map(p => ({ inX: p.x, inY: p.y, outX: p.x, outY: p.y, ...p })),
    }];
  }
  rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
  const kx = K * rx, ky = K * ry;
  // Eight anchors: each edge is its own straight segment and each corner its own
  // quarter arc, exactly like the source rect path (M x+rx y H x+w-rx A ... Z).
  // The old 4-anchor layout fused edge + corner into one cubic, which sagged
  // every rounded rect into a tilted-looking blob.
  const Z = (px, py) => ({ x: px, y: py, inX: px, inY: py, outX: px, outY: py });
  const pts = [
    { x: x + rx, y, inX: x + rx - kx, inY: y, outX: x + rx, outY: y },
    Z(x + w, y),
    { x: x + w, y: y + ry, inX: x + w, inY: y + ry - ky, outX: x + w, outY: y + ry },
    Z(x + w, y + h),
    { x: x + w - rx, y: y + h, inX: x + w - rx + kx, inY: y + h, outX: x + w - rx, outY: y + h },
    Z(x, y + h),
    { x, y: y + h - ry, inX: x, inY: y + h - ry + ky, outX: x, outY: y + h - ry },
    Z(x, y),
  ];
  pts[pts.length - 1].close = true;
  return [{ closed: true, points: pts }];
}

// ---------- icon node -> anchors ----------
function nodesToAnchors(id, nodes) {
  const subs = [];
  for (const [tag, attrs] of nodes) {
    const raw = attrs || {};
    const a = {};
    for (const [k2, v2] of Object.entries(raw)) a[k2] = (k2 === 'd' || k2 === 'points') ? v2 : Number(v2);
    if (tag === 'path' && a.d) subs.push(...parsePath(a.d));
    else if (tag === 'circle') subs.push(...circleSubs(a.cx, a.cy, a.r));
    else if (tag === 'ellipse') subs.push(...circleSubs(a.cx, a.cy, a.rx, a.ry));
    else if (tag === 'rect') subs.push(...roundedRectSubs(a.x || 0, a.y || 0, a.width, a.height, a.rx, a.ry));
    else if (tag === 'line') subs.push({ closed: false, points: [
      { x: a.x1, y: a.y1, inX: a.x1, inY: a.y1, outX: a.x1, outY: a.y1 },
      { x: a.x2, y: a.y2, inX: a.x2, inY: a.y2, outX: a.x2, outY: a.y2 },
    ]});
    else if (tag === 'polyline' || tag === 'polygon') {
      const pts = String(a.points || '').trim().split(/[\s,]+/).map(Number);
      const pts2 = [];
      for (let i = 0; i < pts.length - 1; i += 2) pts2.push({ x: pts[i], y: pts[i + 1] });
      if (pts2.length >= 2) subs.push({
        closed: tag === 'polygon',
        points: pts2.map((p, i) => ({ x: p.x, y: p.y, inX: p.x, inY: p.y, outX: p.x, outY: p.y, close: tag === 'polygon' && i === pts2.length - 1 })),
      });
    }
  }
  // scale 24 -> 96
  const out = [];
  let first = true;
  for (const sub of subs) {
    if (!sub.points.length) continue;
    sub.points.forEach((p, i) => {
      const g = !first && i === 0;
      out.push({
        id: `${id}-${out.length}`,
        x: snap(p.x * 4), y: snap(p.y * 4),
        inX: snap(p.inX * 4), inY: snap(p.inY * 4),
        outX: snap(p.outX * 4), outY: snap(p.outY * 4),
        mode: 'corner',
        ...(g ? { gap: true } : {}),
        ...(p.close || (sub.closed && i === sub.points.length - 1) ? { close: true } : {}),
      });
    });
    first = false;
  }
  // mark smooth joints symmetric
  let subStart = 0;
  const ranges = [];
  for (let i = 0; i < out.length; i++) {
    if (out[i].gap) { ranges.push([subStart, i]); subStart = i; }
  }
  ranges.push([subStart, out.length]);
  for (const [s, e] of ranges) {
    const pts = out.slice(s, e);
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const hasIn = Math.abs(p.inX - p.x) > 0.05 || Math.abs(p.inY - p.y) > 0.05;
      const hasOut = Math.abs(p.outX - p.x) > 0.05 || Math.abs(p.outY - p.y) > 0.05;
      if (hasIn && hasOut) {
        const dx1 = p.x - p.inX, dy1 = p.y - p.inY, dx2 = p.outX - p.x, dy2 = p.outY - p.y;
        const l1 = Math.hypot(dx1, dy1), l2 = Math.hypot(dx2, dy2);
        const cross = dx1 * dy2 - dy1 * dx2;
        const dot = dx1 * dx2 + dy1 * dy2;
        if (Math.abs(cross) / (l1 * l2) < 0.02 && dot > 0 && Math.abs(l1 - l2) / Math.max(l1, l2) < 0.15) {
          const l = (l1 + l2) / 2;
          const ux = (dx2 / l2) * l, uy = (dy2 / l2) * l;
          p.outX = snap(p.x + ux); p.outY = snap(p.y + uy);
          p.inX = snap(p.x - ux); p.inY = snap(p.y - uy);
          p.mode = 'symmetric';
        }
      }
    }
  }
  return out;
}

// ---------- catalog definition ----------
// Existing 79 keep their id/name/category; anchors are regenerated.
const existing = JSON.parse(fs.readFileSync('/tmp/old-catalog.json', 'utf8'));

const NEW = {
  'Arrows': ['arrow-left', 'arrow-up', 'arrow-down', 'arrow-up-left', 'arrow-down-left', 'arrow-down-right', 'move', 'corner-up-right', 'corner-up-left', 'redo-2', 'undo-2', 'rotate-cw', 'rotate-ccw', 'refresh-cw', 'chevron-right', 'chevron-left', 'chevron-up', 'chevron-down', 'chevrons-right', 'chevrons-left', 'shuffle', 'repeat', 'trending-up', 'trending-down', 'mouse-pointer-2'],
  'Communication': ['mail-open', 'phone-call', 'message-square', 'message-circle', 'at-sign', 'bell-ring', 'megaphone', 'rss', 'hash', 'inbox', 'reply', 'forward', 'voicemail'],
  'Files': ['file-text', 'files', 'folder-open', 'folder-plus', 'clipboard', 'clipboard-paste', 'save', 'archive', 'box', 'package', 'book', 'book-open', 'sticky-note', 'file-image', 'file-code'],
  'Tech': ['smartphone', 'monitor', 'laptop', 'tablet', 'keyboard', 'mouse', 'printer', 'hard-drive', 'memory-stick', 'bluetooth', 'battery-charging', 'plug-zap', 'server', 'tv', 'watch', 'gamepad-2', 'git-branch'],
  'Objects': ['shopping-bag', 'shopping-basket', 'credit-card', 'glasses', 'coffee', 'cup-soda', 'pizza', 'armchair', 'bed-double', 'brush', 'palette', 'lamp', 'alarm-clock', 'cake', 'gem'],
  'Interface': ['thumbs-down', 'ellipsis-vertical', 'sliders-horizontal', 'home'],
  'Symbols': ['hexagon', 'octagon', 'triangle', 'square', 'circle', 'diamond', 'shield', 'shield-check', 'badge-check', 'crown', 'infinity', 'atom', 'asterisk', 'orbit'],
};
const ADD_TO = {
  'Currency': ['credit-card', 'receipt'],
  'Media': ['skip-forward', 'skip-back', 'volume-2', 'volume-x', 'film', 'radio', 'headphones', 'speaker', 'aperture'],
  'Weather': ['cloud-rain', 'cloud-snow', 'cloud-lightning', 'cloud-drizzle', 'wind', 'umbrella', 'droplet', 'droplets', 'snowflake', 'rainbow', 'thermometer', 'sunrise', 'sunset'],
  'Marks': ['sparkles', 'flag', 'award', 'compass', 'medal'],
};

const title = (kebab) => kebab.split('-').map(w => /^\d/.test(w) ? w : w[0].toUpperCase() + w.slice(1)).join(' ');

const seen = new Set(existing.map(e => e.id));
const list = existing.map(e => ({ ...e }));
const skipped = [];
for (const [cat, names] of Object.entries(ADD_TO)) {
  for (const n of names) {
    if (seen.has(n)) { skipped.push(`${n} (dup)`); continue; }
    if (!fs.existsSync(path.join(ICONS_DIR, `${n}.js`))) { skipped.push(`${n} (missing)`); continue; }
    seen.add(n);
    list.push({ id: n, name: title(n), category: cat });
  }
}
for (const [cat, names] of Object.entries(NEW)) {
  for (const n of names) {
    if (seen.has(n)) { skipped.push(`${n} (dup)`); continue; }
    if (!fs.existsSync(path.join(ICONS_DIR, `${n}.js`))) { skipped.push(`${n} (missing)`); continue; }
    seen.add(n);
    list.push({ id: n, name: title(n), category: cat });
  }
}

// ---------- emit ----------
const CATEGORIES = ['Currency', 'Interface', 'Marks', 'Media', 'Weather', 'Arrows', 'Communication', 'Files', 'Tech', 'Objects', 'Symbols'];

const parts = [];
for (const e of list) {
  const lucideName = (e.id === 'yen') ? 'japanese-yen' : e.id;
  const file = path.join(ICONS_DIR, `${lucideName}.js`);
  if (!fs.existsSync(file)) { skipped.push(`${e.id} (existing, missing source)`); continue; }
  const ALIAS = { yen: 'japanese-yen' };
  const src = fs.readFileSync(file, 'utf8');
  const m = src.match(/const __iconNode = (\[[\s\S]*?\]);\n/);
  if (!m) { skipped.push(`${e.id} (no iconNode)`); continue; }
  const nodes = JSON.parse(m[1].replace(/key:\s*"[^"]*",?\s*/g, '').replace(/([A-Za-z][A-Za-z0-9]*)\s*:/g, '"$1":').replace(/,\s*([}\]])/g, '$1'));
  const anchors = nodesToAnchors(e.id, nodes);
  const lines = anchors.map(a => {
    const f = [
      `id: '${a.id}'`, `x: ${a.x}`, `y: ${a.y}`,
      `inX: ${a.inX}`, `inY: ${a.inY}`, `outX: ${a.outX}`, `outY: ${a.outY}`,
      `mode: '${a.mode}'`,
    ];
    if (a.gap) f.push('gap: true');
    if (a.close) f.push('close: true');
    return `          { ${f.join(', ')} },`;
  });
  parts.push(`  {\n    id: '${e.id}',\n    name: '${e.name.replace(/'/g, "\\'")}',\n    category: '${e.category}',\n    anchors: [\n${lines.join('\n')}\n        ],\n  },`);
}

const header = `/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Monoline icon catalog for the Icons sheet: lucide marks converted into real
 * path anchors (gap = new subpath, close = subpath Z) by scripts/genIconCatalog.mjs,
 * so every icon drops on the board as an editable vector path, not a picture.
 * Regenerate with: node scripts/genIconCatalog.mjs
 */
import type { PathAnchor } from '../types';

export interface IconEntry {
  id: string;
  name: string;
  category: string;
  anchors: PathAnchor[];
}

export const ICON_CATEGORIES = ${JSON.stringify(CATEGORIES)} as const;

export const ICON_CATALOG: IconEntry[] = [
`;

fs.writeFileSync(path.join(ROOT, 'services/iconCatalog.ts'), header + parts.join('\n') + '\n];\n');
const counts = {};
for (const e of list) counts[e.category] = (counts[e.category] || 0) + 1;
console.log('icons:', list.length, counts);
console.log('skipped:', skipped.join(', ') || 'none');
