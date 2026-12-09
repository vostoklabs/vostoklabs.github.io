/*
  Where the background colour is taken: `background: 'edge'` (the default) or `'everywhere'`.

  Pinned here, on a black ring with a black dot in its hole:
   - on white, with no option or with 'edge', the trace is the one the tracer always made: the
     white in the hole joins no border, so it stays, and in one colour the ring traces as one
     filled disc with no hole;
   - with 'everywhere' the white in the hole goes too: the ring traces with its hole and the dot
     as an island of its own;
   - cut out on transparency (white still in the hole), no matte is found, and the option changes
     nothing.

  The pictures are drawn here, every pixel the mean of 4 × 4 samples, so every edge is
  anti-aliased the way a browser draws flat art.

    pnpm --filter @vostok/trace test
*/
import { createHash } from 'node:crypto';
import type { RgbaImage } from '../src/decode';
import type { RegionSet, Ring } from '../src/types';
const { processImage, stripBackground } = await import('../src/index');

type RGB = [number, number, number];
type Frame = { cx: number; cy: number; side: number };

let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  —  ${detail}`);
  if (!ok) failures++;
};

const SIZE = 200, C = 100, OUTER = 60, INNER = 45, DOT = 15;
const BLACK: RGB = [0, 0, 0], WHITE: RGB = [255, 255, 255];

/** The ring and the dot on `bg` (null: transparent), with `hole` in the ring's hole. */
function picture(bg: RGB | null, hole: RGB | null): RgbaImage {
  const S = 4;
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const colourAt = (x: number, y: number): RGB | null => {
    const d = Math.hypot(x - C, y - C);
    if (d <= DOT || (d >= INNER && d <= OUTER)) return BLACK;
    return d < INNER ? hole ?? bg : bg;
  };
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let r = 0, g = 0, b = 0, hits = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const c = colourAt(x + (sx + 0.5) / S, y + (sy + 0.5) / S);
          if (c) { r += c[0]; g += c[1]; b += c[2]; hits++; }
        }
      }
      const i = (y * SIZE + x) * 4;
      if (hits) { data[i] = Math.round(r / hits); data[i + 1] = Math.round(g / hits); data[i + 2] = Math.round(b / hits); }
      data[i + 3] = Math.round((hits / (S * S)) * 255);
    }
  }
  return { data, width: SIZE, height: SIZE };
}

const clone = (img: RgbaImage): RgbaImage => ({ data: new Uint8ClampedArray(img.data), width: img.width, height: img.height });
const digest = (v: unknown): string => createHash('sha256').update(JSON.stringify(v)).digest('hex');

type Opts = NonNullable<Parameters<typeof processImage>[2]>;
const traceWith = (img: RgbaImage, colours: number, opts: Opts = {}) => {
  let frame: Frame | null = null;
  const set = processImage(clone(img), colours, { removeBg: true, ...opts, onFrame: (f) => { frame = f; } });
  return { set, frame: frame as Frame | null };
};

const inRing = (r: Ring, x: number, y: number): boolean => {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
/** How many traced shapes cover pixel (px, py). */
const shapesAt = (set: RegionSet, f: Frame, px: number, py: number): number => {
  const x = (px - f.cx) / f.side, y = -(py - f.cy) / f.side;
  let n = 0;
  for (const reg of set.regions) {
    for (const c of reg.components) {
      let inside = false;
      for (const r of c.rings) if (inRing(r, x, y)) inside = !inside;
      if (inside) n++;
    }
  }
  return n;
};
const components = (set: RegionSet) => set.regions.flatMap((r) => r.components);
/** What a component is: its ring count, then what covers the centre, the hole and the ring. */
const shape = (set: RegionSet, f: Frame | null) => {
  const parts = components(set).map((c) => c.rings.length).sort((a, b) => b - a);
  const at = (px: number) => (f ? shapesAt(set, f, px, C) : -1);
  return { parts, dot: at(C), hole: at(C + (DOT + INNER) / 2), ring: at(C + (INNER + OUTER) / 2) };
};

// ---------------------------------------------------------------- on white

const ON_WHITE = picture(WHITE, null);

for (const colours of [1, 3]) {
  const none = traceWith(ON_WHITE, colours);
  const edge = traceWith(ON_WHITE, colours, { background: 'edge' });
  check(`'edge' is the default, ${colours} colour${colours > 1 ? 's' : ''}`,
    digest(none.set) === digest(edge.set), 'the same trace with no option and with background: edge');
}
{
  const a = clone(ON_WHITE), b = clone(ON_WHITE);
  const ma = stripBackground(a), mb = stripBackground(b, undefined, 'edge');
  check("'edge' strips the same pixels as no option", digest([Array.from(a.data), ma]) === digest([Array.from(b.data), mb]),
    `matte ${JSON.stringify(ma)}`);
}
{
  const { set, frame } = traceWith(ON_WHITE, 1, { background: 'edge' });
  const s = shape(set, frame);
  check("'edge', one colour: the ring is one filled disc", s.parts.join() === '1' && s.dot === 1 && s.hole === 1 && s.ring === 1,
    `rings per component [${s.parts}], shapes over the dot/hole/ring ${s.dot}/${s.hole}/${s.ring}`);
}
{
  const { set, frame } = traceWith(ON_WHITE, 1, { background: 'everywhere' });
  const s = shape(set, frame);
  check("'everywhere', one colour: the ring with its hole, the dot an island", s.parts.join() === '2,1' && s.dot === 1 && s.hole === 0 && s.ring === 1,
    `rings per component [${s.parts}], shapes over the dot/hole/ring ${s.dot}/${s.hole}/${s.ring}`);
}

// ---------------------------------------------------------------- cut out on transparency

const CUT_OUT = picture(null, WHITE);

for (const colours of [1, 2]) {
  const edge = traceWith(CUT_OUT, colours);
  const everywhere = traceWith(CUT_OUT, colours, { background: 'everywhere' });
  check(`a cut-out is the same either way, ${colours} colour${colours > 1 ? 's' : ''}`,
    digest(edge.set) === digest(everywhere.set), 'no matte on a cut-out: the white in the hole is artwork');
}
{
  const a = clone(CUT_OUT), b = clone(CUT_OUT);
  const ma = stripBackground(a), mb = stripBackground(b, undefined, 'everywhere');
  check('a cut-out strips the same pixels either way', digest([Array.from(a.data), ma]) === digest([Array.from(b.data), mb]),
    `rim colour ${JSON.stringify(ma)}`);
}
{
  const { set, frame } = traceWith(CUT_OUT, 1, { background: 'everywhere' });
  const s = shape(set, frame);
  check("a cut-out with 'everywhere', one colour: still one filled disc", s.parts.join() === '1' && s.hole === 1,
    `rings per component [${s.parts}], shapes over the hole ${s.hole}`);
}

console.log(failures ? `\n${failures} FAILED` : '\nthe background goes where it was asked to, and nothing else moved');
process.exit(failures ? 1 : 0);
