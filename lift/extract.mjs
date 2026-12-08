import { chromium } from 'playwright-core';
import fs from 'fs';
const id = process.argv[2] || 'chat-01';
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 600, height: 1200 } });
const errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(`http://localhost:5173/blocksso/${id}.html`, { waitUntil: 'networkidle' }).catch(e => errs.push('nav:'+e.message));
await page.waitForTimeout(2500);
const tree = await page.evaluate(() => {
  const norm = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(Number); const a = p.length > 3 ? p[3] : 1; if (a === 0) return null; const f = v => Math.round(v * 255).toString(16).padStart(2, '0'); return '#' + f(p[0]) + f(p[1]) + f(p[2]); };
  const walk = (el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return null;
    const ownText = Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent.trim()).filter(Boolean).join(' ');
    const kids = [];
    for (const ch of el.children) { const k = walk(ch); if (k) kids.push(k); }
    return {
      tag: el.tagName.toLowerCase(),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      bg: norm(cs.backgroundColor), color: norm(cs.color),
      fs: cs.fontSize, fw: cs.fontWeight, ff: cs.fontFamily.split(',')[0],
      radius: cs.borderRadius === '0px' ? null : cs.borderRadius,
      img: el.tagName === 'IMG' ? el.src.slice(-40) : null,
      text: ownText || null,
      kids,
    };
  };
  const root = document.querySelector('#root') || document.body;
  return walk(root);
});
let count = 0; const cnt = t => { if (!t) return; count++; t.kids.forEach(cnt); }; cnt(tree);
const texts = []; const collect = t => { if (t?.text) texts.push(t.text); t?.kids.forEach(collect); }; collect(tree);
fs.writeFileSync(`/workspace/ink-studio-lab/lift/${id}.json`, JSON.stringify(tree, null, 1));
await page.screenshot({ path: `/workspace/ink-studio-lab/lift/${id}_live.png`, fullPage: true });
await browser.close();
console.log(JSON.stringify({ id, nodes: count, texts: texts.slice(0, 8), errs: errs.slice(0, 3) }));
