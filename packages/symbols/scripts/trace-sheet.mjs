#!/usr/bin/env node
/*
  node scripts/trace-sheet.mjs <sheet image>

  Reads a sheet of silhouettes drawn for the `vostok:` set (ten rows of ten, black on a
  transparent ground, about 110 pixels a symbol) and writes what it traced to
  scripts/vostok-sheet.mjs: each cell's outline as path data, keyed by the name
  vostok-art.mjs's SHEET table gives that cell, in the sheet's order.

  It traces and smooths, and nothing more. The finishing for print (strokes thickened, corners
  filled and rounded) is vostok-art.mjs's, where the drawn symbols are finished, so it can be
  changed and run again (fetch-symbols --vostok) without the sheet.

    - The cells: the rows are the bands of rows with ink in them; in each row the columns are the
      bands with ink, the narrowest gaps merged until there are ten (a symbol made of separate
      pieces, sparkles or a ring of dots, is one cell).
    - The trace: marching squares on the alpha channel at half coverage, each crossing placed
      between two pixels by their coverage, so the antialiased edge gives the outline to a tenth
      of a pixel rather than the pixel staircase.
    - The smoothing: each ring's points averaged with their neighbours (a binomial kernel, a
      couple of pixels wide), which takes out the pixel and compression wobble and leaves the
      drawing's own curves and points; then reduced (Ramer–Douglas–Peucker) to within 0.15 of a
      unit.
    - The box: the cell's longest side 100 units, Y down, as vostok-art.mjs draws; stored as
      integers in tenths of a unit, relative steps.
*/

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHEET } from './vostok-art.mjs';

const here = dirname(fileURLToPath(import.meta.url));
// The image decoder the hub's build already installs; this script is the only reader here.
const sharp = createRequire(join(here, '../../../apps/hub/package.json'))('sharp');

const file = process.argv[2];
if (!file) throw new Error('usage: node scripts/trace-sheet.mjs <sheet image>');

const { data, info } = await sharp(file).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
const ink = (x, y) => data[y * W + x] / 255;

/** Runs of indices whose count is above zero, as [first, last]. */
function bands(counts) {
  const out = [];
  let start = -1;
  counts.forEach((c, i) => {
    if (c > 0 && start < 0) start = i;
    if (c === 0 && start >= 0) out.push([start, i - 1]), (start = -1);
  });
  if (start >= 0) out.push([start, counts.length - 1]);
  return out;
}
/** The bands merged across their narrowest gaps until there are `n`. */
function mergeTo(list, n) {
  const out = list.map((b) => [...b]);
  while (out.length > n) {
    let k = 0;
    for (let i = 1; i < out.length - 1; i++) if (out[i + 1][0] - out[i][1] < out[k + 1][0] - out[k][1]) k = i;
    out.splice(k, 2, [out[k][0], out[k + 1][1]]);
  }
  return out;
}
const solid = (v) => v > 0.5;
const rowBands = bands(Array.from({ length: H }, (_, y) => { let c = 0; for (let x = 0; x < W; x++) c += solid(ink(x, y)); return c; }));
if (rowBands.length !== 10) throw new Error(`found ${rowBands.length} rows, not 10`);
const cells = rowBands.flatMap(([y0, y1]) => {
  const cols = bands(Array.from({ length: W }, (_, x) => { let c = 0; for (let y = y0; y <= y1; y++) c += solid(ink(x, y)); return c; }));
  if (cols.length < 10) throw new Error(`a row has ${cols.length} symbols, not 10`);
  return mergeTo(cols, 10).map(([x0, x1]) => ({ x0, x1, y0, y1 }));
});
if (cells.length !== SHEET.length) throw new Error(`${cells.length} cells on the sheet, ${SHEET.length} names in vostok-art.mjs`);

