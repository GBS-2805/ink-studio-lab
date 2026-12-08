/**
 * .abr (Adobe Photoshop brush library) reader for legacy v1/v2 sampled tips.
 * Layout derived from the format itself, cross-checked against two independent
 * readers (brushkit's abr crate, Apache-2.0; GIMP's documented legacy layout).
 * All parsing code here is our own.
 *
 * A sampled tip is a grayscale alpha mask: 255 = full paint, 0 = no paint.
 * Modern descriptor-based packs (v6+) are read with a clear message, not a crash.
 */

export interface AbrBrush {
  name: string;
  width: number;
  height: number;
  /** row-major tip alpha, 0..255 */
  alpha: Uint8Array;
}

export interface AbrResult {
  version: number;
  brushes: AbrBrush[];
}

const MAX_DIM = 4096;

/* one PackBits row: >=0 literal run, -128 no-op, <=-1 repeat run */
function decodeRleRow(src: Uint8Array, rowWidth: number, out: Uint8Array, rowStart: number): number {
  let i = 0;
  let p = rowStart;
  const rowEnd = rowStart + rowWidth;
  while (p < rowEnd) {
    if (i >= src.length) break;
    const n = (src[i] << 24) >> 24;
    i += 1;
    if (n >= 0) {
      const c = n + 1;
      for (let k = 0; k < c && p < rowEnd; k++) out[p++] = src[i + k];
      i += c;
    } else if (n !== -128) {
      const c = 1 - n;
      const v = i < src.length ? src[i] : 0;
      i += 1;
      for (let k = 0; k < c && p < rowEnd; k++) out[p++] = v;
    }
  }
  return i;
}

/* legacy RLE: a u16BE byte-count table for every row up front, then the
   PackBits row payloads back to back */
function decodeRle(data: Uint8Array, height: number, rowWidth: number): Uint8Array {
  const out = new Uint8Array(height * rowWidth);
  let pos = height * 2;
  for (let row = 0; row < height; row++) {
    const count = (data[2 * row] << 8) | data[2 * row + 1];
    decodeRleRow(data.subarray(pos, pos + count), rowWidth, out, row * rowWidth);
    pos += count;
  }
  return out;
}

export interface AbrParseOpts {
  /** zlib payload inflater; defaults to the browser DecompressionStream */
  inflateZlib?: (bytes: Uint8Array) => Uint8Array | Promise<Uint8Array>;
}

export async function parseAbr(buf: ArrayBuffer, opts?: AbrParseOpts): Promise<AbrResult> {
  const d = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let off = 0;
  const rd16 = () => { const v = d.getUint16(off); off += 2; return v; };
  const rd32 = () => { const v = d.getUint32(off); off += 4; return v; };

  const major = rd16();
  const brushCount = rd16();
  if (major !== 1 && major !== 2) {
    throw new Error(`These brushes use the newer ABR v${major} format; the editor reads v1/v2 packs for now`);
  }

  const brushes: AbrBrush[] = [];
  for (let b = 0; b < brushCount; b++) {
    if (off + 6 > d.byteLength) break;
    const brushType = rd16();
    const entryLen = rd32();
    const entryEnd = Math.min(off + entryLen, d.byteLength);
    if (brushType !== 2) { off = entryEnd; continue; } /* computed tips: skipped */

    rd32();                       /* misc */
    rd16();                       /* spacing */
    let name = '';
    if (major === 2) {
      const chars = Math.min(rd32(), 256);
      let s = '';
      for (let c = 0; c < chars; c++) s += String.fromCharCode(rd16());
      name = s.replace(/\0+$/, '');
    }
    off += 1;                     /* anti-alias flag */
    off += 8;                     /* 4 x i16 reserved */

    const top = d.getInt32(off); off += 4;
    const left = d.getInt32(off); off += 4;
    const bottom = d.getInt32(off); off += 4;
    const right = d.getInt32(off); off += 4;
    const width = right - left;
    const height = bottom - top;
    if (width <= 0 || height <= 0 || width > MAX_DIM || height > MAX_DIM) { off = entryEnd; continue; }

    const depth = rd16();
    const comp = u8[off]; off += 1;
    const bpp = depth / 8;
    const payload = u8.subarray(off, entryEnd);
    let raw: Uint8Array;
    if (comp === 0) {
      raw = payload.subarray(0, width * height * bpp);
    } else if (comp === 1) {
      raw = decodeRle(payload, height, width * bpp);
    } else if (comp === 2) {
      raw = opts?.inflateZlib
        ? new Uint8Array(await opts.inflateZlib(payload))
        : new Uint8Array(await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    } else {
      off = entryEnd;
      continue;
    }

    const alpha = new Uint8Array(width * height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = bpp === 1 ? raw[i] : raw[i * bpp];
    brushes.push({ name: name || `Brush ${brushes.length + 1}`, width, height, alpha });
    off = entryEnd;
  }

  if (brushes.length === 0) {
    throw new Error('No paint stamps in this pack (shape-only packs are not supported yet)');
  }
  return { version: major, brushes };
}
