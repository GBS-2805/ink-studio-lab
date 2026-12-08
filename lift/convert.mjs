/* Lifted DOM tree -> SceneNode[] (editable-icons pass).
   Icons emit as editor-native path nodes (iconId + catalog anchors) so SWAP ICON
   and stroke recolor work natively; fonts map to real families so the typeface
   picker has a live selection; fills/strokes carry computed colors directly. */
import fs from 'fs';
const { ICON_CATALOG } = await import('/workspace/ink-studio-lab/dist/assets/iconCatalog-ZNSV5V3F.js');
const id = process.argv[2] || 'chat-01';
const tree = JSON.parse(fs.readFileSync(`/workspace/ink-studio-lab/lift/${id}.json`, 'utf8'));
const TARGET_W = 520;
const rootW = tree.rect.w || 600;
const s = TARGET_W / rootW;
const ox = tree.rect.x, oy = tree.rect.y;
const gid = `grp_lift_${id}`;
let n = 0;
const nodes = [];
const ALIAS = {
  'thumb-up': 'thumbs-up', 'thumb-down': 'thumbs-down', 'refresh': 'refresh-cw',
  'trash': 'trash-2', 'edit': 'pencil', 'photo': 'image', 'image': 'image',
  'message': 'message-circle', 'more-vertical': 'ellipsis-vertical', 'dots-vertical': 'ellipsis-vertical',
  'dots': 'ellipsis-vertical', 'adjustments': 'sliders-horizontal', 'world': 'globe',
  'volume': 'volume-2', 'microphone': 'mic', 'player-play': 'play', 'player-pause': 'pause', 'clock': 'clock',
  'circle-check': 'check', 'square-check': 'check', 'arrow-up-right': 'arrow-up-right',
};
const iconFor = (svgHtml, fallbackColor) => {
  const cls = (svgHtml.match(/(?:tabler-icon-|lucide-)([a-z0-9-]+)/) || [])[1];
  if (!cls) return null;
  const tried = [cls, ALIAS[cls]].filter(Boolean);
  for (const t of tried) {
    const e = ICON_CATALOG.find(i => i.id === t);
    if (e) return e;
  }
  return null;
};
function walk(el) {
  const r = el.rect, x = Math.round((r.x - ox) * s), y = Math.round((r.y - oy) * s);
  const w = Math.max(1, Math.round(r.w * s)), h = Math.max(1, Math.round(r.h * s));
  const skip = el.tag === 'html' || el.tag === 'body';
  const painted = !skip && (el.bg || el.bgGrad || el.bgUrl || el.border || el.img);
  if (el.svgHtml) {
    const e = iconFor(el.svgHtml, el.color);
    if (e) {
      const targetW = Math.max(6, r.w * s);
      let mnx = 999, mxx = -999;
      for (const a of e.anchors) { mnx = Math.min(mnx, a.x); mxx = Math.max(mxx, a.x); }
      const inkW = (mxx - mnx) + 8; /* stroke adds +-4 in 96-space */
      const size = Math.max(8, targetW * 96 / inkW);
      const cx = x + targetW / 2, cy = y + targetW / 2;
      nodes.push({ id: `lift_${id}_${n++}`, name: e.name, type: 'path',
        x: cx - size / 2, y: cy - size / 2, width: 96, height: 96,
        rotation: 0, scaleX: size / 96, scaleY: size / 96,
        fill: 'transparent', stroke: el.color || '#17171C', strokeWidth: 8,
        opacity: 1, blendMode: 'normal', visible: true, locked: false, groupId: gid,
        cornerRadius: 0, closed: false, anchors: e.anchors, iconId: e.id,
        effects: [], keyframes: {}, staggerMs: 0 });
    } else {
      nodes.push({ id: `lift_${id}_${n++}`, name: 'icon (raw)', type: 'image', x, y, width: w, height: h,
        rotation: 0, scaleX: 1, scaleY: 1, fill: 'transparent', stroke: 'transparent', strokeWidth: 0,
        opacity: 1, blendMode: 'normal', visible: true, locked: false, groupId: gid,
        imageUrl: `svg:${el.color || '#17171C'}`, svgHtml: el.svgHtml, effects: [], keyframes: {}, staggerMs: 0 });
    }
  } else if (el.img) {
    nodes.push({ id: `lift_${id}_${n++}`, name: 'image', type: 'image', x, y, width: w, height: h,
      rotation: 0, scaleX: 1, scaleY: 1, fill: 'transparent', stroke: 'transparent', strokeWidth: 0,
      opacity: 1, blendMode: 'normal', visible: true, locked: false, groupId: gid,
      imageUrl: el.img, effects: [], keyframes: {}, staggerMs: 0 });
  }
  if (el.text) {
    const fam = el.ff && /system|apple|segoe|roboto|helvetica|arial/i.test(el.ff) ? 'Plus Jakarta Sans' : el.ff;
    nodes.push({ id: `lift_${id}_${n++}`, name: (el.text.slice(0, 24) || 'Label'), type: 'text',
      x, y, width: w, height: h, rotation: 0, scaleX: 1, scaleY: 1,
      fill: el.color || '#17171C', textColor: el.color || '#17171C',
      stroke: 'transparent', strokeWidth: 0, opacity: 1, blendMode: 'normal',
      visible: true, locked: false, groupId: gid, text: el.text,
      fontSize: Math.max(6, Math.round(parseFloat(el.fs) * s)), fontWeight: parseInt(el.fw) || 500,
      fontFamily: fam, effects: [], keyframes: {}, staggerMs: 0 });
  }
  if (painted) {
    nodes.push({ id: `lift_${id}_${n++}`, name: `${el.tag} frame`, type: 'rect',
      x, y, width: w, height: h, rotation: 0, scaleX: 1, scaleY: 1,
      fill: el.bg || 'transparent',
      stroke: el.border ? (el.border.split(' ').slice(1).join(' ') || '#e5e5e5') : 'transparent',
      strokeWidth: el.border ? parseFloat(el.border) || 1 : 0,
      opacity: 1, blendMode: 'normal', visible: true, locked: false, groupId: gid,
      cornerRadius: el.radius ? Math.round(parseFloat(el.radius) * s) : 0,
      effects: [], keyframes: {}, staggerMs: 0 });
  }
  for (const k of el.kids || []) walk(k);
}
walk(tree);
const summary = {
  id, count: nodes.length,
  icons: nodes.filter(x => x.iconId).map(x => x.iconId),
  rawIcons: nodes.filter(x => x.svgHtml).length,
  fonts: [...new Set(nodes.filter(x => x.type === 'text').map(x => x.fontFamily))],
  colors: [...new Set(nodes.filter(x => x.type === 'rect' && x.fill !== 'transparent').map(x => x.fill))],
};
fs.writeFileSync(`/workspace/ink-studio-lab/lift/${id}_nodes.json`, JSON.stringify({ blockId: id, groupId: gid, scale: s, nodes }, null, 1));
console.log(JSON.stringify(summary));