/** Closed rings where `field` (w × h, zero all round its edge) crosses `level`, in its pixels. */
function contours(field, w, h, level) {
  const v = (x, y) => field[y * w + x];
  const pt = new Map(); // edge key -> [x, y]
  const hEdge = (x, y) => { const k = `h${x},${y}`; if (!pt.has(k)) pt.set(k, [x + (level - v(x, y)) / (v(x + 1, y) - v(x, y)), y]); return k; };
  const vEdge = (x, y) => { const k = `v${x},${y}`; if (!pt.has(k)) pt.set(k, [x, y + (level - v(x, y)) / (v(x, y + 1) - v(x, y))]); return k; };
  const segs = [];
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const tl = v(x, y) >= level, tr = v(x + 1, y) >= level, br = v(x + 1, y + 1) >= level, bl = v(x, y + 1) >= level;
      const c = (tl << 3) | (tr << 2) | (br << 1) | bl;
      if (c === 0 || c === 15) continue;
      const T = () => hEdge(x, y), B = () => hEdge(x, y + 1), L = () => vEdge(x, y), R = () => vEdge(x + 1, y);
      const mid = (v(x, y) + v(x + 1, y) + v(x + 1, y + 1) + v(x, y + 1)) / 4 >= level;
      const add = (a, b) => segs.push([a(), b()]);
      switch (c) {
        case 1: case 14: add(L, B); break;
        case 2: case 13: add(B, R); break;
        case 3: case 12: add(L, R); break;
        case 4: case 11: add(T, R); break;
        case 6: case 9: add(T, B); break;
        case 7: case 8: add(L, T); break;
        case 5: if (mid) { add(L, T); add(B, R); } else { add(T, R); add(L, B); } break;
        case 10: if (mid) { add(T, R); add(L, B); } else { add(L, T); add(B, R); } break;
      }
    }
  }
  const at = new Map();
  segs.forEach(([a, b], i) => { for (const k of [a, b]) at.set(k, [...(at.get(k) ?? []), i]); });
  const used = new Uint8Array(segs.length);
  const rings = [];
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue;
    used[s] = 1;
    const start = segs[s][0];
    let key = segs[s][1];
    const ring = [pt.get(start)];
    while (key !== start) {
      ring.push(pt.get(key));
      const next = at.get(key).find((i) => !used[i]);
      if (next === undefined) break;
      used[next] = 1;
      key = segs[next][0] === key ? segs[next][1] : segs[next][0];
    }
    rings.push(ring);
  }
  return rings;
}

const area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
/** Each point averaged with its neighbours, `passes` times over (1 2 1)/4. */
function smooth(r, passes) {
  let a = r;
  for (let n = 0; n < passes; n++) a = a.map((p, i) => { const b = a[(i + a.length - 1) % a.length], c = a[(i + 1) % a.length]; return [(b[0] + 2 * p[0] + c[0]) / 4, (b[1] + 2 * p[1] + c[1]) / 4]; });
  return a;
}
/** Ramer–Douglas–Peucker on a closed ring, split at its two farthest-apart points. */
function reduce(r, tol) {
  let far = 0, fd = -1;
  r.forEach((p, i) => { const d = Math.hypot(p[0] - r[0][0], p[1] - r[0][1]); if (d > fd) { fd = d; far = i; } });
  const keep = new Uint8Array(r.length);
  keep[0] = keep[far] = 1;
  const pts = [...r, r[0]];
  const stack = [[0, far], [far, r.length]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const [ax, ay] = pts[s], [bx, by] = pts[e];
    const L = Math.hypot(bx - ax, by - ay) || 1e-12;
    let best = -1, bd = tol;
    for (let i = s + 1; i < e; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
      if (d > bd) { bd = d; best = i; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([s, best], [best, e]); }
  }
  return r.filter((_, i) => keep[i]);
}

const PAD = 2;
const out = {};
cells.forEach(({ x0, x1, y0, y1 }, n) => {
  const w = x1 - x0 + 1 + 2 * PAD, h = y1 - y0 + 1 + 2 * PAD;
  const field = new Float64Array(w * h);
  for (let y = PAD; y < h - PAD; y++) for (let x = PAD; x < w - PAD; x++) field[y * w + x] = ink(x0 + x - PAD, y0 + y - PAD);
  // A ring under a square pixel is a speck of compression noise, not the drawing.
  const rings = contours(field, w, h, 0.5).filter((r) => r.length > 3 && Math.abs(area(r)) > 1).map((r) => smooth(r, 3));
  const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
  const [bx0, bx1, by0, by1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = 100 / Math.max(bx1 - bx0, by1 - by0);
  const ox = (100 - (bx1 - bx0) * k) / 2, oy = (100 - (by1 - by0) * k) / 2;
  let d = '', px = 0, py = 0;
  for (const r of rings) {
    const q = reduce(r.map(([x, y]) => [ox + (x - bx0) * k, oy + (y - by0) * k]), 0.15).map(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);
    d += `m${q[0][0] - px} ${q[0][1] - py}`;
    for (let i = 1; i < q.length; i++) {
      const dx = q[i][0] - q[i - 1][0], dy = q[i][1] - q[i - 1][1];
      if (dx || dy) d += `${dx < 0 ? '' : ' '}${dx}${dy < 0 ? '' : ' '}${dy}`;
    }
    d += 'z';
    [px, py] = q[0];
  }
  out[SHEET[n][0]] = d;
});

const body = Object.entries(out).map(([name, d]) => `  '${name}': '${d}',`).join('\n');
writeFileSync(join(here, 'vostok-sheet.mjs'), `// Written by scripts/trace-sheet.mjs from the sheet of silhouettes drawn for the vostok: set;
// do not edit by hand. Each is path data in tenths of a unit of vostok-art.mjs's 100-unit box
// (Y down), filled even-odd, as traced and smoothed: vostok-art.mjs finishes them for print.
export const SHEET_TRACES = {
${body}
};
`);
console.log(`vostok-sheet.mjs: ${cells.length} traced, ${body.length} bytes`);
