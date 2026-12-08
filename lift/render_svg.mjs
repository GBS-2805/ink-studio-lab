/* SceneNode[] -> SVG -> PNG, then side-by-side vs live capture. */
import { chromium } from 'playwright-core';
import fs from 'fs';
const id = process.argv[2] || 'chat-01';
const pack = JSON.parse(fs.readFileSync(`lift/${id}_nodes.json`, 'utf8'));
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let W = 520, H = 0;
for (const nd of pack.nodes) H = Math.max(H, nd.y + nd.height);
H = Math.round(H);
const parts = [`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`];
for (const nd of pack.nodes) {
  if (nd.type === 'rect') {
    const stroke = nd.stroke && nd.stroke !== 'transparent' ? ` stroke="${nd.stroke}" stroke-width="${nd.strokeWidth}"` : '';
    parts.push(`<rect x="${nd.x}" y="${nd.y}" width="${nd.width}" height="${nd.height}" rx="${nd.cornerRadius || 0}" fill="${nd.fill === 'transparent' ? 'none' : nd.fill}"${stroke}/>`);
  } else if (nd.type === 'image' && nd.svgHtml) {
    const inner = nd.svgHtml.replace(/<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    parts.push(`<svg x="${nd.x}" y="${nd.y}" width="${nd.width}" height="${nd.height}" style="color:${nd.imageUrl.slice(4)}" overflow="visible">${inner}</svg>`);
  } else if (nd.type === 'text') {
    parts.push(`<text x="${nd.x + 1}" y="${nd.y + 2}" width="${nd.width}" height="${nd.height}" font-size="${nd.fontSize}" font-weight="${nd.fontWeight}" font-family="${esc(nd.fontFamily)}" fill="${nd.textColor}" xml:space="preserve">${esc(nd.text)}</text>`);
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${parts.join('')}</svg>`;
fs.writeFileSync(`lift/${id}_render.svg`, svg);
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: W, height: Math.min(H, 1100) } });
await page.goto('data:text/html,' + encodeURIComponent(`<body style="margin:0;background:#fff">${svg}</body>`));
await page.waitForTimeout(400);
await page.screenshot({ path: `lift/${id}_render.png`, fullPage: true });
await browser.close();
console.log(JSON.stringify({ W, H, nodes: pack.nodes.length }));
